import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  stream: undefined as Record<string, unknown> | undefined,
  policy: undefined as Record<string, unknown> | undefined,
  allowed: true,
  end: vi.fn(async () => {}),
  count: vi.fn(async () => {}),
}));
vi.mock("./db", () => ({
  getLiveStream: vi.fn(async () => mocks.stream),
  endLiveStream: mocks.end,
  updateViewerCount: mocks.count,
  isUserSuspended: vi.fn(async () => ({ suspended: false })),
}));
vi.mock("./danceLiveLive", () => ({
  getDanceLivePolicy: vi.fn(async () => mocks.policy),
  canAccessDanceLiveStream: vi.fn(async () => mocks.allowed),
}));
vi.mock("./callSignaling", () => ({ initCallSignaling: vi.fn() }));

class FixtureSocket {
  id: string;
  connected = true;
  data: { userId?: number };
  handlers = new Map<string, (payload?: unknown) => unknown>();
  events: { event: string; data: Record<string, unknown> }[] = [];
  rooms = new Set<string>();
  constructor(id: string, userId?: number) { this.id = id; this.data = { userId }; }
  on(event: string, handler: (payload?: unknown) => unknown) { this.handlers.set(event, handler); }
  emit(event: string, data: Record<string, unknown>) { this.events.push({ event, data }); }
  async join(room: string) { this.rooms.add(room); }
  async leave(room: string) { this.rooms.delete(room); }
  disconnect() { this.connected = false; this.handlers.get("disconnect")?.(); }
  async trigger(event: string, payload?: unknown) {
    this.handlers.get(event)?.(payload);
    for (let i = 0; i < 30; i++) await Promise.resolve();
  }
}
class FixtureServer {
  connection?: (socket: FixtureSocket) => void;
  sockets = { sockets: new Map<string, FixtureSocket>() };
  events: { room: string; event: string; data: Record<string, unknown> }[] = [];
  on(_event: string, handler: (socket: FixtureSocket) => void) { this.connection = handler; }
  to(room: string) { return { emit: (event: string, data: Record<string, unknown>) => this.events.push({ room, event, data }) }; }
  in(room: string) { return { socketsLeave: () => { for (const socket of this.sockets.sockets.values()) socket.rooms.delete(room); } }; }
  connect(socket: FixtureSocket) { this.sockets.sockets.set(socket.id, socket); this.connection?.(socket); }
}
let live: typeof import("./liveStream");
const start = new Date("2026-12-09T01:00:00Z");

beforeEach(async () => {
  vi.resetModules(); vi.clearAllMocks(); vi.useFakeTimers(); vi.setSystemTime(start);
  mocks.stream = { id: 7, hostId: 1, startedAt: start, status: "active" };
  mocks.policy = undefined; mocks.allowed = true;
  live = await import("./liveStream");
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

function server() {
  const io = new FixtureServer(); live.attachLiveStreamHandlers(io as never); return io;
}

describe("Live deadline scopes", () => {
  it("expires ordinary Live exactly at five minutes", async () => {
    live.registerLiveStreamDeadline({ id: 7, hostId: 1, startedAt: start });
    await vi.advanceTimersByTimeAsync(299999);
    expect(mocks.end).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.end).toHaveBeenCalledWith(7, 1);
  });
  it("expires D&L at ten minutes with the mirrored thirty-second warning", async () => {
    const io = server();
    live.registerLiveStreamDeadline({ id: 7, hostId: 1, startedAt: start, durationMs: 600000 });
    await vi.advanceTimersByTimeAsync(300000);
    expect(mocks.end).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(270000);
    expect(io.events.find(event => event.event === "live:time-warning")?.data).toMatchObject({ secondsLeft: 30, durationMs: 600000 });
    await vi.advanceTimersByTimeAsync(30000);
    expect(mocks.end).toHaveBeenCalledWith(7, 1);
    expect(io.events.find(event => event.event === "live:ended")?.data).toMatchObject({ reason: "time_limit" });
  });
  it.each([300000, 600000])("repeated registration cannot extend a %i scope", async durationMs => {
    live.registerLiveStreamDeadline({ id: 7, hostId: 1, startedAt: start, durationMs });
    await vi.advanceTimersByTimeAsync(60000);
    live.registerLiveStreamDeadline({ id: 7, hostId: 1, startedAt: new Date(Date.now()), durationMs });
    await vi.advanceTimersByTimeAsync(durationMs - 60000);
    expect(mocks.end).toHaveBeenCalledTimes(1);
  });
  it("does not extend an existing legacy deadline when re-registered as ten minutes", async () => {
    live.registerLiveStreamDeadline({ id: 7, hostId: 1, startedAt: start });
    live.registerLiveStreamDeadline({ id: 7, hostId: 1, startedAt: start, durationMs: 600000 });
    await vi.advanceTimersByTimeAsync(300000);
    expect(mocks.end).toHaveBeenCalledTimes(1);
  });
  it("does not accept arbitrary trusted durations", async () => {
    live.registerLiveStreamDeadline({ id: 7, hostId: 1, startedAt: start, durationMs: 3600000 });
    await vi.advanceTimersByTimeAsync(300000);
    expect(mocks.end).toHaveBeenCalledTimes(1);
  });
});

describe("persisted policy before socket room admission", () => {
  it("recovers the ten-minute policy after restart at minute six", async () => {
    vi.setSystemTime(new Date(start.getTime() + 360000));
    mocks.policy = { streamId: 7, durationMs: 600000 };
    const io = server(); const viewer = new FixtureSocket("viewer", 2); io.connect(viewer);
    // A forged payload does not control the policy.
    await viewer.trigger("live:join", { streamId: 7, durationMs: 999999 });
    expect(viewer.rooms.has("stream:7")).toBe(true);
    expect(viewer.events.find(event => event.event === "live:joined")?.data).toMatchObject({ durationMs: 600000, expiresAt: start.getTime() + 600000 });
    await vi.advanceTimersByTimeAsync(240000);
    expect(mocks.end).toHaveBeenCalledWith(7, 1);
  });
  it("denies a private outsider before any join or viewer-count write", async () => {
    mocks.policy = { streamId: 7, durationMs: 600000, audience: "private" }; mocks.allowed = false;
    const io = server(); const viewer = new FixtureSocket("outsider", 2); io.connect(viewer);
    await viewer.trigger("live:join", { streamId: 7 });
    expect(viewer.rooms.size).toBe(0); expect(mocks.count).not.toHaveBeenCalled();
    expect(viewer.events.some(event => event.event === "live:error")).toBe(true);
  });
  it("disconnects a socket without an authenticated user ID", () => {
    const io = server(); const guest = new FixtureSocket("guest"); io.connect(guest);
    expect(guest.connected).toBe(false);
  });
  it("retains five-minute ordinary join payloads", async () => {
    const io = server(); const viewer = new FixtureSocket("viewer", 2); io.connect(viewer);
    await viewer.trigger("live:join", { streamId: 7, durationMs: 600000 });
    expect(viewer.events.find(event => event.event === "live:joined")?.data).toMatchObject({ durationMs: 300000, expiresAt: start.getTime() + 300000 });
  });
  it("ends a host session on disconnect and removes room membership", async () => {
    mocks.policy = { streamId: 7, durationMs: 600000 };
    const io = server(); const host = new FixtureSocket("host", 1); io.connect(host);
    await host.trigger("live:host", { streamId: 7 });
    expect(host.rooms.has("stream:7")).toBe(true);
    host.disconnect(); for (let i = 0; i < 30; i++) await Promise.resolve();
    expect(mocks.end).toHaveBeenCalledWith(7, 1);
    expect(host.rooms.size).toBe(0);
  });
});
