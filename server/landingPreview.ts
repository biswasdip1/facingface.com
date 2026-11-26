import { and, desc, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import { contentReports, posts, users } from "../drizzle/schema";
import { getDb } from "./db";
import { LANDING_PREVIEW_LIMIT, safePreviewImageUrl, type LandingPreviewPost } from "../shared/landingPreview";

export type LandingPreviewRow = {
  id: number; text: string | null; createdAt: Date;
  audience: string; pageId: number | null; linkSiteName: string | null;
  isFlagged: boolean; scheduledAt: Date | null; resharedFromId: number | null;
  deletionScheduledAt: Date | null; authorDeletedAt: Date | null;
  authorSuspendedUntil: Date | null; hasOpenReport: boolean;
  authorName: string | null; authorAvatar: string | null; authorIsVerified: boolean;
  imageUrl: string | null; mediaType: string | null;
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
  const imageUrl = safePreviewImageUrl(row.imageUrl);
  if (!excerpt && !imageUrl) return null;
  return {
    id: row.id,
    excerpt,
    createdAt: row.createdAt.toISOString(),
    author: {
      name: row.authorName?.trim().slice(0, 100) || "FacingFace member",
      avatar: safePreviewImageUrl(row.authorAvatar),
      isVerified: row.authorIsVerified === true,
    },
    image: imageUrl ? { url: imageUrl, kind: row.mediaType === "video" ? "video-poster" : "photo" } : null,
  };
}

// No pagination, joins to member contact/auth data, personalization or shared
// cache. Re-read eligibility each time so changed privacy/removal takes effect.
export async function getLandingPreviewPosts(): Promise<LandingPreviewPost[]> {
  const db = await getDb();
  if (!db) return [];
  const now = new Date();
  // Compare enum values as text: older deployments may not have every newer
  // label. Unknown/null report statuses remain excluded, never assumed safe.
  // Missing moderation storage still fails closed; there is no feed fallback.
  const hasOpenReport = sql<boolean>`EXISTS (
    SELECT 1 FROM ${contentReports}
    WHERE ${contentReports.targetType}::text = 'post'
      AND ${contentReports.targetId} = ${posts.id}
      AND ${contentReports.status}::text IS DISTINCT FROM 'dismissed'
  )`;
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
