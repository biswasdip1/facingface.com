import { TRPCError } from "@trpc/server";
import { sql, type SQLWrapper } from "drizzle-orm";
import { z } from "zod";
import { router, protectedProcedure } from "./_core/trpc";
import { getDb, areFriends, isUserBlocked, isUserSuspended, getMediaLimits, DAILY_LIMITS } from "./db";
import { DL_LIVE_STREAM_DURATION_MS, LIVE_STREAM_DURATION_MS, liveStreamDeadline } from "../shared/liveStream";
import { validateDanceLiveText } from "../shared/danceLive";

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Executor = Pick<Database, "execute">;
export type DanceLivePolicy = {
  streamId: number;
  hostId: number;
  audience: "public" | "private";
  durationMs: number;
  startedAt: Date | string;
  status: "active" | "ended";
  title: string | null;
  viewerCount: number;
  ownerEligible: boolean;
  hostName: string | null;
  hostAvatar: string | null;
};
export type DanceLiveChatMessage = {
  id: number;
  userId: number;
  name: string | null;
  text: string;
  createdAt: Date | string;
  removed: boolean;
};
const CHAT_LIMIT = 100;
export const DANCE_LIVE_CHAT_MAX_CHARS = 240;
export const DANCE_LIVE_CHAT_INTERVAL_MS = 2_000;
export const DANCE_LIVE_CHAT_PER_MINUTE = 20;
const idInput = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const streamInput = z.object({ streamId: idInput });
const reasonInput = z.string().trim().min(5).max(300);
const rows = <T>(result: unknown): T[] => Array.from(result as T[]);
const validUser = (userId?: number): userId is number => Number.isSafeInteger(userId) && (userId ?? 0) > 0;

async function database(): Promise<Database> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available." });
  return db;
}

/** Startup-only additive DDL. Pass the connected DB from startup to avoid recursion. */
export async function ensureDanceLiveLiveSchema(db?: Executor): Promise<void> {
  const target = db ?? await database();
  await target.execute(sql`CREATE TABLE IF NOT EXISTS dl_live_sessions (
    "streamId" integer PRIMARY KEY REFERENCES live_streams(id) ON DELETE CASCADE,
    audience varchar(7) NOT NULL CHECK (audience IN ('public', 'private')),
    "durationMs" integer NOT NULL DEFAULT 600000 CHECK ("durationMs" = 600000),
    "rulesAccepted" boolean NOT NULL CHECK ("rulesAccepted" = true),
    "createdAt" timestamp NOT NULL DEFAULT now(),
    "endedById" integer,
    "endReason" varchar(300)
  )`);
  await target.execute(sql`CREATE TABLE IF NOT EXISTS dl_live_chat (
    id serial PRIMARY KEY,
    "streamId" integer NOT NULL REFERENCES dl_live_sessions("streamId") ON DELETE CASCADE,
    "userId" integer NOT NULL REFERENCES users(id),
    text varchar(240) NOT NULL,
    "createdAt" timestamp NOT NULL DEFAULT now(),
    "removedAt" timestamp,
    "removedById" integer
  )`);
  await target.execute(sql`CREATE INDEX IF NOT EXISTS dl_live_chat_stream_cursor ON dl_live_chat ("streamId", id)`);
  await target.execute(sql`CREATE INDEX IF NOT EXISTS dl_live_chat_rate ON dl_live_chat ("streamId", "userId", "createdAt")`);
  await target.execute(sql`CREATE TABLE IF NOT EXISTS dl_live_reports (
    id serial PRIMARY KEY,
    "streamId" integer NOT NULL REFERENCES dl_live_sessions("streamId") ON DELETE CASCADE,
    "userId" integer NOT NULL REFERENCES users(id),
    reason varchar(300) NOT NULL,
    "createdAt" timestamp NOT NULL DEFAULT now(),
    UNIQUE ("streamId", "userId")
  )`);
  await target.execute(sql`CREATE INDEX IF NOT EXISTS dl_live_reports_stream ON dl_live_reports ("streamId", id)`);
}

/** SQL policy helpers for BOTH legacy get/list cleanup predicates. */
export function danceLiveDurationSql(streamId: SQLWrapper) {
  return sql`COALESCE((SELECT CASE WHEN policy."durationMs" = ${DL_LIVE_STREAM_DURATION_MS}
    THEN ${DL_LIVE_STREAM_DURATION_MS} ELSE ${LIVE_STREAM_DURATION_MS} END
    FROM dl_live_sessions policy WHERE policy."streamId" = ${streamId}), ${LIVE_STREAM_DURATION_MS})`;
}
export function danceLiveExpirySql(startedAt: SQLWrapper, streamId: SQLWrapper) {
  return sql`(${startedAt} + (${danceLiveDurationSql(streamId)} * interval '1 millisecond'))`;
}

async function readPolicy(streamId: number, db: Executor, lock = false): Promise<DanceLivePolicy | undefined> {
  const result = await db.execute(sql`SELECT m."streamId", m.audience, m."durationMs",
    s."hostId", s."startedAt", s.status, s.title, s."viewerCount",
    u.name AS "hostName", u.avatar AS "hostAvatar",
    (u.id IS NOT NULL AND u."deletedAt" IS NULL AND
      (u."suspendedUntil" IS NULL OR u."suspendedUntil" <= now())) AS "ownerEligible"
    FROM dl_live_sessions m JOIN live_streams s ON s.id = m."streamId"
    LEFT JOIN users u ON u.id = s."hostId" WHERE m."streamId" = ${streamId}
    ${lock ? sql`FOR UPDATE OF s` : sql``}`);
  return rows<DanceLivePolicy>(result)[0];
}

/** Reads persisted policy, never calls the legacy five-minute cleanup getter. */
export async function getDanceLivePolicy(streamId: number): Promise<DanceLivePolicy | undefined> {
  if (!validUser(streamId)) return undefined;
  return readPolicy(streamId, await database());
}

/** Pure fixture-friendly lifetime/owner gate; friendship and blocks are checked below. */
export function danceLivePolicyIsActive(policy: DanceLivePolicy, now = Date.now()): boolean {
  return policy.ownerEligible === true && policy.status === "active" &&
    policy.durationMs === DL_LIVE_STREAM_DURATION_MS &&
    liveStreamDeadline(policy.startedAt, policy.durationMs) > now;
}
async function policyAllows(policy: DanceLivePolicy, userId?: number): Promise<boolean> {
  if (!validUser(userId) || !danceLivePolicyIsActive(policy)) return false;
  const db = await database();
  const [viewer] = rows<{ id: number }>(await db.execute(sql`SELECT id FROM users WHERE id = ${userId}
    AND "deletedAt" IS NULL AND ("suspendedUntil" IS NULL OR "suspendedUntil" <= now())`));
  if (!viewer) return false;
  if (policy.hostId === userId) return true;
  const [blocked, reverseBlocked] = await Promise.all([
    isUserBlocked(userId, policy.hostId), isUserBlocked(policy.hostId, userId),
  ]);
  if (blocked || reverseBlocked) return false;
  return policy.audience === "public" || await areFriends(userId, policy.hostId);
}

/** Legacy streams retain their existing policy. D&L always requires sign-in. */
export async function canAccessDanceLiveStream(streamId: number, userId?: number, requireDanceLivePolicy = false): Promise<boolean> {
  const policy = await getDanceLivePolicy(streamId);
  return policy ? policyAllows(policy, userId) : !requireDanceLivePolicy;
}

async function requirePolicy(streamId: number, userId: number, db: Executor, lock = false) {
  const policy = await readPolicy(streamId, db, lock);
  if (!policy || !await policyAllows(policy, userId)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "This group Live is unavailable or you do not have access." });
  }
  return policy;
}

async function lockEligibleActor(db: Executor, userId: number) {
  // Account deletion updates the same users row. Lock actor BEFORE stream rows
  // and reject tombstones inside the write transaction, not from a cached ctx.
  const [actor] = rows<{ id: number; deletedAt: Date | null; suspendedUntil: Date | null }>(
    await db.execute(sql`SELECT id, "isVerified", "suspendedUntil", "deletedAt" FROM users WHERE id = ${userId} FOR UPDATE`));
  if (!actor || actor.deletedAt || (actor.suspendedUntil && new Date(actor.suspendedUntil).getTime() > Date.now()))
    throw new TRPCError({ code: "FORBIDDEN", message: "This account cannot contribute to group Live." });
}

/** Deterministic local fallback: normalization, whole-word English/Nepali filtering. */
export function moderateDanceLiveText(value: string, maxLength = DANCE_LIVE_CHAT_MAX_CHARS): string {
  const text = value.normalize("NFKC").replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
    .replace(/\s+/g, " ").trim();
  if (!text || [...text].length > maxLength || text.length > maxLength || /[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(text)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: `Use 1–${maxLength} characters of plain text.` });
  }
  const checked = validateDanceLiveText(text, maxLength);
  if (!checked.valid)
    throw new TRPCError({ code: "BAD_REQUEST", message: checked.reason ?? "Please use family-friendly language." });
  const normalized = text.toLowerCase().replace(/[01345@$!]/g, char => ({ "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "@": "a", "$": "s", "!": "i" })[char]!);
  const words = ["fuck", "fucking", "fucker", "motherfucker", "shit", "bullshit", "bitch", "asshole", "cunt", "dick", "pussy", "porn", "pornography", "मुजी", "मुझी", "मूजी", "रण्डी", "रंडी", "चिक्ने", "चोद", "चोद्ने", "चुत", "मादरचोद", "भोसडी"];
  const spaced = normalized.replace(/[._*\-]/g, "");
  const letters = "\\p{L}\\p{N}";
  if (words.some(word => new RegExp(`(^|[^${letters}])${word}([^${letters}]|$)`, "u").test(spaced)) ||
      /(^|[^a-z])f\s+u\s+c\s+k([^a-z]|$)/.test(normalized)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Please use family-friendly language. Obscene text is not allowed." });
  }
  return text;
}

function dto(policy: DanceLivePolicy) {
  return {
    streamId: policy.streamId, hostId: policy.hostId, title: policy.title,
    audience: policy.audience, durationMs: DL_LIVE_STREAM_DURATION_MS,
    expiresAt: liveStreamDeadline(policy.startedAt, policy.durationMs), serverNow: Date.now(),
    viewerCount: policy.viewerCount, status: policy.status,
    host: { id: policy.hostId, name: policy.hostName, avatar: policy.hostAvatar },
  };
}

const moderationProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin" && ctx.user.role !== "super_admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Administrator access required." });
  }
  return next({ ctx });
});

export const danceLiveLiveRouter = router({
  create: protectedProcedure.input(z.object({
    title: z.string().min(1).max(200), audience: z.enum(["public", "private"]), rulesAccepted: z.literal(true),
  })).mutation(async ({ ctx, input }) => {
    const title = moderateDanceLiveText(input.title, 200);
    const suspension = await isUserSuspended(ctx.user.id);
    if (suspension.suspended) throw new TRPCError({ code: "FORBIDDEN", message: "Suspended accounts cannot broadcast." });
    const limits = await getMediaLimits();
    const db = await database();
    // The owner-row lock serializes D&L creates across processes, including quota.
    const stream = await db.transaction(async tx => {
      const [owner] = rows<{ id: number; isVerified: boolean; suspendedUntil: Date | null; deletedAt: Date | null }>(
        await tx.execute(sql`SELECT id, "isVerified", "suspendedUntil", "deletedAt" FROM users WHERE id = ${ctx.user.id} FOR UPDATE`));
      if (!owner || owner.deletedAt || (owner.suspendedUntil && new Date(owner.suspendedUntil).getTime() > Date.now())) {
        throw new TRPCError({ code: "FORBIDDEN", message: "This account cannot broadcast." });
      }
      const [used] = rows<{ count: number | string }>(await tx.execute(sql`SELECT count(*) AS count FROM live_streams
        WHERE "hostId" = ${ctx.user.id} AND "startedAt" >= now() - interval '24 hours'`));
      const limit = owner.isVerified ? limits.live_verified_daily ?? limits.live_daily_limit ?? DAILY_LIMITS.live
        : limits.live_daily_limit ?? DAILY_LIMITS.live;
      if (Number(used?.count ?? 0) >= limit) {
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Today's Live limit has been reached. Try again after 24 hours." });
      }
      const [created] = rows<{ id: number; hostId: number; startedAt: Date }>(await tx.execute(sql`INSERT INTO live_streams
        ("hostId", title, "startedAt") VALUES (${ctx.user.id}, ${title}, ${new Date()}) RETURNING id, "hostId", "startedAt"`));
      if (!created) throw new Error("Unable to create group Live.");
      await tx.execute(sql`INSERT INTO dl_live_sessions ("streamId", audience, "durationMs", "rulesAccepted")
        VALUES (${created.id}, ${input.audience}, ${DL_LIVE_STREAM_DURATION_MS}, true)`);
      return created;
    });
    // Import lazily: service <-> signaling has no initialization-time cycle.
    const { registerLiveStreamDeadline } = await import("./liveStream");
    registerLiveStreamDeadline({ ...stream, durationMs: DL_LIVE_STREAM_DURATION_MS, danceLive: true });
    return { streamId: stream.id, hostId: stream.hostId, title, audience: input.audience,
      durationMs: DL_LIVE_STREAM_DURATION_MS, expiresAt: liveStreamDeadline(stream.startedAt, DL_LIVE_STREAM_DURATION_MS), serverNow: Date.now() };
  }),
  list: protectedProcedure.query(async ({ ctx }) => {
    const db = await database();
    // Filter privacy BEFORE the bounded result limit. No private title/host leaks.
    const candidates = rows<{ streamId: number }>(await db.execute(sql`SELECT m."streamId" FROM dl_live_sessions m
      JOIN live_streams s ON s.id = m."streamId" JOIN users u ON u.id = s."hostId"
      WHERE s.status = 'active' AND ${danceLiveExpirySql(sql`s."startedAt"`, sql`s.id`)} > now()
      AND u."deletedAt" IS NULL AND (u."suspendedUntil" IS NULL OR u."suspendedUntil" <= now())
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE
        (b."blockerId" = ${ctx.user.id} AND b."blockedId" = s."hostId") OR
        (b."blockedId" = ${ctx.user.id} AND b."blockerId" = s."hostId"))
      AND (m.audience = 'public' OR s."hostId" = ${ctx.user.id} OR EXISTS
        (SELECT 1 FROM friendships f WHERE (f."userId1" = ${ctx.user.id} AND f."userId2" = s."hostId")
        OR (f."userId2" = ${ctx.user.id} AND f."userId1" = s."hostId")))
      ORDER BY s."startedAt" DESC LIMIT 100`));
    const results = await Promise.all(candidates.map(async candidate => {
      const policy = await readPolicy(candidate.streamId, db);
      return policy && await policyAllows(policy, ctx.user.id) ? dto(policy) : null;
    }));
    return results.filter((item): item is NonNullable<typeof item> => item !== null);
  }),
  get: protectedProcedure.input(streamInput).query(async ({ ctx, input }) => {
    const policy = await readPolicy(input.streamId, await database());
    return policy && await policyAllows(policy, ctx.user.id) ? dto(policy) : null;
  }),
  end: protectedProcedure.input(streamInput).mutation(async ({ ctx, input }) => {
    const db = await database();
    const policy = await readPolicy(input.streamId, db);
    if (!policy || policy.hostId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "Only the host can end this group Live." });
    const { endLiveStreamSession } = await import("./liveStream");
    await endLiveStreamSession(input.streamId, ctx.user.id);
    await db.execute(sql`UPDATE dl_live_sessions SET "endedById" = ${ctx.user.id}, "endReason" = 'host_ended' WHERE "streamId" = ${input.streamId}`);
    return { success: true };
  }),
  chat: protectedProcedure.input(streamInput.extend({ cursor: idInput.optional() })).query(async ({ ctx, input }) => {
    const db = await database();
    const policy = await requirePolicy(input.streamId, ctx.user.id, db);
    // Removed messages remain empty tombstones. Full snapshots reflect removals;
    // cursor consumers also receive bounded recent removed IDs.
    const messages = rows<DanceLiveChatMessage>(await db.execute(sql`SELECT c.id, c."userId", u.name,
      CASE WHEN c."removedAt" IS NULL THEN c.text ELSE '' END AS text, c."createdAt",
      (c."removedAt" IS NOT NULL) AS removed FROM dl_live_chat c LEFT JOIN users u ON u.id = c."userId"
      WHERE c."streamId" = ${input.streamId} AND c.id > ${input.cursor ?? 0}
      ORDER BY c.id DESC LIMIT ${CHAT_LIMIT}`)).reverse();
    const removedIds = rows<{ id: number }>(await db.execute(sql`SELECT id FROM dl_live_chat
      WHERE "streamId" = ${input.streamId} AND "removedAt" IS NOT NULL ORDER BY id DESC LIMIT ${CHAT_LIMIT}`)).map(item => item.id);
    return { messages, removedIds, nextCursor: messages.at(-1)?.id ?? input.cursor ?? 0,
      expiresAt: liveStreamDeadline(policy.startedAt, policy.durationMs), serverNow: Date.now() };
  }),
  sendChat: protectedProcedure.input(streamInput.extend({ text: z.string().min(1).max(DANCE_LIVE_CHAT_MAX_CHARS) })).mutation(async ({ ctx, input }) => {
    const text = moderateDanceLiveText(input.text);
    const suspension = await isUserSuspended(ctx.user.id);
    if (suspension.suspended) throw new TRPCError({ code: "FORBIDDEN", message: "Suspended accounts cannot send chat." });
    const db = await database();
    return db.transaction(async tx => {
      await lockEligibleActor(tx, ctx.user.id);
      // Shared stream-row lock with end prevents a send from landing after end.
      await requirePolicy(input.streamId, ctx.user.id, tx, true);
      const [rate] = rows<{ recent: number | string; tooSoon: boolean }>(await tx.execute(sql`SELECT count(*) AS recent,
        COALESCE(max("createdAt") > now() - interval '2 seconds', false) AS "tooSoon"
        FROM dl_live_chat WHERE "streamId" = ${input.streamId} AND "userId" = ${ctx.user.id}
        AND "createdAt" > now() - interval '1 minute'`));
      if (rate?.tooSoon || Number(rate?.recent ?? 0) >= DANCE_LIVE_CHAT_PER_MINUTE) {
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Please wait before sending another chat message." });
      }
      const [message] = rows<{ id: number }>(await tx.execute(sql`INSERT INTO dl_live_chat ("streamId", "userId", text)
        SELECT ${input.streamId}, ${ctx.user.id}, ${text} WHERE EXISTS (SELECT 1 FROM live_streams s
          WHERE s.id = ${input.streamId} AND s.status = 'active'
          AND ${danceLiveExpirySql(sql`s."startedAt"`, sql`s.id`)} > now()) RETURNING id`));
      if (!message) throw new TRPCError({ code: "FORBIDDEN", message: "This group Live has ended. Chat is closed." });
      return { success: true, messageId: message.id };
    });
  }),
  report: protectedProcedure.input(streamInput.extend({ reason: reasonInput })).mutation(async ({ ctx, input }) => {
    const db = await database();
    await db.transaction(async tx => {
      await lockEligibleActor(tx, ctx.user.id);
      await requirePolicy(input.streamId, ctx.user.id, tx, true);
      await tx.execute(sql`INSERT INTO dl_live_reports ("streamId", "userId", reason)
        VALUES (${input.streamId}, ${ctx.user.id}, ${input.reason}) ON CONFLICT ("streamId", "userId") DO NOTHING`);
    });
    return { success: true };
  }),
  // Moderation-only report metadata. This does not grant RTC/get/chat access to
  // a private room; administrators can act on reports without joining its video.
  reports: moderationProcedure.query(async () => {
    const db = await database();
    return rows<{ id: number; streamId: number; title: string | null; audience: "public" | "private";
      status: "active" | "ended"; hostName: string | null; reason: string; createdAt: Date | string }>(
      await db.execute(sql`SELECT r.id, r."streamId", s.title, m.audience, s.status,
        u.name AS "hostName", r.reason, r."createdAt" FROM dl_live_reports r
        JOIN dl_live_sessions m ON m."streamId" = r."streamId"
        JOIN live_streams s ON s.id = m."streamId" LEFT JOIN users u ON u.id = s."hostId"
        ORDER BY r."createdAt" DESC, r.id DESC LIMIT 100`));
  }),
  removeChat: protectedProcedure.input(streamInput.extend({ messageId: idInput })).mutation(async ({ ctx, input }) => {
    const db = await database();
    const policy = await requirePolicy(input.streamId, ctx.user.id, db);
    if (policy.hostId !== ctx.user.id && ctx.user.role !== "admin" && ctx.user.role !== "super_admin") {
      throw new TRPCError({ code: "FORBIDDEN", message: "Only the host or an administrator can remove chat." });
    }
    await db.execute(sql`UPDATE dl_live_chat SET "removedAt" = now(), "removedById" = ${ctx.user.id}, text = ''
      WHERE id = ${input.messageId} AND "streamId" = ${input.streamId} AND "removedAt" IS NULL`);
    return { success: true };
  }),
  moderateEnd: moderationProcedure.input(streamInput.extend({ reason: reasonInput })).mutation(async ({ ctx, input }) => {
    const db = await database();
    const policy = await readPolicy(input.streamId, db);
    if (!policy) throw new TRPCError({ code: "NOT_FOUND", message: "Group Live not found." });
    const { endLiveStreamSession } = await import("./liveStream");
    await endLiveStreamSession(input.streamId, policy.hostId, "moderator_ended");
    await db.execute(sql`UPDATE dl_live_sessions SET "endedById" = ${ctx.user.id}, "endReason" = ${input.reason} WHERE "streamId" = ${input.streamId}`);
    return { success: true };
  }),
});

/** Called by the account-media purge worker before marking its work completed. */
export async function purgeDanceLiveLiveAccount(userId: number): Promise<void> {
  if (!validUser(userId)) throw new Error("Invalid account ID for group Live purge.");
  const signaling = await import("./liveStream");
  // Signaling-less service fixtures have no memberships; a running socket
  // module revokes every seat before any DB read/deletion can fail or complete.
  if ("revokeDanceLiveUserMemberships" in signaling)
    await signaling.revokeDanceLiveUserMemberships(userId);
  const db = await database();
  const owned = rows<{ streamId: number }>(await db.execute(sql`SELECT m."streamId" FROM dl_live_sessions m
    JOIN live_streams s ON s.id = m."streamId" WHERE s."hostId" = ${userId}`));
  const { endLiveStreamSession } = signaling;
  for (const stream of owned) {
    if (!await endLiveStreamSession(stream.streamId, userId, "account_deleted")) {
      throw new Error("Unable to end group Live during account purge.");
    }
  }
  await db.transaction(async tx => {
    // Realtime end logs database errors for normal hosts. Purge needs a strict,
    // retryable persisted end before removing policy (which otherwise looks legacy).
    await tx.execute(sql`UPDATE live_streams SET status = 'ended', "endedAt" = COALESCE("endedAt", now()), "viewerCount" = 0
      WHERE "hostId" = ${userId} AND id IN (SELECT "streamId" FROM dl_live_sessions)`);
    // Owned metadata cascades its room chat/reports; authored rows in other rooms
    // are deleted explicitly, so account deletion leaves no text/report identity.
    await tx.execute(sql`DELETE FROM dl_live_chat WHERE "userId" = ${userId}`);
    await tx.execute(sql`DELETE FROM dl_live_reports WHERE "userId" = ${userId}`);
    await tx.execute(sql`UPDATE dl_live_chat SET "removedById" = NULL WHERE "removedById" = ${userId}`);
    await tx.execute(sql`UPDATE dl_live_sessions SET "endedById" = NULL WHERE "endedById" = ${userId}`);
    await tx.execute(sql`DELETE FROM dl_live_sessions WHERE "streamId" IN
      (SELECT id FROM live_streams WHERE "hostId" = ${userId})`);
  });
}
