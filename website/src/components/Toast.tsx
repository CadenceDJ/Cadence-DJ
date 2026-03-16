"use client";

import { useEffect, useRef } from "react";
import { useToastStore, type Toast as ToastType } from "@/lib/use-toast";

const DISMISS_MS = 4000;

const variantStyles: Record<ToastType["variant"], string> = {
  success: "border-accent-green/30 bg-accent-green/10 text-accent-green",
  error: "border-accent-red/30 bg-accent-red/10 text-accent-red",
  info: "border-accent-purple/30 bg-accent-purple/10 text-accent-purple",
};

function ToastItem({
  toast,
  onDismiss,
}: {
  toast: ToastType;
  onDismiss: () => void;
}) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, DISMISS_MS);
    return () => clearTimeout(timer);
  }, [onDismiss]);

  return (
    <button
      onClick={onDismiss}
      className={`pointer-events-auto w-full max-w-sm rounded-lg border px-4 py-3 text-sm font-medium shadow-[0_8px_24px_rgba(0,0,0,0.4)] transition-all animate-in slide-in-from-top-2 fade-in ${variantStyles[toast.variant]}`}
    >
      {toast.message}
    </button>
  );
}

export default function Toaster() {
  const { toasts, add, dismiss, subscribe } = useToastStore();
  const subRef = useRef(false);

  useEffect(() => {
    if (subRef.current) return;
    subRef.current = true;
    return subscribe(add);
  }, [subscribe, add]);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-4 right-4 z-[100] flex flex-col gap-2 pointer-events-none">
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} onDismiss={() => dismiss(t.id)} />
      ))}
    </div>
  );
}
