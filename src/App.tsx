import React, { useState, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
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

/* Window maximize is handled natively by Tauri config (maximized:true)
   and tauri-plugin-window-state (restores last position/size).
   No JS intervention needed — let macOS handle double-click, drag, etc. */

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

// ── Error Boundary ───────────────────────────────────────
class ErrorBoundary extends React.Component<
  { children: React.ReactNode; resetKey?: string },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; resetKey?: string }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }
  componentDidUpdate(prevProps: { resetKey?: string }) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("[ErrorBoundary]", error, info.componentStack);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
          height: "100vh", background: "#07070d", color: "#fff", fontFamily: "Plus Jakarta Sans, sans-serif",
          gap: 16, padding: 32, textAlign: "center",
        }}>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>Something went wrong</h2>
          <p style={{ margin: 0, fontSize: 14, opacity: 0.6 }}>An unexpected error occurred.</p>
          <div style={{ display: "flex", gap: 12, marginTop: 8 }}>
            <button
              onClick={() => this.setState({ hasError: false })}
              style={{
                padding: "10px 28px", borderRadius: 999,
                background: "rgba(255,255,255,0.08)",
                color: "#fff", border: "1px solid rgba(255,255,255,0.15)", fontSize: 14, fontWeight: 600, cursor: "pointer",
              }}
            >
              Try Again
            </button>
            <button
              onClick={() => window.location.reload()}
              style={{
                padding: "10px 28px", borderRadius: 999,
                background: "linear-gradient(135deg, #E8A93E, #D85C74, #6656B2)",
                color: "#fff", border: "none", fontSize: 14, fontWeight: 600, cursor: "pointer",
              }}
            >
              Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppInner() {
  // If we already booted this process, skip splash + onboarding entirely on remount
  const alreadyOnboarded = _hasBooted || !!localStorage.getItem("cadence_onboarded");
  const [ready,          setReady]          = useState(_hasBooted);
  const [onboarded,      setOnboarded]      = useState(alreadyOnboarded);
  const [firstRun,       setFirstRun]       = useState(false);
  const [showSplash,     setShowSplash]     = useState(!_hasBooted);
  const [showPermGate,   setShowPermGate]   = useState(false);
  const [, setPermGateReshow] = useState(false);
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
    // Show window after webview has had time to paint the splash.
    // 500ms lets React mount + WKWebView composite before the window appears.
    // show_window_gentle is the single activation point (no premature focus steal).
    setTimeout(() => {
      invoke("show_window_gentle").catch(() => {
        getCurrentWindow().show().catch(() => {});
      });
    }, 500);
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

  // Window positioning handled natively by Tauri config + window-state plugin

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
    setCameFromSplash(true);
    if (!onboarded) {
      setShowPermGate(true);
    } else {
      _hasBooted = true;
    }
    // Keep splash mounted briefly as backdrop while next screen fades in,
    // preventing the desktop from flashing through the transparent window.
    setTimeout(() => setShowSplash(false), 600);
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

  // Determine which screen to show (splash can overlap during crossfade)
  const splashOnly = showSplash && !cameFromSplash;

  // Step 1: Splash — always on every launch (exclusive until "Let's Go")
  if (splashOnly) {
    return <Splash onDone={handleSplashDone} onPreload={preloadAll} />;
  }

  // After "Let's Go": splash stays mounted as backdrop while next screen fades in
  const nextScreen = (() => {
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
  })();

  return (
    <>
      {/* Splash stays as solid dark backdrop during crossfade, then unmounts */}
      {showSplash && <div style={{ position: "fixed", inset: 0, background: "#07070d", zIndex: 999 }} />}
      {nextScreen}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppInner />
    </ErrorBoundary>
  );
}
