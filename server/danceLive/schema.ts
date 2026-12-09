import { sql } from "drizzle-orm";
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import { getDb } from "../db";
import type {
  DanceLiveAudience,
  DanceLiveEffect,
  DanceLiveMusicId,
  DanceLiveStatus,
} from "../../shared/danceLive";

export const danceLiveClips = pgTable("dance_live_clips", {
  id: serial("id").primaryKey(),
  ownerId: integer("owner_id").notNull(),
  fileKey: varchar("file_key", { length: 36 }).notNull().unique(),
  caption: text("caption").default("").notNull(),
  audience: varchar("audience", { length: 10 })
    .$type<DanceLiveAudience>()
    .default("private")
    .notNull(),
  status: varchar("status", { length: 12 })
    .$type<DanceLiveStatus>()
    .default("draft")
    .notNull(),
  duration: doublePrecision("duration").notNull(),
  musicId: varchar("music_id", { length: 12 }).$type<DanceLiveMusicId>(),
  effect: varchar("effect", { length: 10 }).$type<DanceLiveEffect>().notNull(),
  shareToFeed: boolean("share_to_feed").default(false).notNull(),
  feedPostId: integer("feed_post_id").unique(),
  reviewReason: text("review_reason"),
  reviewedBy: integer("reviewed_by"),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});
export type DanceLiveClipRow = typeof danceLiveClips.$inferSelect;
export const danceLiveReports = pgTable("dance_live_reports", {
  id: serial("id").primaryKey(),
  clipId: integer("clip_id").notNull(),
  reporterId: integer("reporter_id").notNull(),
  reason: text("reason").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  resolvedBy: integer("resolved_by"),
});
export const danceLiveReviewViews = pgTable("dance_live_review_views", {
  id: serial("id").primaryKey(),
  clipId: integer("clip_id").notNull(),
  adminId: integer("admin_id").notNull(),
  viewedAt: timestamp("viewed_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

/** New D&L tables only. Never touches the central schema or migration journal. */
export async function ensureDanceLiveSchema(): Promise<void> {
  if (!process.env.DATABASE_URL) return;
  const db = await getDb();
  if (!db) throw new Error("D&L database unavailable");
  await db.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL lock_timeout = '10s'`);
    await tx.execute(sql`SET LOCAL statement_timeout = '30s'`);
    await tx.execute(sql`SELECT pg_advisory_xact_lock(20261209, 31)`);
    await tx.execute(sql`CREATE TABLE IF NOT EXISTS dance_live_clips (
      id serial PRIMARY KEY, owner_id integer NOT NULL, file_key varchar(36) NOT NULL UNIQUE,
      caption text NOT NULL DEFAULT '', audience varchar(10) NOT NULL DEFAULT 'private' CHECK (audience IN ('public','private')),
      status varchar(12) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending','approved','rejected','discarded')),
      duration double precision NOT NULL CHECK (duration > 0 AND duration <= 31),
      music_id varchar(12), effect varchar(10) NOT NULL,
      share_to_feed boolean NOT NULL DEFAULT false, feed_post_id integer UNIQUE,
      review_reason text, reviewed_by integer, submitted_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
    )`);
    await tx.execute(sql`CREATE TABLE IF NOT EXISTS dance_live_reports (
      id serial PRIMARY KEY, clip_id integer NOT NULL REFERENCES dance_live_clips(id), reporter_id integer NOT NULL,
      reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz, resolved_by integer
    )`);
    await tx.execute(sql`CREATE TABLE IF NOT EXISTS dance_live_review_views (
      id serial PRIMARY KEY, clip_id integer NOT NULL REFERENCES dance_live_clips(id), admin_id integer NOT NULL,
      viewed_at timestamptz NOT NULL DEFAULT now()
    )`);
    await tx.execute(
      sql`CREATE INDEX IF NOT EXISTS dance_live_clips_owner_id_idx ON dance_live_clips(owner_id, id DESC)`,
    );
    await tx.execute(
      sql`CREATE INDEX IF NOT EXISTS dance_live_clips_status_id_idx ON dance_live_clips(status, id DESC)`,
    );
    await tx.execute(
      sql`CREATE INDEX IF NOT EXISTS dance_live_reports_open_idx ON dance_live_reports(clip_id) WHERE resolved_at IS NULL`,
    );
    await tx.execute(
      sql`CREATE UNIQUE INDEX IF NOT EXISTS dance_live_reports_one_open_idx ON dance_live_reports(clip_id, reporter_id) WHERE resolved_at IS NULL`,
    );
    await tx.execute(
      sql`CREATE UNIQUE INDEX IF NOT EXISTS dance_live_review_views_clip_admin_idx ON dance_live_review_views(clip_id, admin_id)`,
    );
    // Fail on incompatible existing D&L definitions instead of claiming readiness.
    await tx.execute(sql`SELECT id, owner_id, file_key, caption, audience, status, duration, music_id, effect,
      share_to_feed, feed_post_id, review_reason, reviewed_by, submitted_at, created_at, updated_at FROM dance_live_clips LIMIT 0`);
    await tx.execute(
      sql`SELECT id, clip_id, reporter_id, reason, created_at, resolved_at, resolved_by FROM dance_live_reports LIMIT 0`,
    );
    await tx.execute(
      sql`SELECT id, clip_id, admin_id, viewed_at FROM dance_live_review_views LIMIT 0`,
    );
  });
}
