"use client";

import { useState, useCallback } from "react";

export type ToastVariant = "success" | "error" | "info";

export interface Toast {
  id: string;
  message: string;
  variant: ToastVariant;
}

let listeners: Array<(t: Toast) => void> = [];
let counter = 0;

function emit(message: string, variant: ToastVariant) {
  const t: Toast = { id: String(++counter), message, variant };
  listeners.forEach((fn) => fn(t));
}

/** Imperative toast API — works outside of React components */
export const toast = {
  success: (msg: string) => emit(msg, "success"),
  error: (msg: string) => emit(msg, "error"),
  info: (msg: string) => emit(msg, "info"),
};

/** Hook to subscribe to toast events */
export function useToastStore() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const subscribe = useCallback((fn: (t: Toast) => void) => {
    listeners.push(fn);
    return () => {
      listeners = listeners.filter((l) => l !== fn);
    };
  }, []);

  const add = useCallback((t: Toast) => {
    setToasts((prev) => [...prev, t]);
  }, []);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return { toasts, add, dismiss, subscribe };
}
