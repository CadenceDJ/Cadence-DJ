/**
 * Tests for src/lib/quality.ts — F-1 Slice 5 Quality Coach header histogram.
 *
 * Anchored invariants:
 *   - Stable five-tier order regardless of input.
 *   - High Quality bucket = totalTracks − flaggedTotal (clamped at 0).
 *   - Bitrate-tier mapping inclusive at upper bound (128→le128, 129→k192).
 *   - belowThreshold mirrors the Rust filter rule: representative < threshold.
 *   - Threshold step round-trip is closed over the canonical step set.
 */
import { describe, it, expect } from "vitest";
import {
  buildQualityHistogram,
  THRESHOLD_STEPS,
  thresholdFromStepIndex,
  stepIndexFromThreshold,
} from "../src/lib/quality";

describe("buildQualityHistogram", () => {
  it("returns the five canonical tiers in fixed order", () => {
    const buckets = buildQualityHistogram([], 0, 320);
    expect(buckets.map(b => b.key)).toEqual(["le128", "k192", "k256", "k320", "high"]);
  });

  it("aggregates exact-bitrate flagged counts into canonical tiers", () => {
    const buckets = buildQualityHistogram(
      [
        { bitrate: 96,  count: 2 },
        { bitrate: 128, count: 5 },
        { bitrate: 160, count: 1 },
        { bitrate: 192, count: 4 },
        { bitrate: 256, count: 3 },
        { bitrate: 320, count: 6 },
      ],
      0,
      320,
    );
    const byKey = Object.fromEntries(buckets.map(b => [b.key, b.count]));
    expect(byKey.le128).toBe(7); // 96 + 128
    expect(byKey.k192).toBe(5);  // 160 + 192
    expect(byKey.k256).toBe(3);
    expect(byKey.k320).toBe(6);
    expect(byKey.high).toBe(0);
  });

  it("derives the High Quality bucket from totalTracks minus flagged total", () => {
    const buckets = buildQualityHistogram(
      [{ bitrate: 128, count: 10 }],
      1000,
      320,
    );
    const high = buckets.find(b => b.key === "high");
    expect(high?.count).toBe(990);
  });

  it("clamps the High Quality bucket at zero when flagged exceeds total", () => {
    const buckets = buildQualityHistogram(
      [{ bitrate: 128, count: 50 }],
      10,
      320,
    );
    const high = buckets.find(b => b.key === "high");
    expect(high?.count).toBe(0);
  });

  it("ignores zero, negative, and non-finite bitrate entries", () => {
    const buckets = buildQualityHistogram(
      [
        { bitrate: 0,        count: 99 },
        { bitrate: -64,      count: 99 },
        { bitrate: NaN,      count: 99 },
        { bitrate: Infinity, count: 99 },
        { bitrate: 128,      count: 4 },
      ],
      4,
      320,
    );
    const flaggedSum = buckets
      .filter(b => b.key !== "high")
      .reduce((n, b) => n + b.count, 0);
    expect(flaggedSum).toBe(4);
    expect(buckets.find(b => b.key === "high")?.count).toBe(0);
  });

  it("ignores zero or negative count entries", () => {
    const buckets = buildQualityHistogram(
      [
        { bitrate: 128, count: 0 },
        { bitrate: 192, count: -3 },
        { bitrate: 256, count: 7 },
      ],
      10,
      320,
    );
    const byKey = Object.fromEntries(buckets.map(b => [b.key, b.count]));
    expect(byKey.le128).toBe(0);
    expect(byKey.k192).toBe(0);
    expect(byKey.k256).toBe(7);
    expect(byKey.high).toBe(3); // 10 - 7
  });

  // A tier is "below threshold" when its range overlaps the flagged region
  // [1, threshold). The tier's lower bound (inclusive) drives the decision —
  // mirrors the Rust query rule `bitrate < threshold` so any tier whose
  // range intersects that region can contain flagged tracks.
  it.each([
    { threshold: 128, expectedBelow: ["le128"] },
    { threshold: 192, expectedBelow: ["le128", "k192"] },
    { threshold: 256, expectedBelow: ["le128", "k192", "k256"] },
    { threshold: 320, expectedBelow: ["le128", "k192", "k256", "k320"] },
    { threshold: 321, expectedBelow: ["le128", "k192", "k256", "k320"] },
  ])("flags tiers whose range overlaps the flagged region for threshold = $threshold", ({ threshold, expectedBelow }) => {
    const buckets = buildQualityHistogram([], 0, threshold);
    const below = buckets.filter(b => b.belowThreshold).map(b => b.key);
    expect(below).toEqual(expectedBelow);
    // High Quality is never flagged, regardless of threshold.
    expect(buckets.find(b => b.key === "high")?.belowThreshold).toBe(false);
  });

  it("provides filterBitrate for every flagged tier and null for High Quality", () => {
    const buckets = buildQualityHistogram([], 0, 320);
    expect(buckets.find(b => b.key === "le128")?.filterBitrate).toBe(128);
    expect(buckets.find(b => b.key === "k192")?.filterBitrate).toBe(192);
    expect(buckets.find(b => b.key === "k256")?.filterBitrate).toBe(256);
    expect(buckets.find(b => b.key === "k320")?.filterBitrate).toBe(320);
    expect(buckets.find(b => b.key === "high")?.filterBitrate).toBeNull();
  });

  it("assigns intrinsic severity per tier independent of threshold", () => {
    const buckets = buildQualityHistogram([], 0, 128);
    const sev = Object.fromEntries(buckets.map(b => [b.key, b.severity]));
    expect(sev.le128).toBe("critical");
    expect(sev.k192).toBe("warn");
    expect(sev.k256).toBe("warn");
    expect(sev.k320).toBe("mild");
    expect(sev.high).toBe("good");
  });
});

describe("threshold step helpers", () => {
  it("exposes the canonical four-step set", () => {
    expect(THRESHOLD_STEPS).toEqual([128, 192, 256, 320]);
  });

  it("round-trips every canonical step through index", () => {
    for (const step of THRESHOLD_STEPS) {
      expect(thresholdFromStepIndex(stepIndexFromThreshold(step))).toBe(step);
    }
  });

  it("clamps slider indices outside the valid range", () => {
    expect(thresholdFromStepIndex(-5)).toBe(128);
    expect(thresholdFromStepIndex(99)).toBe(320);
  });

  it("snaps non-canonical thresholds up to the next step", () => {
    expect(stepIndexFromThreshold(100)).toBe(0); // ≤128
    expect(stepIndexFromThreshold(200)).toBe(2); // ≤256
    expect(stepIndexFromThreshold(400)).toBe(3); // clamps to top step
  });
});
