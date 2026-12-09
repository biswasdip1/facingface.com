import { TRPCError } from "@trpc/server";
import { and, desc, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { posts, users, type User } from "../../drizzle/schema";
import {
  type DanceLiveClipDTO,
  type DanceLivePageDTO,
  type DanceLiveReviewPageDTO,
  normalizeDanceLiveText,
  validateDanceLiveText,
} from "../../shared/danceLive";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb, getUserById, isUserSuspended } from "../db";
import {
  activeDanceLiveUser,
  canViewDanceLiveClip,
  danceLiveAccessDependencies,
  isDanceLiveAdmin,
} from "./access";
import { prepareDanceMedia, prepareInputSchema } from "./processing";
import {
  danceLiveClips,
  danceLiveReports,
  danceLiveReviewViews,
  type DanceLiveClipRow,
} from "./schema";
import { clipMediaUrls, removeClipMedia } from "./storage";

const clipIdSchema = z.object({ clipId: z.number().int().positive() }).strict();
const pageSchema = z
  .object({
    cursor: z.number().int().positive().optional(),
    limit: z.number().int().min(1).max(30).default(12),
  })
  .optional();
const reviewPageSchema = z
  .object({
    cursor: z.number().int().positive().optional(),
    limit: z.number().int().min(1).max(50).default(20),
  })
  .optional();
const captionSchema = z
  .string()
  .max(500)
  .transform((text, ctx) => {
    const checked = validateDanceLiveText(text);
    if (!checked.valid) {
      ctx.addIssue({ code: "custom", message: checked.reason! });
      return z.NEVER;
    }
    return checked.text;
  });
// Private moderation reasons must be able to name the violation (e.g. nudity).
const reasonSchema = z
  .string()
  .max(500)
  .transform((text) =>
    normalizeDanceLiveText(text).replace(
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g,
      "",
    ),
  )
  .refine(
    (text) => text.length >= 3 && text.length <= 500,
    "Give a reason of 3 to 500 characters.",
  );
export const publishInputSchema = z
  .object({
    clipId: z.number().int().positive(),
    caption: captionSchema,
    audience: z.enum(["public", "private"]),
    shareToFeed: z.boolean().default(false),
  })
  .strict();
export const reviewInputSchema = z
  .object({
    clipId: z.number().int().positive(),
    approve: z.boolean(),
    reason: reasonSchema.optional(),
  })
  .strict()
  .refine((input) => input.approve || !!input.reason, {
    message: "A rejection reason is required.",
    path: ["reason"],
  });

export function toDanceLiveClipDTO(
  clip: DanceLiveClipRow,
  author: Pick<User, "id" | "name" | "avatar">,
): DanceLiveClipDTO {
  return {
    clipId: clip.id,
    ...clipMediaUrls(clip.id),
    caption: clip.caption,
    audience: clip.audience,
    status: clip.status,
    duration: clip.duration,
    musicId: clip.musicId,
    author: { id: author.id, name: author.name, avatar: author.avatar },
    feedPostId: clip.feedPostId,
    shareToFeed: clip.shareToFeed,
    createdAt: clip.createdAt.toISOString(),
    reviewReason: clip.reviewReason,
  };
}
export async function requireDanceLiveDb() {
  const db = await getDb();
  if (!db)
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "Dance & Live is temporarily unavailable.",
    });
  return db;
}
type DanceLiveTransaction = Parameters<
  Parameters<Awaited<ReturnType<typeof requireDanceLiveDb>>["transaction"]>[0]
>[0];

/** Match redactSelfAccount's users-row lock; hold it until the write commits. */
async function lockActiveDanceLiveUser(
  tx: DanceLiveTransaction,
  userId: number,
): Promise<User> {
  const current = (
    await tx
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
      .for("update")
  )[0];
  // Both deletion and suspension live on this locked row. Do not use getDb-backed
  // helpers for this authoritative check outside the writing transaction.
  if (!current || !activeDanceLiveUser(current))
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "This account cannot use Dance & Live.",
    });
  return current;
}

export async function requireDanceLiveMember(user: User): Promise<User> {
  await requireDanceLiveDb();
  const current = await getUserById(user.id);
  if (
    !current ||
    !activeDanceLiveUser(current) ||
    (await isUserSuspended(current.id)).suspended
  )
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "This account cannot use Dance & Live.",
    });
  return current;
}
function requireAdmin(user: User): void {
  if (!isDanceLiveAdmin(user))
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Administrator review is required.",
    });
}
export async function getDanceLiveClip(
  clipId: number,
): Promise<DanceLiveClipRow | undefined> {
  const db = await requireDanceLiveDb();
  return (
    await db
      .select()
      .from(danceLiveClips)
      .where(eq(danceLiveClips.id, clipId))
      .limit(1)
  )[0];
}
async function dto(clip: DanceLiveClipRow): Promise<DanceLiveClipDTO> {
  const author = await getUserById(clip.ownerId);
  if (!author)
    throw new TRPCError({ code: "NOT_FOUND", message: "Clip not found." });
  return toDanceLiveClipDTO(clip, author);
}
function notFound(): never {
  throw new TRPCError({ code: "NOT_FOUND", message: "Clip not found." });
}

/** Lock users before clips, serializing deletion and duplicate Feed approvals. */
export async function reviewDanceLiveClip(
  admin: User,
  input: z.infer<typeof reviewInputSchema>,
): Promise<DanceLiveClipRow> {
  requireAdmin(admin);
  const db = await requireDanceLiveDb();
  // Ownership is not writable through D&L. This unlocked lookup only chooses the
  // user to lock; recheck the clip and its ownership after acquiring both locks.
  const candidate = (
    await db
      .select({ ownerId: danceLiveClips.ownerId })
      .from(danceLiveClips)
      .where(eq(danceLiveClips.id, input.clipId))
      .limit(1)
  )[0];
  if (!candidate) notFound();
  return db.transaction(async (tx) => {
    await lockActiveDanceLiveUser(tx, candidate.ownerId);
    const clip = (
      await tx
        .select()
        .from(danceLiveClips)
        .where(eq(danceLiveClips.id, input.clipId))
        .limit(1)
        .for("update")
    )[0];
    if (
      !clip ||
      clip.ownerId !== candidate.ownerId ||
      clip.status === "draft" ||
      clip.status === "discarded"
    )
      notFound();
    if (input.approve && clip.status === "rejected")
      throw new TRPCError({
        code: "CONFLICT",
        message:
          "Rejected clips cannot be approved. The owner must prepare a new clip.",
      });
    const now = new Date();
    if (input.approve) {
      const text = validateDanceLiveText(clip.caption);
      if (!text.valid)
        throw new TRPCError({ code: "BAD_REQUEST", message: text.reason });
      const view = (
        await tx
          .select()
          .from(danceLiveReviewViews)
          .where(
            and(
              eq(danceLiveReviewViews.clipId, clip.id),
              eq(danceLiveReviewViews.adminId, admin.id),
              gt(
                danceLiveReviewViews.viewedAt,
                clip.submittedAt ?? clip.createdAt,
              ),
            ),
          )
          .limit(1)
      )[0];
      if (!view)
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message:
            "Open and review the exported video with its audio before approving.",
        });
      let feedPostId = clip.feedPostId;
      if (clip.status === "pending" && clip.shareToFeed && !feedPostId) {
        const media = clipMediaUrls(clip.id);
        const post = (
          await tx
            .insert(posts)
            .values({
              authorId: clip.ownerId,
              text: clip.caption,
              mediaType: "video",
              mediaUrl: media.videoUrl,
              videoPosterUrl: media.thumbnailUrl,
              audience: clip.audience,
              isFlagged: false,
            })
            .returning({ id: posts.id })
        )[0];
        if (!post)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Feed post could not be created.",
          });
        feedPostId = post.id;
      }
      await tx
        .update(danceLiveReports)
        .set({ resolvedAt: now, resolvedBy: admin.id })
        .where(
          and(
            eq(danceLiveReports.clipId, clip.id),
            isNull(danceLiveReports.resolvedAt),
          ),
        );
      const updated = (
        await tx
          .update(danceLiveClips)
          .set({
            status: "approved",
            feedPostId,
            reviewedBy: admin.id,
            reviewReason: input.reason ?? null,
            updatedAt: now,
          })
          .where(eq(danceLiveClips.id, clip.id))
          .returning()
      )[0];
      if (!updated) throw new Error("D&L approval update failed");
      return updated;
    }
    if (!input.reason)
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "A rejection reason is required.",
      });
    if (clip.feedPostId)
      await tx
        .update(posts)
        .set({
          isFlagged: true,
          flagReason: `Dance & Live review: ${input.reason}`,
          updatedAt: now,
        })
        .where(eq(posts.id, clip.feedPostId));
    await tx
      .update(danceLiveReports)
      .set({ resolvedAt: now, resolvedBy: admin.id })
      .where(
        and(
          eq(danceLiveReports.clipId, clip.id),
          isNull(danceLiveReports.resolvedAt),
        ),
      );
    const updated = (
      await tx
        .update(danceLiveClips)
        .set({
          status: "rejected",
          reviewedBy: admin.id,
          reviewReason: input.reason,
          updatedAt: now,
        })
        .where(eq(danceLiveClips.id, clip.id))
        .returning()
    )[0];
    if (!updated) throw new Error("D&L rejection update failed");
    return updated;
  });
}

export const danceLiveRouter = router({
  prepare: protectedProcedure
    .input(prepareInputSchema)
    .mutation(async ({ ctx, input }): Promise<DanceLiveClipDTO> => {
      const member = await requireDanceLiveMember(ctx.user);
      const media = await prepareDanceMedia(input);
      try {
        const db = await requireDanceLiveDb();
        const { clip, owner } = await db.transaction(async (tx) => {
          // Rendering stays outside the transaction. Recheck under the deletion
          // lock so a completed purge can never be followed by a new draft.
          const owner = await lockActiveDanceLiveUser(tx, member.id);
          const clip = (
            await tx
              .insert(danceLiveClips)
              .values({
                ownerId: owner.id,
                fileKey: media.fileKey,
                duration: media.duration,
                musicId: input.musicId,
                effect: input.effect,
                status: "draft",
                audience: "private",
                shareToFeed: false,
              })
              .returning()
          )[0];
          if (!clip) throw new Error("Draft storage failed");
          return { clip, owner };
        });
        return toDanceLiveClipDTO(clip, owner);
      } catch (error) {
        await removeClipMedia(media.fileKey).catch(() => {});
        throw error;
      }
    }),
  publish: protectedProcedure
    .input(publishInputSchema)
    .mutation(async ({ ctx, input }): Promise<DanceLiveClipDTO> => {
      const member = await requireDanceLiveMember(ctx.user);
      const db = await requireDanceLiveDb();
      const clip = await db.transaction(async (tx) => {
        await lockActiveDanceLiveUser(tx, member.id);
        const current = (
          await tx
            .select()
            .from(danceLiveClips)
            .where(eq(danceLiveClips.id, input.clipId))
            .limit(1)
            .for("update")
        )[0];
        if (!current || current.ownerId !== member.id) notFound();
        if (
          current.status === "pending" &&
          current.caption === input.caption &&
          current.audience === input.audience &&
          current.shareToFeed === input.shareToFeed
        )
          return current;
        if (current.status !== "draft")
          throw new TRPCError({
            code: "CONFLICT",
            message:
              "Only a draft can be submitted. Prepare a new clip to make changes.",
          });
        const updated = (
          await tx
            .update(danceLiveClips)
            .set({
              caption: input.caption,
              audience: input.audience,
              shareToFeed: input.shareToFeed,
              status: "pending",
              submittedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(danceLiveClips.id, current.id))
            .returning()
        )[0];
        if (!updated) throw new Error("Submission update failed");
        return updated;
      });
      return toDanceLiveClipDTO(clip, member);
    }),
  feed: protectedProcedure
    .input(pageSchema)
    .query(async ({ ctx, input }): Promise<DanceLivePageDTO> => {
      const member = await requireDanceLiveMember(ctx.user),
        db = await requireDanceLiveDb();
      const limit = input?.limit ?? 12;
      const rows = await db
        .select()
        .from(danceLiveClips)
        .where(
          and(
            eq(danceLiveClips.status, "approved"),
            input?.cursor ? lt(danceLiveClips.id, input.cursor) : undefined,
          ),
        )
        .orderBy(desc(danceLiveClips.id))
        .limit(limit * 4);
      const items: DanceLiveClipDTO[] = [];
      let lastScanned: number | null = null;
      for (const clip of rows) {
        lastScanned = clip.id;
        if (await canViewDanceLiveClip(clip, member))
          items.push(await dto(clip));
        if (items.length === limit) break;
      }
      return {
        items,
        nextCursor:
          items.length === limit || rows.length === limit * 4
            ? lastScanned
            : null,
      };
    }),
  mine: protectedProcedure.query(
    async ({ ctx }): Promise<DanceLiveClipDTO[]> => {
      const member = await requireDanceLiveMember(ctx.user),
        db = await requireDanceLiveDb();
      const rows = await db
        .select()
        .from(danceLiveClips)
        .where(
          and(
            eq(danceLiveClips.ownerId, member.id),
            sql`${danceLiveClips.status} <> 'discarded'`,
          ),
        )
        .orderBy(desc(danceLiveClips.id))
        .limit(100);
      return rows.map((clip) => toDanceLiveClipDTO(clip, member));
    },
  ),
  get: protectedProcedure
    .input(clipIdSchema)
    .query(async ({ ctx, input }): Promise<DanceLiveClipDTO> => {
      const member = await requireDanceLiveMember(ctx.user),
        clip = await getDanceLiveClip(input.clipId);
      if (
        !clip ||
        !(await canViewDanceLiveClip(clip, member, isDanceLiveAdmin(member)))
      )
        notFound();
      return dto(clip);
    }),
  discard: protectedProcedure
    .input(clipIdSchema)
    .mutation(async ({ ctx, input }): Promise<{ success: true }> => {
      const member = await requireDanceLiveMember(ctx.user),
        db = await requireDanceLiveDb();
      const clip = await db.transaction(async (tx) => {
        await lockActiveDanceLiveUser(tx, member.id);
        const current = (
          await tx
            .select()
            .from(danceLiveClips)
            .where(eq(danceLiveClips.id, input.clipId))
            .limit(1)
            .for("update")
        )[0];
        if (!current || current.ownerId !== member.id) notFound();
        if (current.feedPostId)
          await tx
            .update(posts)
            .set({
              isFlagged: true,
              flagReason: "Dance & Live clip discarded",
              updatedAt: new Date(),
            })
            .where(eq(posts.id, current.feedPostId));
        await tx
          .update(danceLiveClips)
          .set({ status: "discarded", updatedAt: new Date() })
          .where(eq(danceLiveClips.id, current.id));
        return current;
      });
      await removeClipMedia(clip.fileKey).catch(() =>
        console.warn("[D&L] Discarded media cleanup will need retry", clip.id),
      );
      return { success: true };
    }),
  report: protectedProcedure
    .input(
      z
        .object({ clipId: z.number().int().positive(), reason: reasonSchema })
        .strict(),
    )
    .mutation(async ({ ctx, input }): Promise<{ success: true }> => {
      const member = await requireDanceLiveMember(ctx.user),
        db = await requireDanceLiveDb();
      const candidate = await getDanceLiveClip(input.clipId);
      if (!candidate) notFound();
      await db.transaction(async (tx) => {
        // Protect both clip-owner purge and reporter purge. Sort all user locks
        // before taking a clip lock so reciprocal reports cannot deadlock.
        const lockedUsers = new Map<number, User>();
        for (const id of [...new Set([member.id, candidate.ownerId])].sort(
          (a, b) => a - b,
        ))
          lockedUsers.set(id, await lockActiveDanceLiveUser(tx, id));
        const clip = (
          await tx
            .select()
            .from(danceLiveClips)
            .where(eq(danceLiveClips.id, input.clipId))
            .limit(1)
            .for("update")
        )[0];
        if (
          !clip ||
          clip.ownerId !== candidate.ownerId ||
          clip.status !== "approved" ||
          !(await canViewDanceLiveClip(
            clip,
            lockedUsers.get(member.id),
            false,
            {
              ...danceLiveAccessDependencies,
              getUserById: async (id) => lockedUsers.get(id),
              isUserSuspended: async (id) => ({
                suspended: !activeDanceLiveUser(lockedUsers.get(id)),
              }),
            },
          ))
        )
          notFound();
        await tx
          .insert(danceLiveReports)
          .values({
            clipId: clip.id,
            reporterId: member.id,
            reason: input.reason,
          })
          .onConflictDoNothing();
      });
      return { success: true };
    }),
  reviewQueue: protectedProcedure
    .input(reviewPageSchema)
    .query(async ({ ctx, input }): Promise<DanceLiveReviewPageDTO> => {
      const member = await requireDanceLiveMember(ctx.user);
      requireAdmin(member);
      const db = await requireDanceLiveDb(),
        limit = input?.limit ?? 20;
      const rows = await db
        .select()
        .from(danceLiveClips)
        .where(
          and(
            input?.cursor ? lt(danceLiveClips.id, input.cursor) : undefined,
            or(
              eq(danceLiveClips.status, "pending"),
              and(
                eq(danceLiveClips.status, "approved"),
                sql`EXISTS (SELECT 1 FROM dance_live_reports r WHERE r.clip_id = ${danceLiveClips.id} AND r.resolved_at IS NULL)`,
              ),
            ),
          ),
        )
        .orderBy(desc(danceLiveClips.id))
        .limit(limit + 1);
      const items = await Promise.all(
        rows.slice(0, limit).map(async (clip) => {
          const reports = await db
            .select()
            .from(danceLiveReports)
            .where(
              and(
                eq(danceLiveReports.clipId, clip.id),
                isNull(danceLiveReports.resolvedAt),
              ),
            )
            .orderBy(desc(danceLiveReports.id))
            .limit(100);
          return {
            ...(await dto(clip)),
            reports: reports.map((report) => ({
              id: report.id,
              reason: report.reason,
              createdAt: report.createdAt.toISOString(),
            })),
          };
        }),
      );
      return {
        items,
        nextCursor: rows.length > limit ? rows[limit - 1].id : null,
      };
    }),
  review: protectedProcedure
    .input(reviewInputSchema)
    .mutation(async ({ ctx, input }): Promise<DanceLiveClipDTO> => {
      const member = await requireDanceLiveMember(ctx.user);
      requireAdmin(member);
      return dto(await reviewDanceLiveClip(member, input));
    }),
});
