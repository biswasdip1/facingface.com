import React, { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "wouter";
import {
  Clapperboard,
  Video,
  Radio,
  ShieldCheck,
  Flag,
  Copy,
  Trash2,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import type { DanceLiveClipDTO } from "@shared/danceLive";

const DanceStudio = lazy(() => import("@/components/danceLive/DanceStudio"));
const GroupLive = lazy(() => import("@/components/danceLive/GroupLive"));
type Tab = "watch" | "create" | "live" | "review";
const buttonClass =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50";

function ClipCard({
  clip,
  reviewMode = false,
  reports = [],
  onChanged,
}: {
  clip: DanceLiveClipDTO;
  reviewMode?: boolean;
  reports?: Array<{ id: number; reason: string; createdAt: string }>;
  onChanged: () => void;
}) {
  const { user } = useAuth();
  const [reviewed, setReviewed] = useState(false);
  const [reason, setReason] = useState("");
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const report = trpc.danceLive.report.useMutation();
  const discard = trpc.danceLive.discard.useMutation();
  const review = trpc.danceLive.review.useMutation();
  const busy = discard.isPending || report.isPending || review.isPending;
  useEffect(() => {
    setReviewed(false);
  }, [clip.clipId, clip.status]);

  async function copy() {
    const url = `${window.location.origin}/dance-live?clip=${clip.clipId}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Dance clip URL copied");
    } catch {
      setManualUrl(url);
    }
  }
  async function reportClip() {
    const value = window.prompt(
      "Why are you reporting this clip? No nudity, explicit adult content or obscene language is allowed.",
    );
    if (!value) return;
    try {
      await report.mutateAsync({ clipId: clip.clipId, reason: value });
      toast.success("Report sent to the review queue");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not send report",
      );
    }
  }
  async function remove() {
    if (
      !window.confirm(
        "Delete this dance clip? Its D&L media and any linked Feed post will be hidden.",
      )
    )
      return;
    try {
      await discard.mutateAsync({ clipId: clip.clipId });
      onChanged();
      toast.success("Dance clip removed");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not delete clip",
      );
    }
  }
  async function moderate(approve: boolean) {
    try {
      await review.mutateAsync({
        clipId: clip.clipId,
        approve,
        ...(!approve ? { reason: reason.trim() } : {}),
      });
      onChanged();
      setReviewed(false);
      toast.success(approve ? "Clip approved" : "Clip rejected and hidden");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not save review",
      );
    }
  }
  return (
    <article
      className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card text-card-foreground"
      data-dance-clip={clip.clipId}
    >
      <div className="flex items-center justify-between gap-2 p-3">
        <Link
          href={`/profile/${clip.author.id}`}
          className="min-w-0 truncate text-sm font-bold hover:underline"
        >
          {clip.author.name || "FacingFace member"}
        </Link>
        <span className="shrink-0 text-xs text-muted-foreground">
          {clip.duration.toFixed(1)}s ·{" "}
          {clip.audience === "private" ? "Private" : "Public"}
        </span>
      </div>
      <video
        src={clip.videoUrl}
        poster={clip.thumbnailUrl || undefined}
        controls
        playsInline
        preload="none"
        className="w-full bg-black object-contain"
        style={{ maxHeight: 520 }}
        aria-label={`Dance clip by ${clip.author.name || "FacingFace member"}`}
      />
      <div className="space-y-3 p-3">
        {clip.caption && (
          <p className="whitespace-pre-wrap break-words text-sm">
            {clip.caption}
          </p>
        )}
        {clip.status !== "approved" && (
          <p className="rounded-lg bg-secondary p-2 text-sm" role="status">
            {clip.status === "pending"
              ? "Awaiting family-friendly video and audio review. Only you and administrators can see this submission."
              : clip.status === "draft"
                ? "Unpublished preview — not visible to other members."
                : `Not published${clip.reviewReason ? `: ${clip.reviewReason}` : ""}`}
          </p>
        )}
        {clip.status === "approved" && clip.shareToFeed && clip.feedPostId && (
          <Link
            href={`/post/${clip.feedPostId}`}
            className="inline-block text-sm font-semibold underline"
          >
            Open the linked Feed post
          </Link>
        )}
        <div className="flex flex-wrap gap-2">
          {clip.status === "approved" && (
            <>
              <button
                type="button"
                className={buttonClass}
                onClick={() => void copy()}
              >
                <Copy size={15} />
                Copy URL
              </button>
              <button
                type="button"
                className={buttonClass}
                disabled={busy}
                onClick={() => void reportClip()}
              >
                <Flag size={15} />
                Report
              </button>
            </>
          )}
          {user?.id === clip.author.id && (
            <button
              type="button"
              className={buttonClass}
              disabled={busy}
              onClick={() => void remove()}
            >
              <Trash2 size={15} />
              Delete
            </button>
          )}
        </div>
        {manualUrl && (
          <label className="block text-sm">
            Select and copy this URL
            <input
              aria-label="Dance clip URL"
              readOnly
              value={manualUrl}
              onFocus={(event) => event.target.select()}
              className="mt-1 w-full rounded-lg border border-border bg-background p-2 text-sm"
            />
          </label>
        )}
        {reviewMode && (
          <div className="space-y-3 border-t border-border pt-3">
            {reports.length > 0 && (
              <div className="space-y-1 text-sm">
                <strong>Reports</strong>
                {reports.map((item) => (
                  <p key={item.id} className="break-words">
                    {item.reason}
                  </p>
                ))}
              </div>
            )}
            <p className="text-sm text-muted-foreground">
              Play the whole exported clip with audio before reviewing. Check
              the caption, nudity or explicit content, and spoken or sung
              language.
            </p>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={reviewed}
                onChange={(event) => setReviewed(event.target.checked)}
                className="mt-1"
              />
              I reviewed the video, its audio and caption against the
              family-friendly rules.
            </label>
            <label className="block text-sm">
              Rejection reason
              <input
                value={reason}
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-background p-2"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || !reviewed}
                className={buttonClass}
                onClick={() => void moderate(true)}
              >
                Approve
              </button>
              <button
                type="button"
                disabled={busy || !reviewed || reason.trim().length < 3}
                className={buttonClass}
                onClick={() => void moderate(false)}
              >
                Reject and hide
              </button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

function WatchClips({ startWithMine = false }: { startWithMine?: boolean }) {
  const [mineOnly, setMineOnly] = useState(startWithMine);
  const selectedId = Number(
    new URLSearchParams(window.location.search).get("clip"),
  );
  const selectedEnabled =
    Number.isSafeInteger(selectedId) && selectedId > 0 && !mineOnly;
  const feed = trpc.danceLive.feed.useInfiniteQuery(
    { limit: 12 },
    {
      enabled: !mineOnly && !selectedEnabled,
      getNextPageParam: (last) => last.nextCursor ?? undefined,
    },
  );
  const mine = trpc.danceLive.mine.useQuery(undefined, { enabled: mineOnly });
  const selected = trpc.danceLive.get.useQuery(
    { clipId: selectedEnabled ? selectedId : 1 },
    { enabled: selectedEnabled, retry: false },
  );
  const utils = trpc.useUtils();
  const change = () => {
    void utils.danceLive.invalidate();
    void utils.posts.invalidate();
  };
  const items = mineOnly
    ? (mine.data ?? [])
    : selectedEnabled
      ? selected.data
        ? [selected.data]
        : []
      : (feed.data?.pages.flatMap((page) => page.items) ?? []);
  const loading = mineOnly
    ? mine.isLoading
    : selectedEnabled
      ? selected.isLoading
      : feed.isLoading;
  const error = mineOnly
    ? mine.error
    : selectedEnabled
      ? selected.error
      : feed.error;
  return (
    <section aria-label="Watch dance clips" className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonClass}
          aria-pressed={!mineOnly}
          onClick={() => {
            setMineOnly(false);
            if (selectedEnabled) window.location.href = "/dance-live";
          }}
        >
          Watch
        </button>
        <button
          type="button"
          className={buttonClass}
          aria-pressed={mineOnly}
          onClick={() => setMineOnly(true)}
        >
          My clips and submissions
        </button>
      </div>
      {loading && (
        <p role="status" className="flex items-center gap-2 text-sm">
          <Loader2 size={18} className="animate-spin" />
          Loading clips…
        </p>
      )}
      {error && (
        <div role="alert" className="space-y-2 text-sm">
          <p>{error.message}</p>
          <button
            type="button"
            className={buttonClass}
            onClick={() => {
              void (mineOnly
                ? mine.refetch()
                : selectedEnabled
                  ? selected.refetch()
                  : feed.refetch());
            }}
          >
            Try again
          </button>
        </div>
      )}
      {!loading && !error && items.length === 0 && (
        <p className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
          {mineOnly
            ? "Your previews and review submissions will appear here."
            : "No dance clips are available yet. Create a clip, then submit it for family-friendly review."}
        </p>
      )}
      <div className="grid min-w-0 gap-4 md:grid-cols-2">
        {items.map((clip) => (
          <ClipCard key={clip.clipId} clip={clip} onChanged={change} />
        ))}
      </div>
      {!mineOnly && !selectedEnabled && feed.hasNextPage && (
        <button
          type="button"
          className={buttonClass}
          disabled={feed.isFetchingNextPage}
          onClick={() => void feed.fetchNextPage()}
        >
          Load more
        </button>
      )}
    </section>
  );
}

function ReviewQueue() {
  const queue = trpc.danceLive.reviewQueue.useInfiniteQuery(
    { limit: 20 },
    { getNextPageParam: (last) => last.nextCursor ?? undefined },
  );
  const utils = trpc.useUtils();
  const items = queue.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <section aria-label="D&L administrator review" className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Submissions remain unpublished until approved. Review the actual video,
        its full audio and caption. Reports on approved clips also appear here.
      </p>
      {queue.isLoading && <p role="status">Loading review queue…</p>}
      {queue.error && <p role="alert">{queue.error.message}</p>}
      {!queue.isLoading && !queue.error && items.length === 0 && (
        <p className="rounded-xl border border-border bg-card p-6 text-sm">
          No submissions or unresolved clip reports.
        </p>
      )}
      <div className="grid min-w-0 gap-4 md:grid-cols-2">
        {items.map((clip) => (
          <ClipCard
            key={clip.clipId}
            clip={clip}
            reports={clip.reports}
            reviewMode
            onChanged={() => {
              void utils.danceLive.invalidate();
              void utils.posts.invalidate();
            }}
          />
        ))}
      </div>
      {queue.hasNextPage && (
        <button
          type="button"
          className={buttonClass}
          disabled={queue.isFetchingNextPage}
          onClick={() => void queue.fetchNextPage()}
        >
          Load more submissions
        </button>
      )}
    </section>
  );
}

export default function DanceLive() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>("watch");
  const [showMySubmissions, setShowMySubmissions] = useState(false);
  const utils = trpc.useUtils();
  const isAdmin = user?.role === "admin" || user?.role === "super_admin";
  const tabs = [
    { id: "watch" as const, label: "Watch", icon: Clapperboard },
    { id: "create" as const, label: "Create", icon: Video },
    { id: "live" as const, label: "Live", icon: Radio },
    ...(isAdmin
      ? [{ id: "review" as const, label: "Review", icon: ShieldCheck }]
      : []),
  ];
  return (
    <div
      className="mx-auto w-full max-w-5xl space-y-5 px-3 py-5 sm:px-5"
      data-dance-live-page
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Dance &amp; Live{" "}
            <span className="text-[var(--its-red)]">D&amp;L</span>
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Dance clips up to 31 seconds. Group Live up to 10 minutes.
          </p>
        </div>
        <Link href="/reels" className="text-sm font-semibold underline">
          Original Reels
        </Link>
      </header>
      <nav aria-label="Dance & Live sections" className="flex flex-wrap gap-2">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={
              buttonClass +
              (tab === id
                ? " bg-secondary text-foreground"
                : " text-muted-foreground")
            }
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
          >
            <Icon size={17} />
            {label}
          </button>
        ))}
      </nav>
      <Suspense
        fallback={
          <p role="status" className="flex items-center gap-2 text-sm">
            <Loader2 size={18} className="animate-spin" />
            Loading D&amp;L tools…
          </p>
        }
      >
        {tab === "watch" && <WatchClips startWithMine={showMySubmissions} />}
        {tab === "create" && (
          <DanceStudio
            onPublished={() => {
              void utils.danceLive.invalidate();
              setShowMySubmissions(true);
              setTab("watch");
            }}
          />
        )}
        {tab === "live" && <GroupLive />}
        {tab === "review" && isAdmin && <ReviewQueue />}
      </Suspense>
    </div>
  );
}
