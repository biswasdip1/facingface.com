import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";

const fixture = vi.hoisted(() => ({
  user: { id: 1, role: "user" } as { id: number; role: string } | null,
  create: vi.fn(),
}));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: fixture.user, loading: false }) }));
vi.mock("@/lib/trpc", () => ({ trpc: { danceLiveLive: {
  create: { useMutation: () => ({ mutateAsync: fixture.create, isPending: false }) },
  list: { useQuery: () => ({ data: [{ streamId: 7, hostId: 2, title: "Family Dance", audience: "private", viewerCount: 2, host: { name: "Host" } }], isLoading: false, isSuccess: true, isFetching: false, refetch: vi.fn() }) },
  reports: { useQuery: () => ({ data: [{ id: 11, streamId: 8, title: "Reported private Live", audience: "private", status: "active", hostName: "Host", reason: "Obscene language" }], isSuccess: true, refetch: vi.fn() }) },
  moderateEnd: { useMutation: () => ({ mutateAsync: vi.fn(), isPending: false }) },
} } }));
vi.mock("@/components/LiveBroadcast", () => ({ default: () => null }));
vi.mock("@/components/LiveViewer", () => ({ default: () => null }));
import GroupLive from "../client/src/components/danceLive/GroupLive";

beforeEach(() => { fixture.user = { id: 1, role: "user" }; vi.clearAllMocks(); });
const render = () => renderToStaticMarkup(createElement(GroupLive));
const source = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

describe("group Live client fixture", () => {
  it("requires sign-in and does not render room/chat controls for guests", () => {
    fixture.user = null;
    expect(render()).toContain("Sign in to start or watch group Live");
    expect(render()).not.toContain("Administrator");
  });
  it("renders explicit audience and unchecked rules without automatically creating anything", () => {
    const html = render();
    expect(html).toContain("Public · signed-in members");
    expect(html).toContain("Private · you and accepted friends");
    expect(html).toContain("I accept the family-friendly rules");
    expect(html).not.toContain('checked=""');
    expect(html).toContain("Start 10-minute Live");
    expect(fixture.create).not.toHaveBeenCalled();
  });
  it("exposes reported private metadata only in the administrator queue", () => {
    expect(render()).not.toContain("Reported private Live");
    fixture.user!.role = "admin";
    const html = render();
    expect(html).toContain("Reported private Live");
    expect(html).toContain("Obscene language");
    expect(html).toContain("End reported Live");
    expect(html).toContain("does not grant access to private video or chat");
  });
  it("wires host/viewer to ten minutes and uses only database polling for chat", () => {
    const text = source("client/src/components/danceLive/GroupLive.tsx");
    expect(text.match(/durationMs=\{DL_LIVE_STREAM_DURATION_MS\}/g)).toHaveLength(2);
    expect(text).toContain("refetchInterval: active ? 2_000 : false");
    expect(text).toContain("facingface:dl:audience:${user.id}");
    expect(text).not.toMatch(/socket\.io|MediaRecorder|userSettings|posts\.create/);
    expect(text).toContain('maxLength={240}');
  });
  it("keeps ordinary host/viewer defaults and accepts only scoped server duration", () => {
    for (const file of ["client/src/components/LiveBroadcast.tsx", "client/src/components/LiveViewer.tsx"]) {
      const text = source(file);
      expect(text).toContain("durationMs = LIVE_STREAM_DURATION_MS");
      expect(text).toContain("scopedLiveStreamDuration(serverDurationMs ?? durationMs)");
      expect(text).toContain("Math.min(limitMs, expiresAt - serverNow)");
    }
  });
});
