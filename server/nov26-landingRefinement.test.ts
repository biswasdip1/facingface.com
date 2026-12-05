import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/postgres-js";
import { PgDialect } from "drizzle-orm/pg-core";
import * as db from "./db";
import * as preview from "./landingPreview";
import { landingPreviewFailureCode, landingRouter } from "./landingRouter";
import type { TrpcContext } from "./_core/context";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
afterEach(() => vi.restoreAllMocks());

// Reconstruct the complete actual query through the same chain, without a
// database connection or executing the offline Drizzle query.
async function capturePreviewSql() {
  const offline = drizzle.mock();
  let builder: any;
  let compiled: { sql: string; params: unknown[] } | undefined;
  const limit = vi.fn(async (size: number) => {
    compiled = builder.limit(size).toSQL();
    return [];
  });
  const chain = {
    from: (table: any) => { builder = builder.from(table); return chain; },
    innerJoin: (table: any, condition: any) => { builder = builder.innerJoin(table, condition); return chain; },
    where: (condition: any) => { builder = builder.where(condition); return chain; },
    orderBy: (...columns: any[]) => { builder = builder.orderBy(...columns); return chain; },
    limit,
  };
  const select = vi.fn((fields: any) => { builder = offline.select(fields); return chain; });
  vi.spyOn(db, "getDb").mockResolvedValue({ select } as never);
  expect(await preview.getLandingPreviewPosts()).toEqual([]);
  return { compiled: compiled!, select, limit };
}

describe("complete public-preview SQL compatibility", () => {
  it("uses schema-bound report identifiers and text comparisons instead of enum literal coercion", async () => {
    const { compiled, limit } = await capturePreviewSql();
    expect(compiled.sql).toContain('FROM "content_reports"');
    // Production reports use contentType/contentId; never name a physical
    // report column that may be absent (SQLSTATE 42703 on the live database).
    expect(compiled.sql).not.toMatch(/"content_reports"\."(targetType|targetId|contentType|contentId|status)"/);
    expect(compiled.sql).toContain("COALESCE(to_jsonb(lp_report) ->> 'targetType', to_jsonb(lp_report) ->> 'contentType') = 'post'");
    expect(compiled.sql).toContain("COALESCE(to_jsonb(lp_report) ->> 'targetId', to_jsonb(lp_report) ->> 'contentId')");
    expect(compiled.sql).toContain("(to_jsonb(lp_report) ->> 'status') IS DISTINCT FROM 'dismissed'");
    expect(compiled.sql).toContain('"posts"."mediaType"::text = \'image\'');
    expect(compiled.sql).toContain('"posts"."mediaType"::text = \'video\'');
    expect(compiled.sql).not.toContain('AS preview_report');
    expect(limit).toHaveBeenCalledOnce();
    expect(limit).toHaveBeenCalledWith(12);
  });
  it("keeps the full bounded query public-only and excludes every contextual and unsafe class", async () => {
    const { compiled, select } = await capturePreviewSql();
    const sql = compiled.sql;
    expect(sql).toContain('inner join "users"');
    expect(compiled.params).toContain("public");
    expect(compiled.params).toContain(false);
    for (const column of ["pageId", "scheduledAt", "resharedFromId", "deletedAt"]) expect(sql).toContain(`"${column}" is null`);
    for (const column of ["suspendedUntil", "deletionScheduledAt", "createdAt"]) expect(sql).toContain(`"${column}"`);
    expect(sql).toContain("!~* '^(page|group|public_group):'");
    expect(sql).toContain('NOT ((("posts"."id")::text IN');
    expect(sql).toContain("IS NULL) AND (to_jsonb(lp_report) ->> 'status') IS DISTINCT FROM 'dismissed'");
    expect(sql).toContain('order by "posts"."createdAt" desc, "posts"."id" desc');
    expect(sql).toContain("limit");
    const fields = select.mock.calls[0][0];
    for (const secret of ["email", "passwordHash", "phone", "birthYear", "checkInLocation", "docUrl", "audioUrl"]) expect(fields).not.toHaveProperty(secret);
    // Also compile SELECT expressions directly: the old suite only compiled WHERE.
    expect(new PgDialect().sqlToQuery(fields.imageUrl).sql).toContain("::text");
  });
  it.each(["42P01", "42703", "22P02", "08006"])("does not retry a less restrictive query after database failure %s", async code => {
    const limit = vi.fn().mockRejectedValue(Object.assign(new Error("SECRET_QUERY_AND_CONNECTION"), { code }));
    const chain = { from: () => chain, innerJoin: () => chain, where: () => chain, orderBy: () => chain, limit };
    const select = vi.fn(() => chain);
    vi.spyOn(db, "getDb").mockResolvedValue({ select } as never);
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const ctx = { user: null, req: { headers: {}, socket: { remoteAddress: `refinement-${code}` } }, res: { setHeader: vi.fn() } } as unknown as TrpcContext;
    await expect(landingRouter.createCaller(ctx).preview()).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR", message: "Public previews are temporarily unavailable. You can still sign in." });
    expect(select).toHaveBeenCalledOnce();
    expect(limit).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledWith(`[LandingPreview] Public preview unavailable (database code: ${code})`);
    expect(JSON.stringify(log.mock.calls)).not.toContain("SECRET");
  });
});

describe("safe preview-only diagnostics", () => {
  it("finds bounded nested PostgreSQL codes but never prints arbitrary strings", () => {
    expect(landingPreviewFailureCode({ cause: { code: "42P01", message: "SECRET" } })).toBe("42P01");
    expect(landingPreviewFailureCode({ code: "SECRET_PASSWORD" })).toBe("unknown");
    expect(landingPreviewFailureCode(new Error("SECRET_CONNECTION"))).toBe("unknown");
    expect(landingPreviewFailureCode(null)).toBe("unknown");
    const cyclic: any = {}; cyclic.cause = cyclic;
    expect(landingPreviewFailureCode(cyclic)).toBe("unknown");
  });
});

describe("clean visitor layout retains cumulative functionality", () => {
  it("has exactly one FacingFace mark and no duplicate top header or heavy auth box", () => {
    const landing = read("client/src/pages/Landing.tsx");
    expect(landing.match(/<BrandMark /g)).toHaveLength(1);
    expect(landing).not.toContain("<header");
    expect(landing).not.toContain("shadow-2xl");
    expect(landing).toContain("styles.formFields");
    expect(landing).toContain('aria-label="Email address"');
    expect(landing).toContain('aria-label="Password"');
  });
  it("preserves password, passkey, verification, 2FA and age-declaration contracts", () => {
    const landing = read("client/src/pages/Landing.tsx");
    for (const contract of ["trpc.auth.emailLogin.useMutation", "trpc.auth.resendVerification.useMutation", "utils.auth.me.fetch()", "trpc.auth.totpLogin.useMutation", "startAuthentication({ optionsJSON: options })", "verifyPasskeyMutation.mutateAsync({ challengeId, response })", "SIGNUP_AGE_DECLARATION", "SIGNUP_GUARDIAN_DECLARATION", "ageDeclarationAccepted: true", 'sessionStorage.setItem("ff_pending_email", email)', 'window.location.href = "/check-your-email"']) expect(landing).toContain(contract);
    expect(landing).toContain("registerMutation.isPending || !ageDeclarationAccepted");
    expect(landing).toContain("signInPrompt || view === \"signup\" || authFocused");
  });
  it("prevents the 2FA Back click default before React reuses that button as a login submit", () => {
    const landing = read("client/src/pages/Landing.tsx");
    expect(landing).toContain('onClick={(event) => { event.preventDefault(); setNeeds2FA(false); setPendingToken(""); setTotpCode(""); setError(""); }}');
  });
  it("measures one complete sequence and fills short feeds with inaccessible decorative copies", () => {
    const ui = read("client/src/components/LandingPostPreview.tsx");
    expect(ui).toContain("Math.ceil((viewportRef.current?.clientHeight ?? height) / height)");
    expect(ui).toContain('"--preview-distance": `${sequenceHeight}px`');
    expect(ui).toContain('aria-hidden="true" inert');
    expect(ui).toContain("Array.from({ length: copyCount }");
    expect(ui).toContain('typeof ResizeObserver === "undefined"');
    expect(read("client/src/components/LandingPostPreview.module.css")).toContain("var(--preview-distance, 0px)");
  });
  it("keeps compact error states honest and does not add fabricated public feed data or eager playback", () => {
    const ui = read("client/src/components/LandingPostPreview.tsx");
    expect(ui).toContain("query.isError");
    expect(ui).toContain("Public previews are temporarily unavailable.");
    expect(ui).toContain("void query.refetch()");
    expect(ui).toContain("styles.stateViewport");
    expect(ui).toContain("disabled={!posts.length || query.isError || reducedMotion}");
    expect(ui).not.toContain("trpc.posts.feed");
    expect(ui).not.toMatch(/<video|<audio|<iframe|dangerouslySetInnerHTML/);
    expect(read("client/src/components/LandingPostPreview.module.css")).not.toContain("dashed");
    expect(read("client/src/pages/Landing.module.css")).not.toContain("overflow: hidden");
  });
});
