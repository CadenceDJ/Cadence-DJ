import { describe, expect, it } from "vitest";
import {
  buildConflictResolutionMapForSource,
  conflictResolutionForRow,
  organizeRowId,
} from "../src/lib/organizeIdentity";

const rows = [
  { source: "rekordbox", track_id: 1, has_conflict: true },
  { source: "serato", track_id: 1, has_conflict: true },
  { source: "serato", track_id: 2, has_conflict: false },
];

describe("organize source identity", () => {
  it("keeps identical track ids distinct across sources", () => {
    expect(organizeRowId(rows[0])).toBe("rekordbox:1");
    expect(organizeRowId(rows[1])).toBe("serato:1");
  });

  it("reads conflict resolutions by source-qualified row id", () => {
    const resolutions = { "rekordbox:1": "skip" as const, "serato:1": "overwrite" as const };

    expect(conflictResolutionForRow(resolutions, rows[0])).toBe("skip");
    expect(conflictResolutionForRow(resolutions, rows[1])).toBe("overwrite");
  });

  it("builds a backend track-id map for only the requested source", () => {
    const resolutions = { "rekordbox:1": "skip" as const, "serato:1": "overwrite" as const };

    expect(buildConflictResolutionMapForSource(rows, resolutions, "rekordbox"))
      .toEqual({ "1": "skip" });
    expect(buildConflictResolutionMapForSource(rows, resolutions, "serato"))
      .toEqual({ "1": "overwrite" });
  });

  it("defaults unresolved source-specific conflicts to rename", () => {
    expect(buildConflictResolutionMapForSource(rows, {}, "serato"))
      .toEqual({ "1": "rename" });
  });
});
