import React, { useState, useEffect, useCallback, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import "./App.css";
import Onboarding, { UserPreferences, DetectedLibrary } from "./Onboarding";
import AppShell from "./AppShell";
import Splash from "./Splash";
import PermissionsGate from "./PermissionsGate";
import { initAuthListener, getAccessToken } from "./auth/authClient.ts";
import { ToastProvider } from "./components/Toast";
import { API_BASE } from "./config.ts";
import { checkBetaGate, type BetaGateInfo } from "./lib/betaCheck.ts";
import { trackLaunch } from "./lib/analytics.ts";
import { getSystemInfo } from "./lib/systemInfo.ts";

/**
 * Module-level boot guard — survives React remounts (StrictMode, hide/show, etc.).
 * Once the app has fully booted past Splash into AppShell or Onboarding,
 * this flag ensures we never replay the Splash/Onboarding pipeline on
 * window hide→show cycles or webview re-creation.
 */
let _hasBooted = false;

/* Window placement is handled natively by Tauri config plus the Rust
   show_window_gentle command. No JS sizing intervention needed. */

const DEFAULT_PREFS: UserPreferences = {
  exportFormat: "both",
  theme:        "auto",
  trackDensity: "comfortable",
  topFeatures:  [],
  dismissedTooltipIds: [],
  importSource: "none",
};

interface TopTrack {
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

interface OnboardingInstallState {
  onboarding_complete: boolean;
  has_legacy_app_state: boolean;
  legacy_paths: string[];
}

function readStoredPrefs(): UserPreferences {
  try {
    const raw = localStorage.getItem("cadence_prefs");
    if (raw) return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch { /* corrupted prefs — use defaults */ }
  return DEFAULT_PREFS;
}

function readStoredTopFeatures(): string[] {
  try {
    const raw = localStorage.getItem("cadence_top_features");
    if (raw) return JSON.parse(raw);
  } catch { /* corrupted features — use defaults */ }
  return [];
}

function applyDisplayZoom(displaySize: UserPreferences["displaySize"]) {
  const zoomMap: Record<string, number> = { compact: 0.85, default: 1.0, large: 1.15 };
  const zoom = zoomMap[displaySize ?? "default"] || 1.0;
  document.documentElement.style.zoom = String(zoom);
}

function clearStaleInstallLocalState() {
  try {
    const keep = new Set(["cadence_auth_profile", "cadence_auth_state_v2", "cadence_refresh_token"]);
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith("cadence_") && !keep.has(key)) keys.push(key);
    }
    keys.forEach(key => localStorage.removeItem(key));
  } catch { /* non-fatal */ }
  document.documentElement.style.zoom = "1";
}

// ── Crash reporter — sends error + system info to feedback API ──
async function reportCrash(error: Error, componentStack?: string) {
  try {
    const sysInfo = await getSystemInfo();
    const token = await getAccessToken().catch(() => null); // best-effort — crash reports work without auth
    await fetch(`${API_BASE}/feedback`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        category: "crash",
        message: `[Auto] ${error.name}: ${error.message}\n\nStack:\n${error.stack?.slice(0, 2000) || "N/A"}\n\nComponent:\n${componentStack?.slice(0, 1000) || "N/A"}`,
        ...sysInfo,
      }),
      signal: AbortSignal.timeout(5000),
    });
  } catch { /* best-effort — don't crash the crash reporter */ }
}

// ── Error Boundary ───────────────────────────────────────
class ErrorBoundary extends React.Component<
  { children: React.ReactNode; resetKey?: string },
  { hasError: boolean; reported: boolean; errorMessage: string }
> {
  constructor(props: { children: React.ReactNode; resetKey?: string }) {
    super(props);
    this.state = { hasError: false, reported: false, errorMessage: "" };
  }
  static getDerivedStateFromError(error: Error): { hasError: boolean; reported: boolean; errorMessage: string } {
    return { hasError: true, reported: false, errorMessage: error?.message || "Unknown error" };
  }
  componentDidUpdate(prevProps: { resetKey?: string }) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, reported: false, errorMessage: "" });
    }
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    if (import.meta.env.DEV) console.error("[ErrorBoundary]", error, info.componentStack);
    if (!this.state.reported) {
      this.setState({ reported: true });
      reportCrash(error, info.componentStack ?? undefined);
    }
  }
  render() {
    if (this.state.hasError) {
      const isLight = document.documentElement.getAttribute("data-theme") === "light";
      return (
        <div style={{
          display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
          height: "100vh", background: isLight ? "#f5f5f7" : "#07070d", color: isLight ? "#1a1a2e" : "#fff",
          fontFamily: "var(--font, 'Plus Jakarta Sans', sans-serif)",
          gap: 20, padding: 48, textAlign: "center",
        }}>
          <div style={{
            fontSize: 28, fontWeight: 800, letterSpacing: "-0.04em",
            background: "linear-gradient(135deg, #E8A93E, #D85C74, #C47AAC, #6656B2)",
            WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
            opacity: 0.7,
          }}>
            Cadence
          </div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>Something went wrong</h2>
          <p style={{ margin: 0, fontSize: 14, opacity: 0.55, maxWidth: 400, lineHeight: 1.6 }}>
            {this.state.errorMessage || "An unexpected error occurred."} A crash report has been sent automatically.
          </p>
          <div style={{ display: "flex", gap: 12, marginTop: 8 }}>
            <button
              onClick={() => this.setState({ hasError: false, reported: false })}
              style={{
                padding: "10px 28px", borderRadius: 999,
                background: isLight ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.08)",
                color: isLight ? "#1a1a2e" : "#fff",
                border: isLight ? "1px solid rgba(0,0,0,0.10)" : "1px solid rgba(255,255,255,0.15)",
                fontSize: 14, fontWeight: 600, cursor: "pointer",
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
  // If we already booted this process, skip splash + onboarding entirely on remount.
  // DEV convenience: skip onboarding unless "cadence_force_onboarding" is set in localStorage.
  // To test onboarding in dev: localStorage.setItem("cadence_force_onboarding", "1") then reload.
  // To return to normal:       localStorage.removeItem("cadence_force_onboarding") then reload.
  const devSkip = import.meta.env.DEV && !localStorage.getItem("cadence_force_onboarding");
  const [ready,          setReady]          = useState(_hasBooted);
  const [onboarded,      setOnboarded]      = useState(_hasBooted || devSkip);
  const [firstRun,       setFirstRun]       = useState(false);
  const [showSplash,     setShowSplash]     = useState(!_hasBooted && !import.meta.env.VITE_DEV_TOUR);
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
  const [betaGate, setBetaGate] = useState<BetaGateInfo | null>(null);
  const preloadPromiseRef = useRef<Promise<void> | null>(null);

  // ── Fallback preload when splash is skipped (HMR, dev tour, _hasBooted) ──
  useEffect(() => {
    if (!showSplash && detected.length === 0 && !preloadedTracks) {
      preloadAll().catch(() => {}); // best-effort — splash normally handles this
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Load persisted state (runs once, doesn't affect splash) ──
  useEffect(() => {
    let cancelled = false;
    initAuthListener();
    // Fire-and-forget: analytics + beta gate check
    trackLaunch();
    checkBetaGate().then(gate => { if (gate) setBetaGate(gate); });
    // Show window after webview has had time to paint the splash.
    // 150ms lets React mount + WKWebView composite before the window appears.
    // show_window_gentle is the single activation point (no premature focus steal).
    const showTimer = setTimeout(() => {
      invoke("show_window_gentle").catch(() => {
        getCurrentWindow().show().catch(() => {}); // best-effort fallback
      });
    }, 150);

    const loadPersistedState = async () => {
      if (_hasBooted || devSkip) {
        const storedPrefs = readStoredPrefs();
        if (!cancelled) {
          setPrefs(storedPrefs);
          setTopFeatures(readStoredTopFeatures());
          setOnboarded(true);
          applyDisplayZoom(storedPrefs.displaySize);
          setReady(true);
        }
        return;
      }

      let storedOnboardingIsValid = false;
      const done = localStorage.getItem("cadence_onboarded");
      if (done) {
        try {
          const installState = await invoke<OnboardingInstallState>("get_onboarding_install_state");
          storedOnboardingIsValid = installState.onboarding_complete || installState.has_legacy_app_state;
          if (storedOnboardingIsValid && !installState.onboarding_complete) {
            invoke("mark_onboarding_complete").catch(() => {});
          }
        } catch {
          storedOnboardingIsValid = true;
        }
        if (!storedOnboardingIsValid) {
          console.warn("[onboarding] clearing stale local onboarding state with no native app state");
          clearStaleInstallLocalState();
        }
      }

      if (cancelled) return;
      if (storedOnboardingIsValid) {
        const storedPrefs = readStoredPrefs();
        setPrefs(storedPrefs);
        setTopFeatures(readStoredTopFeatures());
        setOnboarded(true);
        applyDisplayZoom(storedPrefs.displaySize);
      } else {
        setPrefs(DEFAULT_PREFS);
        setTopFeatures([]);
        setOnboarded(false);
        applyDisplayZoom(DEFAULT_PREFS.displaySize);
      }
      setReady(true);
    };

    loadPersistedState();
    return () => {
      cancelled = true;
      clearTimeout(showTimer);
    };
  }, [devSkip]);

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

  // Window positioning handled natively by Tauri config + show_window_gentle.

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
    if (preloadPromiseRef.current) return preloadPromiseRef.current;
    preloadPromiseRef.current = (async () => {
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
          } catch (e) { if (import.meta.env.DEV) console.error("[app] get_top_tracks failed:", e); }
        }
      }
      if (tracks.status === "fulfilled" && Array.isArray(tracks.value)) {
        setPreloadedTracks(tracks.value);
        // Cache track count for system info / crash reports
        try { localStorage.setItem("cadence_track_count", String(tracks.value.length)); } catch {} // best-effort
      }
      if (playlists.status === "fulfilled" && playlists.value) {
        setPreloadedPlaylists(playlists.value);
      }
    })();
    return preloadPromiseRef.current;
  }, []);

  // ── Splash done → route to perm gate or app ───────────
  const handleSplashDone = useCallback(() => {
    setCameFromSplash(true);
    if (!onboarded) {
      setShowPermGate(true);
    } else {
      _hasBooted = true;
    }
    // Keep splash mounted as solid dark backdrop while next screen fades in.
    // Must exceed screenFadeIn duration (500ms) to prevent desktop flash-through
    // on the transparent Tauri window.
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

  // ── Beta gate — force-update screen if version is too old ──
  if (betaGate) {
    return (
      <div style={{
        display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
        height: "100vh",
        background: document.documentElement.getAttribute("data-theme") === "light" ? "#f5f5f7" : "#07070d",
        color: document.documentElement.getAttribute("data-theme") === "light" ? "#1a1a2e" : "#fff",
        fontFamily: "var(--font, 'Plus Jakarta Sans', sans-serif)",
        gap: 20, padding: 48, textAlign: "center",
      }}>
        <div style={{
          fontSize: 28, fontWeight: 800, letterSpacing: "-0.04em",
          background: "linear-gradient(135deg, #E8A93E, #D85C74, #C47AAC, #6656B2)",
          WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
        }}>
          Cadence
        </div>
        <svg width="36" height="36" viewBox="0 0 36 36" fill="none" style={{ opacity: 0.6 }}>
          <circle cx="18" cy="18" r="17" stroke="#E8A93E" strokeWidth="2" fill="none" />
          <rect x="17" y="9" width="2" height="12" rx="1" fill="#E8A93E" />
          <circle cx="18" cy="25" r="1.5" fill="#E8A93E" />
        </svg>
        <h2 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>Update Required</h2>
        <p style={{ margin: 0, fontSize: 14, opacity: 0.7, maxWidth: 420, lineHeight: 1.6 }}>
          {betaGate.message}
        </p>
        <p style={{ margin: 0, fontSize: 12, opacity: 0.4 }}>
          Current: v{__APP_VERSION__} — Required: v{betaGate.minVersion}+
        </p>
        <button
          onClick={() => window.open(betaGate.url, "_blank")}
          style={{
            padding: "12px 36px", borderRadius: 999, marginTop: 8,
            background: "linear-gradient(135deg, #E8A93E, #D85C74, #6656B2)",
            color: "#fff", border: "none", fontSize: 15, fontWeight: 600, cursor: "pointer",
          }}
        >
          Download Update
        </button>
      </div>
    );
  }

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
            // Merge instead of overwrite: Onboarding writes autoCheckUpdates
            // (and may write other keys in future) into cadence_prefs before
            // calling onComplete; a bare overwrite would silently drop them.
            const existingPrefs = (() => {
              try { return JSON.parse(localStorage.getItem("cadence_prefs") || "{}"); }
              catch { return {}; }
            })();
            localStorage.setItem("cadence_prefs",        JSON.stringify({ ...existingPrefs, ...p }));
            localStorage.setItem("cadence_onboarded",    "1");
            localStorage.setItem("cadence_top_features", JSON.stringify(p.topFeatures ?? []));
            invoke("mark_onboarding_complete").catch(() => {});
            applyDisplayZoom(p.displaySize);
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
