/**
 * Shared types for duplicate detection + review flow.
 * Mirrors Rust structs returned by `detect_duplicates` command.
 */

export interface DuplicateTrack {
  title:      string;
  artist:     string;
  bpm:        string;
  key:        string;
  duration:   string;
  genre:      string;
  bitrate:    number | null;
  file_path:  string;
  sources:    string[];          // ["rb"], ["sr"], or ["rb","sr"]
  sampleRate: number | null;
  dateAdded:  string;
  fileSize:   number | null;
  pathDepth:  number;
}

export interface DuplicateCluster {
  id:                 string;    // deterministic FNV hash
  match_type:         string;    // "content" | "path"
  tracks:             DuplicateTrack[];
  recommendedKeepIdx: number;
}

export interface DuplicateResult {
  clusters:     DuplicateCluster[];
  totalScanned: number;
}


/** A single item staged in the delete bucket */
export interface BucketItem {
  clusterId:  string;
  trackIdx:   number;
  path:       string;
  sources:    string[];              // ["rb"], ["sr"], or ["rb","sr"]
  removeFrom: { rekordbox: boolean; serato: boolean };
  trashFile:  boolean;
}

/** Result from applying duplicate cleanup */
export interface ApplyResult {
  seratoRemoved:      number;
  rekordboxExportPath: string | null;
  rekordboxRemoved:   number;
  filesTrashed:       number;
  errors:             string[];
  backupPaths:        string[];
}

/** Per-track removal flags inside a cluster decision. */
export interface RemovalToggles {
  removeFromRb: boolean;
  removeFromSr: boolean;
  moveToTrash:  boolean;
}

/** User decision for one duplicate cluster: which index to keep + per-track removal flags. */
export interface ClusterDecision {
  keepIdx:  number;
  removals: Record<number, RemovalToggles>;
}

/**
 * Build the substitute map ({ removed_path → kept_path }) the Rust IPCs use to
 * UPDATE playlist/crate references during duplicate cleanup, so DJ intent
 * (playlist/setlist placement) survives the dedup.
 *
 * Contract:
 * - Only emits an entry for tracks flagged for removal (any of the three
 *   `removals[i]` toggles set) AND whose cluster has a valid kept track at
 *   `decision.keepIdx`.
 * - Skips a cluster if `keepIdx` is out of range, decision is missing, or
 *   the kept-track itself appears in the removal flags (defensive).
 * - Skips a substitute if `kept_path === removed_path` (idempotent self).
 * - When `scopeIds` is provided, only clusters whose `id` is in the set
 *   contribute substitutes — mirrors `applyDupActions` scoping.
 *
 * Pure function — fully unit-tested at tests/duplicateCleanupSubstitute.test.ts.
 */
export function buildDupCleanupSubstitutes(
  clusters: ReadonlyArray<DuplicateCluster>,
  decisions: Readonly<Record<string, ClusterDecision>>,
  scopeIds?: ReadonlySet<string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const cluster of clusters) {
    if (scopeIds && !scopeIds.has(cluster.id)) continue;
    const dec = decisions[cluster.id];
    if (!dec) continue;
    const keptTrack = cluster.tracks[dec.keepIdx];
    if (!keptTrack) continue;
    const keptRem = dec.removals[dec.keepIdx];
    if (keptRem && (keptRem.removeFromRb || keptRem.removeFromSr || keptRem.moveToTrash)) continue;
    for (const [idxStr, rem] of Object.entries(dec.removals)) {
      if (!rem.removeFromRb && !rem.removeFromSr && !rem.moveToTrash) continue;
      const idx = Number(idxStr);
      if (idx === dec.keepIdx) continue;
      const removedTrack = cluster.tracks[idx];
      if (!removedTrack) continue;
      if (removedTrack.file_path === keptTrack.file_path) continue;
      out[removedTrack.file_path] = keptTrack.file_path;
    }
  }
  return out;
}

/** Persisted record of last successful apply (localStorage) */
export interface LastApplyRecord {
  lastApplyAt:         string;            // ISO 8601
  cadenceBackupPath:   string | null;
  seratoBackupDir:     string | null;
  rekordboxBackupDir:  string | null;
  rekordboxExportPath: string | null;
  trashedFiles:        string[];          // original paths (trash dest unknown)
  summary: {
    seratoRemoved:     number;
    rekordboxRemoved:  number;
    filesTrashed:      number;
  };
}
