import type { RequestHandler } from "express";
import { load } from "cheerio";
import { isIP } from "node:net";
import { getPostPageId, getPostPath } from "../shared/postPermalink";

export const POST_SHARE_ORIGIN = "https://www.facingface.com";
export const POST_SHARE_DEFAULT_IMAGE = `${POST_SHARE_ORIGIN}/brand/facingface-share-20261103.jpg`;
export const POST_SHARE_BODY_LIMIT = 50_000;
const GENERIC_TITLE = "FacingFace — People meet people";
const GENERIC_DESCRIPTION = "Share moments, connect with friends and discover your community on FacingFace.";
const NO_STORE = "private, no-store, max-age=0";
const MAX_DATABASE_ID = 2_147_483_647;

// Structural types keep fixtures independent of the database, startup and secrets.
export type SharePost = {
  id: number;
  pageId?: number | null;
  linkSiteName?: string | null;
  isFlagged?: boolean | null;
  scheduledAt?: Date | null;
  deletionScheduledAt?: Date | null;
  resharedFromId?: number | null;
  text?: string | null;
  linkTitle?: string | null;
  linkDescription?: string | null;
  linkImage?: string | null;
  mediaType?: string | null;
  mediaUrl?: string | null;
  photo2Url?: string | null;
  photo3Url?: string | null;
};
export type SharePage = {
  id: number;
  name: string;
  visibility?: string | null;
  isSuspended?: boolean | null;
  suspendedAt?: Date | null;
};
export type PostShareDependencies = {
  getPostForViewer: (id: number, viewerId: null) => Promise<SharePost | undefined | null>;
  getOrgPageById: (id: number) => Promise<SharePage | undefined | null>;
};
export type PostSharePreview =
  | { kind: "generic"; status: 200 | 403 | 404 | 503 }
  | { kind: "article"; status: 200; canonical: string; title: string; description: string; image: string; body: string; pageName: string };

async function runtimeDependencies(): Promise<PostShareDependencies> {
  // Import only for an actual post request. Never read cookies or a viewer identity.
  const db = await import("./db");
  if (!(await db.getDb())) throw new Error("Preview unavailable");
  return { getPostForViewer: db.getPostForViewer, getOrgPageById: db.getOrgPageById };
}

function publicHost(host: string): boolean {
  const name = host.toLowerCase().replace(/\.$/, "");
  // IPv6 (including mapped IPv4) is conservatively omitted. No DNS/network probing.
  if (name.includes(":")) return false;
  if (isIP(name) === 4) {
    const [a, b] = name.split(".").map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && [0, 168].includes(b)) ||
      (a === 198 && [18, 19].includes(b)));
  }
  if (!name.includes(".") || !/^[a-z0-9.-]+$/.test(name) ||
    /(^|\.)(localhost|local|internal|intranet|lan|home|localdomain)$/.test(name)) return false;
  // Common wildcard DNS names are not suitable public media origins.
  return !/(^|\.)(nip\.io|sslip\.io|localtest\.me|lvh\.me)$/.test(name) &&
    name.split(".").every(part => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(part));
}

/** Lexical validation of saved metadata only; never fetch, resolve or sign a URL. */
export function safePostShareImageUrl(value: string | null | undefined): string | null {
  if (!value || value.length > 2048 || /[\\\u0000-\u0020\u007f]/.test(value)) return null;
  if (!value.startsWith("/") && !/^https?:\/\//i.test(value)) return null;
  if (value.startsWith("//")) return null;
  try {
    const url = new URL(value, POST_SHARE_ORIGIN);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      url.port || !publicHost(url.hostname)) return null;
    let pathname = url.pathname;
    // Decode nested encodings too; reject ambiguous paths rather than guessing.
    for (let i = 0; i < 3 && pathname.includes("%"); i++) pathname = decodeURIComponent(pathname);
    // Existing restored post photos use this anonymous disk/S3 redirect route.
    // Permit only a known production-origin image key, never arbitrary storage.
    const legacyPhoto = /^\/manus-storage\/media\/([1-9]\d{0,9})\/[a-z0-9][a-z0-9._-]{0,180}\.(?:webp|png|jpe?g|gif|avif)$/i.exec(pathname);
    const publicLegacyPhoto = legacyPhoto != null && Number(legacyPhoto[1]) <= MAX_DATABASE_ID &&
      [POST_SHARE_ORIGIN, "https://facingface.com"].includes(url.origin);
    const checkedPath = publicLegacyPhoto ? pathname.slice("/manus-storage".length) : pathname;
    if (pathname.includes("%") || /[\\\u0000-\u0020\u007f?#]/.test(pathname) ||
      /(^|\/)(?:private|protected|authenticated|auth|secure|signed|presigned|token|signature|credentials|secret|api|manus-storage)(?:[\/._-]|$)/i.test(checkedPath) ||
      /\.(?:mp4|mov|webm|m3u8|mp3|wav|ogg|svg|html?)(?:$|\/)/i.test(pathname)) return null;
    // Only innocuous image transformations/versioning: unknown keys may be credentials.
    for (const [key, parameter] of url.searchParams) {
      if (!/^(?:w|h|width|height|fit|format|fm|q|quality|auto|crop|dpr|v|version)$/i.test(key) ||
        !/^[a-z0-9.,:_-]{1,80}$/i.test(parameter)) return null;
    }
    url.hash = "";
    return url.href;
  } catch { return null; }
}

function articleImage(post: SharePost): string {
  const candidates = [
    /^(photo|image)$/i.test(post.mediaType ?? "") ? post.mediaUrl : null,
    post.photo2Url, post.photo3Url, post.linkImage,
  ];
  for (const candidate of candidates) {
    const safe = safePostShareImageUrl(candidate);
    if (safe) return safe;
  }
  return POST_SHARE_DEFAULT_IMAGE;
}

function cleanText(value: string | null | undefined, limit: number): string {
  return (value ?? "").slice(0, limit).replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
}
function compact(value: string, limit: number): string {
  const text = value.replace(/\s+/g, " ").trim();
  return text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text;
}

/** Null means this is not a post route; failures contain no record/error details. */
export async function loadPostSharePreview(
  requestUrl: string,
  dependencies?: PostShareDependencies,
): Promise<PostSharePreview | null> {
  const pathname = requestUrl.split("?")[0];
  if (pathname !== "/post" && !pathname.startsWith("/post/")) return null;
  const match = /^\/post\/([1-9]\d*)\/?$/.exec(pathname);
  const id = match ? Number(match[1]) : NaN;
  if (!Number.isSafeInteger(id) || id > MAX_DATABASE_ID) return { kind: "generic", status: 404 };
  try {
    const deps = dependencies ?? await runtimeDependencies();
    const post = await deps.getPostForViewer(id, null);
    // The access helper cannot distinguish denied from missing; do not query raw posts.
    if (!post || post.id !== id) return { kind: "generic", status: 404 };
    const pageId = getPostPageId(post);
    if (pageId == null) {
      if (post.pageId != null || post.linkSiteName?.startsWith("page:")) return { kind: "generic", status: 404 };
      // Even a public personal Feed must remain a generic, usable sign-in shell.
      return { kind: "generic", status: 200 };
    }
    if (pageId > MAX_DATABASE_ID) return { kind: "generic", status: 404 };
    if (post.isFlagged || post.scheduledAt != null || post.deletionScheduledAt != null) return { kind: "generic", status: 403 };
    const page = await deps.getOrgPageById(pageId);
    if (!page || page.id !== pageId) return { kind: "generic", status: 404 };
    if (page.visibility !== "public" || page.isSuspended || page.suspendedAt != null) return { kind: "generic", status: 403 };
    // Do not borrow an original's text/photos, even when copied onto a reshare row.
    if (post.resharedFromId != null) return { kind: "generic", status: 403 };
    const body = cleanText(post.text, POST_SHARE_BODY_LIMIT);
    const pageName = compact(cleanText(page.name, 200), 100) || "FacingFace Page";
    const firstLine = body.split("\n").map(line => line.trim()).find(Boolean) ?? "";
    const linkTitle = compact(cleanText(post.linkTitle, 1000), 160);
    // URL-only shares use the publisher's saved title; authored text takes precedence.
    const textTitle = firstLine && !/^https?:\/\/\S+$/i.test(firstLine) ? firstLine : "";
    const title = compact(textTitle || linkTitle || `Post from ${pageName}`, 160);
    const authoredDescription = /^https?:\/\/\S+$/i.test(body) ? "" : body;
    const description = compact(authoredDescription || cleanText(post.linkDescription, 2000) || `Read this public post from ${pageName} on FacingFace.`, 280);
    return { kind: "article", status: 200, canonical: POST_SHARE_ORIGIN + getPostPath(id),
      title, description, image: articleImage(post), body, pageName };
  } catch {
    return { kind: "generic", status: 503 };
  }
}

export function escapePostShareHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

/** Replace metadata only on /post, and put the fallback inside React's mount node. */
export function renderPostShareHtml(template: string, preview: PostSharePreview): string {
  const $ = load(template);
  $("head title").remove();
  $("meta").each((_, element) => {
    const tag = $(element);
    const keys = [tag.attr("name"), tag.attr("property")].map(key => key?.trim().toLowerCase() ?? "");
    if (keys.some(key => key.startsWith("og:") || key.startsWith("twitter:") || ["description", "robots"].includes(key))) tag.remove();
  });
  $("link").each((_, element) => {
    if (($(element).attr("rel") ?? "").toLowerCase().split(/\s+/).includes("canonical")) $(element).remove();
  });
  const isArticle = preview.kind === "article";
  const title = isArticle ? preview.title : GENERIC_TITLE;
  const description = isArticle ? preview.description : GENERIC_DESCRIPTION;
  const image = isArticle ? preview.image : POST_SHARE_DEFAULT_IMAGE;
  const escape = escapePostShareHtml;
  const meta = (attribute: "name" | "property", key: string, value: string) => `<meta ${attribute}="${key}" content="${escape(value)}">`;
  $("head").append([
    `<title>${escape(title)}</title>`, meta("name", "description", description),
    meta("property", "og:type", isArticle ? "article" : "website"),
    meta("property", "og:site_name", "FacingFace"), meta("property", "og:title", title),
    meta("property", "og:description", description), meta("property", "og:image", image),
    meta("name", "twitter:card", "summary_large_image"), meta("name", "twitter:title", title),
    meta("name", "twitter:description", description), meta("name", "twitter:image", image),
    ...(isArticle ? [
      `<link rel="canonical" href="${escape(preview.canonical)}">`,
      meta("property", "og:url", preview.canonical),
    ] : [meta("name", "robots", "noindex, nofollow")]),
  ].join("\n"));
  const fallback = isArticle
    ? `<article data-post-share-fallback><header><p>${escape(preview.pageName)}</p><h1>${escape(title)}</h1></header><img src="${escape(image)}" alt="${escape(title)}">${(preview.body || description).split(/\n\s*\n/).map(paragraph => `<p>${escape(paragraph).replace(/\n/g, "<br>")}</p>`).join("")}</article>`
    : "";
  // createRoot(...).render replaces this content. Nothing permanent outside #root.
  $("#root").html(fallback);
  return $.html();
}

export async function resolvePostShareHtml(requestUrl: string, template: string, dependencies?: PostShareDependencies) {
  const preview = await loadPostSharePreview(requestUrl, dependencies);
  if (!preview) return null;
  return {
    html: renderPostShareHtml(template, preview), status: preview.status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": NO_STORE,
      ...(preview.kind === "generic" ? { "X-Robots-Tag": "noindex, nofollow" } : {}) },
  };
}

/** Production wiring and HTTP fixtures share this handler; no app startup required. */
export function createPostSharePreviewMiddleware(
  readTemplate: () => Promise<string>, dependencies?: PostShareDependencies,
): RequestHandler {
  return async (req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    if (req.path !== "/post" && !req.path.startsWith("/post/")) return next();
    try {
      const response = await resolvePostShareHtml(req.originalUrl, await readTemplate(), dependencies);
      if (!response) return next();
      res.status(response.status).set(response.headers).end(req.method === "HEAD" ? undefined : response.html);
    } catch (error) { next(error); }
  };
}
