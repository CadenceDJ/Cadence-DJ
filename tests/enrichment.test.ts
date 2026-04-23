/**
 * Tests for src/lib/enrichment.ts pure functions.
 *
 * These tests cover the data transformation layer — no Tauri IPC mocking needed.
 * Functions that call `invoke()` or `fetch()` are integration-tested separately.
 */
import { describe, it, expect } from "vitest";
import {
  batchResultToAnalysis, delay,
  bucketEnrichResults, hasDerivativeFlag,
} from "../src/lib/enrichment";
import type {
  AnalysisResult, DiffField, TrackResult, BucketableItem,
} from "../src/lib/enrichment";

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

// ── F-2 Layer 2 review-phase helpers ─────────────────────────

const makeTrack = (overrides: Partial<TrackResult> = {}): TrackResult => ({
  source: "musicbrainz", title: "X", artist: "Y", album: "", genre: "",
  year: null, duration_ms: null, artwork_url: "",
  store_url: "", preview_url: "", track_number: null,
  isrc: null, label: null, bpm: null, key: null,
  popularity: null,
  ...overrides,
});

const makeDiff = (overrides: Partial<DiffField> = {}): DiffField => ({
  field: "genre",
  current: null,
  suggested: "Techno",
  changed: true,
  confidence: 90,
  apply: true,
  is_derivative_match: false,
  ...overrides,
});

const makeAnalysis = (overrides: Partial<AnalysisResult> = {}): AnalysisResult => ({
  track_id: 1,
  track_title: "Track",
  track_artist: "Artist",
  best_match: makeTrack(),
  best_score: 85,
  diff: [makeDiff()],
  service_counts: {},
  top_results: [],
  ...overrides,
});

const makeItem = (overrides: Partial<BucketableItem> = {}): BucketableItem => ({
  analysis: makeAnalysis(),
  applied: false,
  skipped: false,
  ...overrides,
});

describe("bucketEnrichResults", () => {
  it("bumps 'high' for actionable score≥80 with no derivative flag", () => {
    const items = [makeItem({ analysis: makeAnalysis({ best_score: 95 }) })];
    expect(bucketEnrichResults(items)).toEqual({ high: 1, review: 0, derivative: 0 });
  });

  it("bumps 'review' for actionable score<80 with no derivative flag", () => {
    const items = [makeItem({ analysis: makeAnalysis({ best_score: 70 }) })];
    expect(bucketEnrichResults(items)).toEqual({ high: 0, review: 1, derivative: 0 });
  });

  it("places derivative items in 'derivative' regardless of score — derivative cap wins", () => {
    const items = [
      makeItem({
        analysis: makeAnalysis({
          best_score: 95,
          diff: [makeDiff({ is_derivative_match: true })],
        }),
      }),
      makeItem({
        analysis: makeAnalysis({
          best_score: 40,
          diff: [makeDiff({ is_derivative_match: true })],
        }),
      }),
    ];
    expect(bucketEnrichResults(items)).toEqual({ high: 0, review: 0, derivative: 2 });
  });

  it("excludes applied, skipped, and no-match items from all buckets", () => {
    const items = [
      makeItem({ applied: true }),
      makeItem({ skipped: true }),
      makeItem({ analysis: makeAnalysis({ best_match: null }) }),
      makeItem({ analysis: null }),
      makeItem({ analysis: makeAnalysis({ best_score: 90 }) }), // the one real count
    ];
    expect(bucketEnrichResults(items)).toEqual({ high: 1, review: 0, derivative: 0 });
  });

  it("counts the mixed case accurately", () => {
    const items = [
      makeItem({ analysis: makeAnalysis({ best_score: 95 }) }),
      makeItem({ analysis: makeAnalysis({ best_score: 90 }) }),
      makeItem({ analysis: makeAnalysis({ best_score: 65 }) }),
      makeItem({ analysis: makeAnalysis({ best_score: 55 }) }),
      makeItem({ analysis: makeAnalysis({ best_score: 42 }) }),
      makeItem({
        analysis: makeAnalysis({
          best_score: 88,
          diff: [makeDiff({ is_derivative_match: true })],
        }),
      }),
      makeItem({ applied: true }),
    ];
    expect(bucketEnrichResults(items)).toEqual({ high: 2, review: 3, derivative: 1 });
  });

  it("returns zeros for empty input", () => {
    expect(bucketEnrichResults([])).toEqual({ high: 0, review: 0, derivative: 0 });
  });

  it("boundary: score exactly 80 is 'high'", () => {
    const items = [makeItem({ analysis: makeAnalysis({ best_score: 80 }) })];
    expect(bucketEnrichResults(items)).toEqual({ high: 1, review: 0, derivative: 0 });
  });

  it("boundary: score exactly 79 is 'review'", () => {
    const items = [makeItem({ analysis: makeAnalysis({ best_score: 79 }) })];
    expect(bucketEnrichResults(items)).toEqual({ high: 0, review: 1, derivative: 0 });
  });
});

describe("hasDerivativeFlag", () => {
  it("returns true when any diff field is derivative", () => {
    const item = makeItem({
      analysis: makeAnalysis({
        diff: [makeDiff({ is_derivative_match: false }), makeDiff({ is_derivative_match: true })],
      }),
    });
    expect(hasDerivativeFlag(item)).toBe(true);
  });

  it("returns false when no diff field is derivative", () => {
    const item = makeItem({
      analysis: makeAnalysis({
        diff: [makeDiff({ is_derivative_match: false })],
      }),
    });
    expect(hasDerivativeFlag(item)).toBe(false);
  });

  it("returns false when best_match is null even if a diff is flagged", () => {
    const item = makeItem({
      analysis: makeAnalysis({
        best_match: null,
        diff: [makeDiff({ is_derivative_match: true })],
      }),
    });
    expect(hasDerivativeFlag(item)).toBe(false);
  });

  it("returns false when analysis is null", () => {
    const item = makeItem({ analysis: null });
    expect(hasDerivativeFlag(item)).toBe(false);
  });
});
