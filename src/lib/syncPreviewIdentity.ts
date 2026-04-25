import { normalizePath } from "./normalizePath";

export type SyncDirection = "bidirectional" | "serato_to_rb" | "rb_to_serato";

export interface SyncTrackPreviewLike {
  file_path: string;
  title?: string;
  artist?: string;
  source?: string;
  file_exists?: boolean;
}

export interface PlaylistSyncPreviewLike {
  source_name: string;
  source_platform: string;
  target_match: string | null;
}

export interface SyncPreviewLike {
  to_add_to_rekordbox: SyncTrackPreviewLike[];
  to_add_to_serato: SyncTrackPreviewLike[];
  playlist_diffs: PlaylistSyncPreviewLike[];
}

function sourceForDirection(direction: SyncDirection): string | null {
  if (direction === "serato_to_rb") return "serato";
  if (direction === "rb_to_serato") return "rekordbox";
  return null;
}

export function syncTrackPreviewKey(track: SyncTrackPreviewLike, target: "rekordbox" | "serato"): string {
  const source = track.source || (target === "rekordbox" ? "serato" : "rekordbox");
  const path = normalizePath(track.file_path);
  const fallback = `${track.title || "untitled"}|${track.artist || "unknown-artist"}`.toLowerCase();
  return `${target}|${source}|${path || fallback}`;
}

export function syncPlaylistPreviewKey(diff: PlaylistSyncPreviewLike): string {
  const source = (diff.source_platform || "unknown-source").toLowerCase();
  const name = diff.source_name.trim().toLowerCase();
  const target = (diff.target_match || "new").trim().toLowerCase();
  return `${source}|${name}|${target}`;
}

export function syncExecutionFilePaths(preview: SyncPreviewLike, direction: SyncDirection): string[] {
  const candidates =
    direction === "serato_to_rb"
      ? preview.to_add_to_rekordbox
      : direction === "rb_to_serato"
        ? preview.to_add_to_serato
        : [...preview.to_add_to_rekordbox, ...preview.to_add_to_serato];

  const seen = new Set<string>();
  const paths: string[] = [];
  for (const track of candidates) {
    if (!track.file_exists || !track.file_path) continue;
    const norm = normalizePath(track.file_path);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    paths.push(track.file_path);
  }
  return paths;
}

export function syncPlaylistDiffsForDirection(
  preview: SyncPreviewLike,
  direction: SyncDirection,
): PlaylistSyncPreviewLike[] {
  const source = sourceForDirection(direction);
  if (!source) return preview.playlist_diffs;
  return preview.playlist_diffs.filter(diff => diff.source_platform.toLowerCase() === source);
}
