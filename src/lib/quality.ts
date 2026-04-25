/**
 * Quality Coach helpers — F-1 Slice 5.
 *
 * Pure tier-bucketing for the Quality Coach header histogram. Aggregates the
 * per-bitrate flagged distribution returned by `get_low_quality_tracks` into
 * a fixed canonical tier set so the header reads as a coaching surface
 * (≤128 / 192 / 256 / 320 / High Quality), not a bare value list.
 *
 * No Rust changes: the high-quality bucket is derived as
 * `totalTracks - sumOfFlagged`, so a single existing IPC fuels the whole bar.
 */

export type QualityTierKey = "le128" | "k192" | "k256" | "k320" | "high";

export interface QualityHistogramBucket {
  /** Canonical bucket id used for keys, click-to-filter, and CSS modifiers. */
  key: QualityTierKey;
  /** Visible label rendered on the segment / axis. */
  label: string;
  /** Track count contributing to this bucket. */
  count: number;
  /** Severity tint — drives segment color. */
  severity: "critical" | "warn" | "mild" | "good";
  /** True when this bucket sits below the active threshold (i.e., flagged). */
  belowThreshold: boolean;
  /**
   * The exact bitrate that click-to-filter should use against `t.bitrate`.
   * `null` for the High Quality bucket — that bucket is informational only
   * and does not toggle a filter (no flagged tracks live in it by Rust rule).
   */
  filterBitrate: number | null;
}

interface FlaggedDistEntry {
  bitrate: number;
  count: number;
}

/**
 * Map a bitrate value to its canonical tier. Inclusive upper bounds: a
 * 128 kbps file lands in `le128`, a 192 kbps file lands in `k192`, etc.
 * Anything above 320 (or 0/missing — handled at call site) falls into `high`.
 */
function tierForBitrate(bitrate: number): QualityTierKey {
  if (bitrate <= 128) return "le128";
  if (bitrate <= 192) return "k192";
  if (bitrate <= 256) return "k256";
  if (bitrate <= 320) return "k320";
  return "high";
}

/**
 * Lowest bitrate covered by a tier. Used to decide "does this tier overlap
 * the flagged region?" — Rust flags `bitrate < threshold`, so a tier is
 * flagged-colored when its lower bound is strictly less than the threshold
 * (i.e., the tier's range intersects `[1, threshold)`).
 */
function tierLowerBound(key: QualityTierKey): number {
  switch (key) {
    case "le128": return 1;
    case "k192":  return 129;
    case "k256":  return 193;
    case "k320":  return 257;
    case "high":  return 321;
  }
}

const TIER_ORDER: readonly QualityTierKey[] = ["le128", "k192", "k256", "k320", "high"];

const TIER_LABELS: Readonly<Record<QualityTierKey, string>> = {
  le128: "≤128",
  k192:  "192",
  k256:  "256",
  k320:  "320",
  high:  "High",
};

const TIER_SEVERITY: Readonly<Record<QualityTierKey, "critical" | "warn" | "mild" | "good">> = {
  le128: "critical",
  k192:  "warn",
  k256:  "warn",
  k320:  "mild",
  high:  "good",
};

const TIER_FILTER_BITRATE: Readonly<Record<QualityTierKey, number | null>> = {
  le128: 128,
  k192:  192,
  k256:  256,
  k320:  320,
  high:  null,
};

/**
 * Build the Quality Coach header histogram from existing UI state. Returns
 * exactly five buckets in canonical tier order so the bar layout is stable
 * across renders even when individual tier counts go to zero — the
 * consumer decides whether to render zero-count segments.
 *
 * Constraints honored:
 *   - Pure: no Rust calls, no DOM, no time.
 *   - Stable order: TIER_ORDER never reshuffles.
 *   - Tier severity is intrinsic to the tier (not derived from threshold) so
 *     the surface reads consistently regardless of where the slider sits.
 */
export function buildQualityHistogram(
  flaggedDistribution: readonly FlaggedDistEntry[],
  totalTracks: number,
  threshold: number,
): QualityHistogramBucket[] {
  const counts: Record<QualityTierKey, number> = {
    le128: 0, k192: 0, k256: 0, k320: 0, high: 0,
  };

  let flaggedTotal = 0;
  for (const { bitrate, count } of flaggedDistribution) {
    if (!Number.isFinite(bitrate) || bitrate <= 0 || count <= 0) continue;
    const key = tierForBitrate(bitrate);
    counts[key] += count;
    flaggedTotal += count;
  }

  const highQualityCount = Math.max(0, totalTracks - flaggedTotal);
  counts.high += highQualityCount;

  return TIER_ORDER.map((key) => ({
    key,
    label: TIER_LABELS[key],
    count: counts[key],
    severity: TIER_SEVERITY[key],
    belowThreshold: tierLowerBound(key) < threshold,
    filterBitrate: TIER_FILTER_BITRATE[key],
  }));
}

/** Discrete threshold steps the slider snaps to — kept aligned with the
 *  tier boundaries so the slider thumb visually lands on a tier edge. */
export const THRESHOLD_STEPS: readonly number[] = [128, 192, 256, 320] as const;

/**
 * Map a slider index `[0..THRESHOLD_STEPS.length - 1]` to its threshold
 * value. Out-of-range indices clamp to the nearest valid step.
 */
export function thresholdFromStepIndex(index: number): number {
  const clamped = Math.max(0, Math.min(THRESHOLD_STEPS.length - 1, Math.round(index)));
  return THRESHOLD_STEPS[clamped]!;
}

/**
 * Inverse of `thresholdFromStepIndex`. An unknown threshold (legacy value
 * outside the canonical step set) snaps up to the nearest step so the
 * slider thumb still lands on a known position.
 */
export function stepIndexFromThreshold(threshold: number): number {
  for (let i = 0; i < THRESHOLD_STEPS.length; i += 1) {
    if (threshold <= THRESHOLD_STEPS[i]!) return i;
  }
  return THRESHOLD_STEPS.length - 1;
}
