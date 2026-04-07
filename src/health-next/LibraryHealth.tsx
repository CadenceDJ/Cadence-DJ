import { useState, useEffect, useRef, useCallback } from "react";
import type { HealthCounts, ScanState, ActiveView } from "../AppShell";
import TurntableVinyl from "../components/TurntableVinyl";
import "./LibraryHealth.css";

const hexToRgb = (hex: string) => {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `${r},${g},${b}`;
};

/* ── Props ── */
interface Props {
  counts: HealthCounts;
  scan: ScanState;
  onStartScan: () => void;
  onNavigate: (view: ActiveView) => void;
}

/* ── Module definitions ── */
interface Module {
  key: keyof HealthCounts;
  label: string;
  desc: string;
  icon: string;
  color: string;
  view: ActiveView;
  scanLabel: string;
  resultFn: (count: number) => string;
  action: string;
}

const MODULES: Module[] = [
  {
    key: "missingFiles", label: "Missing Files", desc: "Find tracks with broken or moved file paths",
    icon: "\u26A0", color: "#ef4444",
    view: "health-missing-files", scanLabel: "Checking file references...",
    action: "Locate Files",
    resultFn: (n) => n > 0 ? `${n.toLocaleString()} unresolved` : "All files found",
  },
  {
    key: "duplicates", label: "Duplicates", desc: "Detect duplicate tracks across your libraries",
    icon: "\u29C9", color: "var(--accent-orange)",
    view: "health-duplicates", scanLabel: "Comparing track groups...",
    action: "Clean Up",
    resultFn: (n) => n > 0 ? `${n.toLocaleString()} duplicate groups` : "No duplicates",
  },
  {
    key: "quality", label: "Low Quality", desc: "Flag tracks below your bitrate threshold",
    icon: "\u25BD", color: "var(--accent-pink)",
    view: "health-quality", scanLabel: "Evaluating audio quality...",
    action: "Review",
    resultFn: (n) => n > 0 ? `${n.toLocaleString()} below threshold` : "All tracks pass",
  },
  {
    key: "missingTags", label: "Missing Tags", desc: "Find tracks with incomplete metadata",
    icon: "\u2298", color: "var(--accent-purple)",
    view: "health-missing-tags", scanLabel: "Scanning metadata fields...",
    action: "Fix Tags",
    resultFn: (n) => n > 0 ? `${n.toLocaleString()} need metadata` : "All tagged",
  },
  {
    key: "orphans", label: "Stale Tracks", desc: "Tracks with zero software plays — CDJ/XDJ plays not counted",
    icon: "\u29D6", color: "#00d4ff",
    view: "health-orphans", scanLabel: "Checking for unplayed tracks...",
    action: "Review",
    resultFn: (n) => n > 0 ? `${n.toLocaleString()} unplayed` : "All tracks played",
  },
  {
    key: "metadata", label: "Sync Conflicts", desc: "Compare metadata between rekordbox and Serato",
    icon: "⇄", color: "var(--accent-orchid)",
    view: "health-metadata", scanLabel: "Checking sync conflicts...",
    action: "Review",
    resultFn: (n) => n > 0 ? `${n.toLocaleString()} conflicts` : "Libraries in sync",
  },
];

/* Each module maps to an equal slice of scan.progress (0-100) */
const MODULE_SLICE = 100 / MODULES.length;

const FINALE_DELAY_MS = 1500;

/* ── Beat Grid SVG icon ── */
function BeatGridIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      {/* timing grid lines */}
      <rect x="3" y="3" width="1.5" height="14" rx="0.75" fill="currentColor" opacity="0.35" />
      <rect x="8.25" y="3" width="1.5" height="14" rx="0.75" fill="currentColor" opacity="0.35" />
      <rect x="13.5" y="3" width="1.5" height="14" rx="0.75" fill="currentColor" opacity="0.35" />
      {/* beat markers — aligned hits */}
      <rect x="2" y="6" width="3.5" height="2.5" rx="1" fill="currentColor" />
      <rect x="7.25" y="9" width="3.5" height="2.5" rx="1" fill="currentColor" />
      <rect x="12.5" y="5" width="3.5" height="2.5" rx="1" fill="currentColor" />
      <rect x="12.5" y="12" width="3.5" height="2.5" rx="1" fill="currentColor" />
    </svg>
  );
}

function ModuleIcon({ icon, size = 16 }: { icon: string; size?: number }) {
  if (icon === "beatgrid") return <BeatGridIcon size={size} />;
  return <>{icon}</>;
}

export default function LibraryHealth({ counts, scan, onStartScan, onNavigate }: Props) {
  /* ── Raw scan state ── */
  const rawDone = scan.status === "done";
  const rawRunning = scan.status === "running";

  /* ── Choreography driven by smoothed progress ── */
  const [choreoStarted, setChoreoStarted] = useState(false);
  const [showStopConfirm, setShowStopConfirm] = useState(false);

  // Smoothed visual progress — chases scan.progress with easing so each
  // module gets visible fill time even when the backend jumps quickly.
  // MIN_MODULE_MS ensures each module's bar takes at least this long to fill.
  const MIN_MODULE_MS = 2500;
  const [visualProgress, setVisualProgress] = useState(0);
  const rafRef = useRef(0);
  const visualRef = useRef(0);       // current smoothed value (avoids stale closure)
  const targetRef = useRef(0);       // where we're chasing to
  const lastFrameRef = useRef(0);

  // Update target whenever real progress changes
  useEffect(() => {
    targetRef.current = scan.progress;
  }, [scan.progress]);

  // rAF loop: smoothly chase target with speed limit
  useEffect(() => {
    if (!choreoStarted) return;

    // Max speed: we can cross one full module slice in MIN_MODULE_MS
    const maxPerMs = MODULE_SLICE / MIN_MODULE_MS;

    const tick = (now: number) => {
      const dt = lastFrameRef.current ? now - lastFrameRef.current : 16;
      lastFrameRef.current = now;
      const target = targetRef.current;
      const current = visualRef.current;

      if (current < target) {
        // Move toward target, capped at max speed
        const maxStep = maxPerMs * dt;
        // Gentle ease-out — never exceeds 2x the speed limit
        const gap = target - current;
        const easeStep = gap * 0.03;  // 3% of remaining gap per frame
        const step = Math.min(maxStep * 2, Math.max(maxStep, easeStep));
        const next = Math.min(target, current + step);
        visualRef.current = next;
        setVisualProgress(next);
      } else if (current < 100 || target < 100) {
        // At target but not done — keep ticking
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    lastFrameRef.current = 0;
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [choreoStarted]);

  // Derive active module index + per-card progress from smoothed progress
  const activeIdx = choreoStarted
    ? Math.min(Math.floor(visualProgress / MODULE_SLICE), MODULES.length - 1)
    : -1;
  const cardProgress = choreoStarted
    ? Math.min(100, Math.round(((visualProgress - activeIdx * MODULE_SLICE) / MODULE_SLICE) * 100))
    : 0;

  // Start choreography when scan begins
  const prevStatus = useRef(scan.status);
  useEffect(() => {
    if (rawRunning && prevStatus.current !== "running") {
      visualRef.current = 0;
      targetRef.current = 0;
      setVisualProgress(0);
      setChoreoStarted(true);
    }
    prevStatus.current = scan.status;
  }, [scan.status]);

  // Finale: when scan is done AND visual has caught up, navigate to overview
  useEffect(() => {
    if (rawDone && choreoStarted && visualProgress >= 99.5) {
      const t = setTimeout(() => {
        onNavigate("health-overview");
      }, FINALE_DELAY_MS);
      return () => clearTimeout(t);
    }
  }, [rawDone, choreoStarted, visualProgress, onNavigate]);

  // Reset on new scan
  useEffect(() => {
    if (scan.status === "idle") {
      setChoreoStarted(false);
      visualRef.current = 0;
      setVisualProgress(0);
    }
  }, [scan.status]);

  /* ── Force-stop: skip choreography and navigate to overview ── */
  const handleConfirmStop = useCallback(() => {
    setShowStopConfirm(false);
    cancelAnimationFrame(rafRef.current);
    setChoreoStarted(false);
    onNavigate("health-overview");
  }, [onNavigate]);

  /* ── Visual phase ── */
  const phase: "idle" | "scanning" =
    choreoStarted ? "scanning" : "idle";

  /* ── Overall progress — from smoothed value ── */
  const overallPct = Math.min(100, Math.round(visualProgress));


  return (
    <div className="th">
      <div className="th-bg" />

      <div className="th-well">
        <div className="th-body">

          {/* ═══ IDLE ═══ */}
          {phase === "idle" && (
            <div className="th-idle">
              <div className="th-hero">
                <div className="th-hero-icon">
                  <svg width="32" height="20" viewBox="0 0 56 32" fill="none">
                    <defs>
                      <linearGradient id="th-ig" x1="0" y1="0" x2="56" y2="32" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor="#E8A93E"/>
                        <stop offset="50%" stopColor="#D85C74"/>
                        <stop offset="100%" stopColor="#6656B2"/>
                      </linearGradient>
                    </defs>
                    <polyline points="0,16 13,16 18,4 23,28 28,12 33,20 38,16 56,16"
                      stroke="url(#th-ig)" strokeWidth="2.5" fill="none"
                      strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </div>
                <h1 className="th-hero-title">Library Health</h1>
                <p className="th-hero-desc">
                  Run a full diagnostic across every track in your collection.
                  Six checks, one scan, zero guesswork.
                </p>
                <button className="th-cta" onClick={onStartScan}>
                  Analyze Library
                </button>
              </div>

              <div className="th-grid">
                {MODULES.map((m) => (
                  <div key={m.key} className="th-card th-card--muted" style={{ "--cc": m.color, "--cc-rgb": hexToRgb(m.color) } as React.CSSProperties}>
                    <div className="th-card-head">
                      <div className="th-card-icon"><ModuleIcon icon={m.icon} /></div>
                      <span className="th-card-label">{m.label}</span>
                    </div>
                    <span className="th-card-desc">{m.desc}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ═══ SCANNING ═══ */}
          {phase === "scanning" && (
            <div className="th-scanning">
              <TurntableVinyl className="th-vinyl-wrap th-vinyl-wrap--scan" />

              {/* Active hero card — always at top, full width */}
              {activeIdx >= 0 && activeIdx < MODULES.length && (
                <div
                  className="th-scan-hero"
                  style={{ "--cc": MODULES[activeIdx].color, "--cc-rgb": hexToRgb(MODULES[activeIdx].color) } as React.CSSProperties}
                  key={`scan-hero-${activeIdx}`}
                >
                  <div className="th-scan-hero-head">
                    <div className="th-scan-hero-icon"><ModuleIcon icon={MODULES[activeIdx].icon} size={20} /></div>
                    <div className="th-scan-hero-info">
                      <span className="th-scan-hero-label">{MODULES[activeIdx].label}</span>
                      <span className="th-scan-hero-sublabel">{MODULES[activeIdx].scanLabel}</span>
                    </div>
                    <span className="th-scan-hero-pct">{Math.round(cardProgress)}%</span>
                  </div>
                  <div className="th-scan-bar-track">
                    <div
                      className="th-scan-bar-fill"
                      style={{ width: `${cardProgress}%`, background: MODULES[activeIdx].color } as React.CSSProperties}
                    />
                  </div>
                </div>
              )}

              {/* Overall progress */}
              <div className="th-scan-overall">
                <span className="th-scan-overall-label">Overall Progress</span>
                <div className="th-scan-overall-bar">
                  <div className="th-scan-overall-fill" style={{ transform: `scaleX(${overallPct / 100})` }} />
                </div>
                <span className="th-scan-overall-pct">{overallPct}%</span>
              </div>

              {/* Module grid — all 6 always visible */}
              <div className="th-scan-modules">
                {MODULES.map((m, i) => {
                  const isDone = i < activeIdx || (i === activeIdx && cardProgress >= 100);
                  const isActive = i === activeIdx && cardProgress < 100;
                  const isWaiting = i > activeIdx;
                  const count = counts[m.key];

                  return (
                    <div
                      key={m.key}
                      className={`th-scard${isDone ? " th-scard--done" : ""}${isActive ? " th-scard--active" : ""}${isWaiting ? " th-scard--waiting" : ""}`}
                      style={{ "--cc": m.color, "--cc-rgb": hexToRgb(m.color) } as React.CSSProperties}
                    >
                      <div className="th-scard-icon">
                        {isDone ? "\u2713" : <ModuleIcon icon={m.icon} />}
                      </div>
                      <div className="th-scard-text">
                        <span className="th-scard-label">{m.label}</span>
                        {isActive && (
                          <span className="th-scard-scanning">Scanning...</span>
                        )}
                        {isDone && (
                          <span className="th-scard-result">{m.resultFn(count)}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <button className="th-stop" onClick={() => setShowStopConfirm(true)}>
                Stop
              </button>

              {showStopConfirm && (
                <div className="th-stop-overlay" onClick={() => setShowStopConfirm(false)}>
                  <div className="th-stop-modal" onClick={e => e.stopPropagation()}>
                    <div className="th-stop-modal-title">Stop scan?</div>
                    <div className="th-stop-modal-desc">
                      Results will show what was found so far. You can re-scan anytime.
                    </div>
                    <div className="th-stop-modal-actions">
                      <button className="th-stop-modal-cancel" onClick={() => setShowStopConfirm(false)}>
                        Continue Scanning
                      </button>
                      <button className="th-stop-modal-confirm" onClick={handleConfirmStop}>
                        Stop Scan
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}


        </div>
      </div>
    </div>
  );
}
