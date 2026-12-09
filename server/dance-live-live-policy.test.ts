import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { DL_LIVE_STREAM_DURATION_MS, LIVE_STREAM_DURATION_MS, liveStreamDeadline, liveStreamTimeLeft, scopedLiveStreamDuration } from "../shared/liveStream";

const fixture = vi.hoisted(() => ({
  policy: undefined as Record<string, unknown> | undefined,
  viewerEligible: true, friend: false, blocked: false, reverseBlocked: false,
  suspended: false, used: 0, tooSoon: false, recent: 0, metadataFailure: false,
  insertExpired: false, events: [] as string[], queries: [] as string[],
}));
const execute = vi.fn();
const transaction = vi.fn();
vi.mock("./db", () => ({
  getDb: vi.fn(async () => ({ execute, transaction })),
  areFriends: vi.fn(async () => fixture.friend),
  isUserBlocked: vi.fn(async (a: number) => a === 2 ? fixture.blocked : fixture.reverseBlocked),
  isUserSuspended: vi.fn(async () => ({ suspended: fixture.suspended })),
  getMediaLimits: vi.fn(async () => ({})),
  DAILY_LIMITS: { live: 3 },
}));
vi.mock("./liveStream", () => ({
  registerLiveStreamDeadline: vi.fn(() => { fixture.events.push("register"); }),
  endLiveStreamSession: vi.fn(async () => true),
}));
import { danceLiveLiveRouter, getDanceLivePolicy, canAccessDanceLiveStream, moderateDanceLiveText, danceLivePolicyIsActive, ensureDanceLiveLiveSchema, purgeDanceLiveLiveAccount } from "./danceLiveLive";
import { registerLiveStreamDeadline, endLiveStreamSession } from "./liveStream";

const now = Date.now();
const startedAt = new Date(now - 60_000);
const policy = () => ({ streamId: 7, hostId: 1, audience: "public", durationMs: 600000,
  startedAt, status: "active", title: "Family dance", viewerCount: 2,
  ownerEligible: true, hostName: "Host", hostAvatar: null });
const caller = (id = 2, role = "user") => danceLiveLiveRouter.createCaller({
  user: { id, role } as never, req: {} as never, res: {} as never,
});

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(fixture, { policy: policy(), viewerEligible: true, friend: false, blocked: false,
    reverseBlocked: false, suspended: false, used: 0, tooSoon: false, recent: 0,
    metadataFailure: false, insertExpired: false, events: [], queries: [] });
  execute.mockImplementation(async (query: SQL) => {
    const text = new PgDialect().sqlToQuery(query).sql;
    fixture.queries.push(text);
    if (text.includes('SELECT m."streamId", m.audience')) return fixture.policy ? [fixture.policy] : [];
    if (text.includes('SELECT id FROM users')) return fixture.viewerEligible ? [{ id: 2 }] : [];
    if (text.includes('SELECT id, "isVerified"')) return [{ id: 1, isVerified: false, deletedAt: null, suspendedUntil: null }];
    if (text.includes('SELECT count(*) AS count FROM live_streams')) return [{ count: fixture.used }];
    if (text.includes('INSERT INTO live_streams')) { fixture.events.push("stream"); return [{ id: 7, hostId: 1, startedAt }]; }
    if (text.includes('INSERT INTO dl_live_sessions')) {
      fixture.events.push("metadata");
      if (fixture.metadataFailure) throw new Error("metadata write failed");
      return [];
    }
    if (text.includes('SELECT count(*) AS recent')) return [{ recent: fixture.recent, tooSoon: fixture.tooSoon }];
    if (text.includes('INSERT INTO dl_live_chat')) return fixture.insertExpired ? [] : [{ id: 8 }];
    if (text.includes('SELECT c.id')) return [{ id: 9, userId: 2, name: "Member", text: "", removed: true, createdAt: startedAt }];
    if (text.includes('SELECT m."streamId" FROM dl_live_sessions')) return [{ streamId: 7 }];
    if (text.includes('SELECT r.id')) return [{ id: 11, streamId: 7, title: "Family dance", audience: "private", status: "active", reason: "Obscene language", createdAt: startedAt }];
    return [];
  });
  transaction.mockImplementation(async (callback: (tx: { execute: typeof execute }) => Promise<unknown>) => {
    fixture.events.push("begin");
    try { const result = await callback({ execute }); fixture.events.push("commit"); return result; }
    catch (error) { fixture.events.push("rollback"); throw error; }
  });
});

describe("scoped Live helpers", () => {
  it("keeps the legacy deadline and clamp at five minutes", () => {
    expect(liveStreamDeadline(0)).toBe(LIVE_STREAM_DURATION_MS);
    expect(liveStreamTimeLeft(600000, 0)).toBe(300000);
  });
  it("permits ten minutes only through the recognized scope", () => {
    expect(liveStreamDeadline(0, DL_LIVE_STREAM_DURATION_MS)).toBe(600000);
    expect(liveStreamTimeLeft(600000, 0, 600000)).toBe(600000);
    expect(scopedLiveStreamDuration(999999)).toBe(300000);
    expect(liveStreamDeadline("invalid", 600000)).toBe(0);
  });
});

describe("persisted privacy policy", () => {
  it("does not change legacy stream access", async () => {
    fixture.policy = undefined;
    expect(await getDanceLivePolicy(7)).toBeUndefined();
    expect(await canAccessDanceLiveStream(7)).toBe(true);
  });
  it("denies guests even for public D&L", async () => {
    expect(await canAccessDanceLiveStream(7)).toBe(false);
  });
  it("allows eligible signed-in public viewers", async () => {
    expect(await canAccessDanceLiveStream(7, 2)).toBe(true);
  });
  it("denies inactive/suspended viewer fixtures", async () => {
    fixture.viewerEligible = false;
    expect(await canAccessDanceLiveStream(7, 2)).toBe(false);
  });
  it("requires accepted friendship for private viewers", async () => {
    fixture.policy!.audience = "private";
    expect(await canAccessDanceLiveStream(7, 2)).toBe(false);
    fixture.friend = true;
    expect(await canAccessDanceLiveStream(7, 2)).toBe(true);
    expect(await canAccessDanceLiveStream(7, 1)).toBe(true);
  });
  it.each(["blocked", "reverseBlocked"] as const)("checks %s even for accepted friends", async key => {
    fixture.policy!.audience = "private"; fixture.friend = true; fixture[key] = true;
    expect(await canAccessDanceLiveStream(7, 2)).toBe(false);
  });
  it("denies ended, expired, inactive and suspended-owner policies", async () => {
    for (const change of [{ status: "ended" }, { startedAt: new Date(Date.now() - 600001) }, { ownerEligible: false }]) {
      fixture.policy = { ...policy(), ...change };
      expect(await canAccessDanceLiveStream(7, 1)).toBe(false);
    }
  });
  it("still allows minute six on a recovered ten-minute policy", () => {
    expect(danceLivePolicyIsActive({ ...policy(), startedAt: new Date(Date.now() - 360000) } as never)).toBe(true);
  });
});

describe("protected group Live API", () => {
  it("rejects guest queries and mutation paths", async () => {
    const guest = danceLiveLiveRouter.createCaller({ user: null, req: {} as never, res: {} as never });
    await expect(guest.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(guest.chat({ streamId: 7 })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(guest.sendChat({ streamId: 7, text: "Hello" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(guest.create({ title: "Family dance", audience: "public", rulesAccepted: true })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
  it("commits stream+metadata together before registering the timer", async () => {
    const result = await caller(1).create({ title: "Family dance", audience: "private", rulesAccepted: true });
    expect(result.durationMs).toBe(600000);
    expect(fixture.events).toEqual(["begin", "stream", "metadata", "commit", "register"]);
    expect(registerLiveStreamDeadline).toHaveBeenCalledWith(expect.objectContaining({ id: 7, durationMs: 600000 }));
  });
  it("does not register an orphan stream when metadata fails", async () => {
    fixture.metadataFailure = true;
    await expect(caller(1).create({ title: "Dance", audience: "public", rulesAccepted: true })).rejects.toThrow("metadata write failed");
    expect(fixture.events).toEqual(["begin", "stream", "metadata", "rollback"]);
    expect(registerLiveStreamDeadline).not.toHaveBeenCalled();
  });
  it("requires explicit accepted rules", async () => {
    await expect(caller().create({ title: "Dance", audience: "public", rulesAccepted: false } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("enforces daily quota and suspension before creation", async () => {
    fixture.used = 3;
    await expect(caller(1).create({ title: "Dance", audience: "public", rulesAccepted: true })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    fixture.suspended = true;
    await expect(caller(1).create({ title: "Dance", audience: "public", rulesAccepted: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("only permits owner end and administrator moderation", async () => {
    await expect(caller(2).end({ streamId: 7 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller(2).moderateEnd({ streamId: 7, reason: "Safety violation" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await caller(3, "admin").moderateEnd({ streamId: 7, reason: "Safety violation" });
    expect(endLiveStreamSession).toHaveBeenCalledWith(7, 1, "moderator_ended");
  });
  it("exposes report metadata only to administrators without granting private video access", async () => {
    fixture.policy!.audience = "private";
    await expect(caller(2).reports()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await caller(3, "admin").get({ streamId: 7 })).toBeNull();
    expect((await caller(3, "admin").reports())[0]).toMatchObject({ streamId: 7, audience: "private", reason: "Obscene language" });
  });
});

describe("database moderated chat", () => {
  it("enforces the same private policy on read and send", async () => {
    fixture.policy!.audience = "private";
    await expect(caller().chat({ streamId: 7 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller().sendChat({ streamId: 7, text: "Hello" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    fixture.friend = true;
    expect((await caller().sendChat({ streamId: 7, text: "Hello" })).messageId).toBe(8);
  });
  it("returns removed messages as empty tombstones", async () => {
    const result = await caller().chat({ streamId: 7 });
    expect(result.messages[0]).toMatchObject({ removed: true, text: "" });
    expect(fixture.queries.some(query => query.includes("LIMIT"))).toBe(true);
  });
  it.each([{ tooSoon: true }, { recent: 20 }])("enforces persisted rate limits %j", async change => {
    Object.assign(fixture, change);
    await expect(caller().sendChat({ streamId: 7, text: "Hello" })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });
  it("rejects chat after expiry and expiry while waiting to insert", async () => {
    fixture.policy!.startedAt = new Date(Date.now() - 600001);
    await expect(caller().sendChat({ streamId: 7, text: "Hello" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    fixture.policy = policy(); fixture.insertExpired = true;
    await expect(caller().sendChat({ streamId: 7, text: "Hello" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("limits text to 240 characters and rejects English/Nepali profanity", async () => {
    for (const text of ["x".repeat(241), "fuck", "f.u.c.k", "f u c k", "मुजी", "मादरचोद"]) {
      await expect(caller().sendChat({ streamId: 7, text })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }
    expect(moderateDanceLiveText("  नमस्ते साथीहरू  ")).toBe("नमस्ते साथीहरू");
    expect(moderateDanceLiveText("classical dance")).toBe("classical dance");
  });
  it("moderates titles before any database creation", async () => {
    await expect(caller().create({ title: "fuck", audience: "public", rulesAccepted: true })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(transaction).not.toHaveBeenCalled();
  });
  it("limits removal to host/admin and reports to accessible rooms", async () => {
    await expect(caller().removeChat({ streamId: 7, messageId: 9 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await caller(1).removeChat({ streamId: 7, messageId: 9 });
    await caller().report({ streamId: 7, reason: "Obscene language" });
    fixture.policy!.audience = "private";
    await expect(caller().report({ streamId: 7, reason: "Obscene language" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("additive startup and account cleanup", () => {
  it("creates only new tables and indexes with IF NOT EXISTS", async () => {
    await ensureDanceLiveLiveSchema({ execute } as never);
    expect(fixture.queries.length).toBe(6);
    expect(fixture.queries.every(query => query.includes("IF NOT EXISTS") && !query.includes("ALTER TABLE"))).toBe(true);
  });
  it("ends realtime sessions before transactional account cleanup and is repeatable", async () => {
    await purgeDanceLiveLiveAccount(1);
    await purgeDanceLiveLiveAccount(1);
    expect(endLiveStreamSession).toHaveBeenCalledWith(7, 1, "account_deleted");
    expect(fixture.queries.some(query => query.includes("UPDATE live_streams SET status = 'ended'"))).toBe(true);
    expect(fixture.queries.some(query => query.includes("DELETE FROM dl_live_chat"))).toBe(true);
    expect(fixture.queries.some(query => query.includes("DELETE FROM dl_live_reports"))).toBe(true);
    expect(fixture.queries.some(query => query.includes("DELETE FROM dl_live_sessions"))).toBe(true);
  });
  it("propagates an unconfirmed realtime end without deleting metadata", async () => {
    vi.mocked(endLiveStreamSession).mockResolvedValueOnce(false);
    await expect(purgeDanceLiveLiveAccount(1)).rejects.toThrow("Unable to end group Live");
    expect(fixture.queries.some(query => query.includes("DELETE FROM dl_live_sessions"))).toBe(false);
  });
  it("propagates transaction failure so the deletion worker retries", async () => {
    transaction.mockRejectedValueOnce(new Error("database unavailable"));
    await expect(purgeDanceLiveLiveAccount(1)).rejects.toThrow("database unavailable");
  });
});
