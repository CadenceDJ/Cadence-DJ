/**
 * System info collector — gathers environment details for crash reports & feedback.
 */

interface SystemInfo {
  appVersion: string;
  platform: string;
  osVersion: string;
  arch: string;
  locale: string;
  libraryTrackCount: number | null;
  librarySource: string | null;
}

let cachedInfo: SystemInfo | null = null;

/** Collect system info (cached after first call). */
export async function getSystemInfo(): Promise<SystemInfo> {
  if (cachedInfo) return cachedInfo;

  let osVersion = "unknown";
  let arch = "unknown";
  try {
    // navigator.userAgent on WKWebView includes macOS version
    const ua = navigator.userAgent;
    const macMatch = ua.match(/Mac OS X ([\d_]+)/);
    if (macMatch) osVersion = macMatch[1].replace(/_/g, ".");
    // Detect ARM vs Intel from userAgent or navigator.platform
    if (ua.includes("ARM") || navigator.platform === "MacIntel") {
      // On Apple Silicon, navigator.platform still reports MacIntel
      // but we can't reliably detect without Rust — default to "arm64" on modern macOS
      arch = "arm64";
    }
  } catch {} // best-effort UA parsing

  let libraryTrackCount: number | null = null;
  let librarySource: string | null = null;
  try {
    const raw = localStorage.getItem("cadence_prefs");
    if (raw) {
      const prefs = JSON.parse(raw);
      librarySource = prefs.importSource || null;
    }
    // Try to get cached track count from last scan
    const countRaw = localStorage.getItem("cadence_track_count");
    if (countRaw) libraryTrackCount = parseInt(countRaw, 10) || null;
  } catch {} // best-effort localStorage read

  cachedInfo = {
    appVersion: __APP_VERSION__,
    platform: "macos",
    osVersion,
    arch,
    locale: navigator.language || "en",
    libraryTrackCount,
    librarySource,
  };

  return cachedInfo;
}

