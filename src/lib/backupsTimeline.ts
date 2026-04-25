/**
 * Backups Visual Timeline helpers — F-7 Slice 3.
 *
 * Pure layout math for the horizontal backup-history visualization. Maps
 * each backup to a `[0..1]` x-position based on its date relative to the
 * min/max range, with vertical lane assignment so markers that fall on
 * (nearly) the same x-position never overlap. No DOM, no time mocking,
 * no Rust — fully testable.
 */

export type BackupKind = "rekordbox" | "serato" | "snapshot";

export interface TimelineInput {
  id: string;
  kind: string;
  date: string;
  size_bytes: number;
}

export interface TimelineMarker {
  id: string;
  kind: BackupKind;
  date: string;
  size_bytes: number;
  /** Horizontal position in [0..1]. Single-backup or zero-range inputs → 0.5. */
  x: number;
  /** Vertical lane index (0 = bottom row, increasing upward). Markers
   *  whose x-position would collide with an earlier marker get pushed
   *  to lane 1, 2, ... so all markers stay independently hittable. */
  lane: number;
}

export interface TimelineLayout {
  markers: TimelineMarker[];
  /** Highest lane index used. UI uses this to size the vertical band. */
  maxLane: number;
  /** ISO date strings — earliest and latest in the input. */
  earliest: string;
  latest: string;
}

const COLLISION_X_BIN = 0.012; // 1.2% of width — anything closer is a collision.

function isKnownKind(kind: string): kind is BackupKind {
  return kind === "rekordbox" || kind === "serato" || kind === "snapshot";
}

/**
 * Build the timeline layout from a backup list.
 *
 * Invariants pinned by tests:
 *   1. Empty input → zero markers, maxLane = 0, earliest/latest empty strings.
 *   2. Single backup → x = 0.5, lane = 0.
 *   3. All-same-date inputs → all markers at x = 0.5; lane stacks upward.
 *   4. Normal range → linear `(date - min) / (max - min)` mapping in [0..1].
 *   5. Vertical-lane assignment: markers within COLLISION_X_BIN of any
 *      earlier-placed marker on the same lane bump up to the next lane.
 *      Greedy lane assignment, deterministic given input order.
 *   6. Unknown kinds dropped silently (defense-in-depth).
 *   7. Returned markers preserve the visual reading order — earliest-first
 *      so x increases monotonically along the array (helps DOM render order).
 */
export function buildTimelineMarkers(
  backups: ReadonlyArray<TimelineInput>,
): TimelineLayout {
  const valid: TimelineInput[] = [];
  for (const b of backups) {
    if (!isKnownKind(b.kind)) continue;
    const t = new Date(b.date).getTime();
    if (Number.isNaN(t)) continue;
    valid.push(b);
  }

  if (valid.length === 0) {
    return { markers: [], maxLane: 0, earliest: "", latest: "" };
  }

  const sorted = [...valid].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
  );
  const earliestT = new Date(sorted[0]!.date).getTime();
  const latestT = new Date(sorted[sorted.length - 1]!.date).getTime();
  const range = latestT - earliestT;

  // Place markers earliest-first so collision detection scans only
  // already-placed neighbors. Lane assignment is greedy: the marker
  // takes the lowest lane on which it doesn't collide with anything.
  const markers: TimelineMarker[] = [];
  let maxLane = 0;
  for (const entry of sorted) {
    const x =
      range === 0
        ? 0.5
        : (new Date(entry.date).getTime() - earliestT) / range;

    // Find the lowest lane whose previous marker is far enough away.
    let lane = 0;
    while (true) {
      const collidesWithLane = markers.some(
        (m) => m.lane === lane && Math.abs(m.x - x) < COLLISION_X_BIN,
      );
      if (!collidesWithLane) break;
      lane += 1;
    }
    if (lane > maxLane) maxLane = lane;

    markers.push({
      id: entry.id,
      kind: entry.kind as BackupKind,
      date: entry.date,
      size_bytes: entry.size_bytes,
      x,
      lane,
    });
  }

  return {
    markers,
    maxLane,
    earliest: sorted[0]!.date,
    latest: sorted[sorted.length - 1]!.date,
  };
}

/**
 * Format a date range into a short axis label like
 * "Apr 12 – Apr 25, 2026" or "Apr 23, 2026" when both sides are equal.
 */
export function formatDateRangeLabel(earliest: string, latest: string): string {
  if (!earliest || !latest) return "";
  const a = new Date(earliest);
  const b = new Date(latest);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return "";
  const fmt = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  if (a.toDateString() === b.toDateString()) {
    return `${fmt(a)}, ${a.getFullYear()}`;
  }
  return `${fmt(a)} – ${fmt(b)}, ${b.getFullYear()}`;
}
