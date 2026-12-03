import { describe, expect, it } from "vitest";
import {
  getLandingPreviewDurationSeconds,
  LANDING_PREVIEW_SPEED_MULTIPLIER,
} from "../shared/landingPreviewMotion";

describe("landing public-preview visual motion", () => {
  it("uses a moderate 50-percent speed increase", () => {
    expect(LANDING_PREVIEW_SPEED_MULTIPLIER).toBe(1.5);
  });

  it.each([1, 180, 350, 675, 900, 1800, 4800])(
    "is exactly 1.5 times the previous measured speed at height %s",
    height => {
      const previousDuration = Math.max(45, height / 15);
      const nextDuration = getLandingPreviewDurationSeconds(height);
      expect(previousDuration / nextDuration).toBeCloseTo(1.5);
      expect(nextDuration).toBeGreaterThanOrEqual(30);
      expect(Number.isFinite(nextDuration)).toBe(true);
    }
  );

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "has a safe initial duration for unmeasurable height %s",
    height => {
      expect(getLandingPreviewDurationSeconds(height)).toBeCloseTo(70 / 1.5);
    }
  );

  it("preserves constant visual velocity for taller lists", () => {
    const shorterSpeed = 1800 / getLandingPreviewDurationSeconds(1800);
    const tallerSpeed = 4800 / getLandingPreviewDurationSeconds(4800);
    expect(shorterSpeed).toBeCloseTo(22.5);
    expect(tallerSpeed).toBeCloseTo(shorterSpeed);
  });
});
