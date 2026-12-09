export const LIVE_STREAM_DURATION_MS = 5 * 60 * 1000;
export const DL_LIVE_STREAM_DURATION_MS = 10 * 60 * 1000;
export const LIVE_STREAM_WARNING_MS = 30 * 1000;

/** Only trusted, explicitly scoped D&L callers can select the longer limit. */
export function scopedLiveStreamDuration(durationMs = LIVE_STREAM_DURATION_MS): number {
  return durationMs === DL_LIVE_STREAM_DURATION_MS
    ? DL_LIVE_STREAM_DURATION_MS
    : LIVE_STREAM_DURATION_MS;
}

export function liveStreamDeadline(
  startedAt: Date | string | number,
  durationMs = LIVE_STREAM_DURATION_MS
): number {
  const started =
    startedAt instanceof Date
      ? startedAt.getTime()
      : typeof startedAt === "number"
        ? startedAt
        : new Date(startedAt).getTime();
  return Number.isFinite(started) ? started + scopedLiveStreamDuration(durationMs) : 0;
}

export function liveStreamTimeLeft(
  expiresAt: number,
  now = Date.now(),
  durationMs = LIVE_STREAM_DURATION_MS
): number {
  return Math.max(0, Math.min(scopedLiveStreamDuration(durationMs), expiresAt - now));
}

export function formatLiveStreamTime(milliseconds: number): string {
  const total = Math.ceil(Math.max(0, milliseconds) / 1000);
  return `${Math.floor(total / 60)
    .toString()
    .padStart(2, "0")}:${(total % 60).toString().padStart(2, "0")}`;
}
