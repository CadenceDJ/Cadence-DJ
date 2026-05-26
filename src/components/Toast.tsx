/**
 * Notification system with toast popups + notification center.
 *
 * Usage:
 *   import { useToast, NotificationBell } from "./components/Toast";
 *   const toast = useToast();
 *   toast.success("Duplicates removed");
 *   toast.error("Sign-in failed");
 *   toast.info("Scan running");
 *
 * Place <NotificationBell /> in the topbar for the history drawer.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import "./Toast.css";

type ToastType = "success" | "error" | "info";

interface NotificationItem {
  id: number;
  type: ToastType;
  message: string;
  detail?: string;
  time: number;
  exiting?: boolean;
  read?: boolean;
}

interface ToastAPI {
  success: (msg: string, detail?: string) => void;
  error: (msg: string, detail?: string) => void;
  info: (msg: string, detail?: string) => void;
}

interface NotificationState {
  api: ToastAPI;
  notifications: NotificationItem[];
  unreadCount: number;
  clearAll: () => void;
  dismissNotification: (id: number) => void;
  markAllRead: () => void;
}

const NotificationContext = createContext<NotificationState | null>(null);

let nextId = 0;
const TOAST_DURATION = 4000;
const EXIT_MS = 280;
const MAX_HISTORY = 50;
/** Visible-stack cap. Older toasts overflow to the history bell so a
 *  bulk-action error cascade can't pin 20+ messages on screen. */
const MAX_VISIBLE_TOASTS = 3;
/** Same-message dedup window. If an identical type+message+detail
 *  fires inside this window, drop the new toast (history still records). */
const DEDUP_WINDOW_MS = 2000;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<NotificationItem[]>([]);
  const [history, setHistory] = useState<NotificationItem[]>([]);
  const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: number) => {
    setToasts(prev => prev.map(t => t.id === id ? { ...t, exiting: true } : t));
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
      timersRef.current.delete(id);
    }, EXIT_MS);
  }, []);

  const push = useCallback((type: ToastType, message: string, detail?: string) => {
    const id = ++nextId;
    const now = Date.now();
    const item: NotificationItem = { id, type, message, detail, time: now };

    // Dedup: if an identical toast was pushed within DEDUP_WINDOW_MS,
    // skip the visible stack entirely but still record in history.
    // Prevents the cascade where a batch loop fires the same failure
    // toast per-item (HealthPanel batch ops were the canonical case).
    let suppressed = false;
    setToasts(prev => {
      const dup = prev.find(t =>
        t.type === type &&
        t.message === message &&
        (t.detail ?? "") === (detail ?? "") &&
        now - t.time < DEDUP_WINDOW_MS
      );
      if (dup) {
        suppressed = true;
        return prev;
      }
      // Cap visible stack at MAX_VISIBLE_TOASTS — drop the oldest
      // (which is at the bottom of the array since new items are
      // prepended). Dropped toasts still live in history.
      const next = [item, ...prev];
      if (next.length > MAX_VISIBLE_TOASTS) {
        const overflow = next.slice(MAX_VISIBLE_TOASTS);
        for (const t of overflow) {
          const ttimer = timersRef.current.get(t.id);
          if (ttimer) { clearTimeout(ttimer); timersRef.current.delete(t.id); }
        }
        return next.slice(0, MAX_VISIBLE_TOASTS);
      }
      return next;
    });

    // Always record in history (even if visually suppressed).
    setHistory(prev => [item, ...prev].slice(0, MAX_HISTORY));

    if (!suppressed) {
      const timer = setTimeout(() => dismissToast(id), TOAST_DURATION);
      timersRef.current.set(id, timer);
    }
    return id;
  }, [dismissToast]);

  const clearAll = useCallback(() => {
    setHistory([]);
  }, []);

  const dismissNotification = useCallback((id: number) => {
    setHistory(prev => prev.filter(n => n.id !== id));
  }, []);

  const markAllRead = useCallback(() => {
    setHistory(prev => prev.map(n => ({ ...n, read: true })));
  }, []);

  const unreadCount = history.filter(n => !n.read).length;

  const api: ToastAPI = {
    success: (msg, detail?) => push("success", msg, detail),
    error: (msg, detail?) => push("error", msg, detail),
    info: (msg, detail?) => push("info", msg, detail),
  };

  const state: NotificationState = {
    api, notifications: history, unreadCount, clearAll, dismissNotification, markAllRead,
  };

  return (
    <NotificationContext.Provider value={state}>
      {children}
      {/* Toast popups — top right */}
      <div className="toast-container" role="status" aria-live="polite">
        {toasts.map(t => (
          <div
            key={t.id}
            className={`toast toast-${t.type}${t.exiting ? " toast-exit" : ""}`}
            onClick={() => {
              const timer = timersRef.current.get(t.id);
              if (timer) clearTimeout(timer);
              dismissToast(t.id);
            }}
            onMouseEnter={() => {
              const timer = timersRef.current.get(t.id);
              if (timer) { clearTimeout(timer); timersRef.current.delete(t.id); }
            }}
            onMouseLeave={() => {
              const timer = setTimeout(() => dismissToast(t.id), TOAST_DURATION);
              timersRef.current.set(t.id, timer);
            }}
          >
            <span className="toast-icon">
              {t.type === "success" ? "✓" : t.type === "error" ? "✕" : "ⓘ"}
            </span>
            <div className="toast-msg">
              <span className="toast-title">{t.message}</span>
              {t.detail && <span className="toast-detail">{t.detail}</span>}
            </div>
            <span className="toast-dismiss">×</span>
          </div>
        ))}
      </div>
    </NotificationContext.Provider>
  );
}

// ── Notification Bell (for topbar) ────────────────────────

export function NotificationBell() {
  const ctx = useContext(NotificationContext);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  if (!ctx) return null;

  const { notifications, unreadCount, clearAll, dismissNotification, markAllRead } = ctx;

  const handleOpen = () => {
    setOpen(!open);
    if (!open) markAllRead();
  };

  return (
    <div className="notif-wrap" ref={ref}>
      <button className="notif-bell" onClick={handleOpen} title="Notifications">
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 14a2 2 0 0 0 4 0"/>
          <path d="M13 6a5 5 0 0 0-10 0c0 4-2 5-2 5h14s-2-1-2-5"/>
        </svg>
        {unreadCount > 0 && <span className="notif-badge">{unreadCount > 9 ? "9+" : unreadCount}</span>}
      </button>

      {open && (
        <div className="notif-drawer">
          <div className="notif-header">
            <span className="notif-header-title">Notifications</span>
            {notifications.length > 0 && (
              <button className="notif-clear" onClick={() => { clearAll(); setOpen(false); }}>
                Clear all
              </button>
            )}
          </div>
          <div className="notif-list">
            {notifications.length === 0 ? (
              <div className="notif-empty">No notifications</div>
            ) : (
              notifications.map(n => (
                <div key={n.id} className={`notif-item notif-item-${n.type}`}>
                  <span className="notif-item-icon">
                    {n.type === "success" ? "✓" : n.type === "error" ? "✕" : "ⓘ"}
                  </span>
                  <div className="notif-item-body">
                    <span className="notif-item-msg">{n.message}</span>
                    {n.detail && <span className="notif-item-detail">{n.detail}</span>}
                    <span className="notif-item-time">{formatRelative(n.time)}</span>
                  </div>
                  <button className="notif-item-dismiss" onClick={() => dismissNotification(n.id)}>×</button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function formatRelative(ts: number): string {
  const diff = Math.floor((Date.now() - ts) / 1000);
  if (diff < 5) return "just now";
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// ── Hook ──────────────────────────────────────────────────

export function useToast(): ToastAPI {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error("useToast must be used within <ToastProvider>");
  return ctx.api;
}
