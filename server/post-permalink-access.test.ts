import { describe, expect, it, vi } from "vitest";
import { getPostPageId, getPostPath, getPostSignInDestination } from "../shared/postPermalink";
import { canViewPostPermalink, type PostAccessDependencies } from "./postPermalinkAccess";

type Post = NonNullable<Parameters<typeof canViewPostPermalink>[0]>;
const AUTHOR = 11;
const VIEWER = 22;
const PAGE = 33;
const OWNER = 44;
const feed: Post = { authorId: AUTHOR, audience: "public" };
const pagePost: Post = { ...feed, pageId: PAGE };

function dependencies() {
  return {
    isUserBlocked: vi.fn<PostAccessDependencies["isUserBlocked"]>().mockResolvedValue(false),
    areFriends: vi.fn<PostAccessDependencies["areFriends"]>().mockResolvedValue(false),
    getOrgPageById: vi.fn<PostAccessDependencies["getOrgPageById"]>().mockResolvedValue({ id: PAGE, visibility: "public", isSuspended: false }),
    isPageAdmin: vi.fn<PostAccessDependencies["isPageAdmin"]>().mockResolvedValue(false),
    // This dependency reports approved membership, not a pending request.
    isPageFollower: vi.fn<PostAccessDependencies["isPageFollower"]>().mockResolvedValue(false),
  };
}

function expectUnused(deps: ReturnType<typeof dependencies>) {
  for (const mock of Object.values(deps)) expect(mock).not.toHaveBeenCalled();
}

const destination = (pathname: string, search = "") => getPostSignInDestination({ pathname, search });

describe("shared post permalink helpers", () => {
  it("builds stable, distinct paths for safe positive IDs", () => {
    const ids = [1, 2, 123456, Number.MAX_SAFE_INTEGER];
    const paths = ids.map(getPostPath);
    expect(paths).toEqual(ids.map(id => `/post/${id}`));
    expect(new Set(paths).size).toBe(ids.length);
    expect(ids.map(getPostPath)).toEqual(paths);
  });

  it("rejects invalid and malformed post IDs rather than coercing them", () => {
    for (const id of [0, -1, 1.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1, "1", "1/2", null, undefined, {}]) {
      expect(() => getPostPath(id as number)).toThrow("Invalid post ID");
    }
  });

  it("gives a valid modern Page ID precedence over a conflicting or malformed legacy marker", () => {
    for (const linkSiteName of ["page:44", "page:bad", null, undefined]) {
      expect(getPostPageId({ pageId: PAGE, linkSiteName })).toBe(PAGE);
    }
    expect(getPostPageId({ pageId: Number.MAX_SAFE_INTEGER })).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("does not fall back to legacy when a non-null modern Page ID is invalid", () => {
    for (const pageId of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, "33"]) {
      expect(getPostPageId({ pageId: pageId as number, linkSiteName: "page:33" })).toBeNull();
    }
  });

  it("reads legacy safe positive Page IDs with absent or null modern IDs", () => {
    for (const pageId of [undefined, null]) {
      for (const id of [1, PAGE, Number.MAX_SAFE_INTEGER]) {
        expect(getPostPageId({ pageId, linkSiteName: `page:${id}` })).toBe(id);
      }
    }
    expect(getPostPageId({})).toBeNull();
    expect(getPostPageId({ pageId: null, linkSiteName: null })).toBeNull();
  });

  it("rejects malformed legacy markers and unsafe legacy IDs", () => {
    for (const linkSiteName of ["", "page:", "page:0", "page:01", "page:-1", "page:+1", "page:1.5", "page:1e2", "page:NaN", "page:9007199254740992", "page:33junk", "page:33\n", " page:33", "Page:33", "site:33"]) {
      expect(getPostPageId({ linkSiteName })).toBeNull();
    }
  });

  it("uses only a valid current local post route for sign-in", () => {
    expect(destination("/post/1")).toBe("/post/1");
    expect(destination(`/post/${Number.MAX_SAFE_INTEGER}`)).toBe(`/post/${Number.MAX_SAFE_INTEGER}`);
  });

  it("preserves and canonicalizes a safe media index", () => {
    for (const [search, expected] of [["?media=0", "0"], ["?media=2", "2"], ["?media=002", "2"], [`?media=${Number.MAX_SAFE_INTEGER}`, `${Number.MAX_SAFE_INTEGER}`]]) {
      expect(destination("/post/7", search)).toBe(`/post/7?media=${expected}`);
    }
  });

  it("drops malformed or unsafe media without losing the safe current post", () => {
    for (const media of ["", "-1", "1.5", "1e2", "+2", "NaN", "Infinity", "9007199254740992", "//evil.example", "2&redirect=https://evil.example"]) {
      expect(destination("/post/7", `?media=${encodeURIComponent(media)}`)).toBe("/post/7");
    }
  });

  it("rejects external and protocol-relative destinations", () => {
    for (const path of ["https://evil.example/post/7", "http://evil.example/post/7", "//evil.example/post/7", "//post/7", "\\\\evil.example\\post\\7", "javascript:alert(1)"]) {
      expect(destination(path, "?media=2")).toBe("/");
    }
  });

  it("rejects malformed current routes rather than trusting a route prefix", () => {
    for (const path of ["/", "/post/", "/post/0", "/post/01", "/post/-1", "/post/1.5", "/post/1e2", "/post/9007199254740992", "/post/7/", "/post/7/extra", "/post/7?redirect=//evil.example", "/post/7#fragment", "/post/%37", "/post/7\n"]) {
      expect(destination(path)).toBe("/");
    }
  });

  it("ignores query-supplied redirects while retaining only a safe media index", () => {
    for (const query of ["?redirect=https://evil.example", "?next=//evil.example", "?returnTo=/post/99", "?redirect=%2F%2Fevil.example&next=%2Fpost%2F99"]) {
      expect(destination("/post/7", query)).toBe("/post/7");
      expect(destination("/post/7", `${query}&media=2`)).toBe("/post/7?media=2");
      expect(destination("/", query)).toBe("/");
    }
  });
});

describe("canViewPostPermalink with injected dependencies", () => {
  it("denies a missing post without consulting dependencies", async () => {
    const deps = dependencies();
    expect(await canViewPostPermalink(undefined, VIEWER, deps)).toBe(false);
    expectUnused(deps);
  });

  it.each(["public", null, undefined])("allows a guest for public Feed audience %s under the pure rule, not the separate UI gate", async audience => {
    const deps = dependencies();
    expect(await canViewPostPermalink({ ...feed, audience }, null, deps)).toBe(true);
    expectUnused(deps);
  });

  it.each([
    { role: "owner", viewer: AUTHOR, friend: false, allowed: true },
    { role: "friend", viewer: VIEWER, friend: true, allowed: true },
    { role: "stranger", viewer: VIEWER, friend: false, allowed: false },
    { role: "anonymous", viewer: null, friend: false, allowed: false },
  ])("applies private Feed access for $role", async ({ viewer, friend, allowed }) => {
    const deps = dependencies();
    deps.areFriends.mockResolvedValue(friend);
    expect(await canViewPostPermalink({ ...feed, audience: "private" }, viewer, deps)).toBe(allowed);
    if (viewer === VIEWER) expect(deps.areFriends.mock.calls).toEqual([[AUTHOR, VIEWER]]);
    else expectUnused(deps);
    if (viewer === null) expect(await canViewPostPermalink({ ...feed, audience: "private" }, undefined, deps)).toBe(false);
    expect(deps.getOrgPageById).not.toHaveBeenCalled();
  });

  it.each([
    { format: "modern", marker: { pageId: PAGE, linkSiteName: "page:44" } },
    { format: "legacy", marker: { pageId: null, linkSiteName: `page:${PAGE}` } },
  ])("allows a guest for a public $format Page, independent of Feed audience", async ({ marker }) => {
    const deps = dependencies();
    expect(await canViewPostPermalink({ ...feed, audience: "private", ...marker }, null, deps)).toBe(true);
    expect(deps.getOrgPageById.mock.calls).toEqual([[PAGE]]);
    expect(deps.isPageAdmin).not.toHaveBeenCalled();
    expect(deps.isPageFollower).not.toHaveBeenCalled();
    expect(deps.areFriends).not.toHaveBeenCalled();
  });

  it.each([
    { role: "approved follower", viewer: VIEWER, admin: false, follower: true },
    { role: "admin", viewer: VIEWER, admin: true, follower: false },
    { role: "owner via isPageAdmin", viewer: OWNER, admin: true, follower: false },
  ])("allows a private Page $role", async ({ viewer, admin, follower }) => {
    const deps = dependencies();
    deps.getOrgPageById.mockResolvedValue({ id: PAGE, visibility: "private" });
    deps.isPageAdmin.mockResolvedValue(admin);
    deps.isPageFollower.mockResolvedValue(follower);
    expect(await canViewPostPermalink(pagePost, viewer, deps)).toBe(true);
    expect(deps.isPageAdmin.mock.calls).toEqual([[PAGE, viewer]]);
    expect(deps.isPageFollower.mock.calls).toEqual([[PAGE, viewer]]);
    expect(deps.areFriends).not.toHaveBeenCalled();
  });

  it("denies a private Page pending follower, stranger, and anonymous viewer", async () => {
    for (const viewer of [VIEWER, null, undefined]) {
      const deps = dependencies();
      deps.getOrgPageById.mockResolvedValue({ id: PAGE, visibility: "private" });
      expect(await canViewPostPermalink(pagePost, viewer, deps)).toBe(false);
      if (viewer === VIEWER) {
        expect(deps.isPageFollower.mock.calls).toEqual([[PAGE, VIEWER]]);
        expect(deps.isPageAdmin.mock.calls).toEqual([[PAGE, VIEWER]]);
      } else {
        expect(deps.isPageFollower).not.toHaveBeenCalled();
        expect(deps.isPageAdmin).not.toHaveBeenCalled();
      }
    }
  });

  it("does not grant a publishing author private Page access merely for authorship or friendship", async () => {
    const deps = dependencies();
    deps.getOrgPageById.mockResolvedValue({ id: PAGE, visibility: "private" });
    deps.areFriends.mockResolvedValue(true);
    expect(await canViewPostPermalink(pagePost, AUTHOR, deps)).toBe(false);
    expect(deps.isPageAdmin.mock.calls).toEqual([[PAGE, AUTHOR]]);
    expect(deps.isPageFollower.mock.calls).toEqual([[PAGE, AUTHOR]]);
    expect(deps.areFriends).not.toHaveBeenCalled();
  });

  it.each([
    { state: "missing", page: null },
    { state: "suspended", page: { id: PAGE, visibility: "public", isSuspended: true } },
  ])("denies a $state Page even to its owner", async ({ page }) => {
    for (const viewer of [OWNER, AUTHOR, null]) {
      const deps = dependencies();
      deps.getOrgPageById.mockResolvedValue(page);
      deps.isPageAdmin.mockResolvedValue(true);
      expect(await canViewPostPermalink(pagePost, viewer, deps)).toBe(false);
      expect(deps.isPageAdmin).not.toHaveBeenCalled();
      expect(deps.isPageFollower).not.toHaveBeenCalled();
    }
  });

  it("denies flagged posts to guests and authors before any dependency lookup", async () => {
    for (const post of [feed, pagePost]) {
      for (const viewer of [null, AUTHOR]) {
        const deps = dependencies();
        expect(await canViewPostPermalink({ ...post, isFlagged: true }, viewer, deps)).toBe(false);
        expectUnused(deps);
      }
    }
  });

  it.each(["viewer-to-author", "author-to-viewer"])("denies a block in the %s direction before Feed or Page access", async direction => {
    for (const post of [feed, { ...feed, audience: "private" }, pagePost]) {
      const deps = dependencies();
      deps.areFriends.mockResolvedValue(true);
      deps.isPageAdmin.mockResolvedValue(true);
      deps.isUserBlocked.mockImplementation(async (from, to) => direction === "viewer-to-author"
        ? from === VIEWER && to === AUTHOR
        : from === AUTHOR && to === VIEWER);
      expect(await canViewPostPermalink(post, VIEWER, deps)).toBe(false);
      expect(deps.isUserBlocked).toHaveBeenCalledTimes(2);
      expect(deps.isUserBlocked).toHaveBeenCalledWith(VIEWER, AUTHOR);
      expect(deps.isUserBlocked).toHaveBeenCalledWith(AUTHOR, VIEWER);
      expect(deps.areFriends).not.toHaveBeenCalled();
      expect(deps.getOrgPageById).not.toHaveBeenCalled();
      expect(deps.isPageAdmin).not.toHaveBeenCalled();
    }
  });

  it.each([
    { state: "future", scheduledAt: new Date("2999-01-01T00:00:00Z") },
    { state: "overdue", scheduledAt: new Date(0) },
  ])("denies a non-null $state schedule to every nonauthor", async ({ scheduledAt }) => {
    for (const post of [feed, pagePost]) {
      for (const viewer of [VIEWER, null, undefined]) {
        const deps = dependencies();
        deps.isPageAdmin.mockResolvedValue(true);
        expect(await canViewPostPermalink({ ...post, scheduledAt }, viewer, deps)).toBe(false);
        expectUnused(deps);
      }
    }
  });

  it("allows the scheduled author only subject to all remaining guards", async () => {
    const cases: { post: Post; page?: { id: number; visibility?: string; isSuspended?: boolean } | null; admin?: boolean; allowed: boolean }[] = [
      { post: feed, allowed: true },
      { post: { ...feed, audience: "private" }, allowed: true },
      { post: pagePost, allowed: true },
      { post: pagePost, page: { id: PAGE, visibility: "private" }, allowed: false },
      { post: pagePost, page: { id: PAGE, visibility: "private" }, admin: true, allowed: true },
      { post: { ...feed, isFlagged: true }, allowed: false },
      { post: pagePost, page: null, admin: true, allowed: false },
      { post: pagePost, page: { id: PAGE, isSuspended: true }, admin: true, allowed: false },
      { post: { ...feed, linkSiteName: "page:bad" }, allowed: false },
    ];
    for (const { post, page, admin = false, allowed } of cases) {
      const deps = dependencies();
      if (page !== undefined) deps.getOrgPageById.mockResolvedValue(page);
      deps.isPageAdmin.mockResolvedValue(admin);
      expect(await canViewPostPermalink({ ...post, scheduledAt: new Date(0) }, AUTHOR, deps)).toBe(allowed);
      expect(deps.isUserBlocked).not.toHaveBeenCalled();
    }
  });

  it("keeps malformed Page markers inaccessible instead of treating them as public Feed posts", async () => {
    const markers = [
      ...[0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1].map(pageId => ({ pageId, linkSiteName: `page:${PAGE}` })),
      ...["page:", "page:0", "page:01", "page:-1", "page:1.5", "page:bad", "page:33junk", "page:33\n", "page:9007199254740992"].map(linkSiteName => ({ linkSiteName })),
    ];
    for (const marker of markers) {
      for (const viewer of [null, AUTHOR]) {
        const deps = dependencies();
        expect(await canViewPostPermalink({ ...feed, ...marker }, viewer, deps)).toBe(false);
        expectUnused(deps);
      }
    }
  });
});
