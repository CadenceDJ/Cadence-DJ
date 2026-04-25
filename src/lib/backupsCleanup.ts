/**
 * Backups Clean Up helpers — F-7 Slice 2 preview-before-commit.
 *
 * Pure summarization for the Clean Up modal: takes the cleanup-target
 * `BackupEntry[]` produced by BackupsPanel.getCleanupTargets() and groups
 * them by kind with stable ordering, returning the structured summary the
 * modal renders. No DOM, no Rust, no time — fully testable.
 */

export type BackupKind = "rekordbox" | "serato" | "snapshot";

export interface BackupEntryLike {
  id: string;
  kind: string;
  date: string;
  size_bytes: number;
  path: string;
  label?: string;
}

export interface CleanupKindGroup {
  kind: BackupKind;
  /** Each entry that will be removed for this kind, sorted newest-first. */
  entries: BackupEntryLike[];
  /** Per-kind totals. */
  count: number;
  bytes: number;
  /** ISO date strings — oldest and newest in the group. */
  oldestDate: string;
  newestDate: string;
}

export interface CleanupSummary {
  totalCount: number;
  totalBytes: number;
  /** Stable canonical order: rekordbox, serato, snapshot — empty groups omitted. */
  byKind: CleanupKindGroup[];
}

/** Canonical render order. Matches the BackupEntry kind set defined in
 *  BackupsPanel.tsx. New kinds would be appended here intentionally. */
const KIND_ORDER: readonly BackupKind[] = ["rekordbox", "serato", "snapshot"] as const;

function isKnownKind(kind: string): kind is BackupKind {
  return kind === "rekordbox" || kind === "serato" || kind === "snapshot";
}

/**
 * Build a structured per-kind summary from the cleanup-target list.
 *
 * Invariants pinned by tests:
 *   1. Returns empty / zero summary on empty input.
 *   2. Kind groups appear in canonical order; empty kinds are dropped.
 *   3. Each group's `entries` are sorted newest-first by `date` (ISO).
 *   4. `oldestDate` / `newestDate` are taken from the actual entry dates
 *      regardless of input ordering — never trusting input sort.
 *   5. Unknown kinds are silently skipped (defense-in-depth — should not
 *      occur given BackupEntry's kind union, but not the modal's job to
 *      throw on a bad backend response).
 *   6. Negative or non-finite size_bytes contribute 0 to byte totals.
 */
export function summarizeCleanupTargets(
  targets: ReadonlyArray<BackupEntryLike>,
): CleanupSummary {
  const buckets = new Map<BackupKind, BackupEntryLike[]>();
  for (const entry of targets) {
    if (!isKnownKind(entry.kind)) continue;
    const list = buckets.get(entry.kind) ?? [];
    list.push(entry);
    buckets.set(entry.kind, list);
  }

  let totalCount = 0;
  let totalBytes = 0;
  const byKind: CleanupKindGroup[] = [];

  for (const kind of KIND_ORDER) {
    const list = buckets.get(kind);
    if (!list || list.length === 0) continue;

    const sorted = [...list].sort((a, b) => {
      const da = new Date(a.date).getTime();
      const db = new Date(b.date).getTime();
      return db - da; // newest-first
    });

    let bytes = 0;
    for (const e of sorted) {
      const n = Number(e.size_bytes);
      if (Number.isFinite(n) && n > 0) bytes += n;
    }

    const newestDate = sorted[0]!.date;
    const oldestDate = sorted[sorted.length - 1]!.date;

    byKind.push({
      kind,
      entries: sorted,
      count: sorted.length,
      bytes,
      newestDate,
      oldestDate,
    });
    totalCount += sorted.length;
    totalBytes += bytes;
  }

  return { totalCount, totalBytes, byKind };
}

/**
 * Format byte counts in the same convention BackupsPanel uses inline.
 * Re-exported here so the cleanup modal can consume the same helper
 * without importing BackupsPanel (which would couple the two surfaces).
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/**
 * Format an ISO date the way the cleanup modal renders per-row dates —
 * explicit (not relative) because the user is making a destructive
 * decision and "3d ago" is the wrong level of precision here.
 */
export function formatBackupDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("en-US", {
      month: "short", day: "numeric", year: "numeric",
      hour: "numeric", minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

/** The typed-confirm threshold above which the modal requires the user
 *  to type a confirmation phrase. Mirrors the audit's >10-items rule
 *  for destructive ops in BatchConfirmModal / ConfirmCleanupModal. */
export const TYPED_CONFIRM_THRESHOLD = 10;
export const TYPED_CONFIRM_PHRASE = "DELETE";
