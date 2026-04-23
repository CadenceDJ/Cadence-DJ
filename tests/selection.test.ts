/**
 * Tests for src/lib/selection.ts pure helpers.
 *
 * Critical invariant: pruneSelectionToVisible MUST return the original Set
 * reference when nothing was pruned, because React effects rely on Object.is
 * equality to avoid render loops.
 */
import { describe, it, expect } from "vitest";
import { pruneSelectionToVisible } from "../src/lib/selection";

describe("pruneSelectionToVisible", () => {
  it("returns the same empty Set when selected is empty", () => {
    const selected = new Set<string>();
    const result = pruneSelectionToVisible(selected, ["/a", "/b"]);
    expect(result).toBe(selected);
  });

  it("returns the same Set when every selected path is visible", () => {
    const selected = new Set(["/a", "/b"]);
    const result = pruneSelectionToVisible(selected, ["/a", "/b", "/c"]);
    expect(result).toBe(selected);
    expect(result.size).toBe(2);
  });

  it("returns a new pruned Set when some selected paths are hidden", () => {
    const selected = new Set(["/a", "/b", "/c"]);
    const result = pruneSelectionToVisible(selected, ["/a", "/c"]);
    expect(result).not.toBe(selected);
    expect(result.size).toBe(2);
    expect(result.has("/a")).toBe(true);
    expect(result.has("/c")).toBe(true);
    expect(result.has("/b")).toBe(false);
  });

  it("returns an empty Set when no selected paths are visible", () => {
    const selected = new Set(["/a", "/b"]);
    const result = pruneSelectionToVisible(selected, ["/c", "/d"]);
    expect(result).not.toBe(selected);
    expect(result.size).toBe(0);
  });

  it("returns an empty Set when visible is empty and selected is non-empty", () => {
    const selected = new Set(["/a", "/b"]);
    const result = pruneSelectionToVisible(selected, []);
    expect(result).not.toBe(selected);
    expect(result.size).toBe(0);
  });

  it("preserves identity across realistic React effect call pattern", () => {
    // Simulates: setSelectedPaths(prev => prune(prev, visible))
    // When nothing changes, React must short-circuit via Object.is.
    const selected = new Set(["/track1.mp3", "/track2.mp3"]);
    const visible = ["/track1.mp3", "/track2.mp3", "/track3.mp3"];
    const r1 = pruneSelectionToVisible(selected, visible);
    const r2 = pruneSelectionToVisible(r1, visible);
    expect(r1).toBe(selected);
    expect(r2).toBe(r1);
  });
});
