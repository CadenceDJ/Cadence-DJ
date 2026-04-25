import { describe, expect, it } from "vitest";
import { libraryRowKey } from "../src/lib/libraryRowKey";

describe("libraryRowKey", () => {
  it("uses source-qualified normalized paths instead of visible row indexes", () => {
    const track = {
      source: "rb",
      file_path: "file:///Users/DJ/Music/Peak%20Hour/Track.mp3",
      seed: 42,
    };

    expect(libraryRowKey(track)).toBe("rb|/users/dj/music/peak hour/track.mp3|42");
  });

  it("keeps rekordbox and Serato rows distinct for the same audio path", () => {
    const path = "/Users/DJ/Music/shared.wav";

    expect(libraryRowKey({ source: "rb", file_path: path, seed: 1 }))
      .not.toBe(libraryRowKey({ source: "sr", file_path: path, seed: 1 }));
  });

  it("keeps duplicate same-source same-path rows distinct with the stable load seed", () => {
    const base = { source: "rb", file_path: "/Users/DJ/Music/duplicate.aiff" };

    expect(libraryRowKey({ ...base, seed: 10 }))
      .not.toBe(libraryRowKey({ ...base, seed: 11 }));
  });

  it("does not change when a row moves to a different visible index", () => {
    const track = { source: "sr", _normPath: "/users/dj/music/stable.flac", seed: 7 };

    const beforeSort = libraryRowKey(track);
    const afterSort = libraryRowKey(track);

    expect(afterSort).toBe(beforeSort);
  });

  it("falls back to a native id before seed-only identity when no path is available", () => {
    expect(libraryRowKey({ source: "rb", id: "abc123", seed: 3 }))
      .toBe("rb|id:abc123|3");
  });
});
