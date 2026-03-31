/**
 * Canonical tooltip registry & selection logic.
 * Single source of truth — consumed by TooltipSystem, driven by onboarding prefs.
 */

// Anchors match data-nav-id attributes on actual sidebar/toolbar elements
export type TooltipAnchor =
  | "nav-health-overview"
  | "nav-health-duplicates"
  | "nav-health-quality"
  | "nav-health-missing-tags"
  | "nav-health-missing-files"
  | "nav-health-orphans"
  | "nav-library-all"
  | "nav-prep-sets"
  | "nav-organize"
  | "nav-settings";

export type TooltipId =
  | "clean-library"
  | "audio-quality"
  | "analyze-tracks"
  | "build-sets"
  | "sync-rekordbox"
  | "organize-files"
  | "find-duplicates"
  | "missing-tags"
  | "missing-files"
  | "orphaned-files";

export interface Tooltip {
  id:       TooltipId;
  title:    string;
  body:     string;
  anchor:   TooltipAnchor;
}

// ── Maps onboarding feature IDs → tooltip IDs ───────────
const FEATURE_TO_TOOLTIP: Record<string, TooltipId> = {
  duplicates:      "find-duplicates",
  quality:         "audio-quality",
  "missing-tags":  "missing-tags",
  "missing-files": "missing-files",
  orphans:         "orphaned-files",
  organize:        "organize-files",
  sync:            "sync-rekordbox",
  sets:            "build-sets",
  // Legacy mappings for older saved prefs
  clean:           "clean-library",
  analyze:         "analyze-tracks",
};

// ── Single source of truth for all tooltip copy + targets ──
export const TOOLTIP_REGISTRY: Record<TooltipId, Tooltip> = {
  "clean-library": {
    id: "clean-library",
    title: "Your cleanup cockpit",
    body: "Health Overview shows every library issue — duplicates, orphans, missing files — with live counts and one-click drilldowns.",
    anchor: "nav-health-overview",
  },
  "audio-quality": {
    id: "audio-quality",
    title: "Quality gate",
    body: "Low Quality flags lossy tracks below your kbps threshold (default 320). Adjust in Settings. Lossless is always excluded.",
    anchor: "nav-health-quality",
  },
  "analyze-tracks": {
    id: "analyze-tracks",
    title: "Analysis on demand",
    body: "BPM, key, and beatgrid analysis runs only when you ask. Hit Run Full Analysis from Health Overview.",
    anchor: "nav-health-overview",
  },
  "build-sets": {
    id: "build-sets",
    title: "AI Set Builder",
    body: "Seed a playlist, get key-compatible suggestions and energy-flow ordering. Your gig prep cockpit.",
    anchor: "nav-prep-sets",
  },
  "sync-rekordbox": {
    id: "sync-rekordbox",
    title: "Sync with DJ apps",
    body: "Push changes back to rekordbox and Serato from Settings. Always a diff preview first — never a surprise.",
    anchor: "nav-settings",
  },
  "organize-files": {
    id: "organize-files",
    title: "File Consolidator",
    body: "Move scattered audio files into a clean folder structure. Preview every change before anything moves.",
    anchor: "nav-organize",
  },
  "find-duplicates": {
    id: "find-duplicates",
    title: "Duplicate Detection",
    body: "Scans your library for duplicate tracks by filename, metadata, and audio fingerprint. Review and safely remove duplicates.",
    anchor: "nav-health-duplicates",
  },
  "missing-tags": {
    id: "missing-tags",
    title: "Missing Tags",
    body: "Surfaces tracks with incomplete metadata — missing title, artist, BPM, or key. Fix them inline or in batch.",
    anchor: "nav-health-missing-tags",
  },
  "missing-files": {
    id: "missing-files",
    title: "Missing Files",
    body: "Locates tracks whose audio files have moved or vanished. Relink them or clean up dead references.",
    anchor: "nav-health-missing-files",
  },
  "orphaned-files": {
    id: "orphaned-files",
    title: "Unplayed in Software",
    body: "Finds tracks with zero plays in rekordbox or Serato. Tracks played on CDJs/XDJs via USB export may not be counted.",
    anchor: "nav-health-orphans",
  },
};

// Order matters — these fill gaps when user picked fewer than 3 features
const FALLBACK_ORDER: TooltipId[] = [
  "find-duplicates",
  "audio-quality",
  "organize-files",
  "missing-tags",
  "sync-rekordbox",
  "clean-library",
];

/**
 * Pick up to 3 tooltips based on the user's onboarding "whatMattersMost"
 * selections, filtering out any already-dismissed IDs.
 */
export function selectTooltips(
  topFeatures: string[],
  dismissedIds: TooltipId[] = [],
): Tooltip[] {
  const dismissed = new Set<string>(dismissedIds);

  const mapped = topFeatures
    .map(f => FEATURE_TO_TOOLTIP[f])
    .filter((id): id is TooltipId => id != null && !dismissed.has(id));

  const ids: TooltipId[] = mapped.length > 0
    ? [...mapped]
    : FALLBACK_ORDER.filter(id => !dismissed.has(id));

  // Pad to 3 with fallbacks that have different anchors
  if (ids.length < 3) {
    const usedAnchors = new Set(ids.map(id => TOOLTIP_REGISTRY[id].anchor));
    for (const fid of FALLBACK_ORDER) {
      if (ids.length >= 3) break;
      if (ids.includes(fid) || dismissed.has(fid)) continue;
      if (!usedAnchors.has(TOOLTIP_REGISTRY[fid].anchor)) {
        ids.push(fid);
        usedAnchors.add(TOOLTIP_REGISTRY[fid].anchor);
      }
    }
  }

  return ids.slice(0, 3).map(id => TOOLTIP_REGISTRY[id]);
}
