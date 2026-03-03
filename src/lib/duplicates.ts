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

/** Per-cluster user decisions (what to do with each candidate) */
export interface ClusterAction {
  clusterId:   string;
  keepIdx:     number;            // index of track to keep
  removals:    CandidateRemoval[];
}

export interface CandidateRemoval {
  trackIdx:       number;
  file_path:      string;
  removeFromRb:   boolean;
  removeFromSr:   boolean;
  moveToTrash:    boolean;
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
