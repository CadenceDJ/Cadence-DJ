import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { allGranted, scopeLabel, type ScopeStatus } from "./components/permissionPrimerLogic";
import { CADENCE_DOMAIN } from "./config.ts";
import type { TooltipId } from "./lib/tooltips";
import { useAuth } from "./auth/useAuth.ts";
import { useEntitlements } from "./auth/useEntitlements.ts";
import type { CSSCustomProperties } from "./types/css";
import { camelotColor, toMusical } from "./camelot";
import { RekordboxLogo, SeratoLogo } from "./components/DJLogos";


// ── Types (consumed by App.tsx) ───────────────────────────
export interface UserPreferences {
  exportFormat:  "camelot" | "musical" | "both";
  theme:         "dark" | "light" | "auto";
  trackDensity:  "compact" | "comfortable" | "spacious";
  topFeatures:   string[];
  dismissedTooltipIds?: TooltipId[];
  importSource?: "all" | "rekordbox" | "serato" | "none" | "unset";
  importPath?:      string;
  libraryLocation?: string;
  collapsedSections?: string[];   // sidebar sections that are collapsed
  displaySize?: "compact" | "default" | "large";
  playlistSourceTab?: "all" | "rekordbox" | "serato";  // playlist source tab in All Libraries mode
}

export interface DetectedLibrary {
  type:       "rekordbox" | "serato";
  path:       string;
  trackCount: number;
}

interface OnboardingProps {
  onComplete: (prefs: UserPreferences) => void;
  detected?:  DetectedLibrary[];
  fromSplash?: boolean;
  permissionsDenied?: boolean;
  onRequestPermissions?: () => Promise<DetectedLibrary[]>;
  onShowPermGate?: () => void;
  sampleTracks?: Array<{ title: string; artist: string; bpm: string; key: string }>;
}

// ── Feature cards ─────────────────────────────────────────
// "Clean My Library" is the overall service — these are individual sub-features
const FEATURES: { id: string; label: string; sub: string; color: string; icon: string; minPlan?: "pro" | "max"; comingSoon?: boolean }[] = [
  { id: "duplicates",    label: "Duplicate Detection",  sub: "Find and safely remove duplicate tracks",                  color: "var(--accent-orange)", icon: "⧉" },
  { id: "quality",       label: "Low Quality Detection", sub: "Flag low-bitrate and clipping tracks",                    color: "var(--status-ok)", icon: "▽" },
  { id: "missing-tags",  label: "Missing Tags",              sub: "Surface tracks with incomplete metadata",                  color: "#00d4ff", icon: "⊘" },
  { id: "missing-files", label: "Missing Files",        sub: "Locate tracks whose audio files have moved or vanished",   color: "#fb923c", icon: "⚠" },
  { id: "orphans",       label: "Stale Tracks",  sub: "Find tracks with zero software plays (CDJ plays not counted)", color: "#c084fc", icon: "⧖" },
  { id: "organize",      label: "File Consolidator",    sub: "Move scattered audio files into a clean folder structure", color: "#ff6b6b", icon: "⇄", minPlan: "pro" },
  { id: "sync",          label: "Sync With DJ Apps",    sub: "Push changes back to rekordbox & Serato",                  color: "#5ac8fa", icon: "⚙", minPlan: "pro" },
  { id: "sets",          label: "AI Set Builder",       sub: "Generate perfect sets with harmonic mixing and energy flow", color: "var(--accent-pink)", icon: "✦" },
  { id: "analyze",       label: "Track Analysis",       sub: "Detect BPM, key, energy, and structural cue points",       color: "#a78bfa", icon: "◈" },
  { id: "community",     label: "Community",            sub: "Share sets, connect with DJs, discover new music",          color: "#c084fc", icon: "◉" },
  { id: "practice",      label: "Practice Mode",        sub: "Compare tracks and plan transitions before the gig",       color: "#22c55e", icon: "⟁" },
];

const KEY_EXAMPLES = [
  { camelot: "8A", musical: "Am" },
  { camelot: "5B", musical: "Eb" },
  { camelot: "11A", musical: "F#m" },
  { camelot: "3A", musical: "Bbm" },
];
const TOTAL_STEPS = 10;

const PREV_TRACKS = [
  { title: "Red Lights",    artist: "Tiësto",        bpm: "128", key: "8A" },
  { title: "Miracle Maker", artist: "Mark Ronson",    bpm: "122", key: "5B" },
  { title: "New Gold",      artist: "Gorillaz",       bpm: "118", key: "11A" },
  { title: "Rhyme Dust",    artist: "MK",             bpm: "126", key: "3A" },
  { title: "Padam Padam",   artist: "Kylie Minogue",  bpm: "124", key: "6B" },
];

// ── Main Component ────────────────────────────────────────
export default function Onboarding({ onComplete, detected = [], sampleTracks, onRequestPermissions }: OnboardingProps) {
  const [step, setStep] = useState(0);
  const [animating, setAnimating] = useState(false);
  const [direction, setDirection] = useState(1);
  const [importSource, setImportSource] = useState<string>("");
  const [importPath, setImportPath] = useState<string>("");
  const [keyFormat, setKeyFormat] = useState<"camelot" | "musical" | "both">("both");
  const [selectedFeatures, setSelectedFeatures] = useState<string[]>([]);
  const [theme, setTheme] = useState<"dark" | "light" | "auto">("auto");
  const [density, setDensity] = useState<"compact" | "comfortable" | "spacious">("comfortable");
  const [mousePos, setMousePos] = useState({ x: 50, y: 50 });
  const [systemDark, setSystemDark] = useState(true);
  const [rescanning, setRescanning] = useState(false);
  const [localDetected, setLocalDetected] = useState<DetectedLibrary[]>(detected);
  const [autoUpdate, setAutoUpdate] = useState(true);
  const [permStatuses, setPermStatuses] = useState<ScopeStatus[] | null>(null);
  const [permRunning, setPermRunning] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const titleBarRef = useRef<HTMLDivElement>(null);
  const { auth, signIn: authSignIn, cancelSignIn, inFlight: authInFlight } = useAuth();
  const { plan } = useEntitlements();

  // Pricing fetch removed — pricing hidden during beta

  // Sync localDetected when prop changes
  useEffect(() => { if (detected.length > 0) setLocalDetected(detected); }, [detected]);

  // Derive library info from local detected state (updated by re-scan)
  const rbLib = localDetected.find(d => d.type === "rekordbox");
  const srLib = localDetected.find(d => d.type === "serato");
  const rbCount = rbLib ? rbLib.trackCount.toLocaleString() : "0";
  const srCount = srLib ? srLib.trackCount.toLocaleString() : "0";
  const hasRb = !!rbLib;
  const hasSr = !!srLib;
  const noLibrariesFound = !hasRb && !hasSr;

  // No auto-select — user must choose explicitly

  // System dark mode
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(mq.matches);
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  // Titlebar drag
  useEffect(() => {
    const el = titleBarRef.current;
    if (!el) return;
    const onDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      invoke("start_window_drag").catch(() => {}); // best-effort
    };
    el.addEventListener("mousedown", onDown);
    return () => el.removeEventListener("mousedown", onDown);
  }, []);

  const isDark = theme === "auto" ? systemDark : theme === "dark";

  // Theme palette — light mode uses warm gray tones (not cool white)
  const c = {
    bg: isDark ? "#0a0a0f" : "#e2e6f2",
    text: isDark ? "#fff" : "#1a1a1e",
    sub: isDark ? "rgba(255,255,255,0.5)" : "rgba(30,30,30,0.75)",
    muted: isDark ? "rgba(255,255,255,0.3)" : "rgba(30,30,30,0.65)",
    faint: isDark ? "rgba(255,255,255,0.15)" : "rgba(30,30,30,0.2)",
    glassBg: isDark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.04)",
    glassBorder: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.10)",
    divider: isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.07)",
    dividerFaint: isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.04)",
    pillBg: isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.06)",
  };

  const glass: React.CSSProperties = {
    background: c.glassBg, border: `1px solid ${c.glassBorder}`,
    backdropFilter: "blur(40px) saturate(1.4)", WebkitBackdropFilter: "blur(40px) saturate(1.4)",
    borderRadius: 14, transition: "background 0.4s, border-color 0.4s",
  };

  // Mouse parallax
  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      if (!containerRef.current) return;
      const r = containerRef.current.getBoundingClientRect();
      setMousePos({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
    };
    window.addEventListener("mousemove", handleMove);
    return () => window.removeEventListener("mousemove", handleMove);
  }, []);

  // Navigation
  const go = (next: number) => {
    if (animating || next === step) return;
    setDirection(next > step ? 1 : -1);
    setAnimating(true);
    setTimeout(() => { setStep(next); setAnimating(false); }, 350);
  };
  const handleContinue = () => {
    // Block advancing past connect library (step 3) without selecting a source
    if (step === 3 && !importSource) return;
    if (step < TOTAL_STEPS - 1) go(step + 1);
  };
  const handleBack = () => { if (step > 0) go(step - 1); };
  const toggleFeature = (id: string) => {
    if (selectedFeatures.includes(id)) setSelectedFeatures(selectedFeatures.filter(f => f !== id));
    else if (selectedFeatures.length < 3) setSelectedFeatures([...selectedFeatures, id]);
  };

  // Complete onboarding
  const handleFinish = () => {
    // Map track density to CSS zoom display size
    const displaySize = density === "compact" ? "compact" as const : density === "spacious" ? "large" as const : "default" as const;
    // Persist auto-update preference
    try {
      const raw = localStorage.getItem("cadence_prefs");
      const stored = raw ? JSON.parse(raw) : {};
      stored.autoCheckUpdates = autoUpdate;
      localStorage.setItem("cadence_prefs", JSON.stringify(stored));
    } catch {} // best-effort
    onComplete({
      exportFormat: keyFormat,
      theme,
      trackDensity: density,
      topFeatures: selectedFeatures,
      importSource: importSource as UserPreferences["importSource"],
      importPath: importPath || undefined,
      displaySize,
    });
  };

  // Heading block
  const Head = ({ title, sub: subtitle }: { title: string; sub: string }) => (
    <div style={{ textAlign: "center", marginBottom: 12 }}>
      <h2 data-selectable style={{ fontSize: 34, fontWeight: 700, margin: "0 0 8px" }}>{title}</h2>
      <p data-selectable style={{ fontSize: 16, color: c.sub, margin: 0, lineHeight: 1.5 }}>{subtitle}</p>
    </div>
  );

  // Check if a feature's minimum plan is met by the current plan
  const planRank = { free: 0, pro: 1, max: 2, friends_family: 2 } as const;
  const isLocked = (minPlan?: "pro" | "max") => {
    if (!minPlan) return false;
    return planRank[plan] < planRank[minPlan];
  };

  // Plan badge for features
  const PlanBadge = ({ tier }: { tier: "pro" | "max" }) => (
    <span style={{
      fontSize: 11, fontWeight: 800, textTransform: "uppercase" as const,
      letterSpacing: "0.08em", padding: "2px 7px", borderRadius: 6,
      background: tier === "max"
        ? "linear-gradient(135deg, rgba(102,86,178,0.2), rgba(216,92,116,0.2))"
        : "linear-gradient(135deg, rgba(232,169,62,0.2), rgba(216,92,116,0.2))",
      color: tier === "max" ? "#6656B2" : "#E8A93E",
      border: `1px solid ${tier === "max" ? "rgba(102,86,178,0.3)" : "rgba(232,169,62,0.3)"}`,
    }}>
      {tier === "max" ? "Max" : "Pro"}
    </span>
  );

  // Recommended badge
  const RecBadge = () => (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: "var(--accent-orange)", background: "rgba(232,169,62,0.12)", border: "1px solid rgba(232,169,62,0.25)", borderRadius: 6, padding: "2px 10px", letterSpacing: 0.5 }}>Recommended</div>
      <div style={{ width: 0, height: 0, borderLeft: "4px solid transparent", borderRight: "4px solid transparent", borderTop: "4px solid rgba(232,169,62,0.35)" }} />
    </div>
  );

  // Preview tracks for density step
  const tracks = (sampleTracks && sampleTracks.length >= 5) ? sampleTracks.slice(0, 5) : PREV_TRACKS;

  return (
    <div ref={containerRef} style={{
      position: "fixed", inset: 0, background: c.bg, color: c.text,
      fontFamily: "var(--font, 'Plus Jakarta Sans', sans-serif)",
      display: "flex", flexDirection: "column", overflow: "hidden",
      minWidth: 0,
      transition: "background 0.5s ease, color 0.5s ease",
      borderRadius: 12,
    }}>
      <style>{`
        @keyframes wordmarkShine { 0% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } 100% { background-position: 0% 50%; } }
        @keyframes orangeShine { 0% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } 100% { background-position: 0% 50%; } }
        @keyframes blueShine { 0% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } 100% { background-position: 0% 50%; } }
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>

      {/* Dim overlay when sign-in is in flight */}
      {authInFlight && (
        <div style={{
          position: "absolute", inset: 0, zIndex: 15,
          background: isDark ? "rgba(0,0,0,0.4)" : "rgba(255,255,255,0.6)", backdropFilter: "blur(2px)",
          display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12,
          transition: "opacity 0.3s", pointerEvents: "all",
        }}>
          <div style={{ width: 32, height: 32, border: `3px solid rgba(232,169,62,0.3)`, borderTopColor: "#E8A93E", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
          <div style={{ fontSize: 15, fontWeight: 600, color: c.text }}>Waiting for sign-in…</div>
          <div style={{ fontSize: 12, color: c.sub }}>Complete sign-in in your browser</div>
          <button onClick={() => cancelSignIn()} style={{ marginTop: 8, background: "none", border: `1px solid ${isDark ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.15)"}`, borderRadius: 8, padding: "6px 16px", color: c.muted, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>Cancel</button>
        </div>
      )}

      {/* Background orbs */}
      <div style={{ position: "absolute", inset: 0, zIndex: 0, pointerEvents: "none", opacity: isDark ? 1 : 0.35, transition: "opacity 0.5s" }} aria-hidden>
        <div style={{ position: "absolute", borderRadius: "50%", filter: "blur(80px)", width: 320, height: 320, top: "-10%", left: "10%", background: "radial-gradient(circle, rgba(232,169,62,0.18), transparent 70%)", transform: `translate(${(mousePos.x-50)*0.3}px, ${(mousePos.y-50)*0.3}px)`, transition: "transform 0.3s ease-out" }} />
        <div style={{ position: "absolute", borderRadius: "50%", filter: "blur(80px)", width: 280, height: 280, bottom: "-5%", right: "15%", background: "radial-gradient(circle, rgba(102,86,178,0.15), transparent 70%)", transform: `translate(${(mousePos.x-50)*-0.2}px, ${(mousePos.y-50)*-0.2}px)`, transition: "transform 0.3s ease-out" }} />
        <div style={{ position: "absolute", inset: 0, background: isDark ? "radial-gradient(ellipse at center, transparent 40%, rgba(0,0,0,0.5) 100%)" : "radial-gradient(ellipse at center, transparent 40%, rgba(200,195,185,0.4) 100%)" }} />
      </div>

      {/* Titlebar drag zone — starts 80pt in from the left so the
          macOS traffic-light cluster (~70x22pt at top-left under
          titleBarStyle: Overlay) isn't competing for hit events with
          our drag region. */}
      <div ref={titleBarRef} style={{ position: "absolute", top: 0, left: 80, right: 0, height: 52, zIndex: 20, WebkitAppRegion: "drag" } as CSSCustomProperties} />

      {/* Screen reader step announcement */}
      <div aria-live="polite" aria-atomic="true" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0,0,0,0)" }}>
        Step {step + 1} of {TOTAL_STEPS}
      </div>

      {/* Slide container */}
      <div style={{
        flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
        padding: "40px 48px 20px", position: "relative", zIndex: 5, overflow: "auto",
        minWidth: 0,
        opacity: animating ? 0 : 1, transform: animating ? `translateX(${direction * -30}px)` : "translateX(0)",
        transition: "all 0.35s cubic-bezier(0.4, 0, 0.2, 1)",
      }}>

        {/* ═══ STEP 0: BETA NOTICE ═══ */}
        {step === 0 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16, width: "100%", maxWidth: 520, minWidth: 0, textAlign: "center" }}>
            <div style={{ width: 64, height: 64, borderRadius: 16, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(232,169,62,0.10)", border: "1px solid rgba(232,169,62,0.20)" }}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#E8A93E" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
                <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
              </svg>
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: 2, color: "var(--accent-orange)", marginBottom: 8 }}>Early Access Beta</div>
              <h2 data-selectable style={{ fontSize: 30, fontWeight: 700, margin: "0 0 10px" }}>Welcome to the Cadence Beta</h2>
              <p data-selectable style={{ fontSize: 15, color: c.sub, margin: 0, lineHeight: 1.6 }}>
                You're one of the first to try Cadence. This is a beta release — things may not be perfect yet, and we'd love your feedback.
              </p>
            </div>
            <div style={{ ...glass, padding: "18px 22px", width: "100%", minWidth: 0, textAlign: "left", display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(var(--status-ok-rgb), 0.10)", flexShrink: 0, marginTop: 2 }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--status-ok)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 2 }}>Your libraries are safe</div>
                  <div style={{ fontSize: 13, color: c.muted, lineHeight: 1.5 }}>Cadence automatically backs up your rekordbox and Serato libraries before making any changes. Backups are stored in <span style={{ fontFamily: "monospace", fontSize: 11, color: c.sub }}>~/Music/Cadence/Backups</span>.</div>
                </div>
              </div>
              <div style={{ height: 1, background: c.divider }} />
              <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(232,169,62,0.10)", flexShrink: 0, marginTop: 2 }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#E8A93E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6"/></svg>
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 2 }}>Full Disk Access required</div>
                  <div style={{ fontSize: 13, color: c.muted, lineHeight: 1.5 }}>macOS will ask you to grant Cadence access to read your DJ library files. This is required for Cadence to detect and analyze your music.</div>
                </div>
              </div>
              <div style={{ height: 1, background: c.divider }} />
              <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(216,92,116,0.10)", flexShrink: 0, marginTop: 2 }}>
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#D85C74" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"><path d="M2 3h12a1 1 0 011 1v7a1 1 0 01-1 1H5l-3 3V4a1 1 0 011-1z"/></svg>
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 2 }}>Send us feedback</div>
                  <div style={{ fontSize: 13, color: c.muted, lineHeight: 1.5 }}>Found a bug or have an idea? Use the <span style={{ fontWeight: 600, color: c.sub }}>Feedback</span> tab in the sidebar to let us know. We read every submission.</div>
                </div>
              </div>
            </div>
            <p data-selectable style={{ fontSize: 11, color: c.muted, margin: "4px 0 0", lineHeight: 1.5 }}>
              By continuing, you understand this is pre-release software and agree to let Cadence create automatic backups of your libraries.
            </p>
          </div>
        )}

        {/* ═══ STEP 1: WELCOME ═══ */}
        {step === 1 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, width: "100%", maxWidth: 640, minWidth: 0 }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginBottom: 32 }}>
              <div style={{ marginBottom: 16, filter: "drop-shadow(0 4px 20px rgba(232,169,62,0.2))" }}>
                <svg width="72" height="72" viewBox="0 0 72 72" fill="none">
                  <defs><linearGradient id="ib" x1="0" y1="0" x2="72" y2="72" gradientUnits="userSpaceOnUse"><stop offset="0%" stopColor="#1a1428"/><stop offset="100%" stopColor="#0d0a14"/></linearGradient></defs>
                  <rect width="72" height="72" rx="16" fill="url(#ib)"/><rect x=".5" y=".5" width="71" height="71" rx="15.5" stroke="rgba(255,255,255,0.08)"/>
                  <rect x="9" y="16.7" width="10.5" height="38.5" rx="5.2" fill="#E8A93E"/><rect x="23.6" y="24.9" width="10.5" height="22.2" rx="5.2" fill="#D85C74"/><rect x="38.2" y="10.5" width="10.5" height="50.9" rx="5.2" fill="#C47AAC"/><rect x="52.9" y="20.1" width="10.5" height="31.8" rx="5.2" fill="#6656B2"/>
                </svg>
              </div>
              <p data-selectable style={{ fontSize: 11, color: c.muted, fontWeight: 600, letterSpacing: 4, margin: "0 0 6px" }}>WELCOME TO</p>
              <h1 data-selectable style={{ fontSize: 72, fontWeight: 800, background: "linear-gradient(135deg, #E8A93E 0%, #D85C74 40%, #6656B2 60%, #E8A93E 100%)", backgroundSize: "200% 100%", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", margin: "0 0 14px", letterSpacing: -1, lineHeight: 1, filter: isDark ? "drop-shadow(0 0 30px rgba(232,169,62,0.35)) drop-shadow(0 0 60px rgba(216,92,116,0.2))" : "drop-shadow(0 0 20px rgba(232,169,62,0.15))", animation: "wordmarkShine 3s ease-in-out infinite" }}>Cadence</h1>
              <p data-selectable style={{ fontSize: 18, color: c.sub, fontWeight: 500, margin: "0 0 6px" }}>Your music. Your rules.</p>
              <p data-selectable style={{ fontSize: 13, fontWeight: 600, margin: 0, letterSpacing: 1.5, background: "linear-gradient(90deg, #E8A93E, #D85C74, #6656B2)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", opacity: isDark ? 0.7 : 0.85 }}>Clean · Organize · Perform</p>
            </div>
            <div style={{ display: "flex", gap: 12, width: "100%", maxWidth: 380, minWidth: 0, justifyContent: "center" }}>
              {hasRb && (
                <div style={{ backdropFilter: "blur(40px)", borderRadius: 14, padding: "20px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 8, flex: 1, minWidth: 0, background: "linear-gradient(135deg, rgba(232,169,62,0.12), rgba(232,169,62,0.04))", border: "1px solid rgba(232,169,62,0.18)" }}>
                  <RekordboxLogo size={44} glow />
                  <span style={{ fontSize: 24, fontWeight: 800, fontVariantNumeric: "tabular-nums", background: "linear-gradient(90deg, #E8A93E, #EFC06A, #E8A93E, #E8A93E)", backgroundSize: "200% 100%", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", animation: "orangeShine 3s ease-in-out infinite" }}>{rbCount}</span>
                  <span style={{ fontSize: 13, color: c.sub, fontWeight: 600 }}>rekordbox</span>
                </div>
              )}
              {hasSr && (
                <div style={{ backdropFilter: "blur(40px)", borderRadius: 14, padding: "20px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 8, flex: 1, minWidth: 0, background: "linear-gradient(135deg, rgba(0,212,255,0.12), rgba(0,212,255,0.04))", border: "1px solid rgba(0,212,255,0.18)" }}>
                  <SeratoLogo size={44} glow />
                  <span style={{ fontSize: 24, fontWeight: 800, fontVariantNumeric: "tabular-nums", background: "linear-gradient(90deg, #00d4ff, #5ce1ff, #a0ecff, #00d4ff)", backgroundSize: "200% 100%", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", animation: "blueShine 3s ease-in-out infinite" }}>{srCount}</span>
                  <span style={{ fontSize: 13, color: c.sub, fontWeight: 600 }}>Serato DJ</span>
                </div>
              )}
            </div>
            <p data-selectable style={{ fontSize: 12, color: c.muted, margin: "16px 0 0", textAlign: "center" }}>Cadence never modifies your files or shares your data.</p>
          </div>
        )}

        {/* ═══ STEP 3: CONNECT ═══ */}
        {step === 3 && (() => {
          const bothFound = hasRb && hasSr;
          const totalCount = ((rbLib?.trackCount ?? 0) + (srLib?.trackCount ?? 0)).toLocaleString();
          const sources = [
            { id: "all", name: "All Libraries", tracks: totalCount, clr: "var(--status-ok)", found: hasRb && hasSr, desc: "Merge rekordbox & Serato into one unified view", pro: true },
            { id: "rekordbox", name: "rekordbox", tracks: rbCount, clr: "#E8A93E", found: hasRb, desc: "BPM, key, beatgrids & hot cues preserved", pro: false },
            { id: "serato", name: "Serato DJ", tracks: srCount, clr: "#00d4ff", found: hasSr, desc: "Crates, BPM, key & beatgrid analysis preserved", pro: false },
          ];
          const selectSource = (id: string) => {
            setImportSource(id);
          };
          return (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, width: "100%", maxWidth: 640, minWidth: 0 }}>
            <Head title="Connect Your Library" sub={bothFound ? "Two DJ libraries found on this Mac. Choose one to start with." : "Select a library to get started."} />
            <div style={{ display: "flex", flexDirection: "column", gap: 10, width: "100%", minWidth: 0 }}>
              {sources.map(s => {
                const proLocked = s.pro && isLocked("pro");
                const off = !s.found || proLocked;
                return (
                <div key={s.id} role="button" tabIndex={0} style={{ ...glass, padding: "18px 20px", display: "flex", gap: 16, alignItems: "center", cursor: off ? "not-allowed" : "pointer", opacity: off ? (proLocked ? 0.5 : 0.4) : 1, minHeight: 64, minWidth: 0, position: "relative", zIndex: 2, userSelect: "none", ...(importSource === s.id && !off ? { border: `1px solid ${s.clr}50`, background: `${s.clr}0a` } : {}) }} onClick={(e) => { e.stopPropagation(); if (!off) selectSource(s.id); }}>
                  <div style={{ width: 44, height: 44, borderRadius: 11, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, color: s.clr, pointerEvents: "none", overflow: "hidden" }}>
                    {s.id === "all" ? (
                      <div style={{ position: "relative", width: 44, height: 44 }}>
                        <div style={{ position: "absolute", top: 2, left: 0 }}><RekordboxLogo size={28} /></div>
                        <div style={{ position: "absolute", bottom: 2, right: 0 }}><SeratoLogo size={28} /></div>
                      </div>
                    ) : s.id === "rekordbox" ? (
                      <RekordboxLogo size={40} />
                    ) : (
                      <SeratoLogo size={40} />
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4, pointerEvents: "none" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 16, fontWeight: 600 }}>{s.name}</span>
                      {s.pro && <span style={{ fontSize: 11, fontWeight: 800, textTransform: "uppercase" as const, letterSpacing: "0.08em", padding: "2px 7px", borderRadius: 6, background: "linear-gradient(135deg, rgba(232,169,62,0.2), rgba(216,92,116,0.2))", color: "var(--accent-orange)", border: "1px solid rgba(232,169,62,0.3)" }}>Pro</span>}
                      {s.found && !s.pro && <span style={{ fontSize: 11, color: c.muted, border: `1px solid ${c.faint}`, borderRadius: 4, padding: "2px 7px" }}>Auto-detected</span>}
                      {!s.found && <span style={{ fontSize: 11, color: c.faint, border: `1px solid ${c.faint}`, borderRadius: 4, padding: "2px 7px" }}>Not found</span>}
                      {importSource === s.id && !off && <span style={{ fontSize: 11, color: "var(--accent-orange)", background: "rgba(232,169,62,0.12)", border: "1px solid rgba(232,169,62,0.25)", borderRadius: 4, padding: "2px 7px", fontWeight: 700 }}>✓ Selected</span>}
                    </div>
                    <div style={{ fontSize: 14, color: c.sub }}>{s.found ? `${s.tracks.toLocaleString()} tracks found` : "Library not detected"}</div>
                    <div style={{ fontSize: 13, color: c.muted }}>{s.desc}</div>
                  </div>
                </div>);
              })}
              {noLibrariesFound && onRequestPermissions && (
                <button
                  style={{ ...glass, padding: "14px 20px", display: "flex", gap: 12, alignItems: "center", cursor: rescanning ? "wait" : "pointer", width: "100%", border: `1px solid rgba(var(--status-ok-rgb), 0.25)`, background: "rgba(var(--status-ok-rgb), 0.05)", fontFamily: "inherit", color: c.text, fontSize: 14, fontWeight: 600 }}
                  disabled={rescanning}
                  onClick={async () => {
                    setRescanning(true);
                    try {
                      const libs = await onRequestPermissions();
                      if (libs.length > 0) setLocalDetected(libs);
                    } catch {} // best-effort
                    setRescanning(false);
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--status-ok)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                  {rescanning ? "Scanning..." : "Grant Access & Scan"}
                </button>
              )}
              <div style={{ textAlign: "center", padding: "8px 0" }}><span style={{ fontSize: 11, color: c.sub, textTransform: "uppercase", letterSpacing: 1.5 }}>or</span></div>
              {/* Import */}
              <div role="button" tabIndex={0} style={{ ...glass, padding: "16px 20px", display: "flex", gap: 16, alignItems: "center", cursor: "pointer", minHeight: 60, position: "relative", zIndex: 2, userSelect: "none", ...(importSource === "import" ? { border: "1px solid rgba(232,169,62,0.3)", background: "rgba(232,169,62,0.04)" } : {}) }} onClick={async () => {
                const path = await invoke<string | null>("pick_library_file");
                if (path) { setImportPath(path); selectSource("import"); }
              }}>
                <div style={{ width: 44, height: 44, borderRadius: 11, border: `1.5px solid ${c.faint}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, color: "var(--accent-orange)", pointerEvents: "none" }}>
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6a2 2 0 012-2h3l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2V6z"/><path d="M10 9v4M8 11h4"/></svg>
                </div>
                <div style={{ flex: 1, pointerEvents: "none", display: "flex", flexDirection: "column", gap: 3 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 15, fontWeight: 600 }}>Import Library</span>
                    {importSource === "import" && importPath && <span style={{ fontSize: 11, color: "var(--accent-orange)", background: "rgba(232,169,62,0.12)", border: "1px solid rgba(232,169,62,0.25)", borderRadius: 4, padding: "2px 7px", fontWeight: 700 }}>✓ Selected</span>}
                  </div>
                  <div style={{ fontSize: 12, color: c.muted }}>{importSource === "import" && importPath ? importPath.split("/").pop() : "Point Cadence to a rekordbox XML or Serato database"}</div>
                </div>
              </div>
              {/* Start Fresh */}
              <div role="button" tabIndex={0} style={{ ...glass, padding: "16px 20px", display: "flex", gap: 16, alignItems: "center", cursor: "pointer", minHeight: 60, position: "relative", zIndex: 2, userSelect: "none", ...(importSource === "none" ? { border: "1px solid rgba(var(--status-ok-rgb), 0.3)", background: "rgba(var(--status-ok-rgb), 0.04)" } : {}) }} onClick={() => selectSource("none")}>
                <div style={{ width: 44, height: 44, borderRadius: 11, border: "1.5px solid rgba(var(--status-ok-rgb), 0.4)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, color: "var(--status-ok)", pointerEvents: "none" }}>
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.5"/><path d="M7 10h6M10 7v6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
                </div>
                <div style={{ flex: 1, pointerEvents: "none", display: "flex", flexDirection: "column", gap: 3 }}>
                  <div style={{ fontSize: 15, fontWeight: 600 }}>Start Fresh</div>
                  <div style={{ fontSize: 12, color: c.muted }}>Build your library from scratch · Import any time later</div>
                </div>
              </div>
            </div>
            <p data-selectable style={{ fontSize: 11, color: c.sub, textAlign: "center", marginTop: 8 }}>Your files are never moved or modified without your explicit approval.</p>
          </div>);
        })()}

        {/* ═══ STEP 4: KEY FORMAT ═══ */}
        {step === 4 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16, width: "100%", maxWidth: 720, minWidth: 0 }}>
            <Head title="Key Format" sub="Choose how musical keys display throughout your library." />
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 0 }}><RecBadge /></div>
            <div style={{ display: "flex", gap: 16, width: "100%", minWidth: 0 }}>
              {([
                { v: "camelot" as const, l: "Camelot", d: "The DJ standard" },
                { v: "both" as const, l: "Both", d: "Side by side" },
                { v: "musical" as const, l: "Musical", d: "Traditional notation" },
              ]).map(o => (
                <div key={o.v} style={{ ...glass, padding: "24px 20px 28px", display: "flex", flexDirection: "column", alignItems: "center", flex: 1, minWidth: 0, cursor: "pointer", transition: "border-color 0.25s, background 0.25s", ...(keyFormat === o.v ? { border: "1px solid rgba(232,169,62,0.35)", background: "rgba(232,169,62,0.06)" } : {}) }} onClick={() => setKeyFormat(o.v)}>
                  <div style={{ textAlign: "center", marginBottom: 20 }}><div style={{ fontSize: 17, fontWeight: 700 }}>{o.l}</div><div style={{ fontSize: 12, color: c.muted, marginTop: 4 }}>{o.d}</div></div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", flex: 1, width: "100%" }}>
                    {o.v === "both" ? (
                      <div style={{ display: "flex", gap: 20, width: "100%", justifyContent: "center" }}>
                        <div style={{ display: "flex", flexDirection: "column", gap: 12, alignItems: "center" }}>
                          <div style={{ fontSize: 10, color: c.muted, fontWeight: 600, letterSpacing: 0.5, textTransform: "uppercase" }}>Camelot</div>
                          {KEY_EXAMPLES.map((k,i) => <div key={i} style={{ fontSize: 18, fontWeight: 800, color: camelotColor(k.camelot), textShadow: `0 0 12px ${camelotColor(k.camelot)}44` }}>{k.camelot}</div>)}
                        </div>
                        <div style={{ width: 1, background: c.divider, alignSelf: "stretch" }} />
                        <div style={{ display: "flex", flexDirection: "column", gap: 12, alignItems: "center" }}>
                          <div style={{ fontSize: 10, color: c.muted, fontWeight: 600, letterSpacing: 0.5, textTransform: "uppercase" }}>Musical</div>
                          {KEY_EXAMPLES.map((k,i) => <div key={i} style={{ fontSize: 18, fontWeight: 800, color: camelotColor(k.camelot), textShadow: `0 0 12px ${camelotColor(k.camelot)}44` }}>{k.musical}</div>)}
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 12, alignItems: "center" }}>
                        {KEY_EXAMPLES.map((k,i) => <div key={i} style={{ fontSize: 20, fontWeight: 800, color: camelotColor(k.camelot), textShadow: `0 0 12px ${camelotColor(k.camelot)}44` }}>{o.v === "camelot" ? k.camelot : k.musical}</div>)}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
            {/* Compact key reference — just 6 colored dots showing the spectrum */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 8, opacity: 0.5 }}>
              {[1,3,5,7,9,11].map(n => (
                <div key={n} style={{ width: 6, height: 6, borderRadius: "50%", background: camelotColor(`${n}A`) }} />
              ))}
              <span style={{ fontSize: 11, color: c.muted, marginLeft: 4 }}>12 keys · color-coded in your library</span>
            </div>
          </div>
        )}

        {/* ═══ STEP 5: WHAT MATTERS MOST ═══ */}
        {step === 5 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 20, width: "100%", maxWidth: 1000, minWidth: 0 }}>
            <div style={{ textAlign: "center" }}>
              <h2 data-selectable style={{ fontSize: 34, fontWeight: 700, margin: "0 0 8px" }}>What Matters Most?</h2>
              <p data-selectable style={{ fontSize: 16, fontWeight: 600, margin: "0 0 4px", color: c.text }}>Pick up to 3 features to prioritize.</p>
              <p data-selectable style={{ fontSize: 14, color: c.sub, margin: 0, lineHeight: 1.4 }}>Cadence will highlight these tools when you launch.</p>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 180px), 1fr))", gap: 14, width: "100%", minWidth: 0 }}>
              {FEATURES.map(f => {
                const locked = isLocked(f.minPlan);
                const soon = f.comingSoon;
                const on = selectedFeatures.includes(f.id);
                const maxed = selectedFeatures.length >= 3 && !on;
                const disabled = locked || maxed;
                const soonOnly = soon && !locked;
                return (
                  <div key={f.id} className="ob-feature-card" data-disabled={disabled || soon ? "true" : undefined} style={{
                    ...glass, padding: "24px 18px", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center",
                    gap: 10, cursor: (disabled || soon) ? "not-allowed" : "pointer",
                    opacity: soon ? 0.55 : disabled ? (locked ? 0.45 : 0.3) : 1,
                    position: "relative", transition: "all 0.25s", minWidth: 0,
                    ...(soonOnly ? { borderStyle: "dashed" } : {}),
                    ...(on && !disabled && !soon
                      ? { borderColor: `${f.color}60`, background: `${f.color}0c`, boxShadow: `0 0 20px ${f.color}15` }
                      : { borderColor: c.glassBorder, background: c.glassBg, boxShadow: "none" }),
                  }} onClick={() => { if (!disabled && !soon) toggleFeature(f.id); }}>
                    <div style={{
                      width: 48, height: 48, borderRadius: 14, display: "flex", alignItems: "center", justifyContent: "center",
                      background: on ? `${f.color}20` : `${f.color}10`, color: f.color,
                      fontSize: 22, transition: "all 0.25s",
                      filter: locked ? "grayscale(0.6)" : "none",
                      boxShadow: on ? `0 0 16px ${f.color}30` : "none",
                    }}>
                      {locked
                        ? <svg width="18" height="18" viewBox="0 0 16 16" fill="none"><rect x="3" y="7" width="10" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.3"/><path d="M5 7V5a3 3 0 016 0v2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>
                        : f.icon
                      }
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 5 }}>
                      <span style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.2 }}>{f.label}</span>
                      {f.minPlan && !soon && <PlanBadge tier={f.minPlan} />}
                      {soon && <span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", padding: "3px 10px", borderRadius: 6, background: isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.04)", color: c.muted, border: `1px dashed ${c.faint}` }}>Coming Soon</span>}
                    </div>
                    <div style={{ fontSize: 12, color: c.muted, lineHeight: 1.4 }}>{f.sub}</div>
                    {on && !disabled && !soon && <div style={{ position: "absolute", top: 10, right: 10, width: 22, height: 22, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, color: "#fff", fontWeight: 800, background: f.color, boxShadow: `0 0 8px ${f.color}50` }}>✓</div>}
                    {locked && !soon && <div style={{ position: "absolute", top: 10, right: 10, fontSize: 11, color: c.muted, fontWeight: 600 }}>Upgrade</div>}
                  </div>
                );
              })}
            </div>
            <div style={{ fontSize: 14, color: selectedFeatures.length > 0 ? c.sub : c.muted, fontWeight: 600, transition: "color 0.25s" }}>
              {selectedFeatures.length === 0 ? "Select your top features" : `${selectedFeatures.length} of 3 selected`}
            </div>
          </div>
        )}

        {/* ═══ STEP 6: APPEARANCE ═══ */}
        {step === 6 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16, width: "100%", maxWidth: 720, minWidth: 0 }}>
            <Head title="Appearance" sub="Choose your look. Auto follows your macOS system setting." />
            <div style={{ display: "flex", gap: 16, width: "100%", minWidth: 0 }}>
              {([
                { v: "dark" as const, l: "Dark", d: "Late-night sessions" },
                { v: "auto" as const, l: "Auto", d: "Follows macOS" },
                { v: "light" as const, l: "Light", d: "Bright environments" },
              ]).map(o => {
                const isAuto = o.v === "auto";
                const pDark = o.v === "dark" || (isAuto && systemDark);
                const miniApp = (dark: boolean, clipLeft?: boolean, clipRight?: boolean) => (
                  <div style={{ width: clipLeft || clipRight ? "50%" : "100%", height: "100%", overflow: "hidden", display: "flex", flexDirection: "column", background: dark ? "#1a1a2e" : "#f0f0f4", ...(clipLeft ? { borderRadius: "10px 0 0 10px" } : clipRight ? { borderRadius: "0 10px 10px 0" } : { borderRadius: 10 }) }}>
                    <div style={{ height: 20, display: "flex", alignItems: "center", padding: "0 8px", background: dark ? "#0d0d18" : "#e0e0e6", flexShrink: 0 }}>
                      <div style={{ display: "flex", gap: 3 }}>{["#ff5f57","#febc2e","#4ade80"].map((bg,i) => <div key={i} style={{ width: 5, height: 5, borderRadius: "50%", background: bg }}/>)}</div>
                    </div>
                    <div style={{ display: "flex", flex: 1, gap: 4, padding: 5 }}>
                      <div style={{ width: "30%", borderRadius: 4, padding: 5, display: "flex", flexDirection: "column", gap: 4, background: dark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.04)" }}>
                        {[70,55,65,45].map((w,i) => <div key={i} style={{ height: 3, borderRadius: 2, width: `${w}%`, background: dark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.1)", opacity: 1-i*0.15 }}/>)}
                      </div>
                      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4, padding: 5 }}>
                        {[0,1,2,3].map(i => <div key={i} style={{ height: 3, borderRadius: 2, width: `${85-i*8}%`, background: dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.07)", opacity: 1-i*0.15 }}/>)}
                      </div>
                    </div>
                  </div>
                );
                return (
                  <div key={o.v} style={{ ...glass, padding: "22px 20px 20px", display: "flex", flexDirection: "column", alignItems: "center", gap: 0, flex: 1, minWidth: 0, cursor: "pointer", transition: "all 0.25s", ...(theme === o.v ? { border: "1px solid rgba(232,169,62,0.35)", background: "rgba(232,169,62,0.06)" } : {}) }} onClick={() => setTheme(o.v)}>
                    <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 4 }}>{o.l}</div>
                    <div style={{ fontSize: 12, color: c.muted, marginBottom: 16 }}>{o.d}</div>
                    <div style={{ width: "100%", height: 130, borderRadius: 10, overflow: "hidden", border: `1px solid ${c.glassBorder}`, position: "relative" }}>
                      {isAuto ? (
                        <div style={{ display: "flex", width: "100%", height: "100%" }}>
                          {miniApp(true, true, false)}
                          {miniApp(false, false, true)}
                        </div>
                      ) : (
                        miniApp(pDark)
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 8, padding: "12px 16px", ...glass, width: "100%", minWidth: 0, boxSizing: "border-box" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600 }}>Check for updates automatically</div>
                <div style={{ fontSize: 12, color: c.muted, marginTop: 2 }}>Get notified when a new version is available</div>
              </div>
              <button
                onClick={() => setAutoUpdate(!autoUpdate)}
                style={{
                  position: "relative", width: 40, height: 22, borderRadius: 11, border: "none",
                  background: autoUpdate ? "rgba(var(--status-ok-rgb), 0.25)" : (isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)"),
                  cursor: "pointer", padding: 0, flexShrink: 0, transition: "background 0.2s",
                }}
              >
                <span style={{
                  position: "absolute", top: 3, left: autoUpdate ? 20 : 3,
                  width: 16, height: 16, borderRadius: "50%",
                  background: autoUpdate ? "var(--status-ok)" : (isDark ? "rgba(255,255,255,0.4)" : "rgba(0,0,0,0.25)"),
                  transition: "all 0.2s",
                }} />
              </button>
            </div>
          </div>
        )}

        {/* ═══ STEP 7: DISPLAY SIZE ═══ */}
        {step === 7 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, width: "100%", maxWidth: 720, minWidth: 0 }}>
            <Head title="Display Size" sub="Adjusts the overall app size and track density together." />
            <div style={{ width: "100%", minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 0 }}>
              <div style={{ marginBottom: 10 }}><RecBadge /></div>
              <div style={{ display: "flex", background: c.pillBg, borderRadius: 10, padding: 3, width: "100%", maxWidth: 400, minWidth: 0, boxSizing: "border-box", marginBottom: 20 }}>
                {(["Compact","Regular","Large"] as const).map(label => {
                  const v = label === "Compact" ? "compact" : label === "Large" ? "spacious" : "comfortable";
                  const on = density === v;
                  return (
                    <button key={v} style={{ flex: 1, padding: "10px 0", borderRadius: 8, border: "none", fontFamily: "inherit", fontSize: 14, fontWeight: 600, cursor: "pointer", transition: "background 0.3s ease, color 0.3s ease", background: on ? (isDark ? "rgba(232,169,62,0.15)" : "rgba(232,169,62,0.18)") : "transparent", color: on ? "#E8A93E" : c.sub }} onClick={() => setDensity(v)}>{label}</button>
                  );
                })}
              </div>
              <div style={{ ...glass, width: "100%", minWidth: 0, overflow: "hidden" }}>
                {/* Column headers */}
                <div style={{ display: "flex", alignItems: "center", padding: "10px 20px", borderBottom: `1px solid ${c.divider}`, minWidth: 0 }}>
                  <div style={{ flex: 3, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 11, fontWeight: 600, color: c.muted, letterSpacing: 0.5, textTransform: "uppercase" }}>Title</div>
                  <div style={{ width: 1, alignSelf: "stretch", background: c.divider }} />
                  <div style={{ flex: 3, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 11, fontWeight: 600, color: c.muted, letterSpacing: 0.5, textTransform: "uppercase", paddingLeft: 12 }}>Artist</div>
                  <div style={{ width: 1, alignSelf: "stretch", background: c.divider }} />
                  <div style={{ width: 60, fontSize: 11, fontWeight: 600, color: c.muted, letterSpacing: 0.5, textTransform: "uppercase", textAlign: "right" }}>BPM</div>
                  <div style={{ width: 1, alignSelf: "stretch", background: c.divider, marginLeft: 8 }} />
                  {keyFormat === "both" ? (
                    <>
                      <div style={{ width: 50, fontSize: 11, fontWeight: 600, color: c.muted, letterSpacing: 0.5, textTransform: "uppercase", textAlign: "right" }}>Key</div>
                      <div style={{ width: 1, alignSelf: "stretch", background: c.divider }} />
                      <div style={{ width: 50, fontSize: 11, fontWeight: 600, color: c.muted, letterSpacing: 0.5, textTransform: "uppercase", textAlign: "right" }}>M. Key</div>
                    </>
                  ) : (
                    <div style={{ width: 70, fontSize: 11, fontWeight: 600, color: c.muted, letterSpacing: 0.5, textTransform: "uppercase", textAlign: "right" }}>Key</div>
                  )}
                </div>
                {/* Track rows */}
                {tracks.map((tk, i) => {
                  const h = density === "compact" ? 34 : density === "spacious" ? 52 : 42;
                  const fs = density === "compact" ? 13 : density === "spacious" ? 15 : 14;
                  const isActive = i === 0;
                  const keyClr = camelotColor(tk.key);
                  const musKey = toMusical(tk.key);
                  return (
                    <div key={i} style={{ display: "flex", alignItems: "center", padding: "0 20px", height: h, minWidth: 0, fontSize: fs, opacity: 1 - i * 0.03, borderBottom: i < 4 ? `1px solid ${c.dividerFaint}` : "none", transition: "height 0.5s cubic-bezier(0.22, 1, 0.36, 1)", cursor: "default", position: "relative", ...(isActive ? { background: isDark ? "rgba(216,92,116,0.06)" : "rgba(216,92,116,0.08)", boxShadow: "inset 3px 0 0 #D85C74" } : {}) }}>
                      <div style={{ flex: 3, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 500 }}>{tk.title}</div>
                      <div style={{ width: 1, alignSelf: "stretch", background: c.dividerFaint }} />
                      <div style={{ flex: 3, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: c.sub, paddingLeft: 12 }}>{tk.artist}</div>
                      <div style={{ width: 1, alignSelf: "stretch", background: c.dividerFaint }} />
                      <div style={{ width: 60, textAlign: "right", color: c.sub, fontVariantNumeric: "tabular-nums" }}>{tk.bpm}</div>
                      <div style={{ width: 1, alignSelf: "stretch", background: c.dividerFaint, marginLeft: 8 }} />
                      {keyFormat === "both" ? (
                        <>
                          <div style={{ width: 50, textAlign: "right", fontWeight: 700 }}>
                            <span style={{ color: keyClr, fontSize: density === "compact" ? 12 : 13, fontWeight: 800 }}>{tk.key}</span>
                          </div>
                          <div style={{ width: 1, alignSelf: "stretch", background: c.dividerFaint }} />
                          <div style={{ width: 50, textAlign: "right", fontWeight: 700 }}>
                            <span style={{ color: keyClr, fontSize: density === "compact" ? 12 : 13, fontWeight: 800 }}>{musKey}</span>
                          </div>
                        </>
                      ) : (
                        <div style={{ width: 70, textAlign: "right", fontWeight: 700 }}>
                          <span style={{ color: keyClr, fontSize: density === "compact" ? 13 : 14, fontWeight: 800, textShadow: `0 0 10px ${keyClr}44` }}>
                            {keyFormat === "camelot" ? tk.key : musKey}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <p data-selectable style={{ fontSize: 12, color: c.muted, marginTop: 12, textAlign: "center" }}>
                {density === "compact" ? "Maximum tracks visible — ideal for large libraries" : density === "spacious" ? "Extra breathing room — easy on the eyes during long sessions" : "Balanced density for everyday use"}
              </p>
            </div>
          </div>
        )}

        {/* ═══ STEP 2: SIGN IN / PLANS ═══ */}
        {step === 2 && (() => {
          if (auth.status === "signedIn") {
            const displayName = (auth.profile?.displayName || "DJ").split(" ")[0];
            const avatarUrl = auth.profile?.avatarUrl;
            const planLabel = plan === "friends_family" ? "Max"
              : plan === "max" ? "Max"
              : plan === "pro" ? "Pro"
              : "Beta";
            const isPaid = plan !== "free";

            return (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: "100%", maxWidth: 440, flex: 1, gap: 0 }}>

                {/* ── Glass card ── */}
                <div style={{
                  ...glass,
                  borderRadius: 20,
                  padding: "40px 36px 36px",
                  width: "100%",
                  display: "flex", flexDirection: "column", alignItems: "center",
                  position: "relative",
                  overflow: "hidden",
                }}>
                  {/* Subtle gradient glow at top */}
                  <div style={{ position: "absolute", top: -60, left: "50%", transform: "translateX(-50%)", width: 200, height: 120, borderRadius: "50%", background: "radial-gradient(circle, rgba(232,169,62,0.12) 0%, rgba(216,92,116,0.08) 50%, transparent 70%)", filter: "blur(30px)", pointerEvents: "none" }} />

                  {/* Avatar */}
                  <div style={{ position: "relative", marginBottom: 20 }}>
                    {avatarUrl ? (
                      <img src={avatarUrl} alt="" style={{
                        width: 80, height: 80, borderRadius: "50%", objectFit: "cover",
                        border: `2px solid ${isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.08)"}`,
                        boxShadow: "0 4px 24px rgba(0,0,0,0.3)",
                      }} />
                    ) : (
                      <div style={{
                        width: 80, height: 80, borderRadius: "50%",
                        background: "linear-gradient(135deg, #E8A93E, #D85C74, #6656B2)",
                        display: "flex", alignItems: "center", justifyContent: "center",
                        fontSize: 30, fontWeight: 800, color: "#fff",
                        boxShadow: "0 4px 24px rgba(216,92,116,0.25)",
                      }}>
                        {displayName[0].toUpperCase()}
                      </div>
                    )}
                    {/* Verified checkmark badge */}
                    <div style={{
                      position: "absolute", bottom: -2, right: -2,
                      width: 24, height: 24, borderRadius: "50%",
                      background: isDark ? "#1a1a2e" : "#e2e6f2",
                      display: "flex", alignItems: "center", justifyContent: "center",
                    }}>
                      <div style={{
                        width: 20, height: 20, borderRadius: "50%",
                        background: "linear-gradient(135deg, #4ade80, #22c55e)",
                        display: "flex", alignItems: "center", justifyContent: "center",
                      }}>
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
                      </div>
                    </div>
                  </div>

                  {/* Name */}
                  <h2 data-selectable style={{ fontSize: 24, fontWeight: 800, margin: 0, letterSpacing: "-0.02em", textAlign: "center" }}>
                    {displayName}
                  </h2>

                  {/* Email */}
                  {auth.profile?.displayName && (
                    <p data-selectable style={{ fontSize: 13, color: c.sub, margin: "4px 0 0", textAlign: "center" }}>
                      Welcome back
                    </p>
                  )}

                  {/* Divider */}
                  <div style={{ width: "100%", height: 1, background: c.glassBorder, margin: "24px 0" }} />

                  {/* Status row */}
                  <div style={{ display: "flex", gap: 16, width: "100%" }}>
                    {[
                      { label: "Plan", value: planLabel },
                      { label: "Status", value: "Active" },
                      { label: "Version", value: `v${__APP_VERSION__}` },
                    ].map((item, i) => (
                      <div key={i} style={{ flex: 1, textAlign: "center" }}>
                        <div style={{ fontSize: 10, fontWeight: 600, color: c.muted, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>
                          {item.label}
                        </div>
                        <div style={{ fontSize: 15, fontWeight: 700, color: item.label === "Status" ? "var(--status-ok)" : undefined }}>
                          {item.value}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Subtle message below card */}
                <p data-selectable style={{ fontSize: 13, color: c.muted, margin: "20px 0 0", textAlign: "center", lineHeight: 1.6 }}>
                  {isPaid ? "All features unlocked. Let's get started." : "Your account is linked and ready."}
                </p>
              </div>
            );
          }

          /* ── Not signed in: Beta sign-in screen ── */
          return (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: "100%", maxWidth: 420, flex: 1, gap: 0 }}>

              {/* Glass card */}
              <div style={{
                ...glass,
                borderRadius: 20,
                padding: "44px 36px 36px",
                width: "100%",
                display: "flex", flexDirection: "column", alignItems: "center",
                position: "relative",
                overflow: "hidden",
              }}>
                {/* Gradient glow */}
                <div style={{ position: "absolute", top: -60, left: "50%", transform: "translateX(-50%)", width: 200, height: 120, borderRadius: "50%", background: "radial-gradient(circle, rgba(232,169,62,0.12) 0%, rgba(216,92,116,0.08) 50%, transparent 70%)", filter: "blur(30px)", pointerEvents: "none" }} />

                {/* Lock icon */}
                <div style={{
                  width: 56, height: 56, borderRadius: 16,
                  background: "linear-gradient(135deg, rgba(232,169,62,0.12), rgba(216,92,116,0.12))",
                  border: `1px solid ${isDark ? "rgba(232,169,62,0.2)" : "rgba(232,169,62,0.15)"}`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  marginBottom: 24,
                }}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="url(#ob-lock-grad)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <defs><linearGradient id="ob-lock-grad" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse"><stop offset="0%" stopColor="#E8A93E"/><stop offset="100%" stopColor="#D85C74"/></linearGradient></defs>
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                  </svg>
                </div>

                <h2 data-selectable style={{ fontSize: 22, fontWeight: 800, margin: 0, letterSpacing: "-0.02em", textAlign: "center" }}>
                  Sign in to continue
                </h2>
                <p data-selectable style={{ fontSize: 14, color: c.sub, margin: "8px 0 0", textAlign: "center", lineHeight: 1.6 }}>
                  Cadence is currently in invite-only beta.<br />
                  Sign in with your beta account to get started.
                </p>

                {/* Sign in button */}
                <button
                  onClick={() => authSignIn()}
                  disabled={authInFlight}
                  style={{
                    width: "100%", marginTop: 28, padding: "14px 0", borderRadius: 12,
                    border: "none", fontFamily: "inherit",
                    background: "linear-gradient(135deg, #E8A93E, #D85C74)",
                    color: "#fff", fontSize: 15, fontWeight: 700,
                    cursor: authInFlight ? "wait" : "pointer",
                    letterSpacing: "0.02em",
                    opacity: authInFlight ? 0.7 : 1,
                    transition: "opacity 0.2s",
                  }}
                >
                  {authInFlight ? "Opening browser..." : "Sign In"}
                </button>

                {authInFlight && (
                  <button
                    onClick={cancelSignIn}
                    style={{ background: "none", border: "none", fontFamily: "inherit", fontSize: 12, color: c.muted, cursor: "pointer", marginTop: 12, padding: 0 }}
                  >
                    Cancel
                  </button>
                )}
              </div>

              {/* Skip sign-in for beta exploration */}
              <button
                onClick={() => go(step + 1)}
                style={{
                  width: "100%", marginTop: 12, padding: "12px 0", borderRadius: 12,
                  border: `1px solid ${isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)"}`,
                  background: "transparent", fontFamily: "inherit",
                  color: c.sub, fontSize: 13, fontWeight: 600,
                  cursor: "pointer", letterSpacing: "0.01em",
                  transition: "background 0.15s, color 0.15s",
                }}
                onMouseEnter={e => { e.currentTarget.style.background = isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.03)"; e.currentTarget.style.color = c.text; }}
                onMouseLeave={e => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = c.sub; }}
              >
                Continue without signing in
              </button>

              {/* Footer note */}
              <p data-selectable style={{ fontSize: 11, color: c.muted, margin: "16px 0 0", textAlign: "center", lineHeight: 1.6 }}>
                Don't have an account?{" "}
                <button
                  onClick={() => invoke("open_url_fallback", { url: `${CADENCE_DOMAIN}/login?client=cadence-desktop` })}
                  style={{ background: "none", border: "none", fontFamily: "inherit", fontSize: 11, fontWeight: 600, color: "var(--accent-orange)", cursor: "pointer", padding: 0, textDecoration: "underline", textUnderlineOffset: 2 }}
                >
                  Create one
                </button>
                <span style={{ margin: "0 6px", opacity: 0.4 }}>·</span>
                Signing in unlocks richer metadata, sync, and more.
              </p>
            </div>
          );
        })()}

        {/* ═══ STEP 8: GRANT ACCESS ═══ */}
        {step === 8 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 0, width: "100%", maxWidth: 560 }}>
            <div style={{ textAlign: "center", marginBottom: 28 }}>
              <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}>
                <svg width="56" height="56" viewBox="0 0 52 52" fill="none">
                  <defs><linearGradient id="pg" x1="0" y1="0" x2="52" y2="52" gradientUnits="userSpaceOnUse"><stop offset="0%" stopColor="#E8A93E"/><stop offset="50%" stopColor="#D85C74"/><stop offset="100%" stopColor="#6656B2"/></linearGradient></defs>
                  <path d="M26 6 L42 14 V26 C42 36 35 44 26 46 C17 44 10 36 10 26 V14 Z" stroke="url(#pg)" strokeWidth="2" fill="none"/>
                  <path d="M19 26 L24 31 L34 21" stroke="url(#pg)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <h2 data-selectable style={{ fontSize: 34, fontWeight: 700, margin: "0 0 8px" }}>Grant Folder Access</h2>
              <p data-selectable style={{ fontSize: 16, color: c.sub, margin: 0, lineHeight: 1.5, maxWidth: 480 }}>
                Cadence needs read access to your music folders to find missing files and scan your library. macOS will ask once per location — four dialogs may stack; click through each.
              </p>
            </div>

            {permStatuses === null ? (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, width: "100%", maxWidth: 440 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 10, width: "100%" }}>
                  {(["music", "downloads", "desktop", "volumes"] as const).map((s) => (
                    <div key={s} style={{ display: "flex", gap: 12, alignItems: "center", padding: "12px 14px", borderRadius: 10, background: isDark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.03)", border: `1px solid ${isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.08)"}` }}>
                      <div style={{ width: 8, height: 8, borderRadius: "50%", background: "rgba(232,169,62,0.5)" }} />
                      <span style={{ fontSize: 14, fontWeight: 600 }}>{scopeLabel(s)}</span>
                    </div>
                  ))}
                </div>
                <button
                  onClick={async () => {
                    if (permRunning) return;
                    setPermRunning(true);
                    try {
                      const result = await invoke<ScopeStatus[]>("prime_filesystem_access");
                      setPermStatuses(result);
                      if (allGranted(result)) {
                        // localStorage (not sessionStorage) — TCC grants
                        // persist across app restarts, so the "already
                        // primed" flag should too. Previously the user
                        // got re-prompted on every launch.
                        localStorage.setItem("cadence_fs_primed", "true");
                      }
                    } catch {
                      setPermStatuses([]);
                    } finally {
                      setPermRunning(false);
                    }
                  }}
                  disabled={permRunning}
                  style={{
                    padding: "13px 32px",
                    borderRadius: 12,
                    fontSize: 15,
                    fontWeight: 700,
                    cursor: permRunning ? "wait" : "pointer",
                    fontFamily: "inherit",
                    border: "none",
                    background: "linear-gradient(135deg, #E8A93E, #D85C74)",
                    color: "white",
                    opacity: permRunning ? 0.6 : 1,
                    transition: "all 0.2s cubic-bezier(0.4,0,0.2,1)",
                  }}
                >
                  {permRunning ? "Requesting..." : "Grant Access"}
                </button>
                <p data-selectable style={{ fontSize: 12, color: c.muted, margin: 0, textAlign: "center" }}>You can skip this and grant later — Cadence will ask again when needed.</p>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, width: "100%", maxWidth: 440 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 10, width: "100%" }}>
                  {permStatuses.map((s) => (
                    <div key={s.scope} style={{ display: "flex", gap: 12, alignItems: "center", padding: "12px 14px", borderRadius: 10, background: isDark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.03)", border: `1px solid ${s.granted ? "rgba(var(--status-ok-rgb), 0.25)" : "rgba(216,92,116,0.25)"}` }}>
                      <div style={{ width: 8, height: 8, borderRadius: "50%", background: s.granted ? "var(--status-ok)" : "#D85C74" }} />
                      <span style={{ fontSize: 14, fontWeight: 600 }}>{scopeLabel(s.scope)}</span>
                      <span style={{ marginLeft: "auto", fontSize: 12, color: s.granted ? "var(--status-ok)" : c.muted, fontWeight: 600 }}>{s.granted ? "Granted" : "Denied"}</span>
                    </div>
                  ))}
                </div>
                {permStatuses.some((s) => !s.granted) && (
                  <p data-selectable style={{ fontSize: 12, color: c.muted, margin: 0, textAlign: "center", maxWidth: 400 }}>
                    You can change these anytime in System Settings → Privacy & Security → Files and Folders.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* ═══ STEP 9: READY ═══ */}
        {step === 9 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 0, width: "100%", maxWidth: 580 }}>
            <div style={{ textAlign: "center", marginBottom: 24 }}>
              <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}>
                <svg width="56" height="56" viewBox="0 0 52 52" fill="none">
                  <defs><linearGradient id="rg" x1="0" y1="0" x2="52" y2="52" gradientUnits="userSpaceOnUse"><stop offset="0%" stopColor="#E8A93E"/><stop offset="50%" stopColor="#D85C74"/><stop offset="100%" stopColor="#6656B2"/></linearGradient></defs>
                  <circle cx="26" cy="26" r="22" stroke="url(#rg)" strokeWidth="2"/><path d="M16 26 L22 32 L36 18" stroke="url(#rg)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <h2 data-selectable style={{ fontSize: 34, fontWeight: 700, margin: "0 0 8px" }}>You're All Set</h2>
              <p data-selectable style={{ fontSize: 16, color: c.sub, margin: 0, lineHeight: 1.5 }}>Here's what Cadence will do when you launch.</p>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10, width: "100%", maxWidth: 480, margin: "0 auto" }}>
              {[
                { text: `${importSource === "rekordbox" ? "rekordbox" : importSource === "serato" ? "Serato DJ" : importSource === "import" ? "Imported" : "Fresh"} library ${importSource === "none" ? "— starting from scratch" : "connected"}`, detail: importSource === "none" ? "Add tracks manually or import a library any time" : importSource === "import" ? "Your imported library will be scanned and organized" : "Playlists, cue points, and all metadata preserved", color: "var(--accent-orange)" },
                { text: "Library health scan starts on first launch", detail: "Duplicates, missing files, and quality issues surfaced automatically", color: "var(--status-ok)" },
                { text: `Keys displayed in ${keyFormat === "camelot" ? "Camelot notation" : keyFormat === "musical" ? "Musical notation" : "Camelot & Musical side by side"}`, detail: "Applied consistently across your entire track list", color: "#00d4ff" },
                ...selectedFeatures.map(fId => { const f = FEATURES.find(x => x.id === fId); return f ? { text: `${f.label} prioritized`, detail: f.sub, color: f.color } : null; }).filter((x): x is { text: string; detail: string; color: string } => x !== null),
                { text: `${theme === "dark" ? "Dark" : theme === "light" ? "Light" : "Auto"} appearance${theme === "auto" ? " — follows macOS" : ""}`, detail: theme === "auto" ? "Switches automatically with your system" : `Locked to ${theme} mode regardless of system preference`, color: "var(--accent-pink)" },
                { text: `${density === "compact" ? "Compact" : density === "spacious" ? "Large" : "Regular"} display density`, detail: density === "compact" ? "Maximum tracks visible at once" : density === "spacious" ? "Extra breathing room between rows" : "Balanced view for everyday use", color: "var(--accent-purple)" },
                { text: autoUpdate ? "Automatic update checks enabled" : "Automatic update checks disabled", detail: autoUpdate ? "You'll be notified when a new version is available" : "You can check manually in Settings", color: autoUpdate ? "var(--status-ok)" : c.muted },
                { text: "Nothing is modified without your approval", detail: "Every change is explicit, reversible, and confirmed by you", color: c.muted },
              ].map((item, i) => (
                <div key={i} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                  <div style={{ width: 8, height: 8, borderRadius: "50%", marginTop: 6, flexShrink: 0, background: item.color }} />
                  <div style={{ maxWidth: 440 }}>
                    <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 2 }}>{item.text}</div>
                    <div style={{ fontSize: 13, color: c.muted }}>{item.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

      </div>{/* end slide container */}

      {/* ── Bottom chrome ── */}
      <div style={{ padding: "0 32px 32px", display: "flex", alignItems: "center", justifyContent: "space-between", position: "relative", zIndex: 10 }}>
        <div style={{ display: "flex", gap: 7, alignItems: "center", height: 10 }}>
          {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
            <div key={i} style={{ width: i === step ? 22 : 7, height: 7, borderRadius: i === step ? 4 : "50%", background: i === step ? "linear-gradient(135deg, #E8A93E, #D85C74)" : i < step ? "rgba(232,169,62,0.35)" : (isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.18)"), cursor: (i > 2 && auth.status !== "signedIn") || (i > 3 && !importSource) ? "not-allowed" : "pointer", transition: "all 0.35s cubic-bezier(0.4,0,0.2,1)" }} onClick={() => { if (i > 2 && auth.status !== "signedIn") return; if (i > 3 && !importSource) return; go(i); }} />
          ))}
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <button style={{ padding: "11px 26px", borderRadius: 10, fontSize: 15, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", border: `1px solid ${isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.1)"}`, background: isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.04)", color: isDark ? "rgba(255,255,255,0.6)" : "rgba(0,0,0,0.5)", opacity: step > 0 ? 1 : 0, pointerEvents: step > 0 ? "auto" : "none", transform: step > 0 ? "translateX(0)" : "translateX(-8px)", transition: "all 0.3s cubic-bezier(0.4,0,0.2,1)" }} onClick={handleBack}>Back</button>
          {(() => {
            const signInRequired = step === 2 && auth.status !== "signedIn";
            const libraryRequired = step === 3 && !importSource;
            const blocked = signInRequired || libraryRequired;
            return (
              <button
                disabled={blocked}
                style={{
                  padding: "11px 36px", borderRadius: 10, border: "none", fontFamily: "inherit",
                  background: blocked ? (isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)") : "linear-gradient(135deg, #E8A93E, #D85C74)",
                  color: blocked ? (isDark ? "rgba(255,255,255,0.25)" : "rgba(0,0,0,0.25)") : "#fff",
                  fontSize: 15, fontWeight: 700, cursor: blocked ? "not-allowed" : "pointer",
                  letterSpacing: 0.3, transition: "all 0.3s cubic-bezier(0.4,0,0.2,1)",
                }}
                onClick={step === TOTAL_STEPS - 1 ? handleFinish : handleContinue}
              >
                {step === TOTAL_STEPS - 1 ? "Open Cadence" : signInRequired ? "Sign in to continue" : libraryRequired ? "Select a library" : "Continue"}
              </button>
            );
          })()}
        </div>
        {step === TOTAL_STEPS - 1 && (
          <p data-selectable style={{ fontSize: 11, color: isDark ? "rgba(255,255,255,0.3)" : "rgba(0,0,0,0.3)", textAlign: "center", marginTop: 8, lineHeight: 1.5 }}>
            By continuing, you agree to our{" "}
            <a href="https://cadencedj.com/terms" target="_blank" rel="noopener noreferrer" style={{ color: "var(--text-3)", textDecoration: "underline" }}>Terms</a>
            {" "}and{" "}
            <a href="https://cadencedj.com/privacy" target="_blank" rel="noopener noreferrer" style={{ color: "var(--text-3)", textDecoration: "underline" }}>Privacy Policy</a>.
          </p>
        )}
      </div>

      {/* Fake Finder dialog removed — selection is now direct */}

    </div>
  );
}
