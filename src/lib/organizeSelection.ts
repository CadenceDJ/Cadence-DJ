/**
 * Organize Slice 2 selection helpers.
 *
 * Pure functions backing the preview-table selection model. Mirrors the
 * shape of src/lib/selection.ts (which is string-keyed for paths) but is
 * keyed by row identity because OrganizePanel must distinguish equal
 * numeric `track_id` values from different library sources in Both mode.
 *
 * The same load-bearing invariant applies: pruneSelectionToVisibleIds
 * returns the ORIGINAL Set reference when nothing was pruned, so React
 * effects relying on Object.is equality cannot render-loop.
 */

export interface ClickModifiers {
  shift: boolean;
  meta: boolean;  // ⌘ on macOS
  ctrl: boolean;  // Control key (used for cross-platform multi-toggle)
}

export type OrganizeSelectionId = string | number;

export interface SelectionUpdate<T extends OrganizeSelectionId = number> {
  selected: Set<T>;
  anchor: T;
}

/**
 * Compute the next selection set + anchor for a row click, given the
 * current state and modifiers. Pure — no DOM, no React.
 *
 * Semantics, in priority order:
 *   1. shift+click WITH a still-visible anchor → range from anchor to
 *      clicked id, both inclusive, ordered by visibleOrderedIds.
 *      Replaces the previous selection (mirrors macOS list behavior).
 *      Anchor stays at its previous value so the user can extend in
 *      either direction with successive shift-clicks.
 *   2. shift+click without a visible anchor → fall through to plain
 *      click semantics (single-select on this row, set anchor here).
 *   3. cmd+click (or ctrl+click) → toggle this id; anchor moves to
 *      clicked id so a subsequent shift-click ranges from here.
 *   4. plain click → single-select this id; anchor moves here.
 *
 * Visible-only contract: range expansion and toggle only emit ids that
 * appear in `visibleOrderedIds`. Hidden rows can never enter the set
 * via this helper.
 */
export function selectionAfterRowClick<T extends OrganizeSelectionId>(
  clickedId: T,
  visibleOrderedIds: readonly T[],
  prevSelected: ReadonlySet<T>,
  prevAnchor: T | null,
  modifiers: ClickModifiers,
): SelectionUpdate<T> {
  const visibleSet = new Set(visibleOrderedIds);
  // If the click is on a row that's not even in the visible set,
  // collapse to single-select on the clicked id (defensive — should not
  // happen in normal UI flow but the call site can't always guarantee
  // it under filter races).
  if (!visibleSet.has(clickedId)) {
    return { selected: new Set([clickedId]), anchor: clickedId };
  }

  const anchorVisible = prevAnchor !== null && visibleSet.has(prevAnchor);

  if (modifiers.shift && anchorVisible && prevAnchor !== null) {
    const anchorIdx = visibleOrderedIds.indexOf(prevAnchor);
    const clickIdx = visibleOrderedIds.indexOf(clickedId);
    const lo = Math.min(anchorIdx, clickIdx);
    const hi = Math.max(anchorIdx, clickIdx);
    const next = new Set<T>();
    for (let i = lo; i <= hi; i += 1) next.add(visibleOrderedIds[i]!);
    // Anchor stays at prevAnchor — extend-from-original-anchor convention.
    return { selected: next, anchor: prevAnchor };
  }

  if (modifiers.meta || modifiers.ctrl) {
    const next = new Set(prevSelected);
    if (next.has(clickedId)) next.delete(clickedId); else next.add(clickedId);
    return { selected: next, anchor: clickedId };
  }

  // Plain click — single select.
  return { selected: new Set([clickedId]), anchor: clickedId };
}

/**
 * Prune the selection set to ids that still appear in the visible set.
 *
 * Returns the original Set reference when nothing was pruned — load-bearing
 * for React effects that call `setSelected(prev => prune(...))` and rely
 * on Object.is equality to avoid re-firing every render.
 */
export function pruneSelectionToVisibleIds<T extends OrganizeSelectionId>(
  selected: ReadonlySet<T>,
  visibleIds: readonly T[],
): Set<T> {
  if (selected.size === 0) return selected as Set<T>;
  const visible = new Set(visibleIds);
  let prunedAny = false;
  for (const id of selected) {
    if (!visible.has(id)) { prunedAny = true; break; }
  }
  if (!prunedAny) return selected as Set<T>;
  const next = new Set<T>();
  for (const id of selected) if (visible.has(id)) next.add(id);
  return next;
}

interface ConflictRowLike<T extends OrganizeSelectionId = OrganizeSelectionId> {
  id: T;
  has_conflict: boolean;
}

/**
 * Filter a selection set to only the ids of rows that have a conflict
 * AND are present in the visible filtered set. Used to compute the
 * truthful action-count label for the "Apply to selected" band, and
 * to drive the actual resolution writes.
 *
 * Non-conflict rows in the selection are silently ignored — selecting
 * them carries no penalty and no surprise behavior; bulk-apply just
 * doesn't act on them.
 */
export function getApplicableConflictIds<T extends OrganizeSelectionId>(
  selected: ReadonlySet<T>,
  visibleRows: ReadonlyArray<ConflictRowLike<T>>,
): T[] {
  const out: T[] = [];
  for (const row of visibleRows) {
    if (row.has_conflict && selected.has(row.id)) out.push(row.id);
  }
  return out;
}

/**
 * Compute the header-checkbox tri-state given the visible row count and
 * how many of those rows are currently selected.
 *
 *   "none" → empty checkbox
 *   "some" → indeterminate (dash)
 *   "all"  → filled
 *
 * Visible count of zero collapses to "none" so an empty filter doesn't
 * paint the header as "all selected" via vacuously-true logic.
 */
export type HeaderCheckboxState = "none" | "some" | "all";

export function headerCheckboxState(
  visibleSelectedCount: number,
  visibleTotal: number,
): HeaderCheckboxState {
  if (visibleTotal === 0) return "none";
  if (visibleSelectedCount === 0) return "none";
  if (visibleSelectedCount >= visibleTotal) return "all";
  return "some";
}
