/**
 * Tests for src/lib/syncCoherence.ts — S-5b LibraryCoherenceChip.
 *
 * The age-derivation rules are the surface contract for the chip.
 * Each boundary is pinned so future timestamp-format tweaks (or a
 * staleness-threshold change) can't silently regress what the user
 * reads at a glance.
 */
import { describe, it, expect } from "vitest";
import {
  formatSyncAge,
  readStoredSyncTimestamp,
  LAST_CLEAN_SYNC_KEY,
} from "../src/lib/syncCoherence";

const NOW = Date.UTC(2026, 3, 25, 12, 0, 0);
const ago = (h: number) => NOW - h * 60 * 60 * 1000;
const daysAgo = (d: number) => NOW - d * 24 * 60 * 60 * 1000;

describe("formatSyncAge", () => {
  it("returns 'Never synced' for null timestamp", () => {
    expect(formatSyncAge(null, NOW)).toEqual({ label: "Never synced", urgency: "never" });
  });

  it("returns 'Never synced' for 0 / negative / non-finite", () => {
    expect(formatSyncAge(0, NOW).urgency).toBe("never");
    expect(formatSyncAge(-1, NOW).urgency).toBe("never");
    expect(formatSyncAge(NaN, NOW).urgency).toBe("never");
    expect(formatSyncAge(Infinity, NOW).urgency).toBe("never");
  });

  it("treats future timestamps (clock skew) as 'just now'", () => {
    const future = NOW + 3 * 60 * 60 * 1000;
    expect(formatSyncAge(future, NOW)).toEqual({ label: "Synced just now", urgency: "neutral" });
  });

  it("treats <1h old as 'just now'", () => {
    expect(formatSyncAge(ago(0.5), NOW)).toEqual({ label: "Synced just now", urgency: "neutral" });
  });

  it("formats 1-23 hour buckets as 'Xh ago' (neutral)", () => {
    expect(formatSyncAge(ago(1), NOW)).toEqual({ label: "Synced 1h ago", urgency: "neutral" });
    expect(formatSyncAge(ago(5), NOW)).toEqual({ label: "Synced 5h ago", urgency: "neutral" });
    expect(formatSyncAge(ago(23), NOW)).toEqual({ label: "Synced 23h ago", urgency: "neutral" });
  });

  it("formats 1-6 day buckets as 'Xd ago' (neutral)", () => {
    expect(formatSyncAge(daysAgo(1), NOW)).toEqual({ label: "Synced 1d ago", urgency: "neutral" });
    expect(formatSyncAge(daysAgo(3), NOW)).toEqual({ label: "Synced 3d ago", urgency: "neutral" });
    expect(formatSyncAge(daysAgo(6), NOW)).toEqual({ label: "Synced 6d ago", urgency: "neutral" });
  });

  it("formats 7+ day buckets as 'Xd ago' with stale urgency", () => {
    expect(formatSyncAge(daysAgo(7), NOW)).toEqual({ label: "Synced 7d ago", urgency: "stale" });
    expect(formatSyncAge(daysAgo(14), NOW)).toEqual({ label: "Synced 14d ago", urgency: "stale" });
    expect(formatSyncAge(daysAgo(90), NOW)).toEqual({ label: "Synced 90d ago", urgency: "stale" });
  });

  it("the day-7 boundary is the stale threshold (6d neutral, 7d stale)", () => {
    expect(formatSyncAge(daysAgo(6), NOW).urgency).toBe("neutral");
    expect(formatSyncAge(daysAgo(7), NOW).urgency).toBe("stale");
  });
});

describe("readStoredSyncTimestamp", () => {
  function makeStorage(value: string | null) {
    return { getItem: (_k: string) => value };
  }

  it("returns null when the key isn't present", () => {
    expect(readStoredSyncTimestamp(makeStorage(null))).toBeNull();
  });

  it("returns the parsed numeric timestamp for valid input", () => {
    expect(readStoredSyncTimestamp(makeStorage(String(NOW)))).toBe(NOW);
  });

  it("returns null for non-numeric stored values", () => {
    expect(readStoredSyncTimestamp(makeStorage("hello"))).toBeNull();
    expect(readStoredSyncTimestamp(makeStorage(""))).toBeNull();
  });

  it("returns null for zero / negative timestamps", () => {
    expect(readStoredSyncTimestamp(makeStorage("0"))).toBeNull();
    expect(readStoredSyncTimestamp(makeStorage("-1"))).toBeNull();
  });

  it("survives a throwing storage", () => {
    const broken = { getItem: (_k: string): string | null => { throw new Error("boom"); } };
    expect(readStoredSyncTimestamp(broken)).toBeNull();
  });

  it("uses the canonical key by default", () => {
    expect(LAST_CLEAN_SYNC_KEY).toBe("cadence_last_clean_sync_at");
  });
});
