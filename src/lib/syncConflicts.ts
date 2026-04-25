/**
 * Sync Conflicts helpers — Slice 2.
 *
 * Pure builder for the safe gap-fill action: turns a list of gap-only tracks
 * (every conflict has exactly one side empty) into the per-conflict
 * SyncConflictResolution items the existing `batch_resolve_sync_conflicts`
 * IPC accepts. The whole point of this helper is the empty-string-write
 * footgun on the existing batch resolve path: if `use_value` is ever empty,
 * the Rust write path silently nukes the non-empty side. This helper is
 * the only sanctioned way to build gap-fill items, and its invariant is
 * pinned by the vitest suite — `use_value` is never empty after trim, and
 * the chosen `target` is always the side that was empty.
 */

/**
 * Per-conflict resolution item, matching the Rust struct
 * `SyncConflictResolution` in src-tauri/src/core/health_commands.rs.
 *
 * Field set is the supported subset of the Rust write path:
 * `title | artist | bpm | key | genre`. Other fields are skipped at the
 * helper boundary so the IPC never sees an "Unsupported field" error.
 */
export interface GapFillItem {
  file_path: string;
  field: SupportedSyncField;
  use_value: string;
  target: "serato" | "rekordbox";
}

export type SupportedSyncField = "title" | "artist" | "bpm" | "key" | "genre";

const SUPPORTED_FIELDS: ReadonlySet<string> = new Set<string>([
  "title", "artist", "bpm", "key", "genre",
]);

interface SyncConflictDetailLike {
  file_path: string;
  conflicts: ReadonlyArray<{ field: string; rb_value: string; sr_value: string }>;
}

interface TrackLike {
  filePath: string;
}

/**
 * Normalize a track filePath to the lookup key used by the syncDetails
 * map (lower-cased, forward-slashed). Mirrors the convention HealthPanel
 * uses when populating the map after `get_sync_conflicts_detailed`.
 */
export function syncDetailsKey(filePath: string): string {
  return filePath.replace(/\\/g, "/").toLowerCase();
}

/**
 * Build per-conflict gap-fill items for the given tracks.
 *
 * Invariants pinned by the helper (and by tests):
 *   1. `use_value` is non-empty after trim — never writes blank to either side.
 *   2. `target` is always the side that was empty (so the write strictly fills
 *      a gap; it cannot overwrite a real value).
 *   3. Skips conflicts where both sides are non-empty (mismatches) — those
 *      are judgment calls, not safe-fills.
 *   4. Skips conflicts where both sides are empty after trim — degenerate.
 *   5. Skips unsupported fields (only the Rust 5-field set passes through).
 *   6. Tracks without a syncDetails entry are skipped silently.
 *
 * Caller responsibility: feed only gap-only tracks (every conflict is a
 * gap). Even if the caller slips a mismatch track in, the per-conflict
 * filter above keeps the output safe — a mismatch conflict's both-non-empty
 * sides fail invariant (3) so it just gets dropped.
 */
export function buildGapFillItems(
  tracks: ReadonlyArray<TrackLike>,
  syncDetails: ReadonlyMap<string, SyncConflictDetailLike>,
): GapFillItem[] {
  const items: GapFillItem[] = [];
  for (const track of tracks) {
    const detail = syncDetails.get(syncDetailsKey(track.filePath));
    if (!detail) continue;
    for (const c of detail.conflicts) {
      if (!SUPPORTED_FIELDS.has(c.field)) continue;
      const rb = (c.rb_value ?? "").trim();
      const sr = (c.sr_value ?? "").trim();
      const rbEmpty = rb === "";
      const srEmpty = sr === "";
      // Exactly one side empty (XOR). Both-empty and both-filled are skipped.
      if (rbEmpty === srEmpty) continue;
      if (rbEmpty) {
        // sr has the value, rb is the gap to fill.
        items.push({
          file_path: track.filePath,
          field: c.field as SupportedSyncField,
          use_value: sr,
          target: "rekordbox",
        });
      } else {
        // rb has the value, sr is the gap to fill.
        items.push({
          file_path: track.filePath,
          field: c.field as SupportedSyncField,
          use_value: rb,
          target: "serato",
        });
      }
    }
  }
  return items;
}

/**
 * Build per-conflict resolution items for the "use one source" batch
 * action (the existing `Use Rekordbox` / `Use Serato` selection-bar
 * buttons in the Sync Conflicts drilldown).
 *
 * Closes the empty-string-write footgun on that path: previously the
 * inline call site built items with `use_value = c[useSource]_value`
 * regardless of whether that side was empty after trim, and the Rust
 * write path didn't guard against an empty value. Result: a track with
 * an empty source-side could silently overwrite the real value on the
 * other side. This helper enforces the same "use_value never empty"
 * invariant `buildGapFillItems` enforces.
 *
 * Returns the items plus skip counts so the host can surface honest
 * feedback in the toast / Activity detail.
 *
 * Invariants pinned by tests:
 *   1. `use_value` is non-empty after trim — never overwrites real data
 *      with an empty value.
 *   2. Per-conflict skip when the chosen source is empty for that field.
 *   3. `skippedTracks` counts tracks where ALL conflicts were skipped
 *      (so the host can say "5 tracks couldn't apply at all").
 *   4. `skippedConflicts` counts every per-conflict skip, including the
 *      partial cases inside otherwise-resolvable tracks.
 *   5. Unsupported fields counted as skips (defense-in-depth — the Rust
 *      write set is title/artist/bpm/key/genre).
 *   6. Tracks without a syncDetails entry are skipped silently and
 *      neither counted as "skipped" nor "resolved" — they shouldn't be
 *      in the input set in the first place.
 */
export interface SourceWriteResult {
  items: GapFillItem[];
  /** Count of input tracks where every per-conflict item was skipped. */
  skippedTracks: number;
  /** Count of per-conflict items skipped, summed across all input tracks. */
  skippedConflicts: number;
}

export function buildSourceWriteItems(
  tracks: ReadonlyArray<TrackLike>,
  syncDetails: ReadonlyMap<string, SyncConflictDetailLike>,
  useSource: "rekordbox" | "serato",
): SourceWriteResult {
  const items: GapFillItem[] = [];
  let skippedTracks = 0;
  let skippedConflicts = 0;

  for (const track of tracks) {
    const detail = syncDetails.get(syncDetailsKey(track.filePath));
    if (!detail || detail.conflicts.length === 0) continue;

    let producedForTrack = 0;
    let skippedForTrack = 0;

    for (const c of detail.conflicts) {
      if (!SUPPORTED_FIELDS.has(c.field)) {
        skippedForTrack += 1;
        continue;
      }
      const sourceValue = (useSource === "rekordbox" ? c.rb_value : c.sr_value) ?? "";
      const trimmed = sourceValue.trim();
      if (trimmed === "") {
        // Source side empty for this field — writing an empty value to
        // the other side would overwrite real data. Skip strictly.
        skippedForTrack += 1;
        continue;
      }
      items.push({
        file_path: track.filePath,
        field: c.field as SupportedSyncField,
        use_value: trimmed,
        target: useSource === "rekordbox" ? "serato" : "rekordbox",
      });
      producedForTrack += 1;
    }

    skippedConflicts += skippedForTrack;
    if (producedForTrack === 0 && skippedForTrack > 0) {
      skippedTracks += 1;
    }
  }

  return { items, skippedTracks, skippedConflicts };
}
