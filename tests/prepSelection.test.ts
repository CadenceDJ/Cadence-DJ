/**
 * Tests for src/lib/prepSelection.ts — string-keyed selection helpers
 * for PrepPanel. Mirrors organizeSelection.test.ts shape since the
 * semantics are identical, just file_path-keyed instead of track-id-keyed.
 */
import { describe, it, expect } from "vitest";
import {
  selectionAfterRowClick,
  pruneSelectionToVisibleKeys,
  headerCheckboxState,
} from "../src/lib/prepSelection";

const NO_MODS = { shift: false, meta: false, ctrl: false };
const SHIFT  = { shift: true,  meta: false, ctrl: false };
const META   = { shift: false, meta: true,  ctrl: false };

describe("selectionAfterRowClick (string-keyed)", () => {
  const visible = ["/a.mp3", "/b.mp3", "/c.mp3", "/d.mp3", "/e.mp3"];

  it("plain click replaces selection and sets anchor", () => {
    const out = selectionAfterRowClick("/c.mp3", visible, new Set(["/a.mp3", "/b.mp3"]), "/b.mp3", NO_MODS);
    expect([...out.selected]).toEqual(["/c.mp3"]);
    expect(out.anchor).toBe("/c.mp3");
  });

  it("cmd-click adds to existing selection and moves anchor to clicked", () => {
    const out = selectionAfterRowClick("/d.mp3", visible, new Set(["/a.mp3", "/b.mp3"]), "/b.mp3", META);
    expect(new Set(out.selected)).toEqual(new Set(["/a.mp3", "/b.mp3", "/d.mp3"]));
    expect(out.anchor).toBe("/d.mp3");
  });

  it("cmd-click on already-selected toggles off", () => {
    const out = selectionAfterRowClick("/b.mp3", visible, new Set(["/a.mp3", "/b.mp3", "/c.mp3"]), "/c.mp3", META);
    expect(new Set(out.selected)).toEqual(new Set(["/a.mp3", "/c.mp3"]));
  });

  it("shift-click with visible anchor expands to a range and keeps the anchor", () => {
    const out = selectionAfterRowClick("/d.mp3", visible, new Set(["/b.mp3"]), "/b.mp3", SHIFT);
    expect([...out.selected]).toEqual(["/b.mp3", "/c.mp3", "/d.mp3"]);
    expect(out.anchor).toBe("/b.mp3");
  });

  it("shift-click range works in both directions", () => {
    const out = selectionAfterRowClick("/a.mp3", visible, new Set(["/d.mp3"]), "/d.mp3", SHIFT);
    expect([...out.selected]).toEqual(["/a.mp3", "/b.mp3", "/c.mp3", "/d.mp3"]);
    expect(out.anchor).toBe("/d.mp3");
  });

  it("shift-click without visible anchor degrades to plain click", () => {
    const out = selectionAfterRowClick("/c.mp3", visible, new Set(["/zzz.mp3"]), "/zzz.mp3", SHIFT);
    expect([...out.selected]).toEqual(["/c.mp3"]);
    expect(out.anchor).toBe("/c.mp3");
  });

  it("click on a key not in the visible set defensively single-selects", () => {
    const out = selectionAfterRowClick("/missing.mp3", visible, new Set(["/a.mp3"]), "/a.mp3", NO_MODS);
    expect([...out.selected]).toEqual(["/missing.mp3"]);
    expect(out.anchor).toBe("/missing.mp3");
  });
});

describe("pruneSelectionToVisibleKeys", () => {
  it("returns the SAME Set reference when nothing pruned (Object.is)", () => {
    const sel = new Set(["/a.mp3", "/b.mp3"]);
    const out = pruneSelectionToVisibleKeys(sel, ["/a.mp3", "/b.mp3", "/c.mp3"]);
    expect(out).toBe(sel);
  });

  it("returns the same empty Set when input is empty", () => {
    const empty = new Set<string>();
    const out = pruneSelectionToVisibleKeys(empty, ["/x.mp3"]);
    expect(out).toBe(empty);
  });

  it("returns a NEW pruned Set when some keys are not visible", () => {
    const sel = new Set(["/a.mp3", "/b.mp3", "/c.mp3"]);
    const out = pruneSelectionToVisibleKeys(sel, ["/a.mp3", "/c.mp3"]);
    expect(out).not.toBe(sel);
    expect(new Set(out)).toEqual(new Set(["/a.mp3", "/c.mp3"]));
  });
});

describe("headerCheckboxState (string-keyed parity)", () => {
  it.each([
    { sel: 0, total: 0, expected: "none" },
    { sel: 0, total: 5, expected: "none" },
    { sel: 5, total: 5, expected: "all" },
    { sel: 2, total: 5, expected: "some" },
    { sel: 7, total: 5, expected: "all" },
  ])("returns $expected for $sel of $total", ({ sel, total, expected }) => {
    expect(headerCheckboxState(sel, total)).toBe(expected);
  });
});
