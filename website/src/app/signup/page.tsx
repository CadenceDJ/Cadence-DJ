"use client";

import { Suspense, useState, useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import CadenceLogo from "@/components/CadenceLogo";
import Turnstile, { type TurnstileHandle } from "@/components/Turnstile";
import { detectCountryFromLocale } from "@/lib/countries";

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
  const inviteToken = searchParams.get("invite");
  const prefilledEmail = searchParams.get("email");

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState(prefilledEmail || "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [betaInterest, setBetaInterest] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [country, setCountry] = useState("");
  const turnstileRef = useRef<TurnstileHandle>(null);
  const handleTurnstile = useCallback((token: string) => setTurnstileToken(token), []);

  /** Reset Turnstile so the next submission gets a fresh single-use token. */
  function resetCaptcha() {
    setTurnstileToken("");
    turnstileRef.current?.reset();
  }

  // Auto-detect country from browser locale on first load
  useEffect(() => {
    const detected = detectCountryFromLocale();
    if (detected) setCountry(detected);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      // Create account
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          firstName: firstName || undefined,
          lastName: lastName || undefined,
          phone: phone || undefined,
          country: country || undefined,
          marketingOptIn,
          betaInterest,
          turnstileToken,
          inviteToken: inviteToken || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign up failed");
        setLoading(false);
        resetCaptcha();
        return;
      }

      // Redirect to login — user must verify email before they can sign in
      window.location.href = isDesktop
        ? "/login?client=cadence-desktop&registered=true"
        : "/login?registered=true";
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
      resetCaptcha();
    }
  }

  return (
    <div className="auth-bg page-transition flex min-h-[calc(100vh-80px)] items-center justify-center px-4 py-16">
      <div className="rounded-2xl border border-border-default bg-bg-elevated shadow-[0_8px_32px_rgba(0,0,0,0.3)] w-full max-w-md p-8 sm:p-10">
        {/* Logo + title */}
        <div className="mb-8 flex flex-col items-center gap-4">
          <CadenceLogo size={40} />
          <h1 className="gradient-text text-2xl font-bold tracking-tight">
            Create your account
          </h1>
          <p className="text-center text-sm text-text-2">
            Sign up to request beta access
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="firstName" className="mb-1.5 block text-sm font-medium text-text-2">
                First Name <span className="text-text-3">(optional)</span>
              </label>
              <input
                id="firstName"
                type="text"
                autoComplete="given-name"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                maxLength={50}
                className="
                  w-full rounded-lg border border-border-default
                  bg-[var(--bg-surface)] px-4 py-2.5 text-sm text-text-1
                  placeholder:text-text-3
                  transition-colors focus:border-accent-pink focus:outline-none
                "
                placeholder="First"
              />
            </div>
            <div>
              <label htmlFor="lastName" className="mb-1.5 block text-sm font-medium text-text-2">
                Last Name <span className="text-text-3">(optional)</span>
              </label>
              <input
                id="lastName"
                type="text"
                autoComplete="family-name"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                maxLength={50}
                className="
                  w-full rounded-lg border border-border-default
                  bg-[var(--bg-surface)] px-4 py-2.5 text-sm text-text-1
                  placeholder:text-text-3
                  transition-colors focus:border-accent-pink focus:outline-none
                "
                placeholder="Last"
              />
            </div>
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
              maxLength={30}
              className="
                w-full rounded-lg border border-border-default
                bg-[var(--bg-surface)] px-4 py-2.5 text-sm text-text-1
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
              maxLength={128}
              className="
                w-full rounded-lg border border-border-default
                bg-[var(--bg-surface)] px-4 py-2.5 text-sm text-text-1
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
            <div className="relative">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={128}
                className="
                  w-full rounded-lg border border-border-default
                  bg-[var(--bg-surface)] px-4 py-2.5 pr-10 text-sm text-text-1
                  placeholder:text-text-3
                  transition-colors focus:border-accent-pink focus:outline-none
                "
                placeholder="At least 8 characters"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-text-3 transition-colors hover:text-text-1"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/>
                    <line x1="1" y1="1" x2="23" y2="23"/>
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                    <circle cx="12" cy="12" r="3"/>
                  </svg>
                )}
              </button>
            </div>
          </div>

          {/* Checkboxes */}
          <div className="flex flex-col gap-3 mt-1">
            <label className="flex items-start gap-3 cursor-pointer group">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="
                  mt-0.5 h-4 w-4 rounded border-border-default
                  bg-[var(--bg-surface)] text-accent-pink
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
                  mt-0.5 h-4 w-4 rounded border-border-default
                  bg-[var(--bg-surface)] text-accent-pink
                  focus:ring-accent-pink focus:ring-offset-0
                  accent-[var(--accent-pink)]
                "
              />
              <span className="text-xs text-text-3 leading-relaxed">
                I&apos;d like to receive marketing emails &amp; SMS about product updates, tips, and offers
              </span>
            </label>

            {!inviteToken && (
              <label className="flex items-start gap-3 cursor-pointer group">
                <input
                  type="checkbox"
                  checked={betaInterest}
                  onChange={(e) => setBetaInterest(e.target.checked)}
                  className="
                    mt-0.5 h-4 w-4 rounded border-border-default
                    bg-[var(--bg-surface)] text-accent-pink
                    focus:ring-accent-pink focus:ring-offset-0
                    accent-[var(--accent-pink)]
                  "
                />
                <span className="text-xs text-text-3 leading-relaxed">
                  I&apos;d like to be considered for the Cadence beta
                </span>
              </label>
            )}
          </div>

          <Turnstile ref={turnstileRef} onVerify={handleTurnstile} className="flex justify-center" />

          {error && (
            <p className="rounded-lg bg-accent-red/10 px-3 py-2 text-sm text-accent-red">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || !acceptedTerms}
            className="
              mt-2 rounded-[10px] py-2.5 text-sm font-semibold text-white
              btn-gradient
              shadow-[0_4px_16px_rgba(216,92,116,0.25),0_2px_4px_rgba(232,169,62,0.15)]
              transition-all
              disabled:opacity-50 disabled:cursor-not-allowed
            "
          >
            {loading ? "Creating account…" : "Create Account"}
          </button>
        </form>

        {/* OAuth divider + buttons */}
        <div className="mt-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-border-default" />
          <span className="text-xs text-text-3">or sign up with</span>
          <div className="h-px flex-1 bg-border-default" />
        </div>

        <div className="mt-4 flex flex-col gap-3">
          <button
            type="button"
            onClick={() => signIn("apple", { callbackUrl: isDesktop ? "/login?client=cadence-desktop" : "/account" })}
            className="
              flex items-center justify-center gap-3 rounded-[10px] py-2.5
              bg-white text-black
              text-sm font-medium
              transition-all hover:bg-white/90
            "
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
              <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" fill="currentColor"/>
            </svg>
            Continue with Apple
          </button>

          <button
            type="button"
            onClick={() => signIn("google", { callbackUrl: isDesktop ? "/login?client=cadence-desktop" : "/account" })}
            className="
              flex items-center justify-center gap-3 rounded-[10px] py-2.5
              border border-border-default bg-bg-elevated
              text-sm font-medium text-text-1
              transition-all hover:bg-bg-hover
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
