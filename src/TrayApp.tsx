import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import "./TrayApp.css";

interface DetectedLibrary {
  type: string;
  path: string;
  trackCount: number;
}

interface HealthCounts {
  duplicates: number; quality: number;
  missingTags: number; missingFiles: number; orphans: number;
}

interface ScanState {
  status: "idle" | "running" | "done";
  progress: number;
  phase: string;
}

interface TrayState {
  detected: DetectedLibrary[];
  healthCounts: HealthCounts;
  scan: ScanState;
  jobs: { id: string; name: string; progress: number; status: string }[];
}

const EMPTY_HEALTH: HealthCounts = { duplicates: 0, quality: 0, missingTags: 0, missingFiles: 0, orphans: 0 };

export default function TrayApp() {
  const [mounted, setMounted] = useState(false);
  const [state, setState] = useState<TrayState>({
    detected: [], healthCounts: EMPTY_HEALTH,
    scan: { status: "idle", progress: 0, phase: "" }, jobs: [],
  });

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 20);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const refresh = async () => {
      try {
        const libs = await invoke<DetectedLibrary[]>("detect_libraries");
        setState(s => ({ ...s, detected: libs ?? [] }));
      } catch {}
    };
    refresh();

    const unstate = listen<TrayState>("tray-state", (e) => {
      setState(s => ({ ...s, ...e.payload }));
    });
    const unopen = listen("tray-panel-open", () => { refresh(); });

    return () => {
      unstate.then(f => f());
      unopen.then(f => f());
    };
  }, []);

  const rbLib = state.detected.find(d => d.type === "rekordbox");
  const srLib = state.detected.find(d => d.type === "serato");
  const totalTracks = (rbLib?.trackCount ?? 0) + (srLib?.trackCount ?? 0);
  const issues = Object.values(state.healthCounts).reduce((a, b) => a + b, 0);
  const healthPct = totalTracks > 0 ? Math.max(0, Math.round(100 - (issues / totalTracks) * 100)) : 100;
  const healthLabel = issues === 0 ? "All Clear" : issues < 50 ? "Good" : issues < 200 ? "Needs Attention" : "Critical";
  const healthColor = issues === 0 ? "#30D158" : issues < 50 ? "#30D158" : issues < 200 ? "#FF9F0A" : "#FF453A";
  const activeJobs = state.jobs.filter(j => j.status === "running");

  // Score ring SVG params
  const ringR = 42;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC - (healthPct / 100) * ringC;

  // Health breakdown items
  const healthItems = [
    { label: "Duplicates",    val: state.healthCounts.duplicates,    icon: "⧉", color: "#FF9F0A" },
    { label: "Low Quality",   val: state.healthCounts.quality,       icon: "▽", color: "#FF453A" },
    { label: "Missing Tags",  val: state.healthCounts.missingTags,   icon: "⊘", color: "#0A84FF" },
    { label: "Missing Files", val: state.healthCounts.missingFiles,  icon: "⚠", color: "#FF9F0A" },
    { label: "Stale",          val: state.healthCounts.orphans,       icon: "◇", color: "#00d4ff" },
  ];

  const hasIssues = healthItems.some(h => h.val > 0);

  return (
    <div className={`tray-root ${mounted ? "tray-root-in" : ""}`}>
      {/* ── Header ── */}
      <div className="tray-header">
        <div className="tray-header-left">
          <svg width="22" height="22" viewBox="0 0 20 20" fill="none" aria-hidden className="tray-logo">
            <rect x="1" y="4" width="3" height="12" rx="1.5" fill="#E8A93E"/>
            <rect x="6" y="7" width="3" height="7" rx="1.5" fill="#D85C74"/>
            <rect x="11" y="2" width="3" height="16" rx="1.5" fill="#C47AAC"/>
            <rect x="16" y="5" width="3" height="10" rx="1.5" fill="#6656B2"/>
          </svg>
          <span className="tray-app-name">Cadence</span>
        </div>
        <button className="tray-close-btn" onClick={() => invoke("show_tray_panel")} aria-label="Close">
          <svg width="9" height="9" viewBox="0 0 9 9" fill="none">
            <path d="M1 1L8 8M8 1L1 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
          </svg>
        </button>
      </div>

      {/* ── Scrollable content ── */}
      <div className="tray-scroll">
        {/* ── Health Score Hero ── */}
        <div className="tray-hero">
          <div className="tray-score-ring">
            <svg viewBox="0 0 100 100" className="tray-ring-svg">
              {/* Track */}
              <circle cx="50" cy="50" r={ringR} fill="none"
                stroke="rgba(255,255,255,0.06)" strokeWidth="6"/>
              {/* Progress */}
              <circle cx="50" cy="50" r={ringR} fill="none"
                stroke={healthColor} strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={ringC}
                strokeDashoffset={ringOffset}
                className="tray-ring-progress"
                transform="rotate(-90 50 50)"/>
            </svg>
            <div className="tray-score-value">
              <span className="tray-score-num">{healthPct}</span>
              <span className="tray-score-pct">%</span>
            </div>
          </div>
          <div className="tray-hero-info">
            <div className="tray-hero-label" style={{ color: healthColor }}>{healthLabel}</div>
            <div className="tray-hero-sub">
              {issues === 0
                ? "Your library is in great shape"
                : `${issues.toLocaleString()} issue${issues !== 1 ? "s" : ""} found`}
            </div>
          </div>
        </div>

        {/* ── Library Cards ── */}
        <div className="tray-section">
          <div className="tray-section-label">Libraries</div>
          <div className="tray-lib-grid">
            <div className="tray-lib-card">
              <div className="tray-lib-icon" style={{ background: "rgba(232,169,62,0.12)", borderColor: "rgba(232,169,62,0.20)", color: "#E8A93E" }}>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                  <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.3"/>
                  <path d="M6 5L6 11L11.5 8Z" fill="currentColor"/>
                </svg>
              </div>
              <div className="tray-lib-info">
                <div className="tray-lib-name">rekordbox</div>
                <div className="tray-lib-count">
                  {rbLib ? rbLib.trackCount.toLocaleString() : "—"}
                  {rbLib && <span className="tray-lib-unit"> tracks</span>}
                </div>
              </div>
              {rbLib && <span className="tray-lib-status tray-lib-connected">Connected</span>}
            </div>
            <div className="tray-lib-card">
              <div className="tray-lib-icon" style={{ background: "rgba(0,212,255,0.10)", borderColor: "rgba(0,212,255,0.18)", color: "#00d4ff" }}>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                  <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.3"/>
                  <path d="M5.5 7Q5.5 4.5 8 4.5Q10.5 4.5 10.5 7Q10.5 9 8 9Q5.5 9 5.5 10.5Q5.5 12 8 12Q10.5 12 10.5 10.5"
                    stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" fill="none"/>
                </svg>
              </div>
              <div className="tray-lib-info">
                <div className="tray-lib-name">Serato DJ</div>
                <div className="tray-lib-count">
                  {srLib ? srLib.trackCount.toLocaleString() : "—"}
                  {srLib && <span className="tray-lib-unit"> tracks</span>}
                </div>
              </div>
              {srLib && <span className="tray-lib-status tray-lib-connected">Connected</span>}
            </div>
          </div>
        </div>

        {/* ── Health Breakdown ── */}
        {hasIssues && (
          <div className="tray-section">
            <div className="tray-section-label">Issues</div>
            <div className="tray-issues-list">
              {healthItems.filter(h => h.val > 0).map(item => (
                <div key={item.label} className="tray-issue-row">
                  <span className="tray-issue-icon" style={{ color: item.color }}>{item.icon}</span>
                  <span className="tray-issue-label">{item.label}</span>
                  <span className="tray-issue-count" style={{ color: item.color }}>{item.val}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Scan Status ── */}
        {state.scan.status === "running" && (
          <div className="tray-section">
            <div className="tray-section-label">Scanning</div>
            <div className="tray-scan-card">
              <div className="tray-scan-info">
                <span className="tray-scan-dot"/>
                <span className="tray-scan-text">{state.scan.phase || "Analyzing…"}</span>
              </div>
              <div className="tray-scan-bar">
                <div className="tray-scan-fill" style={{ width: `${state.scan.progress}%` }}/>
              </div>
              <div className="tray-scan-pct">{Math.round(state.scan.progress)}%</div>
            </div>
          </div>
        )}

        {/* ── Active Jobs ── */}
        {activeJobs.length > 0 && (
          <div className="tray-section">
            <div className="tray-section-label">Running</div>
            {activeJobs.slice(0, 3).map(job => (
              <div key={job.id} className="tray-job-row">
                <span className="tray-job-name">{job.name}</span>
                <div className="tray-job-bar">
                  <div className="tray-job-fill" style={{ width: `${job.progress}%` }}/>
                </div>
                <span className="tray-job-pct">{Math.round(job.progress)}%</span>
              </div>
            ))}
          </div>
        )}

        {/* ── Quick Actions ── */}
        <div className="tray-section">
          <div className="tray-section-label">Quick Actions</div>
          <div className="tray-actions">
            <button className="tray-action-btn" onClick={() => invoke("focus_main_window")}>
              <span className="tray-action-icon">♥</span>
              Run Health Scan
            </button>
            <button className="tray-action-btn" onClick={() => invoke("focus_main_window")}>
              <span className="tray-action-icon">⧉</span>
              Find Duplicates
            </button>
            <button className="tray-action-btn" onClick={() => invoke("focus_main_window")}>
              <span className="tray-action-icon">⇄</span>
              Consolidate Files
            </button>
          </div>
        </div>
      </div>

      {/* ── Footer ── */}
      <div className="tray-footer">
        <button className="tray-open-btn" onClick={() => invoke("focus_main_window")}>
          Open Cadence
        </button>
        {totalTracks > 0 && (
          <div className="tray-total">{totalTracks.toLocaleString()} total tracks</div>
        )}
      </div>
    </div>
  );
}
