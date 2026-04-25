import { describe, expect, it } from "vitest";
import {
  syncExecutionFilePaths,
  syncPlaylistDiffsForDirection,
  syncPlaylistPreviewKey,
  syncTrackPreviewKey,
  type SyncPreviewLike,
} from "../src/lib/syncPreviewIdentity";

const preview: SyncPreviewLike = {
  to_add_to_rekordbox: [
    { source: "serato", file_path: "/Users/DJ/Music/SR One.mp3", title: "SR One", artist: "DJ", file_exists: true },
    { source: "serato", file_path: "/Users/DJ/Music/Missing.mp3", title: "Missing", artist: "DJ", file_exists: false },
  ],
  to_add_to_serato: [
    { source: "rekordbox", file_path: "file:///Users/DJ/Music/RB%20One.aiff", title: "RB One", artist: "DJ", file_exists: true },
    { source: "rekordbox", file_path: "/Users/DJ/Music/RB One.aiff", title: "Duplicate Path", artist: "DJ", file_exists: true },
  ],
  playlist_diffs: [
    { source_name: "Peak Hour", source_platform: "rekordbox", target_match: null },
    { source_name: "Afterparty", source_platform: "serato", target_match: "Afterparty" },
  ],
};

describe("sync preview identity", () => {
  it("builds stable track preview keys from target, source, and normalized path", () => {
    const track = { source: "rekordbox", file_path: "file:///Users/DJ/Music/Track%201.wav", title: "Track", artist: "DJ" };

    expect(syncTrackPreviewKey(track, "serato"))
      .toBe("serato|rekordbox|/users/dj/music/track 1.wav");
  });

  it("keeps playlist preview keys source-qualified", () => {
    expect(syncPlaylistPreviewKey({ source_name: "Peak Hour", source_platform: "rekordbox", target_match: null }))
      .toBe("rekordbox|peak hour|new");
  });

  it("returns only Serato-origin tracks for Serato to rekordbox sync", () => {
    expect(syncExecutionFilePaths(preview, "serato_to_rb"))
      .toEqual(["/Users/DJ/Music/SR One.mp3"]);
  });

  it("returns only rekordbox-origin tracks for rekordbox to Serato sync and dedupes normalized paths", () => {
    expect(syncExecutionFilePaths(preview, "rb_to_serato"))
      .toEqual(["file:///Users/DJ/Music/RB%20One.aiff"]);
  });

  it("returns both directions for bidirectional sync", () => {
    expect(syncExecutionFilePaths(preview, "bidirectional"))
      .toEqual(["/Users/DJ/Music/SR One.mp3", "file:///Users/DJ/Music/RB%20One.aiff"]);
  });

  it("filters playlist diffs by the chosen direction", () => {
    expect(syncPlaylistDiffsForDirection(preview, "serato_to_rb").map(d => d.source_name))
      .toEqual(["Afterparty"]);
    expect(syncPlaylistDiffsForDirection(preview, "rb_to_serato").map(d => d.source_name))
      .toEqual(["Peak Hour"]);
    expect(syncPlaylistDiffsForDirection(preview, "bidirectional").map(d => d.source_name))
      .toEqual(["Peak Hour", "Afterparty"]);
  });
});
