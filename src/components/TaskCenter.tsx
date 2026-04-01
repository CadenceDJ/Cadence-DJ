/**
 * TaskCenter — top-nav dropdown showing background task progress.
 *
 * Sections: Running, Needs Review, Completed (collapsed), Failed.
 * Each task card shows type, label, progress, and an action button.
 * "Review Results" navigates to the correct panel with results ready.
 */
import { useState, useRef, useEffect } from "react";
import type { Task, TaskStatus } from "../lib/useTaskCenter";
import "./TaskCenter.css";

// ── Icons ─────────────────────────────────────────────────

const TaskIcon = () => (
  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="2" width="12" height="12" rx="2"/>
    <path d="M5 8l2 2 4-4"/>
  </svg>
);

const SpinnerIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" className="tc-spinner">
    <circle cx="6" cy="6" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="20 8" strokeLinecap="round"/>
  </svg>
);

// ── Type labels ───────────────────────────────────────────

const TYPE_LABELS: Record<string, string> = {
  "health-scan": "Health Scan",
  "enrich": "Enrichment",
  "analyze": "Analysis",
  "dup-scan": "Duplicate Scan",
  "missing-scan": "Missing Files",
  "consolidate": "Organize",
  "sync": "Library Sync",
  "export": "USB Export",
  "backup": "Backup",
};

const STATUS_COLORS: Record<TaskStatus, string> = {
  queued: "var(--text-4)",
  running: "var(--accent-orange)",
  needs_review: "#D85C74",
  completed: "#4ade80",
  failed: "var(--red)",
  cancelled: "var(--text-4)",
};

// ── Component ─────────────────────────────────────────────

interface Props {
  tasks: Task[];
  badgeCount: number;
  onNavigate: (view: string) => void;
  onMarkCompleted: (id: string) => void;
  onDismiss: (id: string) => void;
  onClearCompleted: () => void;
}

export default function TaskCenter({ tasks, badgeCount, onNavigate, onMarkCompleted, onDismiss, onClearCompleted }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close on click outside
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    setTimeout(() => document.addEventListener("mousedown", handler), 10);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", handler); document.removeEventListener("keydown", esc); };
  }, [open]);

  const running = tasks.filter(t => t.status === "running" || t.status === "queued");
  const review = tasks.filter(t => t.status === "needs_review");
  const completed = tasks.filter(t => t.status === "completed");
  const failed = tasks.filter(t => t.status === "failed");
  const hasAny = tasks.length > 0;

  const handleReview = (task: Task) => {
    if (task.reviewTarget) {
      onNavigate(task.reviewTarget);
      onMarkCompleted(task.id);
    }
    setOpen(false);
  };

  return (
    <div className="tc-root" ref={ref}>
      <button className="tc-trigger" onClick={() => setOpen(!open)} title="Tasks">
        <TaskIcon />
        {badgeCount > 0 && (
          <span className={`tc-badge${review.length > 0 ? " tc-badge-review" : ""}`}>
            {badgeCount}
          </span>
        )}
      </button>

      {open && (
        <div className="tc-dropdown">
          <div className="tc-header">
            <span className="tc-title">Tasks</span>
            {completed.length > 0 && (
              <button className="tc-clear" onClick={onClearCompleted}>Clear completed</button>
            )}
          </div>

          {!hasAny && (
            <div className="tc-empty">
              No active tasks. Start a scan or enrichment to see progress here.
            </div>
          )}

          {/* Running */}
          {running.length > 0 && (
            <div className="tc-section">
              <div className="tc-section-label">Running</div>
              {running.map(t => (
                <div key={t.id} className="tc-card tc-card-running">
                  <div className="tc-card-top">
                    <SpinnerIcon />
                    <span className="tc-card-type">{TYPE_LABELS[t.type] || t.type}</span>
                    <span className="tc-card-label">{t.label}</span>
                  </div>
                  {t.progress != null && (
                    <div className="tc-progress">
                      <div className="tc-progress-bar" style={{ width: `${t.progress}%` }} />
                    </div>
                  )}
                  {t.detail && <div className="tc-card-detail">{t.detail}</div>}
                </div>
              ))}
            </div>
          )}

          {/* Needs Review */}
          {review.length > 0 && (
            <div className="tc-section">
              <div className="tc-section-label tc-section-review">Needs Review</div>
              {review.map(t => (
                <div key={t.id} className="tc-card tc-card-review">
                  <div className="tc-card-top">
                    <span className="tc-card-dot" style={{ background: STATUS_COLORS.needs_review }} />
                    <span className="tc-card-type">{TYPE_LABELS[t.type] || t.type}</span>
                    <span className="tc-card-label">{t.label}</span>
                  </div>
                  {t.resultCount != null && (
                    <div className="tc-card-detail">{t.resultCount} result{t.resultCount !== 1 ? "s" : ""} ready</div>
                  )}
                  <button className="tc-card-action" onClick={() => handleReview(t)}>
                    {t.reviewAction || "Review Results"}
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Failed */}
          {failed.length > 0 && (
            <div className="tc-section">
              <div className="tc-section-label tc-section-failed">Failed</div>
              {failed.map(t => (
                <div key={t.id} className="tc-card tc-card-failed">
                  <div className="tc-card-top">
                    <span className="tc-card-dot" style={{ background: STATUS_COLORS.failed }} />
                    <span className="tc-card-type">{TYPE_LABELS[t.type] || t.type}</span>
                    <button className="tc-card-dismiss" onClick={() => onDismiss(t.id)}>Dismiss</button>
                  </div>
                  {t.error && <div className="tc-card-error">{t.error}</div>}
                </div>
              ))}
            </div>
          )}

          {/* Completed (collapsed by default) */}
          {completed.length > 0 && (
            <CompletedSection tasks={completed} onDismiss={onDismiss} />
          )}
        </div>
      )}
    </div>
  );
}

// ── Completed section (expandable) ───────────────────────

function CompletedSection({ tasks, onDismiss }: { tasks: Task[]; onDismiss: (id: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="tc-section">
      <button className="tc-section-label tc-section-toggle" onClick={() => setExpanded(!expanded)}>
        Completed ({tasks.length})
        <span className={`tc-caret${expanded ? " tc-caret-open" : ""}`}>›</span>
      </button>
      {expanded && tasks.map(t => (
        <div key={t.id} className="tc-card tc-card-completed">
          <div className="tc-card-top">
            <span className="tc-card-dot" style={{ background: STATUS_COLORS.completed }} />
            <span className="tc-card-type">{TYPE_LABELS[t.type] || t.type}</span>
            <span className="tc-card-label">{t.label}</span>
            <button className="tc-card-dismiss" onClick={() => onDismiss(t.id)}>×</button>
          </div>
        </div>
      ))}
    </div>
  );
}
