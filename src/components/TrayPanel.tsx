import { useEffect, useRef, useState } from "react";
import { invoke as _invoke } from "@tauri-apps/api/core";
import { DetectedLibrary } from "../Onboarding";
import { HealthCounts, Job, ScanState } from "../AppShell";

interface Props {
  open:         boolean;
  onClose:      () => void;
  detected:     DetectedLibrary[];
  healthCounts: HealthCounts;
  jobs:         Job[];
  scan:         ScanState;
  onOpenApp:    () => void;
}

export default function TrayPanel({
  open, onClose, detected, healthCounts, jobs, scan, onOpenApp,
}: Props) {
  const ref             = useRef<HTMLDivElement>(null);
  const [vis,  setVis]  = useState(false);
  const [show, setShow] = useState(false);

  // Animate mount/unmount
  useEffect(() => {
    if (open) {
      setVis(true);
      requestAnimationFrame(() => setTimeout(() => setShow(true), 10));
    } else {
      setShow(false);
      const t = setTimeout(() => setVis(false), 320);
      return () => clearTimeout(t);
    }
  }, [open]);

  // Click outside → close
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const t = setTimeout(() => document.addEventListener("mousedown", handler), 60);
    return () => { clearTimeout(t); document.removeEventListener("mousedown", handler); };
  }, [open, onClose]);

  if (!vis) return null;

  const rbLib  = detected.find(d => d.type === "rekordbox");
  const srLib  = detected.find(d => d.type === "serato");
  const totalTracks = (rbLib?.trackCount ?? 0) + (srLib?.trackCount ?? 0);
  const activeJobs  = jobs.filter(j => j.status === "running");
  const issues = healthCounts.duplicates + healthCounts.quality +
    healthCounts.missingTags + healthCounts.missingFiles + healthCounts.orphans;
  const healthLabel = issues === 0 ? "Good" : issues < 50 ? "Fair" : "Needs attention";
  const healthColor = issues === 0 ? "var(--green)" : issues < 50 ? "var(--amber)" : "var(--red)";

  return (
    <>
      {/* Backdrop — subtle dim */}
      <div
        className={`tray-panel-backdrop ${show ? "tray-panel-backdrop-in" : ""}`}
        onClick={onClose}
        aria-hidden
      />

      {/* Slide-in drawer */}
      <div
        ref={ref}
        className={`tray-panel ${show ? "tray-panel-in" : "tray-panel-out"}`}
        role="dialog"
        aria-label="Cadence quick overview"
      >
        {/* ── Header ── */}
        <div className="tp-header">
          <div className="tp-header-left">
            <svg className="tp-logo" width="20" height="20" viewBox="0 0 20 20" fill="none">
              <circle cx="10" cy="10" r="9" stroke="currentColor" strokeWidth="1.4" opacity=".35"/>
              {[3,6,9,12,15].map((x, i) => {
                const h = [5,9,13,9,5][i];
                return <rect key={x} x={x} y={10 - h/2} width="2" height={h} rx="1" fill="currentColor"/>;
              })}
            </svg>
            <div>
              <div className="tp-app-name">Cadence</div>
              <div className="tp-app-status" style={{ color: healthColor }}>
                Library Health: {healthLabel}
              </div>
            </div>
          </div>
          <button className="tp-close" onClick={onClose} aria-label="Close">
            <svg width="9" height="9" viewBox="0 0 9 9" fill="none">
              <path d="M1 1L8 8M8 1L1 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
            </svg>
          </button>
        </div>

        {/* ── Library stats grid ── */}
        <div className="tp-grid">
          <div className="tp-card">
            <div className="tp-card-icon tp-card-icon-rb">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.3"/>
                <path d="M5 4.5L5 9.5L10 7Z" fill="currentColor"/>
              </svg>
            </div>
            <div className="tp-card-body">
              <div className="tp-card-label">rekordbox</div>
              <div className="tp-card-val">
                {rbLib ? rbLib.trackCount.toLocaleString() : "—"}
                {rbLib && <span className="tp-card-unit"> tracks</span>}
              </div>
            </div>
          </div>

          <div className="tp-card">
            <div className="tp-card-icon tp-card-icon-sr">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.3"/>
                <path d="M4.5 6Q4.5 3.5 7 3.5Q9.5 3.5 9.5 6Q9.5 8 7 8Q4.5 8 4.5 9.5Q4.5 11 7 11Q9.5 11 9.5 9.5"
                  stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" fill="none"/>
              </svg>
            </div>
            <div className="tp-card-body">
              <div className="tp-card-label">Serato DJ</div>
              <div className="tp-card-val">
                {srLib ? srLib.trackCount.toLocaleString() : "—"}
                {srLib && <span className="tp-card-unit"> tracks</span>}
              </div>
            </div>
          </div>

          <div className="tp-card">
            <div className="tp-card-icon tp-card-icon-health" style={{ color: healthColor }}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path d="M7 2L8.5 5.5H12.5L9.5 8L10.5 12L7 10L3.5 12L4.5 8L1.5 5.5H5.5Z"
                  stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/>
              </svg>
            </div>
            <div className="tp-card-body">
              <div className="tp-card-label">Issues</div>
              <div className="tp-card-val" style={{ color: issues > 0 ? healthColor : undefined }}>
                {issues === 0 ? "None" : issues.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="tp-card">
            <div className="tp-card-icon">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.3"/>
                <path d="M7 4V7L9 9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
            <div className="tp-card-body">
              <div className="tp-card-label">Jobs running</div>
              <div className="tp-card-val">
                {activeJobs.length === 0 ? "Idle" : activeJobs.length}
              </div>
            </div>
          </div>
        </div>

        {/* ── Active jobs (if any) ── */}
        {activeJobs.length > 0 && (
          <div className="tp-section">
            <div className="tp-section-label">Active Jobs</div>
            {activeJobs.slice(0, 3).map(job => (
              <div key={job.id} className="tp-job">
                <span className="tp-job-name">{job.name}</span>
                <div className="tp-job-bar">
                  <div className="tp-job-fill" style={{ width: `${job.progress}%` }}/>
                </div>
                <span className="tp-job-pct">{Math.round(job.progress)}%</span>
              </div>
            ))}
            {activeJobs.length > 3 && (
              <div className="tp-job-more">+{activeJobs.length - 3} more</div>
            )}
          </div>
        )}

        {/* ── Scan status ── */}
        {scan.status === "running" && (
          <div className="tp-scan-row">
            <div className="tp-scan-dot"/>
            <span className="tp-scan-text">{scan.phase}</span>
            <span className="tp-scan-pct">{Math.round(scan.progress)}%</span>
          </div>
        )}

        {/* ── Footer ── */}
        <div className="tp-footer">
          <button
            className="tp-footer-open"
            onClick={() => { onOpenApp(); onClose(); }}
          >
            Open Cadence
          </button>
          <div className="tp-footer-total">
            {totalTracks > 0 && (
              <span>{totalTracks.toLocaleString()} total tracks</span>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
