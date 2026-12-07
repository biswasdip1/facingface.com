import { describe, expect, it } from "vitest";
import {
  getLandingPreviewDurationSeconds,
  LANDING_PREVIEW_SPEED_MULTIPLIER,
} from "../shared/landingPreviewMotion";

describe("landing public-preview visual motion", () => {
  it("uses a moderate 20-percent increase from the delivered 1.5 multiplier", () => {
    expect(LANDING_PREVIEW_SPEED_MULTIPLIER).toBe(1.8);
    expect(LANDING_PREVIEW_SPEED_MULTIPLIER / 1.5).toBeCloseTo(1.2);
  });

  it.each([1, 180, 350, 675, 900, 1800, 4800])(
    "is exactly 20 percent faster than the delivered sequence at height %s",
    height => {
      const previousDuration = Math.max(45, height / 15) / 1.5;
      const nextDuration = getLandingPreviewDurationSeconds(height);
      expect(previousDuration / nextDuration).toBeCloseTo(1.2);
      expect(nextDuration).toBeGreaterThanOrEqual(25);
      expect(Number.isFinite(nextDuration)).toBe(true);
    }
  );

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "has a safe initial duration for unmeasurable height %s",
    height => {
      expect(getLandingPreviewDurationSeconds(height)).toBeCloseTo(70 / 1.8);
    }
  );

  it("preserves constant visual velocity for taller lists", () => {
    const shorterSpeed = 1800 / getLandingPreviewDurationSeconds(1800);
    const tallerSpeed = 4800 / getLandingPreviewDurationSeconds(4800);
    expect(shorterSpeed).toBeCloseTo(27);
    expect(tallerSpeed).toBeCloseTo(shorterSpeed);
  });
});
