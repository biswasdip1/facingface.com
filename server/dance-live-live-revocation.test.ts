import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

type Stream = { id: number; hostId: number; startedAt: Date; status: string; viewerCount: number };
type Actor = { id: number; deletedAt: Date | null; suspendedUntil: Date | null; isVerified: boolean };
type Query = { text: string; params: unknown[]; transaction: boolean };
const fixture = vi.hoisted(() => ({
  streams: new Map<number, Stream>(),
  audiences: new Map<number, "public" | "private">(),
  users: new Map<number, Actor>(),
  friends: new Set<string>(), blocks: new Set<string>(),
  queries: [] as Query[], deltas: [] as [number, number][],
  failPolicy: false, failDb: false, failEnd: false, inTransaction: false,
  beforeTransaction: undefined as (() => void) | undefined,
  viewerRead: undefined as ((userId: number) => Promise<void>) | undefined,
  statements: [] as string[],
}));
const pair = (a: number, b: number) => [a, b].sort((x, y) => x - y).join(":");
const eligible = (userId: number) => {
  const user = fixture.users.get(userId);
  return !!user && !user.deletedAt && (!user.suspendedUntil || user.suspendedUntil.getTime() <= Date.now());
};
const execute = vi.fn(async (query: SQL) => {
  const { sql: text, params } = new PgDialect().sqlToQuery(query);
  fixture.queries.push({ text, params, transaction: fixture.inTransaction });
  if (text.includes('SELECT m."streamId", m.audience')) {
    if (fixture.failPolicy) throw new Error("policy unavailable");
    const id = params.find(value => typeof value === "number") as number;
    const stream = fixture.streams.get(id);
    if (!stream || !fixture.audiences.has(id)) return [];
    return [{ ...stream, streamId: id, audience: fixture.audiences.get(id), durationMs: 600000,
      ownerEligible: eligible(stream.hostId), hostName: "Host", hostAvatar: null, title: "Community dance" }];
  }
  if (text.includes('SELECT id FROM users')) {
    const id = params[0] as number;
    const result = eligible(id) ? [{ id }] : [];
    await fixture.viewerRead?.(id);
    return result;
  }
  if (text.includes('SELECT id, "isVerified"')) {
    const actor = fixture.users.get(params[0] as number);
    return actor ? [{ ...actor }] : [];
  }
  if (text.includes('SELECT count(*) AS count FROM live_streams')) return [{ count: 0 }];
  if (text.includes('SELECT count(*) AS recent')) return [{ recent: 0, tooSoon: false }];
  if (text.includes('INSERT INTO live_streams')) {
    const hostId = params[0] as number;
    const stream: Stream = { id: 99, hostId, startedAt: new Date(), status: "active", viewerCount: 0 };
    fixture.streams.set(99, stream); fixture.statements.push("stream_insert"); return [stream];
  }
  if (text.includes('INSERT INTO dl_live_sessions')) {
    fixture.audiences.set(params[0] as number, params[1] as "private" | "public");
    fixture.statements.push("policy_insert"); return [];
  }
  if (text.includes('INSERT INTO dl_live_chat')) { fixture.statements.push("chat_insert"); return [{ id: 50 }]; }
  if (text.includes('INSERT INTO dl_live_reports')) { fixture.statements.push("report_insert"); return []; }
  if (text.includes('SELECT m."streamId" FROM dl_live_sessions')) {
    return Array.from(fixture.streams.values()).filter(stream =>
      stream.hostId === params[0] && fixture.audiences.has(stream.id)).map(stream => ({ streamId: stream.id }));
  }
  if (text.includes("DELETE FROM")) fixture.statements.push("delete");
  return [];
});
const transaction = vi.fn(async (callback: (tx: { execute: typeof execute }) => Promise<unknown>) => {
  fixture.beforeTransaction?.(); fixture.beforeTransaction = undefined;
  fixture.inTransaction = true;
  try { return await callback({ execute }); }
  finally { fixture.inTransaction = false; }
});
vi.mock("./db", () => ({
  getDb: vi.fn(async () => { if (fixture.failDb) throw new Error("database unavailable"); return { execute, transaction }; }),
  getLiveStream: vi.fn(async (id: number) => fixture.streams.get(id)),
  endLiveStream: vi.fn(async (id: number) => {
    if (fixture.failEnd) throw new Error("end unavailable");
    const stream = fixture.streams.get(id); if (stream) stream.status = "ended";
  }),
  updateViewerCount: vi.fn(async (id: number, delta: number) => {
    fixture.deltas.push([id, delta]); const stream = fixture.streams.get(id);
    if (stream) stream.viewerCount = Math.max(0, stream.viewerCount + delta);
  }),
  isUserSuspended: vi.fn(async (id: number) => ({ suspended: !eligible(id) })),
  areFriends: vi.fn(async (a: number, b: number) => fixture.friends.has(pair(a, b))),
  isUserBlocked: vi.fn(async (a: number, b: number) => fixture.blocks.has(`${a}:${b}`)),
  getMediaLimits: vi.fn(async () => ({})), DAILY_LIMITS: { live: 3 },
}));
vi.mock("./callSignaling", () => ({ initCallSignaling: vi.fn() }));

type Event = { event: string; data: Record<string, unknown> };
class SyntheticSocket {
  connected = true;
  data: { userId: number };
  rooms = new Set<string>();
  events: Event[] = [];
  handlers = new Map<string, (payload?: unknown) => unknown>();
  leaveFailure = false;
  constructor(public id: string, userId: number) { this.data = { userId }; this.rooms.add(`user:${userId}`); }
  on(event: string, handler: (payload?: unknown) => unknown) { this.handlers.set(event, handler); }
  emit(event: string, data: Record<string, unknown>) { this.events.push({ event, data }); }
  async join(room: string) { this.rooms.add(room); }
  async leave(room: string) { this.rooms.delete(room); if (this.leaveFailure) throw new Error("adapter unavailable"); }
  disconnect() { this.connected = false; this.handlers.get("disconnect")?.(); }
  async trigger(event: string, payload?: unknown) { this.handlers.get(event)?.(payload); await flush(); }
}
class SyntheticServer {
  sockets = { sockets: new Map<string, SyntheticSocket>() };
  events: { room: string; event: string; data: Record<string, unknown> }[] = [];
  connection?: (socket: SyntheticSocket) => void;
  on(_event: string, handler: (socket: SyntheticSocket) => void) { this.connection = handler; }
  connect(id: string, userId: number) {
    const socket = new SyntheticSocket(id, userId); this.sockets.sockets.set(id, socket); this.connection?.(socket); return socket;
  }
  to(room: string) {
    return { emit: (event: string, data: Record<string, unknown>) => {
      this.events.push({ room, event, data });
      for (const socket of this.sockets.sockets.values())
        if (socket.connected && (socket.id === room || socket.rooms.has(room))) socket.emit(event, data);
    } };
  }
  in(room: string) { return { socketsLeave: () => {
    for (const socket of this.sockets.sockets.values()) socket.rooms.delete(room);
  } }; }
}
async function flush() { for (let i = 0; i < 120; i++) await Promise.resolve(); }
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}
let live: typeof import("./liveStream");
let service: typeof import("./danceLiveLive");
let io: SyntheticServer;
const start = new Date("2026-12-09T01:00:00Z");
function addStream(id = 7, hostId = 1, audience: "private" | "public" | null = "private") {
  fixture.streams.set(id, { id, hostId, startedAt: new Date(start), status: "active", viewerCount: 0 });
  if (audience) fixture.audiences.set(id, audience);
}
async function joined(id = 7, hostId = 1, viewerId = 2, suffix = "") {
  const host = io.connect(`host${suffix}`, hostId), viewer = io.connect(`viewer${suffix}`, viewerId);
  await host.trigger("live:host", { streamId: id }); await viewer.trigger("live:join", { streamId: id });
  expect(viewer.rooms.has(`stream:${id}`)).toBe(true);
  host.events = []; viewer.events = []; io.events = []; fixture.queries = [];
  return { host, viewer };
}
const caller = (id = 2, role = "user") => service.danceLiveLiveRouter.createCaller({
  user: { id, role } as never, req: {} as never, res: {} as never,
});
function revoked(host: SyntheticSocket, viewer: SyntheticSocket, streamId = 7) {
  expect(viewer.rooms.has(`stream:${streamId}`)).toBe(false);
  expect(viewer.rooms.has(`user:${viewer.data.userId}`)).toBe(true);
  expect(viewer.events).toContainEqual({ event: "live:ended", data: { streamId, reason: "access_revoked" } });
  expect(host.events).toContainEqual({ event: "live:viewer:left", data: expect.objectContaining({
    streamId, viewerSocketId: viewer.id, viewerCount: 0,
  }) });
  expect(fixture.streams.get(streamId)?.viewerCount).toBe(0);
}
const offer = { type: "offer", sdp: "fixture offer" };
const answer = { type: "answer", sdp: "fixture answer" };
const candidate = { candidate: "fixture candidate", sdpMid: "0", sdpMLineIndex: 0 };

beforeEach(async () => {
  vi.resetModules(); vi.clearAllMocks(); vi.useFakeTimers(); vi.setSystemTime(start);
  fixture.streams.clear(); fixture.audiences.clear(); fixture.users.clear(); fixture.friends.clear(); fixture.blocks.clear();
  Object.assign(fixture, { queries: [], deltas: [], statements: [], failPolicy: false, failDb: false,
    failEnd: false, inTransaction: false, beforeTransaction: undefined, viewerRead: undefined });
  for (const id of [1, 2, 3, 4]) fixture.users.set(id, { id, deletedAt: null, suspendedUntil: null, isVerified: false });
  fixture.friends.add(pair(1, 2)); fixture.friends.add(pair(2, 3)); addStream();
  live = await import("./liveStream"); service = await import("./danceLiveLive");
  io = new SyntheticServer(); live.attachLiveStreamHandlers(io as never);
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("D&L signaling reauthorization through the real socket handlers", () => {
  it.each(["offer", "answer", "host_ice", "viewer_ice"])("authorizes BOTH peers before %s forwarding", async kind => {
    const { host, viewer } = await joined();
    const sender = kind === "answer" || kind === "viewer_ice" ? viewer : host;
    const target = sender === host ? viewer : host;
    const event = kind === "offer" ? "live:offer" : kind === "answer" ? "live:answer" : "live:ice";
    await sender.trigger(event, { streamId: 7, targetSocketId: target.id, offer, answer, candidate });
    expect(target.events.some(item => item.event === event)).toBe(true);
    const reads = fixture.queries.filter(query => query.text.includes("SELECT id FROM users"));
    expect(reads.map(query => query.params[0])).toEqual([1, 2]);
  });
  it.each(["block", "reverse_block", "remove_friend", "delete", "suspend"])("revokes an admitted private viewer after %s before signaling", async change => {
    const { host, viewer } = await joined();
    if (change === "block") fixture.blocks.add("1:2");
    if (change === "reverse_block") fixture.blocks.add("2:1");
    if (change === "remove_friend") fixture.friends.delete(pair(1, 2));
    if (change === "delete") fixture.users.get(2)!.deletedAt = new Date();
    if (change === "suspend") fixture.users.get(2)!.suspendedUntil = new Date(Date.now() + 60000);
    await host.trigger("live:offer", { streamId: 7, targetSocketId: viewer.id, offer });
    expect(viewer.events.some(item => item.event === "live:offer")).toBe(false); revoked(host, viewer);
    expect(fixture.deltas).toEqual([[7, 1], [7, -1]]);
    await viewer.trigger("live:leave", { streamId: 7 });
    await live.reconcileDanceLiveAccessForUsers([1, 2]);
    expect(fixture.deltas).toEqual([[7, 1], [7, -1]]);
  });
  it.each(["live:answer", "live:ice"])("denies a revoked viewer's %s and sends the host peer-close event", async event => {
    const { host, viewer } = await joined(); fixture.friends.delete(pair(1, 2));
    await viewer.trigger(event, { streamId: 7, targetSocketId: host.id, answer, candidate });
    expect(host.events.some(item => item.event === event)).toBe(false); revoked(host, viewer);
  });
  it("ends the whole room when the host becomes ineligible", async () => {
    const { host, viewer } = await joined(); fixture.users.get(1)!.deletedAt = new Date();
    await viewer.trigger("live:ice", { targetSocketId: host.id, candidate });
    expect(host.events.some(item => item.event === "live:ice")).toBe(false);
    expect(viewer.events).toContainEqual({ event: "live:ended", data: { streamId: 7, reason: "access_revoked" } });
    expect(host.rooms.has("stream:7")).toBe(false); expect(viewer.rooms.has("stream:7")).toBe(false);
    expect(fixture.streams.get(7)).toMatchObject({ viewerCount: 0, status: "ended" });
    expect(vi.getTimerCount()).toBe(0);
  });
  it.each(["ended", "missing"])("fails closed if persisted room policy is %s", async state => {
    const { host, viewer } = await joined();
    if (state === "ended") fixture.streams.get(7)!.status = "ended"; else fixture.audiences.delete(7);
    await host.trigger("live:offer", { targetSocketId: viewer.id, offer });
    expect(viewer.events.some(item => item.event === "live:offer")).toBe(false);
    expect(viewer.rooms.has("stream:7")).toBe(false); expect(fixture.streams.get(7)?.viewerCount).toBe(0);
  });
  it("fails closed on D&L policy/end database errors without unhandled async", async () => {
    const { host, viewer } = await joined(); const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    fixture.failPolicy = true; fixture.failEnd = true;
    await viewer.trigger("live:answer", { targetSocketId: host.id, answer });
    expect(host.events.some(item => item.event === "live:answer")).toBe(false);
    expect(viewer.rooms.has("stream:7")).toBe(false); expect(fixture.streams.get(7)?.viewerCount).toBe(0);
    expect(vi.getTimerCount()).toBe(0); expect(warn).toHaveBeenCalled();
    fixture.failPolicy = false;
    await viewer.trigger("live:join", { streamId: 7 });
    expect(viewer.rooms.has("stream:7")).toBe(false);
  });
  it("still notifies and decrements when room leave rejects", async () => {
    const { host, viewer } = await joined(); vi.spyOn(console, "warn").mockImplementation(() => {});
    viewer.leaveFailure = true; fixture.friends.delete(pair(1, 2));
    await live.reconcileDanceLiveAccessForUsers([1, 2]); revoked(host, viewer);
  });
});

describe("D&L async membership identity fences", () => {
  it.each(["viewer_leave", "viewer_rejoin", "sender_leave", "target_disconnect", "target_replace", "room_end"])("does not forward an offer after %s during access checking", async change => {
    const { host, viewer } = await joined(); const gate = deferred(); let pending = false;
    fixture.viewerRead = async userId => { if (userId === 2 && !pending) { pending = true; await gate.promise; } };
    await host.trigger("live:offer", { targetSocketId: viewer.id, offer }); expect(pending).toBe(true);
    if (change === "viewer_leave" || change === "viewer_rejoin") await viewer.trigger("live:leave", { streamId: 7 });
    if (change === "viewer_rejoin") await viewer.trigger("live:join", { streamId: 7 });
    if (change === "sender_leave") await host.trigger("live:leave", { streamId: 7 });
    if (change === "target_disconnect") { viewer.disconnect(); await flush(); }
    if (change === "target_replace") io.connect(viewer.id, 2);
    if (change === "room_end") await live.endLiveStreamSession(7, 1);
    gate.resolve(); await flush();
    expect(viewer.events.some(item => item.event === "live:offer")).toBe(false);
    expect(io.sockets.sockets.get(viewer.id)?.events.some(item => item.event === "live:offer")).toBe(false);
    if (change === "viewer_rejoin") expect(viewer.rooms.has("stream:7")).toBe(true);
  });
  it("does not revoke a replacement viewer membership after a stale denial", async () => {
    const { host, viewer } = await joined(); const gate = deferred(); let pending = false;
    fixture.users.get(2)!.deletedAt = new Date();
    fixture.viewerRead = async id => { if (id === 2 && !pending) { pending = true; await gate.promise; } };
    await host.trigger("live:offer", { targetSocketId: viewer.id, offer }); expect(pending).toBe(true);
    await viewer.trigger("live:leave", { streamId: 7 }); fixture.users.get(2)!.deletedAt = null;
    await viewer.trigger("live:join", { streamId: 7 }); viewer.events = [];
    gate.resolve(); await flush();
    expect(viewer.rooms.has("stream:7")).toBe(true);
    expect(viewer.events.some(item => item.event === "live:ended" || item.event === "live:offer")).toBe(false);
  });
});

describe("relationship hooks and periodic reconciliation", () => {
  it.each([{ ids: [1, 2] }, { ids: [2] }])("revokes already-connected private access after a committed relationship change for $ids", async ({ ids }) => {
    const { host, viewer } = await joined(); fixture.friends.delete(pair(1, 2));
    await live.reconcileDanceLiveAccessForUsers(ids); revoked(host, viewer);
  });
  it("periodically revokes connected P2P viewers without any new signaling", async () => {
    const { host, viewer } = await joined(); fixture.blocks.add("2:1");
    await vi.advanceTimersByTimeAsync(live.DANCE_LIVE_ACCESS_RECONCILE_MS - 1);
    expect(viewer.rooms.has("stream:7")).toBe(true);
    await vi.advanceTimersByTimeAsync(1); revoked(host, viewer);
  });
  it("ends an ineligible D&L owner even without any socket, and cleans timers", async () => {
    live.registerLiveStreamDeadline({ id: 7, hostId: 1, startedAt: start, durationMs: 600000, danceLive: true });
    fixture.users.get(1)!.suspendedUntil = new Date(Date.now() + 60000);
    await vi.advanceTimersByTimeAsync(live.DANCE_LIVE_ACCESS_RECONCILE_MS);
    expect(fixture.streams.get(7)?.status).toBe("ended"); expect(vi.getTimerCount()).toBe(0);
  });
  it("does not overlap passes, and a relationship hook queues fresh post-mutation access", async () => {
    const { host, viewer } = await joined(); const gate = deferred(); let reads = 0;
    fixture.viewerRead = async id => { if (id === 1 && ++reads === 1) await gate.promise; };
    await vi.advanceTimersByTimeAsync(live.DANCE_LIVE_ACCESS_RECONCILE_MS);
    expect(reads).toBe(1);
    await vi.advanceTimersByTimeAsync(4 * live.DANCE_LIVE_ACCESS_RECONCILE_MS);
    expect(reads).toBe(1); fixture.friends.delete(pair(1, 2));
    const hook = live.reconcileDanceLiveAccessForUsers([1, 2]); await flush(); expect(reads).toBe(1);
    gate.resolve(); await hook; revoked(host, viewer); expect(reads).toBe(2);
    await live.endLiveStreamSession(7, 1); expect(vi.getTimerCount()).toBe(0);
    const queryCount = fixture.queries.length;
    await vi.advanceTimersByTimeAsync(60000); expect(fixture.queries).toHaveLength(queryCount);
  });
  it("does not let an in-flight periodic read resurrect ended room timers", async () => {
    await joined(); const gate = deferred(); let pending = false;
    fixture.viewerRead = async id => { if (id === 1) { pending = true; await gate.promise; } };
    await vi.advanceTimersByTimeAsync(live.DANCE_LIVE_ACCESS_RECONCILE_MS); expect(pending).toBe(true);
    await live.endLiveStreamSession(7, 1); gate.resolve(); await flush(); expect(vi.getTimerCount()).toBe(0);
  });
});

describe("account purge and ordinary Live isolation", () => {
  it("purges viewer seats in multiple other hosts' D&L rooms before DB deletion", async () => {
    const first = await joined(); addStream(8, 3); const second = await joined(8, 3, 2, "-second");
    await service.purgeDanceLiveLiveAccount(2);
    revoked(first.host, first.viewer); revoked(second.host, second.viewer, 8);
    expect(fixture.statements).toContain("delete");
    expect(fixture.streams.get(7)?.status).toBe("active"); expect(fixture.streams.get(8)?.status).toBe("active");
    expect(fixture.deltas.filter(([, delta]) => delta === -1)).toHaveLength(2);
    await service.purgeDanceLiveLiveAccount(2);
    expect(fixture.deltas.filter(([, delta]) => delta === -1)).toHaveLength(2);
  });
  it("ends deleting user's owned rooms and revokes their viewer seat elsewhere", async () => {
    const first = await joined(); addStream(8, 2, "public"); const own = await joined(8, 2, 4, "-owned");
    await service.purgeDanceLiveLiveAccount(2); revoked(first.host, first.viewer);
    expect(fixture.streams.get(8)).toMatchObject({ status: "ended", viewerCount: 0 });
    expect(own.viewer.events).toContainEqual({ event: "live:ended", data: { streamId: 8, reason: "account_deleted" } });
  });
  it("revokes realtime seats before a purge DB error and remains retryable", async () => {
    const { host, viewer } = await joined(); fixture.failDb = true;
    await expect(service.purgeDanceLiveLiveAccount(2)).rejects.toThrow("database unavailable"); revoked(host, viewer);
    expect(fixture.statements).not.toContain("delete"); fixture.failDb = false;
    await service.purgeDanceLiveLiveAccount(2); expect(fixture.deltas).toEqual([[7, 1], [7, -1]]);
  });
  it("never reconciles, revokes, extends or reauthorizes ordinary Live", async () => {
    addStream(8, 1, null); const { host, viewer } = await joined(8);
    const queries = fixture.queries.length; fixture.failDb = true; fixture.users.get(1)!.deletedAt = new Date();
    await live.reconcileDanceLiveAccessForUsers([1, 2]); await live.revokeDanceLiveUserMemberships(2);
    await vi.advanceTimersByTimeAsync(60000);
    expect(fixture.queries).toHaveLength(queries); expect(viewer.rooms.has("stream:8")).toBe(true);
    await host.trigger("live:offer", { targetSocketId: viewer.id, offer });
    await viewer.trigger("live:answer", { targetSocketId: host.id, answer });
    await host.trigger("live:ice", { targetSocketId: viewer.id, candidate });
    expect(viewer.events.some(item => item.event === "live:offer")).toBe(true);
    expect(host.events.some(item => item.event === "live:answer")).toBe(true);
    expect(viewer.events.some(item => item.event === "live:ice")).toBe(true); expect(fixture.queries).toHaveLength(queries);
    await vi.advanceTimersByTimeAsync(239999); expect(fixture.streams.get(8)?.status).toBe("active");
    await vi.advanceTimersByTimeAsync(1); expect(fixture.streams.get(8)).toMatchObject({ status: "ended", viewerCount: 0 });
    expect(viewer.events).toContainEqual({ event: "live:ended", data: { streamId: 8, reason: "time_limit" } });
  });
  it("keeps ordinary memberships intact when the same user's D&L memberships are revoked", async () => {
    const dance = await joined(); addStream(8, 3, null); const ordinary = await joined(8, 3, 2, "-ordinary");
    await live.revokeDanceLiveUserMemberships(2); revoked(dance.host, dance.viewer);
    expect(ordinary.viewer.rooms.has("stream:8")).toBe(true); expect(fixture.streams.get(8)?.viewerCount).toBe(1);
    expect(ordinary.host.events.some(item => item.event === "live:viewer:left")).toBe(false);
  });
});

describe("D&L write actor locks and family-friendly text", () => {
  it.each(["create", "chat", "report"])("rejects a deleted actor at the %s transaction boundary before inserting rows", async operation => {
    fixture.beforeTransaction = () => { fixture.users.get(2)!.deletedAt = new Date(); };
    const request = operation === "create" ? caller().create({ title: "Community dance", audience: "private", rulesAccepted: true })
      : operation === "chat" ? caller().sendChat({ streamId: 7, text: "Welcome friends" })
        : caller().report({ streamId: 7, reason: "Reported nudity in live video" });
    await expect(request).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(fixture.statements).toEqual([]);
    const first = fixture.queries.find(query => query.transaction);
    expect(first?.text).toContain("FROM users"); expect(first?.text).toContain("FOR UPDATE");
  });
  it.each(["chat", "report"])("locks the eligible actor before the stream on a successful %s write", async operation => {
    if (operation === "chat") await caller().sendChat({ streamId: 7, text: "नमस्ते साथीहरू" });
    else await caller().report({ streamId: 7, reason: "Reported nudity in live video" });
    const writes = fixture.queries.filter(query => query.transaction);
    expect(writes[0].text).toContain("FROM users"); expect(writes[0].text).toContain("FOR UPDATE");
    expect(writes[1].text).toContain("FOR UPDATE OF s"); expect(fixture.statements).toContain(`${operation}_insert`);
  });
  it.each(["send nudes", "blowjob", "s.e.x", "sexy"])("rejects unsafe title and chat %s through shared validation", async text => {
    await expect(caller().sendChat({ streamId: 7, text })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().create({ title: text, audience: "public", rulesAccepted: true })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(fixture.statements).toEqual([]);
  });
  it("allows benign Nepali/community text and report reasons describing nudity", async () => {
    expect(service.moderateDanceLiveText("  नमस्ते साथीहरू  ")).toBe("नमस्ते साथीहरू");
    expect(service.moderateDanceLiveText("Community classical dance")).toBe("Community classical dance");
    await caller().report({ streamId: 7, reason: "Host requested nudes and showed nudity" });
    expect(fixture.statements).toContain("report_insert");
  });
});
