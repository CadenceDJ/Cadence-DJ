/**
 * Tests for src/lib/syncConflicts.ts — Sync Conflicts Slice 2 gap-fill helper.
 *
 * Anchored invariants — the safe-action invariant is the entire point of
 * this slice, so the test surface is broad on purpose:
 *   - use_value is never empty after trim (no silent overwrite of real data).
 *   - target is always the side that was empty (writes only fill gaps).
 *   - Whitespace-only is treated as empty.
 *   - Mismatch conflicts (both sides filled) are dropped.
 *   - Both-empty conflicts are dropped.
 *   - Unsupported fields are dropped (Rust write path supports 5).
 *   - Tracks with no detail entry are skipped silently.
 *   - Path normalization mirrors HealthPanel's syncDetails key convention.
 */
import { describe, it, expect } from "vitest";
import {
  buildGapFillItems,
  syncDetailsKey,
  type GapFillItem,
} from "../src/lib/syncConflicts";

interface Detail {
  file_path: string;
  conflicts: { field: string; rb_value: string; sr_value: string }[];
}

function makeDetails(...details: Detail[]): Map<string, Detail> {
  const m = new Map<string, Detail>();
  for (const d of details) m.set(syncDetailsKey(d.file_path), d);
  return m;
}

describe("syncDetailsKey", () => {
  it("lowercases and forward-slashes paths to match HealthPanel's lookup convention", () => {
    expect(syncDetailsKey("C:\\Users\\Nadim\\Music\\Track.MP3")).toBe("c:/users/nadim/music/track.mp3");
    expect(syncDetailsKey("/Users/nadim/Music/Track.MP3")).toBe("/users/nadim/music/track.mp3");
  });
});

describe("buildGapFillItems", () => {
  it("returns empty for empty input", () => {
    expect(buildGapFillItems([], new Map())).toEqual([]);
  });

  it("fills a rekordbox-empty gap by writing Serato's value to rekordbox", () => {
    const details = makeDetails({
      file_path: "/m/a.mp3",
      conflicts: [{ field: "genre", rb_value: "", sr_value: "House" }],
    });
    const out = buildGapFillItems([{ filePath: "/m/a.mp3" }], details);
    expect(out).toEqual<GapFillItem[]>([
      { file_path: "/m/a.mp3", field: "genre", use_value: "House", target: "rekordbox" },
    ]);
  });

  it("fills a serato-empty gap by writing rekordbox's value to Serato", () => {
    const details = makeDetails({
      file_path: "/m/b.mp3",
      conflicts: [{ field: "key", rb_value: "8A", sr_value: "" }],
    });
    const out = buildGapFillItems([{ filePath: "/m/b.mp3" }], details);
    expect(out).toEqual<GapFillItem[]>([
      { file_path: "/m/b.mp3", field: "key", use_value: "8A", target: "serato" },
    ]);
  });

  it("treats whitespace-only as empty on both sides", () => {
    const details = makeDetails({
      file_path: "/m/c.mp3",
      conflicts: [
        { field: "artist", rb_value: "   ", sr_value: "Artist Name" },
        { field: "title",  rb_value: "Song Name", sr_value: "\t" },
      ],
    });
    const out = buildGapFillItems([{ filePath: "/m/c.mp3" }], details);
    expect(out).toEqual<GapFillItem[]>([
      { file_path: "/m/c.mp3", field: "artist", use_value: "Artist Name", target: "rekordbox" },
      { file_path: "/m/c.mp3", field: "title",  use_value: "Song Name",   target: "serato" },
    ]);
  });

  it("never produces an empty use_value (the safety invariant)", () => {
    const details = makeDetails(
      { file_path: "/m/full.mp3",  conflicts: [{ field: "genre", rb_value: "House", sr_value: "Tech House" }] },
      { file_path: "/m/empty.mp3", conflicts: [{ field: "genre", rb_value: "",      sr_value: "" }] },
      { file_path: "/m/ws.mp3",    conflicts: [{ field: "genre", rb_value: " \t",   sr_value: "  " }] },
      { file_path: "/m/gap.mp3",   conflicts: [{ field: "genre", rb_value: "",      sr_value: "House" }] },
    );
    const out = buildGapFillItems(
      [{ filePath: "/m/full.mp3" }, { filePath: "/m/empty.mp3" }, { filePath: "/m/ws.mp3" }, { filePath: "/m/gap.mp3" }],
      details,
    );
    for (const item of out) {
      expect(item.use_value.trim().length).toBeGreaterThan(0);
    }
    // Only the genuine gap survives.
    expect(out).toHaveLength(1);
    expect(out[0]?.file_path).toBe("/m/gap.mp3");
  });

  it("drops conflicts where both sides hold real values (judgment calls, not safe fills)", () => {
    const details = makeDetails({
      file_path: "/m/d.mp3",
      conflicts: [
        { field: "bpm",   rb_value: "126", sr_value: "127" },
        { field: "genre", rb_value: "",    sr_value: "Tech" },
      ],
    });
    const out = buildGapFillItems([{ filePath: "/m/d.mp3" }], details);
    // Only the gap survives — the bpm mismatch is a judgment call.
    expect(out).toEqual<GapFillItem[]>([
      { file_path: "/m/d.mp3", field: "genre", use_value: "Tech", target: "rekordbox" },
    ]);
  });

  it("drops both-empty conflicts as degenerate", () => {
    const details = makeDetails({
      file_path: "/m/e.mp3",
      conflicts: [{ field: "key", rb_value: "", sr_value: "" }],
    });
    expect(buildGapFillItems([{ filePath: "/m/e.mp3" }], details)).toEqual([]);
  });

  it("drops unsupported fields (Rust write path covers only 5)", () => {
    const details = makeDetails({
      file_path: "/m/f.mp3",
      conflicts: [
        { field: "comment", rb_value: "",      sr_value: "DJ note" },
        { field: "rating",  rb_value: "5",     sr_value: "" },
        { field: "genre",   rb_value: "House", sr_value: "" },
      ],
    });
    const out = buildGapFillItems([{ filePath: "/m/f.mp3" }], details);
    expect(out.map(i => i.field)).toEqual(["genre"]);
  });

  it("skips tracks with no syncDetails entry without throwing", () => {
    const details = makeDetails({
      file_path: "/m/g.mp3",
      conflicts: [{ field: "genre", rb_value: "", sr_value: "House" }],
    });
    const out = buildGapFillItems(
      [{ filePath: "/m/g.mp3" }, { filePath: "/m/missing.mp3" }],
      details,
    );
    expect(out).toHaveLength(1);
    expect(out[0]?.file_path).toBe("/m/g.mp3");
  });

  it("looks up details by normalized key — backslashes and case-insensitive", () => {
    const details = makeDetails({
      file_path: "/m/h.mp3",
      conflicts: [{ field: "title", rb_value: "Song", sr_value: "" }],
    });
    // Track filePath presented to the helper has different case + backslashes.
    const out = buildGapFillItems(
      [{ filePath: "\\M\\H.MP3" }],
      details,
    );
    // Helper normalizes track.filePath the same way to look up; map was keyed
    // with /m/h.mp3 from a different-cased path, so backslash+upper variant
    // resolves to the same key.
    expect(out).toEqual<GapFillItem[]>([
      { file_path: "\\M\\H.MP3", field: "title", use_value: "Song", target: "serato" },
    ]);
  });

  it("emits multiple per-conflict items for one track when several gaps exist", () => {
    const details = makeDetails({
      file_path: "/m/i.mp3",
      conflicts: [
        { field: "key",   rb_value: "",     sr_value: "8A" },
        { field: "bpm",   rb_value: "128",  sr_value: "" },
        { field: "genre", rb_value: "",     sr_value: "Tech House" },
      ],
    });
    const out = buildGapFillItems([{ filePath: "/m/i.mp3" }], details);
    expect(out).toHaveLength(3);
    expect(out.map(i => i.target)).toEqual(["rekordbox", "serato", "rekordbox"]);
  });
});
