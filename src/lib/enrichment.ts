/**
 * Shared enrichment utilities — analyze track metadata via API,
 * apply changes via Tauri commands.
 */
import { invoke } from "@tauri-apps/api/core";
import { API_BASE } from "../config";
import { getAccessToken } from "../auth/authClient";

// ── Types ─────────────────────────────────────────────────────

export interface DiffField {
  field: string;
  current: string | number | null;
  suggested: string | number | null;
  changed: boolean;
  confidence: number;
  apply: boolean;
  is_derivative_match?: boolean;
}

export interface TrackResult {
  source: string; title: string; artist: string; album: string; genre: string;
  year: number | null; duration_ms: number | null; artwork_url: string;
  store_url: string; preview_url: string; track_number: number | null;
  isrc: string | null; label: string | null; bpm: number | null; key: string | null;
  popularity: number | null; spotify_id?: string;
  energy?: number; danceability?: number; valence?: number; _score?: number;
}

export interface AnalysisResult {
  track_id: number;
  track_title: string;
  track_artist: string;
  track_file_path?: string;
  track_source?: string;
  best_match: TrackResult | null;
  best_score: number;
  diff: DiffField[];
  service_counts: Record<string, number>;
  top_results: TrackResult[];
}

interface LibraryTrack {
  title: string; artist: string; file_path: string; source: string;
  [key: string]: unknown;
}

// ── Helpers ───────────────────────────────────────────────────

async function authHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...extra };
  const token = await getAccessToken();
  if (token) headers["Authorization"] = `Bearer ${token}`;
  return headers;
}

const normPath = (p: string) => p.replace(/\\/g, "/").toLowerCase();

// ── Library cache (batch-primed, 60s TTL) ────────────────────

let _libraryCache: LibraryTrack[] | null = null;
let _libraryCacheTime = 0;
const LIBRARY_CACHE_TTL_MS = 60_000; // 60 seconds

/** Pre-fetch library tracks once. Call before a batch loop to avoid N invocations. */
export async function primeLibraryCache(): Promise<void> {
  try {
    _libraryCache = await invoke<LibraryTrack[]>("list_library_tracks");
    _libraryCacheTime = Date.now();
  } catch {
    _libraryCache = null;
    _libraryCacheTime = 0;
  }
}

/** Clear cached library data after batch completes or on panel unmount. */
export function clearLibraryCache(): void {
  _libraryCache = null;
  _libraryCacheTime = 0;
}

export async function getLibraryTracks(): Promise<LibraryTrack[]> {
  // Return cache if fresh (within TTL)
  if (_libraryCache && (Date.now() - _libraryCacheTime) < LIBRARY_CACHE_TTL_MS) return _libraryCache;
  // Expired or empty — re-fetch
  try {
    _libraryCache = await invoke<LibraryTrack[]>("list_library_tracks");
    _libraryCacheTime = Date.now();
    return _libraryCache;
  } catch {
    return [];
  }
}

// ── Analyze ───────────────────────────────────────────────────

export async function analyzeTrack(
  title: string,
  artist: string,
  filePath?: string,
): Promise<{ analysis: AnalysisResult | null; error: string | null }> {
  try {
    // Build currentMetadata from library if possible
    let currentMetadata: Record<string, string | number | null> = {};
    let resolvedPath = filePath;
    let trackSource: string | undefined;

    try {
      const allTracks = await getLibraryTracks();
      const match = filePath
        ? allTracks.find(t => normPath(t.file_path) === normPath(filePath))
          || allTracks.find(t => t.title.toLowerCase() === title.toLowerCase() && t.artist.toLowerCase() === artist.toLowerCase())
        : allTracks.find(t =>
            t.title.toLowerCase() === title.toLowerCase() &&
            t.artist.toLowerCase() === artist.toLowerCase()
          );
      if (match) {
        resolvedPath = match.file_path;
        trackSource = match.source;
        currentMetadata = {
          title: match.title, artist: match.artist,
          album: (match.album as string) ?? null,
          genre: (match.genre as string) ?? null,
          year: (match.year as number) ?? null,
          bpm: (match.bpm as string) ?? null,
          key: (match.key as string) ?? null,
          label: (match.label as string) ?? null,
        };
      }
    } catch { /* library lookup is best-effort */ }

    // Audio fingerprinting fallback for empty title/artist
    let effectiveTitle = title;
    let effectiveArtist = artist;
    if ((!effectiveTitle || !effectiveArtist) && resolvedPath) {
      try {
        const acoustid = await invoke<{
          mbid: string | null; matched_title: string | null; matched_artist: string | null;
          matched_duration_secs: number | null; confidence: number;
          cached: boolean; is_derivative: boolean; derivative_reason: string;
        }>("lookup_acoustid", { filePath: resolvedPath });
        if (!effectiveTitle && acoustid.matched_title) effectiveTitle = acoustid.matched_title;
        if (!effectiveArtist && acoustid.matched_artist) effectiveArtist = acoustid.matched_artist;
      } catch (fpErr) {
        console.warn("[enrichment] AcoustID fingerprint lookup failed:", resolvedPath, fpErr);
      }
    }

    if (!effectiveTitle || !effectiveArtist) {
      return { analysis: null, error: "Cannot identify track — title and artist are both missing." };
    }

    const hdrs = await authHeaders({ "Content-Type": "application/json" });
    const res = await fetch(`${API_BASE}/metadata/analyze`, {
      method: "POST",
      headers: hdrs,
      body: JSON.stringify({ title: effectiveTitle, artist: effectiveArtist, currentMetadata }),
    });
    if (!res.ok) {
      if (res.status === 401) {
        return { analysis: null, error: "Sign in to use metadata lookup" };
      }
      const errData = await res.json().catch(() => ({}));
      console.warn(`[enrichment] API call failed: HTTP ${res.status}`, errData);
      return { analysis: null, error: errData.error || `HTTP ${res.status}` };
    }
    const data: AnalysisResult = await res.json();
    if ("error" in (data as unknown as Record<string, unknown>)) {
      return { analysis: null, error: (data as unknown as Record<string, unknown>).error as string };
    }
    // Conservative trust filter for website API fallback results.
    // This API uses a separate scoring system we don't control in this repo.
    // 60% is a pragmatic threshold to suppress obviously wrong matches (like
    // "Bel Mercy" → "Barbra Streisand" at 46%). May need tuning based on
    // runtime evidence — this is a trust gate, not a proven scoring boundary.
    if (data.best_score < 0.6) {
      console.warn(`[enrichment] trust filter removed match: score=${data.best_score} (threshold=0.6), match="${data.best_match?.title}" for "${effectiveTitle} - ${effectiveArtist}"`);
      return { analysis: null, error: null }; // No reliable match — silently omit
    }
    if (resolvedPath) data.track_file_path = resolvedPath;
    if (trackSource) data.track_source = trackSource;
    return { analysis: data, error: null };
  } catch {
    return { analysis: null, error: "Could not reach Cadence servers." };
  }
}

// ── Apply ─────────────────────────────────────────────────────

export interface ApplyResult {
  file: boolean;
  rekordbox?: boolean | string;
  serato?: boolean | string;
}

interface ApplyOutcome {
  result: ApplyResult | null;
  error: string | null;
  sideErrors: string[];
}

async function applyEnrichmentInternal(
  filePath: string,
  fields: Record<string, string | number>,
  source?: string,
): Promise<ApplyOutcome> {
  try {
    const tagEdits: Record<string, string> = {};
    for (const [k, v] of Object.entries(fields)) {
      tagEdits[k] = String(v);
    }

    const res = await invoke<{ succeeded: number; failed: string[]; errors: string[] }>(
      "batch_write_tags", { request: { file_paths: [filePath], ...tagEdits } }
    );

    if (res.succeeded > 0) {
      const result: ApplyResult = { file: true };
      const sideErrors: string[] = [];
      const publishRequest = { file_paths: [filePath], ...tagEdits };

      if (source === "serato" || source === "both") {
        try {
          const sr = await invoke<{ updated: number; errors: string[] }>(
            "publish_tags_to_serato", { request: publishRequest }
          );
          if (sr.errors.length > 0) {
            result.serato = sr.errors[0];
            sideErrors.push(`Serato: ${sr.errors[0]}`);
          } else if (sr.updated === 0) {
            result.serato = "not found in Serato database";
            sideErrors.push("Serato: track not found in database");
          } else {
            result.serato = true;
          }
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          result.serato = msg;
          sideErrors.push(`Serato: ${msg}`);
        }
      }

      if (source === "rekordbox" || source === "both") {
        try {
          const rb = await invoke<{ updated: number; errors: string[] }>(
            "publish_tags_to_rekordbox", { request: publishRequest }
          );
          if (rb.errors.length > 0) {
            result.rekordbox = rb.errors[0];
            sideErrors.push(`rekordbox: ${rb.errors[0]}`);
          } else if (rb.updated === 0) {
            result.rekordbox = "not found in rekordbox library";
            sideErrors.push("rekordbox: track not found in library");
          } else {
            result.rekordbox = true;
          }
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          result.rekordbox = msg;
          sideErrors.push(`rekordbox: ${msg}`);
        }
      }

      return { result, error: null, sideErrors };
    } else if (res.errors.length > 0) {
      return { result: null, error: `Tag write failed: ${res.errors[0]}`, sideErrors: [] };
    } else if (res.failed.length > 0) {
      return { result: null, error: `Failed to write tags to: ${res.failed[0]}`, sideErrors: [] };
    }
    return { result: null, error: "Unknown write failure", sideErrors: [] };
  } catch (err) {
    return { result: null, error: err instanceof Error ? err.message : "Failed to write tags.", sideErrors: [] };
  }
}

export async function applyEnrichment(
  filePath: string,
  fields: Record<string, string | number>,
  source?: string,
): Promise<{ result: ApplyResult | null; error: string | null }> {
  const outcome = await applyEnrichmentInternal(filePath, fields, source);
  return { result: outcome.result, error: outcome.error };
}

/** Minimal Activity handle — mirrors the subset of useTaskCenter we need. */
export interface EnrichmentActivityHandle {
  addTask: (type: "tag-write", label: string) => string;
  markCompleted: (id: string) => void;
  markFailed: (id: string, error: string) => void;
}

/**
 * Apply enrichment with Activity/Task Center lifecycle routing.
 *
 * Wraps `applyEnrichment` with addTask → markCompleted/markFailed so the
 * write appears in the Task Center with truthful per-side success state.
 * A partial failure (file written, but Serato or rekordbox publish failed)
 * marks the task as failed with both side-errors concatenated.
 */
export async function applyEnrichmentActivity(
  filePath: string,
  fields: Record<string, string | number>,
  source: string | undefined,
  activity: EnrichmentActivityHandle,
  taskLabel: string,
): Promise<{ result: ApplyResult | null; error: string | null }> {
  const targetsLabel =
    source === "both" ? "rekordbox + Serato"
    : source === "rekordbox" ? "rekordbox"
    : source === "serato" ? "Serato"
    : "library";
  const taskId = activity.addTask("tag-write", `${taskLabel} → ${targetsLabel}`);
  const outcome = await applyEnrichmentInternal(filePath, fields, source);

  if (outcome.error) {
    activity.markFailed(taskId, outcome.error);
  } else if (outcome.sideErrors.length > 0) {
    activity.markFailed(taskId, outcome.sideErrors.join(" · "));
  } else {
    activity.markCompleted(taskId);
  }

  return { result: outcome.result, error: outcome.error };
}

// ── Batch Enrichment (Tier 2 — backend-driven) ──────────────

/** Mirrors Rust BatchExistingTags */
interface BatchExistingTags {
  title?: string | null;
  artist?: string | null;
  bpm?: string | null;
  key?: string | null;
  genre?: string | null;
  label?: string | null;
  year?: string | null;
  album?: string | null;
  isrc?: string | null;
}

/** Mirrors Rust BatchTrackInput */
interface BatchTrackInput {
  title: string;
  artist: string;
  file_path: string;
  existing: BatchExistingTags;
}

/** Mirrors Rust EnrichmentSuggestion */
interface BackendSuggestion {
  field: string;
  current_value: string;
  suggested_value: string;
  source_provider: string;
  confidence: number;
  is_derivative_match: boolean;
}

/** Mirrors Rust BatchTrackResult */
interface BatchTrackResult {
  file_path: string;
  title: string;
  artist: string;
  suggestions: BackendSuggestion[];
  provider_matches: { provider: string; matched_title: string; matched_artist: string; score: number; fields: Record<string, string> }[];
  best_score: number;
}

/** Convert backend BatchTrackResult → frontend AnalysisResult shape */
/** @internal — exported for testing */
export function batchResultToAnalysis(r: BatchTrackResult, source?: string): AnalysisResult {
  const diff: DiffField[] = r.suggestions.map(s => ({
    field: s.field,
    current: s.current_value || null,
    suggested: s.suggested_value || null,
    changed: s.current_value !== s.suggested_value && !!s.suggested_value,
    confidence: Math.round(s.confidence * 100),
    apply: s.confidence >= 0.5 && !s.is_derivative_match,
    is_derivative_match: s.is_derivative_match,
  }));

  const bestMatch = r.provider_matches.length > 0 ? r.provider_matches[0] : null;

  return {
    track_id: 0,
    track_title: r.title,
    track_artist: r.artist,
    track_file_path: r.file_path,
    track_source: source,
    best_match: bestMatch ? {
      source: bestMatch.provider,
      title: bestMatch.matched_title,
      artist: bestMatch.matched_artist,
      album: bestMatch.fields.album ?? "",
      genre: bestMatch.fields.genre ?? "",
      year: bestMatch.fields.year ? parseInt(bestMatch.fields.year) : null,
      duration_ms: null,
      artwork_url: bestMatch.fields.artwork_url ?? "",
      store_url: bestMatch.fields.store_url ?? "",
      preview_url: bestMatch.fields.preview_url ?? "",
      track_number: null,
      isrc: bestMatch.fields.isrc ?? null,
      label: bestMatch.fields.label ?? null,
      bpm: bestMatch.fields.bpm ? parseFloat(bestMatch.fields.bpm) : null,
      key: bestMatch.fields.key ?? null,
      popularity: null,
    } : null,
    best_score: Math.round(r.best_score * 100),
    diff,
    service_counts: Object.fromEntries(r.provider_matches.map(m => [m.provider, 1])),
    top_results: [],
  };
}

export interface BatchTrackInput_FE {
  title: string;
  artist: string;
  filePath: string;
  source?: string;
  existing?: Record<string, string | number | null>;
}

/**
 * Batch-enrich tracks via the backend `batch_enrich_tracks` command.
 * Handles AcoustID fingerprinting for zero-tag tracks internally.
 */
export async function batchEnrichTracks(
  tracks: BatchTrackInput_FE[],
): Promise<{ results: { analysis: AnalysisResult | null; error: string | null }[]; error: string | null; cancelled: boolean }> {
  try {
    const inputs: BatchTrackInput[] = tracks.map(t => ({
      title: t.title,
      artist: t.artist,
      file_path: t.filePath,
      existing: {
        title: t.existing?.title != null ? String(t.existing.title) : (t.title || null),
        artist: t.existing?.artist != null ? String(t.existing.artist) : (t.artist || null),
        bpm: t.existing?.bpm != null ? String(t.existing.bpm) : null,
        key: t.existing?.key != null ? String(t.existing.key) : null,
        genre: t.existing?.genre != null ? String(t.existing.genre) : null,
        label: t.existing?.label != null ? String(t.existing.label) : null,
        year: t.existing?.year != null ? String(t.existing.year) : null,
        album: t.existing?.album != null ? String(t.existing.album) : null,
        isrc: t.existing?.isrc != null ? String(t.existing.isrc) : null,
      },
    }));

    const fields = ["title", "artist", "bpm", "key", "genre", "label", "year", "album"];
    // Only providers that have real batch search implementations in the backend.
    // Others (apple, spotify, tidal, deezer, soundcloud) are single-track via website API only.
    const providers = ["musicbrainz", "beatport"];

    const raw = await invoke<{ results: BatchTrackResult[]; cancelled: boolean }>("batch_enrich_tracks", {
      tracks: inputs,
      providers,
      fields,
      fillMode: "empty_only",
    });
    const batchResults = raw.results;
    const wasCancelled = raw.cancelled;

    // Build a source lookup from library cache
    const libraryTracks = await getLibraryTracks();
    const sourceByPath: Record<string, string> = {};
    for (const lt of libraryTracks) {
      sourceByPath[normPath(lt.file_path)] = lt.source;
    }

    const results = batchResults.map((r) => {
      const source = tracks.find(t => normPath(t.filePath) === normPath(r.file_path))?.source
        ?? sourceByPath[normPath(r.file_path)];
      if (r.suggestions.length === 0 && r.provider_matches.length === 0) {
        console.warn(`[enrichment] batch: no suggestions or provider matches for "${r.title} - ${r.artist}"`, r.file_path);
        return { analysis: null as AnalysisResult | null, error: null as string | null };
      }
      return { analysis: batchResultToAnalysis(r, source), error: null as string | null };
    });

    return { results, error: null, cancelled: wasCancelled };
  } catch (err) {
    return { results: [], error: err instanceof Error ? err.message : "Batch enrichment failed.", cancelled: false };
  }
}

// ── Delay utility for throttling ──────────────────────────────

export const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

// ── Review-phase bucketing (F-2 Layer 2) ──────────────────────

export interface BucketableItem {
  analysis: AnalysisResult | null;
  applied: boolean;
  skipped: boolean;
}

export interface EnrichBucketCounts {
  high: number;
  review: number;
  derivative: number;
}

/**
 * Tri-state bucketing of review items for the commit-moment trust surface.
 * Derivative cap wins over score: if any diff field is `is_derivative_match`,
 * the item lands in `derivative` regardless of `best_score`.
 *
 * Applied, skipped, and no-match items are excluded from all buckets.
 */
export function bucketEnrichResults(items: readonly BucketableItem[]): EnrichBucketCounts {
  let high = 0, review = 0, derivative = 0;
  for (const item of items) {
    if (item.applied || item.skipped) continue;
    const analysis = item.analysis;
    if (!analysis?.best_match) continue;
    if (analysis.diff.some(d => d.is_derivative_match)) {
      derivative++;
    } else if (analysis.best_score >= 80) {
      high++;
    } else {
      review++;
    }
  }
  return { high, review, derivative };
}

export function hasDerivativeFlag(item: BucketableItem): boolean {
  return !!item.analysis?.best_match && item.analysis.diff.some(d => d.is_derivative_match);
}
