/**
 * Beta version enforcement — checks if the current version meets
 * the minimum required version for beta access.
 *
 * Response format: { "minVersion": "0.7.5", "message": "Please update...", "url": "..." }
 * Falls back gracefully — if the endpoint doesn't exist yet, no enforcement.
 */
import { API_BASE } from "../config";
import { compareSemver } from "./semver";

export interface BetaGateInfo {
  minVersion: string;
  message: string;
  url: string;
}

const CURRENT_VERSION = __APP_VERSION__;

/**
 * Check if this version is still allowed. Returns BetaGateInfo if
 * the user must update, null if they're fine.
 */
export async function checkBetaGate(): Promise<BetaGateInfo | null> {
  // Skip the gate in dev / runtime-audit — a dev build is by
  // definition the latest local code, not a stale beta. Production
  // behavior unchanged.
  if (import.meta.env.DEV) return null;
  try {
    const res = await fetch(`${API_BASE}/version.json`, {
      cache: "no-cache",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.minVersion && compareSemver(CURRENT_VERSION, data.minVersion) < 0) {
      return {
        minVersion: data.minVersion,
        message: data.message || "A required update is available. Please download the latest version to continue.",
        url: data.url || "https://cadencedj.com/download",
      };
    }
    return null;
  } catch {
    return null; // Network error — don't block the user
  }
}
