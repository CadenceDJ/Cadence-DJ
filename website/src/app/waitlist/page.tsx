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
        <GlassCard gradientBorder>
          <div className="space-y-6 p-2 text-center sm:p-4">
            {submitted ? (
              /* ── Success state ────────────────────────── */
              <div className="space-y-4 py-8">
                <p className="text-3xl" role="img" aria-label="Checkmark">
                  &#10003;
                </p>
                <h1 className="text-2xl font-bold text-[var(--text-1)]">
                  You&apos;re on the list!
                </h1>
                <p className="text-[var(--text-2)]">
                  We&apos;ll email you when Cadence is ready. Keep an eye on
                  your inbox.
                </p>
              </div>
            ) : (
              /* ── Form state ───────────────────────────── */
              <>
                <div className="space-y-2">
                  <h1 className="text-3xl font-extrabold tracking-tight text-[var(--text-1)]">
                    Get Early Access
                  </h1>
                  <p className="text-[var(--text-2)]">
                    Be the first to try Cadence. We&apos;ll email you when
                    it&apos;s ready.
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
                    className="w-full rounded-xl border border-[var(--border-glass)] bg-[var(--bg-surface)] px-4 py-3 text-[var(--text-1)] placeholder:text-[var(--text-3)] focus:border-accent-pink focus:outline-none focus:ring-1 focus:ring-accent-pink"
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

                <p className="text-xs leading-relaxed text-[var(--text-3)]">
                  We&apos;ll only email you about Cadence. No spam, ever.{" "}
                  <Link
                    href="/privacy"
                    className="underline underline-offset-2 transition-colors hover:text-[var(--text-2)]"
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
