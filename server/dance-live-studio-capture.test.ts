import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  DanceCaptureSession,
  DanceCaptureWorkGate,
  DANCE_CAPTURE_MAX_BYTES,
  danceCaptureAudienceKey,
  danceCaptureSavedAudience,
  danceCaptureTrim,
  danceCaptureValidateFile,
  danceCaptureSupportedMime,
  danceCaptureCatalog,
  danceCaptureProbe,
  danceCaptureReadBase64,
  type DanceCaptureEnvironment,
} from "../client/src/components/danceLive/danceCapture";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
class FakeRecorder {
  state: RecordingState = "inactive";
  mimeType = "video/webm;codecs=vp8,opus";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  start = vi.fn(() => {
    this.state = "recording";
  });
  stop = vi.fn(() => {
    this.state = "inactive";
  });
  emit(data = new Blob(["video-data"])) {
    this.ondataavailable?.({ data });
  }
  complete() {
    this.emit();
    this.onstop?.();
  }
}
function fixture(permission?: Promise<MediaStream>) {
  const stopVideo = vi.fn();
  const stopAudio = vi.fn();
  const stream = {
    getTracks: () => [{ stop: stopVideo }, { stop: stopAudio }],
  } as unknown as MediaStream;
  const recorder = new FakeRecorder();
  const callbacks = {
    onStream: vi.fn(),
    onStarted: vi.fn(),
    onElapsed: vi.fn(),
    onFinished: vi.fn(),
    onError: vi.fn(),
  };
  const environment: DanceCaptureEnvironment = {
    getUserMedia: vi.fn(() => permission ?? Promise.resolve(stream)),
    isTypeSupported: (mime) => mime === "video/webm;codecs=vp8,opus",
    createRecorder: vi.fn(() => recorder as unknown as MediaRecorder),
    now: () => Date.now(),
  };
  return {
    session: new DanceCaptureSession(callbacks, environment),
    stream,
    recorder,
    callbacks,
    environment,
    stopVideo,
    stopAudio,
  };
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Dance recording uses real MediaRecorder operations with synthetic devices", () => {
  it("records chunks and stops both tracks at the 31-second deadline", async () => {
    vi.useFakeTimers();
    const f = fixture();
    await f.session.start();
    expect(f.recorder.start).toHaveBeenCalledWith(250);
    expect(f.environment.getUserMedia).toHaveBeenCalledWith(
      expect.objectContaining({ audio: true }),
    );
    await vi.advanceTimersByTimeAsync(31_000);
    expect(f.recorder.stop).toHaveBeenCalledOnce();
    expect(f.stopVideo).toHaveBeenCalled();
    expect(f.stopAudio).toHaveBeenCalled();
    f.recorder.complete();
    expect(f.callbacks.onFinished).toHaveBeenCalledWith(expect.any(Blob), 31);
    expect(f.callbacks.onFinished.mock.calls[0][0].type).toBe(
      f.recorder.mimeType,
    );
    expect(vi.getTimerCount()).toBe(0);
  });
  it("keeps the actual manual stop duration even if onstop arrives later", async () => {
    vi.useFakeTimers();
    const f = fixture();
    await f.session.start();
    await vi.advanceTimersByTimeAsync(6200);
    f.session.stop();
    await vi.advanceTimersByTimeAsync(8000);
    f.session.stop();
    f.recorder.complete();
    expect(f.callbacks.onFinished.mock.calls[0][1]).toBeCloseTo(6.2);
    expect(f.recorder.stop).toHaveBeenCalledOnce();
  });
  it("cancels permission-pending capture and stops a late permission stream", async () => {
    const permission = deferred<MediaStream>();
    const f = fixture(permission.promise);
    const starting = f.session.start();
    f.session.cancel();
    permission.resolve(f.stream);
    await starting;
    expect(f.stopVideo).toHaveBeenCalledOnce();
    expect(f.stopAudio).toHaveBeenCalledOnce();
    expect(f.environment.createRecorder).not.toHaveBeenCalled();
    expect(f.callbacks.onFinished).not.toHaveBeenCalled();
  });
  it("ignores old callbacks and discards chunks after cancellation", async () => {
    vi.useFakeTimers();
    const f = fixture();
    await f.session.start();
    f.recorder.emit();
    const oldStop = f.recorder.onstop;
    const oldData = f.recorder.ondataavailable;
    f.session.cancel();
    oldData?.({ data: new Blob(["late"]) });
    oldStop?.();
    expect(f.callbacks.onFinished).not.toHaveBeenCalled();
    expect(f.stopAudio).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("offers upload without requesting permissions when no encoder is supported", async () => {
    const f = fixture();
    f.environment.isTypeSupported = () => false;
    await f.session.start();
    expect(f.environment.getUserMedia).not.toHaveBeenCalled();
    expect(f.callbacks.onError.mock.calls[0][0].message).toContain(
      "Upload a video",
    );
  });
  it("releases tracks when recorder construction fails", async () => {
    const f = fixture();
    f.environment.createRecorder = () => {
      throw new Error("Encoder unavailable");
    };
    await f.session.start();
    expect(f.stopVideo).toHaveBeenCalled();
    expect(f.stopAudio).toHaveBeenCalled();
    expect(f.callbacks.onError).toHaveBeenCalled();
  });
  it("reports permission denial with a retry/upload fallback", async () => {
    const f = fixture(
      Promise.reject(new DOMException("denied", "NotAllowedError")),
    );
    await f.session.start();
    expect(f.callbacks.onError.mock.calls[0][0].message).toMatch(
      /permission was denied.*upload a video/,
    );
  });
  it("stops and rejects recordings that exceed the upload bound", async () => {
    const f = fixture();
    await f.session.start();
    f.recorder.ondataavailable?.({
      data: { size: DANCE_CAPTURE_MAX_BYTES + 1 } as Blob,
    });
    expect(f.stopAudio).toHaveBeenCalled();
    expect(f.callbacks.onError.mock.calls[0][0].message).toContain(
      "exceeded 32 MB",
    );
    expect(f.callbacks.onFinished).not.toHaveBeenCalled();
  });
  it("cleans up after an encoder error", async () => {
    vi.useFakeTimers();
    const f = fixture();
    await f.session.start();
    f.recorder.onerror?.();
    expect(f.stopAudio).toHaveBeenCalled();
    expect(f.callbacks.onError).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("Dance source, trim, catalog and cancellation helpers", () => {
  it("prefers MP4 when supported and safely skips throwing support probes", () => {
    expect(
      danceCaptureSupportedMime(
        (type) => type === "video/mp4" || type === "video/webm",
      ),
    ).toBe("video/mp4");
    expect(
      danceCaptureSupportedMime((type) => {
        if (type.startsWith("video/mp4")) throw new Error("probe");
        return type === "video/webm";
      }),
    ).toBe("video/webm");
    expect(danceCaptureSupportedMime(() => false)).toBeNull();
  });
  it("accepts 32 MB video, rejects empty/oversize/nonvideo files, and strips codecs", () => {
    expect(
      danceCaptureValidateFile({
        size: DANCE_CAPTURE_MAX_BYTES,
        type: "video/webm;codecs=vp8,opus",
      } as Blob),
    ).toBe("video/webm");
    expect(
      danceCaptureValidateFile({
        size: 5,
        type: "",
        name: "clip.MOV",
      } as Blob & { name: string }),
    ).toBe("video/quicktime");
    for (const file of [
      { size: 0, type: "video/mp4" },
      { size: DANCE_CAPTURE_MAX_BYTES + 1, type: "video/mp4" },
      { size: 2, type: "image/png" },
    ])
      expect(() => danceCaptureValidateFile(file as Blob)).toThrow();
  });
  it.each([
    [100, 0, 100],
    [8, 6, 20],
    [8, 100, 31],
    [0.05, 0, 31],
    [NaN, NaN, NaN],
    [8, -10, -1],
  ])(
    "clamps available length, start and duration: %s/%s/%s",
    (available, start, duration) => {
      const result = danceCaptureTrim(available, start, duration);
      expect(result.trimStart).toBeGreaterThanOrEqual(0);
      expect(result.duration).toBeGreaterThan(0);
      expect(result.duration).toBeLessThanOrEqual(31);
      expect(result.trimStart + result.duration).toBeLessThanOrEqual(
        result.total + 1e-8,
      );
    },
  );
  it("loads the exact eight packaged tracks and refuses duplicates/foreign paths", () => {
    const catalog = JSON.parse(
      readFileSync(
        new URL(
          "../client/public/dance-live/music/catalog.json",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    expect(danceCaptureCatalog(catalog)).toHaveLength(8);
    expect(() => danceCaptureCatalog({ tracks: [] })).toThrow();
    expect(() =>
      danceCaptureCatalog({
        tracks: [catalog.tracks[0], ...catalog.tracks.slice(0, 7)],
      }),
    ).toThrow();
    expect(() =>
      danceCaptureCatalog({
        tracks: catalog.tracks.map((track: Record<string, unknown>) => ({
          ...track,
          src: "https://example.com/music.mp3",
        })),
      }),
    ).toThrow();
  });
  it("uses only the current account's saved audience, safely defaulting Public", () => {
    const storage = {
      getItem: vi.fn((key) =>
        key === "facingface:dl:audience:7" ? "private" : null,
      ),
    };
    expect(danceCaptureAudienceKey(7)).toBe("facingface:dl:audience:7");
    expect(danceCaptureSavedAudience(storage, 7)).toBe("private");
    expect(danceCaptureSavedAudience(storage, 8)).toBe("public");
    expect(
      danceCaptureSavedAudience(
        {
          getItem: () => {
            throw new Error("blocked");
          },
        },
        7,
      ),
    ).toBe("public");
  });
  it("aborts the previous work and fences requests even when a transport ignores abort", () => {
    const gate = new DanceCaptureWorkGate();
    const first = gate.begin();
    const second = gate.begin();
    expect(first.signal.aborted).toBe(true);
    expect(first.current()).toBe(false);
    expect(second.current()).toBe(true);
    gate.cancel();
    expect(second.current()).toBe(false);
  });
  it("metadata probe releases its temporary object URL on completion and abort", async () => {
    const video = {
      duration: 12,
      onloadedmetadata: null as (() => void) | null,
      ondurationchange: null,
      onerror: null,
      removeAttribute: vi.fn(),
      load: vi.fn(),
      src: "",
      preload: "",
    };
    vi.stubGlobal("document", { createElement: () => video });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:probe");
    const revoke = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const first = danceCaptureProbe(
      new Blob(["video"]),
      new AbortController().signal,
    );
    video.onloadedmetadata?.();
    expect(await first).toBe(12);
    expect(revoke).toHaveBeenCalledWith("blob:probe");
    const controller = new AbortController();
    const second = danceCaptureProbe(new Blob(["video"]), controller.signal);
    controller.abort();
    expect(await second).toBeNull();
    expect(revoke).toHaveBeenCalledTimes(2);
    expect(video.load).toHaveBeenCalledTimes(2);
  });
  it("unknown/infinite metadata falls back after a bounded timeout", async () => {
    vi.useFakeTimers();
    const video = {
      duration: Infinity,
      onloadedmetadata: null as (() => void) | null,
      removeAttribute: vi.fn(),
      load: vi.fn(),
    };
    vi.stubGlobal("document", { createElement: () => video });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:probe");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const promise = danceCaptureProbe(
      new Blob(["video"]),
      new AbortController().signal,
    );
    video.onloadedmetadata?.();
    await vi.advanceTimersByTimeAsync(8000);
    expect(await promise).toBeNull();
  });
  it("aborts FileReader instead of sending a cancelled source", async () => {
    let reader: {
      abort: ReturnType<typeof vi.fn>;
      readAsDataURL: ReturnType<typeof vi.fn>;
    };
    vi.stubGlobal(
      "FileReader",
      class {
        abort = vi.fn();
        readAsDataURL = vi.fn();
        constructor() {
          reader = this;
        }
      },
    );
    const controller = new AbortController();
    const promise = danceCaptureReadBase64(
      new Blob(["video"]),
      controller.signal,
    );
    const expectation = expect(promise).rejects.toMatchObject({
      name: "AbortError",
    });
    controller.abort();
    await expectation;
    expect(reader!.abort).toHaveBeenCalledOnce();
  });
});
