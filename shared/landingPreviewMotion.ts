// Visual motion only: this does not change public-post selection, API refresh,
// pause conditions, or the user's own page/feed scrolling.
export const LANDING_PREVIEW_SPEED_MULTIPLIER = 1.5;

export function getLandingPreviewDurationSeconds(sequenceHeight: number): number {
  // Keep a finite initial value while the rendered sequence is being measured.
  if (!Number.isFinite(sequenceHeight) || sequenceHeight <= 0) {
    return 70 / LANDING_PREVIEW_SPEED_MULTIPLIER;
  }
  // Preserve the existing short-list timing floor and long-list velocity,
  // then make every measured sequence exactly 50% faster than before.
  return Math.max(45, sequenceHeight / 15) / LANDING_PREVIEW_SPEED_MULTIPLIER;
}
