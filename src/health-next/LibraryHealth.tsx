import { useState, useEffect, useRef, useCallback } from "react";
import type { HealthCounts, ScanState, ActiveView } from "../AppShell";
import "./LibraryHealth.css";

/* ── Props ── */
interface Props {
  onBack: () => void;
  totalTracks: number;
  counts: HealthCounts;
  scan: ScanState;
  onStartScan: () => void;
  onNavigate: (view: ActiveView) => void;
}

/* ── Module definitions ── */
interface Module {
  key: keyof HealthCounts;
  label: string;
  icon: string;
  color: string;
  view: ActiveView;
  scanLabel: string;        // shown while scanning
  durationMs: number;       // weighted timing
  resultFn: (count: number) => string;  // completed summary
  action: string;
}

const MODULES: Module[] = [
  {
    key: "missingFiles", label: "Missing Files", icon: "\u26A0", color: "#ef4444",
    view: "health-missing-files", scanLabel: "Checking file references...",
    durationMs: 10000, action: "Locate Files",
    resultFn: (n) => n > 0 ? `${n.toLocaleString()} unresolved` : "All files found",
  },
  {
    key: "duplicates", label: "Duplicates", icon: "\u29C9", color: "#E8A93E",
    view: "health-duplicates", scanLabel: "Comparing track groups...",
    durationMs: 10000, action: "Clean Up",
    resultFn: (n) => n > 0 ? `${n.toLocaleString()} duplicate groups` : "No duplicates",
  },
  {
    key: "quality", label: "Low Quality", icon: "\u25BD", color: "#D85C74",
    view: "health-quality", scanLabel: "Evaluating audio quality...",
    durationMs: 10000, action: "Review",
    resultFn: (n) => n > 0 ? `${n.toLocaleString()} below threshold` : "All tracks pass",
  },
  {
    key: "missingTags", label: "Missing Tags", icon: "\u2298", color: "#6656B2",
    view: "health-missing-tags", scanLabel: "Scanning metadata fields...",
    durationMs: 10000, action: "Fix Tags",
    resultFn: (n) => n > 0 ? `${n.toLocaleString()} need metadata` : "All tagged",
  },
  {
    key: "orphans", label: "Orphaned Tracks", icon: "\u25C7", color: "#00d4ff",
    view: "health-orphans", scanLabel: "Checking for orphaned tracks...",
    durationMs: 10000, action: "Review",
    resultFn: (n) => n > 0 ? `${n.toLocaleString()} orphaned` : "No orphans found",
  },
  {
    key: "metadata", label: "Beat Grid", icon: "beatgrid", color: "#E8A93E",
    view: "health-metadata", scanLabel: "Analyzing beat grids...",
    durationMs: 10000, action: "Review",
    resultFn: (n) => n > 0 ? `${n.toLocaleString()} need attention` : "All grids valid",
  },
];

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

/* ── Interactive turntable vinyl ── */
function ScanVinyl() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const discRef = useRef<HTMLDivElement>(null);
  const angle = useRef(0);
  const targetAngle = useRef(0);
  const lastCursorAngle = useRef<number | null>(null);
  const hovering = useRef(false);
  const rafId = useRef(0);

  useEffect(() => {
    const wrap = wrapRef.current;
    const disc = discRef.current;
    if (!wrap || !disc) return;

    const animate = () => {
      if (hovering.current) {
        angle.current += (targetAngle.current - angle.current) * 0.12;
      } else {
        angle.current += 0.3;
        targetAngle.current = angle.current;
      }
      disc.style.transform = `rotate(${angle.current}deg)`;
      rafId.current = requestAnimationFrame(animate);
    };

    const onMove = (e: MouseEvent) => {
      const rect = wrap.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const ca = Math.atan2(e.clientY - cy, e.clientX - cx) * (180 / Math.PI);
      if (!hovering.current) { hovering.current = true; lastCursorAngle.current = ca; return; }
      if (lastCursorAngle.current !== null) {
        let d = ca - lastCursorAngle.current;
        if (d > 180) d -= 360; if (d < -180) d += 360;
        targetAngle.current += d;
      }
      lastCursorAngle.current = ca;
    };

    const onLeave = () => { hovering.current = false; lastCursorAngle.current = null; };

    rafId.current = requestAnimationFrame(animate);
    wrap.addEventListener("mousemove", onMove);
    wrap.addEventListener("mouseleave", onLeave);
    return () => {
      wrap.removeEventListener("mousemove", onMove);
      wrap.removeEventListener("mouseleave", onLeave);
      cancelAnimationFrame(rafId.current);
    };
  }, []);

  return (
    <div ref={wrapRef} className="th-vinyl-wrap th-vinyl-wrap--scan">
      <div className="th-vinyl-glow" />
      <div ref={discRef} className="th-vinyl-disc th-vinyl-disc--large th-vinyl-disc--js">
        <div className="th-vinyl-groove" style={{ width: "70%", height: "70%" }} />
        <div className="th-vinyl-groove" style={{ width: "58%", height: "58%" }} />
        <div className="th-vinyl-groove" style={{ width: "46%", height: "46%" }} />
        <div className="th-vinyl-label th-vinyl-label--large">
          <svg width="28" height="28" viewBox="0 0 20 20" fill="none">
            <rect x="1" y="4" width="3" height="12" rx="1.5" fill="white" opacity="0.90"/>
            <rect x="6" y="7" width="3" height="7" rx="1.5" fill="white" opacity="0.55"/>
            <rect x="11" y="2" width="3" height="16" rx="1.5" fill="white" opacity="1.00"/>
            <rect x="16" y="5" width="3" height="10" rx="1.5" fill="white" opacity="0.70"/>
          </svg>
        </div>
      </div>
    </div>
  );
}

export default function LibraryHealth({ onBack, counts, scan, onStartScan, onNavigate }: Props) {
  /* ── Raw scan state ── */
  const rawDone = scan.status === "done";
  const rawRunning = scan.status === "running";

  /* ── Choreography state ── */
  // If scan is already done when we mount, show idle (results are on Overview)
  const [choreoIdx, setChoreoIdx] = useState(-1);
  const [choreoStarted, setChoreoStarted] = useState(false);
  const [cardProgress, setCardProgress] = useState(0);
  const [showComplete, setShowComplete] = useState(false);
  const rafRef = useRef(0);
  const [showStopConfirm, setShowStopConfirm] = useState(false);

  // Start (or restart) choreography when scan begins
  const prevStatus = useRef(scan.status);
  useEffect(() => {
    // Detect transition INTO running (from idle or done)
    if (rawRunning && prevStatus.current !== "running") {
      setShowComplete(false);
      setChoreoStarted(true);
      setChoreoIdx(0);
      setCardProgress(0);
    }
    prevStatus.current = scan.status;
  }, [scan.status]);

  // Animate progress for the current module, then advance
  // Uses ease-out curve: starts fast, decelerates smoothly (CleanMyMac feel)
  useEffect(() => {
    if (!choreoStarted || choreoIdx < 0 || choreoIdx >= MODULES.length) return;

    const duration = MODULES[choreoIdx].durationMs;
    const start = performance.now();
    setCardProgress(0);

    const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

    const tick = (now: number) => {
      const elapsed = now - start;
      const linear = Math.min(1, elapsed / duration);
      const pct = easeOutCubic(linear) * 100;
      setCardProgress(pct);
      if (linear < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        // Module done — advance after a brief pause
        setTimeout(() => setChoreoIdx(prev => prev + 1), 400);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [choreoIdx, choreoStarted]);

  // Finale: wait for both real scan + choreography, then navigate to overview
  const choreoFinished = choreoIdx >= MODULES.length;
  useEffect(() => {
    if (rawDone && choreoFinished && !showComplete) {
      const t = setTimeout(() => {
        // Navigate to overview to show results there
        onNavigate("health-overview");
      }, FINALE_DELAY_MS);
      return () => clearTimeout(t);
    }
    if (!rawDone || !choreoFinished) setShowComplete(false);
  }, [rawDone, choreoFinished, showComplete, onNavigate]);

  // Reset on new scan
  useEffect(() => {
    if (scan.status === "idle") {
      setChoreoStarted(false);
      setChoreoIdx(-1);
      setCardProgress(0);
      setShowComplete(false);
    }
  }, [scan.status]);

  /* ── Force-stop: skip choreography and navigate to overview ── */
  const handleConfirmStop = useCallback(() => {
    setShowStopConfirm(false);
    cancelAnimationFrame(rafRef.current);
    setChoreoIdx(MODULES.length);
    setCardProgress(0);
    setChoreoStarted(false);
    onNavigate("health-overview");
  }, [onNavigate]);

  /* ── Visual phase ── */
  const phase: "idle" | "scanning" =
    choreoStarted ? "scanning" : "idle";

  /* ── Scanning: active index clamped ── */
  const activeIdx = phase === "scanning" ? Math.min(choreoIdx, MODULES.length - 1) : -1;

  /* ── Overall choreographed progress % ── */
  const totalDuration = MODULES.reduce((s, m) => s + m.durationMs, 0);
  const elapsedDuration = MODULES.slice(0, Math.max(0, activeIdx)).reduce((s, m) => s + m.durationMs, 0)
    + (activeIdx >= 0 ? (cardProgress / 100) * MODULES[activeIdx].durationMs : 0);
  const overallPct = Math.min(100, Math.round((elapsedDuration / totalDuration) * 100));


  return (
    <div className="th">
      <div className="th-bg" />

      <div className="th-well">
        <div className="th-topbar">
          <button className="th-back" onClick={onBack} title="Back to library">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
              <path d="M10 3L5 8L10 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>
          <span className="th-topbar-title">Library Health</span>
          <div className="th-topbar-right" />
        </div>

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
                  Deep-scan your entire collection for missing files, duplicates,
                  quality issues, and metadata problems.
                </p>
                <button className="th-cta" onClick={onStartScan}>
                  Analyze Library
                </button>
              </div>

              <div className="th-grid">
                {MODULES.map((m) => (
                  <div key={m.key} className="th-card th-card--muted" style={{ "--cc": m.color } as React.CSSProperties}>
                    <div className="th-card-head">
                      <div className="th-card-icon"><ModuleIcon icon={m.icon} /></div>
                      <span className="th-card-label">{m.label}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ═══ SCANNING ═══ */}
          {phase === "scanning" && (
            <div className="th-scanning">
              <ScanVinyl />

              {/* Active hero card — always at top, full width */}
              {activeIdx >= 0 && activeIdx < MODULES.length && (
                <div
                  className="th-scan-hero"
                  style={{ "--cc": MODULES[activeIdx].color } as React.CSSProperties}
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
                  <div className="th-scan-overall-fill" style={{ width: `${overallPct}%` }} />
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
                      style={{ "--cc": m.color } as React.CSSProperties}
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
