import React, { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import LiveBroadcast from "@/components/LiveBroadcast";
import LiveViewer from "@/components/LiveViewer";
import { DL_LIVE_STREAM_DURATION_MS, formatLiveStreamTime, liveStreamTimeLeft } from "@shared/liveStream";

const control = "rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground";
const button = "rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50";

function AdminLiveReports({ onEnded }: { onEnded: () => void }) {
  const queue = trpc.danceLiveLive.reports.useQuery(undefined, {
    retry: false, refetchInterval: 10_000, refetchIntervalInBackground: false,
  });
  const end = trpc.danceLiveLive.moderateEnd.useMutation();
  const [target, setTarget] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  return <section className="space-y-3 rounded-xl border border-border bg-card p-4 text-card-foreground" aria-label="Administrator Live report queue">
    <h2 className="font-semibold">Administrator: Live reports</h2>
    <p className="text-xs text-muted-foreground">Review the latest 100 reports. Private report details are administrator-only; this queue does not grant access to private video or chat.</p>
    {queue.isLoading && <p role="status">Loading reports…</p>}
    {queue.error && <p role="alert">{queue.error.message}</p>}
    {queue.isSuccess && !queue.data.length && <p className="text-sm text-muted-foreground">No Live reports.</p>}
    <div className="max-h-80 space-y-2 overflow-y-auto">
      {queue.data?.map(item => <article key={item.id} className="space-y-1 rounded-lg bg-muted p-3 text-sm">
        <h3 className="break-words font-semibold">{item.title || "Group Live"} · #{item.streamId}</h3>
        <p className="text-xs text-muted-foreground">{item.hostName || "Member"} · {item.audience} · {item.status}</p>
        <p className="break-words">Report: {item.reason}</p>
        {item.status === "active" && <button type="button" className={control} disabled={end.isPending} onClick={() => { setTarget(item.streamId); setReason(""); }}>End reported Live</button>}
      </article>)}
    </div>
    {target !== null && <form className="space-y-2 border-t border-border pt-3" onSubmit={async event => {
      event.preventDefault();
      if (reason.trim().length < 5 || end.isPending) return;
      try {
        await end.mutateAsync({ streamId: target, reason: reason.trim() });
        toast.success("Reported Live ended."); setTarget(null); setReason("");
        await queue.refetch(); onEnded();
      } catch (error) { toast.error(error instanceof Error ? error.message : "Could not end Live."); }
    }}>
      <label htmlFor="dl-live-admin-reason" className="block text-sm">Reason for ending Live #{target}</label>
      <textarea id="dl-live-admin-reason" className={`${control} w-full`} required minLength={5} maxLength={300} value={reason} onChange={event => setReason(event.target.value)} />
      <div className="flex gap-2"><button className={button} disabled={end.isPending || reason.trim().length < 5}>Confirm end Live</button><button type="button" className={control} onClick={() => setTarget(null)}>Cancel</button></div>
    </form>}
  </section>;
}

function GroupLiveRoom({ streamId, userId, isAdmin, onLeave }: {
  streamId: number; userId: number; isAdmin: boolean; onLeave: () => void;
}) {
  const [active, setActive] = useState(true);
  const [text, setText] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [moderationOpen, setModerationOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [deadline, setDeadline] = useState(0);
  const [timeLeft, setTimeLeft] = useState(DL_LIVE_STREAM_DURATION_MS);
  const room = trpc.danceLiveLive.get.useQuery({ streamId }, {
    enabled: active, retry: false, refetchInterval: active ? 2_000 : false,
    refetchIntervalInBackground: false,
  });
  const chat = trpc.danceLiveLive.chat.useQuery({ streamId }, {
    enabled: active && Boolean(room.data), retry: false, refetchInterval: active ? 2_000 : false,
    refetchIntervalInBackground: false,
  });
  const sendChat = trpc.danceLiveLive.sendChat.useMutation();
  const removeChat = trpc.danceLiveLive.removeChat.useMutation();
  const report = trpc.danceLiveLive.report.useMutation();
  const moderateEnd = trpc.danceLiveLive.moderateEnd.useMutation();
  const isHost = room.data?.hostId === userId;

  useEffect(() => {
    if (room.isSuccess && !room.data) setActive(false);
    if (room.error) setActive(false);
    if (room.data) {
      setDeadline(Date.now() + liveStreamTimeLeft(room.data.expiresAt, room.data.serverNow, DL_LIVE_STREAM_DURATION_MS));
    }
  }, [room.data, room.isSuccess, room.error]);
  useEffect(() => {
    if (!deadline || !active) return;
    const tick = () => {
      const left = liveStreamTimeLeft(deadline, Date.now(), DL_LIVE_STREAM_DURATION_MS);
      setTimeLeft(left);
      if (!left) setActive(false);
    };
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [deadline, active]);

  async function send() {
    if (!active || sendChat.isPending || !text.trim()) return;
    try {
      await sendChat.mutateAsync({ streamId, text });
      setText("");
      await chat.refetch();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not send chat."); }
  }
  async function submitReason(moderate: boolean) {
    if (!active || reason.trim().length < 5) return;
    try {
      if (moderate) {
        await moderateEnd.mutateAsync({ streamId, reason: reason.trim() });
        setActive(false);
      } else {
        await report.mutateAsync({ streamId, reason: reason.trim() });
        toast.success("Report sent for administrator review.");
      }
      setReportOpen(false); setModerationOpen(false); setReason("");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not submit the request."); }
  }

  return <section className="space-y-4 rounded-xl border border-border bg-card p-4 text-card-foreground" aria-label="Group Live room">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h3 className="font-semibold">{room.data?.title || "Group Live"}</h3>
        <p className="text-sm text-muted-foreground">{room.data?.audience === "private" ? "Private · owner and accepted friends" : "Public · signed-in members"}</p></div>
      <div className="flex items-center gap-3">
        <span className="font-mono text-sm" aria-label="Group Live time remaining">{formatLiveStreamTime(timeLeft)} / 10:00</span>
        <button type="button" className={control} onClick={onLeave}>{isHost ? "End and leave" : "Leave room"}</button>
      </div>
    </div>
    {!active ? <p role="status">This group Live has ended or is no longer available. Chat is closed.</p>
      : room.isLoading ? <p role="status">Loading group Live…</p>
      : room.data ? isHost
        ? <LiveBroadcast streamId={streamId} hostId={userId} durationMs={DL_LIVE_STREAM_DURATION_MS} onEnded={() => setActive(false)} />
        : <LiveViewer streamId={streamId} hostName={room.data.host.name || "Member"} durationMs={DL_LIVE_STREAM_DURATION_MS} onEnded={() => setActive(false)} />
      : null}
    <p className="text-xs text-muted-foreground">One host and viewers only. No co-host camera, automatic recording, replay or Feed publication. Live video and voice may contain violations; report them here.</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={control} disabled={!active || !room.data} onClick={() => { setReportOpen(!reportOpen); setModerationOpen(false); setReason(""); }}>Report this Live</button>
      {isAdmin && !isHost && <button type="button" className={control} disabled={!active || !room.data} onClick={() => { setModerationOpen(!moderationOpen); setReportOpen(false); setReason(""); }}>Administrator: end Live</button>}
    </div>
    {active && (reportOpen || moderationOpen) && <form className="space-y-2" onSubmit={event => { event.preventDefault(); void submitReason(moderationOpen); }}>
      <label className="block text-sm" htmlFor={`live-reason-${streamId}`}>{moderationOpen ? "Reason for ending this Live" : "Report reason"}</label>
      <textarea id={`live-reason-${streamId}`} className={`${control} w-full`} value={reason} maxLength={300} minLength={5} required onChange={event => setReason(event.target.value)} placeholder="Describe the safety violation (5–300 characters)" />
      <button className={button} disabled={reason.trim().length < 5 || report.isPending || moderateEnd.isPending}>{moderationOpen ? "End this Live" : "Send report"}</button>
    </form>}
    <div className="space-y-3 border-t border-border pt-3">
      <h4 className="font-semibold">Moderated text chat</h4>
      <p className="text-xs text-muted-foreground">Family-friendly language only. Maximum 240 characters; wait at least two seconds between messages.</p>
      <div className="max-h-64 space-y-2 overflow-y-auto break-words" aria-label="Live chat messages" aria-live="polite" aria-relevant="additions text">
        {chat.isLoading && <p className="text-sm text-muted-foreground">Loading chat…</p>}
        {active && chat.error && <p role="alert" className="text-sm">{chat.error.message}</p>}
        {!chat.isLoading && !chat.data?.messages.length && <p className="text-sm text-muted-foreground">No messages yet.</p>}
        {chat.data?.messages.map(message => <div key={message.id} className="flex items-start justify-between gap-2 rounded-lg bg-muted p-2 text-sm">
          <p className="min-w-0"><span className="font-semibold">{message.name || "Member"}: </span>{message.removed ? <span className="italic text-muted-foreground">Message removed</span> : message.text}</p>
          {active && (isHost || isAdmin) && !message.removed && <button type="button" className="shrink-0 text-xs underline" disabled={removeChat.isPending} aria-label={`Remove message from ${message.name || "member"}`} onClick={async () => {
            try { await removeChat.mutateAsync({ streamId, messageId: message.id }); await chat.refetch(); }
            catch (error) { toast.error(error instanceof Error ? error.message : "Could not remove chat."); }
          }}>Remove</button>}
        </div>)}
      </div>
      <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); void send(); }}>
        <label htmlFor={`live-chat-${streamId}`} className="sr-only">Chat message</label>
        <input id={`live-chat-${streamId}`} className={`${control} min-w-0 flex-1`} value={text} maxLength={240} disabled={!active || !room.data || sendChat.isPending} onChange={event => setText(event.target.value)} placeholder={active ? "Write a family-friendly message" : "Chat closed"} />
        <button className={button} disabled={!active || !room.data || sendChat.isPending || !text.trim()}>Send</button>
        <span className="w-full text-xs text-muted-foreground">{text.length}/240</span>
      </form>
    </div>
  </section>;
}

export default function GroupLive() {
  const { user, loading } = useAuth();
  const [title, setTitle] = useState("");
  const [audience, setAudience] = useState<"public" | "private">("public");
  const [preferenceReady, setPreferenceReady] = useState(false);
  const [rulesAccepted, setRulesAccepted] = useState(false);
  const [roomId, setRoomId] = useState<number | null>(null);
  const starting = useRef(false);
  const create = trpc.danceLiveLive.create.useMutation();
  const list = trpc.danceLiveLive.list.useQuery(undefined, {
    enabled: Boolean(user) && roomId === null, retry: false, refetchInterval: roomId === null ? 10_000 : false,
    refetchIntervalInBackground: false,
  });
  useEffect(() => {
    setPreferenceReady(false);
    setAudience("public");
    if (!user) return;
    try {
      const saved = localStorage.getItem(`facingface:dl:audience:${user.id}`);
      setAudience(saved === "private" ? "private" : "public");
    } catch { /* Storage may be disabled; explicit audience still works. */ }
    setPreferenceReady(true);
  }, [user?.id]);
  async function start() {
    if (!user || starting.current || !rulesAccepted || !preferenceReady) return;
    starting.current = true;
    try {
      const created = await create.mutateAsync({ title: title.trim(), audience, rulesAccepted: true });
      setRoomId(created.streamId);
      setRulesAccepted(false);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not start group Live."); }
    finally { starting.current = false; }
  }
  if (loading) return <p role="status">Loading group Live…</p>;
  if (!user) return <p>Sign in to start or watch group Live.</p>;
  if (roomId !== null) return <GroupLiveRoom key={roomId} streamId={roomId} userId={user.id} isAdmin={user.role === "admin" || user.role === "super_admin"} onLeave={() => { setRoomId(null); void list.refetch(); }} />;

  return <div className="space-y-5 text-foreground" data-dance-live-group>
    {(user.role === "admin" || user.role === "super_admin") && <AdminLiveReports onEnded={() => { void list.refetch(); }} />}
    <section className="space-y-3 rounded-xl border border-border bg-card p-4 text-card-foreground">
      <h2 className="font-semibold">Start a group Live</h2>
      <p className="text-sm text-muted-foreground">Broadcast with one host, viewers and moderated text chat for up to ten minutes. Nothing is recorded or posted to your Feed automatically.</p>
      <form className="space-y-3" onSubmit={event => { event.preventDefault(); void start(); }}>
        <label className="block text-sm" htmlFor="dl-live-title">Live title</label>
        <input id="dl-live-title" className={`${control} w-full`} value={title} minLength={1} maxLength={200} required disabled={create.isPending} onChange={event => setTitle(event.target.value)} placeholder="What is your Live about?" />
        <label className="block text-sm" htmlFor="dl-live-audience">Audience</label>
        <select id="dl-live-audience" className={`${control} w-full`} value={audience} disabled={!preferenceReady || create.isPending} onChange={event => {
          const value = event.target.value === "private" ? "private" : "public";
          setAudience(value);
          try { localStorage.setItem(`facingface:dl:audience:${user.id}`, value); } catch { /* Storage is optional. */ }
        }}>
          <option value="public">Public · signed-in members</option>
          <option value="private">Private · you and accepted friends</option>
        </select>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={rulesAccepted} disabled={create.isPending} onChange={event => setRulesAccepted(event.target.checked)} className="mt-1" />
          <span>I accept the family-friendly rules: no nudity, explicit sexual content or obscene language in video, voice, titles or chat. Hosts and administrators can end violating sessions.</span>
        </label>
        <button className={button} disabled={!preferenceReady || !rulesAccepted || !title.trim() || create.isPending}>{create.isPending ? "Starting…" : "Start 10-minute Live"}</button>
      </form>
    </section>
    <section className="space-y-3" aria-label="Active group Live sessions">
      <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">Live now</h2><button type="button" className={control} disabled={list.isFetching} onClick={() => { void list.refetch(); }}>Refresh</button></div>
      {list.isLoading && <p role="status">Loading Live sessions…</p>}
      {list.error && <p role="alert">{list.error.message}</p>}
      {list.isSuccess && !list.data.length && <p className="text-sm text-muted-foreground">No accessible group Live sessions right now.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {list.data?.map(stream => <article key={stream.streamId} className="space-y-2 rounded-xl border border-border bg-card p-4 text-card-foreground">
          <h3 className="break-words font-semibold">{stream.title || "Group Live"}</h3>
          <p className="text-sm">{stream.host.name || "Member"} · {stream.viewerCount} viewers</p>
          <p className="text-xs text-muted-foreground">{stream.audience === "private" ? "Private · accepted friends" : "Public · signed-in members"} · up to 10 minutes</p>
          <button type="button" className={button} onClick={() => setRoomId(stream.streamId)}>{stream.hostId === user.id ? "Open your Live" : "Watch Live"}</button>
        </article>)}
      </div>
    </section>
  </div>;
}
