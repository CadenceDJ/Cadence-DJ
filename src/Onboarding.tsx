import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import "./Onboarding.css";
import { camelotColor } from "./camelot";
import { useColResize } from "./hooks/useColResize";

// ── Column specs for density preview: dot | title | artist | bpm | key ─
const DS_COL_SPECS = [
  { init: 160, min: 60,  flex: true }, // title   → specIdx 0
  { init: 120, min: 50,  flex: true }, // artist  → specIdx 1
  { init: 68,  min: 56              }, // bpm     → specIdx 2
  { init: 58,  min: 46              }, // key     → specIdx 3
];

const DS_COL_LABELS = ["Title", "Artist", "BPM", "Key"] as const;

// ── Count-up animation ────────────────────────────────────
function useCountUp(target: number, duration = 2800, delay = 600): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (target === 0) return;
    const timer = setTimeout(() => {
      const start = performance.now();
      const ease  = (t: number) => 1 - Math.pow(1 - t, 4); // ease-out quartic — slow finish
      let frame: number;
      const tick = (now: number) => {
        const t = Math.min((now - start) / duration, 1);
        setValue(Math.round(ease(t) * target));
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(frame);
    }, delay);
    return () => clearTimeout(timer);
  }, [target, duration, delay]);
  return value;
}
function useTitleBar(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      invoke("start_window_drag").catch(() => {});
    };
    const onDbl = () => invoke("toggle_maximize").catch(() => {});
    el.addEventListener("mousedown", onDown);
    el.addEventListener("dblclick",  onDbl);
    return () => {
      el.removeEventListener("mousedown", onDown);
      el.removeEventListener("dblclick",  onDbl);
    };
  }, [ref]);
}

// ── Types ─────────────────────────────────────────────────
export interface UserPreferences {
  exportFormat:  "camelot" | "musical" | "both";
  theme:         "dark" | "light" | "auto";
  trackDensity:  "compact" | "comfortable" | "spacious";
  topFeatures:   string[];
  importSource?: "rekordbox" | "serato" | "none" | "unset";
  importPath?:      string;
  libraryLocation?: string;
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
  /** Optional real tracks from the imported library — used as density preview */
  sampleTracks?: Array<{ title: string; artist: string; bpm: string; key: string }>;
}

// ── Constants ─────────────────────────────────────────────
const KEY_EX = [
  { camelot: "8A",  musical: "Am"  },
  { camelot: "5B",  musical: "A"   },
  { camelot: "11A", musical: "Bm"  },
  { camelot: "3A",  musical: "Em"  },
  { camelot: "6B",  musical: "Db"  },
];

const PREV_TRACKS = [
  { title: "Red Lights",    artist: "Tiësto",        bpm: "128.0", key: "8A"  },
  { title: "Miracle Maker", artist: "Mark Ronson",   bpm: "122.0", key: "5B"  },
  { title: "New Gold",      artist: "Gorillaz",      bpm: "118.0", key: "11A" },
  { title: "Rhyme Dust",    artist: "MK",            bpm: "126.0", key: "3A"  },
  { title: "Padam Padam",   artist: "Kylie Minogue", bpm: "124.0", key: "6B"  },
  { title: "Actual Life",   artist: "Fred again..",  bpm: "132.0", key: "9B"  },
  { title: "Escapism",      artist: "RAYE",          bpm: "140.0", key: "1A"  },
];

const TOP_FEATURES = [
  {
    id: "clean-library",
    label: "Clean My Library",
    sub: "Duplicates, orphans, missing files",
    color: "#FF9F0A",
    bg: "rgba(255,159,10,.13)",
    icon: (
      <svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 6h14M9 6V4h8v2M5 6l1.5 14.5a2 2 0 002 1.5h9a2 2 0 002-1.5L21 6"/>
        <path d="M10 11v6M13 11v6M16 11v6"/>
      </svg>
    ),
  },
  {
    id: "audio-quality",
    label: "Check Audio Quality",
    sub: "Flag low-bitrate and clipping tracks",
    color: "#30D158",
    bg: "rgba(48,209,88,.13)",
    icon: (
      <svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 13h3l3-7 4 14 3-10 2 6 2-3h5"/>
      </svg>
    ),
  },
  {
    id: "analyze-tracks",
    label: "Analyze Tracks",
    sub: "BPM, key, and beatgrid on demand",
    color: "#0A84FF",
    bg: "rgba(10,132,255,.13)",
    icon: (
      <svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="13" cy="13" r="9"/>
        <circle cx="13" cy="13" r="3"/>
        <path d="M13 4v2M13 20v2M4 13h2M20 13h2"/>
      </svg>
    ),
  },
  {
    id: "build-sets",
    label: "AI Set Builder",
    sub: "Smart suggestions for setlists and key mixing",
    color: "#BF5AF2",
    bg: "rgba(191,90,242,.13)",
    icon: (
      <svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M7 18V8l12-2v10"/>
        <circle cx="7" cy="18" r="2.5"/>
        <circle cx="19" cy="16" r="2.5"/>
      </svg>
    ),
  },
  {
    id: "relocate-files",
    label: "Organize File Structure",
    sub: "Move scattered files into tidy Artist folders",
    color: "#FF6B6B",
    bg: "rgba(255,107,107,.13)",
    icon: (
      <svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 7a2 2 0 012-2h4l2 2h10a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/>
        <path d="M13 12v5M10.5 14.5l2.5-2.5 2.5 2.5"/>
      </svg>
    ),
  },
  {
    id: "sync-rekordbox",
    label: "Sync With DJ Apps",
    sub: "Push changes back to rekordbox, Serato, and more",
    color: "#5AC8FA",
    bg: "rgba(90,200,250,.13)",
    icon: (
      <svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 8A8 8 0 107.5 19.5"/>
        <path d="M14 4l2 4-4 1"/>
        <path d="M6 18l-2 4 4-1"/>
      </svg>
    ),
  },
];

const TOTAL = 7; // Identity → Connect → Location(fresh) → Key → Features → Appearance → Density → Ready

const DEFAULT_LIBRARY_PATH = "~/Music/Cadence/cadence.db";

// ── Animated count-up row ─────────────────────────────────
function DetectedRow({ d }: { d: DetectedLibrary }) {
  const count = useCountUp(d.trackCount, 2800, 600);
  return (
    <div className="id-found-row">
      <div className="id-found-source-row">
        <span className={`id-source-pip pip-${d.type}`}/>
        <span className="id-found-source-name">
          {d.type === "rekordbox" ? "rekordbox" : "Serato DJ"}
        </span>
      </div>
      <span className="id-found-count">{count.toLocaleString()}</span>
      <span className="id-found-label">tracks found</span>
    </div>
  );
}

// ── Density preview with resizable + reorderable columns ─────────────
function DensityPreview({ tracks, rowH, keyFormat, sourceLabel }: {
  tracks: Array<{ title: string; artist: string; bpm: string; key: string }>;
  rowH: number;
  keyFormat: UserPreferences["exportFormat"];
  sourceLabel?: string | null;
}) {
  const { containerRef, gridTemplate, order, startResize, startReorder, dragState } = useColResize(DS_COL_SPECS);
  const stageRef = useRef<HTMLDivElement>(null);

  // Sort state: specIndex of sorted column, and direction
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const handleSort = useCallback((specIdx: number) => {
    if (sortCol === specIdx) {
      // Same column — toggle direction
      setSortDir(d => d === "asc" ? "desc" : "asc");
    } else {
      // New column — always start ascending
      setSortCol(specIdx);
      setSortDir("asc");
    }
  }, [sortCol]);

  // Apply sort to tracks
  const sortedTracks = React.useMemo(() => {
    if (sortCol === null) return tracks;
    const key = sortCol === 1 ? "title" : sortCol === 2 ? "artist" : sortCol === 3 ? "bpm" : "key";
    return [...tracks].sort((a, b) => {
      const av = a[key], bv = b[key];
      // BPM: numeric sort
      if (key === "bpm") {
        const diff = parseFloat(av) - parseFloat(bv);
        return sortDir === "asc" ? diff : -diff;
      }
      const cmp = av.localeCompare(bv, undefined, { sensitivity: "base" });
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [tracks, sortCol, sortDir]);

  // Maps specIndex → label / field accessor for rendering in order
  const COL_META: Record<number, {
    label: string;
    header: (vi: number, isDragging: boolean) => React.ReactNode;
    cell: (t: { title: string; artist: string; bpm: string; key: string }) => React.ReactNode;
  }> = {
    0: {
      label: "Title",
      header: (vi, isDragging) => (
        <div className={`dsh-col${isDragging ? " dsh-col-dragging" : ""}${sortCol === 0 ? " dsh-col-sorted" : ""}`}
          onMouseDown={e => startReorder(vi, e, () => handleSort(0))}>
          Title
          {sortCol === 0 && <span className="dsh-sort-arrow">{sortDir === "asc" ? " ↑" : " ↓"}</span>}
          <div className="col-resize-handle" onMouseDown={e => { e.stopPropagation(); startResize(vi, e); }}/>
        </div>
      ),
      cell: t => <div className="dsr-title">{t.title}</div>,
    },
    1: {
      label: "Artist",
      header: (vi, isDragging) => (
        <div className={`dsh-col${isDragging ? " dsh-col-dragging" : ""}${sortCol === 1 ? " dsh-col-sorted" : ""}`}
          onMouseDown={e => startReorder(vi, e, () => handleSort(1))}>
          Artist
          {sortCol === 1 && <span className="dsh-sort-arrow">{sortDir === "asc" ? " ↑" : " ↓"}</span>}
          <div className="col-resize-handle" onMouseDown={e => { e.stopPropagation(); startResize(vi, e); }}/>
        </div>
      ),
      cell: t => <div className="dsr-artist">{t.artist}</div>,
    },
    2: {
      label: "BPM",
      header: (vi, isDragging) => (
        <div className={`dsh-col${isDragging ? " dsh-col-dragging" : ""}${sortCol === 2 ? " dsh-col-sorted" : ""}`}
          onMouseDown={e => startReorder(vi, e, () => handleSort(2))}>
          BPM
          {sortCol === 2 && <span className="dsh-sort-arrow">{sortDir === "asc" ? " ↑" : " ↓"}</span>}
          <div className="col-resize-handle" onMouseDown={e => { e.stopPropagation(); startResize(vi, e); }}/>
        </div>
      ),
      cell: t => <div className="dsr-bpm">{t.bpm}</div>,
    },
    3: {
      label: "Key",
      header: (vi, isDragging) => (
        <div className={`dsh-col${isDragging ? " dsh-col-dragging" : ""}${sortCol === 3 ? " dsh-col-sorted" : ""}`}
          onMouseDown={e => startReorder(vi, e, () => handleSort(3))}>
          Key
          {sortCol === 3 && <span className="dsh-sort-arrow">{sortDir === "asc" ? " ↑" : " ↓"}</span>}
        </div>
      ),
      cell: t => <div className="dsr-key" style={{ color: camelotColor(t.key) }}>{t.key}</div>,
    },
  };

  return (
    <div className="density-stage" style={{ position: "relative" }} ref={stageRef}>
      {sourceLabel && <div className="density-stage-source">{sourceLabel}</div>}

      {/* Column headers — rendered in current order so DOM matches gridTemplate */}
      <div
        ref={containerRef as React.RefObject<HTMLDivElement>}
        className="density-stage-header"
        style={{ display: "grid", gridTemplateColumns: gridTemplate, position: "relative" }}
      >
        {order.map((specIdx, vi) => {
          const meta = COL_META[specIdx];
          if (!meta) return null;
          const isDragging = dragState?.live && dragState.fromVisual === vi;
          return (
            <React.Fragment key={specIdx}>
              {meta.header(vi, isDragging)}
            </React.Fragment>
          );
        })}
      </div>

      {/* Drop indicator — OUTSIDE header div so it doesn't corrupt cell count in getInsertIdx */}
      {dragState?.live && (() => {
        const el = containerRef.current;
        if (!el) return null;
        const cells = Array.from(el.children) as HTMLElement[];
        const refIdx = dragState.toVisual > 0 ? dragState.toVisual - 1 : 0;
        const refCell = cells[Math.min(refIdx, cells.length - 1)];
        if (!refCell) return null;
        const parentRect = el.getBoundingClientRect();
        const stageRect  = stageRef.current!.getBoundingClientRect();
        const cellRect   = refCell.getBoundingClientRect();
        const xPos = dragState.toVisual === 0
          ? cellRect.left - stageRect.left
          : cellRect.right - stageRect.left;
        // top = distance from stage top to header top (skips the source label bar)
        const topOffset = parentRect.top - stageRect.top;
        return (
          <div
            className="density-col-drop-indicator"
            style={{ position: "absolute", left: xPos, top: topOffset, bottom: 0 }}
            aria-hidden
          />
        );
      })()}

      {/* Rows — cells also rendered in current order */}
      <div className="density-stage-rows">
        {sortedTracks.map((t, i) => (
          <div
            key={i}
            className="density-stage-row"
            style={{
              height: rowH,
              fontSize: rowH <= 28 ? 11 : rowH >= 48 ? 16 : 13,
              opacity: Math.max(0.08, 1 - i * (0.78 / tracks.length)),
              gridTemplateColumns: gridTemplate,
              '--cell-px': rowH >= 48 ? '12px' : '8px',
            } as React.CSSProperties}
          >
            {order.map(specIdx => {
              const meta = COL_META[specIdx];
              if (!meta) return null;
              return (
                <React.Fragment key={specIdx}>
                  {meta.cell(t)}
                </React.Fragment>
              );
            })}
          </div>
        ))}
      </div>

      {/* Ghost pill — rendered via portal on body to escape ob-slide transform context */}
      {dragState?.live && (() => {
        const label = DS_COL_LABELS[order[dragState.fromVisual]] ?? "";
        return createPortal(
          <div
            className="density-col-ghost"
            style={{ position: "fixed", left: dragState.clientX + 12, top: dragState.clientY - 10, zIndex: 99999 }}
            aria-hidden
          >
            {label}
          </div>,
          document.body
        );
      })()}
    </div>
  );
}

export default function Onboarding({ onComplete, detected = [], fromSplash = false, permissionsDenied = false, onRequestPermissions, onShowPermGate, sampleTracks }: OnboardingProps) {
  const [step,  setStep]  = useState(0);
  const [dir,   setDir]   = useState<1|-1>(1);
  const [out,          setOut]          = useState(false);
  const [connectPhase, setConnectPhase] = useState<0|1>(0);
  const [ctaExiting,   setCtaExiting]   = useState(false);
  const [chromeRising, setChromeRising] = useState(false);
  const [btnShimmer,   setBtnShimmer]   = useState(false);
  const [permDenied,   setPermDenied]   = useState(permissionsDenied);
  const [accessGrantedOnce, setAccessGrantedOnce] = useState(false);
  const [grantingAccess, setGrantingAccess] = useState(false);
  const [showGlare,    setShowGlare]    = useState(fromSplash);
  const [localDetected,  setLocalDetected]  = useState<DetectedLibrary[]>(detected);
  const [prefs, setPrefs] = useState<UserPreferences>({
    exportFormat: "both",
    theme:        "auto",
    trackDensity: "comfortable",
    topFeatures:  [],
    importSource: localDetected.length === 0
      ? "none"
      : localDetected.reduce((a, b) => a.trackCount >= b.trackCount ? a : b).type,
    importPath: localDetected.length === 0
      ? undefined
      : localDetected.reduce((a, b) => a.trackCount >= b.trackCount ? a : b).path,
    libraryLocation: DEFAULT_LIBRARY_PATH,
  });

  const root             = useRef<HTMLDivElement>(null);
  const introFired       = useRef(false);
  const reduced          = typeof window !== "undefined"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Sound is now played from Splash.tsx — nothing to fire here
  useEffect(() => {
    introFired.current = true;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync localDetected when parent updates after permissions re-grant
  useEffect(() => {
    if (detected.length === 0) return;
    setLocalDetected(detected);
    setPermDenied(false);
    const best = detected.reduce((a, b) => a.trackCount >= b.trackCount ? a : b);
    setPrefs(p => ({ ...p, importSource: best.type, importPath: best.path }));
  }, [detected]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-dismiss glare overlay after animation completes
  useEffect(() => {
    if (!showGlare) return;
    const t = setTimeout(() => setShowGlare(false), 700);
    return () => clearTimeout(t);
  }, [showGlare]);

  useTitleBar(root);

  const applyTheme = useCallback((p: UserPreferences) => {
    const resolved = p.theme === "auto"
      ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
      : p.theme;
    document.documentElement.setAttribute("data-theme", resolved);
    // Also update row-height so AppShell picks it up immediately
    document.documentElement.style.setProperty("--row-height",
      p.trackDensity === "compact"   ? "28px"
      : p.trackDensity === "spacious" ? "48px"
      : "36px"
    );
  }, []);

  useEffect(() => {
    applyTheme(prefs);
    if (prefs.theme !== "auto") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const h  = () => applyTheme(prefs);
    mq.addEventListener("change", h);
    return () => mq.removeEventListener("change", h);
  }, [prefs.theme, applyTheme]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "Enter"   && step < TOTAL - 1) go(step + 1);
      if ((e.key === "Escape" || e.key === "Backspace") && step > 0) go(step - 1);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [step, out]);

  const go = useCallback((next: number) => {
    if (out) return;
    setDir(next > step ? 1 : -1);
    if (reduced) { setStep(next); return; }
    setOut(true);
    setTimeout(() => { setStep(next); setOut(false); }, 240);
  }, [step, out, reduced]);

  /** Browse for a folder to place the Cadence library file */
  const handleBrowseLocation = useCallback(async () => {
    try {
      const folder = await invoke<string | null>("pick_folder");
      if (folder) setPrefs(p => ({ ...p, libraryLocation: `${folder}/cadence.db` }));
    } catch { /* dev mode — no-op */ }
  }, []);

  /** Re-show the full permissions gate popup from inside onboarding */
  const handleGrantAccess = useCallback(() => {
    if (onShowPermGate) {
      // Re-show the full perm gate overlay; App.tsx will call runDetect on allow
      // and pass updated detected back via onRequestPermissions after re-mount
      onShowPermGate();
      return;
    }
    // Fallback: run inline scan if no gate callback
    if (!onRequestPermissions) return;
    setGrantingAccess(true);
    onRequestPermissions().then(libs => {
      setLocalDetected(libs);
      setPermDenied(false);
      setAccessGrantedOnce(true);
      if (libs.length > 0) {
        const best = libs.reduce((a, b) => a.trackCount >= b.trackCount ? a : b);
        setPrefs(p => ({ ...p, importSource: best.type, importPath: best.path }));
      } else {
        setPrefs(p => ({ ...p, importSource: "none", importPath: undefined }));
      }
      setGrantingAccess(false);
    }).catch(() => setGrantingAccess(false));
  }, [onShowPermGate, onRequestPermissions]);

  /** Flash shimmer on any CTA button press */
  const fireShimmer = useCallback(() => {
    if (reduced) return;
    setBtnShimmer(true);
    setTimeout(() => setBtnShimmer(false), 520);
  }, [reduced]);

  /** Smart Continue — handles connectPhase sub-steps and step-0 choreography */
  const handleContinue = useCallback(() => {
    if (step === 0) {
      // Step 0: button + dots fly out, then chrome rises from below
      setCtaExiting(true);
      setTimeout(() => {
        setCtaExiting(false);
        go(1);
        setChromeRising(true);
        setTimeout(() => setChromeRising(false), 520);
      }, 400);
      return;
    }
    // Start-fresh sub-step: show location picker (no shimmer needed, immediate)
    if (step === 1 && connectPhase === 0 && prefs.importSource === "none") {
      setConnectPhase(1);
      return;
    }
    // All other steps: fire shimmer, then after it completes start the slide
    fireShimmer();
    setTimeout(() => {
      if (step === 1 && connectPhase === 1) { setConnectPhase(0); go(2); return; }
      if (step === TOTAL - 1) {
        invoke("do_maximize").catch(() => {});
        onComplete(prefs);
        return;
      }
      go(step + 1);
    }, 320);
  }, [step, connectPhase, prefs, go, onComplete, fireShimmer]);

  /** Smart Back — collapses location sub-step before going backwards */
  const handleBack = useCallback(() => {
    if (step === 1 && connectPhase === 1) { setConnectPhase(0); return; }
    go(step - 1);
  }, [step, connectPhase, go]);

  const isLast = step === TOTAL - 1;
  const autoSelectedType = localDetected.length > 0
    ? localDetected.reduce((a, b) => a.trackCount >= b.trackCount ? a : b).type
    : null;

  return (
    <div className="ob">
      <div className="ob-bg" aria-hidden>
        {!reduced && <><div className="ob-orb a"/><div className="ob-orb b"/></>}
        <div className="ob-vignette"/>
      </div>

      {/* Glare sweep from splash transition */}
      {showGlare && <div className="ob-splash-glare" aria-hidden />}

      <div className={`ob-slide ${out ? (dir > 0 ? "out-l" : "out-r") : ""}`}>

        {/* ══════════════════════════════════════════
            0 — IDENTITY
            ══════════════════════════════════════════ */}
        {step === 0 && (
          <div className="screen screen-identity">

            {/* Wordmark cluster — top anchor */}
            <div className="id-top">
              <p className="id-eyebrow">Welcome to</p>
              {/* Each letter gets the magnify-wave entry; from-splash starts at screen center */}
              <h1 className={`id-wordmark${fromSplash ? " wm-from-splash" : ""}`} aria-label="Cadence">
                {"Cadence".split("").map((ch, i) => (
                  <span
                    key={i}
                    className="id-letter"
                    style={{ "--letter-i": i } as React.CSSProperties}
                  >{ch}</span>
                ))}
              </h1>
              <p className="id-tagline">Your music. Your rules.</p>
              <p className="id-sub-tagline">Clean · Organize · Perform</p>
            </div>

            {/* Library info — middle anchor */}
            <div className="id-middle">
              {localDetected.length > 0 ? (
                <div className="id-found">
                  <div className={`id-found-rows ${localDetected.length === 2 ? "id-found-two" : "id-found-one"}`}>
                    {localDetected.map((d, i) => <DetectedRow key={i} d={d} />)}
                  </div>
                  <p className="id-found-note">Your existing BPM, key, beatgrids &amp; crates are fully preserved.</p>
                </div>
              ) : (
                <p className="id-empty-note">
                  No rekordbox or Serato library was found.
                  You can browse for one on the next screen, or build your library from scratch.
                </p>
              )}
            </div>

            {/* CTA — button + dots, fly-out on continue */}
            <div className={`id-cta-area${ctaExiting ? " cta-exiting" : ""}`}>
              <button
                className="btn-cta btn-cta-pulse"
                onClick={handleContinue}
                autoFocus
              >
                Continue
              </button>
              <div className="id-cta-dots" role="tablist">
                {Array.from({ length: TOTAL }).map((_, i) => (
                  <div key={i}
                    className={`ob-dot ${i === step ? "dot-on" : i < step ? "dot-done" : ""}`}
                    role="tab" aria-selected={i === step}/>
                ))}
              </div>
            </div>

            {/* Footer — pinned to very bottom of screen */}
            <p className="id-footer">
              © {new Date().getFullYear()} Cadence &nbsp;·&nbsp;{" "}
              <a
                className="id-footer-brand"
                href="https://instagram.com/naduka"
                target="_blank"
                rel="noopener noreferrer"
              >NadUka, LLC</a>
            </p>
          </div>
        )}

        {/* ══════════════════════════════════════════
            1 — CONNECT (phase 0: library selection)
            ══════════════════════════════════════════ */}
        {step === 1 && connectPhase === 0 && (
          <div className="screen screen-import">
            <div className="screen-head">
              {localDetected.length === 2 ? (
                <>
                  <h2>Choose Your Library</h2>
                  <p>Both rekordbox and Serato were found. Pick the one you want Cadence to work with.</p>
                </>
              ) : localDetected.length === 1 ? (
                <>
                  <h2>Connect Your Library</h2>
                  <p>
                    Your {localDetected[0].type === "rekordbox" ? "rekordbox" : "Serato DJ"} library was found automatically.
                    Select it to continue, or choose a different source.
                  </p>
                </>
              ) : permDenied ? (
                <>
                  <h2>Connect Your Library</h2>
                  <p>Grant access so Cadence can find your DJ libraries automatically.</p>
                </>
              ) : (
                <>
                  <h2>Connect Your Library</h2>
                  <p>No library was found automatically. Choose a source to browse for it, or start fresh.</p>
                </>
              )}
            </div>

            <div className="import-list">

              {/* ── Scanning state ── */}
              {grantingAccess && (
                <div className="import-scanning">
                  <div className="import-scan-ring"/>
                  <p className="import-scan-label">Searching for libraries…</p>
                  <p className="import-scan-sub">This only takes a moment</p>
                </div>
              )}

              {/* ── rekordbox card ── */}
              {!grantingAccess && (() => {
                const d            = localDetected.find(x => x.type === "rekordbox");
                const on           = prefs.importSource === "rekordbox";
                const manuallyFound = on && prefs.importPath && !prefs.importPath.startsWith("browse:") && !d;
                const notInstalled  = accessGrantedOnce && localDetected.length > 0 && !d;
                const locked        = permDenied || notInstalled;
                const dimmed        = !d && !manuallyFound && !locked;
                return (
                  <div
                    className={`import-card ${on ? "import-on" : ""} ${dimmed ? "import-card-dimmed" : ""} ${manuallyFound ? "import-card-lit" : ""} ${locked ? "import-locked" : ""}`}
                    onClick={() => locked ? undefined : setPrefs(p => ({
                      ...p,
                      importSource: on ? "none" : "rekordbox",
                      importPath:   on ? undefined : (d?.path ?? "browse:rekordbox"),
                    }))}
                    role="radio" aria-checked={on} aria-disabled={locked}>
                    <div className="import-icon-wrap icon-rekordbox">
                      <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                        <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="2"/>
                        <circle cx="10" cy="10" r="3" fill="currentColor"/>
                        <circle cx="10" cy="10" r="1" fill="var(--bg-card)"/>
                      </svg>
                    </div>
                    <div className="import-body">
                      <div className="import-row-title">
                        <span className="import-source-name">rekordbox</span>
                        {d            ? <span className="import-auto-tag">Auto-detected</span>
                         : manuallyFound ? <span className="import-auto-tag import-manual-tag">Located</span>
                         : notInstalled  ? <span className="import-notfound-tag">Not installed</span>
                         :                 <span className="import-notfound-tag">Not found</span>}
                        {on && <span className="import-badge">✓ Selected</span>}
                      </div>
                      {/* Always render two lines for consistent card height */}
                      <div className="import-path-line">
                        {d ? `${d.trackCount.toLocaleString()} tracks found`
                          : manuallyFound ? prefs.importPath!.split("/").pop()
                          : "\u00A0"}
                      </div>
                      <div className="import-meta-line">
                        {d || manuallyFound
                          ? "BPM, key, beatgrids & hot cues preserved"
                          : notInstalled ? "rekordbox was not found on this Mac"
                          : "Not installed? Import a library file below"}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* ── Serato card ── */}
              {!grantingAccess && (() => {
                const d            = localDetected.find(x => x.type === "serato");
                const on           = prefs.importSource === "serato";
                const manuallyFound = on && prefs.importPath && !prefs.importPath.startsWith("browse:") && !d;
                const notInstalled  = accessGrantedOnce && localDetected.length > 0 && !d;
                const locked        = permDenied || notInstalled;
                const dimmed        = !d && !manuallyFound && !locked;
                return (
                  <div
                    className={`import-card ${on ? "import-on" : ""} ${dimmed ? "import-card-dimmed" : ""} ${manuallyFound ? "import-card-lit" : ""} ${locked ? "import-locked" : ""}`}
                    onClick={() => locked ? undefined : setPrefs(p => ({
                      ...p,
                      importSource: on ? "none" : "serato",
                      importPath:   on ? undefined : (d?.path ?? "browse:serato"),
                    }))}
                    role="radio" aria-checked={on} aria-disabled={locked}>
                    <div className="import-icon-wrap icon-serato">
                      <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                        <path d="M5 10 Q5 5 10 5 Q13 5 15 8 L13 8 Q11.5 6.5 10 6.5 Q7 6.5 7 10 Z" fill="currentColor"/>
                        <polygon points="3,7.5 5,3.5 7,9.5" fill="currentColor"/>
                        <path d="M15 10 Q15 15 10 15 Q7 15 5 12 L7 12 Q8.5 13.5 10 13.5 Q13 13.5 13 10 Z" fill="currentColor"/>
                        <polygon points="17,12.5 15,16.5 13,10.5" fill="currentColor"/>
                      </svg>
                    </div>
                    <div className="import-body">
                      <div className="import-row-title">
                        <span className="import-source-name">Serato DJ</span>
                        {d            ? <span className="import-auto-tag">Auto-detected</span>
                         : manuallyFound ? <span className="import-auto-tag import-manual-tag">Located</span>
                         : notInstalled  ? <span className="import-notfound-tag">Not installed</span>
                         :                 <span className="import-notfound-tag">Not found</span>}
                        {on && <span className="import-badge">✓ Selected</span>}
                      </div>
                      {/* Always render two lines for consistent card height */}
                      <div className="import-path-line">
                        {d ? `${d.trackCount.toLocaleString()} tracks found`
                          : manuallyFound ? prefs.importPath!.split("/").pop()
                          : "\u00A0"}
                      </div>
                      <div className="import-meta-line">
                        {d || manuallyFound
                          ? "Crates, BPM, key & beatgrid analysis preserved"
                          : notInstalled ? "Serato was not found on this Mac"
                          : "Not installed? Import a library file below"}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* ── Import specific library — locked when denied ── */}
              {!permDenied && !grantingAccess && (
                <div
                  className="import-card import-card-browse"
                  onClick={async () => {
                    try {
                      const { invoke } = await import("@tauri-apps/api/core");
                      // Filter to rekordbox XML and Serato database files only
                      const filePath = await invoke<string | null>("pick_library_file", {
                        filters: [
                          { name: "DJ Library Files", extensions: ["xml", "nml", "m3u", "db", "sqlite"] }
                        ]
                      });
                      if (filePath) {
                        const src = filePath.toLowerCase().includes("serato") ? "serato" : "rekordbox";
                        setPrefs(p => ({ ...p, importSource: src, importPath: filePath }));
                      }
                    } catch {}
                  }}
                  role="button">
                  <div className="import-icon-wrap icon-browse">
                    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 6a2 2 0 012-2h3l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2V6z"/>
                      <path d="M10 9v4M8 11h4"/>
                    </svg>
                  </div>
                  <div className="import-body">
                    <div className="import-row-title">
                      <span className="import-source-name">Import a specific library</span>
                      <span className="import-notfound-tag">Browse your Mac</span>
                    </div>
                    <div className="import-meta-line">Point to a rekordbox XML or Serato database file directly</div>
                  </div>
                </div>
              )}

              {/* ── Divider — hidden when scanning ── */}
              {!grantingAccess && (
                <div className="import-divider"><span>or</span></div>
              )}

              {/* ── Start fresh — always visible unless scanning ── */}
              {!grantingAccess && (
                <div
                  className={`import-card import-card-fresh ${prefs.importSource === "none" ? "import-on import-fresh-on" : ""}`}
                  onClick={() => {
                    if (permDenied) {
                      // Re-prompt for access; if granted, top options become available
                      // If they dismiss again, we stay in Start Fresh mode
                      handleGrantAccess();
                    }
                    setPrefs(p => ({ ...p, importSource: "none", importPath: undefined }));
                  }}
                  role="radio" aria-checked={prefs.importSource === "none"}>
                  <div className="import-icon-wrap icon-fresh">
                    <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                      <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.5"/>
                      <path d="M7 10h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                    </svg>
                  </div>
                  <div className="import-body">
                    <div className="import-row-title">
                      <span className="import-source-name">Start fresh</span>
                      {prefs.importSource === "none" && <span className="import-badge import-badge-fresh">✓ Selected</span>}
                    </div>
                    <div className="import-meta-line">Add tracks manually · Import a library any time later</div>
                  </div>
                </div>
              )}

              {/* ── Grant Access strip — shown when permissions skipped ── */}
              {permDenied && !grantingAccess && (
                <div className="import-grant-strip">
                  <div className="import-grant-icon">
                    <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                      <path d="M6 8.5V6a3 3 0 016 0v2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                      <rect x="4" y="8.5" width="10" height="7" rx="2" fill="currentColor" opacity="0.3" stroke="currentColor" strokeWidth="1.2"/>
                      <circle cx="9" cy="12" r="1.2" fill="currentColor"/>
                    </svg>
                  </div>
                  <div className="import-grant-body">
                    <span className="import-grant-label">Grant access to find your libraries</span>
                    <span className="import-grant-hint">Unlock rekordbox and Serato detection</span>
                  </div>
                  <button
                    className="import-grant-btn"
                    onClick={handleGrantAccess}
                  >
                    Grant Access
                  </button>
                </div>
              )}

            </div>
            <p className="import-legal">
              Your files are never moved or modified without your explicit approval.
            </p>
          </div>
        )}

        {/* ══════════════════════════════════════════
            1b — LIBRARY LOCATION (Start Fresh only)
            connectPhase === 1 when importSource === "none"
            ══════════════════════════════════════════ */}
        {step === 1 && connectPhase === 1 && (
          <div className="screen screen-location">
            <div className="screen-head">
              <h2>Where Should We Save Your Library?</h2>
              <p>
                Cadence stores your entire music library — tracks, playlists, tags, and analysis — in a single
                lightweight database file. Your music files stay exactly where they are.
              </p>
            </div>

            {/* ── Path card ── */}
            <div className="loc-card">
              <div className="loc-icon-wrap">
                <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <ellipse cx="11" cy="6" rx="8" ry="3"/>
                  <path d="M3 6v5c0 1.66 3.58 3 8 3s8-1.34 8-3V6"/>
                  <path d="M3 11v5c0 1.66 3.58 3 8 3s8-1.34 8-3v-5"/>
                </svg>
              </div>
              <div className="loc-body">
                <div className="loc-label">Library file</div>
                <div className="loc-path">{prefs.libraryLocation ?? DEFAULT_LIBRARY_PATH}</div>
                <div className="loc-format">SQLite · cadence format · typically &lt; 50 MB</div>
              </div>
              <button className="loc-browse-btn" onClick={handleBrowseLocation}>
                Browse
              </button>
            </div>

            {/* ── Info rows ── */}
            <div className="loc-info">
              {[
                "Your music files are never moved or copied — only metadata lives here.",
                "The file is easy to back up, export, or move to another Mac.",
                "You can change this location any time in Preferences.",
                "Missing artist? Cadence can identify tracks by audio fingerprint and suggest names for you to approve.",
              ].map((txt, i) => (
                <div key={i} className="loc-info-row">
                  <div className="loc-dot"/>
                  <span className="loc-info-text">{txt}</span>
                </div>
              ))}
            </div>

            {/* Reset link when path differs from default */}
            {prefs.libraryLocation !== DEFAULT_LIBRARY_PATH && (
              <button
                className="loc-reset-btn"
                onClick={() => setPrefs(p => ({ ...p, libraryLocation: DEFAULT_LIBRARY_PATH }))}>
                Reset to default location
              </button>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════
            2 — KEY FORMAT
            ══════════════════════════════════════════ */}
        {step === 2 && (
          <div className="screen screen-choice">
            <div className="screen-head">
              <h2>Key Format</h2>
              <p>Choose how musical keys display throughout your entire library.</p>
            </div>
            <div className="choices choices-row">
              {([
                {
                  v: "camelot",
                  l: "Camelot",
                  d: "The DJ standard, used by most DJs worldwide.",
                },
                {
                  v: "both",
                  l: "Both",
                  d: "Camelot and musical notation side by side, one column each.",
                  recommended: true,
                },
                {
                  v: "musical",
                  l: "Musical",
                  d: "Traditional music theory notation.",
                },
              ] as { v: UserPreferences["exportFormat"]; l: string; d: string; recommended?: boolean }[]).map(o => (
                <div key={o.v}
                  className={`choice choice-tall choice-key ${prefs.exportFormat === o.v ? "choice-on" : ""}`}
                  onClick={() => setPrefs(p => ({ ...p, exportFormat: o.v }))}
                  role="radio" aria-checked={prefs.exportFormat === o.v}>

                  {/* Badge slot — always rendered to keep layout identical across all cards */}
                  <div className={`choice-recommended ${o.recommended ? "choice-recommended-on" : ""}`}>
                    Recommended
                  </div>

                  {/* ── Mini track-column preview ── */}
                  <div className={`key-col-preview ${o.v === "both" ? "kcp-both" : ""}`}>
                    {o.v === "both" ? (
                      <>
                        <div className="kcp-col">
                          <div className="kcp-header">Key (C)</div>
                          {KEY_EX.map((k, i) => (
                            <div key={i} className="kcp-cell" style={{ color: camelotColor(k.camelot), opacity: 1 - i * 0.14 }}>
                              {k.camelot}
                            </div>
                          ))}
                        </div>
                        <div className="kcp-divider-v"/>
                        <div className="kcp-col">
                          <div className="kcp-header">Key (M)</div>
                          {KEY_EX.map((k, i) => (
                            <div key={i} className="kcp-cell" style={{ color: camelotColor(k.camelot), opacity: 1 - i * 0.14 }}>
                              {k.musical}
                            </div>
                          ))}
                        </div>
                      </>
                    ) : (
                      <div className="kcp-col kcp-col-single">
                        <div className="kcp-header">Key</div>
                        {KEY_EX.map((k, i) => (
                          <div key={i} className="kcp-cell" style={{ color: camelotColor(k.camelot), opacity: 1 - i * 0.14 }}>
                            {o.v === "camelot" ? k.camelot : k.musical}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="kcp-spacer" />
                  <div className="choice-label">{o.l}</div>
                  <div className="choice-desc">{o.d}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════
            3 — TOP FEATURES
            ══════════════════════════════════════════ */}
        {step === 3 && (
          <div className="screen screen-features">
            <div className="screen-head" style={{ position: "relative" }}>
              <h2>What Matters Most?</h2>
              <p>Pick up to 3. Cadence will tailor your experience around what you use most.</p>
              {/* Skip — top-right corner, far from nav buttons */}
              <button
                className="feature-skip-link feature-skip-corner"
                onClick={() => { setPrefs(p => ({ ...p, topFeatures: [] })); go(step + 1); }}
              >
                Skip
              </button>
            </div>
            <div className="feature-grid">
              {TOP_FEATURES.map(f => {
                const on = prefs.topFeatures.includes(f.id);
                const maxed = prefs.topFeatures.length >= 3 && !on;
                return (
                  <div
                    key={f.id}
                    className={`feature-card ${on ? "feature-on" : ""} ${maxed ? "feature-maxed" : ""}`}
                    onClick={() => {
                      if (maxed) return;
                      setPrefs(p => ({
                        ...p,
                        topFeatures: on
                          ? p.topFeatures.filter(x => x !== f.id)
                          : [...p.topFeatures, f.id],
                      }));
                    }}
                    role="checkbox" aria-checked={on}
                    style={{ "--feature-color": f.color, "--feature-bg": f.bg } as React.CSSProperties}>
                    <div className="feature-icon" style={{ color: f.color, background: f.bg }}>
                      {f.icon}
                    </div>
                    <div className="feature-label">{f.label}</div>
                    <div className="feature-sub">{f.sub}</div>
                    {on && (
                      <div className="feature-check-badge">
                        <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                          <path d="M1.5 5l2.5 2.5 4.5-4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="feature-skip-note">
              {prefs.topFeatures.length > 0 && `${prefs.topFeatures.length} of 3 selected`}
            </p>
          </div>
        )}

        {/* ══════════════════════════════════════════
            4 — APPEARANCE
            ══════════════════════════════════════════ */}
        {step === 4 && (
          <div className="screen screen-choice">
            <div className="screen-head">
              <h2>Appearance</h2>
              <p>Follows your macOS system setting and transitions smoothly whenever it changes.</p>
            </div>
            <div className="choices choices-row">
              {([
                { v: "auto",  l: "Auto",  d: "Follows your macOS setting"     },
                { v: "dark",  l: "Dark",  d: "Great for late-night sessions"   },
                { v: "light", l: "Light", d: "Cleaner in bright environments"  },
              ] as { v: UserPreferences["theme"]; l: string; d: string }[]).map(o => {
                const on = prefs.theme === o.v;
                const previewDark = o.v === "dark"
                  || (o.v === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
                return (
                  <div key={o.v}
                    className={`choice choice-tall ${on ? "choice-on" : ""}`}
                    onClick={() => { const n = { ...prefs, theme: o.v }; setPrefs(n); applyTheme(n); }}
                    role="radio" aria-checked={on}>
                    <div className={`theme-preview ${previewDark ? "tp-dark" : "tp-light"}`}>
                      <div className="tp-toolbar">
                        <div className="tp-traffic"><span/><span/><span/></div>
                        <div className="tp-search"/>
                      </div>
                      <div className="tp-body">
                        <div className="tp-sidebar">
                          {[80,60,72,55,68].map((w,i) => (
                            <div key={i} className="tp-sidebar-row">
                              <div className="tp-sidebar-bar" style={{ width: `${w}%`, opacity: 1 - i * 0.18 }}/>
                            </div>
                          ))}
                        </div>
                        <div className="tp-tracks">
                          {[0,1,2,3].map(i => (
                            <div key={i} className="tp-track-row" style={{ opacity: 1 - i * 0.22 }}>
                              <div className="tp-td tp-td-title"/>
                              <div className="tp-td tp-td-bpm"/>
                              <div className="tp-td tp-td-key"/>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="choice-label">{o.l}</div>
                    <div className="choice-desc">{o.d}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════
            5 — DENSITY
            ══════════════════════════════════════════ */}
        {step === 5 && (() => {
          const DENSITY_OPTS = [
            { v: "compact"     as UserPreferences["trackDensity"], l: "Compact", d: "More tracks visible, tighter rows",  h: 28, recommended: false },
            { v: "comfortable" as UserPreferences["trackDensity"], l: "Regular", d: "Comfortable reading",                h: 36, recommended: true  },
            { v: "spacious"    as UserPreferences["trackDensity"], l: "Large",   d: "Larger text, more breathing room",   h: 48, recommended: false },
          ];
          const active = DENSITY_OPTS.find(o => o.v === prefs.trackDensity) ?? DENSITY_OPTS[1];
          // Prefer real imported tracks, fall back to built-in samples
          const previewTracks = (sampleTracks && sampleTracks.length >= 4) ? sampleTracks.slice(0, 7) : PREV_TRACKS;
          const usingRealTracks = sampleTracks && sampleTracks.length >= 4;
          const sourceLabel = usingRealTracks
            ? (prefs.importSource === "serato" ? "From your Serato library" : "From your rekordbox library")
            : null;
          return (
            <div className="screen screen-density">
              <div className="screen-head">
                <h2>Display Size</h2>
                <p>Choose how much space each track takes up. Adjust any time in Preferences.</p>
              </div>

              {/* ── Pill tab bar ── */}
              <div className="density-tabs" role="radiogroup">
                {DENSITY_OPTS.map(o => (
                  <button
                    key={o.v}
                    className={`density-tab density-tab-${o.v === "comfortable" ? "regular" : o.v} ${prefs.trackDensity === o.v ? "density-tab-on" : ""}`}
                    onClick={() => { const n = { ...prefs, trackDensity: o.v }; setPrefs(n); applyTheme(n); }}
                    role="radio" aria-checked={prefs.trackDensity === o.v}
                  >
                    {o.l}
                  </button>
                ))}
              </div>

              {/* ── Recommended badge — animates in/out smoothly ── */}
              <div className={`density-badge-row${active.recommended ? " badge-visible" : ""}`}>
                <span className="density-recommended-badge">Recommended</span>
              </div>

              {/* ── Single live preview ── */}
              <DensityPreview
                tracks={previewTracks}
                rowH={active.h}
                keyFormat={prefs.exportFormat}
                sourceLabel={sourceLabel}
              />

              {/* ── Description ── */}
              <p className="density-desc">{active.d}</p>
            </div>
          );
        })()}

        {/* ══════════════════════════════════════════
            6 — READY
            ══════════════════════════════════════════ */}
        {step === 6 && (
          <div className="screen screen-ready">
            <div className="ready-icon">
              <svg width="52" height="52" viewBox="0 0 52 52" fill="none">
                <circle cx="26" cy="26" r="22" stroke="var(--blue)" strokeWidth="2"/>
                <path d="M16 26 L22 32 L36 18"
                  stroke="var(--blue)" strokeWidth="2.5"
                  strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
            <h2 className="ready-title">You're All Set.</h2>
            <p className="ready-sub">Here's what happens when you open Cadence:</p>

            <div className="ready-list">
              {prefs.importPath && (
                <div className="ready-item">
                  <div className="ri-dot ri-dot-blue"/>
                  <div className="ri-text">
                    <strong>
                      {prefs.importSource === "rekordbox" ? "rekordbox" : "Serato DJ"} library imported
                    </strong>
                    <span>
                      {" — "}
                      {detected.find(d => d.path === prefs.importPath)?.trackCount.toLocaleString()}
                      {" tracks, playlists and metadata preserved"}
                    </span>
                  </div>
                </div>
              )}
              <div className="ready-item">
                <div className="ri-dot ri-dot-blue"/>
                <div className="ri-text">
                  <strong>Library health scan starts immediately</strong>
                  <span> — duplicates, missing files, quality issues surfaced automatically</span>
                </div>
              </div>
              <div className="ready-item">
                <div className="ri-dot ri-dot-blue"/>
                <div className="ri-text">
                  <strong>
                    Keys shown as {
                      prefs.exportFormat === "camelot" ? "Camelot" :
                      prefs.exportFormat === "musical"  ? "Musical notation" :
                      "Camelot & Musical"
                    }
                  </strong>
                  <span> — across your entire track list</span>
                </div>
              </div>
              <div className="ready-item">
                <div className="ri-dot"/>
                <div className="ri-text">
                  <strong>Analysis runs on demand only</strong>
                  <span> — BPM, key, beatgrid, and quality when you ask for it</span>
                </div>
              </div>
              <div className="ready-item">
                <div className="ri-dot"/>
                <div className="ri-text">
                  <strong>Nothing modified automatically</strong>
                  <span> — every change is explicit, reversible, and confirmed by you</span>
                </div>
              </div>
            </div>
          </div>
        )}

      </div>{/* end ob-slide */}

      {/* ── Chrome — hidden on step 0 (has its own CTA area) ── */}
      {step > 0 && (
        <div className={`ob-chrome${chromeRising ? " chrome-rising" : ""}`}>
          <div className="ob-dots" role="tablist">
            {Array.from({ length: TOTAL }).map((_, i) => (
              <div key={i}
                className={`ob-dot ${i === step ? "dot-on" : i < step ? "dot-done" : ""}`}
                role="tab" aria-selected={i === step}/>
            ))}
          </div>
          <div className="ob-btns">
            {step > 0 && (
              <button className="btn-back" onClick={handleBack}>Back</button>
            )}
            <button
              className={`btn-cta${(step === 1 && !out && !chromeRising) ? " btn-entering" : ""}${btnShimmer ? " btn-shimmer" : ""}`}
              onClick={handleContinue}
              autoFocus>
              {isLast
                ? "Open Cadence"
                : step === 1 && connectPhase === 1
                  ? "Set Location & Continue"
                : step === 1 && connectPhase === 0 && prefs.importSource !== "none"
                  ? "Import & Continue"
                : "Continue"}
            </button>
          </div>
        </div>
      )}

      {/* Drag region — last in DOM so it is painted on top, z-index 9999 */}
      <div className="ob-drag-region" ref={root} />
    </div>
  );
}
