/**
 * Activity — top-nav operational status center.
 *
 * Not a notification panel. A studio-monitor-style readout of background
 * operations: scans, enrichments, analysis, exports, syncs. Grouped by
 * state (running → needs review → completed → failed), not by time.
 *
 * Design language: professional audio equipment — VU meter calm, channel
 * strip density, recording-light visibility.
 */
import { useState, useRef, useEffect } from "react";
import type { Task } from "../lib/useTaskCenter";
import "./TaskCenter.css";

// ── Type icons (small, purpose-specific) ──────────────────

function TypeIcon({ type }: { type: string }) {
  const d: Record<string, string> = {
    "health-scan":       "M8 1v3M8 12v3M1 8h3M12 8h3",
    "enrich":            "M4 2v12M8 5v7M12 3v9",
    "analyze":           "M2 13L5 7l3 4 2-6 4 8",
    "dup-scan":          "M3 3h5v5H3zM8 8h5v5H8z",
    "dup-clean":         "M3 3h5v5H3zM8 8h5v5H8zM4 6l3 3",
    "missing-scan":      "M2 2h12v12H2zM7 6v5M5 8.5h4",
    "relocate":          "M3 8h10M9 4l4 4-4 4",
    "tag-write":         "M3 8l3 3 7-7M3 3v10h10",
    "bulk-remove":       "M3 4h10M5 4v9h6V4M7 7v4M9 7v4M6 4V2h4v2",
    "sync-resolve":      "M2 5h4L8 2l2 3h4M2 11l4-3 2 3 4-3",
    "consolidate":       "M3 4h4v8H3zM9 4h4v8H9z",
    "sync":              "M2 5h4L8 2l2 3h4M14 11h-4l-2 3-2-3H2",
    "export":            "M8 2v8M5 7l3 3 3-3M3 12h10",
    "backup":            "M4 4h8v2l-2 2H6L4 6z M4 8h8v4H4z",
  };
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none"
      stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d={d[type] || d["health-scan"]} />
    </svg>
  );
}

// ── Labels ────────────────────────────────────────────────

const TYPE_LABELS: Record<string, string> = {
  "health-scan": "Health Scan", "enrich": "Enrichment", "analyze": "Analysis",
  "dup-scan": "Duplicate Scan", "dup-clean": "Duplicate Cleanup",
  "missing-scan": "Missing Files", "relocate": "Relocate Files",
  "tag-write": "Tag Write", "bulk-remove": "Bulk Remove",
  "sync-resolve": "Sync Resolve",
  "consolidate": "Organize", "sync": "Library Sync",
  "export": "USB Export", "backup": "Backup",
};

const DANGEROUS_TYPES = new Set([
  "consolidate", "sync", "backup",
  "dup-clean", "relocate", "tag-write", "bulk-remove", "sync-resolve",
]);

// ── Component ─────────────────────────────────────────────

interface Props {
  tasks: Task[];
  badgeCount: number;
  reviewCount: number;
  runningCount: number;
  onNavigate: (view: string) => void;
  onMarkCompleted: (id: string) => void;
  onDismiss: (id: string) => void;
  onClearCompleted: () => void;
}

// Invariant: a needs_review task must carry a reachable review path. markNeedsReview
// enforces this at construction; this predicate is defense-in-depth at the consume site.
function hasReviewPath(task: Task): boolean {
  return Boolean(task.reviewTarget && task.reviewTarget.trim());
}

// Virtualize the done section above this threshold so a long completion history
// stays bounded in height and review items above it stay visible.
const DONE_VIRT_THRESHOLD = 20;
const DONE_ROW_H = 30;
const DONE_VIEWPORT_H = 240;
const DONE_OVERSCAN = 6;

export default function Activity({ tasks, reviewCount, runningCount, onNavigate, onMarkCompleted, onDismiss, onClearCompleted }: Props) {
  const [open, setOpen] = useState(false);
  const [doneScroll, setDoneScroll] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    setTimeout(() => document.addEventListener("mousedown", h), 10);
    document.addEventListener("keydown", k);
    return () => { document.removeEventListener("mousedown", h); document.removeEventListener("keydown", k); };
  }, [open]);

  const running   = tasks.filter(t => t.status === "running" || t.status === "queued");
  const review    = tasks.filter(t => t.status === "needs_review");
  const completed = tasks.filter(t => t.status === "completed");
  const cancelled = tasks.filter(t => t.status === "cancelled");
  const failed    = tasks.filter(t => t.status === "failed");
  const hasAny    = tasks.length > 0;

  const handleReview = (task: Task) => {
    if (hasReviewPath(task)) {
      onNavigate(task.reviewTarget!);
      onMarkCompleted(task.id);
    }
    setOpen(false);
  };

  // Badge: dot only when running, dot+count when review needed
  const showBadge = runningCount > 0 || reviewCount > 0;
  const badgeIsReview = reviewCount > 0;

  return (
    <div className="ac-root" ref={ref}>
      <button className="ac-trigger" onClick={() => {
        // Quick-navigate: if exactly one review task with a real review path, go directly to it
        if (review.length === 1 && hasReviewPath(review[0]) && !open) {
          onNavigate(review[0].reviewTarget!);
          onMarkCompleted(review[0].id);
          return;
        }
        setOpen(!open);
      }} title="Activity">
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 13L5 7l3 4 2-6 4 8" />
        </svg>
        {showBadge && (
          <span className={`ac-badge${badgeIsReview ? " ac-badge-review" : " ac-badge-running"}`}>
            {badgeIsReview ? reviewCount : ""}
          </span>
        )}
      </button>

      {open && (
        <div className="ac-panel">
          <div className="ac-header">
            <div className="ac-header-left">
              <span className="ac-title">Activity</span>
              {(running.length > 0 || review.length > 0 || completed.length > 0 || failed.length > 0) && (
                <div className="ac-stats" role="group" aria-label="Activity summary">
                  {running.length > 0 && (
                    <span className="ac-stat ac-stat--running" title="Currently running">
                      <span className="ac-stat-dot" aria-hidden="true" />
                      <span className="ac-stat-num">{running.length}</span>
                      <span className="ac-stat-label">running</span>
                    </span>
                  )}
                  {review.length > 0 && (
                    <span className="ac-stat ac-stat--review" title="Need your attention">
                      <span className="ac-stat-dot" aria-hidden="true" />
                      <span className="ac-stat-num">{review.length}</span>
                      <span className="ac-stat-label">review</span>
                    </span>
                  )}
                  {completed.length > 0 && (
                    <span className="ac-stat ac-stat--done" title="Completed">
                      <span className="ac-stat-dot" aria-hidden="true" />
                      <span className="ac-stat-num">{completed.length}</span>
                      <span className="ac-stat-label">done</span>
                    </span>
                  )}
                  {failed.length > 0 && (
                    <span className="ac-stat ac-stat--failed" title="Failed">
                      <span className="ac-stat-dot" aria-hidden="true" />
                      <span className="ac-stat-num">{failed.length}</span>
                      <span className="ac-stat-label">failed</span>
                    </span>
                  )}
                </div>
              )}
            </div>
            {(completed.length > 0 || cancelled.length > 0) && (
              <button className="ac-clear" onClick={onClearCompleted}>Clear</button>
            )}
          </div>

          {!hasAny && (
            <div className="ac-empty">
              <svg width="32" height="32" viewBox="0 0 20 20" fill="none" opacity="0.15">
                <rect x="1" y="4" width="3" height="12" rx="1.5" fill="#E8A93E"/>
                <rect x="6" y="7" width="3" height="7" rx="1.5" fill="#D85C74"/>
                <rect x="11" y="2" width="3" height="16" rx="1.5" fill="#C47AAC"/>
                <rect x="16" y="5" width="3" height="10" rx="1.5" fill="#6656B2"/>
              </svg>
              <span className="ac-empty-title">All clear</span>
              <span className="ac-empty-sub">Start a scan or enrichment to see progress here.</span>
            </div>
          )}

          {/* ── Running ── */}
          {running.length > 0 && (
            <div className="ac-section">
              {running.map(t => (
                <div key={t.id} className={`ac-card ac-card-running${DANGEROUS_TYPES.has(t.type) ? " ac-card-dangerous" : ""}`}>
                  <div className="ac-card-row">
                    <span className="ac-card-icon"><TypeIcon type={t.type} /></span>
                    <span className="ac-card-label">{t.label}</span>
                    {t.progress != null && <span className="ac-card-pct">{t.progress}%</span>}
                  </div>
                  {t.progress != null && (
                    <div className="ac-progress">
                      <div className="ac-progress-fill" style={{ width: `${t.progress}%` }} />
                    </div>
                  )}
                  {t.detail && <div className="ac-card-detail">{t.detail}</div>}
                </div>
              ))}
            </div>
          )}

          {/* ── Needs Review ── */}
          {review.length > 0 && (
            <div className="ac-section ac-section-review">
              <div className="ac-section-label">Needs your attention</div>
              {review.map(t => {
                const reviewable = hasReviewPath(t);
                return (
                  <div key={t.id} className={`ac-card ac-card-review${DANGEROUS_TYPES.has(t.type) ? " ac-card-dangerous" : ""}`}>
                    <div className="ac-card-row">
                      <span className="ac-card-icon ac-icon-review"><TypeIcon type={t.type} /></span>
                      <span className="ac-card-label">{t.label}</span>
                    </div>
                    {t.resultCount != null && (
                      <div className="ac-card-detail">{t.resultCount} result{t.resultCount !== 1 ? "s" : ""} ready</div>
                    )}
                    {reviewable ? (
                      <button className="ac-card-action" onClick={() => handleReview(t)}>
                        {DANGEROUS_TYPES.has(t.type) ? "Review & Confirm →" : (t.reviewAction || "Review →")}
                      </button>
                    ) : (
                      <>
                        <div className="ac-card-detail">Review path unavailable — dismiss to clear.</div>
                        <button className="ac-card-action" onClick={() => onDismiss(t.id)}>
                          Dismiss
                        </button>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* ── Failed ── */}
          {failed.length > 0 && (
            <div className="ac-section">
              {failed.map(t => (
                <div key={t.id} className="ac-card ac-card-failed">
                  <div className="ac-card-row">
                    <span className="ac-card-icon ac-icon-failed"><TypeIcon type={t.type} /></span>
                    <span className="ac-card-type">{TYPE_LABELS[t.type] || t.type}</span>
                    <button className="ac-card-dismiss" onClick={() => onDismiss(t.id)}>Dismiss</button>
                  </div>
                  {t.error && <div className="ac-card-error">{t.error}</div>}
                </div>
              ))}
            </div>
          )}

          {/* ── Completed + Cancelled (compressed) ── */}
          {(completed.length > 0 || cancelled.length > 0) && (() => {
            type DoneEntry = { task: Task; kind: "completed" | "cancelled" };
            const doneItems: DoneEntry[] = [
              ...completed.map(t => ({ task: t, kind: "completed" as const })),
              ...cancelled.map(t => ({ task: t, kind: "cancelled" as const })),
            ];
            const virtualized = doneItems.length > DONE_VIRT_THRESHOLD;
            const renderRow = ({ task: t, kind }: DoneEntry) => kind === "completed" ? (
              <div key={t.id} className="ac-done-row" style={virtualized ? { height: DONE_ROW_H } : undefined}>
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="var(--status-ok)" strokeWidth="1.4" strokeLinecap="round"><path d="M2 5l2 2 4-4"/></svg>
                <span>{TYPE_LABELS[t.type] || t.type}</span>
                <span className="ac-done-label">{t.label}</span>
                <button className="ac-done-dismiss" onClick={() => onDismiss(t.id)}>×</button>
              </div>
            ) : (
              <div key={t.id} className="ac-done-row ac-done-row-cancelled" style={virtualized ? { height: DONE_ROW_H } : undefined}>
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"><path d="M2 2l6 6M8 2l-6 6"/></svg>
                <span>{TYPE_LABELS[t.type] || t.type}</span>
                <span className="ac-done-label">{t.detail || "Cancelled"}</span>
                <button className="ac-done-dismiss" onClick={() => onDismiss(t.id)}>×</button>
              </div>
            );
            if (!virtualized) {
              return (
                <div className="ac-section ac-section-done">
                  {doneItems.map(renderRow)}
                </div>
              );
            }
            const startIdx = Math.max(0, Math.floor(doneScroll / DONE_ROW_H) - DONE_OVERSCAN);
            const visibleCount = Math.ceil(DONE_VIEWPORT_H / DONE_ROW_H) + DONE_OVERSCAN * 2;
            const endIdx = Math.min(doneItems.length, startIdx + visibleCount);
            const offsetY = startIdx * DONE_ROW_H;
            return (
              <div className="ac-section ac-section-done ac-section-done--virt">
                <div
                  className="ac-done-viewport"
                  style={{ height: DONE_VIEWPORT_H }}
                  onScroll={e => setDoneScroll(e.currentTarget.scrollTop)}
                >
                  <div style={{ height: doneItems.length * DONE_ROW_H, position: "relative" }}>
                    <div style={{ position: "absolute", top: offsetY, left: 0, right: 0 }}>
                      {doneItems.slice(startIdx, endIdx).map(renderRow)}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
