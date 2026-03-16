"use client";

import { useState, useEffect } from "react";
import Link from "next/link";

const STORAGE_KEY = "cadence_cookie_consent";

export default function CookieConsent() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const consent = localStorage.getItem(STORAGE_KEY);
    if (!consent) {
      const timer = setTimeout(() => setVisible(true), 2000);
      return () => clearTimeout(timer);
    }
  }, []);

  function accept() {
    localStorage.setItem(STORAGE_KEY, "accepted");
    setVisible(false);
  }

  function decline() {
    localStorage.setItem(STORAGE_KEY, "declined");
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <div className="fixed bottom-5 left-5 z-[90] pointer-events-none animate-in slide-in-from-bottom-3 fade-in duration-700">
      <div className="pointer-events-auto inline-flex items-center gap-4 rounded-xl border border-border-hover bg-bg-elevated pl-5 pr-2 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.4)]">
        <p className="text-[13px] text-text-2">
          Cookies for sign-in &amp; analytics.{" "}
          <Link
            href="/privacy"
            className="text-text-3 hover:text-text-1 transition-colors underline underline-offset-2"
          >
            Privacy
          </Link>
        </p>

        <div className="flex items-center gap-1.5">
          <button
            onClick={accept}
            className="rounded-lg bg-bg-hover px-3.5 py-1.5 text-xs font-medium text-text-1 transition-colors hover:bg-border-default"
          >
            OK
          </button>
          <button
            onClick={decline}
            className="rounded-lg px-3 py-1.5 text-xs text-text-3 transition-colors hover:text-text-1"
          >
            Decline
          </button>
        </div>
      </div>
    </div>
  );
}
