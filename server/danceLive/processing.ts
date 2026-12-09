import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  access,
  chmod,
  mkdir,
  mkdtemp,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import ffmpegStatic from "ffmpeg-static";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  DANCE_LIVE_EFFECTS,
  DANCE_LIVE_MAX_DURATION,
  DANCE_LIVE_MAX_INPUT_BYTES,
  DANCE_LIVE_MAX_OUTPUT_BYTES,
  DANCE_LIVE_MAX_SOURCE_DURATION,
  DANCE_LIVE_MIME_TYPES,
  DANCE_LIVE_MUSIC,
  DANCE_LIVE_MUSIC_IDS,
  type DanceLivePrepareInput,
  type DanceLiveMusicId,
} from "../../shared/danceLive";
import { clipMediaPaths, ensurePrivateStorage } from "./storage";

export const prepareInputSchema = z
  .object({
    videoBase64: z
      .string()
      .min(4)
      .max(Math.ceil(DANCE_LIVE_MAX_INPUT_BYTES / 3) * 4 + 100),
    mimeType: z.enum(DANCE_LIVE_MIME_TYPES),
    trimStart: z.number().finite().min(0).lt(DANCE_LIVE_MAX_SOURCE_DURATION),
    duration: z.number().finite().min(0.1).max(DANCE_LIVE_MAX_DURATION),
    effect: z.enum(DANCE_LIVE_EFFECTS),
    musicId: z.enum(DANCE_LIVE_MUSIC_IDS).nullable(),
    originalVolume: z.number().finite().min(0).max(1),
    musicVolume: z.number().finite().min(0).max(1),
  })
  .strict();

export function decodeVideoBase64(input: string, mimeType: string): Buffer {
  let encoded = input;
  if (input.startsWith("data:")) {
    const match = /^data:([^;,]+);base64,([\s\S]+)$/.exec(input);
    if (!match || match[1] !== mimeType)
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Video data URL must match the selected MIME type.",
      });
    encoded = match[2];
  }
  if (
    encoded.length > Math.ceil(DANCE_LIVE_MAX_INPUT_BYTES / 3) * 4 ||
    encoded.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)
  )
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Invalid or oversized video base64.",
    });
  const result = Buffer.from(encoded, "base64");
  if (
    !result.length ||
    result.length > DANCE_LIVE_MAX_INPUT_BYTES ||
    result.toString("base64") !== encoded
  )
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Invalid or oversized video data.",
    });
  return result;
}

let activeRenders = 0;
export function activeDanceLiveRenders(): number {
  return activeRenders;
}
const baseArgs = [
  "-hide_banner",
  "-nostdin",
  "-y",
  "-threads",
  "2",
  "-filter_threads",
  "1",
  "-filter_complex_threads",
  "1",
];
const safeInputArgs = [
  "-protocol_whitelist",
  "file,pipe",
  "-format_whitelist",
  "mov,matroska,webm,ogg",
  "-err_detect",
  "explode",
];
export interface FfmpegResult {
  stderr: string;
  stdout: string;
  duration: number;
  frames: number;
}
export async function runDanceFfmpeg(
  args: string[],
  timeoutMs = 45_000,
): Promise<FfmpegResult> {
  if (!ffmpegStatic)
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Video processing is unavailable.",
    });
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegStatic!, [...baseArgs, ...args], {
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
    });
    let stderr = "",
      stdout = "",
      timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.stdout.on("data", (data) => {
      stdout = (stdout + String(data)).slice(-128_000);
    });
    child.stderr.on("data", (data) => {
      stderr = (stderr + String(data)).slice(-64_000);
    });
    child.on("error", () => {
      clearTimeout(timer);
      reject(
        new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Video processor could not start.",
        }),
      );
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (timedOut)
        return reject(
          new TRPCError({
            code: "TIMEOUT",
            message: "Video processing timed out. Try a smaller video.",
          }),
        );
      if (code !== 0)
        return reject(
          new TRPCError({
            code: "BAD_REQUEST",
            message:
              "Video could not be decoded or rendered. Use a valid MP4 or WebM video.",
          }),
        );
      const times = [...stdout.matchAll(/^out_time_us=(\d+)$/gm)].map(
        (m) => Number(m[1]) / 1_000_000,
      );
      const frames = [...stdout.matchAll(/^frame=(\d+)$/gm)].map((m) =>
        Number(m[1]),
      );
      resolve({
        stderr,
        stdout,
        duration: Math.max(0, ...times),
        frames: Math.max(0, ...frames),
      });
    });
  });
}

/** Decode actual frames/audio; container or client duration alone is never trusted. */
export async function inspectDecodedVideo(
  filename: string,
  maxDuration = DANCE_LIVE_MAX_SOURCE_DURATION,
  timeoutMs = 30_000,
): Promise<{
  duration: number;
  hasAudio: boolean;
  width: number;
  height: number;
}> {
  const probe = await runDanceFfmpeg(
    [
      ...safeInputArgs,
      "-i",
      filename,
      "-map",
      "0:v:0",
      "-frames:v",
      "1",
      "-vf",
      "scale=2:2",
      "-an",
      "-f",
      "null",
      "-",
    ],
    Math.min(timeoutMs, 15_000),
  );
  const videoLine = probe.stderr
    .split("\n")
    .find((line) => /Stream #0.*Video:/.test(line));
  const dimensions = videoLine?.match(/\b(\d{2,5})x(\d{2,5})\b/);
  if (!dimensions)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "A decodable video track is required.",
    });
  const width = Number(dimensions[1]),
    height = Number(dimensions[2]);
  if (width > 4096 || height > 4096)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Video dimensions must not exceed 4096 pixels.",
    });
  const result = await runDanceFfmpeg(
    [
      ...safeInputArgs,
      "-xerror",
      "-i",
      filename,
      "-map",
      "0:v:0",
      "-map",
      "0:a:0?",
      "-vf",
      "scale=2:2",
      "-t",
      String(maxDuration + 0.2),
      "-progress",
      "pipe:1",
      "-nostats",
      "-f",
      "null",
      "-",
    ],
    timeoutMs,
  );
  if (
    !result.frames ||
    !Number.isFinite(result.duration) ||
    result.duration <= 0
  )
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Empty or invalid video.",
    });
  if (result.duration > maxDuration + 0.001)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Decoded video exceeds ${maxDuration} seconds.`,
    });
  // Frames at a nonzero initial timestamp cannot bypass the duration limit.
  const declared = probe.stderr.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (
    declared &&
    Number(declared[1]) * 3600 +
      Number(declared[2]) * 60 +
      Number(declared[3]) >
      maxDuration + 0.05
  )
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Video exceeds ${maxDuration} seconds.`,
    });
  return {
    duration: result.duration,
    hasAudio: /Stream #0.*Audio:/.test(probe.stderr),
    width,
    height,
  };
}

const effectFilters = {
  none: "",
  warm: ",colorbalance=rs=0.08:gs=0.02:bs=-0.06,eq=saturation=1.08",
  vivid: ",eq=saturation=1.45:contrast=1.08:brightness=0.015",
  mono: ",hue=s=0",
  mirror: ",hflip",
} as const;
export function danceLiveVideoFilter(
  effect: (typeof DANCE_LIVE_EFFECTS)[number],
): string {
  return (
    "scale=w='min(720,iw)':h='min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,fps=30,setsar=1" +
    effectFilters[effect]
  );
}
export async function danceLiveMusicFile(
  musicId: DanceLiveMusicId,
): Promise<string> {
  if (!(DANCE_LIVE_MUSIC_IDS as readonly string[]).includes(musicId))
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Unknown music track.",
    });
  const track = DANCE_LIVE_MUSIC.find((t) => t.id === musicId);
  if (!track || !/^[a-zA-Z0-9_-]+\.mp3$/.test(track.file))
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Original music track is unavailable.",
    });
  const roots = process.env.DANCE_LIVE_MUSIC_PATH
    ? [path.resolve(process.env.DANCE_LIVE_MUSIC_PATH)]
    : [
        path.join(process.cwd(), "client/public/dance-live/music"),
        path.join(process.cwd(), "dist/public/dance-live/music"),
      ];
  for (const root of roots) {
    const filename = path.join(root, track.file);
    try {
      await access(filename);
      return filename;
    } catch {
      /* Try only local allowlisted bundle locations. */
    }
  }
  throw new TRPCError({
    code: "BAD_REQUEST",
    message: "Original music file is unavailable.",
  });
}

export interface PreparedDanceMedia {
  fileKey: string;
  duration: number;
  bytes: number;
}
export async function prepareDanceMedia(
  rawInput: DanceLivePrepareInput,
): Promise<PreparedDanceMedia> {
  const input = prepareInputSchema.parse(rawInput);
  if (activeRenders >= 2)
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Video processors are busy. Try again shortly.",
    });
  activeRenders++;
  let working: string | undefined, finalDirectory: string | undefined;
  try {
    const source = decodeVideoBase64(input.videoBase64, input.mimeType);
    const root = await ensurePrivateStorage();
    working = await mkdtemp(path.join(root, ".render-"));
    await chmod(working, 0o700);
    const sourceFile = path.join(working, "source.upload");
    await writeFile(sourceFile, source, { mode: 0o600 });
    const decoded = await inspectDecodedVideo(sourceFile);
    if (input.trimStart >= decoded.duration)
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Trim start must be within the decoded video duration.",
      });
    // Leave codec/frame rounding headroom at the hard 31-second boundary.
    const duration = Math.min(
      input.duration,
      decoded.duration - input.trimStart,
      30.95,
    );
    const outputFile = path.join(working, "video.mp4");
    const args = [
      ...safeInputArgs,
      "-ss",
      String(input.trimStart),
      "-i",
      sourceFile,
    ];
    if (input.musicId)
      args.push(
        "-protocol_whitelist",
        "file,pipe",
        "-stream_loop",
        "-1",
        "-i",
        await danceLiveMusicFile(input.musicId),
      );
    const filters = [`[0:v:0]${danceLiveVideoFilter(input.effect)}[v]`];
    const original = decoded.hasAudio
      ? `[0:a:0]asetpts=PTS-STARTPTS,volume=${input.originalVolume},apad[original]`
      : `anullsrc=channel_layout=stereo:sample_rate=44100[original]`;
    filters.push(original);
    if (input.musicId) {
      filters.push(
        `[1:a:0]asetpts=PTS-STARTPTS,volume=${input.musicVolume}[music]`,
        `[original][music]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95,atrim=duration=${duration}[a]`,
      );
    } else filters.push(`[original]atrim=duration=${duration}[a]`);
    args.push(
      "-filter_complex",
      filters.join(";"),
      "-map",
      "[v]",
      "-map",
      "[a]",
      "-t",
      String(duration),
      "-c:v",
      "libx264",
      "-threads",
      "2",
      "-preset",
      "veryfast",
      "-crf",
      "23",
      "-maxrate",
      "2200k",
      "-bufsize",
      "4400k",
      "-pix_fmt",
      "yuv420p",
      "-profile:v",
      "main",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-ar",
      "44100",
      "-ac",
      "2",
      "-movflags",
      "+faststart",
      "-map_metadata",
      "-1",
      "-max_muxing_queue_size",
      "1024",
      outputFile,
    );
    await runDanceFfmpeg(args, 45_000);
    const bytes = (await stat(outputFile)).size;
    if (!bytes || bytes > DANCE_LIVE_MAX_OUTPUT_BYTES)
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Finished video exceeds 12 MiB. Use a smaller clip.",
      });
    const finished = await inspectDecodedVideo(
      outputFile,
      DANCE_LIVE_MAX_DURATION,
      20_000,
    );
    if (finished.width > 720 || finished.height > 1280)
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Invalid finished video dimensions.",
      });
    await runDanceFfmpeg(
      [
        ...safeInputArgs,
        "-i",
        outputFile,
        "-ss",
        String(Math.min(0.1, finished.duration / 2)),
        "-frames:v",
        "1",
        "-vf",
        "scale=360:-2",
        "-q:v",
        "3",
        path.join(working, "thumbnail.jpg"),
      ],
      10_000,
    );
    const fileKey = randomUUID(),
      paths = clipMediaPaths(fileKey, root);
    await mkdir(paths.directory, { mode: 0o700 });
    finalDirectory = paths.directory;
    await rename(outputFile, paths.video);
    await rename(path.join(working, "thumbnail.jpg"), paths.thumbnail);
    await chmod(paths.video, 0o600);
    await chmod(paths.thumbnail, 0o600);
    finalDirectory = undefined;
    return { fileKey, duration: finished.duration, bytes };
  } catch (error) {
    if (finalDirectory)
      await rm(finalDirectory, { recursive: true, force: true }).catch(
        () => {},
      );
    throw error;
  } finally {
    if (working)
      await rm(working, { recursive: true, force: true }).catch((error) =>
        console.warn(
          "[D&L] Temporary cleanup failed",
          error instanceof Error ? error.message : "unknown error",
        ),
      );
    activeRenders--;
  }
}
