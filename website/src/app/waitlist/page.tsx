"use client";

import { useState, useCallback, type FormEvent } from "react";
import Link from "next/link";
import GlassCard from "@/components/GlassCard";
import Button from "@/components/Button";
import Turnstile from "@/components/Turnstile";

export default function WaitlistPage() {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const handleTurnstile = useCallback((token: string) => setTurnstileToken(token), []);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!email) return;

    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, turnstileToken }),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Something went wrong");
        setLoading(false);
        return;
      }

      setSubmitted(true);
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  }

  return (
    <section className="flex min-h-[80vh] flex-col items-center justify-center px-6 py-32">
      <div className="w-full max-w-md">
        <GlassCard>
          <div className="space-y-6 p-2 text-center sm:p-4">
            {submitted ? (
              /* ── Success state ────────────────────────── */
              <div className="space-y-6 py-6">
                {/* Animated checkmark */}
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-accent-green/10">
                  <svg
                    className="h-8 w-8 text-accent-green"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2.5}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                </div>

                <div className="space-y-2">
                  <h1 className="gradient-text text-2xl font-bold tracking-tight">
                    You&apos;re on the list!
                  </h1>
                  <p className="text-sm text-text-2">
                    We&apos;ll email you when your beta invite is ready. Keep an
                    eye on your inbox.
                  </p>
                </div>

                {/* What to expect */}
                <div className="mx-auto max-w-xs space-y-3 pt-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">
                    What to expect
                  </p>
                  <ul className="space-y-2 text-left text-xs text-text-2">
                    <li className="flex items-start gap-2">
                      <span className="mt-0.5 text-accent-pink shrink-0">✦</span>
                      <span>Early access invite when your spot opens</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="mt-0.5 text-accent-orange shrink-0">✦</span>
                      <span>Product updates &amp; launch announcements</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="mt-0.5 text-accent-purple shrink-0">✦</span>
                      <span>No spam — we only email about Cadence</span>
                    </li>
                  </ul>
                </div>

                <Button href="/" variant="ghost" size="md" className="mt-2">
                  Back to Home
                </Button>
              </div>
            ) : (
              /* ── Form state ───────────────────────────── */
              <>
                <div className="space-y-2">
                  <h1 className="text-3xl font-extrabold tracking-tight text-text-1">
                    Join the Waitlist
                  </h1>
                  <p className="text-text-2">
                    Cadence is in invite-only beta. We&apos;ll email you when
                    your spot opens up.
                  </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                  <label htmlFor="email" className="sr-only">
                    Email address
                  </label>
                  <input
                    id="email"
                    type="email"
                    required
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-border-default bg-[var(--bg-surface)] px-4 py-3 text-text-1 placeholder:text-text-3 focus:border-accent-pink focus:outline-none focus:ring-1 focus:ring-accent-pink"
                  />
                  <Turnstile onVerify={handleTurnstile} className="flex justify-center" />
                  {error && (
                    <p className="rounded-lg bg-accent-red/10 px-3 py-2 text-sm text-accent-red">
                      {error}
                    </p>
                  )}
                  <Button
                    variant="primary"
                    size="lg"
                    className="w-full"
                    type="submit"
                    disabled={loading}
                  >
                    {loading ? "Joining..." : "Join the Waitlist"}
                  </Button>
                </form>

                <p className="text-xs leading-relaxed text-text-3">
                  We&apos;ll only email you about Cadence. No spam, ever.{" "}
                  <Link
                    href="/privacy"
                    className="underline underline-offset-2 transition-colors hover:text-text-2"
                  >
                    Privacy Policy
                  </Link>
                </p>
              </>
            )}
          </div>
        </GlassCard>
      </div>
    </section>
  );
}
