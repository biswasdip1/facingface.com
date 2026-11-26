import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import * as database from "./db";
import { getLandingPreviewPosts } from "./landingPreview";

// Explicit isolated fixture URL only. This test never uses DATABASE_URL and
// rejects non-loopback hosts before opening a connection. No production schema.
const fixtureUrl = process.env.LANDING_PREVIEW_TEST_DATABASE_URL;
if (fixtureUrl && !["127.0.0.1", "localhost"].includes(new URL(fixtureUrl).hostname)) {
  throw new Error("Landing preview database tests require a loopback fixture");
}
const run = fixtureUrl ? describe : describe.skip;
run("landing preview on actual PostgreSQL", () => {
  let client: ReturnType<typeof postgres>;
  let db: ReturnType<typeof drizzle>;
  let schema: string;
  beforeEach(async () => {
    client = postgres(fixtureUrl!, { ssl: false, max: 1 });
    db = drizzle(client);
    schema = `preview_qa_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    await client.unsafe(`CREATE SCHEMA "${schema}"`);
    await client.unsafe(`SET search_path TO "${schema}"`);
    await db.execute(sql`CREATE TABLE users (
      id integer PRIMARY KEY, name text, avatar text,
      "isVerified" boolean DEFAULT false, "deletedAt" timestamp,
      "suspendedUntil" timestamp, email text, "passwordHash" text
    )`);
    await db.execute(sql`CREATE TABLE posts (
      id integer PRIMARY KEY, "authorId" integer,
      text text, "createdAt" timestamp,
      audience text, "pageId" integer, "linkSiteName" text,
      "isFlagged" boolean DEFAULT false, "scheduledAt" timestamp,
      "resharedFromId" integer, "deletionScheduledAt" timestamp,
      "mediaType" text, "mediaUrl" text, "videoPosterUrl" text
    )`);
    // The fixture deliberately models the production-style enum types rather
    // than replacing enum comparisons with varchar-only mocks.
    await db.execute(sql`CREATE TYPE "report_target_qa" AS ENUM ('post', 'comment', 'listing')`);
    await db.execute(sql`CREATE TYPE "report_status_qa" AS ENUM ('pending', 'reviewed', 'actioned', 'dismissed')`);
    await db.execute(sql`CREATE TABLE content_reports (
      id integer PRIMARY KEY, "targetType" report_target_qa,
      "targetId" integer, status report_status_qa
    )`);
    await db.execute(sql`INSERT INTO users (id, name, email, "passwordHash")
      VALUES (1, 'Synthetic QA Member', 'DO_NOT_EXPOSE_EMAIL', 'DO_NOT_EXPOSE_HASH')`);
    await db.execute(sql`INSERT INTO posts (id, "authorId", text, "createdAt", audience)
      VALUES (1, 1, 'Harmless synthetic public preview', NOW() - INTERVAL '1 minute', 'public'),
             (2, 1, 'PRIVATE_CONTENT', NOW() - INTERVAL '2 minutes', 'private')`);
    vi.spyOn(database, "getDb").mockResolvedValue(db as never);
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    if (client) {
      await client.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await client.end();
    }
  });
  it("executes the bounded correlated moderation query with actual enum columns", async () => {
    await db.execute(sql`INSERT INTO posts (id, "authorId", text, "createdAt", audience, "mediaType", "mediaUrl", "videoPosterUrl")
      VALUES (10,1,'Synthetic photo',NOW()-INTERVAL '1 minute','public','image','/qa-only/photo.png',NULL),
             (11,1,'Synthetic video',NOW()-INTERVAL '1 minute','public','video','/qa-only/video.mp4','/qa-only/poster.png')`);
    const result = await getLandingPreviewPosts();
    expect(result.map(post => post.id)).toEqual([11, 10, 1]);
    expect(result.find(post => post.id === 10)?.image).toEqual({ url: "/qa-only/photo.png", kind: "photo" });
    expect(result.find(post => post.id === 11)?.image).toEqual({ url: "/qa-only/poster.png", kind: "video-poster" });
    expect(JSON.stringify(result)).not.toMatch(/DO_NOT_EXPOSE|PRIVATE_CONTENT|video\.mp4/);
  });
  it("keeps flagged, reported, contextual, scheduled and removed rows private", async () => {
    await db.execute(sql`INSERT INTO posts (id, "authorId", text, "createdAt", audience, "pageId", "linkSiteName", "isFlagged", "scheduledAt", "resharedFromId", "deletionScheduledAt")
      VALUES (3,1,'flagged',NOW()-INTERVAL '1 minute','public',NULL,NULL,true,NULL,NULL,NULL),
             (4,1,'reported',NOW()-INTERVAL '1 minute','public',NULL,NULL,false,NULL,NULL,NULL),
             (5,1,'page',NOW()-INTERVAL '1 minute','public',2,NULL,false,NULL,NULL,NULL),
             (6,1,'group',NOW()-INTERVAL '1 minute','public',NULL,'group:2',false,NULL,NULL,NULL),
             (7,1,'scheduled',NOW()-INTERVAL '1 minute','public',NULL,NULL,false,NOW()+INTERVAL '1 hour',NULL,NULL),
             (8,1,'reshare',NOW()-INTERVAL '1 minute','public',NULL,NULL,false,NULL,1,NULL),
             (9,1,'removed',NOW()-INTERVAL '1 minute','public',NULL,NULL,false,NULL,NULL,NOW()-INTERVAL '1 second')`);
    await db.execute(sql`INSERT INTO content_reports (id, "targetType", "targetId", status)
      VALUES (1,'post',4,'pending')`);
    expect((await getLandingPreviewPosts()).map(post => post.id)).toEqual([1]);
    await db.execute(sql`UPDATE content_reports SET status='dismissed' WHERE id=1`);
    expect((await getLandingPreviewPosts()).map(post => post.id).sort()).toEqual([1,4]);
  });
  it("does not need a video-poster column merely to return text/image previews", async () => {
    await db.execute(sql`ALTER TABLE posts DROP COLUMN "videoPosterUrl"`);
    await db.execute(sql`INSERT INTO posts (id, "authorId", text, "createdAt", audience, "mediaType", "mediaUrl")
      VALUES (10,1,'Synthetic photo',NOW()-INTERVAL '1 minute','public','image','/qa-only/photo.png'),
             (11,1,'Synthetic video without poster',NOW()-INTERVAL '1 minute','public','video','/qa-only/video.mp4')`);
    const result = await getLandingPreviewPosts();
    expect(result.map(post => post.id)).toEqual([11, 10, 1]);
    expect(result.find(post => post.id === 10)?.image).toEqual({ url: "/qa-only/photo.png", kind: "photo" });
    expect(result.find(post => post.id === 11)?.image).toBeNull();
    expect(result.find(post => post.id === 1)?.image).toBeNull();
    expect(JSON.stringify(result)).not.toMatch(/DO_NOT_EXPOSE|PRIVATE_CONTENT|video\.mp4/);
  });
  it("fails closed if moderation storage is unavailable rather than bypassing reports", async () => {
    await db.execute(sql`DROP TABLE content_reports`);
    await expect(getLandingPreviewPosts()).rejects.toMatchObject({ cause: { code: "42P01" } });
  });
  async function useProductionReportLayout() {
    // Mirrors the live Render table: contentType/contentId, no targetType/targetId.
    await db.execute(sql`DROP TABLE content_reports`);
    await db.execute(sql`CREATE TABLE content_reports (
      id integer PRIMARY KEY, "reporterId" integer, "contentType" varchar(20),
      "contentId" integer, reason varchar(100), description text,
      status report_status_qa DEFAULT 'pending', "createdAt" timestamp DEFAULT NOW()
    )`);
    await db.execute(sql`INSERT INTO posts (id, "authorId", text, "createdAt", audience)
      VALUES (4,1,'reported',NOW()-INTERVAL '1 minute','public')`);
  }
  const ids = async () => (await getLandingPreviewPosts()).map(post => post.id).sort();
  it("works with the production contentType/contentId report layout", async () => {
    await useProductionReportLayout();
    expect(await ids()).toEqual([1, 4]);
    await db.execute(sql`INSERT INTO content_reports (id, "reporterId", "contentType", "contentId", reason, status)
      VALUES (1,1,'post',4,'spam','pending'), (2,1,'comment',1,'spam','pending')`);
    // Pending post report hides post 4; a comment report sharing id 1 does not hide post 1.
    expect(await ids()).toEqual([1]);
    await db.execute(sql`UPDATE content_reports SET status='dismissed' WHERE id=1`);
    expect(await ids()).toEqual([1, 4]);
    await db.execute(sql`UPDATE content_reports SET status=NULL WHERE id=1`);
    expect(await ids()).toEqual([1]);
  });
  it("never treats posts as unreported when an open report target cannot be resolved", async () => {
    await useProductionReportLayout();
    await db.execute(sql`INSERT INTO content_reports (id, "reporterId", "contentType", "contentId", reason, status)
      VALUES (1,1,NULL,4,'spam','pending')`);
    expect(await ids()).toEqual([]);
    await db.execute(sql`UPDATE content_reports SET status='dismissed' WHERE id=1`);
    expect(await ids()).toEqual([1, 4]);
  });
  it("fails closed when a report table has neither target nor content fields", async () => {
    await db.execute(sql`DROP TABLE content_reports`);
    await db.execute(sql`CREATE TABLE content_reports (id integer PRIMARY KEY, status report_status_qa)`);
    expect(await ids()).toEqual([1]);
    await db.execute(sql`INSERT INTO content_reports (id, status) VALUES (1,'pending')`);
    expect(await ids()).toEqual([]);
  });
});
