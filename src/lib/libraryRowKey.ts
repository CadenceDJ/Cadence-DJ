import { normalizePath } from "./normalizePath";

export interface LibraryRowKeyTrack {
  source?: string | null;
  file_path?: string | null;
  filePath?: string | null;
  _normPath?: string | null;
  seed?: number | null;
  id?: string | number | null;
  track_id?: string | number | null;
  rekordbox_id?: string | number | null;
  serato_id?: string | number | null;
}

function stablePart(value: string | number | null | undefined, fallback: string): string {
  if (value === null || value === undefined || value === "") return fallback;
  return String(value);
}

export function libraryRowKey(track: LibraryRowKeyTrack): string {
  const source = stablePart(track.source, "unknown-source");
  const nativeId = track.id ?? track.track_id ?? track.rekordbox_id ?? track.serato_id;
  const rawPath = track._normPath || normalizePath(track.file_path || track.filePath || "");
  const identity = rawPath || (nativeId !== null && nativeId !== undefined ? `id:${nativeId}` : "missing-path");
  const seed = Number.isFinite(track.seed) ? String(track.seed) : "no-seed";

  return `${source}|${identity}|${seed}`;
}
