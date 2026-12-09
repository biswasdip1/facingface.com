import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Film,
  Loader2,
  Music2,
  ShieldCheck,
  Square,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import type {
  DanceLiveMusicId,
  DanceLivePrepareInput,
} from "@shared/danceLive";
import {
  DANCE_CAPTURE_EFFECTS,
  DanceCaptureSession,
  DanceCaptureWorkGate,
  danceCaptureAudienceKey,
  danceCaptureCatalog,
  danceCaptureProbe,
  danceCaptureReadBase64,
  danceCaptureSavedAudience,
  danceCaptureTrim,
  danceCaptureValidateFile,
  type DanceCaptureAudience,
  type DanceCaptureEffect,
  type DanceCaptureMusicTrack,
} from "./danceCapture";

export interface DanceStudioProps {
  onPublished?: () => void;
}
type StudioPhase =
  | "source"
  | "requesting"
  | "recording"
  | "editing"
  | "rendering"
  | "export-preview"
  | "publishing"
  | "submitted"
  | "error";
interface SourceVideo {
  blob: Blob;
  url: string;
  mimeType: DanceLivePrepareInput["mimeType"];
  name: string;
  available: number;
  estimated: boolean;
}
const fieldClass =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";
const effectNames: Record<DanceCaptureEffect, string> = {
  none: "None",
  warm: "Warm",
  vivid: "Vivid",
  mono: "Monochrome",
  mirror: "Mirror",
};
const rawEffects: Record<DanceCaptureEffect, React.CSSProperties> = {
  none: {},
  warm: { filter: "sepia(0.25) saturate(1.15)" },
  vivid: { filter: "saturate(1.5) contrast(1.08)" },
  mono: { filter: "grayscale(1)" },
  mirror: { transform: "scaleX(-1)" },
};
const phaseLabels: Record<StudioPhase, string> = {
  source: "Choose a video",
  requesting: "Waiting for camera and microphone permission",
  recording: "Recording",
  editing: "Edit your video",
  rendering: "Preparing exported preview",
  "export-preview": "Exported preview ready",
  publishing: "Submitting for review",
  submitted: "Pending administrator review",
  error: "Action needs attention",
};

export default function DanceStudio({ onPublished }: DanceStudioProps) {
  const { user } = useAuth();
  const api = trpc.useUtils().client;
  // This stays inferred from the real router; no untyped fallback for a missing route.
  type PreparedClip = Awaited<ReturnType<typeof api.danceLive.prepare.mutate>>;
  const id = useId();
  const [phase, setPhase] = useState<StudioPhase>("source");
  const [source, setSource] = useState<SourceVideo | null>(null);
  const [loadingSource, setLoadingSource] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [trimStart, setTrimStart] = useState(0);
  const [duration, setDuration] = useState(31);
  const [effect, setEffect] = useState<DanceCaptureEffect>("none");
  const [musicId, setMusicId] = useState<DanceLiveMusicId | null>(null);
  const [originalVolume, setOriginalVolume] = useState(1);
  const [musicVolume, setMusicVolume] = useState(0.6);
  const [caption, setCaption] = useState("");
  const [audience, setAudience] = useState<DanceCaptureAudience>("public");
  const [shareToFeed, setShareToFeed] = useState(false);
  const [rulesAccepted, setRulesAccepted] = useState(false);
  const [prepared, setPrepared] = useState<PreparedClip | null>(null);
  const [exportPlayable, setExportPlayable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tracks, setTracks] = useState<DanceCaptureMusicTrack[]>([]);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogRetry, setCatalogRetry] = useState(0);
  const [recordingNoticeOpen, setRecordingNoticeOpen] = useState(false);

  const mounted = useRef(false);
  const sourceRef = useRef<SourceVideo | null>(null);
  const preparedRef = useRef<PreparedClip | null>(null);
  const phaseRef = useRef<StudioPhase>("source");
  const publishingRef = useRef(false);
  const gate = useRef(new DanceCaptureWorkGate());
  const capture = useRef<DanceCaptureSession | null>(null);
  const cameraStream = useRef<MediaStream | null>(null);
  const cameraVideo = useRef<HTMLVideoElement | null>(null);
  const rawVideo = useRef<HTMLVideoElement | null>(null);
  const exportedVideo = useRef<HTMLVideoElement | null>(null);
  const sampleAudio = useRef<HTMLAudioElement | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const recordButton = useRef<HTMLButtonElement | null>(null);
  // A changing callback ref detaches/reattaches on each 200ms timer render.
  // Some mobile browsers restart playback even when srcObject is unchanged.
  const bindCameraVideo = useCallback((node: HTMLVideoElement | null) => {
    const previous = cameraVideo.current;
    if (previous && previous !== node && previous.srcObject !== null) {
      previous.srcObject = null;
    }
    cameraVideo.current = node;
    if (node && node.srcObject !== cameraStream.current) {
      node.srcObject = cameraStream.current;
    }
  }, []);
  const discard = useRef((clipId: number) => {
    void api.danceLive.discard.mutate({ clipId }).catch(() => {
      /* Owner-only orphan cleanup is best effort. */
    });
  });
  discard.current = (clipId: number) => {
    void api.danceLive.discard.mutate({ clipId }).catch(() => {
      /* Retriable through My submissions if offline. */
    });
  };

  const changePhase = (next: StudioPhase) => {
    phaseRef.current = next;
    setPhase(next);
  };
  const pausePlayers = () => {
    for (const player of [
      rawVideo.current,
      exportedVideo.current,
      sampleAudio.current,
    ])
      player?.pause();
  };
  const invalidatePrepared = () => {
    gate.current.cancel();
    const old = preparedRef.current;
    preparedRef.current = null;
    setPrepared(null);
    setExportPlayable(false);
    exportedVideo.current?.pause();
    if (old) discard.current(old.clipId);
    setError(null);
    changePhase(sourceRef.current ? "editing" : "source");
  };
  const edit = (apply: () => void) => {
    invalidatePrepared();
    apply();
  };
  const clearSource = () => {
    const old = sourceRef.current;
    sourceRef.current = null;
    rawVideo.current?.pause();
    if (old) URL.revokeObjectURL(old.url);
    setSource(null);
  };
  const cancelStudio = () => {
    if (publishingRef.current) return;
    capture.current?.cancel();
    invalidatePrepared();
    pausePlayers();
    clearSource();
    setLoadingSource(false);
    setElapsed(0);
    setRulesAccepted(false);
    setRecordingNoticeOpen(false);
    if (fileInput.current) fileInput.current.value = "";
    changePhase("source");
  };

  useEffect(() => {
    mounted.current = true;
    capture.current = new DanceCaptureSession({
      onStream: (stream) => {
        cameraStream.current = stream;
        if (cameraVideo.current && cameraVideo.current.srcObject !== stream) {
          cameraVideo.current.srcObject = stream;
        }
      },
      onStarted: () => {
        if (mounted.current) changePhase("recording");
      },
      onElapsed: (seconds) => {
        if (mounted.current) setElapsed(seconds);
      },
      onFinished: (blob, seconds) => {
        if (!mounted.current) return;
        try {
          const mimeType = danceCaptureValidateFile(blob);
          const next = {
            blob,
            mimeType,
            url: URL.createObjectURL(blob),
            name: "Camera recording",
            available: seconds,
            estimated: true,
          };
          sourceRef.current = next;
          setSource(next);
          setTrimStart(0);
          setDuration(Math.min(31, seconds));
          changePhase("editing");
        } catch (cause) {
          setError(
            cause instanceof Error
              ? cause.message
              : "The recording could not be opened.",
          );
          changePhase("error");
        }
      },
      onError: (cause) => {
        if (mounted.current) {
          setError(cause.message);
          changePhase("error");
        }
      },
    });
    const pagehide = () => {
      if (publishingRef.current) {
        capture.current?.cancel();
        pausePlayers();
        return;
      }
      cancelStudio();
    };
    window.addEventListener("pagehide", pagehide);
    return () => {
      mounted.current = false;
      window.removeEventListener("pagehide", pagehide);
      gate.current.cancel();
      capture.current?.cancel();
      pausePlayers();
      if (sourceRef.current) URL.revokeObjectURL(sourceRef.current.url);
      sourceRef.current = null;
      // An explicit in-flight Publish must not be undone by tab navigation.
      if (preparedRef.current && !publishingRef.current)
        discard.current(preparedRef.current.clipId);
      preparedRef.current = null;
    };
    // Stable resource refs own cleanup, not component re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      setAudience(
        user
          ? danceCaptureSavedAudience(window.localStorage, user.id)
          : "public",
      );
    } catch {
      setAudience("public");
    }
  }, [user?.id]);

  useEffect(() => {
    const controller = new AbortController();
    setCatalogLoading(true);
    setCatalogError(null);
    // Only mounting the studio fetches metadata. No audio is fetched until a sample is opened.
    void fetch("/dance-live/music/catalog.json", { signal: controller.signal })
      .then((response) => {
        if (!response.ok)
          throw new Error(
            "The music catalog could not be loaded. Retry, or continue without music.",
          );
        return response.json() as Promise<unknown>;
      })
      .then((value) => {
        if (!controller.signal.aborted) setTracks(danceCaptureCatalog(value));
      })
      .catch((cause) => {
        if (!controller.signal.aborted)
          setCatalogError(
            cause instanceof Error
              ? cause.message
              : "The music catalog could not be loaded.",
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setCatalogLoading(false);
      });
    return () => controller.abort();
  }, [catalogRetry]);

  const startCamera = () => {
    if (
      !mounted.current ||
      publishingRef.current ||
      ["requesting", "recording", "rendering", "publishing"].includes(
        phaseRef.current,
      )
    )
      return;
    cancelStudio();
    setError(null);
    changePhase("requesting");
    void capture.current?.start();
  };
  const chooseFile = async (file: File) => {
    cancelStudio();
    const work = gate.current.begin();
    try {
      const mimeType = danceCaptureValidateFile(file);
      const next: SourceVideo = {
        blob: file,
        mimeType,
        url: URL.createObjectURL(file),
        name: file.name,
        available: 31,
        estimated: true,
      };
      sourceRef.current = next;
      setSource(next);
      setLoadingSource(true);
      changePhase("editing");
      const metadata = await danceCaptureProbe(file, work.signal);
      if (!mounted.current || !work.current()) return;
      if (metadata !== null && metadata > 120)
        throw new Error(
          "Choose a source video no longer than two minutes, then trim it to 31 seconds or less.",
        );
      const updated = {
        ...next,
        available: metadata ?? 31,
        estimated: metadata === null,
      };
      sourceRef.current = updated;
      setSource(updated);
      setTrimStart(0);
      setDuration(Math.min(31, updated.available));
      setLoadingSource(false);
    } catch (cause) {
      if (!mounted.current || !work.current()) return;
      clearSource();
      setLoadingSource(false);
      setError(
        cause instanceof Error
          ? cause.message
          : "The video could not be opened. Choose another video.",
      );
      changePhase("error");
    }
  };
  const preparePreview = async () => {
    const current = sourceRef.current;
    if (
      !current ||
      publishingRef.current ||
      phaseRef.current === "rendering" ||
      loadingSource
    )
      return;
    invalidatePrepared();
    pausePlayers();
    const work = gate.current.begin();
    const trim = danceCaptureTrim(current.available, trimStart, duration);
    changePhase("rendering");
    try {
      const videoBase64 = await danceCaptureReadBase64(
        current.blob,
        work.signal,
      );
      if (!mounted.current || !work.current()) return;
      // Keep the mutation response observable: if cancellation happens during rendering,
      // the returned owner-only draft ID is discarded rather than silently orphaned.
      const result = await api.danceLive.prepare.mutate({
        videoBase64,
        mimeType: current.mimeType,
        trimStart: trim.trimStart,
        duration: trim.duration,
        effect,
        musicId,
        originalVolume,
        musicVolume,
      });
      if (!mounted.current || !work.current()) {
        discard.current(result.clipId);
        return;
      }
      preparedRef.current = result;
      setPrepared(result);
      setExportPlayable(false);
      changePhase("export-preview");
    } catch (cause) {
      if (!mounted.current || !work.current()) return;
      setError(
        cause instanceof Error
          ? cause.message
          : "The preview could not be prepared. Check your video and retry.",
      );
      changePhase("error");
    }
  };
  const publish = async () => {
    const clip = preparedRef.current;
    if (
      !clip ||
      !exportPlayable ||
      !rulesAccepted ||
      caption.length > 500 ||
      publishingRef.current ||
      phaseRef.current !== "export-preview"
    )
      return;
    publishingRef.current = true;
    pausePlayers();
    setError(null);
    changePhase("publishing");
    try {
      await api.danceLive.publish.mutate({
        clipId: clip.clipId,
        caption: caption.trim(),
        audience,
        shareToFeed,
      });
      preparedRef.current = null;
      if (!mounted.current) return;
      setPrepared(null);
      clearSource();
      changePhase("submitted");
      try {
        onPublished?.();
      } catch {
        // A parent refresh failure cannot undo or retry a successful submission.
      }
    } catch (cause) {
      if (!mounted.current) return;
      setError(
        cause instanceof Error
          ? cause.message
          : "Submission failed. Retry Publish; the prepared preview is still available.",
      );
      changePhase("export-preview");
    } finally {
      publishingRef.current = false;
    }
  };
  const setSavedAudience = (value: DanceCaptureAudience) => {
    edit(() => setAudience(value));
    if (user) {
      try {
        localStorage.setItem(danceCaptureAudienceKey(user.id), value);
      } catch {
        /* Privacy selection still applies to this submission. */
      }
    }
  };
  const busy =
    loadingSource ||
    ["requesting", "recording", "rendering", "publishing"].includes(phase);
  const trim = danceCaptureTrim(source?.available ?? 31, trimStart, duration);
  const sample = tracks.find((track) => track.id === musicId);

  if (phase === "submitted")
    return (
      <section
        aria-label="Dance studio"
        className="rounded-2xl border border-border bg-card p-5 text-card-foreground sm:p-6"
      >
        <CheckCircle2
          className="mb-3 text-primary"
          size={30}
          aria-hidden="true"
        />
        <h2 className="text-xl font-semibold">Submitted for review</h2>
        <p className="mt-2 text-sm text-muted-foreground" role="status">
          Your dance is pending family-friendly administrator review of the
          exported video and its audio. It is not visible to other people yet.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          {shareToFeed
            ? "Your Feed post will be created only if the dance is approved, using the same exported video and audience."
            : "No Feed post was requested."}
        </p>
        <Button
          type="button"
          className="mt-5"
          onClick={() => {
            cancelStudio();
            setCaption("");
            setRulesAccepted(false);
            setShareToFeed(false);
          }}
        >
          Create another dance
        </Button>
      </section>
    );

  return (
    <section
      aria-label="Dance studio"
      aria-busy={busy}
      className="rounded-2xl border border-border bg-card p-4 text-card-foreground sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <Film size={21} className="text-primary" aria-hidden="true" />
            Create a dance
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Record or upload, edit up to 31 seconds, then preview the exported
            video.
          </p>
        </div>
        {(source || busy || phase === "error") && (
          <Button
            type="button"
            variant="outline"
            disabled={phase === "publishing"}
            onClick={cancelStudio}
          >
            <X aria-hidden="true" />
            Cancel
          </Button>
        )}
      </div>
      <p
        role="status"
        aria-live="polite"
        className="my-4 flex items-center gap-2 text-sm font-medium"
      >
        {busy && phase !== "recording" && (
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
        )}
        {phaseLabels[phase]}
        {phase === "recording" && (
          <span
            className="whitespace-nowrap font-mono tabular-nums"
            role="timer"
            aria-live="off"
          >
            {` · ${elapsed.toFixed(1).padStart(4, "0")} / 31 seconds`}
          </span>
        )}
        {loadingSource && " · Reading video metadata"}
      </p>
      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-foreground"
        >
          {error}
        </div>
      )}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          ref={recordButton}
          disabled={busy}
          aria-haspopup="dialog"
          aria-expanded={recordingNoticeOpen}
          onClick={() => setRecordingNoticeOpen(true)}
        >
          <Camera aria-hidden="true" />
          Record with camera
        </Button>
        <label htmlFor={`${id}-upload`} className="sr-only">
          Upload a dance video, up to 32 MB
        </label>
        <input
          id={`${id}-upload`}
          ref={fileInput}
          type="file"
          accept="video/mp4,video/webm,video/quicktime,video/x-matroska,video/ogg,.mp4,.m4v,.webm,.mov,.mkv,.ogv"
          className="sr-only"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void chooseFile(file);
          }}
        />
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => fileInput.current?.click()}
        >
          <Upload aria-hidden="true" />
          Upload video
        </Button>
        <span className="text-xs text-muted-foreground">
          Up to 32 MB · source up to 2 minutes
        </span>
      </div>

      {(phase === "requesting" || phase === "recording") && (
        <div className="mb-5 rounded-xl border border-border bg-muted p-3">
          <video
            ref={bindCameraVideo}
            muted
            autoPlay
            playsInline
            aria-label="Live camera preview"
            className="mx-auto h-[min(56dvh,420px)] w-full max-w-[280px] rounded-lg bg-black object-contain"
          />
          <p className="my-3 text-center text-sm text-muted-foreground">
            Camera and microphone stop when you finish, cancel or leave.
            Recording stops automatically at 31 seconds.
          </p>
          {phase === "recording" && (
            <div className="flex justify-center">
              <Button type="button" onClick={() => capture.current?.stop()}>
                <Square aria-hidden="true" />
                Stop recording
              </Button>
            </div>
          )}
          {phase === "requesting" && (
            <p className="text-center text-sm text-muted-foreground">
              If recording is unavailable, cancel and choose Upload video.
            </p>
          )}
        </div>
      )}

      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
        <div className="min-w-0">
          {prepared ? (
            <div className="rounded-xl border border-primary/40 bg-muted p-3">
              <h3 className="mb-2 text-sm font-semibold">Exported preview</h3>
              <video
                key={prepared.videoUrl}
                ref={exportedVideo}
                src={prepared.videoUrl}
                poster={prepared.thumbnailUrl || undefined}
                controls={!busy}
                playsInline
                preload="metadata"
                aria-label="Exported dance preview with rendered effects and mixed audio"
                className="max-h-[440px] w-full rounded-lg object-contain"
                onLoadedData={() => {
                  if (
                    mounted.current &&
                    preparedRef.current?.clipId === prepared.clipId
                  )
                    setExportPlayable(true);
                }}
                onCanPlay={() => {
                  if (
                    mounted.current &&
                    preparedRef.current?.clipId === prepared.clipId
                  )
                    setExportPlayable(true);
                }}
                onError={() => {
                  if (
                    !mounted.current ||
                    preparedRef.current?.clipId !== prepared.clipId
                  )
                    return;
                  setExportPlayable(false);
                  setError(
                    "The exported video could not play. Retry the player, or prepare another preview.",
                  );
                }}
              />
              <p className="mt-2 text-xs text-muted-foreground">
                This is the server-exported video, including effects and mixed
                audio. Play it with sound before publishing.
              </p>
              {!exportPlayable && (
                <Button
                  type="button"
                  variant="outline"
                  className="mt-2"
                  disabled={busy}
                  onClick={() => {
                    setError(null);
                    exportedVideo.current?.load();
                  }}
                >
                  Retry exported playback
                </Button>
              )}
            </div>
          ) : source ? (
            <div className="rounded-xl border border-border bg-muted p-3">
              <h3 className="mb-2 text-sm font-semibold">Original video</h3>
              <video
                key={source.url}
                ref={rawVideo}
                src={source.url}
                controls={!busy}
                playsInline
                preload="metadata"
                aria-label="Original dance video preview"
                style={rawEffects[effect]}
                className="max-h-[440px] w-full rounded-lg object-contain"
                onError={() => {
                  if (!mounted.current || sourceRef.current?.url !== source.url)
                    return;
                  setError(
                    "This browser cannot play the original file. The server can still try to prepare it, or you can choose another video.",
                  );
                }}
              />
              <p className="mt-2 break-all text-xs text-muted-foreground">
                {source.name}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Effects here are approximate. Prepare preview renders the actual
                trim, effect and audio on the server.
              </p>
            </div>
          ) : (
            <div className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-muted p-5 text-center text-sm text-muted-foreground">
              <Camera size={30} aria-hidden="true" />
              <p>Choose a video or record with your camera and microphone.</p>
            </div>
          )}
        </div>

        <div className="min-w-0 space-y-5">
          <fieldset
            disabled={busy || !source}
            className="space-y-3 disabled:opacity-60"
          >
            <legend className="mb-2 text-sm font-semibold">
              Trim and effect
            </legend>
            <label htmlFor={`${id}-start`} className="block text-sm">
              Start time: {trim.trimStart.toFixed(1)} seconds
            </label>
            <input
              id={`${id}-start`}
              type="range"
              min={0}
              max={Math.max(
                0,
                Math.min(119.9, trim.total - Math.min(0.1, trim.total)),
              )}
              step={0.1}
              value={trim.trimStart}
              className="w-full accent-primary"
              onChange={(event) =>
                edit(() => {
                  const next = danceCaptureTrim(
                    trim.total,
                    Number(event.target.value),
                    duration,
                  );
                  setTrimStart(next.trimStart);
                  setDuration(next.duration);
                  rawVideo.current &&
                    (rawVideo.current.currentTime = next.trimStart);
                })
              }
            />
            <label htmlFor={`${id}-duration`} className="block text-sm">
              Duration: {trim.duration.toFixed(1)} seconds (maximum 31)
            </label>
            <input
              id={`${id}-duration`}
              type="range"
              min={Math.min(0.1, trim.maximum)}
              max={trim.maximum}
              step={0.1}
              value={trim.duration}
              className="w-full accent-primary"
              onChange={(event) =>
                edit(() =>
                  setDuration(
                    danceCaptureTrim(
                      trim.total,
                      trimStart,
                      Number(event.target.value),
                    ).duration,
                  ),
                )
              }
            />
            {source?.estimated && (
              <p className="text-xs text-muted-foreground">
                Duration is a browser estimate. The server validates the source
                and final length.
              </p>
            )}
            <label htmlFor={`${id}-effect`} className="block text-sm">
              Video effect
            </label>
            <select
              id={`${id}-effect`}
              className={fieldClass}
              value={effect}
              onChange={(event) => {
                const value = DANCE_CAPTURE_EFFECTS.find(
                  (item) => item === event.target.value,
                );
                if (value) edit(() => setEffect(value));
              }}
            >
              {DANCE_CAPTURE_EFFECTS.map((value) => (
                <option key={value} value={value}>
                  {effectNames[value]}
                </option>
              ))}
            </select>
          </fieldset>

          <fieldset disabled={busy} className="space-y-3">
            <legend className="mb-2 flex items-center gap-2 text-sm font-semibold">
              <Music2 size={17} aria-hidden="true" />
              Original music and sound
            </legend>
            <label htmlFor={`${id}-music`} className="block text-sm">
              Song
            </label>
            <select
              id={`${id}-music`}
              className={`${fieldClass} min-w-0 max-w-full`}
              value={musicId ?? ""}
              onChange={(event) => {
                sampleAudio.current?.pause();
                const selected = tracks.find(
                  (track) => track.id === event.target.value,
                );
                edit(() => setMusicId(selected?.id ?? null));
              }}
            >
              <option value="">No added music</option>
              {tracks.map((track) => (
                <option key={track.id} value={track.id}>
                  {track.title} · {track.nativeTitle} · {track.language}
                </option>
              ))}
            </select>
            {catalogLoading && (
              <p className="text-xs text-muted-foreground" role="status">
                Loading eight original tracks…
              </p>
            )}
            {catalogError && (
              <div className="text-sm">
                <p role="alert">{catalogError}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-2"
                  onClick={() => setCatalogRetry((value) => value + 1)}
                >
                  Retry music catalog
                </Button>
              </div>
            )}
            {sample && (
              <div className="rounded-lg border border-border bg-muted p-3">
                <p className="mb-2 text-xs">
                  Sample: {sample.title} · {sample.nativeTitle}
                </p>
                <audio
                  key={sample.id}
                  ref={sampleAudio}
                  src={sample.src}
                  controls={!busy}
                  preload="none"
                  aria-label={`Audio sample of ${sample.title}`}
                  className="max-w-full"
                />
                <p className="mt-2 text-xs text-muted-foreground">
                  Tap Play to hear the selected song. It does not play
                  automatically.
                </p>
              </div>
            )}
            <label htmlFor={`${id}-original-volume`} className="block text-sm">
              Original voice and sound: {Math.round(originalVolume * 100)}%
            </label>
            <input
              id={`${id}-original-volume`}
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={originalVolume}
              className="w-full accent-primary"
              onChange={(event) =>
                edit(() => setOriginalVolume(Number(event.target.value)))
              }
            />
            <label htmlFor={`${id}-music-volume`} className="block text-sm">
              Music volume: {Math.round(musicVolume * 100)}%
            </label>
            <input
              id={`${id}-music-volume`}
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={musicVolume}
              disabled={!musicId}
              className="w-full accent-primary disabled:opacity-50"
              onChange={(event) =>
                edit(() => setMusicVolume(Number(event.target.value)))
              }
            />
          </fieldset>

          <fieldset disabled={busy} className="space-y-3">
            <legend className="mb-2 text-sm font-semibold">
              Caption and publication
            </legend>
            <label htmlFor={`${id}-caption`} className="block text-sm">
              Caption (optional)
            </label>
            <textarea
              id={`${id}-caption`}
              maxLength={500}
              rows={3}
              value={caption}
              className={fieldClass}
              aria-describedby={`${id}-caption-count`}
              onChange={(event) =>
                edit(() => setCaption(event.target.value.slice(0, 500)))
              }
            />
            <p
              id={`${id}-caption-count`}
              className="text-right text-xs text-muted-foreground"
            >
              {caption.length}/500 characters
            </p>
            <label htmlFor={`${id}-audience`} className="block text-sm">
              Audience after approval
            </label>
            <select
              id={`${id}-audience`}
              value={audience}
              className={fieldClass}
              aria-describedby={`${id}-privacy-help`}
              onChange={(event) =>
                setSavedAudience(
                  event.target.value === "private" ? "private" : "public",
                )
              }
            >
              <option value="public">Public</option>
              <option value="private">Private</option>
            </select>
            <p
              id={`${id}-privacy-help`}
              className="text-xs text-muted-foreground"
            >
              Private means you and your accepted friends. Block restrictions
              still apply. Drafts and pending submissions stay owner-only.
            </p>
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={shareToFeed}
                className="mt-1 accent-primary"
                onChange={(event) =>
                  edit(() => setShareToFeed(event.target.checked))
                }
              />
              <span>
                Also post to my Feed
                <span className="mt-1 block text-xs text-muted-foreground">
                  Off by default. A Feed post is created only after approval,
                  with the same video and audience.
                </span>
              </span>
            </label>
            <div className="rounded-lg border border-border bg-muted p-3">
              <p id={`${id}-rules`} className="flex items-start gap-2 text-sm">
                <ShieldCheck
                  size={19}
                  className="shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span>
                  Keep video, captions, voice and music family-friendly. No
                  nudity, explicit adult content or profane language.
                </span>
              </p>
              <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={rulesAccepted}
                  aria-describedby={`${id}-rules`}
                  className="mt-1 accent-primary"
                  onChange={(event) =>
                    edit(() => setRulesAccepted(event.target.checked))
                  }
                />
                <span>
                  I have reviewed my video and audio and agree to these rules.
                </span>
              </label>
            </div>
          </fieldset>
          <p className="text-xs text-muted-foreground">
            Set all options before preparing. Any changes remove the prepared
            draft and require a new export. Publishing submits the exported
            video and audio for administrator review; it does not make the dance
            public immediately.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant={prepared ? "outline" : "default"}
              disabled={!source || busy}
              onClick={() => void preparePreview()}
            >
              {phase === "rendering" ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <Film aria-hidden="true" />
              )}
              {phase === "rendering"
                ? "Preparing preview…"
                : phase === "error" && source
                  ? "Retry Prepare preview"
                  : "Prepare preview"}
            </Button>
            <Button
              type="button"
              disabled={
                !prepared ||
                !exportPlayable ||
                !rulesAccepted ||
                caption.length > 500 ||
                busy ||
                phase !== "export-preview"
              }
              onClick={() => void publish()}
            >
              {phase === "publishing" && (
                <Loader2 className="animate-spin" aria-hidden="true" />
              )}
              {phase === "publishing" ? "Submitting…" : "Publish"}
            </Button>
          </div>
          {!rulesAccepted && (
            <p className="text-xs text-muted-foreground">
              Publish requires your rules acknowledgement and a playable
              exported preview.
            </p>
          )}
        </div>
      </div>
      <Dialog open={recordingNoticeOpen} onOpenChange={setRecordingNoticeOpen}>
        {recordingNoticeOpen && (
          <DialogContent
            className="max-h-[calc(100dvh-2rem)] overflow-y-auto bg-card text-card-foreground"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (!["requesting", "recording"].includes(phaseRef.current)) {
                recordButton.current?.focus();
              }
            }}
          >
            <DialogHeader>
              <DialogTitle>Before you record</DialogTitle>
              <DialogDescription>
                Your camera and microphone start only when you choose Start
                recording. Recording stops automatically after 31 seconds.
              </DialogDescription>
            </DialogHeader>
            <p className="text-sm">
              Keep your video, voice and music family-friendly. No nudity,
              explicit adult content or obscene language.
            </p>
            <p className="text-sm text-muted-foreground">
              Nothing is posted automatically. You can preview your recording
              before submitting it for administrator review.
            </p>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRecordingNoticeOpen(false)}
              >
                Cancel
              </Button>
              <Button type="button" disabled={busy} onClick={startCamera}>
                <Camera aria-hidden="true" />
                Start recording
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}
