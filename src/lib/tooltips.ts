/**
 * Canonical tooltip registry & selection logic.
 * Single source of truth — consumed by TooltipSystem, driven by onboarding prefs.
 */

// Anchors match data-nav-id attributes on actual sidebar/toolbar elements
export type TooltipAnchor =
  | "nav-health-overview"
  | "nav-health-quality"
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
  | "organize-files";

export interface Tooltip {
  id:       TooltipId;
  title:    string;
  body:     string;
  anchor:   TooltipAnchor;
}

// ── Maps onboarding feature IDs → tooltip IDs ───────────
const FEATURE_TO_TOOLTIP: Record<string, TooltipId> = {
  clean:    "clean-library",
  quality:  "audio-quality",
  analyze:  "analyze-tracks",
  sets:     "build-sets",
  organize: "organize-files",
  sync:     "sync-rekordbox",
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
};

// Order matters — these fill gaps when user picked fewer than 3 features
const FALLBACK_ORDER: TooltipId[] = [
  "clean-library",
  "organize-files",
  "sync-rekordbox",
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
