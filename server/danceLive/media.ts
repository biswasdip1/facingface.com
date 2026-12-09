import { createReadStream } from "node:fs";
import { lstat, realpath } from "node:fs/promises";
import path from "node:path";
import type { Express, Request, Response } from "express";
import { eq, sql } from "drizzle-orm";
import { sdk } from "../_core/sdk";
import { canViewDanceLiveClip, isDanceLiveAdmin } from "./access";
import {
  getDanceLiveClip,
  requireDanceLiveDb,
  requireDanceLiveMember,
} from "./router";
import { danceLiveReviewViews } from "./schema";
import { clipMediaPaths, ensurePrivateStorage } from "./storage";

export type SafeByteRange = { start: number; end: number } | null;
/** null means a full response; malformed/multipart/out-of-bounds ranges fail closed. */
export function parseDanceLiveRange(
  header: string | undefined,
  size: number,
): SafeByteRange {
  if (header === undefined) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (
    !match ||
    (!match[1] && !match[2]) ||
    !Number.isSafeInteger(size) ||
    size < 1
  )
    throw new Error("Invalid byte range");
  let start: number, end: number;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix < 1)
      throw new Error("Invalid byte range");
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start >= size ||
      end < start
    )
      throw new Error("Invalid byte range");
    end = Math.min(end, size - 1);
  }
  return { start, end };
}
export function danceLiveMediaHeaders(res: Response): void {
  res.set({
    "Cache-Control": "private, no-store, max-age=0",
    Pragma: "no-cache",
    Expires: "0",
    Vary: "Cookie",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow",
    "Cross-Origin-Resource-Policy": "same-origin",
  });
}
async function serveDanceLiveMedia(req: Request, res: Response): Promise<void> {
  danceLiveMediaHeaders(res);
  try {
    let user;
    try {
      user = await sdk.authenticateRequest(req);
    } catch {
      res.status(401).end();
      return;
    }
    const member = await requireDanceLiveMember(user);
    const clipId = Number(req.params.clipId),
      asset = req.params.asset;
    if (
      !Number.isSafeInteger(clipId) ||
      clipId <= 0 ||
      (asset !== "video" && asset !== "thumbnail")
    ) {
      res.status(404).end();
      return;
    }
    const clip = await getDanceLiveClip(clipId);
    if (
      !clip ||
      !(await canViewDanceLiveClip(clip, member, isDanceLiveAdmin(member)))
    ) {
      res.status(404).end();
      return;
    }
    const root = await ensurePrivateStorage(),
      paths = clipMediaPaths(clip.fileKey, root);
    const filename = asset === "video" ? paths.video : paths.thumbnail;
    const info = await lstat(filename);
    const actual = await realpath(filename);
    if (
      !info.isFile() ||
      info.isSymbolicLink() ||
      !actual.startsWith(root + path.sep)
    ) {
      res.status(404).end();
      return;
    }
    let range;
    try {
      range = parseDanceLiveRange(req.headers.range, info.size);
    } catch {
      res.status(416).set("Content-Range", `bytes */${info.size}`).end();
      return;
    }
    const start = range?.start ?? 0,
      end = range?.end ?? info.size - 1,
      length = end - start + 1;
    res.set({
      "Accept-Ranges": "bytes",
      "Content-Type": asset === "video" ? "video/mp4" : "image/jpeg",
      "Content-Length": String(length),
      "Content-Disposition": "inline",
    });
    if (range)
      res
        .status(206)
        .set("Content-Range", `bytes ${start}-${end}/${info.size}`);
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    // An authenticated successful video delivery is a prerequisite for manual approval.
    // It is evidence of opening the export, not proof of human attention or audio perception.
    if (
      asset === "video" &&
      isDanceLiveAdmin(member) &&
      length >= Math.min(info.size, 256 * 1024)
    ) {
      res.once("finish", () => {
        void requireDanceLiveDb()
          .then((db) =>
            db
              .insert(danceLiveReviewViews)
              .values({ clipId, adminId: member.id, viewedAt: new Date() })
              .onConflictDoUpdate({
                target: [
                  danceLiveReviewViews.clipId,
                  danceLiveReviewViews.adminId,
                ],
                set: { viewedAt: sql`now()` },
              }),
          )
          .catch(() =>
            console.warn(
              "[D&L] Review viewing evidence could not be saved",
              clipId,
            ),
          );
      });
    }
    const stream = createReadStream(filename, { start, end });
    stream.on("error", () => {
      if (!res.headersSent) res.status(404).end();
      else res.destroy();
    });
    res.on("close", () => stream.destroy());
    stream.pipe(res);
  } catch (error) {
    if (!res.headersSent) {
      const code = (error as { code?: string }).code;
      res
        .status(
          code === "FORBIDDEN"
            ? 403
            : code === "SERVICE_UNAVAILABLE"
              ? 503
              : 404,
        )
        .end();
    } else res.destroy();
  }
}
/** Register before SPA/static fallback. No public media alias or raw source route exists. */
export function registerDanceLiveMedia(app: Express): void {
  app.head("/api/dance-live/media/:clipId/:asset", serveDanceLiveMedia);
  app.get("/api/dance-live/media/:clipId/:asset", serveDanceLiveMedia);
}
