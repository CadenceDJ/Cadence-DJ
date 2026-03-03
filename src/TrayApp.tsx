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

// Mini spectrum bars logo (same concept as sidebar but white for tray context)
function SpectrumMark({ size = 28 }: { size?: number }) {
  const bars = [
    { x: 1, y: 4,   h: 12 },
    { x: 6, y: 7,   h: 7  },
    { x: 11, y: 2,  h: 16 },
    { x: 16, y: 5,  h: 10 },
  ];
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden>
      {bars.map((b, i) => (
        <rect key={i} x={b.x} y={b.y} width="3" height={b.h} rx="1.5"
          fill="currentColor" opacity={i === 2 ? 1 : 0.75} />
      ))}
    </svg>
  );
}

export default function TrayApp() {
  const [mounted, setMounted] = useState(false);
  const [state, setState] = useState<TrayState>({
    detected: [], healthCounts: EMPTY_HEALTH,
    scan: { status: "idle", progress: 0, phase: "" }, jobs: [],
  });

  // Animate in on mount
  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 20);
    return () => clearTimeout(t);
  }, []);

  // Fetch library info and listen for state updates
  useEffect(() => {
    const refresh = async () => {
      try {
        const libs = await invoke<DetectedLibrary[]>("detect_libraries");
        setState(s => ({ ...s, detected: libs ?? [] }));
      } catch {}
    };
    refresh();

    // Listen for state broadcast from main window
    const unstate = listen<TrayState>("tray-state", (e) => {
      setState(s => ({ ...s, ...e.payload }));
    });
    // Re-fetch on every open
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
  const healthLabel = issues === 0 ? "All Clear" : issues < 50 ? "Some Issues" : "Needs Attention";
  const healthColor = issues === 0 ? "#30D158" : issues < 50 ? "#FF9F0A" : "#FF453A";
  const activeJobs = state.jobs.filter(j => j.status === "running");

  return (
    <div className={`tray-root ${mounted ? "tray-root-in" : ""}`}>
      {/* Header */}
      <div className="tray-header">
        <div className="tray-header-left">
          <div className="tray-icon-mark">
            <SpectrumMark size={22} />
          </div>
          <div className="tray-header-text">
            <div className="tray-app-name">Cadence</div>
            <div className="tray-health-label" style={{ color: healthColor }}>{healthLabel}</div>
          </div>
        </div>
        <button className="tray-close-btn" onClick={() => invoke("show_tray_panel")} aria-label="Close">
          <svg width="9" height="9" viewBox="0 0 9 9" fill="none">
            <path d="M1 1L8 8M8 1L1 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
          </svg>
        </button>
      </div>

      {/* Library cards */}
      <div className="tray-section">
        <div className="tray-section-label">Libraries</div>
        <div className="tray-lib-grid">
          {/* rekordbox */}
          <div className="tray-lib-card">
            <div className="tray-lib-card-icon tray-lib-rb">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.3"/>
                <path d="M5 4.5L5 9.5L10 7Z" fill="currentColor"/>
              </svg>
            </div>
            <div className="tray-lib-card-body">
              <div className="tray-lib-card-name">rekordbox</div>
              <div className="tray-lib-card-count">
                {rbLib ? rbLib.trackCount.toLocaleString() : "—"}
                {rbLib && <span className="tray-lib-card-unit"> tracks</span>}
              </div>
            </div>
          </div>
          {/* Serato */}
          <div className="tray-lib-card">
            <div className="tray-lib-card-icon tray-lib-sr">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.3"/>
                <path d="M4.5 6Q4.5 3.5 7 3.5Q9.5 3.5 9.5 6Q9.5 8 7 8Q4.5 8 4.5 9.5Q4.5 11 7 11Q9.5 11 9.5 9.5"
                  stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" fill="none"/>
              </svg>
            </div>
            <div className="tray-lib-card-body">
              <div className="tray-lib-card-name">Serato DJ</div>
              <div className="tray-lib-card-count">
                {srLib ? srLib.trackCount.toLocaleString() : "—"}
                {srLib && <span className="tray-lib-card-unit"> tracks</span>}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Health summary */}
      <div className="tray-section">
        <div className="tray-section-label">Library Health</div>
        <div className="tray-health-row">
          {[
            { label: "Duplicates",   val: state.healthCounts.duplicates,   color: "#FF9F0A" },
            { label: "Low Quality",  val: state.healthCounts.quality,       color: "#FF453A" },
            { label: "Missing Tags", val: state.healthCounts.missingTags,   color: "#0A84FF" },
            { label: "Missing Files",val: state.healthCounts.missingFiles,  color: "#FF9F0A" },
            { label: "Orphaned",     val: state.healthCounts.orphans,       color: "#636366" },
          ].map(item => (
            <div key={item.label} className="tray-health-item">
              <div className="tray-health-item-count" style={{ color: item.val > 0 ? item.color : "#30D158" }}>
                {item.val > 0 ? item.val : "✓"}
              </div>
              <div className="tray-health-item-label">{item.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Scan status */}
      {state.scan.status === "running" && (
        <div className="tray-section">
          <div className="tray-scan-pill">
            <div className="tray-scan-dot"/>
            <span className="tray-scan-text">{state.scan.phase || "Scanning…"}</span>
            <span className="tray-scan-pct">{Math.round(state.scan.progress)}%</span>
          </div>
        </div>
      )}

      {/* Active jobs */}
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

      {/* Spacer */}
      <div style={{ flex: 1 }}/>

      {/* Footer */}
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
