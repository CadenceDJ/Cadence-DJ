import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { currentMonitor, getCurrentWindow } from "@tauri-apps/api/window";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { TooltipId } from "./lib/tooltips";
import { useAuth } from "./auth/useAuth.ts";

// ── Types (consumed by App.tsx) ───────────────────────────
export interface UserPreferences {
  exportFormat:  "camelot" | "musical" | "both";
  theme:         "dark" | "light" | "auto";
  trackDensity:  "compact" | "comfortable" | "spacious";
  topFeatures:   string[];
  dismissedTooltipIds?: TooltipId[];
  importSource?: "rekordbox" | "serato" | "none" | "unset";
  importPath?:      string;
  libraryLocation?: string;
  collapsedSections?: string[];   // sidebar sections that are collapsed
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
const FEATURES = [
  { id: "clean", label: "Clean My Library", sub: "Duplicates, orphans, and scattered files consolidated into one folder", color: "#ff6b35" },
  { id: "quality", label: "Check Audio Quality", sub: "Flag low-bitrate and clipping tracks", color: "#28c840" },
  { id: "analyze", label: "Analyze Tracks", sub: "BPM, key, and beatgrid on demand", color: "#00d4ff" },
  { id: "sets", label: "AI Set Builder", sub: "Smart suggestions for setlists and mixing", color: "#c850b4" },
  { id: "organize", label: "Organize Files", sub: "Move scattered files into tidy folders", color: "#ff6b6b" },
  { id: "sync", label: "Sync With DJ Apps", sub: "Push changes back to rekordbox & Serato", color: "#5ac8fa" },
];

const KEY_EXAMPLES = [
  { camelot: "8A", musical: "Am" },
  { camelot: "5B", musical: "Eb" },
  { camelot: "11A", musical: "F#m" },
  { camelot: "3A", musical: "Bbm" },
];
const KEY_COLORS: Record<string, string> = {
  "1A": "#FF2D2D", "1B": "#FF2D2D",
  "2A": "#FF6600", "2B": "#FF6600",
  "3A": "#FF9900", "3B": "#FF9900",
  "4A": "#FFDD00", "4B": "#FFDD00",
  "5A": "#66FF00", "5B": "#66FF00",
  "6A": "#00FF66", "6B": "#00FF66",
  "7A": "#00FFCC", "7B": "#00FFCC",
  "8A": "#00AAFF", "8B": "#00AAFF",
  "9A": "#4455FF", "9B": "#4455FF",
  "10A": "#9933FF", "10B": "#9933FF",
  "11A": "#FF00CC", "11B": "#FF00CC",
  "12A": "#FF0055", "12B": "#FF0055",
};
const TOTAL_STEPS = 8;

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
  const [importSource, setImportSource] = useState<string>("rekordbox");
  const [keyFormat, setKeyFormat] = useState<"camelot" | "musical" | "both">("both");
  const [selectedFeatures, setSelectedFeatures] = useState<string[]>([]);
  const [theme, setTheme] = useState<"dark" | "light" | "auto">("auto");
  const [density, setDensity] = useState<"compact" | "comfortable" | "spacious">("comfortable");
  const [mousePos, setMousePos] = useState({ x: 50, y: 50 });
  const [systemDark, setSystemDark] = useState(true);
  const [finderDialog, setFinderDialog] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const titleBarRef = useRef<HTMLDivElement>(null);
  const { auth, signIn: authSignIn, inFlight: authInFlight } = useAuth();
  const [previewRan, setPreviewRan] = useState(false);

  // ── Resize window to 75% of display for onboarding ──
  useEffect(() => {
    const win = getCurrentWindow();
    let origWidth = 0;
    let origHeight = 0;

    (async () => {
      // Save the original window size so we can restore on unmount
      const factor = await win.scaleFactor();
      const phys   = await win.outerSize();
      origWidth  = phys.width  / factor;
      origHeight = phys.height / factor;

      // Get the current monitor's logical size
      const monitor = await currentMonitor();
      if (monitor) {
        const sw = monitor.size.width  / factor;
        const sh = monitor.size.height / factor;
        const newW = Math.round(sw * 0.75);
        const newH = Math.round(sh * 0.75);
        await win.setSize(new (await import("@tauri-apps/api/dpi")).LogicalSize(newW, newH));
        await win.center();
      }
    })();

    return () => {
      // Restore original size when leaving onboarding
      if (origWidth > 0 && origHeight > 0) {
        (async () => {
          const { LogicalSize } = await import("@tauri-apps/api/dpi");
          await win.setSize(new LogicalSize(origWidth, origHeight));
          await win.center();
        })();
      }
    };
  }, []);

  // Derive library info from detected prop
  const rbLib = detected.find(d => d.type === "rekordbox");
  const srLib = detected.find(d => d.type === "serato");
  const rbCount = rbLib ? rbLib.trackCount.toLocaleString() : "0";
  const srCount = srLib ? srLib.trackCount.toLocaleString() : "0";
  const hasRb = !!rbLib;
  const hasSr = !!srLib;

  // Auto-select first available
  useEffect(() => {
    if (hasRb) setImportSource("rekordbox");
    else if (hasSr) setImportSource("serato");
  }, [hasRb, hasSr]);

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

  // Theme palette
  const c = {
    bg: isDark ? "#0a0a0f" : "#f2f2f7",
    text: isDark ? "#fff" : "#1c1c1e",
    sub: isDark ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.55)",
    muted: isDark ? "rgba(255,255,255,0.3)" : "rgba(0,0,0,0.4)",
    faint: isDark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.2)",
    glassBg: isDark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.05)",
    glassBorder: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.12)",
    divider: isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.08)",
    dividerFaint: isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.05)",
    pillBg: isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.07)",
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
  const handleContinue = () => { if (step < TOTAL_STEPS - 1) go(step + 1); };
  const handleBack = () => { if (step > 0) go(step - 1); };
  const toggleFeature = (id: string) => {
    if (selectedFeatures.includes(id)) setSelectedFeatures(selectedFeatures.filter(f => f !== id));
    else if (selectedFeatures.length < 3) setSelectedFeatures([...selectedFeatures, id]);
  };

  // Complete onboarding
  const handleFinish = () => {
    onComplete({
      exportFormat: keyFormat,
      theme,
      trackDensity: density,
      topFeatures: selectedFeatures,
      importSource: importSource as UserPreferences["importSource"],
    });
  };

  // Heading block
  const Head = ({ title, sub: subtitle }: { title: string; sub: string }) => (
    <div style={{ textAlign: "center", marginBottom: 12 }}>
      <h2 style={{ fontSize: 34, fontWeight: 700, margin: "0 0 8px" }}>{title}</h2>
      <p style={{ fontSize: 16, color: c.sub, margin: 0, lineHeight: 1.5 }}>{subtitle}</p>
    </div>
  );

  // Recommended badge
  const RecBadge = () => (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
      <div style={{ fontSize: 9, fontWeight: 700, color: "#ff6b35", background: "rgba(255,107,53,0.12)", border: "1px solid rgba(255,107,53,0.25)", borderRadius: 6, padding: "2px 10px", letterSpacing: 0.5 }}>Recommended</div>
      <div style={{ width: 0, height: 0, borderLeft: "4px solid transparent", borderRight: "4px solid transparent", borderTop: "4px solid rgba(255,107,53,0.35)" }} />
    </div>
  );

  // Preview tracks for density step
  const tracks = (sampleTracks && sampleTracks.length >= 5) ? sampleTracks.slice(0, 5) : PREV_TRACKS;

  return (
    <div ref={containerRef} style={{
      position: "fixed", inset: 0, background: c.bg, color: c.text,
      fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', sans-serif",
      display: "flex", flexDirection: "column", overflow: "hidden",
      transition: "background 0.5s ease, color 0.5s ease",
      borderRadius: 12,
    }}>
      <style>{`
        @keyframes wordmarkShine { 0% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } 100% { background-position: 0% 50%; } }
        @keyframes orangeShine { 0% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } 100% { background-position: 0% 50%; } }
        @keyframes blueShine { 0% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } 100% { background-position: 0% 50%; } }
      `}</style>

      {/* Background orbs */}
      <div style={{ position: "absolute", inset: 0, zIndex: 0, pointerEvents: "none", opacity: isDark ? 1 : 0.2, transition: "opacity 0.5s" }} aria-hidden>
        <div style={{ position: "absolute", borderRadius: "50%", filter: "blur(80px)", width: 320, height: 320, top: "-10%", left: "10%", background: "radial-gradient(circle, rgba(255,107,53,0.18), transparent 70%)", transform: `translate(${(mousePos.x-50)*0.3}px, ${(mousePos.y-50)*0.3}px)`, transition: "transform 0.3s ease-out" }} />
        <div style={{ position: "absolute", borderRadius: "50%", filter: "blur(80px)", width: 280, height: 280, bottom: "-5%", right: "15%", background: "radial-gradient(circle, rgba(120,60,220,0.15), transparent 70%)", transform: `translate(${(mousePos.x-50)*-0.2}px, ${(mousePos.y-50)*-0.2}px)`, transition: "transform 0.3s ease-out" }} />
        <div style={{ position: "absolute", inset: 0, background: isDark ? "radial-gradient(ellipse at center, transparent 40%, rgba(0,0,0,0.5) 100%)" : "radial-gradient(ellipse at center, transparent 40%, rgba(255,255,255,0.5) 100%)" }} />
      </div>

      {/* Titlebar drag zone + traffic lights */}
      <div ref={titleBarRef} style={{ position: "absolute", top: 0, left: 0, right: 0, height: 52, zIndex: 20, WebkitAppRegion: "drag" } as any}>
        <div style={{ position: "absolute", top: 18, left: 18, display: "flex", gap: 8, zIndex: 21, WebkitAppRegion: "no-drag" } as any}>
          {[
            { bg: "#ff5f57", hover: "#e0443e", action: () => getCurrentWindow().close() },
            { bg: "#febc2e", hover: "#d5a019", action: () => getCurrentWindow().minimize() },
            { bg: "#28c840", hover: "#1aab29", action: () => getCurrentWindow().toggleMaximize() },
          ].map((btn, i) => (
            <div
              key={i}
              role="button"
              tabIndex={-1}
              onClick={btn.action}
              style={{ width: 12, height: 12, borderRadius: "50%", background: btn.bg, cursor: "pointer", transition: "background 0.15s" }}
              onMouseEnter={e => (e.currentTarget.style.background = btn.hover)}
              onMouseLeave={e => (e.currentTarget.style.background = btn.bg)}
            />
          ))}
        </div>
      </div>

      {/* Slide container */}
      <div style={{
        flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
        padding: "50px 48px 20px", position: "relative", zIndex: 5, overflow: "auto",
        opacity: animating ? 0 : 1, transform: animating ? `translateX(${direction * -30}px)` : "translateX(0)",
        transition: "all 0.35s cubic-bezier(0.4, 0, 0.2, 1)",
      }}>

        {/* ═══ STEP 0: WELCOME ═══ */}
        {step === 0 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, width: "100%", maxWidth: 640 }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginBottom: 32 }}>
              <div style={{ marginBottom: 16, filter: "drop-shadow(0 4px 20px rgba(255,107,53,0.2))" }}>
                <svg width="72" height="72" viewBox="0 0 72 72" fill="none">
                  <defs><linearGradient id="ig" x1="0" y1="0" x2="72" y2="72" gradientUnits="userSpaceOnUse"><stop offset="0%" stopColor="#ff6b35"/><stop offset="50%" stopColor="#c850b4"/><stop offset="100%" stopColor="#783cdc"/></linearGradient><linearGradient id="ib" x1="0" y1="0" x2="72" y2="72" gradientUnits="userSpaceOnUse"><stop offset="0%" stopColor="#1a1428"/><stop offset="100%" stopColor="#0d0a14"/></linearGradient></defs>
                  <rect width="72" height="72" rx="16" fill="url(#ib)"/><rect x=".5" y=".5" width="71" height="71" rx="15.5" stroke="rgba(255,255,255,0.08)"/>
                  <rect x="16" y="24" width="7" height="24" rx="3.5" fill="url(#ig)" opacity=".9"/><rect x="27" y="30" width="7" height="14" rx="3.5" fill="url(#ig)" opacity=".6"/><rect x="38" y="18" width="7" height="32" rx="3.5" fill="url(#ig)"/><rect x="49" y="26" width="7" height="20" rx="3.5" fill="url(#ig)" opacity=".75"/>
                </svg>
              </div>
              <p style={{ fontSize: 11, color: c.muted, fontWeight: 600, letterSpacing: 4, margin: "0 0 6px" }}>WELCOME TO</p>
              <h1 style={{ fontSize: 72, fontWeight: 800, background: "linear-gradient(135deg, #ff6b35 0%, #c850b4 40%, #783cdc 60%, #ff6b35 100%)", backgroundSize: "200% 100%", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", margin: "0 0 14px", letterSpacing: -1, lineHeight: 1, filter: isDark ? "drop-shadow(0 0 30px rgba(255,107,53,0.35)) drop-shadow(0 0 60px rgba(200,80,180,0.2))" : "drop-shadow(0 0 20px rgba(255,107,53,0.15))", animation: "wordmarkShine 3s ease-in-out infinite" }}>Cadence</h1>
              <p style={{ fontSize: 18, color: c.sub, fontWeight: 500, margin: "0 0 6px" }}>Your music. Your rules.</p>
              <p style={{ fontSize: 13, fontWeight: 600, margin: 0, letterSpacing: 1.5, background: "linear-gradient(90deg, #ff6b35, #c850b4, #783cdc)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", opacity: isDark ? 0.7 : 0.85 }}>Clean · Organize · Perform</p>
            </div>
            <div style={{ display: "flex", gap: 12, width: "100%", maxWidth: 380, justifyContent: "center" }}>
              {hasRb && (
                <div style={{ backdropFilter: "blur(40px)", borderRadius: 14, padding: "20px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 4, flex: 1, background: "linear-gradient(135deg, rgba(255,107,53,0.12), rgba(255,107,53,0.04))", border: "1px solid rgba(255,107,53,0.18)" }}>
                  <span style={{ fontSize: 24, fontWeight: 800, fontVariantNumeric: "tabular-nums", background: "linear-gradient(90deg, #ff6b35, #ff9a5c, #ffb347, #ff6b35)", backgroundSize: "200% 100%", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", animation: "orangeShine 3s ease-in-out infinite" }}>{rbCount}</span>
                  <span style={{ fontSize: 15, color: c.sub, fontWeight: 600 }}>rekordbox</span>
                </div>
              )}
              {hasSr && (
                <div style={{ backdropFilter: "blur(40px)", borderRadius: 14, padding: "20px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 4, flex: 1, background: "linear-gradient(135deg, rgba(0,212,255,0.12), rgba(0,212,255,0.04))", border: "1px solid rgba(0,212,255,0.18)" }}>
                  <span style={{ fontSize: 24, fontWeight: 800, fontVariantNumeric: "tabular-nums", background: "linear-gradient(90deg, #00d4ff, #5ce1ff, #a0ecff, #00d4ff)", backgroundSize: "200% 100%", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", animation: "blueShine 3s ease-in-out infinite" }}>{srCount}</span>
                  <span style={{ fontSize: 15, color: c.sub, fontWeight: 600 }}>Serato DJ</span>
                </div>
              )}
            </div>
            <p style={{ fontSize: 12, color: c.muted, margin: "16px 0 0", textAlign: "center" }}>Cadence never modifies your files or shares your data.</p>
          </div>
        )}

        {/* ═══ STEP 1: CONNECT ═══ */}
        {step === 1 && (() => {
          const bothFound = hasRb && hasSr;
          const sources = [
            { id: "rekordbox", name: "rekordbox", tracks: rbCount, clr: "#ff6b35", found: hasRb, desc: "BPM, key, beatgrids & hot cues preserved" },
            { id: "serato", name: "Serato DJ", tracks: srCount, clr: "#00d4ff", found: hasSr, desc: "Crates, BPM, key & beatgrid analysis preserved" },
          ];
          const selectSource = (id: string) => {
            setImportSource(id);
            if (id === "import") setFinderDialog("import");
            else if (id === "none") setFinderDialog("fresh");
            else setFinderDialog(null);
          };
          return (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, width: "100%", maxWidth: 640 }}>
            <Head title="Connect Your Library" sub={bothFound ? "Two DJ libraries found on this Mac. Choose one to start with." : "Select a library to get started."} />
            <div style={{ display: "flex", flexDirection: "column", gap: 10, width: "100%" }}>
              {sources.map(s => {
                const off = !s.found;
                return (
                <div key={s.id} role="button" tabIndex={0} style={{ ...glass, padding: "18px 20px", display: "flex", gap: 16, alignItems: "center", cursor: off ? "not-allowed" : "pointer", opacity: off ? 0.4 : 1, minHeight: 64, position: "relative", zIndex: 2, userSelect: "none", ...(importSource === s.id && !off ? { border: `1px solid ${s.clr}50`, background: `${s.clr}0a` } : {}) }} onClick={(e) => { e.stopPropagation(); if (!off) selectSource(s.id); }}>
                  <div style={{ width: 44, height: 44, borderRadius: 11, border: `1.5px solid ${s.clr}40`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, color: s.clr, pointerEvents: "none" }}>
                    <svg width="22" height="22" viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.5"/><circle cx="10" cy="10" r="3" fill="currentColor"/></svg>
                  </div>
                  <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4, pointerEvents: "none" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 16, fontWeight: 600 }}>{s.name}</span>
                      {s.found && <span style={{ fontSize: 11, color: c.muted, border: `1px solid ${c.faint}`, borderRadius: 4, padding: "2px 7px" }}>Auto-detected</span>}
                      {!s.found && <span style={{ fontSize: 11, color: c.faint, border: `1px solid ${c.faint}`, borderRadius: 4, padding: "2px 7px" }}>Not found</span>}
                      {importSource === s.id && !off && <span style={{ fontSize: 11, color: "#ff6b35", background: "rgba(255,107,53,0.12)", border: "1px solid rgba(255,107,53,0.25)", borderRadius: 4, padding: "2px 7px", fontWeight: 700 }}>✓ Selected</span>}
                    </div>
                    <div style={{ fontSize: 14, color: c.sub }}>{s.found ? `${s.tracks} tracks found` : "Library not detected"}</div>
                    <div style={{ fontSize: 13, color: c.muted }}>{s.desc}</div>
                  </div>
                </div>);
              })}
              <div style={{ textAlign: "center", padding: "4px 0" }}><span style={{ fontSize: 11, color: c.sub, textTransform: "uppercase", letterSpacing: 1.5 }}>or</span></div>
              {/* Import */}
              <div role="button" tabIndex={0} style={{ ...glass, padding: "14px 16px", display: "flex", gap: 14, alignItems: "center", cursor: "pointer", minHeight: 56, position: "relative", zIndex: 2, userSelect: "none", ...(importSource === "import" ? { border: "1px solid rgba(255,107,53,0.3)", background: "rgba(255,107,53,0.04)" } : {}) }} onClick={() => selectSource("import")}>
                <div style={{ width: 40, height: 40, borderRadius: 10, border: `1.5px solid ${c.faint}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, color: "#ff6b35", pointerEvents: "none" }}>
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6a2 2 0 012-2h3l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2V6z"/><path d="M10 9v4M8 11h4"/></svg>
                </div>
                <div style={{ flex: 1, pointerEvents: "none" }}><div style={{ fontSize: 14, fontWeight: 600 }}>Import Library</div><div style={{ fontSize: 11, color: c.muted }}>Browse for a rekordbox XML or Serato database file</div></div>
              </div>
              {/* Start Fresh */}
              <div role="button" tabIndex={0} style={{ ...glass, padding: "14px 16px", display: "flex", gap: 14, alignItems: "center", cursor: "pointer", minHeight: 56, position: "relative", zIndex: 2, userSelect: "none", ...(importSource === "none" ? { border: "1px solid rgba(40,200,64,0.3)", background: "rgba(40,200,64,0.04)" } : {}) }} onClick={() => selectSource("none")}>
                <div style={{ width: 40, height: 40, borderRadius: 10, border: "1.5px solid rgba(40,200,64,0.4)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, color: "#28c840", pointerEvents: "none" }}>
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.5"/><path d="M7 10h6M10 7v6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
                </div>
                <div style={{ flex: 1, pointerEvents: "none" }}><div style={{ fontSize: 14, fontWeight: 600 }}>Start Fresh</div><div style={{ fontSize: 11, color: c.muted }}>Build your library from scratch · Import any time later</div></div>
              </div>
            </div>
            <p style={{ fontSize: 11, color: c.sub, textAlign: "center", marginTop: 8 }}>Your files are never moved or modified without your explicit approval.</p>
          </div>);
        })()}

        {/* ═══ STEP 2: KEY FORMAT ═══ */}
        {step === 2 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, width: "100%", maxWidth: 640 }}>
            <Head title="Key Format" sub="Choose how musical keys display throughout your library." />
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 0, marginTop: 12 }}><RecBadge /></div>
            <div style={{ display: "flex", gap: 16, marginTop: 8 }}>
              {([
                { v: "camelot" as const, l: "Camelot", d: "The DJ standard" },
                { v: "both" as const, l: "Both", d: "Side by side" },
                { v: "musical" as const, l: "Musical", d: "Traditional notation" },
              ]).map(o => (
                <div key={o.v} style={{ ...glass, padding: "20px 22px", display: "flex", flexDirection: "column", alignItems: "center", width: 180, height: 210, cursor: "pointer", ...(keyFormat === o.v ? { border: "1px solid rgba(255,107,53,0.35)", background: "rgba(255,107,53,0.06)" } : {}) }} onClick={() => setKeyFormat(o.v)}>
                  <div style={{ textAlign: "center", marginBottom: 16 }}><div style={{ fontSize: 16, fontWeight: 700 }}>{o.l}</div><div style={{ fontSize: 12, color: c.muted, marginTop: 2 }}>{o.d}</div></div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", flex: 1 }}>
                    {o.v === "both" ? (
                      <div style={{ display: "flex", gap: 14 }}>
                        <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "center" }}>
                          <div style={{ fontSize: 10, color: c.muted, fontWeight: 600, letterSpacing: 0.5 }}>Camelot</div>
                          {KEY_EXAMPLES.map((k,i) => <div key={i} style={{ fontSize: 15, fontWeight: 700, color: KEY_COLORS[k.camelot], opacity: 1-i*0.12 }}>{k.camelot}</div>)}
                        </div>
                        <div style={{ width: 1, background: c.divider, alignSelf: "stretch" }} />
                        <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "center" }}>
                          <div style={{ fontSize: 10, color: c.muted, fontWeight: 600, letterSpacing: 0.5 }}>Musical</div>
                          {KEY_EXAMPLES.map((k,i) => <div key={i} style={{ fontSize: 15, fontWeight: 700, color: KEY_COLORS[k.camelot], opacity: 1-i*0.12 }}>{k.musical}</div>)}
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "center" }}>
                        {KEY_EXAMPLES.map((k,i) => <div key={i} style={{ fontSize: 15, fontWeight: 700, color: KEY_COLORS[k.camelot], opacity: 1-i*0.12 }}>{o.v === "camelot" ? k.camelot : k.musical}</div>)}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ═══ STEP 3: WHAT MATTERS MOST ═══ */}
        {step === 3 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16, width: "100%", maxWidth: 740, overflow: "auto", flex: 1 }}>
            <div style={{ textAlign: "center", marginBottom: 8 }}>
              <h2 style={{ fontSize: 34, fontWeight: 700, margin: "0 0 8px" }}>What Matters Most?</h2>
              <p style={{ fontSize: 16, fontWeight: 700, margin: "0 0 4px" }}>Pick up to 3.</p>
              <p style={{ fontSize: 16, color: c.sub, margin: 0, lineHeight: 1.5 }}>Cadence will tailor your experience around what you use most.</p>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, width: "100%", maxWidth: 680 }}>
              {FEATURES.map(f => {
                const on = selectedFeatures.includes(f.id);
                const maxed = selectedFeatures.length >= 3 && !on;
                return (
                  <div key={f.id} style={{ ...glass, padding: "24px 22px", display: "flex", flexDirection: "column", gap: 10, cursor: maxed ? "not-allowed" : "pointer", opacity: maxed ? 0.35 : 1, position: "relative", ...(on ? { borderColor: `${f.color}50`, background: `${f.color}0a` } : {}) }} onClick={() => toggleFeature(f.id)}>
                    <div style={{ width: 48, height: 48, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", background: `${f.color}18`, color: f.color }}>
                      <div style={{ width: 12, height: 12, borderRadius: "50%", background: f.color }} />
                    </div>
                    <div style={{ fontSize: 17, fontWeight: 700 }}>{f.label}</div>
                    <div style={{ fontSize: 13, color: c.muted, lineHeight: 1.45 }}>{f.sub}</div>
                    {on && <div style={{ position: "absolute", top: 12, right: 12, width: 24, height: 24, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, color: "#fff", fontWeight: 800, background: f.color }}>✓</div>}
                  </div>
                );
              })}
            </div>
            {selectedFeatures.length > 0 && <p style={{ fontSize: 14, color: c.muted, marginTop: 4 }}>{selectedFeatures.length} of 3 selected</p>}
          </div>
        )}

        {/* ═══ STEP 4: APPEARANCE ═══ */}
        {step === 4 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, width: "100%", maxWidth: 640 }}>
            <Head title="Appearance" sub="Choose your look. Auto follows your macOS system setting." />
            <div style={{ display: "flex", gap: 18, marginTop: 16 }}>
              {([
                { v: "dark" as const, l: "Dark", d: "Late-night sessions" },
                { v: "auto" as const, l: "Auto", d: "Follows macOS" },
                { v: "light" as const, l: "Light", d: "Bright environments" },
              ]).map(o => {
                const pDark = o.v === "dark" || o.v === "auto";
                return (
                  <div key={o.v} style={{ ...glass, padding: "18px 18px 16px", display: "flex", flexDirection: "column", alignItems: "center", gap: 0, width: 190, cursor: "pointer", ...(theme === o.v ? { border: "1px solid rgba(255,107,53,0.35)", background: "rgba(255,107,53,0.06)" } : {}) }} onClick={() => setTheme(o.v)}>
                    <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>{o.l}</div>
                    <div style={{ fontSize: 12, color: c.muted, marginBottom: 14 }}>{o.d}</div>
                    <div style={{ width: "100%", height: 100, borderRadius: 10, overflow: "hidden", border: `1px solid ${c.glassBorder}`, background: pDark ? "#1a1a2e" : "#f0f0f4" }}>
                      <div style={{ height: 18, display: "flex", alignItems: "center", padding: "0 6px", background: pDark ? "#0d0d18" : "#e0e0e6" }}>
                        <div style={{ display: "flex", gap: 3 }}>{["#ff5f57","#febc2e","#28c840"].map((bg,i) => <div key={i} style={{ width: 5, height: 5, borderRadius: "50%", background: bg }}/>)}</div>
                      </div>
                      <div style={{ display: "flex", flex: 1, gap: 4, padding: 4 }}>
                        <div style={{ width: "30%", borderRadius: 4, padding: 6, display: "flex", flexDirection: "column", gap: 4, background: pDark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.04)" }}>
                          {[70,55,65,45].map((w,i) => <div key={i} style={{ height: 3, borderRadius: 2, width: `${w}%`, background: pDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)", opacity: 1-i*0.2 }}/>)}
                        </div>
                        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4, padding: 6 }}>
                          {[0,1,2,3].map(i => <div key={i} style={{ height: 3, borderRadius: 2, width: `${85-i*8}%`, background: pDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)", opacity: 1-i*0.2 }}/>)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ═══ STEP 5: DISPLAY SIZE ═══ */}
        {step === 5 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, width: "100%", maxWidth: 640 }}>
            <Head title="Display Size" sub="Set how dense your track list feels." />
            <div style={{ width: "100%", maxWidth: 520, display: "flex", flexDirection: "column", alignItems: "center", gap: 0, marginTop: 8 }}>
              <div style={{ marginBottom: 8 }}><RecBadge /></div>
              <div style={{ display: "flex", background: c.pillBg, borderRadius: 10, padding: 3, width: "100%", boxSizing: "border-box", marginBottom: 16 }}>
                {(["Compact","Regular","Large"] as const).map(label => {
                  const v = label === "Compact" ? "compact" : label === "Large" ? "spacious" : "comfortable";
                  const on = density === v;
                  return (
                    <button key={v} style={{ flex: 1, padding: "10px 0", borderRadius: 8, border: "none", fontFamily: "inherit", fontSize: 14, fontWeight: 600, cursor: "pointer", transition: "background 0.3s ease, color 0.3s ease", background: on ? (isDark ? "rgba(255,107,53,0.15)" : "rgba(255,107,53,0.18)") : "transparent", color: on ? "#ff6b35" : c.sub }} onClick={() => setDensity(v)}>{label}</button>
                  );
                })}
              </div>
              <div style={{ ...glass, width: "100%", overflow: "hidden" }}>
                <div style={{ display: "flex", alignItems: "center", padding: "10px 16px", borderBottom: `1px solid ${c.divider}` }}>
                  <div style={{ flex: 3, fontSize: 11, fontWeight: 600, color: c.muted, letterSpacing: 0.5, textTransform: "uppercase" }}>Title</div>
                  <div style={{ flex: 3, fontSize: 11, fontWeight: 600, color: c.muted, letterSpacing: 0.5, textTransform: "uppercase" }}>Artist</div>
                  <div style={{ flex: 1, fontSize: 11, fontWeight: 600, color: c.muted, letterSpacing: 0.5, textTransform: "uppercase", textAlign: "right" }}>BPM</div>
                  <div style={{ width: 60, fontSize: 11, fontWeight: 600, color: c.muted, letterSpacing: 0.5, textTransform: "uppercase", textAlign: "right" }}>Key</div>
                </div>
                {tracks.map((tk, i) => {
                  const h = density === "compact" ? 32 : density === "spacious" ? 50 : 40;
                  const fs = density === "compact" ? 13 : density === "spacious" ? 15 : 14;
                  const isActive = i === 0;
                  return (
                    <div key={i} style={{ display: "flex", alignItems: "center", padding: "0 16px", height: h, fontSize: fs, opacity: 1 - i * 0.04, borderBottom: i < 4 ? `1px solid ${c.dividerFaint}` : "none", transition: "height 0.5s cubic-bezier(0.22, 1, 0.36, 1)", cursor: "default", position: "relative", ...(isActive ? { background: isDark ? "rgba(236,72,153,0.06)" : "rgba(236,72,153,0.08)", boxShadow: "inset 3px 0 0 #ec4899" } : {}) }}>
                      <div style={{ flex: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 500 }}>{tk.title}</div>
                      <div style={{ flex: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: c.sub }}>{tk.artist}</div>
                      <div style={{ flex: 1, textAlign: "right", color: c.sub, fontVariantNumeric: "tabular-nums" }}>{tk.bpm}</div>
                      <div style={{ width: 60, textAlign: "right", fontWeight: 700 }}>
                        <span style={{ color: KEY_COLORS[tk.key] || "#ff6b35", fontSize: density === "compact" ? 13 : 14, fontWeight: 800, textShadow: `0 0 8px ${KEY_COLORS[tk.key] || "#ff6b35"}66` }}>{tk.key}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ═══ STEP 6: SIGN IN ═══ */}
        {step === 6 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, width: "100%", maxWidth: 560 }}>
            <Head title="Sign in to Cadence" sub="Sync your setup, manage subscriptions, and unlock Pro tools." />
            <div style={{ ...glass, padding: "20px 24px", width: "100%", maxWidth: 480, marginTop: 8 }}>
              {[
                { icon: "↻", text: "Sync preferences across devices" },
                { icon: "⊘", text: "Manage your subscription securely on the Cadence website" },
                { icon: "◎", text: "Get a Consolidation preview (no changes made)" },
              ].map((item, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: i < 2 ? `1px solid ${c.divider}` : "none" }}>
                  <span style={{ fontSize: 16, color: c.muted, width: 20, textAlign: "center", flexShrink: 0 }}>{item.icon}</span>
                  <span style={{ fontSize: 14, fontWeight: 500, lineHeight: 1.4 }}>{item.text}</span>
                </div>
              ))}
            </div>

            {auth.status !== "signedIn" ? (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, marginTop: 12, width: "100%", maxWidth: 480 }}>
                <button
                  disabled={authInFlight}
                  onClick={() => authSignIn()}
                  style={{
                    width: "100%", padding: "13px 0", borderRadius: 10, border: "none",
                    fontFamily: "inherit", fontSize: 15, fontWeight: 700, cursor: authInFlight ? "default" : "pointer",
                    background: authInFlight ? "rgba(255,107,53,0.3)" : "linear-gradient(135deg, #ff6b35, #c850b4)",
                    color: "#fff", letterSpacing: 0.3, transition: "all 0.3s ease",
                    opacity: authInFlight ? 0.7 : 1,
                  }}
                >
                  {authInFlight ? "Opening browser…" : "Sign in / Create account"}
                </button>
                <button
                  onClick={handleContinue}
                  style={{
                    background: "none", border: "none", fontFamily: "inherit",
                    fontSize: 13, color: c.muted, cursor: "pointer", padding: "4px 0",
                    transition: "color 0.2s",
                  }}
                  onMouseEnter={e => (e.currentTarget.style.color = c.sub)}
                  onMouseLeave={e => (e.currentTarget.style.color = c.muted)}
                >
                  Skip for now
                </button>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16, marginTop: 12, width: "100%", maxWidth: 480 }}>
                {/* Signed-in confirmation */}
                <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 16px", borderRadius: 10, background: "rgba(40,200,64,0.08)", border: "1px solid rgba(40,200,64,0.2)" }}>
                  {auth.profile?.avatarUrl ? (
                    <img src={auth.profile.avatarUrl} alt="" style={{ width: 32, height: 32, borderRadius: "50%", objectFit: "cover" }} />
                  ) : (
                    <div style={{ width: 32, height: 32, borderRadius: "50%", background: "linear-gradient(135deg, #ff6b35, #c850b4)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 700, color: "#fff" }}>
                      {(auth.profile?.displayName || "?")[0].toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>Signed in as {auth.profile?.displayName || "Cadence User"}</div>
                    <div style={{ fontSize: 12, color: c.muted }}>Account linked</div>
                  </div>
                </div>

                {/* Consolidation preview teaser */}
                <div style={{ ...glass, padding: "18px 22px", width: "100%" }}>
                  <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>Try Consolidation (Preview)</div>
                  <div style={{ fontSize: 12, color: c.muted, marginBottom: 14, fontStyle: "italic" }}>Preview only — no files moved.</div>

                  {!previewRan ? (
                    <button
                      onClick={() => setPreviewRan(true)}
                      style={{
                        width: "100%", padding: "10px 0", borderRadius: 8, border: `1px solid ${c.glassBorder}`,
                        fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer",
                        background: c.glassBg, color: c.text, transition: "all 0.2s",
                      }}
                      onMouseEnter={e => (e.currentTarget.style.background = isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.08)")}
                      onMouseLeave={e => (e.currentTarget.style.background = c.glassBg)}
                    >
                      Run Preview
                    </button>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <div style={{ display: "flex", gap: 16 }}>
                        <div style={{ fontSize: 13, fontWeight: 600 }}><span style={{ color: "#ff6b35" }}>312</span> files would move</div>
                        <div style={{ fontSize: 13, fontWeight: 600 }}><span style={{ color: "#c850b4" }}>87</span> artist folders created</div>
                      </div>
                      <div style={{ fontSize: 12, color: c.muted, borderTop: `1px solid ${c.divider}`, paddingTop: 8 }}>
                        {[
                          "Tiësto/Red Lights.mp3 → Artists/Tiësto/",
                          "MK/Rhyme Dust.wav → Artists/MK/",
                          "Gorillaz/New Gold.flac → Artists/Gorillaz/",
                          "Mark Ronson/Miracle.mp3 → Artists/Mark Ronson/",
                          "Kylie/Padam Padam.mp3 → Artists/Kylie Minogue/",
                        ].map((line, i) => (
                          <div key={i} style={{ padding: "3px 0", fontFamily: "monospace", fontSize: 11, opacity: 1 - i * 0.1 }}>{line}</div>
                        ))}
                      </div>
                      <button
                        onClick={() => openUrl("https://cadence.app/pricing")}
                        style={{
                          background: "none", border: "none", fontFamily: "inherit",
                          fontSize: 12, fontWeight: 600, color: "#ff6b35", cursor: "pointer",
                          padding: "4px 0", textAlign: "left", transition: "opacity 0.2s",
                        }}
                        onMouseEnter={e => (e.currentTarget.style.opacity = "0.7")}
                        onMouseLeave={e => (e.currentTarget.style.opacity = "1")}
                      >
                        Upgrade to run for real →
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ═══ STEP 7: READY ═══ */}
        {step === 7 && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 0, width: "100%", maxWidth: 580, overflow: "auto", flex: 1 }}>
            <div style={{ textAlign: "center", marginBottom: 20 }}>
              <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}>
                <svg width="56" height="56" viewBox="0 0 52 52" fill="none">
                  <defs><linearGradient id="rg" x1="0" y1="0" x2="52" y2="52" gradientUnits="userSpaceOnUse"><stop offset="0%" stopColor="#ff6b35"/><stop offset="50%" stopColor="#c850b4"/><stop offset="100%" stopColor="#783cdc"/></linearGradient></defs>
                  <circle cx="26" cy="26" r="22" stroke="url(#rg)" strokeWidth="2"/><path d="M16 26 L22 32 L36 18" stroke="url(#rg)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <h2 style={{ fontSize: 34, fontWeight: 700, margin: "0 0 8px" }}>You're All Set</h2>
              <p style={{ fontSize: 16, color: c.sub, margin: 0, lineHeight: 1.5 }}>Here's what Cadence will do when you launch.</p>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10, width: "fit-content", margin: "0 auto" }}>
              {[
                { text: `${importSource === "rekordbox" ? "rekordbox" : importSource === "serato" ? "Serato DJ" : importSource === "import" ? "Imported" : "Fresh"} library ${importSource === "none" ? "— starting from scratch" : "connected"}`, detail: importSource === "none" ? "Add tracks manually or import a library any time" : importSource === "import" ? "Your imported library will be scanned and organized" : "Playlists, cue points, and all metadata preserved", color: "#ff6b35" },
                { text: "Library health scan starts on first launch", detail: "Duplicates, missing files, and quality issues surfaced automatically", color: "#28c840" },
                { text: `Keys displayed in ${keyFormat === "camelot" ? "Camelot notation" : keyFormat === "musical" ? "Musical notation" : "Camelot & Musical side by side"}`, detail: "Applied consistently across your entire track list", color: "#00d4ff" },
                ...selectedFeatures.map(fId => { const f = FEATURES.find(x => x.id === fId); return f ? { text: `${f.label} prioritized`, detail: f.sub, color: f.color } : null; }).filter((x): x is { text: string; detail: string; color: string } => x !== null),
                { text: `${theme === "dark" ? "Dark" : theme === "light" ? "Light" : "Auto"} appearance${theme === "auto" ? " — follows macOS" : ""}`, detail: theme === "auto" ? "Switches automatically with your system" : `Locked to ${theme} mode regardless of system preference`, color: "#c850b4" },
                { text: `${density === "compact" ? "Compact" : density === "spacious" ? "Large" : "Regular"} display density`, detail: density === "compact" ? "Maximum tracks visible at once" : density === "spacious" ? "Extra breathing room between rows" : "Balanced view for everyday use", color: "#783cdc" },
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
            <div key={i} style={{ width: i === step ? 22 : 7, height: 7, borderRadius: i === step ? 4 : "50%", background: i === step ? "linear-gradient(135deg, #ff6b35, #c850b4)" : i < step ? "rgba(255,107,53,0.35)" : (isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.18)"), cursor: "pointer", transition: "all 0.35s cubic-bezier(0.4,0,0.2,1)" }} onClick={() => go(i)} />
          ))}
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <button style={{ padding: "11px 26px", borderRadius: 10, fontSize: 15, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", border: `1px solid ${isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.1)"}`, background: isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.04)", color: isDark ? "rgba(255,255,255,0.6)" : "rgba(0,0,0,0.5)", opacity: step > 0 ? 1 : 0, pointerEvents: step > 0 ? "auto" : "none", transform: step > 0 ? "translateX(0)" : "translateX(-8px)", transition: "all 0.3s cubic-bezier(0.4,0,0.2,1)" }} onClick={handleBack}>Back</button>
          <button style={{ padding: "11px 36px", borderRadius: 10, border: "none", fontFamily: "inherit", background: "linear-gradient(135deg, #ff6b35, #c850b4)", color: "#fff", fontSize: 15, fontWeight: 700, cursor: "pointer", letterSpacing: 0.3, transition: "all 0.3s cubic-bezier(0.4,0,0.2,1)" }} onClick={step === TOTAL_STEPS - 1 ? handleFinish : handleContinue}>
            {step === TOTAL_STEPS - 1 ? "Open Cadence" : "Continue"}
          </button>
        </div>
      </div>

      {/* ── Finder Dialog Overlay ── */}
      {finderDialog && (
        <div style={{ position: "absolute", inset: 0, zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.45)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" }} onClick={() => setFinderDialog(null)}>
          <div style={{ width: 520, background: isDark ? "#2a2a2e" : "#f6f6f6", borderRadius: 12, overflow: "hidden", boxShadow: "0 20px 60px rgba(0,0,0,0.5), 0 0 0 0.5px rgba(255,255,255,0.1)", fontFamily: "inherit" }} onClick={e => e.stopPropagation()}>
            {/* Titlebar */}
            <div style={{ height: 38, display: "flex", alignItems: "center", padding: "0 12px", background: isDark ? "#333338" : "#e8e8e8", borderBottom: `1px solid ${isDark ? "rgba(0,0,0,0.3)" : "rgba(0,0,0,0.1)"}` }}>
              <div style={{ display: "flex", gap: 6 }}>
                <div style={{ width: 12, height: 12, borderRadius: "50%", background: "#ff5f57", cursor: "pointer" }} onClick={() => setFinderDialog(null)} />
                <div style={{ width: 12, height: 12, borderRadius: "50%", background: "#febc2e" }} />
                <div style={{ width: 12, height: 12, borderRadius: "50%", background: "#28c840" }} />
              </div>
              <div style={{ flex: 1, textAlign: "center", fontSize: 13, fontWeight: 600, color: isDark ? "#fff" : "#1c1c1e" }}>
                {finderDialog === "import" ? "Locate DJ Library" : "Create Library Folder"}
              </div>
              <div style={{ width: 54 }} />
            </div>
            {/* Body */}
            <div style={{ display: "flex", height: 300 }}>
              {/* Sidebar */}
              <div style={{ width: 160, padding: "12px 8px", borderRight: `1px solid ${isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.08)"}`, background: isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)", display: "flex", flexDirection: "column", gap: 2 }}>
                <div style={{ fontSize: 10, fontWeight: 600, color: isDark ? "rgba(255,255,255,0.3)" : "rgba(0,0,0,0.35)", padding: "4px 8px", letterSpacing: 0.5, textTransform: "uppercase" }}>Favorites</div>
                {[
                  { name: "Desktop", icon: "🖥" },
                  { name: "Documents", icon: "📄" },
                  { name: "Music", icon: "🎵", active: true },
                  { name: "Downloads", icon: "⬇" },
                ].map(f => (
                  <div key={f.name} style={{ display: "flex", alignItems: "center", gap: 6, padding: "5px 8px", borderRadius: 6, fontSize: 12, color: isDark ? "#fff" : "#1c1c1e", background: (f as any).active ? (isDark ? "rgba(255,107,53,0.15)" : "rgba(255,107,53,0.12)") : "transparent", fontWeight: (f as any).active ? 600 : 400 }}>
                    <span style={{ fontSize: 13 }}>{f.icon}</span>{f.name}
                  </div>
                ))}
              </div>

              {/* File list */}
              <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
                <div style={{ padding: "8px 12px", borderBottom: `1px solid ${isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)"}`, display: "flex", alignItems: "center", gap: 4, fontSize: 12, color: isDark ? "rgba(255,255,255,0.4)" : "rgba(0,0,0,0.4)" }}>
                  <span>~</span><span style={{ fontSize: 10 }}>›</span>
                  <span style={{ color: isDark ? "#fff" : "#1c1c1e", fontWeight: 500 }}>Music</span>
                  {finderDialog === "fresh" && <><span style={{ fontSize: 10 }}>›</span><span style={{ color: isDark ? "#fff" : "#1c1c1e", fontWeight: 500 }}>Cadence</span></>}
                </div>
                <div style={{ flex: 1, padding: 8, display: "flex", flexDirection: "column", gap: 1, overflow: "auto" }}>
                  {finderDialog === "import" ? (
                    <>
                      {[
                        { name: "_Serato_", icon: "📁", sub: "database V2", dim: false },
                        { name: "GarageBand", icon: "📁", sub: undefined, dim: true },
                        { name: "iTunes", icon: "📁", sub: undefined, dim: true },
                      ].map(f => (
                        <div key={f.name} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", borderRadius: 6, fontSize: 12, color: f.dim ? (isDark ? "rgba(255,255,255,0.25)" : "rgba(0,0,0,0.25)") : (isDark ? "#fff" : "#1c1c1e"), background: f.sub ? (isDark ? "rgba(0,122,255,0.15)" : "rgba(0,122,255,0.1)") : "transparent" }}>
                          <span style={{ fontSize: 16 }}>{f.icon}</span>
                          <span style={{ flex: 1, fontWeight: f.sub ? 600 : 400, fontFamily: f.name.startsWith("_") ? "SF Mono, Menlo, monospace" : "inherit", fontSize: f.name.startsWith("_") ? 11 : 12 }}>{f.name}</span>
                          {f.sub && <span style={{ fontSize: 10, color: isDark ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.35)", fontFamily: "SF Mono, Menlo, monospace" }}>{f.sub}</span>}
                        </div>
                      ))}
                      <div style={{ marginTop: 12, padding: "8px 8px", fontSize: 11, color: isDark ? "rgba(255,255,255,0.3)" : "rgba(0,0,0,0.3)", lineHeight: 1.6 }}>
                        Serato stores its library in <span style={{ fontFamily: "SF Mono, Menlo, monospace", fontSize: 10.5 }}>~/Music/_Serato_/</span><br/>
                        rekordbox uses <span style={{ fontFamily: "SF Mono, Menlo, monospace", fontSize: 10.5 }}>~/Library/Pioneer/rekordbox/</span><br/>
                        Cadence reads <span style={{ fontFamily: "SF Mono, Menlo, monospace", fontSize: 10.5 }}>master.db</span> and <span style={{ fontFamily: "SF Mono, Menlo, monospace", fontSize: 10.5 }}>database V2</span> files.
                      </div>
                    </>
                  ) : (
                    <>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", borderRadius: 6, fontSize: 12, color: "#28c840", background: isDark ? "rgba(40,200,64,0.1)" : "rgba(40,200,64,0.08)" }}>
                        <span style={{ fontSize: 16 }}>📁</span>
                        <span style={{ fontWeight: 600 }}>Fresh</span>
                        <span style={{ fontSize: 10, color: isDark ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.35)", marginLeft: "auto" }}>New folder</span>
                      </div>
                      <div style={{ marginTop: 12, padding: "8px 8px", fontSize: 11, color: isDark ? "rgba(255,255,255,0.3)" : "rgba(0,0,0,0.3)", lineHeight: 1.5 }}>
                        A new library will be created at:<br/>
                        <span style={{ color: isDark ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.5)", fontFamily: "SF Mono, Menlo, monospace", fontSize: 10.5 }}>~/Music/Cadence/Fresh/</span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
            {/* Footer */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, padding: "10px 16px", borderTop: `1px solid ${isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.08)"}`, background: isDark ? "#2a2a2e" : "#f6f6f6" }}>
              <button style={{ padding: "6px 16px", borderRadius: 6, border: `1px solid ${isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.15)"}`, background: isDark ? "rgba(255,255,255,0.06)" : "#fff", color: isDark ? "#fff" : "#1c1c1e", fontSize: 12, fontWeight: 500, cursor: "pointer", fontFamily: "inherit" }} onClick={() => setFinderDialog(null)}>Cancel</button>
              <button style={{ padding: "6px 16px", borderRadius: 6, border: "none", background: "linear-gradient(135deg, #ff6b35, #c850b4)", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }} onClick={() => setFinderDialog(null)}>
                {finderDialog === "import" ? "Open" : "Create"}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
