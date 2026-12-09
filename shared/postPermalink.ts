/** Stable IDs keep shared links valid when article text or a Page handle changes. */
export function getPostPath(postId: number): string {
  if (!Number.isSafeInteger(postId) || postId <= 0) throw new Error("Invalid post ID");
  return `/post/${postId}`;
}

export function getPostPageId(post: { pageId?: number | null; linkSiteName?: string | null }): number | null {
  if (post.pageId != null) return Number.isSafeInteger(post.pageId) && post.pageId > 0 ? post.pageId : null;
  const legacy = /^page:([1-9]\d*)$/.exec(post.linkSiteName ?? "");
  if (!legacy) return null;
  const id = Number(legacy[1]);
  return Number.isSafeInteger(id) ? id : null;
}

/** Only the current local post route is accepted; never a caller-supplied redirect. */
export function getPostSignInDestination(location: { pathname: string; search: string }): string {
  const match = /^\/post\/([1-9]\d*)$/.exec(location.pathname);
  if (!match || !Number.isSafeInteger(Number(match[1]))) return "/";
  const media = new URLSearchParams(location.search).get("media");
  return location.pathname + (media !== null && /^\d+$/.test(media) && Number.isSafeInteger(Number(media)) ? `?media=${Number(media)}` : "");
}
