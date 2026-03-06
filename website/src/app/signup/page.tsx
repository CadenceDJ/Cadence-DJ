"use client";

import { Suspense, useState, useCallback } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import CadenceLogo from "@/components/CadenceLogo";
import Turnstile from "@/components/Turnstile";

export default function SignupPage() {
  return (
    <Suspense>
      <SignupForm />
    </Suspense>
  );
}

function SignupForm() {
  const searchParams = useSearchParams();
  const isDesktop = searchParams.get("client") === "cadence-desktop";

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const handleTurnstile = useCallback((token: string) => setTurnstileToken(token), []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      // Create account
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, name, phone: phone || undefined, marketingOptIn, turnstileToken }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign up failed");
        setLoading(false);
        return;
      }

      // Redirect to login — user must verify email before they can sign in
      window.location.href = isDesktop
        ? "/login?client=cadence-desktop&registered=true"
        : "/login?registered=true";
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  }

  return (
    <div className="page-transition flex min-h-[calc(100vh-80px)] items-center justify-center px-4 py-16">
      <div className="glass-panel gradient-border w-full max-w-md p-8">
        {/* Logo + title */}
        <div className="mb-8 flex flex-col items-center gap-3">
          <CadenceLogo size={36} />
          <h1 className="gradient-text text-2xl font-bold tracking-tight">
            Create your account
          </h1>
          <p className="text-center text-sm text-text-2">
            Get started with Cadence for free
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label htmlFor="name" className="mb-1.5 block text-sm font-medium text-text-2">
              Name <span className="text-text-3">(optional)</span>
            </label>
            <input
              id="name"
              type="text"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="
                w-full rounded-lg border border-border-glass-strong
                bg-bg-glass px-4 py-2.5 text-sm text-text-1
                placeholder:text-text-3
                transition-colors focus:border-accent-pink focus:outline-none
              "
              placeholder="DJ Name"
            />
          </div>

          <div>
            <label htmlFor="phone" className="mb-1.5 block text-sm font-medium text-text-2">
              Phone <span className="text-text-3">(optional)</span>
            </label>
            <input
              id="phone"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="
                w-full rounded-lg border border-border-glass-strong
                bg-bg-glass px-4 py-2.5 text-sm text-text-1
                placeholder:text-text-3
                transition-colors focus:border-accent-pink focus:outline-none
              "
              placeholder="+1 (555) 123-4567"
            />
          </div>

          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-text-2">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="
                w-full rounded-lg border border-border-glass-strong
                bg-bg-glass px-4 py-2.5 text-sm text-text-1
                placeholder:text-text-3
                transition-colors focus:border-accent-pink focus:outline-none
              "
              placeholder="you@example.com"
            />
          </div>

          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-text-2">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="
                w-full rounded-lg border border-border-glass-strong
                bg-bg-glass px-4 py-2.5 text-sm text-text-1
                placeholder:text-text-3
                transition-colors focus:border-accent-pink focus:outline-none
              "
              placeholder="At least 8 characters"
            />
          </div>

          {/* Checkboxes */}
          <div className="flex flex-col gap-3 mt-1">
            <label className="flex items-start gap-3 cursor-pointer group">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="
                  mt-0.5 h-4 w-4 rounded border-border-glass-strong
                  bg-bg-glass text-accent-pink
                  focus:ring-accent-pink focus:ring-offset-0
                  accent-[var(--accent-pink)]
                "
              />
              <span className="text-xs text-text-3 leading-relaxed">
                I agree to the{" "}
                <Link href="/terms" target="_blank" className="text-accent-pink hover:text-accent-orange transition-colors">
                  Terms &amp; Conditions
                </Link>{" "}
                and{" "}
                <Link href="/privacy" target="_blank" className="text-accent-pink hover:text-accent-orange transition-colors">
                  Privacy Policy
                </Link>
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer group">
              <input
                type="checkbox"
                checked={marketingOptIn}
                onChange={(e) => setMarketingOptIn(e.target.checked)}
                className="
                  mt-0.5 h-4 w-4 rounded border-border-glass-strong
                  bg-bg-glass text-accent-pink
                  focus:ring-accent-pink focus:ring-offset-0
                  accent-[var(--accent-pink)]
                "
              />
              <span className="text-xs text-text-3 leading-relaxed">
                I&apos;d like to receive marketing emails &amp; SMS about product updates, tips, and offers
              </span>
            </label>
          </div>

          <Turnstile onVerify={handleTurnstile} className="flex justify-center" />

          {error && (
            <p className="rounded-lg bg-accent-red/10 px-3 py-2 text-sm text-accent-red">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || !acceptedTerms}
            className="
              mt-2 rounded-full py-2.5 text-sm font-semibold text-white
              bg-gradient-to-r from-accent-orange via-accent-pink to-accent-purple
              shadow-lg shadow-accent-pink/20
              transition-opacity hover:opacity-90
              disabled:opacity-50 disabled:cursor-not-allowed
            "
          >
            {loading ? "Creating account…" : "Create Account"}
          </button>
        </form>

        {/* OAuth divider + buttons */}
        <div className="mt-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-border-glass" />
          <span className="text-xs text-text-3">or sign up with</span>
          <div className="h-px flex-1 bg-border-glass" />
        </div>

        <div className="mt-4 flex flex-col gap-3">
          <button
            type="button"
            onClick={() => signIn("google", { callbackUrl: isDesktop ? "/login?client=cadence-desktop" : "/account" })}
            className="
              flex items-center justify-center gap-3 rounded-full py-2.5
              border border-border-glass-strong bg-bg-glass
              text-sm font-medium text-text-1
              transition-colors hover:bg-bg-glass-hover
            "
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
            </svg>
            Continue with Google
          </button>

        </div>

        {/* Footer link */}
        <p className="mt-6 text-center text-sm text-text-3">
          Already have an account?{" "}
          <Link
            href={isDesktop ? "/login?client=cadence-desktop" : "/login"}
            className="font-medium text-accent-pink transition-colors hover:text-accent-orange"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
