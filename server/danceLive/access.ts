import type { User } from "../../drizzle/schema";
import { areFriends, getUserById, isUserBlocked, isUserSuspended } from "../db";
import type { DanceLiveClipRow } from "./schema";

export type DanceLiveViewer = Pick<
  User,
  "id" | "role" | "deletedAt" | "suspendedUntil"
>;
export const isDanceLiveAdmin = (
  user: Pick<User, "role"> | null | undefined,
): boolean => user?.role === "admin" || user?.role === "super_admin";
export interface DanceLiveAccessDependencies {
  getUserById: typeof getUserById;
  isUserSuspended: typeof isUserSuspended;
  isUserBlocked: typeof isUserBlocked;
  areFriends: typeof areFriends;
}
export const danceLiveAccessDependencies: DanceLiveAccessDependencies = {
  getUserById,
  isUserSuspended,
  isUserBlocked,
  areFriends,
};
export function activeDanceLiveUser(
  user: Pick<User, "deletedAt" | "suspendedUntil"> | null | undefined,
): boolean {
  return (
    !!user &&
    !user.deletedAt &&
    (!user.suspendedUntil || user.suspendedUntil.getTime() <= Date.now())
  );
}
export async function canViewDanceLiveClip(
  clip:
    | Pick<DanceLiveClipRow, "ownerId" | "status" | "audience">
    | null
    | undefined,
  viewer: DanceLiveViewer | null | undefined,
  reviewAccess = false,
  deps: DanceLiveAccessDependencies = danceLiveAccessDependencies,
): Promise<boolean> {
  if (
    !clip ||
    clip.status === "discarded" ||
    !viewer ||
    !activeDanceLiveUser(viewer)
  )
    return false;
  const owner = await deps.getUserById(clip.ownerId);
  if (
    !activeDanceLiveUser(owner) ||
    (await deps.isUserSuspended(clip.ownerId)).suspended
  )
    return false;
  if (viewer.id === clip.ownerId) return true;
  // Administrative asset access is separate from ordinary feed discovery.
  if (reviewAccess && isDanceLiveAdmin(viewer)) return true;
  if (clip.status !== "approved") return false;
  const [blocked, blockedBy] = await Promise.all([
    deps.isUserBlocked(viewer.id, clip.ownerId),
    deps.isUserBlocked(clip.ownerId, viewer.id),
  ]);
  if (blocked || blockedBy) return false;
  return (
    clip.audience === "public" ||
    (await deps.areFriends(viewer.id, clip.ownerId))
  );
}
