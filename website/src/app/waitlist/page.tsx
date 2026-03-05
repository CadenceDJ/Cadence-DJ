"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import GlassCard from "@/components/GlassCard";
import Button from "@/components/Button";

export default function WaitlistPage() {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!email) return;

    // ──────────────────────────────────────────────────
    // TODO: Replace with your real backend call.
    // Examples:
    //   - POST to a Mailchimp / ConvertKit endpoint
    //   - Insert into Supabase `waitlist` table
    //   - Call a Next.js API route (/api/waitlist)
    // ──────────────────────────────────────────────────

    setSubmitted(true);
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
                  <Button
                    variant="primary"
                    size="lg"
                    className="w-full"
                    type="submit"
                  >
                    Join the Waitlist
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
