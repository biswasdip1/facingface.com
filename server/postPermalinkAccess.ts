import { getPostPageId } from "../shared/postPermalink";

type SharedPost = { authorId: number; isFlagged?: boolean | null; scheduledAt?: Date | null; pageId?: number | null; linkSiteName?: string | null; audience?: string | null };
type Page = { id: number; visibility?: string | null; isSuspended?: boolean | null };
export type PostAccessDependencies = {
  isUserBlocked: (from: number, to: number) => Promise<boolean>;
  areFriends: (from: number, to: number) => Promise<boolean>;
  getOrgPageById: (id: number) => Promise<Page | null>;
  isPageAdmin: (pageId: number, viewerId: number) => Promise<boolean>;
  isPageFollower: (pageId: number, viewerId: number) => Promise<boolean>;
};

/** Shared links and interactions use the same visibility rules; no database writes. */
export async function canViewPostPermalink(post: SharedPost | undefined, viewerId: number | null | undefined, deps: PostAccessDependencies): Promise<boolean> {
  if (!post || post.isFlagged) return false;
  // A non-null schedule is still unpublished, even if its publishing job is late.
  if (post.scheduledAt && viewerId !== post.authorId) return false;
  if (viewerId != null && viewerId !== post.authorId) {
    const [blocked, blockedBy] = await Promise.all([deps.isUserBlocked(viewerId, post.authorId), deps.isUserBlocked(post.authorId, viewerId)]);
    if (blocked || blockedBy) return false;
  }
  if (post.pageId != null || post.linkSiteName?.startsWith("page:")) {
    const pageId = getPostPageId(post);
    if (pageId == null) return false;
    const page = await deps.getOrgPageById(pageId);
    if (!page || page.isSuspended) return false;
    if (page.visibility !== "private") return true;
    if (viewerId == null) return false;
    const [admin, follower] = await Promise.all([deps.isPageAdmin(pageId, viewerId), deps.isPageFollower(pageId, viewerId)]);
    return admin || follower;
  }
  if (post.audience !== "private") return true;
  if (viewerId == null) return false;
  if (viewerId === post.authorId) return true;
  return deps.areFriends(post.authorId, viewerId);
}
