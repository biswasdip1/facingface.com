import React, { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { parseYouTubeUrl, youtubeWatchUrl } from "../client/src/lib/youtube";
import { chatVideoForUrl } from "../client/src/lib/chatMedia";
import YouTubePreview from "../client/src/components/YouTubePreview";
import PostCard from "../client/src/components/PostCard";
import GroupPostCard from "../client/src/components/GroupPostCard";
import ChatMessageContent from "../client/src/components/ChatMessageContent";
import { WebsiteNoticeContent } from "../client/src/components/WebsiteNoticePopup";

// This suite uses no server, real authentication, database, mail or payment calls.
vi.mock("wouter", () => ({
  useLocation: () => ["/", vi.fn()],
  Link: ({ children, ...props }: ComponentProps<"a">) => createElement("a", props, children),
}));
vi.mock("../client/src/_core/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: 1, role: "user" }, isAuthenticated: true }),
}));
vi.mock("../client/src/lib/trpc", () => {
  const endpoint: object = new Proxy({}, {
    get: (_target, key) => {
      if (key === "useQuery") return () => ({ data: undefined, isLoading: false });
      if (key === "useMutation") return () => ({ isPending: false, mutate: vi.fn(), mutateAsync: vi.fn() });
      if (key === "useUtils") return () => endpoint;
      return endpoint;
    },
  });
  return { trpc: endpoint };
});
// Vitest's existing config transforms TSX without the production React plugin.
beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

const ID = "dQw4w9WgXcQ";
const watch = `https://www.youtube.com/watch?v=${ID}`;
const short = `https://www.youtube.com/shorts/${ID}`;
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function assertTapOnly(html: string, destination = watch) {
  expect(html).toContain(`href="${destination}"`);
  expect(html).toContain('target="_blank"');
  expect(html).toContain('rel="noopener noreferrer"');
  expect(html).toContain("Watch on YouTube");
  expect(html).toContain("Opens YouTube only when you tap");
  expect(html.match(/data-youtube-preview/g)).toHaveLength(1);
  expect(html).not.toMatch(/<iframe|<script|<video|<audio|\/embed\/|autoplay=/i);
}

const ordinaryPost: ComponentProps<typeof PostCard>["post"] = {
  id: 71, authorId: 2, text: watch, createdAt: new Date("2026-11-25T12:00:00Z"),
  mediaUrl: null, photo2Url: null, photo3Url: null, photo1Caption: null, photo2Caption: null, photo3Caption: null,
  mediaType: null, linkUrl: watch, linkTitle: "Harmless QA video", linkDescription: "QA only", linkImage: null, linkSiteName: "YouTube",
  docUrl: null, docName: null, docSize: null, docType: null, bgColor: null, audioUrl: null, audioName: null, audioDuration: null,
};
const groupPost: ComponentProps<typeof GroupPostCard>["post"] = {
  id: 72, authorId: 2, content: short, createdAt: ordinaryPost.createdAt,
  mediaUrl: null, mediaType: null, photo2Url: null, photo3Url: null, photo1Caption: null, photo2Caption: null, photo3Caption: null,
  videoPosterUrl: null, audioUrl: null, audioName: null, docUrl: null, docName: null, docSize: null, bgColor: null,
  linkUrl: short, linkTitle: "Harmless QA Short", linkDescription: null, linkImage: null, linkSiteName: "YouTube",
};

function postHtml(changes: Partial<typeof ordinaryPost> = {}) {
  return renderToStaticMarkup(createElement(PostCard, { post: { ...ordinaryPost, ...changes }, author: { id: 2, name: "QA Member", avatar: null }, likeCount: 0, isLiked: false }));
}
function groupHtml(changes: Partial<typeof groupPost> = {}) {
  return renderToStaticMarkup(createElement(GroupPostCard, { groupHandle: "qa-only", post: { ...groupPost, ...changes } }));
}

describe("strict YouTube recognition and canonical navigation", () => {
  it.each([
    watch, `https://youtube.com/watch?v=${ID}&autoplay=1&redirect=https://evil.test`,
    `https://youtu.be/${ID}?t=30`, `http://www.youtube.com/watch?v=${ID}`,
    `https://www.youtu.be/${ID}/`, `https://m.youtube.com/watch?v=${ID}`,
    `https://music.youtube.com/watch?v=${ID}`, `https://youtube.com/live/${ID}`,
    `https://youtube.com/embed/${ID}?autoplay=1`,
    `https://www.youtube-nocookie.com/embed/${ID}`, `https://youtube-nocookie.com/embed/${ID}/`,
  ])("recognizes a video and produces only a canonical HTTPS watch URL: %s", url => {
    const video = parseYouTubeUrl(url);
    expect(video).toEqual({ id: ID, isShort: false });
    expect(youtubeWatchUrl(video!)).toBe(watch);
  });
  it.each([short, `https://m.youtube.com/shorts/${ID}/?feature=share`])("keeps Shorts vertical and canonical: %s", url => {
    const video = parseYouTubeUrl(url);
    expect(video).toEqual({ id: ID, isShort: true });
    expect(youtubeWatchUrl(video!)).toBe(short);
  });
  it.each([
    null, undefined, "", "not a URL", "javascript:alert(1)", "data:text/html,hi", "file:///private",
    `//youtube.com/watch?v=${ID}`, `ftp://youtube.com/watch?v=${ID}`,
    `https://youtube.com.evil.test/watch?v=${ID}`, `https://notyoutube.com/watch?v=${ID}`,
    `https://youtu.be.evil.test/${ID}`, `https://example.test/?url=${watch}`,
    `https://user:pass@youtube.com/watch?v=${ID}`, `https://youtube.com@evil.test/watch?v=${ID}`,
    `https://youtube.com:8443/watch?v=${ID}`, `https://youtube.com/\nwatch?v=${ID}`,
    `https://youtube.com\\watch?v=${ID}`, `https://youtube.com/watch?v=bad`,
    `https://youtube.com/watch?v=${ID}extra`, `https://youtu.be/${ID}/extra`,
    `https://youtube.com/embed/${ID}/extra`, `https://youtube.com/channel/${ID}`,
    `https://youtube-nocookie.com/watch?v=${ID}`, `https://youtube.com/watch?v=%3Cscript%3E`,
  ])("does not convert unsafe, impersonating or non-video input into a player: %s", url => expect(parseYouTubeUrl(url)).toBeNull());
  it("does not construct navigation from an invalid ID", () => {
    expect(youtubeWatchUrl({ id: "../evil?autoplay=1", isShort: false })).toBeNull();
    expect(renderToStaticMarkup(createElement(YouTubePreview, { video: { id: "bad", isShort: false } }))).toBe("");
  });
  it("never supplies an embed or arbitrary query for a chat YouTube preview", () => {
    const video = chatVideoForUrl(`https://youtu.be/${ID}?autoplay=1&si=tracking`);
    expect(video?.url).toBe(watch);
    expect(video?.embedUrl).toBeUndefined();
    expect(video?.youtube).toEqual({ id: ID, isShort: false });
  });
});

describe("thumbnail-only complete React surfaces", () => {
  it("renders a lazy image and accessible explicit watch link, not a media player", () => {
    const html = renderToStaticMarkup(createElement(YouTubePreview, { video: { id: ID, isShort: false } }));
    assertTapOnly(html);
    expect(html).toContain(`src="https://i.ytimg.com/vi/${ID}/hqdefault.jpg"`);
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('referrerPolicy="no-referrer"');
    expect(html).toContain("opens externally");
    expect(html).toContain("focus-visible:ring-2");
  });
  it("escapes metadata instead of interpreting HTML", () => {
    const html = renderToStaticMarkup(createElement(YouTubePreview, { video: { id: ID, isShort: false }, title: "<script>bad()</script>" }));
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
  });
  it("ordinary feed/profile/Page post renders one preview without a second generic link card", () => assertTapOnly(postHtml()));
  it("metadata-free URL-only ordinary post renders one watch link without a compact duplicate", () => {
    const html = postHtml({ linkUrl: null, linkTitle: null, linkDescription: null, linkSiteName: null });
    assertTapOnly(html);
    expect(html.match(/href="https:\/\/www.youtube.com\/watch/g)).toHaveLength(1);
  });
  it("does not label an extracted video with another website's metadata", () => {
    const html = postHtml({ linkUrl: "https://example.test/article", linkTitle: "NOT_THE_VIDEO_TITLE", linkDescription: null });
    assertTapOnly(html);
    expect(html).not.toContain("NOT_THE_VIDEO_TITLE");
  });
  it("ordinary Shorts render a vertical tap-only preview", () => assertTapOnly(postHtml({ text: short, linkUrl: short }), short));
  it("Public Group Shorts render a vertical tap-only preview", () => assertTapOnly(groupHtml(), short));
  it("Public Group standard videos and metadata-free text URLs remain previewable", () => {
    assertTapOnly(groupHtml({ content: watch, linkUrl: watch }));
    assertTapOnly(groupHtml({ content: watch, linkUrl: null, linkTitle: null }));
  });
  it.each([watch, short, `https://www.youtube-nocookie.com/embed/${ID}`])("automatic/admin website notice has no YouTube frame: %s", videoUrl => {
    assertTapOnly(renderToStaticMarkup(createElement(WebsiteNoticeContent, { notice: { title: "QA Notice", message: "QA only", version: 1, videoUrl } })), videoUrl === short ? short : watch);
  });
  it("chat YouTube preview contains no expandable player or second video CTA", () => {
    const html = renderToStaticMarkup(createElement(ChatMessageContent, { text: `Watch (${short}).` }));
    assertTapOnly(html, short);
    expect(html).not.toContain("Play shared video");
    expect(html).not.toContain("Open original video");
  });
  it("invalid/impersonating notice URLs never become iframes", () => {
    const html = renderToStaticMarkup(createElement(WebsiteNoticeContent, { notice: { title: "QA", message: "QA", version: 1, videoUrl: `https://notyoutube.com/watch?v=${ID}` } }));
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("data-youtube-preview");
  });
  it("retains Vimeo notice player and click-gated Vimeo/file chat controls", () => {
    const notice = renderToStaticMarkup(createElement(WebsiteNoticeContent, { notice: { title: "QA", message: "QA", version: 1, videoUrl: "https://vimeo.com/12345678" } }));
    expect(notice).toContain('src="https://player.vimeo.com/video/12345678"');
    for (const text of ["https://vimeo.com/12345678", "https://cdn.example.test/video.mp4"]) {
      const chat = renderToStaticMarkup(createElement(ChatMessageContent, { text }));
      expect(chat).toContain("Play shared video");
      expect(chat).not.toContain("<iframe");
      expect(chat).not.toContain("<video");
    }
  });
  it("retains ordinary link cards and uploaded Group photo/video controls", () => {
    const html = postHtml({ text: "https://example.test/article", linkUrl: "https://example.test/article" });
    expect(html).toContain('href="https://example.test/article"');
    expect(html).not.toContain("data-youtube-preview");
    const group = groupHtml({ content: "Uploaded QA video", linkUrl: null, linkTitle: null, mediaUrl: "/uploads/qa-only.mp4", mediaType: "video" });
    expect(group).toContain('<video src="/uploads/qa-only.mp4"');
    expect(group).toContain("controls");
  });
  it("shared YouTube component has no programmatic opening and preserves parent-click isolation", () => {
    const source = read("client/src/components/YouTubePreview.tsx");
    expect(source).not.toMatch(/<iframe|window\.open|location\.(href|assign|replace)|useEffect|autoplay/i);
    expect(source).toContain("event.stopPropagation()");
    expect(source).toContain("setFailedThumbnailId(video.id)");
  });
});
