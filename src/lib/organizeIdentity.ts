export interface OrganizeMoveIdentity {
  source: string;
  track_id: number;
  has_conflict?: boolean;
}

export type OrganizeRowId = string;
export type ConflictResolutionValue = "skip" | "overwrite" | "rename";

export function organizeRowId(row: OrganizeMoveIdentity): OrganizeRowId {
  const source = row.source || "unknown-source";
  return `${source}:${row.track_id}`;
}

export function conflictResolutionForRow(
  resolutions: Record<string, ConflictResolutionValue>,
  row: OrganizeMoveIdentity,
): ConflictResolutionValue | undefined {
  return resolutions[organizeRowId(row)];
}

export function buildConflictResolutionMapForSource<T extends OrganizeMoveIdentity>(
  rows: readonly T[],
  resolutions: Record<string, ConflictResolutionValue>,
  source: string,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of rows) {
    if (!row.has_conflict || row.source !== source) continue;
    out[String(row.track_id)] = conflictResolutionForRow(resolutions, row) ?? "rename";
  }
  return out;
}
