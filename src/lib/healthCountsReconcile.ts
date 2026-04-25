/**
 * Health counts reconciliation — Trust Risk #14 fallback contract.
 *
 * Extracted from AppShell.refreshHealthCounts so the snapshot-vs-live
 * composition + the per-category fallback semantics are pure functions
 * pinable by tests. The shipping fix lives at AppShell.tsx; this helper
 * is the single source of truth for the composition rule.
 *
 * The trust contract pinned here:
 *   - Lite categories (quality / missingTags / missingFiles / orphans)
 *     come from live IPC results when fulfilled.
 *   - On a rejected live result, the corresponding lite category falls
 *     back to the snapshot value rather than rendering 0 or undefined
 *     (which would tear the displayed counts).
 *   - Heavy categories (duplicates / metadata / unknownArtists) are
 *     ALWAYS preserved from the snapshot regardless of any live results.
 *     Re-deriving them either requires a heavy operation
 *     (`detect_duplicates`) or sits in a different blob
 *     (`metadata_issues_json`) — out of scope for per-track-fix
 *     reconciliation.
 */
import type { HealthCounts } from "../AppShell";

export interface LiveLiteCountResults {
  quality: PromiseSettledResult<unknown[]>;
  missingTags: PromiseSettledResult<unknown[]>;
  missingFiles: PromiseSettledResult<unknown[]>;
  orphans: PromiseSettledResult<unknown[]>;
}

/** Pure: when a live invoke fulfilled, take its array length;
 *  otherwise (rejected) fall back to the snapshot value. */
export function liveOrSnapshot(
  res: PromiseSettledResult<unknown[]>,
  fallback: number,
): number {
  return res.status === "fulfilled" ? res.value.length : fallback;
}

/** Compose the displayed HealthCounts from the snapshot + live lite
 *  results. Heavy categories are always preserved from snapshot. */
export function reconcileHealthCounts(
  snapshot: HealthCounts,
  live: LiveLiteCountResults,
): HealthCounts {
  return {
    ...snapshot,
    quality:      liveOrSnapshot(live.quality,      snapshot.quality),
    missingTags:  liveOrSnapshot(live.missingTags,  snapshot.missingTags),
    missingFiles: liveOrSnapshot(live.missingFiles, snapshot.missingFiles),
    orphans:      liveOrSnapshot(live.orphans,      snapshot.orphans),
  };
}
