import express from "express";
import { load } from "cheerio";
import { readFileSync } from "node:fs";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createPostSharePreviewMiddleware, loadPostSharePreview, renderPostShareHtml,
  resolvePostShareHtml, safePostShareImageUrl, POST_SHARE_BODY_LIMIT,
  POST_SHARE_DEFAULT_IMAGE, POST_SHARE_ORIGIN,
  type PostShareDependencies, type SharePage, type SharePost,
} from "./postSharePreview";

const post = (changes: Partial<SharePost> = {}): SharePost => ({
  id: 42, pageId: 7, text: "An article about community\n\nThe complete second paragraph.",
  isFlagged: false, scheduledAt: null, deletionScheduledAt: null, resharedFromId: null,
  mediaType: "photo", mediaUrl: "/media/posts/article.jpg", ...changes,
});
const page = (changes: Partial<SharePage> = {}): SharePage => ({
  id: 7, name: "Community Page", visibility: "public", isSuspended: false, suspendedAt: null, ...changes,
});
const dependencies = (p: SharePost | null | undefined = post(), pg: SharePage | null = page()) => ({
  getPostForViewer: vi.fn(async (_id: number, _viewer: null): Promise<SharePost | null | undefined> => p),
  getOrgPageById: vi.fn(async (_id: number) => pg),
});
const baseTemplate = readFileSync(new URL("../client/index.html", import.meta.url), "utf8");
// Exercise built-HTML structure without building, launching Vite or production startup.
const template = baseTemplate.replace("</head>", `<link rel="canonical" href="https://old.invalid/">
<meta property="OG:TITLE" content="OLD_SENTINEL"><meta name="og:image" content="OLD_SENTINEL">
<meta property="twitter:image" content="OLD_SENTINEL"><meta name="robots" content="index">
<script type="module" src="/assets/index-fixture.js"></script><script>window.fixture = "<safe>";</script></head>`);
const article = async (p = post()) => {
  const result = await loadPostSharePreview("/post/42?media=2", dependencies(p));
  expect(result?.kind).toBe("article");
  if (result?.kind !== "article") throw new Error("Expected article fixture");
  return result;
};

const unsafeImages = [
  "javascript:alert(1)", "data:image/png;base64,a", "file:///a.jpg", "blob:https://example.invalid/id",
  "//cdn.example.invalid/a.jpg", "/\\evil.invalid/a.jpg", "/media/a\n.jpg", "https://user:pass@cdn.example.invalid/a.jpg",
  "https://localhost/a.jpg", "https://localhost./a.jpg", "http://127.0.0.1/a.jpg", "http://127.1/a.jpg",
  "http://2130706433/a.jpg", "http://0x7f000001/a.jpg", "http://10.2.3.4/a.jpg", "http://172.31.0.1/a.jpg",
  "http://192.168.1.1/a.jpg", "http://169.254.169.254/a.jpg", "http://100.64.1.1/a.jpg", "http://198.18.0.1/a.jpg",
  "http://0.0.0.0/a.jpg", "http://224.1.1.1/a.jpg", "http://[::1]/a.jpg", "http://[::ffff:127.0.0.1]/a.jpg",
  "https://printer.local/a.jpg", "https://media.internal/a.jpg", "https://intranet/a.jpg", "http://127.0.0.1.nip.io/a.jpg",
  "https://cdn.example.invalid:8443/a.jpg", "/api/media/a.jpg", "/media/private/a.jpg", "/media/protected/a.jpg",
  "/media/signed/a.jpg", "/manus-storage/a.jpg", "/media/%70rivate/a.jpg", "/media/%2570rivate/a.jpg",
  "/media/%5cevil/a.jpg", "/media/%00a.jpg", "/media/%ZZ.jpg", "/media/a.mp4", "/media/a.webm", "/media/a.svg",
  "https://cdn.example.invalid/a.jpg?token=SECRET", "/media/a.jpg?X-Amz-Signature=SECRET",
  "/media/a.jpg?X-Goog-Credential=SECRET", "/media/a.jpg?Policy=SECRET", "/media/a.jpg?sig=SECRET",
  "/media/a.jpg?expires=123", "/media/a.jpg?access_key=SECRET", "/media/a.jpg?redirect=https://evil.invalid",
  "/media/a.jpg?w=token%3DSECRET", "x".repeat(2049),
  "/manus-storage/private/3/post-a.webp", "/manus-storage/media/3/private/post-a.webp",
  "/manus-storage/media/3/post-a.webp?token=SECRET", "/manus-storage/media/3/post-a.mp4",
  "/manus-storage/media/2147483648/post-a.webp", "https://other.invalid/manus-storage/media/3/post-a.webp",
];

describe("saved public Page image policy (no fetch or URL probing)", () => {
  it.each(unsafeImages)("rejects %s", image => expect(safePostShareImageUrl(image)).toBeNull());
  it.each([
    ["/media/posts/a.jpg", `${POST_SHARE_ORIGIN}/media/posts/a.jpg`],
    ["https://cdn.example.invalid/photo.jpg?w=1200&fit=cover", "https://cdn.example.invalid/photo.jpg?w=1200&fit=cover"],
    ["http://cdn.example.invalid/photo.jpg", "http://cdn.example.invalid/photo.jpg"],
    ["https://8.8.8.8/photo.jpg", "https://8.8.8.8/photo.jpg"],
    ["/brand/a.jpg?v=20261103#fragment", `${POST_SHARE_ORIGIN}/brand/a.jpg?v=20261103`],
    ["/manus-storage/media/3/post-1700000000000-a1b2.webp", `${POST_SHARE_ORIGIN}/manus-storage/media/3/post-1700000000000-a1b2.webp`],
    [`${POST_SHARE_ORIGIN}/manus-storage/media/3/post-a.webp`, `${POST_SHARE_ORIGIN}/manus-storage/media/3/post-a.webp`],
    ["https://facingface.com/manus-storage/media/3/post-a.webp", "https://facingface.com/manus-storage/media/3/post-a.webp"],
  ])("accepts public absolute/root-relative URL %s", (input, expected) => {
    expect(safePostShareImageUrl(input)).toBe(expected);
  });
  it.each([
    { changes: { mediaType: "image", mediaUrl: "/media/first.jpg" }, image: "/media/first.jpg" },
    { changes: { mediaUrl: "javascript:alert(1)", photo2Url: "/media/second.jpg" }, image: "/media/second.jpg" },
    { changes: { mediaType: "video", mediaUrl: "/media/video.mp4", photo2Url: "/media/second.jpg" }, image: "/media/second.jpg" },
    { changes: { mediaType: "video", mediaUrl: "/media/video.mp4", photo3Url: "/media/third.jpg" }, image: "/media/third.jpg" },
    { changes: { mediaType: "video", mediaUrl: "/media/video.mp4", linkImage: "/media/link.jpg" }, image: "/media/link.jpg" },
    { changes: { mediaUrl: "/manus-storage/media/3/post-a.webp" }, image: "/manus-storage/media/3/post-a.webp" },
  ])("selects a suitable photo in priority order: $image", async ({ changes, image }) => {
    expect((await article(post(changes))).image).toBe(POST_SHARE_ORIGIN + image);
  });
  it.each([
    { mediaUrl: null }, { mediaType: "video", mediaUrl: "/media/video.mp4" },
    { mediaType: "audio", mediaUrl: "/media/audio.mp3" },
    { mediaUrl: "javascript:alert(1)", photo2Url: "/media/private/a.jpg", linkImage: "/media/a.jpg?token=SECRET" },
    { mediaUrl: "/media/a.mp4", linkImage: "/media/a.webm" },
  ])("uses the existing FacingFace fallback without a usable image", async changes => {
    expect((await article(post(changes))).image).toBe(POST_SHARE_DEFAULT_IMAGE);
  });
});

describe("anonymous Page-only loading", () => {
  it("always uses null viewer and loads the explicitly identified Page", async () => {
    const deps = dependencies();
    const result = await loadPostSharePreview("/post/42?media=1&viewer=123", deps);
    expect(result?.kind).toBe("article");
    expect(deps.getPostForViewer.mock.calls).toEqual([[42, null]]);
    expect(deps.getOrgPageById.mock.calls).toEqual([[7]]);
    expect(JSON.stringify(result)).not.toContain("viewer");
  });
  it("supports the existing legacy Page marker", async () => {
    expect((await article(post({ pageId: null, linkSiteName: "page:7" }))).canonical).toBe(`${POST_SHARE_ORIGIN}/post/42`);
  });
  it.each(["/post", "/post/", "/post/0", "/post/-1", "/post/01", "/post/1.2", "/post/42/extra", "/post/%34%32",
    "/post/42%0a", "/post/Infinity", "/post/9007199254740992", "/post/2147483648"]) ("rejects invalid ID %s without data access", async url => {
    const deps = dependencies();
    expect(await loadPostSharePreview(url, deps)).toEqual({ kind: "generic", status: 404 });
    expect(deps.getPostForViewer).not.toHaveBeenCalled();
    expect(deps.getOrgPageById).not.toHaveBeenCalled();
  });
  it.each(["/", "/page/7", "/posts/42", "/api/posts/42"]) ("leaves nonpost route %s untouched", async url => {
    const deps = dependencies();
    expect(await resolvePostShareHtml(url, template, deps)).toBeNull();
    expect(deps.getPostForViewer).not.toHaveBeenCalled();
  });
  it.each([null, undefined])("uses generic 404 for absent or anonymously denied records", async value => {
    const deps = dependencies();
    deps.getPostForViewer.mockResolvedValue(value);
    expect(await loadPostSharePreview("/post/42", deps)).toEqual({ kind: "generic", status: 404 });
  });
  it.each([
    { isFlagged: true }, { scheduledAt: new Date("2999-01-01") }, { scheduledAt: new Date(0) },
    { deletionScheduledAt: new Date(0) }, { resharedFromId: 99, text: "PRIVATE ORIGINAL", linkImage: "/media/PRIVATE.jpg" },
  ])("does not publish restricted Page records", async changes => {
    expect(await loadPostSharePreview("/post/42", dependencies(post(changes)))).toEqual({ kind: "generic", status: 403 });
  });
  it.each([
    { pageId: 0 }, { pageId: -1 }, { pageId: 1.5 }, { pageId: NaN }, { pageId: 2147483648 },
    { pageId: null, linkSiteName: "page:bad" }, { pageId: null, linkSiteName: "page:01" },
  ])("rejects malformed Page identity", async changes => {
    const deps = dependencies(post(changes));
    expect(await loadPostSharePreview("/post/42", deps)).toEqual({ kind: "generic", status: 404 });
    expect(deps.getOrgPageById).not.toHaveBeenCalled();
  });
  it.each([
    { visibility: "private" }, { visibility: "unknown" }, { visibility: null },
    { isSuspended: true }, { suspendedAt: new Date(0) },
  ])("requires an explicitly public, unsuspended Page", async changes => {
    expect(await loadPostSharePreview("/post/42", dependencies(post(), page(changes)))).toEqual({ kind: "generic", status: 403 });
  });
  it("does not render missing or mismatched records", async () => {
    for (const deps of [dependencies(post(), null), dependencies(post(), page({ id: 8 })), dependencies(post({ id: 43 }))]) {
      expect(await loadPostSharePreview("/post/42", deps)).toEqual({ kind: "generic", status: 404 });
    }
  });
  it.each(["public", "private"])("never previews even an authorized %s personal Feed post", async audience => {
    const deps = dependencies({ ...post({ pageId: null, text: "FEED SECRET", linkImage: "/media/FEED.jpg" }), audience } as SharePost);
    expect(await loadPostSharePreview("/post/42", deps)).toEqual({ kind: "generic", status: 200 });
    expect(deps.getOrgPageById).not.toHaveBeenCalled();
  });
  it.each(["getPostForViewer", "getOrgPageById"] as const)("returns generic 503 on %s failure", async method => {
    const deps = dependencies();
    deps[method].mockRejectedValue(new Error("DATABASE PASSWORD AND PRIVATE POST"));
    const result = await resolvePostShareHtml("/post/42", template, deps);
    expect(result?.status).toBe(503);
    expect(result?.html).not.toContain("DATABASE PASSWORD");
    expect(result?.headers["Cache-Control"]).toContain("no-store");
  });
  it("uses authored first-line titles and saved title for URL-only shares", async () => {
    expect((await article(post({ linkTitle: "Publisher title" }))).title).toBe("An article about community");
    expect((await article(post({ text: "https://news.example.invalid/article", linkTitle: "Publisher title" }))).title).toBe("Publisher title");
    const empty = await article(post({ text: null, linkTitle: null, linkDescription: null }));
    expect(empty.title).toBe("Post from Community Page");
    expect(empty.description).toContain("Community Page");
  });
  it("bounds full body, title and description without serializing private fields", async () => {
    const result = await article(post({ text: "A".repeat(100_000) }));
    expect(result.body).toHaveLength(POST_SHARE_BODY_LIMIT);
    expect(result.title.length).toBeLessThanOrEqual(160);
    expect(result.description.length).toBeLessThanOrEqual(280);
    expect(Object.keys(result).sort()).toEqual(["body", "canonical", "description", "image", "kind", "pageName", "status", "title"]);
  });
});

describe("initial HTML escaping and replacement", () => {
  it("replaces all global metadata duplicates, preserves scripts and places real article inside root", async () => {
    const html = renderPostShareHtml(template, await article());
    const $ = load(html);
    expect($("title")).toHaveLength(1);
    expect($("title").text()).toBe("An article about community");
    for (const name of ["type", "url", "site_name", "title", "description", "image"]) {
      expect($(`meta[property='og:${name}']`)).toHaveLength(1);
    }
    for (const name of ["card", "title", "description", "image"]) expect($(`meta[name='twitter:${name}']`)).toHaveLength(1);
    expect($("meta[property='og:image:width'], meta[property='og:image:alt']")).toHaveLength(0);
    expect($("link[rel='canonical']")).toHaveLength(1);
    expect($("link[rel='canonical']").attr("href")).toBe(`${POST_SHARE_ORIGIN}/post/42`);
    expect($("meta[property='og:type']").attr("content")).toBe("article");
    expect($("meta[name='twitter:card']").attr("content")).toBe("summary_large_image");
    expect($("#root > article[data-post-share-fallback]")).toHaveLength(1);
    expect($("#root").text()).toContain("The complete second paragraph.");
    expect($("article").parent().attr("id")).toBe("root");
    expect($("script[src='/src/main.tsx']")).toHaveLength(1);
    expect($("script[src='/assets/index-fixture.js']")).toHaveLength(1);
    expect(html).toContain('window.fixture = "<safe>";');
    expect(html).toContain('/manifest.webmanifest?v=faces-20261103');
    expect(html).not.toContain("OLD_SENTINEL");
    // React createRoot clears the fallback without requiring special client changes.
    $("#root").empty();
    expect($("article[data-post-share-fallback]")).toHaveLength(0);
  });
  it("escapes text, Page name and attribute injection without interpreting raw HTML", async () => {
    const attack = '<script>alert("XSS")</script> & <img src=x onerror="alert(1)">\n\n</title><meta name="hacked" content="yes">';
    const result = await loadPostSharePreview("/post/42", dependencies(post({ text: attack }), page({ name: '<svg onload="evil()">' })));
    if (!result) throw new Error("Missing fixture");
    const html = renderPostShareHtml(template, result);
    const $ = load(html);
    expect($("#root script, #root svg, #root img[onerror], meta[name=hacked]")).toHaveLength(0);
    expect($("article > p").map((_, element) => $(element).text()).get().join("\n\n")).toBe(attack);
    expect($("title").text()).toContain('<script>alert("XSS")</script>');
    expect($("meta[property='og:title']").attr("content")).toContain('<script>alert("XSS")</script>');
    expect($("script")).toHaveLength(load(template)("script").length);
  });
  it("generic shells have no article or canonical, are noindex and retain scripts", () => {
    const html = renderPostShareHtml(template, { kind: "generic", status: 403 });
    const $ = load(html);
    expect($("#root").html()).toBe("");
    expect($("link[rel=canonical], meta[property='og:url']")).toHaveLength(0);
    expect($("meta[name=robots]").attr("content")).toBe("noindex, nofollow");
    expect($("meta[property='og:image']").attr("content")).toBe(POST_SHARE_DEFAULT_IMAGE);
    expect($("script")).toHaveLength(load(template)("script").length);
  });
  it("wires dev after HTML transformation and production before static while keeping the original catchall", () => {
    const vite = readFileSync(new URL("./_core/vite.ts", import.meta.url), "utf8");
    expect(vite.indexOf("resolvePostShareHtml(url, page)")).toBeGreaterThan(vite.indexOf("vite.transformIndexHtml(url, template)"));
    expect(vite.indexOf("app.use(createPostSharePreviewMiddleware")).toBeLessThan(vite.indexOf("app.use(express.static(distPath))"));
    expect(vite).toContain('res.sendFile(path.resolve(distPath, "index.html"))');
    const source = readFileSync(new URL("./postSharePreview.ts", import.meta.url), "utf8");
    expect(source).toContain('await import("./db")');
    expect(source).not.toMatch(/^import .* from ["']\.\/db["']/m);
  });
});

describe("production-style Express initial HTML over an ephemeral loopback port", () => {
  let server: Server;
  let port: number;
  let deps: ReturnType<typeof dependencies>;
  beforeEach(() => { deps = dependencies(); });
  beforeAll(async () => {
    const app = express();
    const adapter: PostShareDependencies = {
      getPostForViewer: (id, viewer) => deps.getPostForViewer(id, viewer),
      getOrgPageById: id => deps.getOrgPageById(id),
    };
    app.use(createPostSharePreviewMiddleware(async () => template, adapter));
    app.get("*", (_req, res) => res.status(200).type("html").end(template));
    server = createServer(app);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  });
  const http = (path = "/post/42", ua = "Mozilla/5.0", method = "GET") => new Promise<{ status: number; headers: Record<string, unknown>; body: string }>((resolve, reject) => {
    const req = request({ hostname: "127.0.0.1", port, path, method, headers: {
      "User-Agent": ua, Host: "attacker.invalid", "X-Forwarded-Host": "localhost:9999",
      "X-Forwarded-Proto": "http", Cookie: "session=PRIVATE_SESSION",
    } }, res => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", chunk => { body += chunk; });
      res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end();
  });
  it.each(["Mozilla/5.0", "facebookexternalhit/1.1", "Twitterbot/1.0", "Googlebot"])("serves the same public initial article for %s without trusting Host/cookies", async ua => {
    const response = await http("/post/42?media=1&token=PRIVATE_QUERY", ua);
    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("text/html");
    expect(response.headers["cache-control"]).toContain("no-store");
    expect(response.headers["etag"]).toBeUndefined();
    expect(response.body).toContain("The complete second paragraph.");
    expect(response.body).toContain(`${POST_SHARE_ORIGIN}/media/posts/article.jpg`);
    expect(response.body).not.toMatch(/attacker\.invalid|localhost:9999|PRIVATE_SESSION|PRIVATE_QUERY/);
    expect(deps.getPostForViewer.mock.calls).toEqual([[42, null]]);
    expect(load(response.body)("meta[property='og:url']").attr("content")).toBe(`${POST_SHARE_ORIGIN}/post/42`);
  });
  it("emits the permanent brand image for an image-less Page", async () => {
    deps = dependencies(post({ mediaUrl: null }));
    const response = await http();
    expect(response.status).toBe(200);
    expect(load(response.body)("meta[property='og:image']").attr("content")).toBe(POST_SHARE_DEFAULT_IMAGE);
  });
  it("serves escaped article text and discards unsafe saved-image URLs", async () => {
    deps = dependencies(post({ text: '<script>PRIVATE_XSS()</script>\n\n<img onerror="PRIVATE_XSS()">',
      mediaUrl: "javascript:PRIVATE_XSS()", photo2Url: "/media/private/photo.jpg", linkImage: "/media/a.jpg?token=SECRET" }));
    const response = await http();
    const $ = load(response.body);
    expect(response.status).toBe(200);
    expect($("#root script, #root [onerror]")).toHaveLength(0);
    expect($("#root").text()).toContain("<script>PRIVATE_XSS()</script>");
    expect($("meta[property='og:image']").attr("content")).toBe(POST_SHARE_DEFAULT_IMAGE);
    expect(response.body).not.toMatch(/javascript:|token=SECRET|\/media\/private\//);
  });
  it("does not reuse public metadata after Page visibility changes", async () => {
    expect((await http()).body).toContain("The complete second paragraph.");
    deps = dependencies(post(), page({ visibility: "private" }));
    const response = await http();
    expect(response.status).toBe(403);
    expect(response.body).not.toContain("The complete second paragraph.");
    expect(response.headers["cache-control"]).toContain("no-store");
  });
  it.each([
    { label: "public Feed", p: post({ pageId: null }), pg: page(), status: 200 },
    { label: "authorized private Feed fixture", p: { ...post({ pageId: null }), audience: "private" } as SharePost, pg: page(), status: 200 },
    { label: "private Page", p: post(), pg: page({ visibility: "private" }), status: 403 },
    { label: "flagged", p: post({ isFlagged: true }), pg: page(), status: 403 },
    { label: "scheduled", p: post({ scheduledAt: new Date(0) }), pg: page(), status: 403 },
    { label: "suspended", p: post(), pg: page({ isSuspended: true }), status: 403 },
    { label: "missing", p: null, pg: page(), status: 404 },
    { label: "missing Page", p: post(), pg: null, status: 404 },
    { label: "reshare", p: post({ resharedFromId: 99 }), pg: page(), status: 403 },
  ])("keeps $label generic, noindex and no-store with status $status", async ({ p, pg, status }) => {
    deps = dependencies(p ? { ...p, text: "PRIVATE_ARTICLE_SENTINEL", mediaUrl: "/media/PRIVATE_IMAGE_SENTINEL.jpg" } : p, pg);
    const response = await http();
    expect(response.status).toBe(status);
    expect(response.body).not.toMatch(/PRIVATE_ARTICLE_SENTINEL|PRIVATE_IMAGE_SENTINEL/);
    expect(response.headers["cache-control"]).toContain("no-store");
    expect(response.headers["x-robots-tag"]).toBe("noindex, nofollow");
    const $ = load(response.body);
    expect($("#root").html()).toBe("");
    expect($("script[src='/src/main.tsx']")).toHaveLength(1);
    expect($("link[rel=canonical]")).toHaveLength(0);
  });
  it("returns nonsensitive 503 HTML on database failure", async () => {
    deps.getPostForViewer.mockRejectedValue(new Error("SECRET CONNECTION STRING"));
    const response = await http();
    expect(response.status).toBe(503);
    expect(response.body).not.toContain("SECRET CONNECTION STRING");
    expect(response.headers["cache-control"]).toContain("no-store");
  });
  it("returns 404 HTML for malformed IDs without querying", async () => {
    const response = await http("/post/%3Cscript%3E");
    expect(response.status).toBe(404);
    expect(response.body).not.toContain("%3Cscript%3E");
    expect(deps.getPostForViewer).not.toHaveBeenCalled();
  });
  it("HEAD has the same status/cache policy and no body", async () => {
    const response = await http("/post/42", "facebookexternalhit/1.1", "HEAD");
    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toContain("no-store");
    expect(response.body).toBe("");
  });
  it("keeps home HTML byte-identical and does not access data", async () => {
    const response = await http("/");
    expect(response.body).toBe(template);
    expect(deps.getPostForViewer).not.toHaveBeenCalled();
  });
});
