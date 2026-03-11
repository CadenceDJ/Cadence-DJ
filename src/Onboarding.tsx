import { useState, useEffect, useRef, Fragment } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CADENCE_DOMAIN, API_BASE } from "./config.ts";
import type { TooltipId } from "./lib/tooltips";
import { useAuth } from "./auth/useAuth.ts";
import { useEntitlements } from "./auth/useEntitlements.ts";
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
  { id: "duplicates",    label: "Duplicate Detection",  sub: "Find and safely remove duplicate tracks",                  color: "#E8A93E", icon: "⧉" },
  { id: "quality",       label: "Low Quality Detection", sub: "Flag low-bitrate and clipping tracks",                    color: "#4ade80", icon: "▽" },
  { id: "missing-tags",  label: "Missing Tags",              sub: "Surface tracks with incomplete metadata",                  color: "#00d4ff", icon: "⊘" },
  { id: "missing-files", label: "Missing Files",        sub: "Locate tracks whose audio files have moved or vanished",   color: "#fb923c", icon: "⚠" },
  { id: "orphans",       label: "Stale Tracks",         sub: "Find tracks that have never been played",                  color: "#c084fc", icon: "⧖" },
  { id: "organize",      label: "File Consolidator",    sub: "Move scattered audio files into a clean folder structure", color: "#ff6b6b", icon: "⇄", minPlan: "pro" },
  { id: "sync",          label: "Sync With DJ Apps",    sub: "Push changes back to rekordbox & Serato",                  color: "#5ac8fa", icon: "⚙", minPlan: "pro" },
  { id: "sets",          label: "AI Set Builder",       sub: "Smart suggestions for setlists and mixing — coming soon",  color: "#D85C74", icon: "◉", comingSoon: true },
];

const KEY_EXAMPLES = [
  { camelot: "8A", musical: "Am" },
  { camelot: "5B", musical: "Eb" },
  { camelot: "11A", musical: "F#m" },
  { camelot: "3A", musical: "Bbm" },
];
const TOTAL_STEPS = 9;

const PREV_TRACKS = [
  { title: "Red Lights",    artist: "Tiësto",        bpm: "128", key: "8A" },
  { title: "Miracle Maker", artist: "Mark Ronson",    bpm: "122", key: "5B" },
  { title: "New Gold",      artist: "Gorillaz",       bpm: "118", key: "11A" },
  { title: "Rhyme Dust",    artist: "MK",             bpm: "126", key: "3A" },
  { title: "Padam Padam",   artist: "Kylie Minogue",  bpm: "124", key: "6B" },
];

// ── Main Component ────────────────────────────────────────
export default function Onboarding({ onComplete, detected = [], sampleTracks }: OnboardingProps) {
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
  const [autoUpdate, setAutoUpdate] = useState(true);
  const containerRef = useRef<HTMLDivElement>(null);
  const titleBarRef = useRef<HTMLDivElement>(null);
  const { auth, signIn: authSignIn, cancelSignIn, inFlight: authInFlight } = useAuth();
  const { plan } = useEntitlements();

  // ── Fetch pricing from website (single source of truth) ──
  interface PricingFeature { label: string; free: boolean; pro: boolean; max: boolean }
  interface PricingPlan { id: string; name: string; monthly: string; annual: string; period: { monthly: string; annual: string }; savings: string | null; badge: string | null; devices: string }
  const [remotePlans, setRemotePlans] = useState<PricingPlan[] | null>(null);
  const [remoteFeatures, setRemoteFeatures] = useState<PricingFeature[] | null>(null);
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("annual");

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE}/pricing`)
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(data => {
        if (cancelled) return;
        if (data.plans) setRemotePlans(data.plans);
        if (data.comparisonFeatures) setRemoteFeatures(data.comparisonFeatures);
      })
      .catch(() => { /* use hardcoded fallback */ });
    return () => { cancelled = true; };
  }, []);

  // Derive library info from detected prop
  const rbLib = detected.find(d => d.type === "rekordbox");
  const srLib = detected.find(d => d.type === "serato");
  const rbCount = rbLib ? rbLib.trackCount.toLocaleString() : "0";
  const srCount = srLib ? srLib.trackCount.toLocaleString() : "0";
  const hasRb = !!rbLib;
  const hasSr = !!srLib;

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
      invoke("start_window_drag").catch(() => {});
    };
    el.addEventListener("mousedown", onDown);
    return () => el.removeEventListener("mousedown", onDown);
  }, []);

  const isDark = theme === "auto" ? systemDark : theme === "dark";

  // Theme palette — light mode uses warm gray tones (not cool white)
  const c = {
    bg: isDark ? "#0a0a0f" : "#e2e6f2",
    text: isDark ? "#fff" : "#1a1a1e",
    sub: isDark ? "rgba(255,255,255,0.5)" : "rgba(30,30,30,0.6)",
    muted: isDark ? "rgba(255,255,255,0.3)" : "rgba(30,30,30,0.45)",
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
    // Block advancing past the plans screen (step 1) without signing in
    if (step === 2 && auth.status !== "signedIn") return;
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
    } catch {}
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
      <h2 style={{ fontSize: 34, fontWeight: 700, margin: "0 0 8px" }}>{title}</h2>
      <p style={{ fontSize: 16, color: c.sub, margin: 0, lineHeight: 1.5 }}>{subtitle}</p>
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
      fontSize: 9, fontWeight: 800, textTransform: "uppercase" as const,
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
      <div style={{ fontSize: 9, fontWeight: 700, color: "#E8A93E", background: "rgba(232,169,62,0.12)", border: "1px solid rgba(232,169,62,0.25)", borderRadius: 6, padding: "2px 10px", letterSpacing: 0.5 }}>Recommended</div>
      <div style={{ width: 0, height: 0, borderLeft: "4px solid transparent", borderRight: "4px solid transparent", borderTop: "4px solid rgba(232,169,62,0.35)" }} />
    </div>
  );

  // Preview tracks for density step
  const tracks = (sampleTracks && sampleTracks.length >= 5) ? sampleTracks.slice(0, 5) : PREV_TRACKS;

  return (
    <div ref={containerRef} style={{
      position: "fixed", inset: 0, background: c.bg, color: c.text,
      fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', sans-serif",
      display: "flex", flexDirection: "column", overflow: "hidden",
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
          background: "rgba(0,0,0,0.4)", backdropFilter: "blur(2px)",
          display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12,
          transition: "opacity 0.3s", pointerEvents: "all",
        }}>
          <div style={{ width: 32, height: 32, border: "3px solid rgba(232,169,62,0.3)", borderTopColor: "#E8A93E", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
          <div style={{ fontSize: 15, fontWeight: 600, color: "#fff" }}>Waiting for sign-in…</div>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,0.5)" }}>Complete sign-in in your browser</div>
          <button onClick={() => cancelSignIn()} style={{ marginTop: 8, background: "none", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 8, padding: "6px 16px", color: "rgba(255,255,255,0.6)", fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>Cancel</button>
        </div>
      )}

      {/* Background orbs */}
      <div style={{ position: "absolute", inset: 0, zIndex: 0, pointerEvents: "none", opacity: isDark ? 1 : 0.35, transition: "opacity 0.5s" }} aria-hidden>
        <div style={{ position: "absolute", borderRadius: "50%", filter: "blur(80px)", width: 320, height: 320, top: "-10%", left: "10%", background: "radial-gradient(circle, rgba(232,169,62,0.18), transparent 70%)", transform: `translate(${(mousePos.x-50)*0.3}px, ${(mousePos.y-50)*0.3}px)`, transition: "transform 0.3s ease-out" }} />
        <div style={{ position: "absolute", borderRadius: "50%", filter: "blur(80px)", width: 280, height: 280, bottom: "-5%", right: "15%", background: "radial-gradient(circle, rgba(102,86,178,0.15), transparent 70%)", transform: `translate(${(mousePos.x-50)*-0.2}px, ${(mousePos.y-50)*-0.2}px)`, transition: "transform 0.3s ease-out" }} />
        <div style={{ position: "absolute", inset: 0, background: isDark ? "radial-gradient(ellipse at center, transparent 40%, rgba(0,0,0,0.5) 100%)" : "radial-gradient(ellipse at center, transparent 40%, rgba(200,195,185,0.4) 100%)" }} />
      </div>

      {/* Titlebar drag zone (native traffic lights via titleBarStyle: Overlay) */}
      <div ref={titleBarRef} style={{ position: "absolute", top: 0, left: 0, right: 0, height: 52, zIndex: 20, WebkitAppRegion: "drag" } as any} />

      {/* Slide container */}
      <div style={{
        flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
        padding: "40px 48px 20px", position: "relative", zIndex: 5, overflow: "auto",
        opacity: animating ? 0 : 1, transform: animating ? `translateX(${direction * -30}px)` : "translateX(0)",
        transition: "all 0.35s cubic-bezier(0.4, 0, 0.2, 1)",
      }}>

        {/* ═══ STEP 0: BETA NOTICE ═══ */}
        {step === 0 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16, width: "100%", maxWidth: 520, textAlign: "center" }}>
            <div style={{ width: 64, height: 64, borderRadius: 16, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(232,169,62,0.10)", border: "1px solid rgba(232,169,62,0.20)" }}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#E8A93E" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
                <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
              </svg>
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: 2, color: "#E8A93E", marginBottom: 8 }}>Early Access Beta</div>
              <h2 style={{ fontSize: 30, fontWeight: 700, margin: "0 0 10px" }}>Welcome to the Cadence Beta</h2>
              <p style={{ fontSize: 15, color: c.sub, margin: 0, lineHeight: 1.6 }}>
                You're one of the first to try Cadence. This is a beta release — things may not be perfect yet, and we'd love your feedback.
              </p>
            </div>
            <div style={{ ...glass, padding: "18px 22px", width: "100%", textAlign: "left", display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(74,222,128,0.10)", flexShrink: 0, marginTop: 2 }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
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
            <p style={{ fontSize: 11, color: c.muted, margin: "4px 0 0", lineHeight: 1.5 }}>
              By continuing, you understand this is pre-release software and agree to let Cadence create automatic backups of your libraries.
            </p>
          </div>
        )}

        {/* ═══ STEP 1: WELCOME ═══ */}
        {step === 1 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, width: "100%", maxWidth: 640 }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginBottom: 32 }}>
              <div style={{ marginBottom: 16, filter: "drop-shadow(0 4px 20px rgba(232,169,62,0.2))" }}>
                <svg width="72" height="72" viewBox="0 0 72 72" fill="none">
                  <defs><linearGradient id="ib" x1="0" y1="0" x2="72" y2="72" gradientUnits="userSpaceOnUse"><stop offset="0%" stopColor="#1a1428"/><stop offset="100%" stopColor="#0d0a14"/></linearGradient></defs>
                  <rect width="72" height="72" rx="16" fill="url(#ib)"/><rect x=".5" y=".5" width="71" height="71" rx="15.5" stroke="rgba(255,255,255,0.08)"/>
                  <rect x="9" y="16.7" width="10.5" height="38.5" rx="5.2" fill="#E8A93E"/><rect x="23.6" y="24.9" width="10.5" height="22.2" rx="5.2" fill="#D85C74"/><rect x="38.2" y="10.5" width="10.5" height="50.9" rx="5.2" fill="#C47AAC"/><rect x="52.9" y="20.1" width="10.5" height="31.8" rx="5.2" fill="#6656B2"/>
                </svg>
              </div>
              <p style={{ fontSize: 11, color: c.muted, fontWeight: 600, letterSpacing: 4, margin: "0 0 6px" }}>WELCOME TO</p>
              <h1 style={{ fontSize: 72, fontWeight: 800, background: "linear-gradient(135deg, #E8A93E 0%, #D85C74 40%, #6656B2 60%, #E8A93E 100%)", backgroundSize: "200% 100%", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", margin: "0 0 14px", letterSpacing: -1, lineHeight: 1, filter: isDark ? "drop-shadow(0 0 30px rgba(232,169,62,0.35)) drop-shadow(0 0 60px rgba(216,92,116,0.2))" : "drop-shadow(0 0 20px rgba(232,169,62,0.15))", animation: "wordmarkShine 3s ease-in-out infinite" }}>Cadence</h1>
              <p style={{ fontSize: 18, color: c.sub, fontWeight: 500, margin: "0 0 6px" }}>Your music. Your rules.</p>
              <p style={{ fontSize: 13, fontWeight: 600, margin: 0, letterSpacing: 1.5, background: "linear-gradient(90deg, #E8A93E, #D85C74, #6656B2)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", opacity: isDark ? 0.7 : 0.85 }}>Clean · Organize · Perform</p>
            </div>
            <div style={{ display: "flex", gap: 12, width: "100%", maxWidth: 380, justifyContent: "center" }}>
              {hasRb && (
                <div style={{ backdropFilter: "blur(40px)", borderRadius: 14, padding: "20px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 8, flex: 1, background: "linear-gradient(135deg, rgba(232,169,62,0.12), rgba(232,169,62,0.04))", border: "1px solid rgba(232,169,62,0.18)" }}>
                  <RekordboxLogo size={44} glow />
                  <span style={{ fontSize: 24, fontWeight: 800, fontVariantNumeric: "tabular-nums", background: "linear-gradient(90deg, #E8A93E, #EFC06A, #E8A93E, #E8A93E)", backgroundSize: "200% 100%", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", animation: "orangeShine 3s ease-in-out infinite" }}>{rbCount}</span>
                  <span style={{ fontSize: 13, color: c.sub, fontWeight: 600 }}>rekordbox</span>
                </div>
              )}
              {hasSr && (
                <div style={{ backdropFilter: "blur(40px)", borderRadius: 14, padding: "20px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 8, flex: 1, background: "linear-gradient(135deg, rgba(0,212,255,0.12), rgba(0,212,255,0.04))", border: "1px solid rgba(0,212,255,0.18)" }}>
                  <SeratoLogo size={44} glow />
                  <span style={{ fontSize: 24, fontWeight: 800, fontVariantNumeric: "tabular-nums", background: "linear-gradient(90deg, #00d4ff, #5ce1ff, #a0ecff, #00d4ff)", backgroundSize: "200% 100%", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", animation: "blueShine 3s ease-in-out infinite" }}>{srCount}</span>
                  <span style={{ fontSize: 13, color: c.sub, fontWeight: 600 }}>Serato DJ</span>
                </div>
              )}
            </div>
            <p style={{ fontSize: 12, color: c.muted, margin: "16px 0 0", textAlign: "center" }}>Cadence never modifies your files or shares your data.</p>
          </div>
        )}

        {/* ═══ STEP 3: CONNECT ═══ */}
        {step === 3 && (() => {
          const bothFound = hasRb && hasSr;
          const totalCount = ((rbLib?.trackCount ?? 0) + (srLib?.trackCount ?? 0)).toLocaleString();
          const sources = [
            { id: "all", name: "All Libraries", tracks: totalCount, clr: "#4ade80", found: hasRb && hasSr, desc: "Merge rekordbox & Serato into one unified view", pro: true },
            { id: "rekordbox", name: "rekordbox", tracks: rbCount, clr: "#E8A93E", found: hasRb, desc: "BPM, key, beatgrids & hot cues preserved", pro: false },
            { id: "serato", name: "Serato DJ", tracks: srCount, clr: "#00d4ff", found: hasSr, desc: "Crates, BPM, key & beatgrid analysis preserved", pro: false },
          ];
          const selectSource = (id: string) => {
            setImportSource(id);
          };
          return (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, width: "100%", maxWidth: 640 }}>
            <Head title="Connect Your Library" sub={bothFound ? "Two DJ libraries found on this Mac. Choose one to start with." : "Select a library to get started."} />
            <div style={{ display: "flex", flexDirection: "column", gap: 10, width: "100%" }}>
              {sources.map(s => {
                const proLocked = s.pro && isLocked("pro");
                const off = !s.found || proLocked;
                return (
                <div key={s.id} role="button" tabIndex={0} style={{ ...glass, padding: "18px 20px", display: "flex", gap: 16, alignItems: "center", cursor: off ? "not-allowed" : "pointer", opacity: off ? (proLocked ? 0.5 : 0.4) : 1, minHeight: 64, position: "relative", zIndex: 2, userSelect: "none", ...(importSource === s.id && !off ? { border: `1px solid ${s.clr}50`, background: `${s.clr}0a` } : {}) }} onClick={(e) => { e.stopPropagation(); if (!off) selectSource(s.id); }}>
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
                  <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4, pointerEvents: "none" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 16, fontWeight: 600 }}>{s.name}</span>
                      {s.pro && <span style={{ fontSize: 9, fontWeight: 800, textTransform: "uppercase" as const, letterSpacing: "0.08em", padding: "2px 7px", borderRadius: 6, background: "linear-gradient(135deg, rgba(232,169,62,0.2), rgba(216,92,116,0.2))", color: "#E8A93E", border: "1px solid rgba(232,169,62,0.3)" }}>Pro</span>}
                      {s.found && !s.pro && <span style={{ fontSize: 11, color: c.muted, border: `1px solid ${c.faint}`, borderRadius: 4, padding: "2px 7px" }}>Auto-detected</span>}
                      {!s.found && <span style={{ fontSize: 11, color: c.faint, border: `1px solid ${c.faint}`, borderRadius: 4, padding: "2px 7px" }}>Not found</span>}
                      {importSource === s.id && !off && <span style={{ fontSize: 11, color: "#E8A93E", background: "rgba(232,169,62,0.12)", border: "1px solid rgba(232,169,62,0.25)", borderRadius: 4, padding: "2px 7px", fontWeight: 700 }}>✓ Selected</span>}
                    </div>
                    <div style={{ fontSize: 14, color: c.sub }}>{s.found ? `${s.tracks.toLocaleString()} tracks found` : "Library not detected"}</div>
                    <div style={{ fontSize: 13, color: c.muted }}>{s.desc}</div>
                  </div>
                </div>);
              })}
              <div style={{ textAlign: "center", padding: "8px 0" }}><span style={{ fontSize: 11, color: c.sub, textTransform: "uppercase", letterSpacing: 1.5 }}>or</span></div>
              {/* Import */}
              <div role="button" tabIndex={0} style={{ ...glass, padding: "16px 20px", display: "flex", gap: 16, alignItems: "center", cursor: "pointer", minHeight: 60, position: "relative", zIndex: 2, userSelect: "none", ...(importSource === "import" ? { border: "1px solid rgba(232,169,62,0.3)", background: "rgba(232,169,62,0.04)" } : {}) }} onClick={async () => {
                const path = await invoke<string | null>("pick_library_file");
                if (path) { setImportPath(path); selectSource("import"); }
              }}>
                <div style={{ width: 44, height: 44, borderRadius: 11, border: `1.5px solid ${c.faint}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, color: "#E8A93E", pointerEvents: "none" }}>
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6a2 2 0 012-2h3l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2V6z"/><path d="M10 9v4M8 11h4"/></svg>
                </div>
                <div style={{ flex: 1, pointerEvents: "none", display: "flex", flexDirection: "column", gap: 3 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 15, fontWeight: 600 }}>Import Library</span>
                    {importSource === "import" && importPath && <span style={{ fontSize: 11, color: "#E8A93E", background: "rgba(232,169,62,0.12)", border: "1px solid rgba(232,169,62,0.25)", borderRadius: 4, padding: "2px 7px", fontWeight: 700 }}>✓ Selected</span>}
                  </div>
                  <div style={{ fontSize: 12, color: c.muted }}>{importSource === "import" && importPath ? importPath.split("/").pop() : "Point Cadence to a rekordbox XML or Serato database"}</div>
                </div>
              </div>
              {/* Start Fresh */}
              <div role="button" tabIndex={0} style={{ ...glass, padding: "16px 20px", display: "flex", gap: 16, alignItems: "center", cursor: "pointer", minHeight: 60, position: "relative", zIndex: 2, userSelect: "none", ...(importSource === "none" ? { border: "1px solid rgba(74,222,128,0.3)", background: "rgba(74,222,128,0.04)" } : {}) }} onClick={() => selectSource("none")}>
                <div style={{ width: 44, height: 44, borderRadius: 11, border: "1.5px solid rgba(74,222,128,0.4)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, color: "#4ade80", pointerEvents: "none" }}>
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.5"/><path d="M7 10h6M10 7v6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
                </div>
                <div style={{ flex: 1, pointerEvents: "none", display: "flex", flexDirection: "column", gap: 3 }}>
                  <div style={{ fontSize: 15, fontWeight: 600 }}>Start Fresh</div>
                  <div style={{ fontSize: 12, color: c.muted }}>Build your library from scratch · Import any time later</div>
                </div>
              </div>
            </div>
            <p style={{ fontSize: 11, color: c.sub, textAlign: "center", marginTop: 8 }}>Your files are never moved or modified without your explicit approval.</p>
          </div>);
        })()}

        {/* ═══ STEP 4: KEY FORMAT ═══ */}
        {step === 4 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16, width: "100%", maxWidth: 720 }}>
            <Head title="Key Format" sub="Choose how musical keys display throughout your library." />
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 0 }}><RecBadge /></div>
            <div style={{ display: "flex", gap: 16, width: "100%" }}>
              {([
                { v: "camelot" as const, l: "Camelot", d: "The DJ standard" },
                { v: "both" as const, l: "Both", d: "Side by side" },
                { v: "musical" as const, l: "Musical", d: "Traditional notation" },
              ]).map(o => (
                <div key={o.v} style={{ ...glass, padding: "24px 20px 28px", display: "flex", flexDirection: "column", alignItems: "center", flex: 1, cursor: "pointer", transition: "border-color 0.25s, background 0.25s", ...(keyFormat === o.v ? { border: "1px solid rgba(232,169,62,0.35)", background: "rgba(232,169,62,0.06)" } : {}) }} onClick={() => setKeyFormat(o.v)}>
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
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 20, width: "100%", maxWidth: 1000 }}>
            <div style={{ textAlign: "center" }}>
              <h2 style={{ fontSize: 34, fontWeight: 700, margin: "0 0 8px" }}>What Matters Most?</h2>
              <p style={{ fontSize: 16, fontWeight: 600, margin: "0 0 4px", color: c.text }}>Pick up to 3 features to prioritize.</p>
              <p style={{ fontSize: 14, color: c.sub, margin: 0, lineHeight: 1.4 }}>Cadence will highlight these tools when you launch.</p>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14, width: "100%" }}>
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
                    position: "relative", transition: "all 0.25s",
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
                      {soon && <span style={{ fontSize: 9, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", padding: "3px 10px", borderRadius: 6, background: isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.04)", color: c.muted, border: `1px dashed ${c.faint}` }}>Coming Soon</span>}
                    </div>
                    <div style={{ fontSize: 12, color: c.muted, lineHeight: 1.4 }}>{f.sub}</div>
                    {on && !disabled && !soon && <div style={{ position: "absolute", top: 10, right: 10, width: 22, height: 22, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, color: "#fff", fontWeight: 800, background: f.color, boxShadow: `0 0 8px ${f.color}50` }}>✓</div>}
                    {locked && !soon && <div style={{ position: "absolute", top: 10, right: 10, fontSize: 9, color: c.muted, fontWeight: 600 }}>Upgrade</div>}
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
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16, width: "100%", maxWidth: 720 }}>
            <Head title="Appearance" sub="Choose your look. Auto follows your macOS system setting." />
            <div style={{ display: "flex", gap: 16, width: "100%" }}>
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
                  <div key={o.v} style={{ ...glass, padding: "22px 20px 20px", display: "flex", flexDirection: "column", alignItems: "center", gap: 0, flex: 1, cursor: "pointer", transition: "all 0.25s", ...(theme === o.v ? { border: "1px solid rgba(232,169,62,0.35)", background: "rgba(232,169,62,0.06)" } : {}) }} onClick={() => setTheme(o.v)}>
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
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 8, padding: "12px 16px", ...glass, width: "100%", boxSizing: "border-box" }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 600 }}>Check for updates automatically</div>
                <div style={{ fontSize: 12, color: c.muted, marginTop: 2 }}>Get notified when a new version is available</div>
              </div>
              <button
                onClick={() => setAutoUpdate(!autoUpdate)}
                style={{
                  position: "relative", width: 40, height: 22, borderRadius: 11, border: "none",
                  background: autoUpdate ? "rgba(74,222,128,0.25)" : (isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)"),
                  cursor: "pointer", padding: 0, flexShrink: 0, transition: "background 0.2s",
                }}
              >
                <span style={{
                  position: "absolute", top: 3, left: autoUpdate ? 20 : 3,
                  width: 16, height: 16, borderRadius: "50%",
                  background: autoUpdate ? "#4ade80" : (isDark ? "rgba(255,255,255,0.4)" : "rgba(0,0,0,0.25)"),
                  transition: "all 0.2s",
                }} />
              </button>
            </div>
          </div>
        )}

        {/* ═══ STEP 7: DISPLAY SIZE ═══ */}
        {step === 7 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, width: "100%", maxWidth: 720 }}>
            <Head title="Display Size" sub="Set how dense your track list feels." />
            <div style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: 0 }}>
              <div style={{ marginBottom: 10 }}><RecBadge /></div>
              <div style={{ display: "flex", background: c.pillBg, borderRadius: 10, padding: 3, width: "100%", maxWidth: 400, boxSizing: "border-box", marginBottom: 20 }}>
                {(["Compact","Regular","Large"] as const).map(label => {
                  const v = label === "Compact" ? "compact" : label === "Large" ? "spacious" : "comfortable";
                  const on = density === v;
                  return (
                    <button key={v} style={{ flex: 1, padding: "10px 0", borderRadius: 8, border: "none", fontFamily: "inherit", fontSize: 14, fontWeight: 600, cursor: "pointer", transition: "background 0.3s ease, color 0.3s ease", background: on ? (isDark ? "rgba(232,169,62,0.15)" : "rgba(232,169,62,0.18)") : "transparent", color: on ? "#E8A93E" : c.sub }} onClick={() => setDensity(v)}>{label}</button>
                  );
                })}
              </div>
              <div style={{ ...glass, width: "100%", overflow: "hidden" }}>
                {/* Column headers */}
                <div style={{ display: "flex", alignItems: "center", padding: "10px 20px", borderBottom: `1px solid ${c.divider}` }}>
                  <div style={{ flex: 3, fontSize: 11, fontWeight: 600, color: c.muted, letterSpacing: 0.5, textTransform: "uppercase" }}>Title</div>
                  <div style={{ width: 1, alignSelf: "stretch", background: c.divider }} />
                  <div style={{ flex: 3, fontSize: 11, fontWeight: 600, color: c.muted, letterSpacing: 0.5, textTransform: "uppercase", paddingLeft: 12 }}>Artist</div>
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
                    <div key={i} style={{ display: "flex", alignItems: "center", padding: "0 20px", height: h, fontSize: fs, opacity: 1 - i * 0.03, borderBottom: i < 4 ? `1px solid ${c.dividerFaint}` : "none", transition: "height 0.5s cubic-bezier(0.22, 1, 0.36, 1)", cursor: "default", position: "relative", ...(isActive ? { background: isDark ? "rgba(216,92,116,0.06)" : "rgba(216,92,116,0.08)", boxShadow: "inset 3px 0 0 #D85C74" } : {}) }}>
                      <div style={{ flex: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 500 }}>{tk.title}</div>
                      <div style={{ width: 1, alignSelf: "stretch", background: c.dividerFaint }} />
                      <div style={{ flex: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: c.sub, paddingLeft: 12 }}>{tk.artist}</div>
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
              <p style={{ fontSize: 12, color: c.muted, marginTop: 12, textAlign: "center" }}>
                {density === "compact" ? "Maximum tracks visible — ideal for large libraries" : density === "spacious" ? "Extra breathing room — easy on the eyes during long sessions" : "Balanced density for everyday use"}
              </p>
            </div>
          </div>
        )}

        {/* ═══ STEP 2: SIGN IN / PLANS ═══ */}
        {step === 2 && (() => {
          const CHECK = "\u2713";
          const DASH  = "\u2014";

          // Use remote pricing data if available, otherwise hardcoded fallback
          const fallbackFeatures: [string, boolean, boolean, boolean][] = [
            ["Automatic backups & undo",             true,  true,  true],
            ["Browse rekordbox & Serato libraries",  true,  true,  true],
            ["Edit & manage one library",            true,  true,  true],
            ["Health scan",                          true,  true,  true],
            ["Duplicate detection",                  true,  true,  true],
            ["Playlist & crate viewer",              true,  true,  true],
            ["Camelot key colors",                   true,  true,  true],
            ["Edit & manage both libraries",         false, true,  true],
            ["Fix all health check issues",          false, true,  true],
            ["Safe duplicate removal",               false, true,  true],
            ["Cross-library sync",                   false, true,  true],
            ["Manual metadata editing",              false, true,  true],
            ["File consolidation",                   false, false, true],
            ["Automated metadata lookup & cleanup",  false, false, true],
            ["AI-powered features (coming soon)",     false, false, true],
            ["Priority support",                     false, false, true],
          ];
          const features: [string, boolean, boolean, boolean][] = remoteFeatures
            ? remoteFeatures.map(f => [f.label, f.free, f.pro, f.max] as [string, boolean, boolean, boolean])
            : fallbackFeatures;

          const colStyles: Record<string, { color: string; bg: string; border: string }> = {
            max:  { color: "#D85C74",  bg: "rgba(216,92,116,0.06)",  border: "rgba(216,92,116,0.25)" },
            pro:  { color: "#E8A93E",  bg: "rgba(232,169,62,0.04)",  border: "rgba(232,169,62,0.2)"  },
            free: { color: isDark ? "rgba(255,255,255,0.35)" : "rgba(30,30,30,0.45)", bg: "transparent", border: c.glassBorder },
          };
          const fallbackPlans: PricingPlan[] = [
            { id: "max",  name: "Max",  monthly: "$14", annual: "$119", period: { monthly: "/mo", annual: "/yr" }, savings: "29%", badge: "Best value",   devices: "2 active Macs" },
            { id: "pro",  name: "Pro",  monthly: "$8",  annual: "$69",  period: { monthly: "/mo", annual: "/yr" }, savings: "28%", badge: "Most popular", devices: "1 active Mac"  },
            { id: "free", name: "Free", monthly: "$0",  annual: "$0",   period: { monthly: "", annual: "" },       savings: null,  badge: null,            devices: "1 Mac" },
          ];
          const planSource = remotePlans ?? fallbackPlans;
          const cols = ["max", "pro", "free"].map(id => {
            const p = planSource.find(pp => pp.id === id) ?? fallbackPlans.find(pp => pp.id === id)!;
            const price = billingCycle === "annual" ? p.annual : p.monthly;
            const period = billingCycle === "annual" ? p.period.annual : p.period.monthly;
            return { ...p, price, period, ...colStyles[id] || colStyles.free };
          });

          if (auth.status === "signedIn") {
            const displayName = auth.profile?.displayName || "DJ";
            const avatarUrl = auth.profile?.avatarUrl;
            const planName = plan === "friends_family" ? "Max"
              : plan === "free" ? "Free"
              : plan.charAt(0).toUpperCase() + plan.slice(1);
            const isPaid = plan !== "free";
            const planBadge = plan === "friends_family" ? "Friends & Family" : planName;
            return (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: "100%", maxWidth: 520, flex: 1, gap: 0 }}>
                {/* Glow ring behind avatar */}
                <div style={{ position: "relative", marginBottom: 28 }}>
                  <div style={{ position: "absolute", inset: -20, borderRadius: "50%", background: "radial-gradient(circle, rgba(216,92,116,0.15) 0%, transparent 70%)", filter: "blur(20px)" }} />
                  {avatarUrl ? (
                    <img src={avatarUrl} alt="" style={{ width: 88, height: 88, borderRadius: "50%", objectFit: "cover", border: "3px solid rgba(232,169,62,0.3)", position: "relative" }} />
                  ) : (
                    <div style={{ width: 88, height: 88, borderRadius: "50%", background: "linear-gradient(135deg, #E8A93E, #D85C74, #6656B2)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 32, fontWeight: 800, color: "#fff", position: "relative", border: "3px solid rgba(255,255,255,0.1)" }}>
                      {displayName[0].toUpperCase()}
                    </div>
                  )}
                </div>

                {/* Greeting */}
                <h2 style={{ fontSize: 28, fontWeight: 800, margin: 0, letterSpacing: "-0.03em", textAlign: "center" }}>
                  Welcome back, {displayName}
                </h2>

                {/* Plan info row */}
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 14 }}>
                  {isPaid && (
                    <div style={{
                      display: "inline-flex", alignItems: "center", gap: 6,
                      padding: "5px 16px", borderRadius: 100,
                      background: "linear-gradient(135deg, rgba(232,169,62,0.12), rgba(216,92,116,0.12))",
                      border: "1px solid rgba(232,169,62,0.22)",
                    }}>
                      <span style={{ fontSize: 11 }}>✦</span>
                      <span style={{ fontSize: 12, fontWeight: 700, background: "linear-gradient(135deg, #E8A93E, #D85C74)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
                        {planBadge}
                      </span>
                    </div>
                  )}
                  <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="rgba(74,222,128,0.8)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
                    <span style={{ fontSize: 12, color: c.muted, fontWeight: 500 }}>Verified</span>
                  </div>
                </div>

                {/* Status cards */}
                <div style={{ display: "flex", gap: 12, marginTop: 28, width: "100%" }}>
                  {[
                    { label: "Plan", value: planName, icon: "✦" },
                    { label: "Status", value: "Active", icon: "●" },
                    { label: "Beta", value: `v${__APP_VERSION__}`, icon: "◆" },
                  ].map((card, i) => (
                    <div key={i} style={{
                      flex: 1, ...glass, padding: "16px 14px", display: "flex", flexDirection: "column", gap: 6, alignItems: "center",
                    }}>
                      <span style={{ fontSize: 10, color: c.muted, fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5 }}>{card.label}</span>
                      <span style={{ fontSize: 15, fontWeight: 700 }}>{card.value}</span>
                    </div>
                  ))}
                </div>

                {/* Subtle message */}
                <p style={{ fontSize: 13, color: c.muted, margin: "24px 0 0", textAlign: "center", lineHeight: 1.6 }}>
                  {isPaid ? "All features unlocked. Let's get to work." : "Your account is linked and ready."}
                </p>
              </div>
            );
          }

          const cellBase: React.CSSProperties = { textAlign: "center", padding: "4px 0", fontSize: 11 };

          return (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 0, width: "100%", maxWidth: 960, overflow: "auto", flex: 1 }}>
              <Head title="Choose your plan" sub="Sign in or create an account to get started." />

              {/* ── Billing cycle toggle ── */}
              <div style={{ display: "flex", alignItems: "center", gap: 0, marginTop: 8, marginBottom: 14, borderRadius: 10, overflow: "hidden", border: `1px solid ${isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.1)"}` }}>
                {(["monthly", "annual"] as const).map(cycle => (
                  <button key={cycle} onClick={() => setBillingCycle(cycle)} style={{
                    padding: "7px 20px", fontSize: 12, fontWeight: 600, fontFamily: "inherit", border: "none", cursor: "pointer",
                    background: billingCycle === cycle ? "linear-gradient(135deg, #E8A93E, #D85C74)" : "transparent",
                    color: billingCycle === cycle ? "#fff" : c.muted,
                    transition: "all 0.25s",
                  }}>
                    {cycle === "monthly" ? "Monthly" : "Annual"}
                    {cycle === "annual" && <span style={{ marginLeft: 4, fontSize: 10, opacity: 0.85 }}>Save up to 29%</span>}
                  </button>
                ))}
              </div>

              {/* ── Plan headers ── */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr repeat(3, 180px)", width: "100%", gap: 0 }}>
                <div />
                {cols.map(p => (
                  <div key={p.id} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, padding: "16px 12px 10px", borderRadius: "12px 12px 0 0", background: p.bg, borderTop: `2px solid ${p.border}`, borderLeft: `1px solid ${p.border}`, borderRight: `1px solid ${p.border}`, position: "relative" }}>
                    {p.badge && (
                      <div style={{ position: "absolute", top: -10, fontSize: 9, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", background: p.color, color: "#fff", padding: "2px 10px", borderRadius: 6 }}>{p.badge}</div>
                    )}
                    <div style={{ fontSize: 16, fontWeight: 800, color: p.color }}>{p.name}</div>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 1 }}>
                      <span style={{ fontSize: 22, fontWeight: 800 }}>{p.price}</span>
                      {p.period && <span style={{ fontSize: 11, color: c.muted }}>{p.period}</span>}
                    </div>
                    {billingCycle === "annual" && p.savings && (
                      <div style={{ fontSize: 9, fontWeight: 700, color: "#4ade80", background: "rgba(74,222,128,0.1)", padding: "1px 8px", borderRadius: 4, marginTop: 1 }}>Save {p.savings}</div>
                    )}
                    <div style={{ fontSize: 10, color: c.muted }}>{p.devices}</div>
                  </div>
                ))}
              </div>

              {/* ── Feature rows ── */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr repeat(3, 180px)", width: "100%", gap: 0 }}>
                {features.map(([label, free, pro, max], i) => {
                  const vals = [max, pro, free]; // column order: Max, Pro, Free
                  return (
                    <Fragment key={i}>
                      <div style={{ padding: "6px 16px", fontSize: 12, fontWeight: 500, color: isDark ? "rgba(255,255,255,0.75)" : "rgba(30,30,30,0.75)", borderBottom: `1px solid ${c.divider}`, display: "flex", alignItems: "center" }}>{label}</div>
                      {vals.map((v, ci) => (
                        <div key={ci} style={{
                          ...cellBase,
                          borderBottom: `1px solid ${c.divider}`,
                          borderLeft: `1px solid ${cols[ci].border}`,
                          borderRight: `1px solid ${cols[ci].border}`,
                          background: cols[ci].bg,
                          color: v ? cols[ci].color : (isDark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.15)"),
                          fontWeight: v ? 600 : 400,
                          fontSize: v ? 14 : 12,
                        }}>
                          {v ? CHECK : DASH}
                        </div>
                      ))}
                    </Fragment>
                  );
                })}
              </div>

              {/* ── CTA buttons row ── */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr repeat(3, 180px)", width: "100%", gap: 0 }}>
                <div />
                {cols.map(p => (
                  <div key={p.id} style={{ padding: "10px 12px 14px", display: "flex", justifyContent: "center", background: p.bg, borderLeft: `1px solid ${p.border}`, borderRight: `1px solid ${p.border}`, borderBottom: `1px solid ${p.border}`, borderRadius: "0 0 12px 12px" }}>
                    <button
                      onClick={() => invoke("open_url_fallback", { url: `${CADENCE_DOMAIN}/login?client=cadence-desktop&plan=${p.id}&billing=${billingCycle}` })}
                      style={{
                        width: "100%", padding: "9px 0", borderRadius: 8, border: "none",
                        fontFamily: "inherit", fontSize: 12, fontWeight: 700, cursor: "pointer",
                        background: p.id !== "free" ? `linear-gradient(135deg, ${p.color}, ${p.id === "max" ? "#6656B2" : "#D85C74"})` : (isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)"),
                        color: p.id !== "free" ? "#fff" : (isDark ? "rgba(255,255,255,0.5)" : "rgba(30,30,30,0.5)"),
                        transition: "all 0.2s", letterSpacing: "0.02em",
                      }}
                    >
                      {p.id === "free" ? "Start Free" : `Get ${p.name}`}
                    </button>
                  </div>
                ))}
              </div>

              {/* ── Sign in link ── */}
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10 }}>
                <span style={{ fontSize: 13, color: c.muted }}>Already have an account?</span>
                <button
                  onClick={() => authSignIn()}
                  style={{ background: "none", border: "none", fontFamily: "inherit", fontSize: 13, fontWeight: 600, color: "#E8A93E", cursor: "pointer", padding: 0, textDecoration: "underline", textUnderlineOffset: 2 }}
                >
                  Sign in
                </button>
              </div>
            </div>
          );
        })()}

        {/* ═══ STEP 8: READY ═══ */}
        {step === 8 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 0, width: "100%", maxWidth: 580 }}>
            <div style={{ textAlign: "center", marginBottom: 24 }}>
              <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}>
                <svg width="56" height="56" viewBox="0 0 52 52" fill="none">
                  <defs><linearGradient id="rg" x1="0" y1="0" x2="52" y2="52" gradientUnits="userSpaceOnUse"><stop offset="0%" stopColor="#E8A93E"/><stop offset="50%" stopColor="#D85C74"/><stop offset="100%" stopColor="#6656B2"/></linearGradient></defs>
                  <circle cx="26" cy="26" r="22" stroke="url(#rg)" strokeWidth="2"/><path d="M16 26 L22 32 L36 18" stroke="url(#rg)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <h2 style={{ fontSize: 34, fontWeight: 700, margin: "0 0 8px" }}>You're All Set</h2>
              <p style={{ fontSize: 16, color: c.sub, margin: 0, lineHeight: 1.5 }}>Here's what Cadence will do when you launch.</p>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10, width: "fit-content", margin: "0 auto" }}>
              {[
                { text: `${importSource === "rekordbox" ? "rekordbox" : importSource === "serato" ? "Serato DJ" : importSource === "import" ? "Imported" : "Fresh"} library ${importSource === "none" ? "— starting from scratch" : "connected"}`, detail: importSource === "none" ? "Add tracks manually or import a library any time" : importSource === "import" ? "Your imported library will be scanned and organized" : "Playlists, cue points, and all metadata preserved", color: "#E8A93E" },
                { text: "Library health scan starts on first launch", detail: "Duplicates, missing files, and quality issues surfaced automatically", color: "#4ade80" },
                { text: `Keys displayed in ${keyFormat === "camelot" ? "Camelot notation" : keyFormat === "musical" ? "Musical notation" : "Camelot & Musical side by side"}`, detail: "Applied consistently across your entire track list", color: "#00d4ff" },
                ...selectedFeatures.map(fId => { const f = FEATURES.find(x => x.id === fId); return f ? { text: `${f.label} prioritized`, detail: f.sub, color: f.color } : null; }).filter((x): x is { text: string; detail: string; color: string } => x !== null),
                { text: `${theme === "dark" ? "Dark" : theme === "light" ? "Light" : "Auto"} appearance${theme === "auto" ? " — follows macOS" : ""}`, detail: theme === "auto" ? "Switches automatically with your system" : `Locked to ${theme} mode regardless of system preference`, color: "#D85C74" },
                { text: `${density === "compact" ? "Compact" : density === "spacious" ? "Large" : "Regular"} display density`, detail: density === "compact" ? "Maximum tracks visible at once" : density === "spacious" ? "Extra breathing room between rows" : "Balanced view for everyday use", color: "#6656B2" },
                { text: autoUpdate ? "Automatic update checks enabled" : "Automatic update checks disabled", detail: autoUpdate ? "You'll be notified when a new version is available" : "You can check manually in Settings", color: autoUpdate ? "#4ade80" : c.muted },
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
          <p style={{ fontSize: 11, color: isDark ? "rgba(255,255,255,0.3)" : "rgba(0,0,0,0.3)", textAlign: "center", marginTop: 8, lineHeight: 1.5 }}>
            By continuing, you agree to our{" "}
            <a href="https://cadencedj.com/terms" target="_blank" rel="noopener noreferrer" style={{ color: isDark ? "rgba(255,255,255,0.45)" : "rgba(0,0,0,0.45)", textDecoration: "underline" }}>Terms</a>
            {" "}and{" "}
            <a href="https://cadencedj.com/privacy" target="_blank" rel="noopener noreferrer" style={{ color: isDark ? "rgba(255,255,255,0.45)" : "rgba(0,0,0,0.45)", textDecoration: "underline" }}>Privacy Policy</a>.
          </p>
        )}
      </div>

      {/* Fake Finder dialog removed — selection is now direct */}

    </div>
  );
}
