"use client";

import { useState, useEffect, useRef, type FormEvent } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import Turnstile from "@/components/Turnstile";

const INPUT_CLASS =
  "w-full rounded-lg border border-border-hover bg-bg-elevated px-3 py-2 text-sm text-text-1 placeholder:text-text-3 transition-colors focus:border-accent-pink focus:outline-none";

export default function SupportBubble() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const panelRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [everOpened, setEverOpened] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [showTurnstile, setShowTurnstile] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (session?.user?.name && !name) setName(session.user.name);
    if (session?.user?.email && !email) setEmail(session.user.email);
  }, [session]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (open) {
      const input = panelRef.current?.querySelector<HTMLElement>("#bubble-name");
      input?.focus();
    }
  }, [open]);

  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if (e.key === "Escape" && open) {
        setOpen(false);
        return;
      }
      if (e.key === "Tab" && open && panelRef.current) {
        const focusable = panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open]);

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  if (pathname === "/support" || pathname === "/contact") return null;

  function handleToggle() {
    const willOpen = !open;
    setOpen(willOpen);
    if (!everOpened) setEverOpened(true);
    if (willOpen && !showTurnstile) setShowTurnstile(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const subjectLine = `Contact: ${message.trim().slice(0, 60) || "Quick message"}`;

    const res = await fetch("/api/support", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        email,
        category: "other",
        subject: subjectLine,
        message: phone ? `Phone: ${phone}\n\n${message}` : message,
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

  return (
    <div
      ref={panelRef}
      className="fixed bottom-6 right-6 z-50 flex flex-col items-end gap-3 max-sm:bottom-20 max-sm:right-4 pointer-events-none"
    >
      <div
        className={`
          w-[340px] max-w-[calc(100vw-2rem)] origin-bottom-right rounded-xl
          bg-bg-elevated border border-border-hover shadow-[0_16px_48px_rgba(0,0,0,0.5)]
          transform transition-all duration-300 ease-out
          ${open
            ? "scale-100 translate-y-0 opacity-100 pointer-events-auto"
            : "scale-95 translate-y-2 opacity-0 pointer-events-none"
          }
        `}
        role="dialog"
        aria-modal="true"
        aria-label="Contact us"
      >
        <div className="border-b border-border-default px-5 py-3.5">
          <span className="text-sm font-semibold text-text-1">Contact Us</span>
          <p className="mt-0.5 text-[11px] text-text-3">We reply within one business day</p>
        </div>

        {submitted ? (
          <div className="p-6 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-accent-green/10">
              <svg className="h-6 w-6 text-accent-green" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <p className="text-sm font-medium text-text-1">Message sent!</p>
            <p className="mt-1 text-xs text-text-3">
              We&apos;ll reply to {email} shortly.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3 p-4">
            <div>
              <label htmlFor="bubble-name" className="mb-1 block text-xs font-medium text-text-2">Name</label>
              <input id="bubble-name" type="text" required value={name} onChange={(e) => setName(e.target.value)} className={INPUT_CLASS} placeholder="Your name" maxLength={100} />
            </div>
            <div>
              <label htmlFor="bubble-email" className="mb-1 block text-xs font-medium text-text-2">Email</label>
              <input id="bubble-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT_CLASS} placeholder="you@example.com" />
            </div>
            <div>
              <label htmlFor="bubble-phone" className="mb-1 block text-xs font-medium text-text-2">
                Phone <span className="text-text-4">(optional)</span>
              </label>
              <input id="bubble-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={INPUT_CLASS} placeholder="+1 (555) 000-0000" maxLength={20} />
            </div>
            <div>
              <label htmlFor="bubble-message" className="mb-1 block text-xs font-medium text-text-2">Message</label>
              <textarea id="bubble-message" required rows={3} value={message} onChange={(e) => setMessage(e.target.value)} className={`${INPUT_CLASS} resize-none`} placeholder="How can we help?" maxLength={4000} />
            </div>

            {showTurnstile && (
              <div className="flex justify-center">
                <div className="origin-center scale-[0.85]">
                  <Turnstile onVerify={setTurnstileToken} onExpire={() => setTurnstileToken("")} />
                </div>
              </div>
            )}

            {error && <p className="text-center text-xs text-accent-red">{error}</p>}

            <button
              type="submit"
              disabled={loading || !turnstileToken}
              className="w-full rounded-[10px] bg-accent-pink px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "Sending..." : "Send Message"}
            </button>
          </form>
        )}
      </div>

      <button
        onClick={handleToggle}
        aria-label={open ? "Close contact form" : "Contact us"}
        className={`
          group relative h-14 w-14 rounded-full pointer-events-auto
          bg-bg-elevated border border-border-hover
          shadow-[0_8px_24px_rgba(0,0,0,0.4)]
          transition-transform duration-200 hover:scale-105
          ${!open && !everOpened ? "support-bubble-pulse" : ""}
        `}
      >
        {open ? (
          <svg className="mx-auto h-5 w-5 text-text-2 transition-colors group-hover:text-text-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        ) : (
          <svg className="mx-auto h-5 w-5 text-text-2 transition-colors group-hover:text-text-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" />
          </svg>
        )}
      </button>
    </div>
  );
}
