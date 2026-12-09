import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import ts from "typescript";
import { getPostPageId } from "../shared/postPermalink";
import { postPermalinkBaseline, withoutPostPermalinkEdits } from "./test-support/post-permalink";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
function arrowFor(source: string, variable: string): string {
  const ast = ts.createSourceFile("fixture.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let result = "";
  const walk = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === variable && node.initializer && ts.isArrowFunction(node.initializer)) result = node.initializer.getText(ast);
    ts.forEachChild(node, walk);
  };
  walk(ast);
  if (!result) throw new Error(`Missing actual source handler ${variable}`);
  return result;
}
const js = (arrow: string) => ts.transpileModule(`(${arrow})`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
function detailHandler(deps: Record<string, unknown>) {
  const source = read("server/routers.ts");
  const ast = ts.createSourceFile("routers.ts", source, ts.ScriptTarget.Latest, true);
  let handler = "";
  const walk = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === "postsRouter") {
      const find = (child: ts.Node) => {
        if (ts.isPropertyAssignment(child) && child.name.getText(ast) === "getById") {
          const call = child.initializer as ts.CallExpression;
          handler = call.arguments[0].getText(ast);
        } else ts.forEachChild(child, find);
      };
      ts.forEachChild(node, find);
    } else ts.forEachChild(node, walk);
  };
  walk(ast);
  if (!handler) throw new Error("Missing actual posts.getById handler");
  return new Function("deps", `const {getPostForViewer,getPostPageId,getOrgPageById,getUserById,getLikeCounts,getCommentCounts}=deps; return ${js(handler)}`)(deps) as (args: any) => Promise<any>;
}
function api(post: any) {
  const deps = {
    getPostForViewer: vi.fn(async () => post), getPostPageId,
    getOrgPageById: vi.fn(async () => ({ id: 7, name: "Sample Page", handle: "sample", logo: "/sample.png" })),
    getUserById: vi.fn(async () => ({ id: 3, name: "Publishing member", avatar: null })),
    getLikeCounts: vi.fn(async () => ({ 91: 4 })), getCommentCounts: vi.fn(async () => ({ 91: 2 })),
  };
  return { deps, run: detailHandler(deps) };
}

describe("Actual direct-post API query with injected read-only fixtures", () => {
  it("returns no content or identity for a denied/missing post", async () => {
    const { deps, run } = api(undefined);
    expect(await run({ input: { postId: 91 }, ctx: {} })).toBeNull();
    expect(deps.getUserById).not.toHaveBeenCalled(); expect(deps.getLikeCounts).not.toHaveBeenCalled();
  });
  it("keeps personal Feed data out of guest Page-only queries", async () => {
    const { deps, run } = api({ id: 91, authorId: 3, pageId: null });
    expect(await run({ input: { postId: 91, pageOnly: true }, ctx: {} })).toBeNull();
    expect(deps.getUserById).not.toHaveBeenCalled();
  });
  it.each([{ pageId: 7 }, { linkSiteName: "page:7" }])("resolves public Page identity and durable counts with marker %o", async marker => {
    const { run } = api({ id: 91, authorId: 3, ...marker });
    const result = await run({ input: { postId: 91, pageOnly: true }, ctx: {} });
    expect(result.post.id).toBe(91); expect(result.page.handle).toBe("sample");
    expect(result.author.id).toBe(3); expect(result.likeCount).toBe(4); expect(result.commentCount).toBe(2);
  });
  it("uses viewer authorization for inaccessible reshare originals", async () => {
    const { deps, run } = api({ id: 91, authorId: 3, resharedFromId: 45 });
    deps.getPostForViewer.mockResolvedValueOnce({ id: 91, authorId: 3, resharedFromId: 45 }).mockResolvedValueOnce(undefined);
    const result = await run({ input: { postId: 91 }, ctx: { user: { id: 12 } } });
    expect(deps.getPostForViewer).toHaveBeenNthCalledWith(2, 45, 12);
    expect(result.resharedPost).toBeNull(); expect(result.resharedAuthor).toBeNull();
  });
});

function linkHandlers(navigator: Record<string, unknown>) {
  const source = read("client/src/components/PostLinkActions.tsx");
  const url = () => "https://www.facingface.com/post/91";
  const toast = { success: vi.fn() }; const onShared = vi.fn(); const setManualLink = vi.fn();
  const copy = new Function("navigator", "url", "toast", "onShared", "setManualLink", `return ${js(arrowFor(source, "copyLink"))}`)(navigator, url, toast, onShared, setManualLink);
  const share = new Function("navigator", "url", "toast", "onShared", "setManualLink", "copyLink", "text", `return ${js(arrowFor(source, "share"))}`)(navigator, url, toast, onShared, setManualLink, copy, "Example article");
  return { copy, share, toast, onShared, setManualLink };
}
describe("Actual Share and Copy handlers with synthetic browser capabilities", () => {
  it("Copy always copies even when native sharing exists", async () => {
    const navigator = { clipboard: { writeText: vi.fn(async () => {}) }, share: vi.fn() }; const h = linkHandlers(navigator);
    await h.copy(); expect(navigator.share).not.toHaveBeenCalled();
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("https://www.facingface.com/post/91"); expect(h.onShared).toHaveBeenCalledOnce();
  });
  it("native Share receives the exact stable permalink", async () => {
    const navigator = { share: vi.fn(async () => {}) }; const h = linkHandlers(navigator); await h.share();
    expect(navigator.share).toHaveBeenCalledWith({ title: "Example article", url: "https://www.facingface.com/post/91" }); expect(h.onShared).toHaveBeenCalledOnce();
  });
  it("cancelled native sharing does not count or open fallback", async () => {
    const h = linkHandlers({ share: vi.fn(async () => { throw Object.assign(new Error("cancel"), { name: "AbortError" }); }) });
    await h.share(); expect(h.onShared).not.toHaveBeenCalled(); expect(h.setManualLink).not.toHaveBeenCalled();
  });
  it("missing native Share falls back to copy", async () => {
    const navigator = { clipboard: { writeText: vi.fn(async () => {}) } }; const h = linkHandlers(navigator); await h.share();
    expect(navigator.clipboard.writeText).toHaveBeenCalledOnce();
  });
  it.each([{}, { clipboard: { writeText: async () => { throw new Error("denied"); } } }])("clipboard failure provides a selectable manual link", async navigator => {
    const h = linkHandlers(navigator); await h.copy();
    expect(h.setManualLink).toHaveBeenCalledWith("https://www.facingface.com/post/91"); expect(h.onShared).not.toHaveBeenCalled();
  });
});

describe("Permalink UI and cumulative preservation", () => {
  it("restores every earlier application byte outside exact authorized edits", () => {
    for (const [path, baseline] of Object.entries(postPermalinkBaseline)) {
      expect(createHash("sha256").update(withoutPostPermalinkEdits(path, read(path))).digest("hex"), path).toBe(baseline.sha256);
    }
  });
  it("uses distinct timestamp and Page/profile identity links without nested anchors", () => {
    const card = read("client/src/components/PostCard.tsx");
    expect(card).toContain('href={getPostPath(post.id)} title="Open this post"');
    expect(card).toContain('href={authorHref ?? `/profile/${post.authorId}`}');
    expect(card).toContain('if (user) recordShare.mutate');
    expect(read("client/src/pages/PageView.tsx")).toContain('authorHref={`/p/${page.handle}`}');
  });
  it("opens full articles with comments and retains focused media", () => {
    const detail = read("client/src/pages/PostDetail.tsx");
    expect(detail).toContain('pageOnly: !user'); expect(detail).toContain('initialExpanded'); expect(detail).toContain('initialCommentsOpen');
    expect(detail).toContain('if (!user && !error) return <Landing />');
    expect(detail).toContain('page ? "Back to Page" : "Back to Feed"'); expect(detail).toContain('requestedMediaIndex');
    expect(detail.match(/readOnly={!user}/g)).toHaveLength(2);
    expect(detail).toContain('if (!user && guestSignIn) return <Landing />');
    expect(detail).toContain('readOnly={readOnly}');
    const card = read("client/src/components/PostCard.tsx");
    expect(card.match(/\{ enabled: !readOnly \}/g)).toHaveLength(3);
    expect(card).toContain('!readOnly && <PollCard');
    expect(card).toContain('!readOnly && <div className="ff-post-reaction-summary"');
    expect(card).toContain('!readOnly && showComments');
    expect(card).toContain('!readOnly && !showComments');
    expect(card).toContain('Sign in to react or comment');
    expect(card).toContain('if (readOnly || !post.text) return');
    expect(card).toContain('if (readOnly) return;');
  });
  it("retains 2FA/passkey reloads and uses a safe exact-post password destination", () => {
    const landing = read("client/src/pages/Landing.tsx");
    expect(landing).toContain('window.location.href = getPostSignInDestination(window.location)');
    expect(landing.match(/onSuccess: \(\) => \{ window.location.reload\(\); \}/g)).toHaveLength(2);
    expect(read("client/public/manus-routes.json")).toContain('"/post/:id"');
  });
});
