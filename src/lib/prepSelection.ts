/**
 * PrepPanel selection helpers — string (file_path) keyed mirror of
 * src/lib/organizeSelection.ts. Same semantics, same Object.is-stable
 * prune contract, same shift-click range invariant against the visible
 * ordered set.
 *
 * Kept as a parallel file rather than a generic so call sites at both
 * panels stay simple at the type-inference layer (and both panels can
 * iterate independently without breaking the other).
 */

export interface ClickModifiers {
  shift: boolean;
  meta: boolean;
  ctrl: boolean;
}

export interface SelectionUpdate {
  selected: Set<string>;
  anchor: string;
}

export type HeaderCheckboxState = "none" | "some" | "all";

/**
 * See organizeSelection.ts for the full semantics. Same priority order:
 *   1. shift+click WITH visible anchor → range over visibleOrderedKeys.
 *   2. shift+click without visible anchor → plain click.
 *   3. cmd/ctrl+click → toggle this key; anchor moves here.
 *   4. plain click → single-select; anchor moves here.
 *
 * Visible-only contract: the returned set never contains a key that is
 * absent from `visibleOrderedKeys`.
 */
export function selectionAfterRowClick(
  clickedKey: string,
  visibleOrderedKeys: readonly string[],
  prevSelected: ReadonlySet<string>,
  prevAnchor: string | null,
  modifiers: ClickModifiers,
): SelectionUpdate {
  const visible = new Set(visibleOrderedKeys);
  if (!visible.has(clickedKey)) {
    return { selected: new Set([clickedKey]), anchor: clickedKey };
  }

  const anchorVisible = prevAnchor !== null && visible.has(prevAnchor);

  if (modifiers.shift && anchorVisible && prevAnchor !== null) {
    const anchorIdx = visibleOrderedKeys.indexOf(prevAnchor);
    const clickIdx = visibleOrderedKeys.indexOf(clickedKey);
    const lo = Math.min(anchorIdx, clickIdx);
    const hi = Math.max(anchorIdx, clickIdx);
    const next = new Set<string>();
    for (let i = lo; i <= hi; i += 1) next.add(visibleOrderedKeys[i]!);
    return { selected: next, anchor: prevAnchor };
  }

  if (modifiers.meta || modifiers.ctrl) {
    const next = new Set(prevSelected);
    if (next.has(clickedKey)) next.delete(clickedKey); else next.add(clickedKey);
    return { selected: next, anchor: clickedKey };
  }

  return { selected: new Set([clickedKey]), anchor: clickedKey };
}

/**
 * Returns the SAME Set reference when nothing was pruned — load-bearing
 * for React effects that wrap this in `setSelected(prev => prune(...))`.
 */
export function pruneSelectionToVisibleKeys(
  selected: ReadonlySet<string>,
  visibleKeys: readonly string[],
): Set<string> {
  if (selected.size === 0) return selected as Set<string>;
  const visible = new Set(visibleKeys);
  let prunedAny = false;
  for (const k of selected) {
    if (!visible.has(k)) { prunedAny = true; break; }
  }
  if (!prunedAny) return selected as Set<string>;
  const next = new Set<string>();
  for (const k of selected) if (visible.has(k)) next.add(k);
  return next;
}

export function headerCheckboxState(
  visibleSelectedCount: number,
  visibleTotal: number,
): HeaderCheckboxState {
  if (visibleTotal === 0) return "none";
  if (visibleSelectedCount === 0) return "none";
  if (visibleSelectedCount >= visibleTotal) return "all";
  return "some";
}
