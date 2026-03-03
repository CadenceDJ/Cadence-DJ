/**
 * Canonical tooltip registry & selection logic.
 * Single source of truth — consumed by TooltipSystem, driven by onboarding prefs.
 */

export type TooltipAnchor =
  | "sidebar-health"
  | "sidebar-library"
  | "sidebar-prep"
  | "toolbar-publish";

export type TooltipId =
  | "clean-library"
  | "audio-quality"
  | "analyze-tracks"
  | "build-sets"
  | "sync-rekordbox"
  | "organize-playlists";

export interface Tooltip {
  id:       TooltipId;
  title:    string;
  body:     string;
  anchor:   TooltipAnchor;
  arrowDir: "right" | "left" | "top" | "bottom";
}

// ── Maps onboarding feature IDs → tooltip IDs ───────────
const FEATURE_TO_TOOLTIP: Record<string, TooltipId> = {
  clean:    "clean-library",
  quality:  "audio-quality",
  analyze:  "analyze-tracks",
  sets:     "build-sets",
  organize: "organize-playlists",
  sync:     "sync-rekordbox",
};

// ── Single source of truth for all tooltip copy + targets ──
export const TOOLTIP_REGISTRY: Record<TooltipId, Tooltip> = {
  "clean-library": {
    id: "clean-library",
    title: "Your cleanup cockpit",
    body: "Health shows every library issue \u2014 duplicates, orphans, missing files \u2014 with counts updated live. Amber badges mean attention needed.",
    anchor: "sidebar-health",
    arrowDir: "right",
  },
  "audio-quality": {
    id: "audio-quality",
    title: "Quality gate",
    body: "Low Quality flags tracks below 320kbps or with clipping. Objective signal metrics only \u2014 nothing subjective, no guessing.",
    anchor: "sidebar-health",
    arrowDir: "right",
  },
  "analyze-tracks": {
    id: "analyze-tracks",
    title: "Analysis on demand",
    body: "BPM, key, and beatgrid run only when you ask. Nothing silent, nothing automatic. You control when analysis happens.",
    anchor: "toolbar-publish",
    arrowDir: "bottom",
  },
  "build-sets": {
    id: "build-sets",
    title: "Build better sets",
    body: "Prep is your gig cockpit. Seed a playlist, get key-compatible suggestions \u2014 all explained, all reversible.",
    anchor: "sidebar-prep",
    arrowDir: "right",
  },
  "sync-rekordbox": {
    id: "sync-rekordbox",
    title: "Publish to rekordbox",
    body: "When ready, Publish sends your library to rekordbox via XML. Always a diff preview first \u2014 never a surprise.",
    anchor: "toolbar-publish",
    arrowDir: "bottom",
  },
  "organize-playlists": {
    id: "organize-playlists",
    title: "Playlists & crates",
    body: "All playlists live in Library. Drag, nest, reorganize \u2014 they sync to rekordbox and Serato on the next Publish.",
    anchor: "sidebar-library",
    arrowDir: "right",
  },
};

// Order matters — these fill gaps when user picked fewer than 3 features
const FALLBACK_ORDER: TooltipId[] = [
  "organize-playlists",
  "clean-library",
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

  // Map onboarding feature IDs → tooltip IDs, skip dismissed
  const mapped = topFeatures
    .map(f => FEATURE_TO_TOOLTIP[f])
    .filter((id): id is TooltipId => id != null && !dismissed.has(id));

  // Start from mapped picks, or fall back entirely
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
