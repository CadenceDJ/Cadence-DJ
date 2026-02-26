import { useState, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import "./App.css";
import Onboarding, { UserPreferences, DetectedLibrary } from "./Onboarding";
import AppShell from "./AppShell";
import Splash from "./Splash";
import PermissionsGate from "./PermissionsGate";

const DEFAULT_PREFS: UserPreferences = {
  exportFormat: "both",
  theme:        "auto",
  trackDensity: "comfortable",
  topFeatures:  [],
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

export default function App() {
  const [ready,          setReady]          = useState(false);
  const [onboarded,      setOnboarded]      = useState(false);
  const [firstRun,       setFirstRun]       = useState(false);
  const [showSplash,     setShowSplash]     = useState(true);
  const [showPermGate,   setShowPermGate]   = useState(false);
  const [permGateReshow, setPermGateReshow] = useState(false);
  const [permState,      setPermState]      = useState<null|"granted"|"skipped">(null);
  const [cameFromSplash, setCameFromSplash] = useState(false);
  const [prefs,          setPrefs]          = useState<UserPreferences>(DEFAULT_PREFS);
  const [topFeatures,    setTopFeatures]    = useState<string[]>([]);
  const [detected,       setDetected]       = useState<DetectedLibrary[]>([]);
  const [sampleTracks,   setSampleTracks]   = useState<TopTrack[]>([]);

  // ── Load persisted state (runs once, doesn't affect splash) ──
  useEffect(() => {
    const done = localStorage.getItem("cadence_onboarded");
    if (done) {
      setOnboarded(true);
      try {
        const p = localStorage.getItem("cadence_prefs");
        if (p) setPrefs(JSON.parse(p));
        const f = localStorage.getItem("cadence_top_features");
        if (f) setTopFeatures(JSON.parse(f));
      } catch {}
    }
    setReady(true);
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

  // ── Splash done → route to perm gate or app ───────────
  const handleSplashDone = useCallback(() => {
    setShowSplash(false);
    setCameFromSplash(true);
    if (!onboarded) {
      // First run: show perm gate after splash
      setShowPermGate(true);
    } else {
      // Returning users: silently refresh track counts every launch
      runDetect();
    }
  }, [onboarded, runDetect]);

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
    return <Splash onDone={handleSplashDone} />;
  }

  // Step 2: Permissions gate — first run, after splash
  if (showPermGate) {
    return <PermissionsGate onAllow={async () => { await handlePermAllow(); }} onSkip={handlePermSkip} />;
  }

  // Step 3: Onboarding — starts at track count (identity) screen
  if (!onboarded) {
    return (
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
          localStorage.setItem("cadence_prefs",        JSON.stringify(p));
          localStorage.setItem("cadence_onboarded",    "1");
          localStorage.setItem("cadence_top_features", JSON.stringify(p.topFeatures ?? []));
        }}
      />
    );
  }

  // Step 4: Main app (returning users land here after splash)
  return (
    <AppShell
      prefs={prefs}
      topFeatures={topFeatures}
      isFirstRun={firstRun}
      detected={detected}
      topTracks={sampleTracks}
      onFirstRunDone={() => setFirstRun(false)}
    />
  );
}
