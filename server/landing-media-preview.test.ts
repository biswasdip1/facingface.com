import { withoutPostPermalinkEdits } from "./test-support/post-permalink";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { PgDialect } from "drizzle-orm/pg-core";
import { landingPreviewImage } from "../shared/landingPreviewMedia";
import { parseYouTubeUrl as sharedParser } from "../shared/youtube";
import { parseYouTubeUrl as clientParser } from "../client/src/lib/youtube";
import { toLandingPreviewPost, getLandingPreviewPosts, type LandingPreviewRow } from "./landingPreview";
import * as db from "./db";

// Offline pure projection and captured SQL only: no connection, media or HTTP.
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const ID = "dQw4w9WgXcQ";
const thumbnail = { url: `https://img.youtube.com/vi/${ID}/hqdefault.jpg`, kind: "video-poster" };
const now = new Date("2026-12-07T12:00:00Z");
const media = { imageUrl: null, mediaType: null, text: null };
const row = (changes: Partial<LandingPreviewRow> = {}): LandingPreviewRow => ({
  id: 1, createdAt: new Date("2026-12-06T12:00:00Z"),
  audience: "public", pageId: null, linkSiteName: null, isFlagged: false,
  scheduledAt: null, resharedFromId: null, deletionScheduledAt: null,
  authorDeletedAt: null, authorSuspendedUntil: null, hasOpenReport: false,
  authorName: "Synthetic member", authorAvatar: null, authorIsVerified: false,
  ...media, text: "Synthetic public article", ...changes,
});
afterEach(() => vi.restoreAllMocks());

describe("landing article and video still-image projection", () => {
  it("includes a stored article featured image without exposing its metadata row", () => {
    const result = toLandingPreviewPost(row({ linkUrl: "https://news.example.invalid/article", linkImage: "https://cdn.example.invalid/featured.jpg" }), now)!;
    expect(result.image).toEqual({ url: "https://cdn.example.invalid/featured.jpg", kind: "article" });
    expect(Object.keys(result).sort()).toEqual(["author", "createdAt", "excerpt", "id", "image"]);
    expect(result).not.toHaveProperty("linkUrl");
    expect(result).not.toHaveProperty("linkImage");
  });

  it.each([
    `https://youtu.be/${ID}?si=qa`, `https://www.youtu.be/${ID}/`,
    `https://www.youtube.com/watch?v=${ID}&t=30`, `https://m.youtube.com/watch?v=${ID}`,
    `https://youtube.com/shorts/${ID}`, `https://music.youtube.com/watch?v=${ID}`,
    `https://youtube.com/live/${ID}`, `https://youtube.com/embed/${ID}`,
    `https://www.youtube-nocookie.com/embed/${ID}`,
  ])("generates a fixed-host still for URL-only legacy video posts: %s", url => {
    expect(landingPreviewImage({ ...media, text: `नेपाली भिडियो\n${url}` })).toEqual(thumbnail);
    expect(landingPreviewImage({ ...media, linkUrl: url })).toEqual(thumbnail);
  });

  it("uses a saved link even if it is after the displayed excerpt, and scans beyond a first article URL", () => {
    expect(toLandingPreviewPost(row({ text: "x".repeat(1000), linkUrl: `https://youtu.be/${ID}` }), now)?.image).toEqual(thumbnail);
    expect(landingPreviewImage({ ...media, text: `https://example.invalid/article\nhttps://youtu.be/${ID}` })).toEqual(thumbnail);
  });

  it("finds legacy links after or across the 280-character excerpt boundary without publishing scan text", () => {
    for (const prefix of [270, 281, 1000]) {
      const mediaText = "x".repeat(prefix) + `\nhttps://youtu.be/${ID}\nDETECTION_ONLY_SENTINEL`;
      const result = toLandingPreviewPost(row({ text: mediaText.slice(0, 280), mediaText }), now)!;
      expect(result.image).toEqual(thumbnail);
      expect(result.excerpt.length).toBeLessThanOrEqual(280);
      expect(result).not.toHaveProperty("mediaText");
      expect(JSON.stringify(result)).not.toContain("DETECTION_ONLY_SENTINEL");
    }
  });

  it.each([
    `https://youtube.com.evil.invalid/watch?v=${ID}`, `https://notyoutube.com/watch?v=${ID}`,
    `https://user:pass@youtube.com/watch?v=${ID}`, `https://youtube.com:8443/watch?v=${ID}`,
    `https://youtu.be/${ID}/extra`, `https://youtu.be/not-valid`,
    `javascript:alert(1)`, `//youtube.com/watch?v=${ID}`,
  ])("does not generate thumbnails from lookalike/unsafe links: %s", url => {
    expect(landingPreviewImage({ ...media, linkUrl: url })).toBeNull();
  });

  it.each(["javascript:alert(1)", "//cdn.example.invalid/a.jpg", "http://cdn.example.invalid/a.jpg", "https://user:pass@cdn.example.invalid/a.jpg", "/\\evil", "x".repeat(2049)])("rejects unsafe article image %s", linkImage => {
    expect(landingPreviewImage({ ...media, linkImage })).toBeNull();
  });

  it("preserves uploaded photo/video-poster priority and never publishes raw video media", () => {
    const extras = { linkUrl: `https://youtu.be/${ID}`, linkImage: "/featured.jpg" };
    expect(landingPreviewImage({ ...media, ...extras, imageUrl: "/photo.jpg", mediaType: "image" })).toEqual({ url: "/photo.jpg", kind: "photo" });
    expect(landingPreviewImage({ ...media, ...extras, imageUrl: "/poster.jpg", mediaType: "video" })).toEqual({ url: "/poster.jpg", kind: "video-poster" });
    expect(landingPreviewImage({ ...media, mediaType: "video" })).toBeNull();
  });

  it("gracefully leaves text-only and metadata-missing posts without invented article artwork", () => {
    expect(toLandingPreviewPost(row(), now)?.image).toBeNull();
    expect(toLandingPreviewPost(row({ text: "", linkImage: "/article.jpg" }), now)?.image?.kind).toBe("article");
    expect(toLandingPreviewPost(row({ text: "", linkImage: null }), now)).toBeNull();
  });

  it.each([{ audience: "private" }, { pageId: 1 }, { linkSiteName: "group:1" }, { isFlagged: true }, { hasOpenReport: true }])("never adds imagery to an ineligible post %j", change => {
    expect(toLandingPreviewPost(row({ ...change, linkImage: "/featured.jpg", linkUrl: `https://youtu.be/${ID}` }), now)).toBeNull();
  });

  it("performs no metadata/media requests while projecting URL-only posts", () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    expect(landingPreviewImage({ ...media, linkUrl: `https://youtu.be/${ID}` })).toEqual(thumbnail);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("compatibility and retained behavior", () => {
  it("projects optional link fields through legacy-safe bounded JSON keys", async () => {
    let fields: Record<string, any> = {};
    const query = { from: () => query, innerJoin: () => query, where: () => query, orderBy: () => query, limit: async () => [] };
    vi.spyOn(db, "getDb").mockResolvedValue({ select: (value: typeof fields) => { fields = value; return query; } } as never);
    await getLandingPreviewPosts();
    const dialect = new PgDialect();
    for (const key of ["linkUrl", "linkImage"]) {
      const sql = dialect.sqlToQuery(fields[key]).sql;
      expect(sql).toContain(`to_jsonb("posts") ->> '${key}'`);
      expect(sql).toContain("LEFT(");
      expect(sql).not.toContain(`"posts"."${key}"`);
    }
    expect(dialect.sqlToQuery(fields.mediaText).sql).toBe('LEFT("posts"."text", 8192)');
    expect(dialect.sqlToQuery(fields.text).sql).toBe('LEFT("posts"."text", 280)');
    expect(fields).not.toHaveProperty("mediaUrl");
    expect(fields).not.toHaveProperty("email");
  });

  it("shares the exact preexisting strict YouTube parser without changing client API", () => {
    expect(clientParser).toBe(sharedParser);
    expect(hash(read("shared/youtube.ts"))).toBe("ae8a7bdea733f132ee87ecd2d99fa005a87b9b67069f618ff22dafecdf77acaf");
  });

  it("keeps sign-in gating, still-only media, graceful image failure and the one-minute refresh", () => {
    const ui = read("client/src/components/LandingPostPreview.tsx");
    expect(ui).toContain('data-testid="landing-preview-media"');
    expect(ui).toContain('data-media-kind={kind}');
    expect(ui).toContain("Image unavailable");
    expect(ui).toContain("Video · sign in to watch");
    expect(ui).toContain("onRequestSignIn()");
    expect(ui).not.toMatch(/<video|<audio|<iframe|href=|dangerouslySetInnerHTML/);
    expect(read("shared/landingPreview.ts")).toContain("LANDING_PREVIEW_REFRESH_MS = 60_000");
  });

  it("preserves cumulative Page/Group/Profile/feed/composer/auth/backend/schema/dependency behavior", () => {
    const frozen = {
      "client/src/pages/PageView.tsx": "29988cf9d61ee21d0735cc7df0ff4de49fa52dac235a53fc19a0a0a991fb49f7",
      "client/src/pages/GroupView.tsx": "ef7075f9c7cb3689b9da84d27d52259c46d62ca41e17492e46c668c9965888ef",
      "client/src/pages/Profile.tsx": "e6f23eb0dfbdad52cf44d27271bb5922035cd55195e55663c8cafb5b5926e726",
      "client/src/pages/Feed.tsx": "b123bd272f802028c8f21e0053131d43e4454c130cf36327bdb63c1be1ce57d3",
      "client/src/pages/Landing.tsx": "1fa1584e9631670e5fd4f56f64143f105d9442ab1cef495ebb1a56dcb768a511",
      "client/src/components/CreatePost.tsx": "066d0fc60f1c07bedb63b5e23bd77743582dd8d889f471410490528f13d033d3",
      "client/src/components/LandingPostPreview.module.css": "ab614a6e2d76312768bbb593b3c6fd588694f6acd77b68246afaa9ce8b71b0e9",
      "server/routers.ts": "00c1e987e2545072ed7071cf119f42e52f6560b92e15eca71d75afa679288ee4",
      "server/db.ts": "cf10a8f3601319c0e4a11ff53969006081ad23ec014214afa702eeeb72837bc2",
      "server/landingRouter.ts": "b8891a1dc958fd299d33c5080323210d8b3546be01c7a65a09a0591df19db969",
      "drizzle/schema.ts": "d08f4a66c5fc79206e493be4e61c323fe44cb85cc91ef2b220ccdec56e6fff4b",
      "package.json": "e2583bffded7d28f3a4175c7570b569f56b33948e7562678f30913217c3b46ec",
      "package-lock.json": "0c37bd5e6b85b5c01f60711665775cae061f7f6beb55cf1faa7e116cf1e2992d",
      "render.yaml": "d83ac36aeacd4d3331d578f6b3769c0955630b6d14105f34ea0787779f628887",
    };
    for (const [path, expected] of Object.entries(frozen)) expect(hash(withoutPostPermalinkEdits(path, read(path))), path).toBe(expected);
  });
});
