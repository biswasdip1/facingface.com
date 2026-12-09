import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DanceLiveClipDTO } from "../shared/danceLive";

const fixtures = vi.hoisted(() => ({
  items: [] as DanceLiveClipDTO[],
  selected: null as DanceLiveClipDTO | null,
  error: null as { message: string } | null,
  calls: [] as string[],
}));
vi.mock("../client/src/_core/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: 7, name: "Test member", role: "user" } }),
}));
vi.mock("../client/src/lib/trpc", () => {
  const result = (data: unknown, error: unknown = null) => ({
    data,
    error,
    isLoading: false,
    refetch: vi.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
  });
  const mutation = () => ({ isPending: false, mutateAsync: vi.fn() });
  return {
    trpc: {
      useUtils: () => ({
        danceLive: { invalidate: vi.fn() },
        posts: { invalidate: vi.fn() },
      }),
      danceLive: {
        feed: {
          useInfiniteQuery: () => {
            fixtures.calls.push("feed");
            return result(
              { pages: [{ items: fixtures.items, nextCursor: null }] },
              fixtures.error,
            );
          },
        },
        mine: { useQuery: () => result(fixtures.items) },
        get: { useQuery: () => result(fixtures.selected, fixtures.error) },
        report: { useMutation: mutation },
        discard: { useMutation: mutation },
        review: { useMutation: mutation },
      },
    },
  };
});
import DanceLive from "../client/src/pages/DanceLive";

const clip = (
  status: DanceLiveClipDTO["status"] = "approved",
): DanceLiveClipDTO => ({
  clipId: 24,
  videoUrl: "/api/dance-live/media/24/video",
  thumbnailUrl: "/api/dance-live/media/24/thumbnail",
  caption: "Dance together",
  audience: "public",
  status,
  duration: 30.9,
  musicId: "dl-ne-01",
  author: { id: 7, name: "Test member", avatar: null },
  feedPostId: null,
  shareToFeed: false,
  createdAt: "2026-12-09T00:00:00.000Z",
  reviewReason: null,
});
const render = () =>
  renderToStaticMarkup(
    React.createElement(Router, {
      ssrPath: "/dance-live",
      children: React.createElement(DanceLive),
    }),
  );

beforeEach(() => {
  fixtures.items = [];
  fixtures.selected = null;
  fixtures.error = null;
  fixtures.calls = [];
  vi.stubGlobal("window", {
    location: { search: "", origin: "https://www.facingface.com" },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Actual Dance & Live page with isolated data", () => {
  it("renders the visible page title, three member sections, limits and original Reels link", () => {
    const html = render();
    expect(html).toContain("Dance &amp; Live");
    expect(html).toContain("D&amp;L");
    expect(html).toContain("31 seconds");
    expect(html).toContain("10 minutes");
    for (const label of ["Watch", "Create", "Live", "Original Reels"])
      expect(html).toContain(label);
    expect(html).toContain('href="/reels"');
    expect(html).not.toContain("D&L administrator review");
    expect(html).not.toContain("<audio");
  });
  it("renders an approved clip with authenticated media, visible Copy URL, Report and owner Delete", () => {
    fixtures.items = [clip()];
    const html = render();
    expect(html).toContain('data-dance-clip="24"');
    expect(html).toContain('src="/api/dance-live/media/24/video"');
    expect(html).toContain('preload="none"');
    expect(html).toContain("controls=");
    expect(html).toContain("Copy URL");
    expect(html).toContain("Report");
    expect(html).toContain("Delete");
    expect(html).not.toContain("autoplay");
    expect(html).not.toContain("/media/dance-live");
  });
  it("opens an exact selected clip and makes a pending submission visibly owner-only", () => {
    vi.stubGlobal("window", {
      location: { search: "?clip=24", origin: "https://www.facingface.com" },
    });
    fixtures.selected = clip("pending");
    const html = render();
    expect(html).toContain('data-dance-clip="24"');
    expect(html).toContain("Awaiting family-friendly video and audio review");
    expect(html).toContain("Only you and administrators");
    expect(html).not.toContain("Copy URL");
  });
  it("does not render private media when the API denies access and shows retry", () => {
    vi.stubGlobal("window", {
      location: { search: "?clip=24", origin: "https://www.facingface.com" },
    });
    fixtures.error = { message: "Clip not found." };
    const html = render();
    expect(html).toContain('role="alert"');
    expect(html).toContain("Clip not found.");
    expect(html).toContain("Try again");
    expect(html).not.toContain("/api/dance-live/media/24/video");
  });
  it("links only an explicitly requested approved Feed post", () => {
    fixtures.items = [{ ...clip(), shareToFeed: true, feedPostId: 88 }];
    const html = render();
    expect(html).toContain('href="/post/88"');
    expect(html).toContain("Open the linked Feed post");
  });
});
