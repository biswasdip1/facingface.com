import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { getTableName } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import express from "express";
import type { Server } from "node:http";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const mocked = vi.hoisted(() => ({
  db: null as any,
  users: new Map<number, any>(),
  friends: false,
  blocked: false,
}));
vi.mock("./db", () => ({
  getDb: vi.fn(async () => mocked.db),
  getUserById: vi.fn(async (id: number) => mocked.users.get(id)),
  isUserSuspended: vi.fn(async (id: number) => ({
    suspended:
      !!mocked.users.get(id)?.suspendedUntil &&
      mocked.users.get(id).suspendedUntil > new Date(),
  })),
  isUserBlocked: vi.fn(async () => mocked.blocked),
  areFriends: vi.fn(async () => mocked.friends),
}));
vi.mock("./_core/sdk", () => ({
  sdk: {
    authenticateRequest: vi.fn(async (req: any) => {
      const id = Number(
        /^test-user=(\d+)$/.exec(req.headers.cookie || "")?.[1],
      );
      if (!mocked.users.has(id)) throw new Error("Unauthenticated");
      return mocked.users.get(id);
    }),
  },
}));
import { danceLiveRouter } from "./danceLive/router";
import { registerDanceLiveMedia } from "./danceLive/media";
import { clipMediaPaths } from "./danceLive/storage";
import { purgeDanceLiveAccount } from "./danceLive/accountPurge";

const fileKey = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const baseClip = {
  id: 4,
  ownerId: 1,
  fileKey,
  caption: "Happy dance",
  audience: "public",
  status: "draft",
  duration: 1.2,
  musicId: null,
  effect: "none",
  shareToFeed: false,
  feedPostId: null,
  reviewReason: null,
  reviewedBy: null,
  submittedAt: null,
  createdAt: new Date(Date.now() - 60_000),
  updatedAt: new Date(),
};
let state: {
  clip: any;
  posts: any[];
  reports: any[];
  views: any[];
  locks: number;
  events: string[];
  failClipUpdate: boolean;
};
const dialect = new PgDialect();
function matching(rows: any[], condition: any): any[] {
  if (!condition) return rows;
  const q = dialect.sqlToQuery(condition);
  return rows.filter((row) => {
    for (const m of q.sql.matchAll(/"[^"]+"\."([^"]+)"\s*(=|<|>)\s*\$(\d+)/g)) {
      const key =
        (
          {
            owner_id: "ownerId",
            clip_id: "clipId",
            admin_id: "adminId",
            reporter_id: "reporterId",
            viewed_at: "viewedAt",
          } as any
        )[m[1]] || m[1];
      const parameter = q.params[Number(m[3]) - 1];
      const value =
        row[key] instanceof Date ? new Date(parameter as string) : parameter;
      if (q.sql.includes(" or ") && key === "status") continue;
      if (m[2] === "=" && row[key] !== value) return false;
      if (m[2] === "<" && !(row[key] < value!)) return false;
      if (m[2] === ">" && !(row[key] > value!)) return false;
    }
    if (q.sql.includes('"resolved_at" is null') && row.resolvedAt) return false;
    if (
      q.sql.includes("EXISTS") &&
      row.status === "approved" &&
      !state.reports.some((r) => !r.resolvedAt)
    )
      return false;
    return true;
  });
}
function rowsFor(table: any): any[] {
  switch (getTableName(table)) {
    case "dance_live_clips":
      return state.clip ? [state.clip] : [];
    case "users":
      return [...mocked.users.values()];
    case "posts":
      return state.posts;
    case "dance_live_reports":
      return state.reports;
    case "dance_live_review_views":
      return state.views;
    default:
      return [];
  }
}
function fakeDb(): any {
  let tail = Promise.resolve();
  const db: any = {
    select: () => ({
      from(table: any) {
        let condition: any,
          limit = Infinity;
        const chain: any = {
          where(c: any) {
            condition = c;
            return chain;
          },
          orderBy() {
            return chain;
          },
          limit(n: number) {
            limit = n;
            return chain;
          },
          for(lock: string) {
            expect(lock).toBe("update");
            state.locks++;
            return chain;
          },
          then(resolve: any, reject: any) {
            return Promise.resolve(
              matching(rowsFor(table), condition)
                .slice(0, limit)
                .map((r) => ({ ...r })),
            ).then(resolve, reject);
          },
        };
        return chain;
      },
    }),
    insert: (table: any) => ({
      values(value: any) {
        const name = getTableName(table);
        let conflict = false;
        const save = () => {
          const rows = rowsFor(table);
          if (
            conflict &&
            name === "dance_live_reports" &&
            rows.some(
              (r) =>
                r.clipId === value.clipId &&
                r.reporterId === value.reporterId &&
                !r.resolvedAt,
            )
          )
            return [];
          if (conflict && name === "dance_live_review_views") {
            const old = rows.find(
              (r) => r.clipId === value.clipId && r.adminId === value.adminId,
            );
            if (old) {
              old.viewedAt = new Date();
              return [old];
            }
          }
          const row = {
            id: rows.length + 100,
            createdAt: new Date(),
            resolvedAt: null,
            ...value,
          };
          rows.push(row);
          state.events.push(`insert:${name}`);
          return [row];
        };
        const chain: any = {
          onConflictDoNothing() {
            conflict = true;
            return chain;
          },
          onConflictDoUpdate() {
            conflict = true;
            return chain;
          },
          returning() {
            return Promise.resolve(save());
          },
          then(resolve: any, reject: any) {
            return Promise.resolve(save()).then(resolve, reject);
          },
        };
        return chain;
      },
    }),
    update: (table: any) => ({
      set(value: any) {
        let condition: any;
        const save = () => {
          if (
            getTableName(table) === "dance_live_clips" &&
            state.failClipUpdate
          )
            throw new Error("Injected update failure");
          const rows = matching(rowsFor(table), condition);
          rows.forEach((row) => Object.assign(row, value));
          state.events.push(`update:${getTableName(table)}`);
          return rows.map((r) => ({ ...r }));
        };
        const chain: any = {
          where(c: any) {
            condition = c;
            return chain;
          },
          returning() {
            return Promise.resolve().then(save);
          },
          then(resolve: any, reject: any) {
            return Promise.resolve().then(save).then(resolve, reject);
          },
        };
        return chain;
      },
    }),
    delete: (table: any) => ({
      where(condition: any) {
        const name = getTableName(table),
          rows = matching(rowsFor(table), condition);
        if (name === "dance_live_clips" && rows.length) state.clip = null;
        if (name === "dance_live_reports")
          state.reports = state.reports.filter((r) => !rows.includes(r));
        if (name === "dance_live_review_views")
          state.views = state.views.filter((r) => !rows.includes(r));
        return Promise.resolve();
      },
    }),
    transaction: (fn: any) => {
      const promise = tail.then(async () => {
        const snapshot = structuredClone(state);
        try {
          return await fn(db);
        } catch (error) {
          state = snapshot;
          throw error;
        }
      });
      tail = promise.then(
        () => {},
        () => {},
      );
      return promise;
    },
  };
  return db;
}
function caller(id: number | null) {
  return danceLiveRouter.createCaller({
    user: id === null ? null : mocked.users.get(id),
    req: {} as any,
    res: {} as any,
  });
}
function pending(shareToFeed = true) {
  Object.assign(state.clip, {
    status: "pending",
    shareToFeed,
    submittedAt: new Date(Date.now() - 1000),
  });
}
function viewed() {
  state.views.push({ id: 1, clipId: 4, adminId: 3, viewedAt: new Date() });
}
beforeEach(() => {
  mocked.users = new Map([
    [
      1,
      {
        id: 1,
        name: "Owner",
        avatar: null,
        role: "user",
        deletedAt: null,
        suspendedUntil: null,
      },
    ],
    [
      2,
      {
        id: 2,
        name: "Friend",
        avatar: null,
        role: "user",
        deletedAt: null,
        suspendedUntil: null,
      },
    ],
    [
      3,
      {
        id: 3,
        name: "Reviewer",
        avatar: null,
        role: "admin",
        deletedAt: null,
        suspendedUntil: null,
      },
    ],
  ]);
  mocked.friends = false;
  mocked.blocked = false;
  state = {
    clip: { ...baseClip },
    posts: [],
    reports: [],
    views: [],
    locks: 0,
    events: [],
    failClipUpdate: false,
  };
  mocked.db = fakeDb();
});

describe("D&L backend protected tRPC and atomic manual moderation", () => {
  it("denies anonymous mutation and nonadmin review APIs", async () => {
    await expect(
      caller(null).publish({ clipId: 4, caption: "Dance", audience: "public" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(caller(2).reviewQueue()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      caller(2).review({ clipId: 4, approve: true }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(state.posts).toHaveLength(0);
  });
  it("publishes only to pending; no Feed post or member visibility exists before approval", async () => {
    const result = await caller(1).publish({
      clipId: 4,
      caption: "Dance",
      audience: "public",
      shareToFeed: true,
    });
    expect(result.status).toBe("pending");
    expect(result.feedPostId).toBeNull();
    expect(state.posts).toHaveLength(0);
    expect((await caller(2).feed()).items).toHaveLength(0);
    await expect(caller(2).get({ clipId: 4 })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect((await caller(1).get({ clipId: 4 })).status).toBe("pending");
    expect(
      (
        await caller(1).publish({
          clipId: 4,
          caption: "Dance",
          audience: "public",
          shareToFeed: true,
        })
      ).status,
    ).toBe("pending");
    await expect(
      caller(1).publish({ clipId: 4, caption: "Changed", audience: "public" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it("rejects profanity before pending and does not let someone publish another owner's draft", async () => {
    await expect(
      caller(1).publish({ clipId: 4, caption: "porn", audience: "public" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      caller(2).publish({ clipId: 4, caption: "Dance", audience: "public" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(state.clip.status).toBe("draft");
  });
  it("requires an administrator to open the exported video after submission", async () => {
    pending();
    await expect(
      caller(3).review({ clipId: 4, approve: true }),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(state.clip.status).toBe("pending");
    expect(state.posts).toHaveLength(0);
  });
  it("serializes concurrent approvals and creates exactly one Feed post reusing the same media and audience", async () => {
    pending();
    viewed();
    state.clip.audience = "private";
    const results = await Promise.all([
      caller(3).review({ clipId: 4, approve: true }),
      caller(3).review({ clipId: 4, approve: true }),
    ]);
    expect(results.map((r) => r.status)).toEqual(["approved", "approved"]);
    expect(results[0].feedPostId).toBe(results[1].feedPostId);
    expect(state.posts).toHaveLength(1);
    expect(state.locks).toBeGreaterThanOrEqual(2);
    expect(state.posts[0]).toMatchObject({
      mediaUrl: results[0].videoUrl,
      videoPosterUrl: results[0].thumbnailUrl,
      audience: "private",
      authorId: 1,
      mediaType: "video",
    });
    expect((await caller(2).feed()).items).toHaveLength(0);
    mocked.friends = true;
    expect((await caller(2).feed()).items).toHaveLength(1);
    mocked.blocked = true;
    expect((await caller(2).feed()).items).toHaveLength(0);
  });
  it("does not create a Feed post when sharing is off and rolls back an approval update failure", async () => {
    pending(false);
    viewed();
    await caller(3).review({ clipId: 4, approve: true });
    expect(state.posts).toHaveLength(0);
    pending(true);
    state.failClipUpdate = true;
    await expect(
      caller(3).review({ clipId: 4, approve: true }),
    ).rejects.toThrow("Injected update failure");
    expect(state.posts).toHaveLength(0);
    expect(state.clip.status).toBe("pending");
  });
  it("stores durable reports about nudity and includes reported approved clips in admin queue", async () => {
    pending();
    viewed();
    await caller(3).review({ clipId: 4, approve: true });
    await caller(2).report({ clipId: 4, reason: "Nudity and sexual content" });
    await caller(2).report({ clipId: 4, reason: "Nudity and sexual content" });
    expect(state.reports).toHaveLength(1);
    const queue = await caller(3).reviewQueue();
    expect(queue.items).toHaveLength(1);
    expect(queue.items[0].reports[0].reason).toBe("Nudity and sexual content");
    await caller(3).review({
      clipId: 4,
      approve: false,
      reason: "Nudity in exported video",
    });
    expect(state.clip.status).toBe("rejected");
    expect(state.posts[0].isFlagged).toBe(true);
    expect(state.reports[0].resolvedAt).toBeInstanceOf(Date);
    await expect(caller(2).get({ clipId: 4 })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      caller(3).review({ clipId: 4, approve: true }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

let server: Server, baseUrl: string, temp: string;
const previousStorage = process.env.DANCE_LIVE_STORAGE_PATH,
  previousMedia = process.env.MEDIA_STORAGE_PATH;
describe("D&L backend loopback authenticated no-store media, no remote calls", () => {
  beforeAll(async () => {
    temp = await mkdtemp(path.join(os.tmpdir(), "dance-api-"));
    process.env.DANCE_LIVE_STORAGE_PATH = path.join(temp, "private");
    process.env.MEDIA_STORAGE_PATH = path.join(temp, "public");
    const files = clipMediaPaths(fileKey);
    await mkdir(files.directory, { recursive: true });
    await writeFile(files.video, Buffer.alloc(4096, 42));
    await writeFile(files.thumbnail, Buffer.alloc(32, 2));
    const app = express();
    registerDanceLiveMedia(app);
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as any).port}/api/dance-live/media/4`;
  });
  afterAll(async () => {
    if (server)
      await new Promise<void>((resolve) => server.close(() => resolve()));
    if (temp) await rm(temp, { recursive: true, force: true });
    if (previousStorage === undefined)
      delete process.env.DANCE_LIVE_STORAGE_PATH;
    else process.env.DANCE_LIVE_STORAGE_PATH = previousStorage;
    if (previousMedia === undefined) delete process.env.MEDIA_STORAGE_PATH;
    else process.env.MEDIA_STORAGE_PATH = previousMedia;
  });
  const media = (
    id: number | null,
    extra: Record<string, string> = {},
    method = "GET",
  ) =>
    fetch(`${baseUrl}/video`, {
      method,
      headers: {
        ...(id === null ? {} : { Cookie: `test-user=${id}` }),
        ...extra,
      },
    });
  it("denies guests and nonowners for draft/pending/rejected, while owner may preview", async () => {
    expect((await media(null)).status).toBe(401);
    for (const status of ["draft", "pending", "rejected"]) {
      state.clip.status = status;
      expect((await media(2)).status).toBe(404);
      const response = await media(1);
      expect(response.status).toBe(200);
      expect((await response.arrayBuffer()).byteLength).toBe(4096);
      expect(response.headers.get("Cache-Control")).toContain("no-store");
      expect(response.headers.get("Vary")).toContain("Cookie");
    }
  });
  it("enforces signed-in public/private accepted-friend/block/deleted/suspended-owner access", async () => {
    state.clip.status = "approved";
    expect((await media(2)).status).toBe(200);
    state.clip.audience = "private";
    expect((await media(2)).status).toBe(404);
    mocked.friends = true;
    expect((await media(2)).status).toBe(200);
    mocked.blocked = true;
    expect((await media(2)).status).toBe(404);
    mocked.blocked = false;
    mocked.users.get(1).deletedAt = new Date();
    expect((await media(1)).status).toBe(403);
    mocked.users.get(1).deletedAt = null;
    mocked.users.get(1).suspendedUntil = new Date(Date.now() + 60_000);
    expect((await media(3)).status).toBe(404);
  });
  it("serves safe single ranges/HEAD and rejects invalid ranges or raw source aliases", async () => {
    const response = await media(1, { Range: "bytes=8-15" });
    expect(response.status).toBe(206);
    expect(response.headers.get("Content-Range")).toBe("bytes 8-15/4096");
    expect((await response.arrayBuffer()).byteLength).toBe(8);
    expect((await media(1, { Range: "bytes=99999-" })).status).toBe(416);
    expect((await media(1, { Range: "bytes=0-1,2-3" })).status).toBe(416);
    const head = await media(1, {}, "HEAD");
    expect(head.status).toBe(200);
    expect(head.headers.get("Content-Length")).toBe("4096");
    expect((await head.arrayBuffer()).byteLength).toBe(0);
    expect(
      (await fetch(`${baseUrl}/source`, { headers: { Cookie: "test-user=1" } }))
        .status,
    ).toBe(404);
  });
  it("records protected review delivery evidence, then allows explicit admin approval", async () => {
    pending(false);
    const response = await media(3);
    expect(response.status).toBe(200);
    await response.arrayBuffer();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(state.views).toHaveLength(1);
    expect((await caller(3).review({ clipId: 4, approve: true })).status).toBe(
      "approved",
    );
  });
  it("account purge removes private files and additive rows idempotently", async () => {
    pending();
    state.reports.push({ id: 8, clipId: 4, reporterId: 2, reason: "Nudity" });
    viewed();
    await purgeDanceLiveAccount(1);
    expect(state.clip).toBeNull();
    expect(state.reports).toHaveLength(0);
    expect(state.views).toHaveLength(0);
    await purgeDanceLiveAccount(1);
  });
});
