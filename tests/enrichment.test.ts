/**
 * Tests for src/lib/enrichment.ts pure functions.
 *
 * These tests cover the data transformation layer — no Tauri IPC mocking needed.
 * Functions that call `invoke()` or `fetch()` are integration-tested separately.
 */
import { describe, it, expect } from "vitest";
import { batchResultToAnalysis, delay } from "../src/lib/enrichment";

// ── batchResultToAnalysis ─────────────────────────────────────

describe("batchResultToAnalysis", () => {
  const makeResult = (overrides = {}) => ({
    file_path: "/music/track.mp3",
    title: "Test Track",
    artist: "Test Artist",
    suggestions: [],
    provider_matches: [],
    best_score: 0,
    ...overrides,
  });

  it("returns AnalysisResult shape with correct file_path and source", () => {
    const result = batchResultToAnalysis(makeResult(), "rekordbox");
    expect(result.track_file_path).toBe("/music/track.mp3");
    expect(result.track_source).toBe("rekordbox");
    expect(result.track_title).toBe("Test Track");
    expect(result.track_artist).toBe("Test Artist");
  });

  it("returns null best_match when no provider_matches", () => {
    const result = batchResultToAnalysis(makeResult());
    expect(result.best_match).toBeNull();
    expect(result.best_score).toBe(0);
  });

  it("maps provider_matches to best_match", () => {
    const result = batchResultToAnalysis(makeResult({
      provider_matches: [{
        provider: "musicbrainz",
        matched_title: "Matched Title",
        matched_artist: "Matched Artist",
        score: 0.85,
        fields: { genre: "Techno", bpm: "128", key: "Am" },
      }],
      best_score: 0.85,
    }));
    expect(result.best_match).not.toBeNull();
    expect(result.best_match!.source).toBe("musicbrainz");
    expect(result.best_match!.title).toBe("Matched Title");
    expect(result.best_match!.artist).toBe("Matched Artist");
    expect(result.best_match!.genre).toBe("Techno");
    expect(result.best_match!.bpm).toBe(128);
    expect(result.best_match!.key).toBe("Am");
    expect(result.best_score).toBe(85); // 0.85 * 100
  });

  it("maps suggestions to diff fields with correct confidence scaling", () => {
    const result = batchResultToAnalysis(makeResult({
      suggestions: [
        { field: "genre", current_value: "", suggested_value: "Techno", source_provider: "musicbrainz", confidence: 0.9, is_derivative_match: false },
        { field: "bpm", current_value: "125", suggested_value: "128", source_provider: "beatport", confidence: 0.7, is_derivative_match: false },
      ],
    }));
    expect(result.diff).toHaveLength(2);
    expect(result.diff[0].field).toBe("genre");
    expect(result.diff[0].current).toBeNull(); // empty string → null
    expect(result.diff[0].suggested).toBe("Techno");
    expect(result.diff[0].confidence).toBe(90); // 0.9 * 100
    expect(result.diff[0].changed).toBe(true);
    expect(result.diff[0].apply).toBe(true); // confidence >= 0.5, not derivative

    expect(result.diff[1].field).toBe("bpm");
    expect(result.diff[1].confidence).toBe(70);
  });

  it("marks derivative suggestions as apply: false", () => {
    const result = batchResultToAnalysis(makeResult({
      suggestions: [
        { field: "title", current_value: "Strobe (DJ Edit)", suggested_value: "Strobe", source_provider: "acoustid", confidence: 0.4, is_derivative_match: true },
      ],
    }));
    expect(result.diff[0].apply).toBe(false);
    expect(result.diff[0].is_derivative_match).toBe(true);
  });

  it("marks low-confidence suggestions as apply: false", () => {
    const result = batchResultToAnalysis(makeResult({
      suggestions: [
        { field: "artist", current_value: "", suggested_value: "Unknown", source_provider: "musicbrainz", confidence: 0.3, is_derivative_match: false },
      ],
    }));
    expect(result.diff[0].apply).toBe(false); // confidence 0.3 < 0.5
    expect(result.diff[0].confidence).toBe(30);
  });

  it("handles empty suggested_value correctly", () => {
    const result = batchResultToAnalysis(makeResult({
      suggestions: [
        { field: "label", current_value: "Old Label", suggested_value: "", source_provider: "musicbrainz", confidence: 0.8, is_derivative_match: false },
      ],
    }));
    expect(result.diff[0].suggested).toBeNull(); // empty string → null
    expect(result.diff[0].changed).toBe(false); // empty suggested = !!("") = false → no change
    // Note: apply is true based on confidence alone — but changed=false means nothing to apply.
    // This is correct behavior: the UI only shows fields where changed=true.
    expect(result.diff[0].apply).toBe(true); // confidence 0.8 >= 0.5, not derivative
  });

  it("builds service_counts from provider_matches", () => {
    const result = batchResultToAnalysis(makeResult({
      provider_matches: [
        { provider: "musicbrainz", matched_title: "A", matched_artist: "B", score: 0.9, fields: {} },
        { provider: "beatport", matched_title: "A", matched_artist: "B", score: 0.8, fields: {} },
      ],
    }));
    expect(result.service_counts).toEqual({ musicbrainz: 1, beatport: 1 });
  });

  it("handles source undefined gracefully", () => {
    const result = batchResultToAnalysis(makeResult());
    expect(result.track_source).toBeUndefined();
  });
});

// ── delay ─────────────────────────────────────────────────────

describe("delay", () => {
  it("resolves after specified ms", async () => {
    const start = Date.now();
    await delay(50);
    const elapsed = Date.now() - start;
    expect(elapsed).toBeGreaterThanOrEqual(40); // allow 10ms tolerance
  });
});
