import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import ts from "typescript";
import {
  danceLiveBaseline,
  withoutDanceLiveEdits,
} from "./test-support/dance-live";

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const hash = (source: string | Buffer) =>
  createHash("sha256").update(source).digest("hex");

describe("Working Dance & Live integration and prior-feature preservation", () => {
  it("restores every prior byte outside exact authorized D&L integration edits", () => {
    for (const [path, baseline] of Object.entries(danceLiveBaseline)) {
      expect(hash(withoutDanceLiveEdits(path, read(path))), path).toBe(
        baseline.sha256,
      );
    }
  });

  it("rejects mutations inside an approved normalization region", () => {
    const [path, baseline] = Object.entries(danceLiveBaseline)[0];
    const source = read(path).replace(
      baseline.edits[0].new,
      baseline.edits[0].new + "unapproved",
    );
    // Added bytes must not disappear under normalization or pass the original hash.
    expect(hash(withoutDanceLiveEdits(path, source))).not.toBe(baseline.sha256);
  });

  it("mounts the real D&L page and keeps both legacy Reels routes", () => {
    const source = read("client/src/App.tsx");
    const ast = ts.createSourceFile(
      "App.tsx",
      source,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    const routes: string[] = [];
    const visit = (node: ts.Node) => {
      if (
        ts.isJsxAttribute(node) &&
        node.name.getText(ast) === "path" &&
        node.initializer &&
        ts.isStringLiteral(node.initializer)
      )
        routes.push(node.initializer.text);
      ts.forEachChild(node, visit);
    };
    visit(ast);
    expect(routes).toContain("/dance-live");
    expect(routes).toContain("/reels");
    expect(routes).toContain("/reels/:id");
    expect(source).toContain("component={DanceLive}");
    const manifest = JSON.parse(read("client/public/manus-routes.json"));
    expect(
      manifest.routes.some(
        (route: { path: string }) => route.path === "/dance-live",
      ),
    ).toBe(true);
  });

  it("puts D&L after desktop Home, replaces mobile Calls and restores Reels", () => {
    const desktop = read("client/src/components/NavBar.tsx");
    const items = desktop
      .split("// All nav items for desktop")[1]
      .split("// Shared dropdown content")[0];
    expect(items).toMatch(
      /label:\s*"Home"[\s\S]*?href:\s*"\/dance-live"[\s\S]*?label:\s*"Profile"/,
    );
    expect(desktop).toContain('label === "D&L" ? "Dance & Live (D&L)"');
    expect(desktop).not.toContain("><Clapperboard size={21}");
    expect(desktop).toContain('href: "/reels"');
    const mobile = read("client/src/components/MobileBottomNav.tsx");
    const nav = mobile.split("const NAV_ITEMS = [")[1].split("];", 1)[0];
    expect(nav.match(/href:/g)).toHaveLength(6);
    expect(
      [...nav.matchAll(/href: "([^"]+)"/g)].map((match) => match[1]),
    ).toEqual([
      "/",
      "/friends",
      "/messages",
      "/saved",
      "/dance-live",
      "/reels",
    ]);
    expect(mobile).toContain('"Dance & Live (D&L)"');
  });

  it("loads recording and Live tools only when their page section is selected", () => {
    const page = read("client/src/pages/DanceLive.tsx");
    expect(page).toContain(
      'lazy(() => import("@/components/danceLive/DanceStudio"))',
    );
    expect(page).toContain(
      'lazy(() => import("@/components/danceLive/GroupLive"))',
    );
    expect(page).toMatch(/tab\s*===\s*"create"\s*&&\s*\(?\s*<DanceStudio\b/);
    expect(page).toMatch(/tab\s*===\s*"live"\s*&&\s*\(?\s*<GroupLive\b/);
    expect(page).toContain('preload="none"');
    expect(read("client/src/pages/Feed.tsx")).not.toContain("dance-live/music");
  });

  it("installs exactly eight final MP3s with five Nepali and three English tracks", () => {
    const catalog = JSON.parse(
      read("client/public/dance-live/music/catalog.json"),
    );
    expect(catalog.tracks).toHaveLength(8);
    expect(
      catalog.tracks.filter(
        (track: { language: string }) => track.language === "Nepali",
      ),
    ).toHaveLength(5);
    expect(
      catalog.tracks.filter(
        (track: { language: string }) => track.language === "English",
      ),
    ).toHaveLength(3);
    const files = readdirSync(
      new URL("../client/public/dance-live/music/", import.meta.url),
    );
    expect(files.filter((file) => file.endsWith(".mp3"))).toHaveLength(8);
    for (const track of catalog.tracks) {
      expect(track.duration).toBe(31);
      expect(track.src).toBe(`/dance-live/music/${track.file}`);
      expect(
        hash(
          readFileSync(
            new URL(
              `../client/public/dance-live/music/${track.file}`,
              import.meta.url,
            ),
          ),
        ),
      ).toBe(track.sha256);
    }
    expect(
      files.some((file) => /master|transcript|\.wav$|\.py$/.test(file)),
    ).toBe(false);
  });

  it("registers protected APIs, additive schema and authenticated media before SPA serving", () => {
    const routes = read("server/routers.ts");
    expect(routes).toContain("danceLive: danceLiveRouter");
    expect(routes).toContain("danceLiveLive: danceLiveLiveRouter");
    const startup = read("server/_core/index.ts");
    expect(startup.indexOf("await ensureDanceLiveSchema()")).toBeLessThan(
      startup.indexOf("const app = express()"),
    );
    expect(startup.indexOf("await ensureDanceLiveLiveSchema(db)")).toBeLessThan(
      startup.indexOf("const app = express()"),
    );
    expect(startup.indexOf("registerDanceLiveMedia(app)")).toBeLessThan(
      startup.indexOf("serveStatic(app)"),
    );
  });

  it("uses persisted expiry in both legacy cleanup predicates and enforces metadata access", () => {
    const db = read("server/db.ts");
    const active = db
      .split("export async function getActiveLiveStreams()")[1]
      .split("export async function updateViewerCount", 1)[0];
    expect(
      active.match(
        /danceLiveExpirySql\(liveStreams.startedAt, liveStreams.id\)/g,
      ),
    ).toHaveLength(2);
    expect(active).not.toContain("Date.now() - LIVE_STREAM_DURATION_MS");
    const routes = read("server/routers.ts");
    expect(routes).toContain(
      "canAccessDanceLiveStream(input.streamId, ctx.user?.id)",
    );
    expect(routes).toContain(
      "streams.map(s => canAccessDanceLiveStream(s.id, ctx.user?.id))",
    );
    expect(routes).toContain("durationMs: LIVE_STREAM_DURATION_MS");
  });

  it("keeps administrator review explicit and provides copy/report/delete controls", () => {
    const page = read("client/src/pages/DanceLive.tsx");
    expect(page).toContain("I reviewed the video, its audio and caption");
    expect(page).toContain("disabled={busy || !reviewed}");
    expect(page).toContain("Awaiting family-friendly video and audio review");
    expect(page).toContain("navigator.clipboard.writeText(url)");
    expect(page).toContain("report.mutateAsync");
    expect(page).toContain("discard.mutateAsync");
    expect(page).not.toContain("autoPlay");
  });
});
