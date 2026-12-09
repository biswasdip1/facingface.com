import { and, eq, inArray } from "drizzle-orm";
import { posts } from "../../drizzle/schema";
import { requireDanceLiveDb } from "./router";
import {
  danceLiveClips,
  danceLiveReports,
  danceLiveReviewViews,
} from "./schema";
import { removeClipMedia } from "./storage";

/** Called before an existing account-purge job is marked complete. Failures remain retryable. */
export async function purgeDanceLiveAccount(userId: number): Promise<void> {
  if (!Number.isSafeInteger(userId) || userId <= 0)
    throw new Error("Invalid D&L purge account ID");
  const db = await requireDanceLiveDb();
  // Deny every asset before removing files. Do not delete file keys until disk cleanup succeeds.
  const clips = await db.transaction(async (tx) => {
    const owned = await tx
      .select()
      .from(danceLiveClips)
      .where(eq(danceLiveClips.ownerId, userId))
      .for("update");
    await tx
      .update(danceLiveClips)
      .set({ status: "discarded", updatedAt: new Date() })
      .where(eq(danceLiveClips.ownerId, userId));
    const postIds = owned
      .map((clip) => clip.feedPostId)
      .filter((id): id is number => id !== null);
    if (postIds.length)
      await tx
        .update(posts)
        .set({
          isFlagged: true,
          flagReason: "Dance & Live account deleted",
          updatedAt: new Date(),
        })
        .where(inArray(posts.id, postIds));
    return owned;
  });
  for (const clip of clips) await removeClipMedia(clip.fileKey);
  await db.transaction(async (tx) => {
    const clipIds = clips.map((clip) => clip.id);
    if (clipIds.length) {
      await tx
        .delete(danceLiveReviewViews)
        .where(inArray(danceLiveReviewViews.clipId, clipIds));
      await tx
        .delete(danceLiveReports)
        .where(inArray(danceLiveReports.clipId, clipIds));
      await tx
        .delete(danceLiveClips)
        .where(
          and(
            eq(danceLiveClips.ownerId, userId),
            inArray(danceLiveClips.id, clipIds),
          ),
        );
    }
    await tx
      .delete(danceLiveReports)
      .where(eq(danceLiveReports.reporterId, userId));
    await tx
      .delete(danceLiveReviewViews)
      .where(eq(danceLiveReviewViews.adminId, userId));
  });
}
