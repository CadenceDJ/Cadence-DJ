/**
 * Tests for buildDupCleanupSubstitutes — the C-3/C-14 preservation contract.
 *
 * The helper builds a { removed_path → kept_path } map that the Rust IPCs
 * use to UPDATE playlist/crate references during duplicate cleanup, instead
 * of bare-DELETE'ing them. Pins the invariants so a future regression that
 * silently strips DJ playlist intent cannot land without these tests failing.
 */
import { describe, it, expect } from "vitest";
import {
  buildDupCleanupSubstitutes,
  type ClusterDecision,
  type DuplicateCluster,
  type DuplicateTrack,
} from "../src/lib/duplicates";

function track(file_path: string, sources: string[] = ["rb", "sr"]): DuplicateTrack {
  return {
    title: "t",
    artist: "a",
    bpm: "120",
    key: "1A",
    duration: "3:00",
    genre: "House",
    bitrate: 320,
    file_path,
    sources,
    sampleRate: 44100,
    dateAdded: "2026-01-01",
    fileSize: 1000,
    pathDepth: 3,
  };
}

function cluster(id: string, tracks: DuplicateTrack[], recommendedKeepIdx = 0): DuplicateCluster {
  return { id, match_type: "content", tracks, recommendedKeepIdx };
}

function decision(keepIdx: number, removed: number[]): ClusterDecision {
  const removals: ClusterDecision["removals"] = {};
  for (const i of removed) {
    removals[i] = { removeFromRb: true, removeFromSr: true, moveToTrash: false };
  }
  return { keepIdx, removals };
}

describe("buildDupCleanupSubstitutes", () => {
  it("returns empty map when no clusters", () => {
    expect(buildDupCleanupSubstitutes([], {})).toEqual({});
  });

  it("returns empty map when cluster has no decision", () => {
    const c = cluster("c1", [track("/A.mp3"), track("/B.mp3")]);
    expect(buildDupCleanupSubstitutes([c], {})).toEqual({});
  });

  it("returns empty map when keepIdx track is itself flagged for removal (defensive)", () => {
    const c = cluster("c1", [track("/A.mp3"), track("/B.mp3")]);
    expect(buildDupCleanupSubstitutes([c], { c1: decision(0, [0]) })).toEqual({});
  });

  it("emits one substitute when removing a non-kept track", () => {
    const c = cluster("c1", [track("/A.mp3"), track("/B.mp3")]);
    expect(buildDupCleanupSubstitutes([c], { c1: decision(0, [1]) })).toEqual({
      "/B.mp3": "/A.mp3",
    });
  });

  it("emits multiple substitutes for multi-track clusters", () => {
    const c = cluster("c1", [track("/A.mp3"), track("/B.mp3"), track("/C.mp3")]);
    expect(buildDupCleanupSubstitutes([c], { c1: decision(1, [0, 2]) })).toEqual({
      "/A.mp3": "/B.mp3",
      "/C.mp3": "/B.mp3",
    });
  });

  it("skips clusters with keepIdx out of range (no error, no substitute)", () => {
    const c = cluster("c1", [track("/A.mp3"), track("/B.mp3")]);
    expect(buildDupCleanupSubstitutes([c], { c1: decision(99, [0]) })).toEqual({});
  });

  it("skips substitute when kept_path equals removed_path (idempotent self)", () => {
    const c = cluster("c1", [track("/SAME.mp3"), track("/SAME.mp3")]);
    expect(buildDupCleanupSubstitutes([c], { c1: decision(0, [1]) })).toEqual({});
  });

  it("filters by scopeIds when provided", () => {
    const c1 = cluster("c1", [track("/A.mp3"), track("/B.mp3")]);
    const c2 = cluster("c2", [track("/X.mp3"), track("/Y.mp3")]);
    const decisions = {
      c1: decision(0, [1]),
      c2: decision(0, [1]),
    };
    expect(buildDupCleanupSubstitutes([c1, c2], decisions, new Set(["c1"]))).toEqual({
      "/B.mp3": "/A.mp3",
    });
  });

  it("returns last-wins when same removed_path appears in multiple clusters (deterministic)", () => {
    // Pathological but guards against silent ambiguity: same path resolved
    // by the last cluster iteration. Order is iteration order of the input array.
    const c1 = cluster("c1", [track("/A.mp3"), track("/DUP.mp3")]);
    const c2 = cluster("c2", [track("/B.mp3"), track("/DUP.mp3")]);
    const decisions = {
      c1: decision(0, [1]),
      c2: decision(0, [1]),
    };
    const result = buildDupCleanupSubstitutes([c1, c2], decisions);
    expect(result["/DUP.mp3"]).toBe("/B.mp3");
  });

  it("ignores tracks not flagged for removal", () => {
    const c = cluster("c1", [track("/A.mp3"), track("/B.mp3"), track("/C.mp3")]);
    // only B is removed; C kept untouched
    expect(buildDupCleanupSubstitutes([c], { c1: decision(0, [1]) })).toEqual({
      "/B.mp3": "/A.mp3",
    });
  });
});
