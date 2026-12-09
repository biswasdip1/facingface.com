import {
  DANCE_LIVE_MIME_TYPES,
  DANCE_LIVE_MUSIC_IDS,
  type DanceLiveMusicId,
  type DanceLivePrepareInput,
} from "@shared/danceLive";

export const DANCE_CAPTURE_MAX_SECONDS = 31;
export const DANCE_CAPTURE_MAX_BYTES = 32 * 1024 * 1024;
export const danceCaptureAudienceKey = (userId: number) =>
  `facingface:dl:audience:${userId}`;
export const DANCE_CAPTURE_EFFECTS = [
  "none",
  "warm",
  "vivid",
  "mono",
  "mirror",
] as const;
export type DanceCaptureEffect = (typeof DANCE_CAPTURE_EFFECTS)[number];
export type DanceCaptureAudience = "public" | "private";

export function danceCaptureSavedAudience(
  storage: Pick<Storage, "getItem"> | undefined,
  userId: number,
): DanceCaptureAudience {
  try {
    return storage?.getItem(danceCaptureAudienceKey(userId)) === "private"
      ? "private"
      : "public";
  } catch {
    return "public";
  }
}

export function danceCaptureTrim(
  available: number,
  start: number,
  duration: number,
) {
  const total =
    Number.isFinite(available) && available > 0
      ? available
      : DANCE_CAPTURE_MAX_SECONDS;
  const minimum = Math.min(0.1, total);
  const trimStart = Math.min(
    Math.max(Number.isFinite(start) ? start : 0, 0),
    Math.max(0, total - minimum),
  );
  const maximum = Math.min(DANCE_CAPTURE_MAX_SECONDS, total - trimStart);
  return {
    trimStart,
    duration: Math.min(
      Math.max(Number.isFinite(duration) ? duration : maximum, minimum),
      maximum,
    ),
    maximum,
    total,
  };
}

export function danceCaptureMime(
  file: Pick<Blob, "type"> & { name?: string },
): DanceLivePrepareInput["mimeType"] {
  const type = file.type.split(";")[0].trim().toLowerCase();
  const supported = DANCE_LIVE_MIME_TYPES.find((item) => item === type);
  if (supported) return supported;
  if (type) throw new Error("Choose an MP4, WebM, MOV, MKV or Ogg video.");
  const extension = file.name?.split(".").pop()?.toLowerCase();
  const fallback: Record<string, DanceLivePrepareInput["mimeType"]> = {
    mp4: "video/mp4",
    m4v: "video/mp4",
    webm: "video/webm",
    mov: "video/quicktime",
    mkv: "video/x-matroska",
    ogv: "video/ogg",
    ogg: "video/ogg",
  };
  if (extension && fallback[extension]) return fallback[extension];
  throw new Error(
    "This file has no supported video type. Choose an MP4, WebM, MOV, MKV or Ogg video.",
  );
}

export function danceCaptureValidateFile(file: Blob & { name?: string }) {
  if (!file.size)
    throw new Error("The video is empty. Record or choose another video.");
  if (file.size > DANCE_CAPTURE_MAX_BYTES)
    throw new Error("Choose a video no larger than 32 MB.");
  return danceCaptureMime(file);
}

export function danceCaptureSupportedMime(
  supported: (type: string) => boolean,
): string | null {
  for (const type of [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ]) {
    try {
      if (supported(type)) return type;
    } catch {
      /* Try the next encoder. */
    }
  }
  return null;
}

/** Cancels local reads/requests and also fences callbacks from transports that ignore abort. */
export class DanceCaptureWorkGate {
  private generation = 0;
  private controller: AbortController | null = null;
  begin() {
    this.cancel();
    const generation = this.generation;
    const controller = new AbortController();
    this.controller = controller;
    return {
      signal: controller.signal,
      current: () =>
        generation === this.generation && !controller.signal.aborted,
    };
  }
  cancel() {
    this.generation += 1;
    this.controller?.abort();
    this.controller = null;
  }
}

export interface DanceCaptureCallbacks {
  onStream: (stream: MediaStream | null) => void;
  onStarted: () => void;
  onElapsed: (seconds: number) => void;
  onFinished: (blob: Blob, seconds: number) => void;
  onError: (error: Error) => void;
}
export interface DanceCaptureEnvironment {
  getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  isTypeSupported: (mime: string) => boolean;
  createRecorder: (
    stream: MediaStream,
    options: MediaRecorderOptions,
  ) => MediaRecorder;
  now: () => number;
}

export class DanceCaptureSession {
  private generation = 0;
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private deadline: ReturnType<typeof setTimeout> | null = null;
  private clock: ReturnType<typeof setInterval> | null = null;
  private started = 0;
  private ending = false;
  constructor(
    private callbacks: DanceCaptureCallbacks,
    private environment?: DanceCaptureEnvironment,
  ) {}
  private stopTracks() {
    this.stream?.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        /* Already stopped. */
      }
    });
    this.stream = null;
    this.callbacks.onStream(null);
  }
  private clearTimers() {
    if (this.deadline !== null) clearTimeout(this.deadline);
    if (this.clock !== null) clearInterval(this.clock);
    this.deadline = this.clock = null;
  }
  cancel() {
    this.generation += 1;
    this.clearTimers();
    const recorder = this.recorder;
    this.recorder = null;
    this.ending = false;
    this.finishCurrent = null;
    if (recorder) {
      recorder.ondataavailable = recorder.onstop = recorder.onerror = null;
      try {
        if (recorder.state !== "inactive") recorder.stop();
      } catch {
        /* Tracks still stop below. */
      }
    }
    this.stopTracks();
  }
  async start() {
    this.cancel();
    const generation = this.generation;
    const env = this.environment ?? {
      getUserMedia: (constraints: MediaStreamConstraints) => {
        if (
          typeof navigator === "undefined" ||
          !navigator.mediaDevices?.getUserMedia
        )
          throw new Error(
            "Camera recording is unavailable in this browser. Upload a video instead.",
          );
        return navigator.mediaDevices.getUserMedia(constraints);
      },
      isTypeSupported: (mime: string) =>
        typeof MediaRecorder !== "undefined" &&
        MediaRecorder.isTypeSupported(mime),
      createRecorder: (stream: MediaStream, options: MediaRecorderOptions) =>
        new MediaRecorder(stream, options),
      now: () => performance.now(),
    };
    try {
      const mimeType = danceCaptureSupportedMime(env.isTypeSupported);
      if (!mimeType)
        throw new Error(
          "Camera recording is unavailable in this browser. Upload a video instead.",
        );
      const stream = await env.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 720 },
          height: { ideal: 1280 },
        },
        audio: true,
      });
      if (generation !== this.generation) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.stream = stream;
      this.callbacks.onStream(stream);
      const recorder = env.createRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 2_500_000,
        audioBitsPerSecond: 128_000,
      });
      this.recorder = recorder;
      const chunks: Blob[] = [];
      let size = 0;
      let stoppedAt: number | null = null;
      recorder.ondataavailable = (event) => {
        if (generation !== this.generation || !event.data.size) return;
        size += event.data.size;
        if (size > DANCE_CAPTURE_MAX_BYTES) {
          this.cancel();
          this.callbacks.onError(
            new Error(
              "The recording exceeded 32 MB. Try a shorter recording or upload a smaller video.",
            ),
          );
          return;
        }
        chunks.push(event.data);
      };
      recorder.onerror = () => {
        if (generation !== this.generation) return;
        this.cancel();
        this.callbacks.onError(
          new Error(
            "Recording stopped unexpectedly. Try again or upload a video.",
          ),
        );
      };
      recorder.onstop = () => {
        if (generation !== this.generation) return;
        this.clearTimers();
        this.recorder = null;
        this.stopTracks();
        const duration = Math.min(
          DANCE_CAPTURE_MAX_SECONDS,
          Math.max(0.1, ((stoppedAt ?? env.now()) - this.started) / 1000),
        );
        const blob = new Blob(chunks, { type: recorder.mimeType || mimeType });
        this.ending = false;
        if (!blob.size) {
          this.callbacks.onError(
            new Error("No video was recorded. Try again or upload a video."),
          );
          return;
        }
        this.callbacks.onFinished(blob, duration);
      };
      this.started = env.now();
      this.ending = false;
      recorder.start(250);
      this.callbacks.onStarted();
      this.callbacks.onElapsed(0);
      this.clock = setInterval(() => {
        if (!this.ending)
          this.callbacks.onElapsed(
            Math.min(
              DANCE_CAPTURE_MAX_SECONDS,
              (env.now() - this.started) / 1000,
            ),
          );
      }, 200);
      const finish = () => {
        if (!this.recorder || this.ending) return;
        stoppedAt = env.now();
        this.finish();
      };
      // Retain the actual stop instant, rather than a delayed onstop callback time.
      this.finishCurrent = finish;
      this.deadline = setTimeout(finish, DANCE_CAPTURE_MAX_SECONDS * 1000);
    } catch (error) {
      if (generation !== this.generation) return;
      this.cancel();
      const name = error instanceof Error ? error.name : "";
      this.callbacks.onError(
        name === "NotAllowedError" || name === "PermissionDeniedError"
          ? new Error(
              "Camera or microphone permission was denied. Allow access and retry, or upload a video.",
            )
          : error instanceof Error
            ? error
            : new Error(
                "The camera could not start. Try again or upload a video.",
              ),
      );
    }
  }
  private finishCurrent: (() => void) | null = null;
  stop() {
    this.finishCurrent?.();
  }
  private finish() {
    if (!this.recorder || this.ending) return;
    this.ending = true;
    this.clearTimers();
    try {
      if (this.recorder.state !== "inactive") this.recorder.stop();
    } catch {
      this.cancel();
      this.callbacks.onError(
        new Error(
          "The recording could not be saved. Try again or upload a video.",
        ),
      );
    } finally {
      this.stopTracks();
    }
  }
}

export function danceCaptureReadBase64(
  blob: Blob,
  signal: AbortSignal,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const abort = () => {
      reader.abort();
      reject(new DOMException("Cancelled", "AbortError"));
    };
    const cleanup = () => signal.removeEventListener("abort", abort);
    if (signal.aborted) {
      abort();
      return;
    }
    signal.addEventListener("abort", abort, { once: true });
    reader.onload = () => {
      cleanup();
      resolve(String(reader.result).split(",")[1] ?? "");
    };
    reader.onerror = () => {
      cleanup();
      reject(new Error("The video could not be read. Choose it again."));
    };
    reader.onabort = cleanup;
    reader.readAsDataURL(blob);
  });
}

/** Browser metadata is only an editing estimate; the server decodes and validates the actual input. */
export function danceCaptureProbe(
  blob: Blob,
  signal: AbortSignal,
): Promise<number | null> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(null);
      return;
    }
    const video = document.createElement("video");
    const url = URL.createObjectURL(blob);
    let done = false;
    let timer: ReturnType<typeof setTimeout>;
    const finish = (duration: number | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      video.onloadedmetadata = video.ondurationchange = video.onerror = null;
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      resolve(duration);
    };
    const abort = () => finish(null);
    const metadata = () => {
      if (Number.isFinite(video.duration) && video.duration > 0)
        finish(video.duration);
    };
    video.preload = "metadata";
    video.onloadedmetadata = video.ondurationchange = metadata;
    video.onerror = () => finish(null);
    signal.addEventListener("abort", abort, { once: true });
    timer = setTimeout(() => finish(null), 8000);
    video.src = url;
  });
}

export interface DanceCaptureMusicTrack {
  id: DanceLiveMusicId;
  file: string;
  title: string;
  nativeTitle: string;
  language: string;
  duration: 31;
  src: string;
}
export function danceCaptureCatalog(value: unknown): DanceCaptureMusicTrack[] {
  if (
    !value ||
    typeof value !== "object" ||
    !("tracks" in value) ||
    !Array.isArray(value.tracks)
  )
    throw new Error(
      "The music catalog could not be loaded. Retry, or continue without music.",
    );
  const tracks: DanceCaptureMusicTrack[] = [];
  const seen = new Set<string>();
  for (const track of value.tracks) {
    if (!track || typeof track !== "object")
      throw new Error("The music catalog is invalid.");
    const { id, file, title, nativeTitle, language, duration, src } = track;
    if (
      typeof id !== "string" ||
      !/^dl-(ne-0[1-5]|en-0[1-3])$/.test(id) ||
      seen.has(id) ||
      typeof file !== "string" ||
      file.includes("/") ||
      file.includes("..") ||
      typeof title !== "string" ||
      typeof nativeTitle !== "string" ||
      typeof language !== "string" ||
      duration !== 31 ||
      src !== `/dance-live/music/${file}`
    )
      throw new Error("The music catalog is invalid.");
    const musicId = DANCE_LIVE_MUSIC_IDS.find((item) => item === id);
    if (!musicId) throw new Error("The music catalog is invalid.");
    seen.add(id);
    tracks.push({
      id: musicId,
      file,
      title,
      nativeTitle,
      language,
      duration,
      src,
    });
  }
  if (tracks.length !== 8)
    throw new Error("The music catalog must contain eight original tracks.");
  return tracks;
}
