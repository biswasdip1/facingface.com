import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import ffmpegStatic from "ffmpeg-static";
import {
  DANCE_LIVE_MAX_INPUT_BYTES,
  DANCE_LIVE_MUSIC,
  type DanceLivePrepareInput,
} from "../shared/danceLive";
import {
  activeDanceLiveRenders,
  danceLiveMusicFile,
  decodeVideoBase64,
  inspectDecodedVideo,
  prepareDanceMedia,
  prepareInputSchema,
  runDanceFfmpeg,
} from "./danceLive/processing";
import { clipMediaPaths, danceLiveStorageRoot } from "./danceLive/storage";

const executable = !!ffmpegStatic;
const suite = executable ? describe : describe.skip;
let temp: string, source: string, base64: string;
const originalStorage = process.env.DANCE_LIVE_STORAGE_PATH,
  originalMedia = process.env.MEDIA_STORAGE_PATH;
function input(
  overrides: Partial<DanceLivePrepareInput> = {},
): DanceLivePrepareInput {
  return {
    videoBase64: base64,
    mimeType: "video/mp4",
    trimStart: 0.2,
    duration: 1.2,
    effect: "none",
    musicId: null,
    originalVolume: 1,
    musicVolume: 0.5,
    ...overrides,
  };
}
function rgb(filename: string): Buffer {
  return execFileSync(
    ffmpegStatic!,
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      filename,
      "-frames:v",
      "1",
      "-vf",
      "scale=4:2",
      "-pix_fmt",
      "rgb24",
      "-f",
      "rawvideo",
      "pipe:1",
    ],
    { maxBuffer: 1024 * 1024 },
  );
}
function audioRms(filename: string): number {
  const raw = execFileSync(
    ffmpegStatic!,
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      filename,
      "-vn",
      "-ac",
      "1",
      "-ar",
      "8000",
      "-f",
      "f32le",
      "pipe:1",
    ],
    { maxBuffer: 1024 * 1024 },
  );
  let sum = 0;
  for (let n = 0; n < raw.length; n += 4) sum += raw.readFloatLE(n) ** 2;
  return Math.sqrt(sum / (raw.length / 4));
}

suite(
  "D&L backend real bundled ffmpeg transforms (no database/provider)",
  () => {
    beforeAll(async () => {
      temp = await mkdtemp(path.join(os.tmpdir(), "dance-backend-real-"));
      process.env.DANCE_LIVE_STORAGE_PATH = path.join(temp, "private");
      process.env.MEDIA_STORAGE_PATH = path.join(temp, "public");
      source = path.join(temp, "fixture.mp4");
      await runDanceFfmpeg([
        "-f",
        "lavfi",
        "-i",
        "color=c=red:size=960x540:rate=30:duration=3",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=440:sample_rate=44100:duration=3",
        "-vf",
        "drawbox=x=480:y=0:w=480:h=540:color=blue:t=fill",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-shortest",
        source,
      ]);
      base64 = (await readFile(source)).toString("base64");
    }, 30_000);
    afterAll(async () => {
      if (originalStorage === undefined)
        delete process.env.DANCE_LIVE_STORAGE_PATH;
      else process.env.DANCE_LIVE_STORAGE_PATH = originalStorage;
      if (originalMedia === undefined) delete process.env.MEDIA_STORAGE_PATH;
      else process.env.MEDIA_STORAGE_PATH = originalMedia;
      if (temp) await rm(temp, { recursive: true, force: true });
    });
    it("decodes actual input and returns h264/aac MP4 <=720w and a result-derived thumbnail", async () => {
      const decoded = await inspectDecodedVideo(source);
      expect(decoded.duration).toBeGreaterThan(2.8);
      expect(decoded.hasAudio).toBe(true);
      const result = await prepareDanceMedia(input());
      const files = clipMediaPaths(result.fileKey);
      const finished = await inspectDecodedVideo(files.video, 31);
      expect(finished.width).toBe(720);
      expect(finished.duration).toBeGreaterThan(1);
      expect(finished.duration).toBeLessThanOrEqual(1.3);
      expect(result.duration).toBe(finished.duration);
      expect(result.bytes).toBeLessThanOrEqual(12 * 1024 * 1024);
      expect((await stat(files.thumbnail)).size).toBeGreaterThan(100);
      const header = await runDanceFfmpeg([
        "-i",
        files.video,
        "-frames:v",
        "1",
        "-f",
        "null",
        "-",
      ]);
      expect(header.stderr).toMatch(/Video: h264/);
      expect(header.stderr).toMatch(/Audio: aac/);
      expect(
        (await readdir(danceLiveStorageRoot())).some((name) =>
          name.startsWith(".render-"),
        ),
      ).toBe(false);
      expect(await readdir(files.directory)).toEqual(
        expect.arrayContaining(["video.mp4", "thumbnail.jpg"]),
      );
      expect(await readdir(files.directory)).toHaveLength(2);
    }, 30_000);
    it("renders mirror into final pixels, rather than CSS", async () => {
      const normal = await prepareDanceMedia(input()),
        mirrored = await prepareDanceMedia(input({ effect: "mirror" }));
      const a = rgb(clipMediaPaths(normal.fileKey).video),
        b = rgb(clipMediaPaths(mirrored.fileKey).video);
      expect(a[0]).toBeGreaterThan(a[2] + 100);
      expect(b[2]).toBeGreaterThan(b[0] + 100);
    }, 30_000);
    it("renders mono, warm and vivid into encoded pixels", async () => {
      const normal = rgb(
        clipMediaPaths((await prepareDanceMedia(input())).fileKey).video,
      );
      for (const effect of ["mono", "warm", "vivid"] as const) {
        const pixels = rgb(
          clipMediaPaths((await prepareDanceMedia(input({ effect }))).fileKey)
            .video,
        );
        expect(pixels.equals(normal)).toBe(false);
        if (effect === "mono") {
          expect(Math.abs(pixels[0] - pixels[1])).toBeLessThan(5);
          expect(Math.abs(pixels[1] - pixels[2])).toBeLessThan(5);
        }
      }
    }, 60_000);
    it("mixes a supplied original local track and honors both mute volumes", async () => {
      const muted = await prepareDanceMedia(
        input({ originalVolume: 0, musicVolume: 0, musicId: "dl-en-01" }),
      );
      const music = await prepareDanceMedia(
        input({ originalVolume: 0, musicVolume: 0.7, musicId: "dl-en-01" }),
      );
      expect(audioRms(clipMediaPaths(muted.fileKey).video)).toBeLessThan(
        0.0001,
      );
      expect(audioRms(clipMediaPaths(music.fileKey).video)).toBeGreaterThan(
        0.001,
      );
      for (const track of DANCE_LIVE_MUSIC)
        expect(path.basename(await danceLiveMusicFile(track.id))).toBe(
          track.file,
        );
    }, 40_000);
    it("supports a video without source audio and supplies a browser-friendly silent AAC track", async () => {
      const silent = path.join(temp, "silent.mp4");
      await runDanceFfmpeg([
        "-f",
        "lavfi",
        "-i",
        "color=c=green:size=80x60:rate=30:duration=2",
        "-an",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        silent,
      ]);
      const result = await prepareDanceMedia(
        input({
          videoBase64: (await readFile(silent)).toString("base64"),
          trimStart: 0,
          duration: 1,
        }),
      );
      expect(
        (await inspectDecodedVideo(clipMediaPaths(result.fileKey).video, 31))
          .hasAudio,
      ).toBe(true);
    }, 30_000);
    it("rejects decoded source over 120 seconds and invalid trims, cleaning temporary source files", async () => {
      const long = path.join(temp, "long.mp4");
      await runDanceFfmpeg([
        "-f",
        "lavfi",
        "-i",
        "color=c=blue:size=32x32:rate=10:duration=120.5",
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-pix_fmt",
        "yuv420p",
        long,
      ]);
      await expect(
        prepareDanceMedia(
          input({ videoBase64: (await readFile(long)).toString("base64") }),
        ),
      ).rejects.toThrow(/120 seconds/);
      await expect(
        prepareDanceMedia(input({ trimStart: 4, duration: 1 })),
      ).rejects.toThrow(/Trim/);
      await expect(
        prepareDanceMedia(
          input({ videoBase64: Buffer.from("not a video").toString("base64") }),
        ),
      ).rejects.toThrow(/decoded/);
      expect(
        (await readdir(danceLiveStorageRoot())).filter((name) =>
          name.startsWith(".render-"),
        ),
      ).toEqual([]);
    }, 40_000);
    it("clamps a 31-second camera wall-time request to a real 30.5-second decoded recording", async () => {
      const camera = path.join(temp, "camera-30_5.mp4");
      await runDanceFfmpeg([
        "-f",
        "lavfi",
        "-i",
        "color=c=green:size=32x32:rate=30:duration=30.5",
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-pix_fmt",
        "yuv420p",
        camera,
      ]);
      const result = await prepareDanceMedia(
        input({
          videoBase64: (await readFile(camera)).toString("base64"),
          trimStart: 0,
          duration: 31,
        }),
      );
      expect(result.duration).toBeGreaterThan(30.3);
      expect(result.duration).toBeLessThanOrEqual(30.55);
      expect(result.duration).toBeLessThanOrEqual(31);
    }, 30_000);
    it("exports and revalidates an actual requested 31-second clip below the hard boundary", async () => {
      const long = path.join(temp, "thirty-one.mp4");
      await runDanceFfmpeg([
        "-f",
        "lavfi",
        "-i",
        "color=c=green:size=32x32:rate=30:duration=31",
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-pix_fmt",
        "yuv420p",
        long,
      ]);
      const result = await prepareDanceMedia(
        input({
          videoBase64: (await readFile(long)).toString("base64"),
          trimStart: 0,
          duration: 31,
          musicId: "dl-ne-01",
        }),
      );
      expect(result.duration).toBeGreaterThan(30.8);
      expect(result.duration).toBeLessThanOrEqual(31);
    }, 45_000);
    it("bounds render concurrency and kills timed out processors", async () => {
      const a = prepareDanceMedia(input()),
        b = prepareDanceMedia(input());
      await expect(prepareDanceMedia(input())).rejects.toMatchObject({
        code: "TOO_MANY_REQUESTS",
      });
      await Promise.all([a, b]);
      expect(activeDanceLiveRenders()).toBe(0);
      await expect(
        runDanceFfmpeg(
          [
            "-f",
            "lavfi",
            "-i",
            "testsrc=size=16x16:rate=30",
            "-f",
            "null",
            "-",
          ],
          80,
        ),
      ).rejects.toMatchObject({ code: "TIMEOUT" });
    }, 30_000);
  },
);

describe("D&L backend strict input limits", () => {
  it("rejects oversized, malformed and mismatched data URLs", () => {
    expect(() => decodeVideoBase64("AAAA!!!!", "video/mp4")).toThrow();
    expect(() =>
      decodeVideoBase64("data:video/webm;base64,AAAA", "video/mp4"),
    ).toThrow();
    expect(() =>
      decodeVideoBase64(
        "A".repeat(Math.ceil(DANCE_LIVE_MAX_INPUT_BYTES / 3) * 4 + 4),
        "video/mp4",
      ),
    ).toThrow();
  });
  it("rejects unknown effect/music, nonfinite parameters, extra fields and duration above 31", () => {
    for (const bad of [
      { effect: "evil" },
      { musicId: "../remote" },
      { duration: 31.01 },
      { trimStart: -1 },
      { originalVolume: 1.1 },
      { musicVolume: NaN },
      { sourceUrl: "https://example.test" },
    ])
      expect(prepareInputSchema.safeParse(input(bad as any)).success).toBe(
        false,
      );
  });
});
