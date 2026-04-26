/**
 * useTaskCenter — centralized task/job state for background operations.
 *
 * Manages a list of tasks (health scan, enrichment, analysis, dup scan)
 * with states: queued → running → needs_review | completed | failed | cancelled.
 *
 * Persists to localStorage so tasks survive navigation.
 * Listens to Tauri progress events to auto-update running tasks.
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { listen } from "@tauri-apps/api/event";

// ── Types ─────────────────────────────────────────────────

export type TaskType =
  | "health-scan"      // full library health analysis
  | "enrich"           // batch Missing Tags enrichment
  | "analyze"          // batch BPM/key audio analysis
  | "dup-scan"         // duplicate detection
  | "dup-clean"        // duplicate cleanup apply — Must-Fix-Before-Beta routing
  | "missing-scan"     // missing files scan
  | "relocate"         // batch or single missing-file relocation (remediation)
  | "tag-write"        // Missing Tags write-back (remediation)
  | "bulk-remove"      // bulk library DB ref removal from drilldowns (remediation)
  | "sync-resolve"     // batch sync conflict resolution (remediation)
  | "consolidate"      // file consolidation / organize
  | "sync"             // cross-library sync operation
  | "export"           // USB export
  | "backup"           // backup creation
  | "replace";         // Quality Coach: trash original audio + update RB/SR refs to higher-quality file
export type TaskStatus = "queued" | "running" | "needs_review" | "completed" | "failed" | "cancelled";

export interface Task {
  id: string;
  type: TaskType;
  status: TaskStatus;
  label: string;
  detail?: string;
  progress?: number;        // 0-100
  startedAt: number;
  completedAt?: number;
  error?: string;
  resultCount?: number;
  reviewTarget?: string;    // ActiveView to navigate to
  reviewAction?: string;    // e.g. "Review 18 matches"
}

// ── Storage ───────────────────────────────────────────────

const STORAGE_KEY = "cadence_tasks";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function loadTasks(): Task[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const tasks: Task[] = JSON.parse(raw);
    const now = Date.now();
    return tasks
      // Purge old completed/failed tasks
      .filter(t => {
        if ((t.status === "completed" || t.status === "failed" || t.status === "cancelled") && t.completedAt) {
          return now - t.completedAt < MAX_AGE_MS;
        }
        return true;
      })
      // Mark previously-running tasks as failed (app was restarted)
      .map(t => t.status === "running" || t.status === "queued"
        ? { ...t, status: "failed" as TaskStatus, error: "Interrupted — app was restarted", completedAt: now }
        : t
      );
  } catch {
    return [];
  }
}

function saveTasks(tasks: Task[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  } catch {} // best-effort
}

// ── Hook ──────────────────────────────────────────────────

export function useTaskCenter() {
  const [tasks, setTasks] = useState<Task[]>(loadTasks);
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;

  // Persist on every change
  useEffect(() => { saveTasks(tasks); }, [tasks]);

  // ── Mutators ──────────────────────────────────────────

  const addTask = useCallback((type: TaskType, label: string): string => {
    const id = `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const task: Task = { id, type, status: "running", label, startedAt: Date.now() };
    setTasks(prev => [task, ...prev]);
    return id;
  }, []);

  const updateTask = useCallback((id: string, updates: Partial<Task>) => {
    setTasks(prev => prev.map(t => t.id === id ? { ...t, ...updates } : t));
  }, []);

  const markNeedsReview = useCallback((id: string, reviewAction: string, reviewTarget: string, resultCount?: number) => {
    // Invariant: a needs_review task must have a reachable review path. An empty
    // reviewTarget is a dev bug — fail honestly rather than creating a stuck task
    // whose Review button would silently no-op.
    const target = reviewTarget?.trim();
    if (!target) {
      if (import.meta.env.DEV) {
        console.error(`[TaskCenter] markNeedsReview(${id}) called with empty reviewTarget — transitioning to failed.`);
      }
      setTasks(prev => prev.map(t => t.id === id
        ? { ...t, status: "failed" as TaskStatus, error: "Review path missing", completedAt: Date.now() }
        : t
      ));
      return;
    }
    // A fresh scan of the same kind supersedes any prior needs_review for the
    // same (type, reviewTarget). Without this, repeated scans pile up multiple
    // identical "Review N items" cards in the Activity Center.
    const taskBeingReviewed = tasksRef.current.find(t => t.id === id);
    const taskType = taskBeingReviewed?.type;
    setTasks(prev => {
      const filtered = taskType
        ? prev.filter(t => !(
            t.type === taskType
            && t.status === "needs_review"
            && t.reviewTarget === target
            && t.id !== id
          ))
        : prev;
      return filtered.map(t => t.id === id
        ? { ...t, status: "needs_review" as TaskStatus, progress: 100, reviewAction, reviewTarget: target, resultCount, completedAt: Date.now() }
        : t
      );
    });
  }, []);

  const markCompleted = useCallback((id: string) => {
    setTasks(prev => prev.map(t => t.id === id
      ? { ...t, status: "completed" as TaskStatus, progress: 100, completedAt: Date.now() }
      : t
    ));
  }, []);

  const markFailed = useCallback((id: string, error: string) => {
    setTasks(prev => prev.map(t => t.id === id
      ? { ...t, status: "failed" as TaskStatus, error, completedAt: Date.now() }
      : t
    ));
  }, []);

  const markCancelled = useCallback((id: string, detail?: string) => {
    setTasks(prev => prev.map(t => t.id === id
      ? { ...t, status: "cancelled" as TaskStatus, detail, completedAt: Date.now() }
      : t
    ));
  }, []);

  const dismissTask = useCallback((id: string) => {
    setTasks(prev => prev.filter(t => t.id !== id));
  }, []);

  const clearCompleted = useCallback(() => {
    setTasks(prev => prev.filter(t => t.status !== "completed" && t.status !== "cancelled"));
  }, []);

  // ── Derived counts ────────────────────────────────────

  const runningCount = tasks.filter(t => t.status === "running").length;
  const reviewCount = tasks.filter(t => t.status === "needs_review").length;
  const badgeCount = runningCount + reviewCount;

  // Per-target needs_review counts so the sidebar can surface a dot on the
  // matching nav item. Empty/missing reviewTargets are skipped (markNeedsReview
  // already rejects empty targets, but defensive against persisted noise).
  const needsReviewByTarget: Record<string, number> = {};
  for (const t of tasks) {
    if (t.status !== "needs_review") continue;
    const target = t.reviewTarget?.trim();
    if (!target) continue;
    needsReviewByTarget[target] = (needsReviewByTarget[target] ?? 0) + 1;
  }

  // ── Tauri event listeners ─────────────────────────────
  // These update tasks that were started by panels. The panel calls addTask()
  // and passes the id; progress events use the task type to find the active task.

  useEffect(() => {
    const unlisteners: Promise<() => void>[] = [];

    // Health scan progress
    unlisteners.push(
      listen<{ phase: string; progress: number }>("scan-progress", (e) => {
        const task = tasksRef.current.find(t => t.type === "health-scan" && t.status === "running");
        if (!task) return;
        setTasks(prev => prev.map(t => t.id === task.id
          ? { ...t, progress: Math.round(e.payload.progress), detail: e.payload.phase }
          : t
        ));
      })
    );

    // Batch enrichment progress
    unlisteners.push(
      listen<{ current: number; total: number; track_title: string; status: string }>("batch-enrich-progress", (e) => {
        const task = tasksRef.current.find(t => t.type === "enrich" && t.status === "running");
        if (!task) return;
        const pct = e.payload.total > 0 ? Math.round((e.payload.current / e.payload.total) * 100) : 0;
        setTasks(prev => prev.map(t => t.id === task.id
          ? { ...t, progress: pct, detail: `${e.payload.current}/${e.payload.total} · ${e.payload.track_title}` }
          : t
        ));
      })
    );

    // Batch analysis progress
    unlisteners.push(
      listen<{ current: number; total: number; track: string }>("batch-analyze-progress", (e) => {
        const task = tasksRef.current.find(t => t.type === "analyze" && t.status === "running");
        if (!task) return;
        const pct = e.payload.total > 0 ? Math.round((e.payload.current / e.payload.total) * 100) : 0;
        setTasks(prev => prev.map(t => t.id === task.id
          ? { ...t, progress: pct, detail: `${e.payload.current}/${e.payload.total} · ${e.payload.track}` }
          : t
        ));
      })
    );

    // Organize / consolidation progress
    unlisteners.push(
      listen<{ phase: string; progress: number }>("organize-progress", (e) => {
        const task = tasksRef.current.find(t => t.type === "consolidate" && t.status === "running");
        if (!task) return;
        setTasks(prev => prev.map(t => t.id === task.id
          ? { ...t, progress: Math.round(e.payload.progress), detail: e.payload.phase }
          : t
        ));
      })
    );

    // Sync progress
    unlisteners.push(
      listen<{ phase: string; progress: number }>("sync-progress", (e) => {
        const task = tasksRef.current.find(t => t.type === "sync" && t.status === "running");
        if (!task) return;
        setTasks(prev => prev.map(t => t.id === task.id
          ? { ...t, progress: Math.round(e.payload.progress), detail: e.payload.phase }
          : t
        ));
      })
    );

    // Sync conflict resolution progress (batch_resolve_sync_conflicts).
    // Emitted from src-tauri/src/lib.rs via throttled callback wired through
    // batch_resolve_sync_conflicts_inner (~50 events per batch regardless of size).
    unlisteners.push(
      listen<{ phase: string; progress: number }>("sync-resolve-progress", (e) => {
        const task = tasksRef.current.find(t => t.type === "sync-resolve" && t.status === "running");
        if (!task) return;
        setTasks(prev => prev.map(t => t.id === task.id
          ? { ...t, progress: Math.round(e.payload.progress), detail: e.payload.phase }
          : t
        ));
      })
    );

    // USB export progress
    unlisteners.push(
      listen<{ current: number; total: number; track: string }>("usb-export-progress", (e) => {
        const task = tasksRef.current.find(t => t.type === "export" && t.status === "running");
        if (!task) return;
        const pct = e.payload.total > 0 ? Math.round((e.payload.current / e.payload.total) * 100) : 0;
        setTasks(prev => prev.map(t => t.id === task.id
          ? { ...t, progress: pct, detail: `${e.payload.current}/${e.payload.total} · ${e.payload.track}` }
          : t
        ));
      })
    );

    return () => { unlisteners.forEach(p => p.then(fn => fn())); };
  }, []);

  return {
    tasks,
    addTask,
    updateTask,
    markNeedsReview,
    markCompleted,
    markFailed,
    markCancelled,
    dismissTask,
    clearCompleted,
    runningCount,
    reviewCount,
    badgeCount,
    needsReviewByTarget,
  };
}
