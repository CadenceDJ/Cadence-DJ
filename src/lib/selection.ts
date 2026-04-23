/**
 * Selection helpers — Flow Slice 1B.
 *
 * Pure functions for managing multi-select state across Health drilldowns
 * (and future surfaces that adopt the SelectAllControl primitive).
 */

/**
 * Prune a selection set to only paths that still exist in the visible set.
 *
 * Returns the **original Set reference** when nothing was pruned. This is
 * load-bearing: React effects that call `setSelectedPaths(prev => prune(...))`
 * rely on Object.is equality to avoid render loops. Returning a new Set with
 * the same contents would re-fire the effect endlessly.
 */
export function pruneSelectionToVisible(
  selected: ReadonlySet<string>,
  visiblePaths: readonly string[],
): Set<string> {
  if (selected.size === 0) return selected as Set<string>;
  const visible = new Set(visiblePaths);
  let prunedAny = false;
  for (const path of selected) {
    if (!visible.has(path)) {
      prunedAny = true;
      break;
    }
  }
  if (!prunedAny) return selected as Set<string>;
  const next = new Set<string>();
  for (const path of selected) {
    if (visible.has(path)) next.add(path);
  }
  return next;
}
