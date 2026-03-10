/**
 * Update checker — polls cadencedj.com/api/version.json for the latest release.
 *
 * Response format: { "version": "0.7.4", "url": "https://cadencedj.com/download", "notes": "..." }
 */
import { API_BASE } from "../config";

export interface UpdateInfo {
  version: string;
  url: string;
  notes?: string;
}

const CURRENT_VERSION = __APP_VERSION__;

/** Compare semver strings. Returns true if remote > current. */
function isNewer(remote: string, current: string): boolean {
  const r = remote.split(".").map(Number);
  const c = current.split(".").map(Number);
  for (let i = 0; i < Math.max(r.length, c.length); i++) {
    const rv = r[i] ?? 0;
    const cv = c[i] ?? 0;
    if (rv > cv) return true;
    if (rv < cv) return false;
  }
  return false;
}

/** Check for a newer version. Returns UpdateInfo if available, null otherwise. */
export async function checkForUpdate(): Promise<UpdateInfo | null> {
  try {
    const res = await fetch(`${API_BASE}/version.json`, {
      cache: "no-cache",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.version && isNewer(data.version, CURRENT_VERSION)) {
      return {
        version: data.version,
        url: data.url || "https://cadencedj.com/download",
        notes: data.notes,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function getCurrentVersion(): string {
  return CURRENT_VERSION;
}
