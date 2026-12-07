import { and, desc, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import { contentReports, posts, users } from "../drizzle/schema";
import { getDb } from "./db";
import { LANDING_PREVIEW_LIMIT, safePreviewImageUrl, type LandingPreviewPost } from "../shared/landingPreview";
import { landingPreviewImage } from "../shared/landingPreviewMedia";

export type LandingPreviewRow = {
  id: number; text: string | null; createdAt: Date;
  audience: string; pageId: number | null; linkSiteName: string | null;
  isFlagged: boolean; scheduledAt: Date | null; resharedFromId: number | null;
  deletionScheduledAt: Date | null; authorDeletedAt: Date | null;
  authorSuspendedUntil: Date | null; hasOpenReport: boolean;
  authorName: string | null; authorAvatar: string | null; authorIsVerified: boolean;
  imageUrl: string | null; mediaType: string | null;
  linkUrl?: string | null; linkImage?: string | null;
  mediaText?: string | null;
};

export function isLandingPreviewEligible(row: LandingPreviewRow, now = new Date()): boolean {
  const time = now.getTime();
  return row.audience === "public" && row.pageId === null &&
    !/^(page|group|public_group):/i.test(row.linkSiteName ?? "") &&
    row.isFlagged === false && row.hasOpenReport === false &&
    row.scheduledAt === null && row.resharedFromId === null &&
    row.authorDeletedAt === null &&
    (row.authorSuspendedUntil === null || row.authorSuspendedUntil.getTime() <= time) &&
    (row.deletionScheduledAt === null || row.deletionScheduledAt.getTime() > time) &&
    Number.isFinite(row.createdAt?.getTime()) && row.createdAt.getTime() <= time;
}

export function toLandingPreviewPost(row: LandingPreviewRow, now = new Date()): LandingPreviewPost | null {
  if (!isLandingPreviewEligible(row, now)) return null;
  const excerpt = (row.text ?? "").trim().slice(0, 280);
  const image = landingPreviewImage(row);
  if (!excerpt && !image) return null;
  return {
    id: row.id,
    excerpt,
    createdAt: row.createdAt.toISOString(),
    author: {
      name: row.authorName?.trim().slice(0, 100) || "FacingFace member",
      avatar: safePreviewImageUrl(row.authorAvatar),
      isVerified: row.authorIsVerified === true,
    },
    image,
  };
}

// No pagination, joins to member contact/auth data, personalization or shared
// cache. Re-read eligibility each time so changed privacy/removal takes effect.
export async function getLandingPreviewPosts(): Promise<LandingPreviewPost[]> {
  const db = await getDb();
  if (!db) return [];
  const now = new Date();
  // The live content_reports table uses "contentType"/"contentId"; other
  // deployments use "targetType"/"targetId". Naming a physical column that is
  // absent aborts every preview (SQLSTATE 42703), so each report row is read
  // as JSON and either layout is resolved without a schema change.
  // Fail closed: null/unknown/missing status counts as open; an open report
  // whose target cannot be resolved hides all previews; a missing table errors.
  const reportType = sql.raw(`COALESCE(to_jsonb(lp_report) ->> 'targetType', to_jsonb(lp_report) ->> 'contentType')`);
  const reportId = sql.raw(`COALESCE(to_jsonb(lp_report) ->> 'targetId', to_jsonb(lp_report) ->> 'contentId')`);
  const reportOpen = sql.raw(`(to_jsonb(lp_report) ->> 'status') IS DISTINCT FROM 'dismissed'`);
  // IN (uncorrelated set) lets PostgreSQL hash open post-report ids once.
  const hasOpenReport = sql<boolean>`((${posts.id})::text IN (
    SELECT ${reportId} FROM ${contentReports} AS lp_report
    WHERE ${reportType} = 'post' AND ${reportId} IS NOT NULL AND ${reportOpen}
  ) OR EXISTS (
    SELECT 1 FROM ${contentReports} AS lp_report
    WHERE (${reportType} IS NULL OR ${reportId} IS NULL) AND ${reportOpen}
  ))`;
  const rows = await db.select({
    id: posts.id, text: sql<string | null>`LEFT(${posts.text}, 280)`, createdAt: posts.createdAt,
    audience: posts.audience, pageId: posts.pageId, linkSiteName: posts.linkSiteName,
    isFlagged: posts.isFlagged, scheduledAt: posts.scheduledAt, resharedFromId: posts.resharedFromId,
    deletionScheduledAt: posts.deletionScheduledAt,
    authorDeletedAt: users.deletedAt, authorSuspendedUntil: users.suspendedUntil,
    hasOpenReport,
    authorName: users.name, authorAvatar: users.avatar, authorIsVerified: users.isVerified,
    // Poster storage is optional in legacy deployments. Referencing the newer
    // physical column makes every preview (even text-only posts) fail with42703
    // when it is absent. A JSON-key lookup returns null without a schema change;
    // only this display value leaves the database, never the complete row.
    imageUrl: sql<string | null>`CASE WHEN ${posts.mediaType}::text = 'image' THEN ${posts.mediaUrl} WHEN ${posts.mediaType}::text = 'video' THEN to_jsonb(${posts}) ->> 'videoPosterUrl' ELSE NULL END`,
    mediaType: posts.mediaType,
    // Older deployments may lack link metadata columns. JSON-key projection
    // returns null there, rather than breaking every anonymous preview.
    linkUrl: sql<string | null>`LEFT(to_jsonb(${posts}) ->> 'linkUrl', 2048)`,
    linkImage: sql<string | null>`LEFT(to_jsonb(${posts}) ->> 'linkImage', 2049)`,
    // Detection only: a URL may follow the short excerpt in a legacy post.
    // Never include this longer scan text in the public display payload.
    mediaText: sql<string | null>`LEFT(${posts.text}, 8192)`,
  }).from(posts).innerJoin(users, eq(posts.authorId, users.id)).where(and(
    eq(posts.audience, "public"), isNull(posts.pageId),
    sql`(${posts.linkSiteName} IS NULL OR ${posts.linkSiteName} !~* '^(page|group|public_group):')`,
    eq(posts.isFlagged, false), isNull(posts.scheduledAt), isNull(posts.resharedFromId),
    isNull(users.deletedAt), or(isNull(users.suspendedUntil), lte(users.suspendedUntil, now)),
    or(isNull(posts.deletionScheduledAt), gt(posts.deletionScheduledAt, now)),
    lte(posts.createdAt, now), sql`NOT (${hasOpenReport})`,
  )).orderBy(desc(posts.createdAt), desc(posts.id)).limit(LANDING_PREVIEW_LIMIT);
  return rows.map(row => toLandingPreviewPost(row, now)).filter((post): post is LandingPreviewPost => post !== null);
}
