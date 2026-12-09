import type { Server as HttpServer } from "http";
import { Server as SocketServer, type Socket } from "socket.io";
import {
  endLiveStream,
  getLiveStream,
  isUserSuspended,
  updateViewerCount,
} from "./db";
import { initCallSignaling } from "./callSignaling";
import {
  LIVE_STREAM_DURATION_MS,
  LIVE_STREAM_WARNING_MS,
  liveStreamDeadline,
  scopedLiveStreamDuration,
} from "../shared/liveStream";

/** Compatibility export; the shared policy is the single duration source. */
export const MAX_STREAM_DURATION_MS = LIVE_STREAM_DURATION_MS;
/** Recheck established P2P rooms even when no more signaling arrives. */
export const DANCE_LIVE_ACCESS_RECONCILE_MS = 15_000;

type StreamIdentity = {
  id: number;
  hostId: number;
  startedAt: Date | string;
  durationMs?: number;
  danceLive?: boolean;
};
type Membership = { streamId: number; role: "host" | "viewer"; userId: number };
type Session = {
  streamId: number;
  hostId: number;
  expiresAt: number;
  durationMs: number;
  danceLive: boolean;
  hostSocketId?: string;
  viewers: Set<string>;
  endTimer?: ReturnType<typeof setTimeout>;
  warningTimer?: ReturnType<typeof setTimeout>;
  accessTimer?: ReturnType<typeof setTimeout>;
  accessChecks: Promise<void>;
  warned: boolean;
  closed: boolean;
  countUpdates: Promise<void>;
};

let socketServer: SocketServer | undefined;
const attachedServers = new WeakSet<SocketServer>();
const sessions = new Map<number, Session>();
const memberships = new Map<string, Membership>();
// A failed database write must not allow the same broadcast to reopen. Old
// entries are retained until their original deadline also denies entry.
const endedStreams = new Map<number, number>();

function logFailure(operation: string, error: unknown) {
  console.warn(
    `[LiveStream] ${operation} failed: ${error instanceof Error ? error.message : "unknown error"}`
  );
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function streamIdFrom(value: unknown): number | undefined {
  return record(value) && validId(value.streamId) ? value.streamId : undefined;
}

function roomFor(streamId: number) {
  return `stream:${streamId}`;
}

function clearTimers(session: Session) {
  if (session.endTimer) clearTimeout(session.endTimer);
  if (session.warningTimer) clearTimeout(session.warningTimer);
  if (session.accessTimer) clearTimeout(session.accessTimer);
  session.endTimer = undefined;
  session.warningTimer = undefined;
  session.accessTimer = undefined;
}

function countPayload(session: Session) {
  return {
    streamId: session.streamId,
    viewerCount: session.viewers.size,
    expiresAt: session.expiresAt,
    durationMs: session.durationMs,
    serverNow: Date.now(),
  };
}

function broadcastCount(session: Session) {
  socketServer
    ?.to(roomFor(session.streamId))
    .emit("live:viewers", countPayload(session));
}

function queueViewerDelta(session: Session, delta: number) {
  if (!delta) return;
  // Preserve join/leave ordering even when database requests finish out of order.
  session.countUpdates = session.countUpdates
    .then(() => updateViewerCount(session.streamId, delta))
    .catch(error => logFailure("viewer count", error));
}

function cleanupSession(session: Session, reason?: string) {
  session.closed = true;
  clearTimers(session);
  const io = socketServer;
  const room = roomFor(session.streamId);
  if (reason)
    io?.to(room).emit("live:ended", { streamId: session.streamId, reason });
  for (const [socketId, membership] of Array.from(memberships.entries())) {
    if (membership.streamId === session.streamId) memberships.delete(socketId);
  }
  queueViewerDelta(session, -session.viewers.size);
  session.viewers.clear();
  session.hostSocketId = undefined;
  sessions.delete(session.streamId);
  // Leave only livestream rooms, never Messenger/call rooms or the socket itself.
  try {
    const leaving = io?.in(room).socketsLeave(room);
    Promise.resolve(leaving).catch(error => logFailure("room cleanup", error));
  } catch (error) {
    logFailure("room cleanup", error);
  }
}

async function finishSession(session: Session, reason: string): Promise<void> {
  if (session.closed || endedStreams.has(session.streamId)) return;
  for (const [streamId, deadline] of Array.from(endedStreams.entries())) {
    if (deadline <= Date.now()) endedStreams.delete(streamId);
  }
  endedStreams.set(session.streamId, session.expiresAt);
  // Close peers and timers immediately, including when persistence is unavailable.
  cleanupSession(session, reason);
  try {
    await endLiveStream(session.streamId, session.hostId);
  } catch (error) {
    logFailure("ending stream", error);
  }
  await session.countUpdates;
}

function warningPayload(session: Session) {
  return {
    streamId: session.streamId,
    secondsLeft: Math.max(
      0,
      Math.ceil((session.expiresAt - Date.now()) / 1000)
    ),
    expiresAt: session.expiresAt,
    durationMs: session.durationMs,
    serverNow: Date.now(),
  };
}

function scheduleDeadline(session: Session) {
  clearTimers(session);
  const remaining = Math.max(0, session.expiresAt - Date.now());
  if (!session.warned) {
    session.warningTimer = setTimeout(
      () => {
        session.warningTimer = undefined;
        if (session.closed) return;
        session.warned = true;
        socketServer
          ?.to(roomFor(session.streamId))
          .emit("live:time-warning", warningPayload(session));
      },
      Math.max(0, remaining - LIVE_STREAM_WARNING_MS)
    );
    session.warningTimer.unref?.();
  }
  session.endTimer = setTimeout(() => {
    session.endTimer = undefined;
    void finishSession(session, "time_limit").catch(error =>
      logFailure("deadline", error)
    );
  }, remaining);
  session.endTimer.unref?.();
  scheduleDanceLiveAccessCheck(session);
}

function makeSession(stream: StreamIdentity): Session {
  return {
    streamId: stream.id,
    hostId: stream.hostId,
    expiresAt: liveStreamDeadline(stream.startedAt, stream.durationMs),
    durationMs: scopedLiveStreamDuration(stream.durationMs),
    danceLive: stream.danceLive === true,
    viewers: new Set(),
    accessChecks: Promise.resolve(),
    warned: false,
    closed: false,
    countUpdates: Promise.resolve(),
  };
}

/** Called immediately after API creation, including when camera setup never succeeds. */
export function registerLiveStreamDeadline(stream: StreamIdentity): void {
  if (
    !validId(stream.id) ||
    !validId(stream.hostId) ||
    endedStreams.has(stream.id)
  )
    return;
  const existing = sessions.get(stream.id);
  const deadline = liveStreamDeadline(stream.startedAt, stream.durationMs);
  if (existing) {
    // Only a trusted persisted D&L policy enables the additional access checks.
    // A ten-minute duration alone must not change ordinary Live policy.
    if (stream.danceLive && !existing.danceLive) {
      existing.danceLive = true;
      scheduleDanceLiveAccessCheck(existing);
    }
    // Re-registering a host never buys more time. Only an earlier DB start can
    // shorten an existing deadline (for example after recovering a stale row).
    if (deadline < existing.expiresAt) {
      existing.expiresAt = deadline;
      existing.durationMs = scopedLiveStreamDuration(stream.durationMs);
      scheduleDeadline(existing);
    }
    return;
  }
  const session = makeSession(stream);
  sessions.set(stream.id, session);
  scheduleDeadline(session);
}

/**
 * API callers pass their authenticated user ID, not a request-supplied host ID.
 * False means missing/wrong owner; true includes an already-ended owned stream.
 * An authorized end closes realtime resources even if persistence fails (logged).
 */
export async function endLiveStreamSession(
  streamId: number,
  hostId: number,
  reason = "host_ended"
): Promise<boolean> {
  if (!validId(streamId) || !validId(hostId)) return false;
  const stream = await getLiveStream(streamId);
  if (!stream || stream.hostId !== hostId) return false;
  if (stream.status !== "active" || endedStreams.has(streamId)) {
    const session = sessions.get(streamId);
    if (session) {
      endedStreams.set(streamId, session.expiresAt);
      cleanupSession(
        session,
        session.expiresAt <= Date.now() ? "time_limit" : reason
      );
      await session.countUpdates;
    }
    return true;
  }
  const { getDanceLivePolicy } = await import("./danceLiveLive");
  const policy = await getDanceLivePolicy(streamId);
  await finishSession(sessions.get(streamId) ?? makeSession({ ...stream, durationMs: policy?.durationMs, danceLive: !!policy }), reason);
  return true;
}

function errorTo(socket: Socket, message: string) {
  if (socket.connected) socket.emit("live:error", { message });
}

async function leaveMembership(socket: Socket, reason = "host_left") {
  const membership = memberships.get(socket.id);
  if (!membership) return;
  memberships.delete(socket.id);
  await socket.leave(roomFor(membership.streamId));
  const session = sessions.get(membership.streamId);
  if (!session || session.closed) return;
  if (membership.role === "host" && session.hostSocketId === socket.id) {
    await finishSession(session, reason);
  } else if (session.viewers.delete(socket.id)) {
    queueViewerDelta(session, -1);
    if (session.hostSocketId) {
      socketServer?.to(session.hostSocketId).emit("live:viewer:left", {
        viewerSocketId: socket.id,
        ...countPayload(session),
      });
    }
    broadcastCount(session);
  }
}

function sessionIsCurrent(session: Session) {
  return !session.closed && sessions.get(session.streamId) === session &&
    !endedStreams.has(session.streamId);
}

function membershipIsCurrent(session: Session, socketId: string, membership: Membership) {
  return sessionIsCurrent(session) && memberships.get(socketId) === membership &&
    membership.streamId === session.streamId &&
    (membership.role === "host"
      ? session.hostSocketId === socketId
      : session.viewers.has(socketId));
}

async function danceLiveAccessAllows(session: Session, userId: number): Promise<boolean> {
  try {
    const { canAccessDanceLiveStream } = await import("./danceLiveLive");
    // Missing/deleted policy must not turn a known D&L room into ordinary Live.
    return await canAccessDanceLiveStream(session.streamId, userId, true);
  } catch (error) {
    logFailure("group Live access", error);
    return false;
  }
}

async function revokeDanceLiveMembership(
  session: Session,
  socketId: string,
  membership: Membership
): Promise<void> {
  if (!session.danceLive || !membershipIsCurrent(session, socketId, membership)) return;
  if (membership.role === "host") {
    await finishSession(session, "access_revoked");
    return;
  }
  // Detach and notify synchronously, before an async room adapter/count write.
  // In-flight signaling can no longer pass its membership identity fence.
  memberships.delete(socketId);
  session.viewers.delete(socketId);
  queueViewerDelta(session, -1);
  const socket = socketServer?.sockets.sockets.get(socketId);
  if (socket?.connected)
    socket.emit("live:ended", { streamId: session.streamId, reason: "access_revoked" });
  if (session.hostSocketId)
    socketServer?.to(session.hostSocketId).emit("live:viewer:left", {
      viewerSocketId: socketId,
      ...countPayload(session),
    });
  broadcastCount(session);
  try {
    await socket?.leave(roomFor(session.streamId));
  } catch (error) {
    logFailure("revoked viewer room cleanup", error);
  }
  await session.countUpdates;
}

async function reauthorizeDanceLiveMember(
  session: Session,
  socketId: string,
  membership: Membership
): Promise<boolean> {
  if (!membershipIsCurrent(session, socketId, membership)) return false;
  const allowed = await danceLiveAccessAllows(session, membership.userId);
  if (!membershipIsCurrent(session, socketId, membership)) return false;
  if (!allowed) {
    await revokeDanceLiveMembership(session, socketId, membership);
    return false;
  }
  return true;
}

async function reconcileDanceLiveSession(session: Session, userIds?: Set<number>) {
  if (!session.danceLive || !sessionIsCurrent(session)) return;
  if (session.expiresAt <= Date.now()) {
    await finishSession(session, "time_limit");
    return;
  }
  // Hosts without a camera/socket are still subject to owner/deletion checks.
  const hostAllowed = await danceLiveAccessAllows(session, session.hostId);
  if (!sessionIsCurrent(session)) return;
  if (!hostAllowed) {
    await finishSession(session, "access_revoked");
    return;
  }
  const checkAll = !userIds || userIds.has(session.hostId);
  for (const socketId of Array.from(session.viewers)) {
    if (!sessionIsCurrent(session)) return;
    const membership = memberships.get(socketId);
    if (membership && (checkAll || userIds!.has(membership.userId)))
      await reauthorizeDanceLiveMember(session, socketId, membership);
  }
}

function queueDanceLiveAccessCheck(session: Session, userIds?: Set<number>): Promise<void> {
  // Serialize full passes, including mutation hooks arriving during a periodic
  // read. A hook must perform a fresh read AFTER the committed mutation.
  session.accessChecks = session.accessChecks.then(async () => {
    try {
      await reconcileDanceLiveSession(session, userIds);
    } catch (error) {
      logFailure("group Live reconciliation", error);
      if (sessionIsCurrent(session)) await finishSession(session, "access_revoked");
    }
  }).catch(error => logFailure("group Live reconciliation cleanup", error));
  return session.accessChecks;
}

function scheduleDanceLiveAccessCheck(session: Session) {
  if (!session.danceLive || !sessionIsCurrent(session) || session.accessTimer) return;
  session.accessTimer = setTimeout(() => {
    session.accessTimer = undefined;
    void queueDanceLiveAccessCheck(session).then(() => scheduleDanceLiveAccessCheck(session));
  }, DANCE_LIVE_ACCESS_RECONCILE_MS);
  session.accessTimer.unref?.();
}

/** Call AFTER blockUser/removeFriend commit, passing both relationship IDs. */
export async function reconcileDanceLiveAccessForUsers(userIds: number[]): Promise<void> {
  const affected = new Set(userIds.filter(validId));
  if (!affected.size) return;
  // Sequential rooms and peers bound DB concurrency; ordinary rooms are skipped
  // without querying any D&L access policy or altering their five-minute timers.
  for (const session of Array.from(sessions.values())) {
    if (!session.danceLive || !sessionIsCurrent(session)) continue;
    const relevant = affected.has(session.hostId) || Array.from(session.viewers).some(
      socketId => affected.has(memberships.get(socketId)?.userId ?? 0)
    );
    if (relevant) await queueDanceLiveAccessCheck(session, affected);
  }
}

/** Revoke a deleting account's owned rooms AND viewer seats in other D&L rooms. */
export async function revokeDanceLiveUserMemberships(userId: number): Promise<void> {
  if (!validId(userId)) return;
  const pending: Promise<void>[] = [];
  for (const session of Array.from(sessions.values())) {
    if (!session.danceLive || !sessionIsCurrent(session)) continue;
    if (session.hostId === userId) {
      pending.push(finishSession(session, "account_deleted"));
      continue;
    }
    for (const socketId of Array.from(session.viewers)) {
      const membership = memberships.get(socketId);
      if (membership?.userId === userId)
        pending.push(revokeDanceLiveMembership(session, socketId, membership));
    }
  }
  await Promise.all(pending);
}

function description(value: unknown, type: "offer" | "answer") {
  return (
    record(value) &&
    value.type === type &&
    typeof value.sdp === "string" &&
    value.sdp.length > 0 &&
    value.sdp.length <= 1_000_000
  );
}

function iceCandidate(value: unknown) {
  return (
    record(value) &&
    typeof value.candidate === "string" &&
    value.candidate.length <= 16_384 &&
    (value.sdpMid === undefined ||
      value.sdpMid === null ||
      (typeof value.sdpMid === "string" && value.sdpMid.length <= 256)) &&
    (value.sdpMLineIndex === undefined ||
      value.sdpMLineIndex === null ||
      (typeof value.sdpMLineIndex === "number" &&
        Number.isInteger(value.sdpMLineIndex) &&
        value.sdpMLineIndex >= 0)) &&
    (value.usernameFragment === undefined ||
      value.usernameFragment === null ||
      (typeof value.usernameFragment === "string" &&
        value.usernameFragment.length <= 256))
  );
}

/** Attach only livestream handlers; authentication remains in initCallSignaling. */
export function attachLiveStreamHandlers(io: SocketServer): void {
  if (attachedServers.has(io)) return;
  attachedServers.add(io);
  socketServer = io;

  io.on("connection", socket => {
    const userId = socket.data.userId;
    if (!validId(userId)) {
      socket.disconnect(true);
      return;
    }
    let revision = 0;
    const stillCurrent = (ticket: number) =>
      socket.connected && ticket === revision;

    function onAsync(
      event: string,
      handler: (payload: unknown) => Promise<void>
    ) {
      socket.on(event, payload => {
        void handler(payload).catch(error => {
          logFailure(event, error);
          errorTo(
            socket,
            "Unable to complete the livestream request. Please try again."
          );
        });
      });
    }

    async function enter(payload: unknown, role: Membership["role"]) {
      const ticket = ++revision;
      const streamId = streamIdFrom(payload);
      if (!streamId) {
        errorTo(socket, "Invalid stream ID.");
        return;
      }
      const stream = await getLiveStream(streamId);
      if (!stillCurrent(ticket)) return;
      if (!stream || stream.status !== "active" || endedStreams.has(streamId)) {
        const existing = sessions.get(streamId);
        if (stream?.status !== "active" && existing) {
          endedStreams.set(streamId, existing.expiresAt);
          cleanupSession(
            existing,
            existing.expiresAt <= Date.now() ? "time_limit" : "host_ended"
          );
        }
        errorTo(socket, "Stream not found or already ended.");
        return;
      }
      // Never trust a socket-supplied duration/audience. Persisted metadata also
      // survives restart, and private rooms are checked before any room join.
      const { getDanceLivePolicy, canAccessDanceLiveStream } = await import("./danceLiveLive");
      const policy = await getDanceLivePolicy(streamId);
      if (!stillCurrent(ticket)) return;
      if (policy && !await canAccessDanceLiveStream(streamId, userId)) {
        errorTo(socket, "This group Live is unavailable or you do not have access.");
        return;
      }
      if (role === "host") {
        if (stream.hostId !== userId) {
          errorTo(socket, "Only the stream owner can broadcast.");
          return;
        }
        const suspension = await isUserSuspended(userId);
        if (!stillCurrent(ticket)) return;
        if (suspension.suspended) {
          errorTo(socket, "Suspended accounts cannot broadcast.");
          return;
        }
      } else if (stream.hostId === userId) {
        errorTo(socket, "The host must join as a broadcaster, not a viewer.");
        return;
      }
      if (!stillCurrent(ticket) || endedStreams.has(streamId)) return;
      registerLiveStreamDeadline({ ...stream, durationMs: policy?.durationMs, danceLive: !!policy });
      const session = sessions.get(streamId);
      if (!session || session.closed) return;
      if (session.expiresAt <= Date.now()) {
        await finishSession(session, "time_limit");
        errorTo(socket, policy ? "Stream has reached its ten-minute time limit." : "Stream has reached its five-minute time limit.");
        return;
      }
      if (
        role === "host" &&
        session.hostSocketId &&
        session.hostSocketId !== socket.id
      ) {
        errorTo(
          socket,
          "This stream is already broadcasting on another connection."
        );
        return;
      }
      const previous = memberships.get(socket.id);
      if (
        previous &&
        (previous.streamId !== streamId || previous.role !== role)
      ) {
        await leaveMembership(socket);
        if (
          !stillCurrent(ticket) ||
          session.closed ||
          endedStreams.has(streamId)
        )
          return;
      }
      // Another host may have won while a previous membership was being closed.
      if (
        role === "host" &&
        session.hostSocketId &&
        session.hostSocketId !== socket.id
      ) {
        errorTo(
          socket,
          "This stream is already broadcasting on another connection."
        );
        return;
      }
      const duplicate = memberships.get(socket.id)?.streamId === streamId;
      const membership: Membership = { streamId, role, userId };
      memberships.set(socket.id, membership);
      if (role === "host") session.hostSocketId = socket.id;
      else if (!session.viewers.has(socket.id)) {
        session.viewers.add(socket.id);
        queueViewerDelta(session, 1);
      }
      await socket.join(roomFor(streamId));
      if (
        !stillCurrent(ticket) ||
        memberships.get(socket.id) !== membership ||
        session.closed
      ) {
        // An async adapter may finish joining after disconnect/end/switch.
        if (memberships.get(socket.id)?.streamId !== streamId)
          await socket.leave(roomFor(streamId));
        return;
      }
      socket.emit(
        role === "host" ? "live:host:ready" : "live:joined",
        countPayload(session)
      );
      if (role === "host") {
        if (
          session.warned &&
          session.expiresAt - Date.now() <= LIVE_STREAM_WARNING_MS
        ) {
          socket.emit("live:time-warning", warningPayload(session));
        }
        if (!duplicate) {
          // Viewers that arrived before the camera/host are waiting, not lost.
          for (const viewerSocketId of Array.from(session.viewers)) {
            socket.emit("live:viewer:joined", {
              viewerSocketId,
              ...countPayload(session),
            });
          }
        }
      } else if (!duplicate && session.hostSocketId) {
        io.to(session.hostSocketId).emit("live:viewer:joined", {
          viewerSocketId: socket.id,
          ...countPayload(session),
        });
      }
      broadcastCount(session);
    }

    onAsync("live:host", payload => enter(payload, "host"));
    onAsync("live:join", payload => enter(payload, "viewer"));
    onAsync("live:leave", async payload => {
      const membership = memberships.get(socket.id);
      if (!membership) {
        ++revision;
        return;
      }
      if (
        payload !== undefined &&
        (!record(payload) ||
          (payload.streamId !== undefined &&
            payload.streamId !== membership.streamId))
      ) {
        errorTo(socket, "Invalid stream leave request.");
        return;
      }
      ++revision;
      await leaveMembership(socket);
    });

    async function relay(
      event: "live:offer" | "live:answer" | "live:ice",
      payload: unknown
    ) {
      if (!record(payload)) {
        errorTo(socket, "Invalid livestream signaling payload.");
        return;
      }
      const membership = memberships.get(socket.id);
      const targetSocketId = payload.targetSocketId;
      const target =
        typeof targetSocketId === "string" && targetSocketId.length <= 200
          ? memberships.get(targetSocketId)
          : undefined;
      const session = membership
        ? sessions.get(membership.streamId)
        : undefined;
      const hostSending = membership?.role === "host";
      const currentStream =
        payload.streamId === undefined ||
        payload.streamId === membership?.streamId;
      const registeredPair =
        session &&
        membership &&
        target &&
        target.streamId === membership.streamId &&
        (hostSending
          ? session.hostSocketId === socket.id &&
            target.role === "viewer" &&
            session.viewers.has(targetSocketId as string)
          : session.viewers.has(socket.id) &&
            target.role === "host" &&
            session.hostSocketId === targetSocketId);
      const validBody =
        event === "live:offer"
          ? hostSending && description(payload.offer, "offer")
          : event === "live:answer"
            ? !hostSending && description(payload.answer, "answer")
            : iceCandidate(payload.candidate);
      const targetSocket = io.sockets.sockets.get(targetSocketId as string);
      if (
        !currentStream ||
        !registeredPair ||
        !validBody ||
        !session ||
        session.closed ||
        !membership ||
        !target ||
        !targetSocket?.connected
      ) {
        errorTo(socket, "Invalid livestream peer or signaling payload.");
        return;
      }
      if (session.expiresAt <= Date.now()) {
        void finishSession(session, "time_limit").catch(error =>
          logFailure("signaling expiry", error)
        );
        errorTo(socket, "Stream has ended.");
        return;
      }
      if (session.danceLive) {
        const ticket = revision;
        const pairIsCurrent = () => stillCurrent(ticket) &&
          membershipIsCurrent(session, socket.id, membership) &&
          membershipIsCurrent(session, targetSocketId as string, target) &&
          io.sockets.sockets.get(targetSocketId as string) === targetSocket &&
          targetSocket.connected;
        // Host eligibility ends the entire room; an ineligible viewer only loses
        // that seat. Check the host first regardless of signaling direction.
        const peers: [string, Membership][] = hostSending
          ? [[socket.id, membership], [targetSocketId as string, target]]
          : [[targetSocketId as string, target], [socket.id, membership]];
        for (const [peerId, peerMembership] of peers) {
          if (!pairIsCurrent()) return;
          if (!await reauthorizeDanceLiveMember(session, peerId, peerMembership)) {
            errorTo(socket, "This group Live is unavailable or you do not have access.");
            return;
          }
          // Leave/rejoin/disconnect/end may have happened during either DB read.
          if (!pairIsCurrent()) return;
        }
        if (session.expiresAt <= Date.now()) {
          await finishSession(session, "time_limit");
          return;
        }
      }
      const identity = {
        streamId: session.streamId,
        senderSocketId: socket.id,
      };
      if (event === "live:offer")
        io.to(targetSocketId as string).emit(event, {
          ...identity,
          hostSocketId: socket.id,
          offer: payload.offer,
        });
      else if (event === "live:answer")
        io.to(targetSocketId as string).emit(event, {
          ...identity,
          viewerSocketId: socket.id,
          answer: payload.answer,
        });
      else
        io.to(targetSocketId as string).emit(event, {
          ...identity,
          candidate: payload.candidate,
        });
    }

    onAsync("live:offer", payload => relay("live:offer", payload));
    onAsync("live:answer", payload => relay("live:answer", payload));
    onAsync("live:ice", payload => relay("live:ice", payload));

    onAsync("live:end", async payload => {
      const streamId = streamIdFrom(payload);
      const membership = memberships.get(socket.id);
      if (
        !streamId ||
        membership?.streamId !== streamId ||
        membership.role !== "host" ||
        sessions.get(streamId)?.hostSocketId !== socket.id
      ) {
        errorTo(
          socket,
          "Only the registered stream owner can end this broadcast."
        );
        return;
      }
      const ticket = ++revision;
      const stream = await getLiveStream(streamId);
      if (!stillCurrent(ticket) || memberships.get(socket.id) !== membership)
        return;
      if (!stream || stream.hostId !== userId) {
        errorTo(socket, "Only the stream owner can end this broadcast.");
        return;
      }
      const session = sessions.get(streamId);
      if (!session || session.hostSocketId !== socket.id) return;
      if (stream.status !== "active") {
        endedStreams.set(streamId, session.expiresAt);
        cleanupSession(
          session,
          session.expiresAt <= Date.now() ? "time_limit" : "host_ended"
        );
      } else await finishSession(session, "host_ended");
    });

    socket.on("disconnect", () => {
      ++revision;
      void leaveMembership(socket, "host_disconnected").catch(error =>
        logFailure("disconnect cleanup", error)
      );
    });
  });
}

export function initLiveStreamSocket(httpServer: HttpServer) {
  const io = new SocketServer(httpServer, {
    path: "/api/socket.io",
    cors: { origin: "*", methods: ["GET", "POST"] },
  });
  // Preserve the existing authenticated Messenger/call server and middleware.
  initCallSignaling(io);
  attachLiveStreamHandlers(io);
  return io;
}
