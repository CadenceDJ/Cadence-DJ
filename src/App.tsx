import { useState, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow, currentMonitor } from "@tauri-apps/api/window";
import { LogicalSize } from "@tauri-apps/api/dpi";
import "./App.css";
import Onboarding, { UserPreferences, DetectedLibrary } from "./Onboarding";
import AppShell from "./AppShell";
import Splash from "./Splash";
import PermissionsGate from "./PermissionsGate";
import { initAuthListener } from "./auth/authClient.ts";
import { ToastProvider } from "./components/Toast";

/**
 * Module-level boot guard — survives React remounts (StrictMode, hide/show, etc.).
 * Once the app has fully booted past Splash into AppShell or Onboarding,
 * this flag ensures we never replay the Splash/Onboarding pipeline on
 * window hide→show cycles or webview re-creation.
 */
let _hasBooted = false;

/** Prevents duplicate maximize calls on remount. */
let _windowMaximized = false;

/**
 * Always launch maximized (desktop zoom, NOT macOS full-screen Space).
 *
 * Before maximizing, we set the window to 70% of the *current* monitor so
 * that when the user later un-maximizes (or drags to another display, which
 * macOS auto-un-maximizes) the "restore" size is sensible for the display
 * the window is actually on — not some stale size from a different monitor.
 */
async function applyLaunchWindowMode(_mode: "onboarding" | "main") {
  if (_windowMaximized) return;
  _windowMaximized = true;

  const win = getCurrentWindow();

  await win.setFullscreen(false);   // ensure not in a macOS Space

  // Set a sensible "restore" size before maximizing.
  // This uses the *current* monitor (where the window is right now),
  // so un-maximize always produces a reasonable window on that display.
  try {
    const mon = await currentMonitor();
    if (mon) {
      const factor = await win.scaleFactor();
      const lw = Math.round(mon.size.width  / factor * 0.70);
      const lh = Math.round(mon.size.height / factor * 0.70);
      await win.setSize(new LogicalSize(Math.max(lw, 900), Math.max(lh, 580)));
      await win.center();
    }
  } catch { /* non-fatal — maximize will still work with whatever size exists */ }

  await win.maximize();             // desktop zoom — always launch maximized
}

const DEFAULT_PREFS: UserPreferences = {
  exportFormat: "both",
  theme:        "auto",
  trackDensity: "comfortable",
  topFeatures:  [],
  dismissedTooltipIds: [],
  importSource: "none",
};

export interface TopTrack {
  title:      string;
  artist:     string;
  bpm:        string;
  key:        string;
  play_count: number;
  file_path:  string;
}

/** Raw track row from the Rust backend */
export interface RawLibraryTrack {
  title: string; artist: string; bpm: string; key: string; duration: string;
  genre: string; bitrate: number | null; source: string; file_path: string;
  album?: string; label?: string; remixer?: string; year?: string;
  comment?: string; sample_rate?: number; channels?: number;
  play_count?: number; rating?: number; date_added?: string;
  cue_count?: number; loop_count?: number; grid_status?: string;
  energy?: number; danceability?: number; valence?: number;
  color?: string; file_size?: number;
}

export interface PlaylistDTO {
  id: string; name: string; source: string; parent_id: string | null; kind: string;
}
export interface PlaylistResultRaw {
  playlists: PlaylistDTO[];
  memberships: Record<string, string[]>;
}

export default function App() {
  // If we already booted this process, skip splash + onboarding entirely on remount
  const alreadyOnboarded = _hasBooted || !!localStorage.getItem("cadence_onboarded");
  const [ready,          setReady]          = useState(_hasBooted);
  const [onboarded,      setOnboarded]      = useState(alreadyOnboarded);
  const [firstRun,       setFirstRun]       = useState(false);
  const [showSplash,     setShowSplash]     = useState(!_hasBooted);
  const [showPermGate,   setShowPermGate]   = useState(false);
  const [_permGateReshow, setPermGateReshow] = useState(false);
  const [permState,      setPermState]      = useState<null|"granted"|"skipped">(null);
  const [cameFromSplash, setCameFromSplash] = useState(false);
  const [prefs,          setPrefs]          = useState<UserPreferences>(DEFAULT_PREFS);
  const [topFeatures,    setTopFeatures]    = useState<string[]>([]);
  const [detected,       setDetected]       = useState<DetectedLibrary[]>([]);
  const [sampleTracks,   setSampleTracks]   = useState<TopTrack[]>([]);
  const [preloadedTracks,    setPreloadedTracks]    = useState<RawLibraryTrack[] | null>(null);
  const [preloadedPlaylists, setPreloadedPlaylists] = useState<PlaylistResultRaw | null>(null);

  // ── Load persisted state (runs once, doesn't affect splash) ──
  useEffect(() => {
    initAuthListener();
    // Show window and bring to front once React is mounted (starts hidden to avoid blank flash)
    const win = getCurrentWindow();
    win.show().then(() => {
      win.setFocus().catch(() => {});
      // Native macOS activation — ensures app comes to front even after hidden start
      invoke("activate_app").catch(() => {});
      // Retry after a short delay — macOS sometimes needs time after show()
      setTimeout(() => {
        win.setFocus().catch(() => {});
        invoke("activate_app").catch(() => {});
      }, 300);
    }).catch(() => {});
    const done = localStorage.getItem("cadence_onboarded");
    if (done) {
      setOnboarded(true);
      try {
        const p = localStorage.getItem("cadence_prefs");
        if (p) {
          const parsed = JSON.parse(p);
          setPrefs(parsed);
          // Apply saved display zoom on startup
          const zoomMap: Record<string, number> = { compact: 0.85, default: 1.0, large: 1.15 };
          const zoom = zoomMap[parsed.displaySize] || 1.0;
          document.documentElement.style.zoom = String(zoom);
        }
        const f = localStorage.getItem("cadence_top_features");
        if (f) setTopFeatures(JSON.parse(f));
      } catch {}
    }
    setReady(true);
    // If already booted (remount after hide/show), mark immediately
    if (_hasBooted) return;
  }, []);

  // ── Apply theme ───────────────────────────────────────
  useEffect(() => {
    const resolved = prefs.theme === "auto"
      ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
      : prefs.theme;
    document.documentElement.setAttribute("data-theme", resolved);
    if (prefs.theme !== "auto") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const h  = () => document.documentElement.setAttribute("data-theme", mq.matches ? "dark" : "light");
    mq.addEventListener("change", h);
    return () => mq.removeEventListener("change", h);
  }, [prefs.theme]);

  // ── Apply window mode AFTER React commit + browser paint ──
  useEffect(() => {
    if (!ready || showSplash) return;          // still in splash or not ready

    const mode = onboarded ? "main" : "onboarding";

    // Defer to next frame so the new screen is already painted
    const raf = requestAnimationFrame(() => {
      applyLaunchWindowMode(mode);
    });
    return () => cancelAnimationFrame(raf);
  }, [ready, showSplash, onboarded]);

  // ── Library detection ─────────────────────────────────
  const runDetect = useCallback(async (): Promise<DetectedLibrary[]> => {
    try {
      const libs = await invoke<DetectedLibrary[]>("detect_libraries");
      const valid = Array.isArray(libs) ? libs : [];
      setDetected(valid);

      // Fetch top tracks from whichever source has the most tracks
      if (valid.length > 0) {
        const best = valid.reduce((a, b) => a.trackCount >= b.trackCount ? a : b);
        try {
          const top = await invoke<TopTrack[]>("get_top_tracks", {
            source: best.type,
            limit:  10,
          });
          if (Array.isArray(top) && top.length > 0) setSampleTracks(top);
        } catch { /* non-fatal — fallback samples used */ }
      }

      return valid;
    } catch { return []; }
  }, []);

  // ── Preload everything during splash ──────────────────
  const preloadAll = useCallback(async () => {
    // Run all three calls in parallel — detect libraries, load tracks, load playlists
    const [libs, tracks, playlists] = await Promise.allSettled([
      invoke<DetectedLibrary[]>("detect_libraries"),
      invoke<RawLibraryTrack[]>("list_library_tracks"),
      invoke<PlaylistResultRaw>("list_library_playlists"),
    ]);

    if (libs.status === "fulfilled") {
      const valid = Array.isArray(libs.value) ? libs.value : [];
      setDetected(valid);
      // Also fetch top tracks from the best library
      if (valid.length > 0) {
        const best = valid.reduce((a, b) => a.trackCount >= b.trackCount ? a : b);
        try {
          const top = await invoke<TopTrack[]>("get_top_tracks", { source: best.type, limit: 10 });
          if (Array.isArray(top) && top.length > 0) setSampleTracks(top);
        } catch {}
      }
    }
    if (tracks.status === "fulfilled" && Array.isArray(tracks.value)) {
      setPreloadedTracks(tracks.value);
    }
    if (playlists.status === "fulfilled" && playlists.value) {
      setPreloadedPlaylists(playlists.value);
    }
  }, []);

  // ── Splash done → route to perm gate or app ───────────
  const handleSplashDone = useCallback(() => {
    setShowSplash(false);
    setCameFromSplash(true);
    if (!onboarded) {
      // First run: show perm gate after splash
      setShowPermGate(true);
    } else {
      // Returning user — splash is done, mark process as booted
      _hasBooted = true;
    }
    // Data already preloaded during splash — no need to re-fetch
  }, [onboarded]);

  // ── Permissions: Allow ────────────────────────────────
  const handlePermAllow = useCallback(async () => {
    const libs = await runDetect();
    setPermState("granted");
    setShowPermGate(false);
    setPermGateReshow(false);
    return libs;
  }, [runDetect]);

  // ── Permissions: Not now ──────────────────────────────
  const handlePermSkip = useCallback(() => {
    setPermState("skipped");
    setShowPermGate(false);
    setPermGateReshow(false);
  }, []);

  // ── Re-show perm gate from inside onboarding ─────────
  const handleReshowPermGate = useCallback(() => {
    setPermGateReshow(true);
    setShowPermGate(true);
  }, []);

  // ── Inline detect (without full gate re-show) ─────────
  const handleRequestPermFromOnboarding = useCallback(async (): Promise<DetectedLibrary[]> => {
    const libs = await runDetect();
    setPermState("granted");
    return libs;
  }, [runDetect]);

  // ── Render ────────────────────────────────────────────

  // Nothing until localStorage is read (prevents flash)
  if (!ready) return null;

  // Step 1: Splash — always on every launch
  if (showSplash) {
    return <Splash onDone={handleSplashDone} onPreload={preloadAll} />;
  }

  // Step 2: Permissions gate — first run, after splash
  if (showPermGate) {
    return <div className="screen-transition" key="perm"><PermissionsGate onAllow={async () => { await handlePermAllow(); }} onSkip={handlePermSkip} /></div>;
  }

  // Step 3: Onboarding — starts at track count (identity) screen
  if (!onboarded) {
    return (
      <div className="screen-transition" key="onboard">
      <Onboarding
        detected={detected}
        fromSplash={cameFromSplash}
        permissionsDenied={permState === "skipped"}
        onRequestPermissions={handleRequestPermFromOnboarding}
        onShowPermGate={handleReshowPermGate}
        sampleTracks={sampleTracks.map(t => ({
          title:  t.title,
          artist: t.artist,
          bpm:    t.bpm,
          key:    t.key,
        }))}
        onComplete={(p) => {
          setPrefs(p);
          setTopFeatures(p.topFeatures ?? []);
          setOnboarded(true);
          setFirstRun(true);
          _hasBooted = true;
          localStorage.setItem("cadence_prefs",        JSON.stringify(p));
          localStorage.setItem("cadence_onboarded",    "1");
          localStorage.setItem("cadence_top_features", JSON.stringify(p.topFeatures ?? []));
          // Apply CSS zoom from onboarding display size choice
          const zoomMap: Record<string, number> = { compact: 0.85, default: 1.0, large: 1.15 };
          const zoom = zoomMap[p.displaySize ?? "default"] || 1.0;
          document.documentElement.style.zoom = String(zoom);
        }}
      />
      </div>
    );
  }

  // Step 4: Main app (returning users land here after splash)
  return (
    <ToastProvider>
    <div className="screen-transition" key="app">
    <AppShell
      prefs={prefs}
      topFeatures={topFeatures}
      isFirstRun={firstRun}
      detected={detected}
      topTracks={sampleTracks}
      onFirstRunDone={() => setFirstRun(false)}
      preloadedTracks={preloadedTracks}
      preloadedPlaylists={preloadedPlaylists}
    />
    </div>
    </ToastProvider>
  );
}
