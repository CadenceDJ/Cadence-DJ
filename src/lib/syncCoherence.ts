/**
 * Sync coherence helpers — S-5b LibraryCoherenceChip.
 *
 * Pure derivation for the ambient sync-coherence chip. Maps the
 * stored "last clean sync at" timestamp into a display label + urgency
 * bucket. No DOM, no time mocking inside the helper — caller passes
 * `nowMs` so the function stays deterministic and test-pinable.
 */

export type SyncCoherenceUrgency = "never" | "neutral" | "stale";

export interface SyncCoherenceState {
  label: string;
  urgency: SyncCoherenceUrgency;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const STALE_AFTER_DAYS = 7;

/**
 * Derive the chip's label + urgency from the stored timestamp.
 *
 * Invariants pinned by tests:
 *   1. null / 0 / non-finite → "Never synced" (urgency: "never").
 *   2. Future timestamps (clock skew) → "Synced just now" (neutral) —
 *      defensive: don't show "synced -3h ago" if the system clock
 *      drifted backward between the write and the read.
 *   3. Less than 1 hour ago → "Synced just now" (neutral).
 *   4. 1 - 23 hours → "Synced Xh ago" (neutral).
 *   5. 1 - 6 days → "Synced Xd ago" (neutral).
 *   6. 7+ days → "Synced Xd ago" (urgency: "stale").
 */
export function formatSyncAge(
  timestampMs: number | null,
  nowMs: number,
): SyncCoherenceState {
  if (timestampMs == null || !Number.isFinite(timestampMs) || timestampMs <= 0) {
    return { label: "Never synced", urgency: "never" };
  }

  const ageMs = nowMs - timestampMs;
  if (ageMs < 0 || ageMs < HOUR_MS) {
    return { label: "Synced just now", urgency: "neutral" };
  }
  if (ageMs < DAY_MS) {
    const hours = Math.floor(ageMs / HOUR_MS);
    return { label: `Synced ${hours}h ago`, urgency: "neutral" };
  }
  const days = Math.floor(ageMs / DAY_MS);
  const urgency: SyncCoherenceUrgency = days >= STALE_AFTER_DAYS ? "stale" : "neutral";
  return { label: `Synced ${days}d ago`, urgency };
}

/** localStorage key used by both the writeback in SyncPanel and the
 *  read-side in LibraryCoherenceChip. Single source of truth. */
export const LAST_CLEAN_SYNC_KEY = "cadence_last_clean_sync_at";

/** Pure: read + parse the stored timestamp, defensively handling
 *  malformed values. Returns null when nothing meaningful is stored.
 *  Caller injects the storage source for testability. */
export function readStoredSyncTimestamp(
  storage: { getItem(key: string): string | null },
  key: string = LAST_CLEAN_SYNC_KEY,
): number | null {
  try {
    const raw = storage.getItem(key);
    if (raw == null) return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) return null;
    return parsed;
  } catch {
    return null;
  }
}
