// ═══════════════════════════════════════════════════════════════
//  PLAYLIST MODEL — single source of truth
// ═══════════════════════════════════════════════════════════════

export interface Playlist {
  id: string;                          // deterministic: e.g. "rb:playlist:42" or "sr:crate:Tech House"
  name: string;
  source: "rekordbox" | "serato" | "cadence";
  parentId?: string | null;            // folder hierarchy
  kind: "folder" | "playlist";
  trackIds: string[];                  // file paths from membership mapping
}

/** DTO shape returned by the Tauri `list_library_playlists` command */
export interface PlaylistResult {
  playlists: PlaylistDTO[];
  memberships: Record<string, string[]>;  // playlistId → file paths
}

export interface PlaylistDTO {
  id: string;
  name: string;
  source: string;
  parent_id: string | null;
  kind: string;
}

/** Lightweight node from `list_playlists` (names + hierarchy, no track membership) */
export interface PlaylistNode {
  id: string;
  name: string;
  source: "rekordbox" | "serato" | "cadence";
  parent_id: string | null;
  kind: "folder" | "playlist";
  depth: number;
}

export interface PlaylistTree {
  rekordbox: PlaylistNode[];
  serato: PlaylistNode[];
}
