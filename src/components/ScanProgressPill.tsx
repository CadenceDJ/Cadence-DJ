import { useState, useEffect, useRef } from "react";
import { ScanState } from "../AppShell";

interface Props {
  scan: ScanState;
  isOnHealthScreen: boolean;
  onClickReady: () => void;
}

const TOAST_DURATION = 5000; // ms before auto-dismiss

export default function ScanProgressPill({ scan, isOnHealthScreen, onClickReady }: Props) {
  const [toastVisible, setToastVisible] = useState(false);
  const [toastLeaving, setToastLeaving] = useState(false);
  const [progress,     setProgress]     = useState(100);
  const timerRef  = useRef<ReturnType<typeof setInterval> | null>(null);
  const mountedAt = useRef<number>(0);

  // Show toast when scan completes and we're NOT already on health screen
  useEffect(() => {
    if (scan.status !== "done" || isOnHealthScreen) return;
    setToastVisible(true);
    setToastLeaving(false);
    setProgress(100);
    mountedAt.current = performance.now();

    // Countdown progress bar
    timerRef.current = setInterval(() => {
      const elapsed = performance.now() - mountedAt.current;
      const pct = Math.max(0, 100 - (elapsed / TOAST_DURATION) * 100);
      setProgress(pct);
      if (pct <= 0) dismiss();
    }, 50);

    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [scan.status, isOnHealthScreen]);

  // If user navigates to health screen while toast is up, remove it
  useEffect(() => {
    if (isOnHealthScreen && toastVisible) dismiss();
  }, [isOnHealthScreen, toastVisible]);

  const dismiss = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setToastLeaving(true);
    setTimeout(() => { setToastVisible(false); setToastLeaving(false); }, 340);
  };

  const handleClick = () => { onClickReady(); dismiss(); };

  // Progress bar during scan (not done yet)
  if (scan.status === "running" && !isOnHealthScreen) {
    const pct = Math.round(scan.progress);
    const circ = 2 * Math.PI * 9;
    const dash = (pct / 100) * circ;
    return (
      <div className="scan-pill" style={{ top: 8, right: 14 }}>
        <div className="scan-pill-ring">
          <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
            <circle cx="11" cy="11" r="9" stroke="var(--border-strong)" strokeWidth="2" fill="none"/>
            <circle cx="11" cy="11" r="9" stroke="var(--accent)" strokeWidth="2" fill="none"
              strokeDasharray={`${dash} ${circ - dash}`} strokeLinecap="round"
              style={{ transform:"rotate(-90deg)", transformOrigin:"50% 50%" }}/>
          </svg>
        </div>
        <div>
          <div className="scan-pill-text">{pct}%</div>
          <div className="scan-pill-sub">{scan.phase}</div>
        </div>
      </div>
    );
  }

  // Toast notification when scan is done
  if (!toastVisible) return null;

  return (
    <div
      className={`scan-toast ${toastLeaving ? "scan-toast-out" : "scan-toast-in"}`}
      role="alert"
      aria-live="polite"
    >
      {/* Countdown bar at bottom of toast */}
      <div className="scan-toast-bar">
        <div className="scan-toast-bar-fill" style={{ width: `${progress}%` }}/>
      </div>

      <div className="scan-toast-icon">
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
          <circle cx="9" cy="9" r="8" stroke="var(--accent)" strokeWidth="1.5" fill="rgba(10,132,255,.14)"/>
          <path d="M5.5 9 L7.5 11 L12.5 6.5"
            stroke="var(--accent)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </div>

      <div className="scan-toast-body" onClick={handleClick} role="button" style={{ cursor:"pointer" }}>
        <div className="scan-toast-title">Library scan complete</div>
        <div className="scan-toast-sub">Tap to view health results →</div>
      </div>

      <button className="scan-toast-close" onClick={dismiss} aria-label="Dismiss">
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
          <path d="M1 1 L9 9 M9 1 L1 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
        </svg>
      </button>
    </div>
  );
}
