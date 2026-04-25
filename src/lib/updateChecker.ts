/**
 * Update checker — polls cadencedj.com/api/version.json for the latest release.
 *
 * Response format: { "version": "0.7.5", "url": "https://cadencedj.com/download", "notes": "..." }
 */
import { API_BASE } from "../config";
import { compareSemver } from "./semver";

export interface UpdateInfo {
  version: string;
  url: string;
  notes?: string;
}

const CURRENT_VERSION = __APP_VERSION__;

/** Check for a newer version. Returns UpdateInfo if available, null otherwise. */
export async function checkForUpdate(): Promise<UpdateInfo | null> {
  // Don't poll the production version endpoint in dev / runtime-audit;
  // there's no meaningful "newer version" to surface against a Vite
  // dev build. Production behavior unchanged.
  if (import.meta.env.DEV) return null;
  try {
    const res = await fetch(`${API_BASE}/version.json`, {
      cache: "no-cache",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.version && compareSemver(data.version, CURRENT_VERSION) > 0) {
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
