"use client";

import { useState, useEffect, useRef, type FormEvent } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import Link from "next/link";
import Turnstile from "@/components/Turnstile";

const INPUT_CLASS =
  "w-full rounded-lg border border-border-glass-strong bg-bg-glass px-3 py-2 text-sm text-text-1 placeholder:text-text-3 transition-colors focus:border-accent-pink focus:outline-none";

export default function SupportBubble() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const panelRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [everOpened, setEverOpened] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  // Pre-fill from session
  useEffect(() => {
    if (session?.user?.name && !name) setName(session.user.name);
    if (session?.user?.email && !email) setEmail(session.user.email);
  }, [session]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close on Escape
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if (e.key === "Escape" && open) setOpen(false);
    }
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open]);

  // Close on outside click
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  // Hide on /support
  if (pathname === "/support") return null;

  function handleToggle() {
    setOpen((prev) => !prev);
    if (!everOpened) setEverOpened(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const subjectLine = message.trim().slice(0, 60) || "Quick support message";

    const res = await fetch("/api/support", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        email,
        category: "other",
        subject: subjectLine,
        message,
        turnstileToken,
      }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({ error: "Something went wrong" }));
      setError(data.error ?? "Something went wrong");
      setLoading(false);
      return;
    }

    setSubmitted(true);
    setLoading(false);
  }

  const hasSession = !!session?.user?.email;

  return (
    <div
      ref={panelRef}
      className="fixed bottom-6 right-6 z-50 flex flex-col items-end gap-3 max-sm:bottom-20 max-sm:right-4 pointer-events-none"
    >
      {/* Panel */}
      <div
        className={`
          w-80 max-w-[calc(100vw-2rem)] origin-bottom-right rounded-2xl
          glass-panel gradient-border shadow-2xl shadow-accent-pink/10
          transform transition-all duration-300 ease-out
          ${open
            ? "scale-100 translate-y-0 opacity-100 pointer-events-auto"
            : "scale-95 translate-y-2 opacity-0 pointer-events-none"
          }
        `}
        role="dialog"
        aria-label="Quick support"
      >
        {/* Header */}
        <div className="border-b border-border-glass px-4 py-3">
          <span className="text-sm font-semibold text-text-1">Quick Support</span>
        </div>

        {submitted ? (
          /* Success */
          <div className="p-5 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-accent-green/10">
              <svg className="h-6 w-6 text-accent-green" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <p className="text-sm font-medium text-text-1">Message sent!</p>
            <p className="mt-1 text-xs text-text-3">
              We&apos;ll reply to {email} within one business day.
            </p>
            <Link
              href="/support"
              className="mt-3 inline-block text-xs text-accent-pink transition-colors hover:text-accent-orange"
              onClick={() => setOpen(false)}
            >
              Visit support page &rarr;
            </Link>
          </div>
        ) : (
          /* Form */
          <form onSubmit={handleSubmit} className="flex flex-col gap-3 p-4">
            {!hasSession && (
              <>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={INPUT_CLASS}
                  placeholder="Your name"
                  maxLength={100}
                />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={INPUT_CLASS}
                  placeholder="Email address"
                />
              </>
            )}

            <textarea
              required
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className={`${INPUT_CLASS} resize-none`}
              placeholder="Describe your issue..."
              maxLength={4000}
            />

            <div className="flex justify-center">
              <div className="origin-center scale-[0.85]">
                <Turnstile
                  onVerify={setTurnstileToken}
                  onExpire={() => setTurnstileToken("")}
                />
              </div>
            </div>

            {error && (
              <p className="text-center text-xs text-accent-red">{error}</p>
            )}

            <button
              type="submit"
              disabled={loading || !turnstileToken}
              className="
                w-full rounded-full bg-gradient-to-r from-accent-orange via-accent-pink to-accent-purple
                px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-accent-pink/20
                transition-all hover:shadow-xl hover:shadow-accent-pink/30
                disabled:cursor-not-allowed disabled:opacity-50
              "
            >
              {loading ? "Sending..." : "Send Message"}
            </button>

            <p className="text-center text-[11px] text-text-4">
              We reply within one business day
            </p>
          </form>
        )}
      </div>

      {/* Bubble trigger */}
      <button
        onClick={handleToggle}
        aria-label={open ? "Close support" : "Open support"}
        className={`
          group relative h-14 w-14 rounded-full pointer-events-auto
          glass-panel gradient-border
          shadow-xl shadow-accent-pink/20
          transition-transform duration-200 hover:scale-105
          ${!open && !everOpened ? "support-bubble-pulse" : ""}
        `}
      >
        {open ? (
          /* X icon */
          <svg className="mx-auto h-5 w-5 text-text-2 transition-colors group-hover:text-text-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        ) : (
          /* Chat bubble icon */
          <svg className="mx-auto h-5 w-5 text-text-2 transition-colors group-hover:text-text-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zM2.25 12.76c0 1.6 1.123 2.994 2.707 3.227 1.087.16 2.185.283 3.293.369V21l4.076-4.076a1.526 1.526 0 011.037-.443 48.282 48.282 0 005.68-.494c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0012 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018z" />
          </svg>
        )}
      </button>
    </div>
  );
}
