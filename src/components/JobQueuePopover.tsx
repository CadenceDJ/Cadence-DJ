import { useState, useEffect, useRef } from "react";
import { Job } from "../AppShell";

interface Props {
  open:        boolean;
  jobs:        Job[];
  onClose:     () => void;
  onMoveUp:    (id: string) => void;
  onPause:     (id: string) => void;
  onRemoveJob: (id: string) => void;
  onClearAll:  () => void;
}

const TYPE_LABEL: Record<Job["type"], string> = {
  scan: "Scan", analyze: "Analyze", publish: "Publish", consolidate: "Consolidate",
};

// SVG icons — inline for zero import overhead
const ScanIcon        = () => <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><circle cx="6.5" cy="6.5" r="5" stroke="currentColor" strokeWidth="1.3"/><path d="M4 6.5 L5.5 8 L9 5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>;
const AnalyzeIcon     = () => <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M1.5 9 L3.5 9 L4.5 5.5 L6 10.5 L7.5 7 L8.5 9 L9.5 7.5 L11.5 7.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>;
const PublishIcon     = () => <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M6.5 1.5 L6.5 9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/><path d="M3.5 4 L6.5 1.5 L9.5 4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/><path d="M2 11.5 L11 11.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>;
const ConsolidateIcon = () => <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><rect x="1.5" y="1.5" width="4" height="4" rx="1" stroke="currentColor" strokeWidth="1.3"/><rect x="7.5" y="1.5" width="4" height="4" rx="1" stroke="currentColor" strokeWidth="1.3"/><rect x="4.5" y="7.5" width="4" height="4" rx="1" stroke="currentColor" strokeWidth="1.3"/></svg>;

const TYPE_ICON: Record<Job["type"], { el: React.ReactNode; cls: string }> = {
  scan:        { el: <ScanIcon/>,        cls: "job-icon-scan"    },
  analyze:     { el: <AnalyzeIcon/>,     cls: "job-icon-analyze" },
  publish:     { el: <PublishIcon/>,     cls: "job-icon-publish" },
  consolidate: { el: <ConsolidateIcon/>, cls: "job-icon-scan"    },
};

export default function JobQueuePopover({
  open, jobs, onClose, onMoveUp, onPause, onRemoveJob, onClearAll,
}: Props) {
  const ref    = useRef<HTMLDivElement>(null);
  const [vis,  setVis]  = useState(false);  // controls DOM presence after fade
  const [show, setShow] = useState(false);  // controls CSS class (opacity/scale)

  // Animate open/close
  useEffect(() => {
    if (open) {
      setVis(true);
      requestAnimationFrame(() => setTimeout(() => setShow(true), 10));
    } else {
      setShow(false);
      const t = setTimeout(() => setVis(false), 280);
      return () => clearTimeout(t);
    }
  }, [open]);

  // Click outside to close
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    // Delay by one frame so the toggle click doesn't immediately close it
    const t = setTimeout(() => document.addEventListener("mousedown", handler), 60);
    return () => { clearTimeout(t); document.removeEventListener("mousedown", handler); };
  }, [open, onClose]);

  if (!vis) return null;

  const running = jobs.filter(j => j.status === "running").length;

  return (
    <div
      ref={ref}
      className={`job-popover ${show ? "job-popover-in" : "job-popover-out"}`}
      role="dialog"
      aria-label="Job queue"
    >
      {/* Header */}
      <div className="job-popover-header">
        <span className="job-popover-title">
          Jobs
          {running > 0 && (
            <span className="badge badge-blue" style={{ marginLeft: 8 }}>
              {running} running
            </span>
          )}
        </span>
        {jobs.length > 0 && (
          <button className="job-popover-clear" onClick={onClearAll}>
            Clear all
          </button>
        )}
        <button className="job-popover-close" onClick={onClose} aria-label="Close">
          <svg width="9" height="9" viewBox="0 0 9 9" fill="none">
            <path d="M1 1L8 8M8 1L1 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
          </svg>
        </button>
      </div>

      {/* Job list */}
      <div className="job-list">
        {jobs.length === 0 && (
          <div className="job-empty">
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden>
              <circle cx="14" cy="14" r="11" stroke="currentColor" strokeWidth="1.3" opacity=".3"/>
              <path d="M10 14 L12.5 16.5 L18 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" opacity=".5"/>
            </svg>
            <span>All clear</span>
          </div>
        )}

        {jobs.map((job, idx) => {
          const ic = TYPE_ICON[job.type];
          const isPaused = job.status === "paused";
          const isDone   = job.status === "done" || job.status === "error";
          return (
            <div key={job.id} className={`job-item ${isDone ? "job-item-done" : ""}`}>
              <div className={`job-icon ${ic.cls}`}>{ic.el}</div>

              <div className="job-body">
                <div className="job-name-row">
                  <span className="job-name">{job.name}</span>
                  <span className="job-type-label">{TYPE_LABEL[job.type]}</span>
                </div>
                {!isDone ? (
                  <div className="job-progress-row">
                    <div className="job-bar">
                      <div
                        className={`job-bar-fill ${isPaused ? "job-bar-paused" : ""}`}
                        style={{ width: `${job.progress}%` }}
                      />
                    </div>
                    <span className="job-pct">{Math.round(job.progress)}%</span>
                  </div>
                ) : (
                  <div className="job-status-done">
                    {job.status === "error" ? "Failed" : "Complete"}
                  </div>
                )}
              </div>

              {/* Per-item actions */}
              <div className="job-actions">
                {!isDone && idx > 0 && (
                  <button
                    className="job-btn job-btn-up"
                    onClick={() => onMoveUp(job.id)}
                    title="Prioritize"
                  >
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                      <path d="M5 8V2M2.5 4.5L5 2L7.5 4.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </button>
                )}
                {!isDone && (
                  <button
                    className="job-btn"
                    onClick={() => onPause(job.id)}
                    title={isPaused ? "Resume" : "Pause"}
                  >
                    {!isPaused
                      ? <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><rect x="2" y="2" width="2.5" height="6" rx="1" fill="currentColor"/><rect x="5.5" y="2" width="2.5" height="6" rx="1" fill="currentColor"/></svg>
                      : <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M3 2L8 5L3 8Z" fill="currentColor"/></svg>
                    }
                  </button>
                )}
                {/* Dismiss individual */}
                <button
                  className="job-btn job-btn-dismiss"
                  onClick={() => onRemoveJob(job.id)}
                  title="Dismiss"
                >
                  <svg width="9" height="9" viewBox="0 0 9 9" fill="none">
                    <path d="M1 1L8 8M8 1L1 8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
                  </svg>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
