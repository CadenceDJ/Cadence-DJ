/**
 * Toast notification system.
 *
 * Usage:
 *   import { useToast } from "./components/Toast";
 *   const toast = useToast();
 *   toast.success("Duplicates removed");
 *   toast.error("Sign-in failed — check your connection");
 *   toast.info("Scan running in background");
 */
import { createContext, useCallback, useContext, useRef, useState } from "react";
import "./Toast.css";

type ToastType = "success" | "error" | "info";

interface ToastItem {
  id: number;
  type: ToastType;
  message: string;
  exiting?: boolean;
}

interface ToastAPI {
  success: (msg: string) => void;
  error: (msg: string) => void;
  info: (msg: string) => void;
}

const ToastContext = createContext<ToastAPI | null>(null);

let nextId = 0;
const DURATION = 4000;
const EXIT_MS = 280;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: number) => {
    // Start exit animation
    setToasts(prev => prev.map(t => t.id === id ? { ...t, exiting: true } : t));
    const exitTimer = setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
      timersRef.current.delete(id);
    }, EXIT_MS);
    timersRef.current.set(id, exitTimer);
  }, []);

  const push = useCallback((type: ToastType, message: string) => {
    const id = ++nextId;
    setToasts(prev => [...prev, { id, type, message }]);
    const timer = setTimeout(() => dismiss(id), DURATION);
    timersRef.current.set(id, timer);
    return id;
  }, [dismiss]);

  const api: ToastAPI = {
    success: (msg) => push("success", msg),
    error: (msg) => push("error", msg),
    info: (msg) => push("info", msg),
  };

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-container">
        {toasts.map(t => (
          <div
            key={t.id}
            className={`toast toast-${t.type}${t.exiting ? " toast-exit" : ""}`}
            onClick={() => {
              const timer = timersRef.current.get(t.id);
              if (timer) clearTimeout(timer);
              dismiss(t.id);
            }}
          >
            <span className="toast-icon">
              {t.type === "success" ? "\u2714" : t.type === "error" ? "\u2716" : "\u2139"}
            </span>
            <span className="toast-msg">{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastAPI {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within <ToastProvider>");
  return ctx;
}
