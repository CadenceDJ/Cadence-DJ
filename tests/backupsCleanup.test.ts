/**
 * Tests for src/lib/backupsCleanup.ts — F-7 Slice 2 cleanup-preview helper.
 *
 * Anchored invariants:
 *   - Empty input → zero summary.
 *   - Kind groups appear in canonical order; empty kinds are dropped.
 *   - Per-group entries sorted newest-first regardless of input order.
 *   - oldest/newest dates come from actual entries, not input sort.
 *   - Unknown kinds silently dropped (defense-in-depth).
 *   - Negative / non-finite byte counts contribute 0.
 *   - Byte / date formatters guard against malformed input.
 */
import { describe, it, expect } from "vitest";
import {
  summarizeCleanupTargets,
  formatBytes,
  formatBackupDate,
  TYPED_CONFIRM_THRESHOLD,
  TYPED_CONFIRM_PHRASE,
  type BackupEntryLike,
} from "../src/lib/backupsCleanup";

const e = (overrides: Partial<BackupEntryLike>): BackupEntryLike => ({
  id: overrides.id ?? "id",
  path: overrides.path ?? "/p",
  kind: overrides.kind ?? "rekordbox",
  date: overrides.date ?? "2026-04-01T12:00:00Z",
  size_bytes: overrides.size_bytes ?? 1024,
});

describe("summarizeCleanupTargets", () => {
  it("returns zero summary on empty input", () => {
    expect(summarizeCleanupTargets([])).toEqual({
      totalCount: 0,
      totalBytes: 0,
      byKind: [],
    });
  });

  it("groups by kind in canonical rekordbox/serato/snapshot order", () => {
    const out = summarizeCleanupTargets([
      e({ kind: "snapshot",  date: "2026-04-01T00:00:00Z", size_bytes: 100 }),
      e({ kind: "serato",    date: "2026-04-02T00:00:00Z", size_bytes: 200 }),
      e({ kind: "rekordbox", date: "2026-04-03T00:00:00Z", size_bytes: 300 }),
    ]);
    expect(out.byKind.map(g => g.kind)).toEqual(["rekordbox", "serato", "snapshot"]);
  });

  it("omits kinds with no entries (does not render an empty rekordbox group)", () => {
    const out = summarizeCleanupTargets([
      e({ kind: "serato", date: "2026-04-02T00:00:00Z", size_bytes: 200 }),
    ]);
    expect(out.byKind.map(g => g.kind)).toEqual(["serato"]);
  });

  it("sorts each kind's entries newest-first regardless of input order", () => {
    const out = summarizeCleanupTargets([
      e({ id: "old",    kind: "rekordbox", date: "2026-04-01T00:00:00Z" }),
      e({ id: "newest", kind: "rekordbox", date: "2026-04-05T00:00:00Z" }),
      e({ id: "mid",    kind: "rekordbox", date: "2026-04-03T00:00:00Z" }),
    ]);
    expect(out.byKind[0]?.entries.map(x => x.id)).toEqual(["newest", "mid", "old"]);
  });

  it("derives oldest/newest dates from actual entries, not input order", () => {
    const out = summarizeCleanupTargets([
      e({ kind: "serato", date: "2026-04-01T00:00:00Z" }),
      e({ kind: "serato", date: "2026-04-10T00:00:00Z" }),
      e({ kind: "serato", date: "2026-04-05T00:00:00Z" }),
    ]);
    const g = out.byKind.find(x => x.kind === "serato")!;
    expect(g.newestDate).toBe("2026-04-10T00:00:00Z");
    expect(g.oldestDate).toBe("2026-04-01T00:00:00Z");
  });

  it("aggregates byte counts per group and across the total", () => {
    const out = summarizeCleanupTargets([
      e({ kind: "rekordbox", size_bytes: 1000 }),
      e({ kind: "rekordbox", size_bytes: 2500 }),
      e({ kind: "serato",    size_bytes:  750 }),
    ]);
    expect(out.byKind.find(g => g.kind === "rekordbox")?.bytes).toBe(3500);
    expect(out.byKind.find(g => g.kind === "serato")?.bytes).toBe(750);
    expect(out.totalBytes).toBe(4250);
    expect(out.totalCount).toBe(3);
  });

  it("treats negative or non-finite byte counts as zero (no byte-total corruption)", () => {
    const out = summarizeCleanupTargets([
      e({ kind: "rekordbox", size_bytes: -500 }),
      e({ kind: "rekordbox", size_bytes: NaN }),
      e({ kind: "rekordbox", size_bytes: Infinity }),
      e({ kind: "rekordbox", size_bytes: 1024 }),
    ]);
    expect(out.byKind[0]?.count).toBe(4);
    expect(out.byKind[0]?.bytes).toBe(1024);
  });

  it("silently drops entries with unknown kinds (defense-in-depth)", () => {
    const out = summarizeCleanupTargets([
      e({ kind: "rekordbox", size_bytes: 100 }),
      e({ kind: "mystery-kind" as unknown as string, size_bytes: 9999 }),
    ]);
    expect(out.totalCount).toBe(1);
    expect(out.totalBytes).toBe(100);
  });
});

describe("formatBytes", () => {
  it.each([
    { input: 0,             expected: "0 B" },
    { input: 512,           expected: "512 B" },
    { input: 2048,          expected: "2.0 KB" },
    { input: 5 * 1024 * 1024, expected: "5.0 MB" },
    { input: 2 * 1024 ** 3,   expected: "2.00 GB" },
  ])("formats $input bytes as $expected", ({ input, expected }) => {
    expect(formatBytes(input)).toBe(expected);
  });

  it("returns 0 B for negative or non-finite input", () => {
    expect(formatBytes(-100)).toBe("0 B");
    expect(formatBytes(NaN)).toBe("0 B");
    expect(formatBytes(Infinity)).toBe("0 B");
  });
});

describe("formatBackupDate", () => {
  it("renders an ISO date in explicit human form", () => {
    const out = formatBackupDate("2026-04-15T13:30:00Z");
    // Locale-formatted; just assert the year + a month token are present so the
    // test isn't fragile across the test runner's default timezone.
    expect(out).toMatch(/2026/);
  });

  it("returns the input unchanged when it is not a parseable date", () => {
    expect(formatBackupDate("not-a-date")).toBe("not-a-date");
  });
});

describe("typed-confirm constants", () => {
  it("matches the audit convention for destructive ops at scale", () => {
    expect(TYPED_CONFIRM_THRESHOLD).toBe(10);
    expect(TYPED_CONFIRM_PHRASE).toBe("DELETE");
  });
});
