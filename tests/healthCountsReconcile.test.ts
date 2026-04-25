/**
 * Tests for src/lib/healthCountsReconcile.ts — Trust Risk #14 fallback
 * contract. Pins the composition rule so a future regression where (e.g.)
 * a rejected live result silently zeroes the displayed count cannot
 * land without these tests failing.
 */
import { describe, it, expect } from "vitest";
import {
  liveOrSnapshot,
  reconcileHealthCounts,
} from "../src/lib/healthCountsReconcile";
import type { HealthCounts } from "../src/AppShell";

const SNAPSHOT: HealthCounts = {
  duplicates: 17,
  quality: 42,
  missingTags: 8,
  missingFiles: 3,
  orphans: 25,
  unknownArtists: 6,
  metadata: 11,
};

function fulfilled(n: number): PromiseSettledResult<unknown[]> {
  return { status: "fulfilled", value: Array.from({ length: n }, (_, i) => i) };
}
function rejected(): PromiseSettledResult<unknown[]> {
  return { status: "rejected", reason: new Error("boom") };
}

describe("liveOrSnapshot", () => {
  it("returns the live array length when fulfilled", () => {
    expect(liveOrSnapshot(fulfilled(0), 99)).toBe(0);
    expect(liveOrSnapshot(fulfilled(7), 99)).toBe(7);
  });

  it("falls back to the snapshot value when rejected", () => {
    expect(liveOrSnapshot(rejected(), 99)).toBe(99);
    expect(liveOrSnapshot(rejected(), 0)).toBe(0);
  });
});

describe("reconcileHealthCounts", () => {
  it("overrides all four lite categories with live values when all fulfilled", () => {
    const out = reconcileHealthCounts(SNAPSHOT, {
      quality:      fulfilled(35),  // dropped from 42 (3 fixes)
      missingTags:  fulfilled(7),   // dropped from 8 (1 fix)
      missingFiles: fulfilled(3),   // unchanged
      orphans:      fulfilled(25),  // unchanged
    });
    expect(out.quality).toBe(35);
    expect(out.missingTags).toBe(7);
    expect(out.missingFiles).toBe(3);
    expect(out.orphans).toBe(25);
  });

  it("preserves heavy categories from snapshot regardless of live results", () => {
    const out = reconcileHealthCounts(SNAPSHOT, {
      quality:      fulfilled(35),
      missingTags:  fulfilled(7),
      missingFiles: fulfilled(3),
      orphans:      fulfilled(25),
    });
    expect(out.duplicates).toBe(SNAPSHOT.duplicates);
    expect(out.unknownArtists).toBe(SNAPSHOT.unknownArtists);
    expect(out.metadata).toBe(SNAPSHOT.metadata);
  });

  it("falls back per-category when individual live invokes reject", () => {
    const out = reconcileHealthCounts(SNAPSHOT, {
      quality:      rejected(),         // → snapshot.quality (42)
      missingTags:  fulfilled(7),       // → live (7)
      missingFiles: rejected(),         // → snapshot.missingFiles (3)
      orphans:      fulfilled(20),      // → live (20)
    });
    expect(out.quality).toBe(42);
    expect(out.missingTags).toBe(7);
    expect(out.missingFiles).toBe(3);
    expect(out.orphans).toBe(20);
  });

  it("preserves all lite categories from snapshot when every live invoke rejects", () => {
    const out = reconcileHealthCounts(SNAPSHOT, {
      quality:      rejected(),
      missingTags:  rejected(),
      missingFiles: rejected(),
      orphans:      rejected(),
    });
    // No tearing: counts equal snapshot exactly.
    expect(out).toEqual(SNAPSHOT);
  });

  it("never zeroes the displayed count just because a live invoke rejected", () => {
    // The trust crack we're guarding: rejected → 0 would visibly tear
    // the sidebar to "0 quality issues" right after a fix. Snapshot
    // fallback prevents that.
    const out = reconcileHealthCounts(SNAPSHOT, {
      quality:      rejected(),
      missingTags:  rejected(),
      missingFiles: rejected(),
      orphans:      rejected(),
    });
    expect(out.quality).toBeGreaterThan(0);
    expect(out.orphans).toBeGreaterThan(0);
  });

  it("a live empty array (genuine zero) overrides the snapshot — distinguishes empty from rejected", () => {
    // Critical: when the user has fixed every quality issue, the live
    // invoke returns []. Sidebar should show 0, not the stale snapshot
    // value. This is the success case the user expects to see.
    const out = reconcileHealthCounts(SNAPSHOT, {
      quality:      fulfilled(0),
      missingTags:  fulfilled(0),
      missingFiles: fulfilled(0),
      orphans:      fulfilled(0),
    });
    expect(out.quality).toBe(0);
    expect(out.missingTags).toBe(0);
    expect(out.missingFiles).toBe(0);
    expect(out.orphans).toBe(0);
    // Heavy categories still preserved from snapshot.
    expect(out.duplicates).toBe(SNAPSHOT.duplicates);
    expect(out.metadata).toBe(SNAPSHOT.metadata);
  });
});
