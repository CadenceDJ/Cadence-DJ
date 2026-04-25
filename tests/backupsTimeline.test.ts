/**
 * Tests for src/lib/backupsTimeline.ts — F-7 Slice 3 timeline layout helper.
 *
 * Anchored invariants:
 *   - Empty input → zero markers, empty range.
 *   - Single input → centered (x = 0.5), lane 0.
 *   - All-same-date inputs → all at x = 0.5; lanes stack 0/1/2/…
 *   - Linear x mapping for normal ranges.
 *   - Greedy lane assignment avoids overlap within COLLISION_X_BIN.
 *   - Unknown kinds and NaN dates dropped silently.
 *   - Markers returned earliest-first so x increases monotonically.
 */
import { describe, it, expect } from "vitest";
import {
  buildTimelineMarkers,
  formatDateRangeLabel,
  type TimelineInput,
} from "../src/lib/backupsTimeline";

const b = (overrides: Partial<TimelineInput>): TimelineInput => ({
  id: overrides.id ?? "id",
  kind: overrides.kind ?? "rekordbox",
  date: overrides.date ?? "2026-04-15T12:00:00Z",
  size_bytes: overrides.size_bytes ?? 1024,
});

describe("buildTimelineMarkers", () => {
  it("returns empty layout on empty input", () => {
    const out = buildTimelineMarkers([]);
    expect(out.markers).toEqual([]);
    expect(out.maxLane).toBe(0);
    expect(out.earliest).toBe("");
    expect(out.latest).toBe("");
  });

  it("centers a single backup at x = 0.5, lane 0", () => {
    const out = buildTimelineMarkers([b({ date: "2026-04-15T12:00:00Z" })]);
    expect(out.markers).toHaveLength(1);
    expect(out.markers[0]?.x).toBe(0.5);
    expect(out.markers[0]?.lane).toBe(0);
    expect(out.earliest).toBe("2026-04-15T12:00:00Z");
    expect(out.latest).toBe("2026-04-15T12:00:00Z");
  });

  it("places all-same-date inputs at x = 0.5 with stacked lanes", () => {
    const out = buildTimelineMarkers([
      b({ id: "a", date: "2026-04-15T12:00:00Z" }),
      b({ id: "b", date: "2026-04-15T12:00:00Z" }),
      b({ id: "c", date: "2026-04-15T12:00:00Z" }),
    ]);
    expect(out.markers.every(m => m.x === 0.5)).toBe(true);
    expect(out.markers.map(m => m.lane).sort()).toEqual([0, 1, 2]);
    expect(out.maxLane).toBe(2);
  });

  it("maps a normal range linearly across [0, 1]", () => {
    const out = buildTimelineMarkers([
      b({ id: "early", date: "2026-04-01T00:00:00Z" }),
      b({ id: "mid",   date: "2026-04-08T00:00:00Z" }),
      b({ id: "late",  date: "2026-04-15T00:00:00Z" }),
    ]);
    const byId = Object.fromEntries(out.markers.map(m => [m.id, m]));
    expect(byId.early?.x).toBeCloseTo(0, 5);
    expect(byId.mid?.x).toBeCloseTo(0.5, 5);
    expect(byId.late?.x).toBeCloseTo(1, 5);
  });

  it("returns markers earliest-first so x increases monotonically along the array", () => {
    const out = buildTimelineMarkers([
      b({ id: "c", date: "2026-04-10T00:00:00Z" }),
      b({ id: "a", date: "2026-04-01T00:00:00Z" }),
      b({ id: "b", date: "2026-04-05T00:00:00Z" }),
    ]);
    expect(out.markers.map(m => m.id)).toEqual(["a", "b", "c"]);
    for (let i = 1; i < out.markers.length; i += 1) {
      expect(out.markers[i]!.x).toBeGreaterThanOrEqual(out.markers[i - 1]!.x);
    }
  });

  it("bumps colliding markers to the next lane (greedy assignment)", () => {
    // Two backups within the collision bin (1.2% of range = ~50 minutes
    // when the total range is 3 days). Cluster them so they collide.
    const out = buildTimelineMarkers([
      b({ id: "early",   date: "2026-04-01T00:00:00Z" }),
      b({ id: "near-1",  date: "2026-04-04T00:00:00Z" }),
      b({ id: "near-2",  date: "2026-04-04T00:01:00Z" }),
      b({ id: "near-3",  date: "2026-04-04T00:02:00Z" }),
    ]);
    const cluster = out.markers.filter(m => m.id.startsWith("near"));
    expect(cluster.map(m => m.lane).sort()).toEqual([0, 1, 2]);
    expect(out.maxLane).toBe(2);
  });

  it("drops unknown kinds silently (defense-in-depth)", () => {
    const out = buildTimelineMarkers([
      b({ id: "ok",      kind: "rekordbox", date: "2026-04-10T00:00:00Z" }),
      b({ id: "mystery", kind: "weird-kind" as unknown as string, date: "2026-04-12T00:00:00Z" }),
    ]);
    expect(out.markers.map(m => m.id)).toEqual(["ok"]);
  });

  it("drops entries with malformed dates silently", () => {
    const out = buildTimelineMarkers([
      b({ id: "ok",  date: "2026-04-10T00:00:00Z" }),
      b({ id: "bad", date: "not-a-date" }),
    ]);
    expect(out.markers.map(m => m.id)).toEqual(["ok"]);
  });

  it("preserves kind, date, and size on each marker for the tooltip layer", () => {
    const out = buildTimelineMarkers([
      b({ id: "a", kind: "serato", date: "2026-04-10T00:00:00Z", size_bytes: 12345 }),
    ]);
    expect(out.markers[0]).toMatchObject({
      id: "a",
      kind: "serato",
      date: "2026-04-10T00:00:00Z",
      size_bytes: 12345,
    });
  });
});

describe("formatDateRangeLabel", () => {
  it("returns empty string when either bound is empty or malformed", () => {
    expect(formatDateRangeLabel("", "2026-04-10T00:00:00Z")).toBe("");
    expect(formatDateRangeLabel("2026-04-10T00:00:00Z", "")).toBe("");
    expect(formatDateRangeLabel("not-a-date", "2026-04-10T00:00:00Z")).toBe("");
  });

  it("renders a single-day range as one date", () => {
    const out = formatDateRangeLabel("2026-04-15T08:00:00Z", "2026-04-15T20:00:00Z");
    expect(out).toMatch(/2026/);
    // Should NOT contain the en-dash range separator on same-day inputs.
    expect(out).not.toMatch(/–/);
  });

  it("renders a multi-day range with an en-dash separator", () => {
    const out = formatDateRangeLabel("2026-04-12T00:00:00Z", "2026-04-25T00:00:00Z");
    expect(out).toMatch(/2026/);
    expect(out).toMatch(/–/);
  });
});
