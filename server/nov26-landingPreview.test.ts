import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
import * as db from "./db";
import * as preview from "./landingPreview";
import { landingRouter } from "./landingRouter";
import { safePreviewImageUrl, LANDING_PREVIEW_LIMIT } from "../shared/landingPreview";
import type { TrpcContext } from "./_core/context";

const now = new Date("2026-11-26T01:00:00Z");
function row(changes: Partial<preview.LandingPreviewRow> = {}): preview.LandingPreviewRow {
  return { id: 10, text: "Harmless public test post", createdAt: new Date("2026-11-25T12:00:00Z"), audience: "public", pageId: null, linkSiteName: null, isFlagged: false, scheduledAt: null, resharedFromId: null, deletionScheduledAt: null, authorDeletedAt: null, authorSuspendedUntil: null, hasOpenReport: false, authorName: "Test Member", authorAvatar: "/brand/facingface-mark-192-20261103.png", authorIsVerified: false, imageUrl: "/uploads/harmless-test.jpg", mediaType: "image", ...changes };
}
afterEach(() => vi.restoreAllMocks());
const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

describe("public preview eligibility is fail-closed", () => {
  it("accepts an original published public post", () => expect(preview.isLandingPreviewEligible(row(), now)).toBe(true));
  it.each([
    { audience: "private" }, { audience: "unknown" }, { audience: null },
    { pageId: 15 }, { linkSiteName: "page:15" }, { linkSiteName: "GROUP:3" },
    { isFlagged: true }, { hasOpenReport: true }, { resharedFromId: 2 },
    { scheduledAt: new Date("2026-11-27") }, { scheduledAt: new Date("2026-11-20") },
    { createdAt: new Date("2026-11-27") }, { createdAt: new Date("invalid") },
    { authorDeletedAt: now }, { authorSuspendedUntil: new Date("2026-11-27") },
    { deletionScheduledAt: now },
  ])("excludes private, unknown, contextual, unpublished or unsafe row %j", change => {
    expect(preview.toLandingPreviewPost(row(change as Partial<preview.LandingPreviewRow>), now)).toBeNull();
  });
  it("allows expired suspensions but not due-for-deletion content", () => {
    expect(preview.isLandingPreviewEligible(row({ authorSuspendedUntil: new Date("2026-11-24") }), now)).toBe(true);
    expect(preview.isLandingPreviewEligible(row({ deletionScheduledAt: new Date("2026-11-27") }), now)).toBe(true);
  });
  it("returns only minimal display fields and caps excerpts", () => {
    const enriched = { ...row({ text: "x".repeat(1000) }), email: "PRIVATE_EMAIL", passwordHash: "PRIVATE_HASH", phone: "PRIVATE_PHONE", taggedPeople: "PRIVATE_TAG", checkInLocation: "PRIVATE_LOCATION", docUrl: "PRIVATE_DOC", audioUrl: "PRIVATE_AUDIO", mediaUrl: "PRIVATE_VIDEO" };
    const dto = preview.toLandingPreviewPost(enriched, now)!;
    expect(Object.keys(dto).sort()).toEqual(["author", "createdAt", "excerpt", "id", "image"]);
    expect(Object.keys(dto.author).sort()).toEqual(["avatar", "isVerified", "name"]);
    expect(dto.excerpt).toHaveLength(280);
    expect(JSON.stringify(dto)).not.toContain("PRIVATE_");
    expect(dto.createdAt).toBe("2026-11-25T12:00:00.000Z");
  });
  it("does not render media-only records with unsafe image URLs", () => {
    expect(preview.toLandingPreviewPost(row({ text: "", imageUrl: "javascript:alert(1)" }), now)).toBeNull();
    expect(preview.toLandingPreviewPost(row({ mediaType: "video" }), now)?.image?.kind).toBe("video-poster");
  });
  it.each(["javascript:alert(1)", "data:image/svg+xml,evil", "http://example.test/a.jpg", "//example.test/a.jpg", "https://name:password@example.test/a.jpg", "/\\evil", "/image\n.jpg", "file:///private/image.jpg"])("rejects unsafe URL %s", url => expect(safePreviewImageUrl(url)).toBeNull());
  it("allows root-relative storage and credential-free HTTPS image URLs", () => {
    expect(safePreviewImageUrl("/uploads/photo.jpg")).toBe("/uploads/photo.jpg");
    expect(safePreviewImageUrl("https://media.example.test/photo.jpg")).toBe("https://media.example.test/photo.jpg");
  });
});

describe("bounded database query and public read-only route", () => {
  it("queries only eligible ordinary public rows with a single bounded join", async () => {
    let condition: Parameters<PgDialect["sqlToQuery"]>[0] | undefined;
    let fields: Record<string, unknown> = {};
    const limit = vi.fn(async () => [row()]);
    const query = { from: vi.fn(() => query), innerJoin: vi.fn(() => query), where: vi.fn(value => { condition = value; return query; }), orderBy: vi.fn(() => query), limit };
    const select = vi.fn(value => { fields = value; return query; });
    vi.spyOn(db, "getDb").mockResolvedValue({ select } as never);
    const result = await preview.getLandingPreviewPosts();
    expect(result).toHaveLength(1);
    expect(limit).toHaveBeenCalledWith(LANDING_PREVIEW_LIMIT);
    const compiled = new PgDialect().sqlToQuery(condition!);
    expect(compiled.params).toContain("public");
    for (const name of ["audience", "pageId", "isFlagged", "scheduledAt", "resharedFromId", "deletedAt", "suspendedUntil", "deletionScheduledAt", "content_reports"]) expect(compiled.sql).toContain(name);
    expect(compiled.sql).toContain("dismissed");
    for (const secret of ["email", "passwordHash", "phone", "verificationToken", "birthDay", "birthMonth", "checkInLocation"]) expect(fields).not.toHaveProperty(secret);
    expect(fields).not.toHaveProperty("mediaUrl");
  });
  it("returns empty data without a database and does not invent posts", async () => {
    vi.spyOn(db, "getDb").mockResolvedValue(null);
    expect(await preview.getLandingPreviewPosts()).toEqual([]);
  });
  it("rechecks privacy on the next response instead of sharing a stale server cache", async () => {
    let records = [row()];
    const query = { from: () => query, innerJoin: () => query, where: () => query, orderBy: () => query, limit: async () => records };
    vi.spyOn(db, "getDb").mockResolvedValue({ select: () => query } as never);
    expect(await preview.getLandingPreviewPosts()).toHaveLength(1);
    records = [row({ audience: "private" })];
    expect(await preview.getLandingPreviewPosts()).toEqual([]);
  });
  it("allows anonymous reads, sends no-store and has no mutation", async () => {
    const setHeader = vi.fn();
    const ctx = { user: null, req: { headers: {}, socket: { remoteAddress: "preview-route-test" } }, res: { setHeader } } as unknown as TrpcContext;
    vi.spyOn(preview, "getLandingPreviewPosts").mockResolvedValue([]);
    expect(await landingRouter.createCaller(ctx).preview()).toEqual({ posts: [] });
    expect(setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
    expect(landingRouter._def.procedures.preview._def.type).toBe("query");
  });
  it("does not leak database errors or block authentication when the preview fails", async () => {
    vi.spyOn(preview, "getLandingPreviewPosts").mockRejectedValue(new Error("SECRET_DATABASE_DETAIL"));
    const ctx = { user: null, req: { headers: {}, socket: { remoteAddress: "preview-error-test" } }, res: { setHeader: vi.fn() } } as unknown as TrpcContext;
    await expect(landingRouter.createCaller(ctx).preview()).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR", message: "Public previews are temporarily unavailable. You can still sign in." });
  });
});

describe("landing integration stays separate from signed-in programming", () => {
  it("does not reuse interactive PostCard or feed APIs in the preview", () => {
    const ui = read("client/src/components/LandingPostPreview.tsx");
    expect(ui).toContain("trpc.landing.preview.useQuery");
    expect(ui).not.toContain("trpc.posts.feed");
    expect(ui).not.toContain("PostCard");
    expect(ui).not.toMatch(/<video|<audio|dangerouslySetInnerHTML|href=/);
    expect(ui).toContain('aria-hidden="true" inert');
    expect(ui).toContain("onRequestSignIn()");
  });
  it("provides pause controls, reduced-motion handling and offscreen/hidden-tab suspension", () => {
    const ui = read("client/src/components/LandingPostPreview.tsx");
    for (const feature of ["Pause public previews", "prefers-reduced-motion", "IntersectionObserver", "visibilitychange", "refetchIntervalInBackground: false", "animationPlayState"]) expect(ui).toContain(feature);
    expect(read("client/src/pages/Landing.module.css")).toContain("flex-direction: column");
    expect(read("client/src/pages/Landing.tsx").indexOf('id="landing-auth"')).toBeLessThan(read("client/src/pages/Landing.tsx").indexOf("<LandingPostPreview"));
  });
  it("keeps Public/Private defaults and the 13+ server gate intact", () => {
    expect(read("client/src/components/CreatePost.tsx")).toContain('useState<"public" | "private">("public")');
    expect(read("client/src/pages/Landing.tsx")).toContain("registerMutation.isPending || !ageDeclarationAccepted");
    expect(read("server/routers.ts")).toContain(".input(registrationInputSchema)");
    expect(read("server/routers.ts")).toContain("feed: protectedProcedure");
  });
});
