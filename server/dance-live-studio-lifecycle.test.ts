import * as React from "react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Execute the actual component with a deterministic hook host. DOM/media/transport
// boundaries are synthetic; no browser, production API or new dependency is used.
const host = vi.hoisted(() => ({
  slots: [] as unknown[],
  cursor: 0,
  effectDeps: new Map<number, readonly unknown[] | undefined>(),
  effects: new Map<number, () => void | (() => void)>(),
  cleanups: new Map<number, () => void>(),
  prepare: vi.fn(),
  publish: vi.fn(),
  discard: vi.fn(),
  probe: vi.fn(),
  readBase64: vi.fn(),
}));
vi.mock("react", async (importOriginal) => {
  const original = await importOriginal<typeof import("react")>();
  return {
    ...original,
    useState: (initial: unknown) => {
      const index = host.cursor++;
      if (!(index in host.slots))
        host.slots[index] =
          typeof initial === "function"
            ? (initial as () => unknown)()
            : initial;
      return [
        host.slots[index],
        (next: unknown) => {
          host.slots[index] =
            typeof next === "function"
              ? (next as (value: unknown) => unknown)(host.slots[index])
              : next;
        },
      ];
    },
    useCallback: (
      callback: (...args: unknown[]) => unknown,
      deps: readonly unknown[],
    ) => {
      const index = host.cursor++;
      const previous = host.slots[index] as
        | { callback: typeof callback; deps: readonly unknown[] }
        | undefined;
      if (
        !previous ||
        deps.some((value, at) => !Object.is(value, previous.deps[at]))
      ) {
        host.slots[index] = { callback, deps };
      }
      return (host.slots[index] as { callback: typeof callback }).callback;
    },
    useRef: (initial: unknown) => {
      const index = host.cursor++;
      if (!(index in host.slots)) host.slots[index] = { current: initial };
      return host.slots[index];
    },
    useId: () => {
      host.cursor++;
      return "dance-test";
    },
    useEffect: (
      effect: () => void | (() => void),
      deps?: readonly unknown[],
    ) => {
      const index = host.cursor++;
      const old = host.effectDeps.get(index);
      if (
        !host.effectDeps.has(index) ||
        !deps ||
        !old ||
        deps.some((value, at) => !Object.is(value, old[at]))
      ) {
        host.effectDeps.set(index, deps);
        host.effects.set(index, effect);
      }
    },
  };
});
vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({
      client: {
        danceLive: {
          prepare: { mutate: host.prepare },
          publish: { mutate: host.publish },
          discard: { mutate: host.discard },
        },
      },
    }),
  },
}));
vi.mock("@/_core/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: 7 } }),
}));
vi.mock(
  "../client/src/components/danceLive/danceCapture",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("../client/src/components/danceLive/danceCapture")
    >()),
    danceCaptureProbe: host.probe,
    danceCaptureReadBase64: host.readBase64,
  }),
);
import DanceStudio from "../client/src/components/danceLive/DanceStudio";

type Node = React.ReactElement<Record<string, unknown>>;
let tree: Node;
let events: EventTarget;
let storage: {
  getItem: ReturnType<typeof vi.fn>;
  setItem: ReturnType<typeof vi.fn>;
};
let revoked: ReturnType<typeof vi.spyOn>;
let onPublished: ReturnType<typeof vi.fn>;
function render() {
  host.cursor = 0;
  tree = DanceStudio({ onPublished }) as Node;
  const effects = [...host.effects];
  host.effects.clear();
  for (const [index, effect] of effects) {
    host.cleanups.get(index)?.();
    const cleanup = effect();
    if (cleanup) host.cleanups.set(index, cleanup);
  }
  return tree;
}
function unmount() {
  for (const cleanup of host.cleanups.values()) cleanup();
  host.cleanups.clear();
}
function nodes(value?: unknown): Node[] {
  if (arguments.length === 0) value = tree;
  if (Array.isArray(value)) return value.flatMap((item) => nodes(item));
  if (!React.isValidElement<Record<string, unknown>>(value)) return [];
  return [value, ...nodes(value.props.children)];
}
function text(value: unknown): string {
  if (Array.isArray(value)) return value.map(text).join("");
  if (React.isValidElement<Record<string, unknown>>(value))
    return text(value.props.children);
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : "";
}
function button(label: string) {
  const node = nodes().find(
    (item) =>
      text(item.props.children) === label &&
      typeof item.props.onClick === "function",
  );
  if (!node) throw new Error(`Missing button: ${label}`);
  return node;
}
function field(suffix: string) {
  const node = nodes().find((item) => item.props.id === `dance-test-${suffix}`);
  if (!node) throw new Error(`Missing field: ${suffix}`);
  return node;
}
function click(label: string) {
  const node = button(label);
  expect(node.props.disabled).not.toBe(true);
  (node.props.onClick as () => unknown)();
}
function change(suffix: string, value: string) {
  (field(suffix).props.onChange as (event: unknown) => void)({
    target: { value },
  });
  render();
}
function checkbox(label: string, checked: boolean) {
  const node = nodes().find(
    (item) =>
      item.type === "label" && text(item.props.children).includes(label),
  );
  const input = nodes(node?.props.children).find(
    (item) => item.type === "input",
  );
  if (!input) throw new Error(`Missing checkbox: ${label}`);
  (input.props.onChange as (event: unknown) => void)({ target: { checked } });
  render();
}
async function flush() {
  for (let index = 0; index < 8; index++) await Promise.resolve();
  render();
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
const clip = {
  clipId: 42,
  videoUrl: "/api/dance-live/media/42/video",
  thumbnailUrl: "/api/dance-live/media/42/thumbnail",
  duration: 12,
  status: "draft",
};
async function upload() {
  const file = Object.assign(
    new Blob(["synthetic video"], { type: "video/mp4" }),
    { name: "dance.mp4" },
  );
  (field("upload").props.onChange as (event: unknown) => void)({
    target: { files: [file] },
  });
  await flush();
}
async function exportClip() {
  await upload();
  click("Prepare preview");
  await flush();
}
function playable() {
  const video = nodes().find(
    (item) => item.type === "video" && item.props.src === clip.videoUrl,
  );
  if (!video) throw new Error("No exported player");
  (video.props.onLoadedData as () => void)();
  render();
}
class Recorder {
  static isTypeSupported = () => true;
  state = "inactive";
  mimeType = "video/mp4";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
  }
}
beforeEach(() => {
  host.slots = [];
  host.cursor = 0;
  host.effectDeps.clear();
  host.effects.clear();
  host.cleanups.clear();
  host.prepare.mockReset().mockResolvedValue(clip);
  host.publish.mockReset().mockResolvedValue({ ...clip, status: "pending" });
  host.discard.mockReset().mockResolvedValue({ success: true });
  host.probe.mockReset().mockResolvedValue(12);
  host.readBase64.mockReset().mockResolvedValue("c3ludGhldGlj");
  storage = { getItem: vi.fn(() => null), setItem: vi.fn() };
  events = new EventTarget();
  onPublished = vi.fn();
  vi.stubGlobal("React", React);
  vi.stubGlobal("window", Object.assign(events, { localStorage: storage }));
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("MediaRecorder", Recorder);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () =>
        JSON.parse(
          readFileSync(
            new URL(
              "../client/public/dance-live/music/catalog.json",
              import.meta.url,
            ),
            "utf8",
          ),
        ),
    })),
  );
  let count = 0;
  vi.spyOn(URL, "createObjectURL").mockImplementation(
    () => `blob:synthetic-${++count}`,
  );
  revoked = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  render();
  render();
});
afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Actual DanceStudio lifecycle and explicit publication probe", () => {
  it("loads catalog only on mount and offers all eight songs in one dropdown without eager audio", async () => {
    await flush();
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledWith(
      "/dance-live/music/catalog.json",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(
      nodes(field("music").props.children).filter(
        (node) => node.type === "option",
      ),
    ).toHaveLength(9);
    expect(
      nodes().filter((node) =>
        String(node.props["aria-label"] ?? "").startsWith("Sample "),
      ),
    ).toHaveLength(0);
    expect(nodes().filter((node) => node.type === "audio")).toHaveLength(0);
    change("music", "dl-ne-01");
    expect(nodes().filter((node) => node.type === "audio")).toHaveLength(1);
    expect(nodes().find((node) => node.type === "audio")?.props.preload).toBe(
      "none",
    );
    expect(
      nodes().find((node) => node.type === "audio")?.props.autoPlay,
    ).toBeUndefined();
    expect(
      nodes().find((node) => node.type === "audio")?.props["aria-label"],
    ).toBe("Audio sample of Nachau Sathi");
    expect(host.publish).not.toHaveBeenCalled();
  });
  it("pauses the selected song before changing tracks and removes the player for No added music", async () => {
    await flush();
    change("music", "dl-ne-01");
    const audio = nodes().find((node) => node.type === "audio")!;
    const pause = vi.fn();
    (audio.props.ref as { current: unknown }).current = { pause };
    change("music", "dl-en-01");
    expect(pause).toHaveBeenCalled();
    expect(
      nodes().find((node) => node.type === "audio")?.props["aria-label"],
    ).toBe("Audio sample of Move Together");
    change("music", "");
    expect(nodes().filter((node) => node.type === "audio")).toHaveLength(0);
    expect(field("music").props.value).toBe("");
  });
  it("shows recording notice first and cancel never requests camera or microphone", async () => {
    const request = vi.fn();
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: request } });
    click("Record with camera");
    render();
    expect(text(tree)).toContain("Before you record");
    expect(text(tree)).toContain(
      "Recording stops automatically after 31 seconds",
    );
    expect(text(tree)).toContain("Nothing is posted automatically");
    expect(request).not.toHaveBeenCalled();
    click("Cancel");
    render();
    expect(text(tree)).not.toContain("Before you record");
    expect(request).not.toHaveBeenCalled();
  });
  it("dismissing the notice preserves an existing exported draft and publication acknowledgement", async () => {
    await upload();
    checkbox("I have reviewed", true);
    click("Prepare preview");
    await flush();
    playable();
    click("Record with camera");
    render();
    const dialog = nodes().find(
      (node) =>
        node.props.open === true &&
        typeof node.props.onOpenChange === "function",
    )!;
    (dialog.props.onOpenChange as (open: boolean) => void)(false);
    render();
    expect(host.discard).not.toHaveBeenCalled();
    expect(button("Publish").props.disabled).toBe(false);
    expect(nodes().find((node) => node.type === "video")?.props.src).toBe(
      clip.videoUrl,
    );
  });
  it("requires explicit Start recording and ignores repeated activation while permission is pending", async () => {
    const permission = deferred<MediaStream>();
    const request = vi.fn(() => permission.promise);
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: request } });
    click("Record with camera");
    render();
    const start = button("Start recording").props.onClick as () => void;
    start();
    start();
    render();
    expect(request).toHaveBeenCalledOnce();
    expect(text(tree)).not.toContain("Before you record");
    expect(text(tree)).toContain(
      "Waiting for camera and microphone permission",
    );
    const stop = vi.fn();
    unmount();
    permission.resolve({
      getTracks: () => [{ stop }, { stop }],
    } as unknown as MediaStream);
    await flush();
    expect(stop).toHaveBeenCalledTimes(2);
  });
  it("uploads and prepares the typed trim/effect/music/audio payload, not CSS-only export", async () => {
    await upload();
    change("effect", "mirror");
    change("music", "dl-ne-02");
    change("original-volume", "0.5");
    change("music-volume", "0.25");
    change("start", "2");
    change("duration", "6");
    click("Prepare preview");
    await flush();
    expect(host.prepare).toHaveBeenCalledWith({
      videoBase64: "c3ludGhldGlj",
      mimeType: "video/mp4",
      trimStart: 2,
      duration: 6,
      effect: "mirror",
      musicId: "dl-ne-02",
      originalVolume: 0.5,
      musicVolume: 0.25,
    });
    const video = nodes().find((node) => node.type === "video");
    expect(video?.props.src).toBe(clip.videoUrl);
    expect(video?.props.style).toBeUndefined();
    expect(video?.props.controls).toBe(true);
    expect(host.publish).not.toHaveBeenCalled();
    expect(button("Publish").props.disabled).toBe(true);
  });
  it("keeps one attached camera stream across recording timer renders and clears it on cancel", async () => {
    vi.useFakeTimers();
    try {
      const permission = deferred<MediaStream>();
      const stop = vi.fn();
      const stream = {
        getTracks: () => [{ stop }, { stop }],
      } as unknown as MediaStream;
      vi.stubGlobal("navigator", {
        mediaDevices: { getUserMedia: vi.fn(() => permission.promise) },
      });
      click("Record with camera");
      render();
      click("Start recording");
      render();
      let current: MediaStream | null = null;
      const assigned = vi.fn();
      const video = {
        get srcObject() {
          return current;
        },
        set srcObject(value: MediaStream | null) {
          assigned(value);
          current = value;
        },
      } as unknown as HTMLVideoElement;
      const preview = () =>
        nodes().find(
          (node) => node.props["aria-label"] === "Live camera preview",
        )!;
      const bind = preview().props.ref as (
        node: HTMLVideoElement | null,
      ) => void;
      bind(video);
      expect(assigned).not.toHaveBeenCalled();
      permission.resolve(stream);
      await flush();
      for (let index = 0; index < 12; index++) {
        await vi.advanceTimersByTimeAsync(200);
        render();
        expect(preview().props.ref).toBe(bind);
        expect(video.srcObject).toBe(stream);
      }
      expect(assigned).toHaveBeenCalledOnce();
      expect(assigned).toHaveBeenCalledWith(stream);
      expect(preview().props.className).toContain("h-[min(56dvh,420px)]");
      expect(text(tree)).toMatch(/\d{2}\.\d \/ 31 seconds/);
      expect(
        nodes().find((node) => node.props.role === "timer")?.props.className,
      ).toContain("tabular-nums");
      click("Cancel");
      render();
      expect(video.srcObject).toBeNull();
      expect(stop).toHaveBeenCalledTimes(2);
      expect(assigned.mock.calls).toEqual([[stream], [null]]);
    } finally {
      vi.useRealTimers();
    }
  });
  it("explicit Publish requires acknowledgment and playable export, and Feed stays false", async () => {
    await upload();
    change("caption", "A joyful dance");
    checkbox("I have reviewed", true);
    click("Prepare preview");
    await flush();
    expect(button("Publish").props.disabled).toBe(true);
    playable();
    expect(button("Publish").props.disabled).toBe(false);
    click("Publish");
    await flush();
    expect(host.publish).toHaveBeenCalledOnce();
    expect(host.publish).toHaveBeenCalledWith({
      clipId: 42,
      caption: "A joyful dance",
      audience: "public",
      shareToFeed: false,
    });
    expect(text(tree)).toContain(
      "pending family-friendly administrator review",
    );
    expect(onPublished).toHaveBeenCalledOnce();
    expect(host.discard).not.toHaveBeenCalled();
  });
  it.each([
    "effect",
    "caption",
    "audience",
    "original-volume",
    "music-volume",
    "start",
    "duration",
    "music",
  ])(
    "any %s edit invalidates and best-effort discards the exported draft",
    async (suffix) => {
      await exportClip();
      const values: Record<string, string> = {
        effect: "warm",
        caption: "New caption",
        audience: "private",
        "original-volume": "0.2",
        "music-volume": "0.2",
        start: "1",
        duration: "5",
        music: "dl-en-01",
      };
      change(suffix, values[suffix]);
      expect(host.discard).toHaveBeenCalledWith({ clipId: 42 });
      expect(button("Publish").props.disabled).toBe(true);
      expect(nodes().find((node) => node.type === "video")?.props.src).toMatch(
        /^blob:/,
      );
    },
  );
  it.each(["Also post to my Feed", "I have reviewed"])(
    "a %s input change also invalidates the draft",
    async (label) => {
      await exportClip();
      checkbox(label, true);
      expect(host.discard).toHaveBeenCalledWith({ clipId: 42 });
      expect(button("Publish").props.disabled).toBe(true);
    },
  );
  it("cancel during slow preparation discards the late result and cannot resurrect preview", async () => {
    const slow = deferred<typeof clip>();
    host.prepare.mockReturnValue(slow.promise);
    await upload();
    click("Prepare preview");
    await flush();
    click("Cancel");
    render();
    slow.resolve(clip);
    await flush();
    expect(host.discard).toHaveBeenCalledWith({ clipId: 42 });
    expect(nodes().filter((node) => node.type === "video")).toHaveLength(0);
    expect(text(tree)).toContain("Choose a video");
    expect(revoked).toHaveBeenCalled();
  });
  it("unmount during slow preparation discards an eventual owner-only draft", async () => {
    const slow = deferred<typeof clip>();
    host.prepare.mockReturnValue(slow.promise);
    await upload();
    click("Prepare preview");
    await flush();
    unmount();
    slow.resolve(clip);
    await flush();
    expect(host.discard).toHaveBeenCalledWith({ clipId: 42 });
    expect(host.publish).not.toHaveBeenCalled();
    expect(revoked).toHaveBeenCalled();
  });
  it("pagehide discards prepared output and revokes local source URLs", async () => {
    await exportClip();
    events.dispatchEvent(new Event("pagehide"));
    render();
    expect(host.discard).toHaveBeenCalledWith({ clipId: 42 });
    expect(revoked).toHaveBeenCalled();
    expect(nodes().filter((node) => node.type === "video")).toHaveLength(0);
  });
  it("a cancelled metadata failure cannot erase a newer upload or show a stale error", async () => {
    const first = deferred<number | null>();
    host.probe.mockReturnValueOnce(first.promise);
    const original = Object.assign(
      new Blob(["old video"], { type: "video/mp4" }),
      { name: "old.mp4" },
    );
    (field("upload").props.onChange as (event: unknown) => void)({
      target: { files: [original] },
    });
    render();
    click("Cancel");
    render();
    await upload();
    const currentUrl = nodes().find((node) => node.type === "video")?.props.src;
    first.reject(new DOMException("Metadata cancelled", "AbortError"));
    await flush();
    expect(nodes().find((node) => node.type === "video")?.props.src).toBe(
      currentUrl,
    );
    expect(text(tree)).not.toContain("Metadata cancelled");
    expect(button("Prepare preview").props.disabled).toBe(false);
  });
  it("late camera permission after unmount stops camera and microphone without recording", async () => {
    const permission = deferred<MediaStream>();
    const stopVideo = vi.fn();
    const stopAudio = vi.fn();
    vi.stubGlobal("navigator", {
      mediaDevices: { getUserMedia: vi.fn(() => permission.promise) },
    });
    click("Record with camera");
    render();
    click("Start recording");
    render();
    unmount();
    permission.resolve({
      getTracks: () => [{ stop: stopVideo }, { stop: stopAudio }],
    } as unknown as MediaStream);
    await flush();
    expect(stopVideo).toHaveBeenCalledOnce();
    expect(stopAudio).toHaveBeenCalledOnce();
    expect(host.prepare).not.toHaveBeenCalled();
  });
  it("late camera permission after pagehide also stops all tracks", async () => {
    const permission = deferred<MediaStream>();
    const stop = vi.fn();
    vi.stubGlobal("navigator", {
      mediaDevices: { getUserMedia: vi.fn(() => permission.promise) },
    });
    click("Record with camera");
    render();
    click("Start recording");
    render();
    events.dispatchEvent(new Event("pagehide"));
    permission.resolve({
      getTracks: () => [{ stop }, { stop }],
    } as unknown as MediaStream);
    await flush();
    expect(stop).toHaveBeenCalledTimes(2);
  });
  it("retains explicit Publish for an identical retry and never discards an in-flight submission on leave", async () => {
    await upload();
    checkbox("I have reviewed", true);
    click("Prepare preview");
    await flush();
    playable();
    const pending = deferred<typeof clip>();
    host.publish.mockReturnValue(pending.promise);
    click("Publish");
    render();
    unmount();
    pending.resolve(clip);
    await flush();
    expect(host.discard).not.toHaveBeenCalled();
    expect(host.publish).toHaveBeenCalledOnce();
    expect(onPublished).not.toHaveBeenCalled();
  });
  it("publish failure keeps the exported preview and acknowledgment for explicit retry", async () => {
    await upload();
    checkbox("I have reviewed", true);
    click("Prepare preview");
    await flush();
    playable();
    host.publish.mockRejectedValueOnce(new Error("Offline"));
    click("Publish");
    await flush();
    expect(text(tree)).toContain("Offline");
    expect(button("Publish").props.disabled).toBe(false);
    click("Publish");
    await flush();
    expect(host.publish).toHaveBeenCalledTimes(2);
  });
  it("resets rule acknowledgement when replacing the video source", async () => {
    await upload();
    checkbox("I have reviewed", true);
    await upload();
    click("Prepare preview");
    await flush();
    playable();
    expect(button("Publish").props.disabled).toBe(true);
  });
  it("old exported-player events cannot enable Publish or show stale playback errors", async () => {
    await upload();
    checkbox("I have reviewed", true);
    click("Prepare preview");
    await flush();
    const old = nodes().find((node) => node.type === "video")!;
    change("effect", "warm");
    host.prepare.mockResolvedValueOnce({
      ...clip,
      clipId: 43,
      videoUrl: "/api/dance-live/media/43/video",
    });
    click("Prepare preview");
    await flush();
    (old.props.onLoadedData as () => void)();
    (old.props.onError as () => void)();
    render();
    expect(button("Publish").props.disabled).toBe(true);
    expect(text(tree)).not.toContain("The exported video could not play");
  });
  it("a parent refresh failure never turns a successful Publish into a retry", async () => {
    await upload();
    checkbox("I have reviewed", true);
    click("Prepare preview");
    await flush();
    playable();
    onPublished.mockImplementationOnce(() => {
      throw new Error("Refresh failed");
    });
    click("Publish");
    await flush();
    expect(text(tree)).toContain("Submitted for review");
    expect(text(tree)).not.toContain("Refresh failed");
    expect(host.publish).toHaveBeenCalledOnce();
  });
  it("loads and saves privacy under the account-scoped shared D&L key", async () => {
    storage.getItem.mockReturnValue("private");
    host.effectDeps.clear();
    render();
    render();
    expect(field("audience").props.value).toBe("private");
    change("audience", "public");
    expect(storage.setItem).toHaveBeenCalledWith(
      "facingface:dl:audience:7",
      "public",
    );
  });
});
