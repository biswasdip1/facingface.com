import { createElement } from "react";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as cheerio from "cheerio";
import PostLinkActions from "../client/src/components/PostLinkActions";
import { postSharingBaseline, withoutPostSharingEdits } from "./test-support/post-sharing";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const props = { postId: 91, text: "Sample Page article", shareCount: 4, onShared: () => {} };

// The Node-only Vitest config uses classic JSX; production Vite uses its React plugin.
beforeAll(() => { vi.stubGlobal("React", React); });
afterAll(() => { vi.unstubAllGlobals(); });

describe("Visible copy URL on Page and Feed posts", () => {
  it("renders an immediately visible labelled copy icon without opening the Share menu", () => {
    const $ = cheerio.load(renderToStaticMarkup(createElement(PostLinkActions, { ...props, variant: "copy" })));
    const button = $('button[aria-label="Copy post URL"]');
    expect(button).toHaveLength(1);
    expect(button.text()).toBe("Copy URL");
    expect(button.attr("type")).toBe("button");
    expect(button.attr("title")).toContain("unique URL");
    expect(button.find("svg")).toHaveLength(1);
    expect(button.attr("class")).toContain("focus-visible:outline");
    expect(button.find("span").attr("class") ?? "").not.toContain("ff-post-action-label");
    expect($('button[aria-label="Share or copy post link"]')).toHaveLength(0);
  });

  it("retains the original Share trigger and count as the default mode", () => {
    const $ = cheerio.load(renderToStaticMarkup(createElement(PostLinkActions, props)));
    const button = $('button[aria-label="Share or copy post link"]');
    expect(button).toHaveLength(1);
    expect(button.text()).toContain("Share");
    expect(button.text()).toContain("4");
    expect($('button[aria-label="Copy post URL"]')).toHaveLength(0);
  });

  it("mounts copy in every post header, not only owner controls or the action menu", () => {
    const card = read("client/src/components/PostCard.tsx");
    const start = card.indexOf('<p className="ff-post-meta');
    const end = card.indexOf("</p>", start);
    const metadata = card.slice(start, end);
    expect(metadata).toContain("flex-wrap");
    expect(metadata).toContain('variant="copy"');
    expect(metadata).toContain("postId={post.id}");
    expect(metadata).toContain("if (user && !readOnly) recordShare.mutate");
    expect(metadata).not.toContain("canManage");
    expect(metadata).not.toContain("isOwner");
    expect(card).toContain('<PostLinkActions postId={post.id} text={post.text} shareCount={shareCount}');
    expect(read("client/src/pages/PageView.tsx")).toContain("<PostCard");
    expect(read("client/src/pages/Feed.tsx")).toContain("<PostCard");
  });

  it("uses the unchanged exact copy callback and selectable fallback", () => {
    const source = read("client/src/components/PostLinkActions.tsx");
    expect(source).toContain("onClick={() => { void copyLink(); }}");
    expect(source).toContain("await navigator.clipboard.writeText(link)");
    expect(source).toContain('toast.success("Post link copied!")');
    expect(source).toContain("setManualLink(link)");
    expect(source).toContain("event.currentTarget.select()");
  });

  it("preserves the prior source byte-for-byte outside the exact sharing enhancement regions", () => {
    for (const [path, baseline] of Object.entries(postSharingBaseline)) {
      expect(createHash("sha256").update(withoutPostSharingEdits(path, read(path))).digest("hex"), path).toBe(baseline.sha256);
    }
  });
});
