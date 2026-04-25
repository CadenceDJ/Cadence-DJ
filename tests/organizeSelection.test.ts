/**
 * Tests for src/lib/organizeSelection.ts — Organize Slice 2.
 *
 * Anchored invariants:
 *   - Plain click → single-select + anchor at clicked.
 *   - cmd/ctrl click → toggle + anchor at clicked.
 *   - Shift click WITH visible anchor → inclusive range over visibleOrderedIds.
 *   - Shift click WITHOUT visible anchor → degrades to plain click.
 *   - Click on row not in visibleOrderedIds → defensive single-select.
 *   - pruneSelectionToVisibleIds returns the SAME Set reference when
 *     nothing was pruned (load-bearing for React effect non-loop).
 *   - getApplicableConflictIds filters to has_conflict ∧ selected, in
 *     visible row order.
 *   - headerCheckboxState handles the empty-visible edge.
 */
import { describe, it, expect } from "vitest";
import {
  selectionAfterRowClick,
  pruneSelectionToVisibleIds,
  getApplicableConflictIds,
  headerCheckboxState,
} from "../src/lib/organizeSelection";

const NO_MODS = { shift: false, meta: false, ctrl: false };
const SHIFT  = { shift: true,  meta: false, ctrl: false };
const META   = { shift: false, meta: true,  ctrl: false };
const CTRL   = { shift: false, meta: false, ctrl: true  };

describe("selectionAfterRowClick", () => {
  const visible = [10, 20, 30, 40, 50];

  it("plain click on an unselected row replaces selection and sets anchor", () => {
    const out = selectionAfterRowClick(30, visible, new Set([10, 20]), 20, NO_MODS);
    expect([...out.selected]).toEqual([30]);
    expect(out.anchor).toBe(30);
  });

  it("cmd-click adds to existing selection and moves anchor to clicked", () => {
    const out = selectionAfterRowClick(40, visible, new Set([10, 20]), 20, META);
    expect(new Set(out.selected)).toEqual(new Set([10, 20, 40]));
    expect(out.anchor).toBe(40);
  });

  it("cmd-click on already-selected row toggles it off", () => {
    const out = selectionAfterRowClick(20, visible, new Set([10, 20, 30]), 30, META);
    expect(new Set(out.selected)).toEqual(new Set([10, 30]));
    expect(out.anchor).toBe(20);
  });

  it("ctrl-click is treated the same as cmd-click", () => {
    const out = selectionAfterRowClick(40, visible, new Set([10]), 10, CTRL);
    expect(new Set(out.selected)).toEqual(new Set([10, 40]));
    expect(out.anchor).toBe(40);
  });

  it("shift-click with visible anchor expands to a range and keeps the anchor", () => {
    const out = selectionAfterRowClick(40, visible, new Set([20]), 20, SHIFT);
    expect([...out.selected]).toEqual([20, 30, 40]);
    expect(out.anchor).toBe(20);
  });

  it("shift-click range works in both directions", () => {
    const out = selectionAfterRowClick(10, visible, new Set([40]), 40, SHIFT);
    expect([...out.selected]).toEqual([10, 20, 30, 40]);
    expect(out.anchor).toBe(40);
  });

  it("shift-click replaces (not extends) the previous selection", () => {
    // User had unrelated rows selected; shift-click anchors-to-clicked
    // range and discards the previously-selected non-range items.
    const out = selectionAfterRowClick(30, visible, new Set([10, 50]), 20, SHIFT);
    expect([...out.selected]).toEqual([20, 30]);
    expect(out.anchor).toBe(20);
  });

  it("shift-click without a visible anchor degrades to plain click", () => {
    const out = selectionAfterRowClick(30, visible, new Set([99]), 99, SHIFT);
    expect([...out.selected]).toEqual([30]);
    expect(out.anchor).toBe(30);
  });

  it("shift-click with null anchor degrades to plain click", () => {
    const out = selectionAfterRowClick(30, visible, new Set(), null, SHIFT);
    expect([...out.selected]).toEqual([30]);
    expect(out.anchor).toBe(30);
  });

  it("click on a row not in the visible set defensively single-selects", () => {
    const out = selectionAfterRowClick(999, visible, new Set([10, 20]), 20, NO_MODS);
    expect([...out.selected]).toEqual([999]);
    expect(out.anchor).toBe(999);
  });
});

describe("pruneSelectionToVisibleIds", () => {
  it("returns the same empty Set reference when input is empty", () => {
    const empty = new Set<number>();
    const out = pruneSelectionToVisibleIds(empty, [1, 2, 3]);
    expect(out).toBe(empty);
  });

  it("returns the SAME Set reference when nothing needed pruning", () => {
    const sel = new Set([10, 20]);
    const out = pruneSelectionToVisibleIds(sel, [10, 20, 30]);
    expect(out).toBe(sel); // Object.is identity — load-bearing for React effects
  });

  it("returns a NEW pruned Set when some ids are not visible", () => {
    const sel = new Set([10, 20, 30]);
    const out = pruneSelectionToVisibleIds(sel, [10, 30]);
    expect(out).not.toBe(sel);
    expect(new Set(out)).toEqual(new Set([10, 30]));
  });

  it("returns an empty Set when no selected ids are visible", () => {
    const sel = new Set([10, 20]);
    const out = pruneSelectionToVisibleIds(sel, [40, 50]);
    expect(out.size).toBe(0);
  });
});

describe("getApplicableConflictIds", () => {
  const rows = [
    { id: 1, has_conflict: true  },
    { id: 2, has_conflict: false },
    { id: 3, has_conflict: true  },
    { id: 4, has_conflict: true  },
    { id: 5, has_conflict: false },
  ];

  it("returns conflict ids that are also in selection, in visible row order", () => {
    const out = getApplicableConflictIds(new Set([1, 3, 5]), rows);
    expect(out).toEqual([1, 3]);
  });

  it("ignores selected non-conflict rows silently", () => {
    const out = getApplicableConflictIds(new Set([2, 5]), rows);
    expect(out).toEqual([]);
  });

  it("returns empty for empty selection", () => {
    expect(getApplicableConflictIds(new Set(), rows)).toEqual([]);
  });

  it("ignores selected ids not present in the visible row set", () => {
    const out = getApplicableConflictIds(new Set([1, 999]), rows);
    expect(out).toEqual([1]);
  });

  it("supports source-qualified string ids for Both-library rows", () => {
    const bothRows = [
      { id: "rekordbox:1", has_conflict: true },
      { id: "serato:1", has_conflict: true },
    ];
    const out = getApplicableConflictIds(new Set(["rekordbox:1"]), bothRows);
    expect(out).toEqual(["rekordbox:1"]);
  });
});

describe("headerCheckboxState", () => {
  it("returns 'none' for an empty visible set even if 'all' would be vacuously true", () => {
    expect(headerCheckboxState(0, 0)).toBe("none");
  });

  it("returns 'none' when nothing visible is selected", () => {
    expect(headerCheckboxState(0, 5)).toBe("none");
  });

  it("returns 'all' when every visible row is selected", () => {
    expect(headerCheckboxState(5, 5)).toBe("all");
  });

  it("returns 'some' when partially selected", () => {
    expect(headerCheckboxState(2, 5)).toBe("some");
  });

  it("treats over-count (selectable extras pruned later) as 'all'", () => {
    expect(headerCheckboxState(7, 5)).toBe("all");
  });
});
