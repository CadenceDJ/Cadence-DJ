"use client";

import { Suspense, useState, useCallback, useRef, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import CadenceLogo from "@/components/CadenceLogo";
import Turnstile, { type TurnstileHandle } from "@/components/Turnstile";

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const searchParams = useSearchParams();
  const isDesktop = searchParams.get("client") === "cadence-desktop";
  const isDevMode = searchParams.get("dev") === "1";
  const providerParam = searchParams.get("provider"); // "google" or "apple"
  const justRegistered = searchParams.get("registered") === "true";
  const isBetaDenied = searchParams.get("error") === "beta_access_denied";
  const callbackUrl = searchParams.get("callbackUrl") || "/account";

  // Auto-initiate OAuth when provider param is present (desktop app direct OAuth flow)
  const stateParam = searchParams.get("state");
  const [oauthRedirecting, setOauthRedirecting] = useState(false);

  /** Store desktop OAuth context in a cookie so desktop-oauth-callback can read it
   *  (NextAuth can drop callbackUrl query params during Apple's form_post flow) */
  function setDesktopOAuthCookie() {
    if (!isDesktop) return;
    const payload = JSON.stringify({ dev: isDevMode, state: stateParam ?? "" });
    document.cookie = `cadence_desktop_oauth=${encodeURIComponent(payload)}; path=/; max-age=300; SameSite=Lax`;
  }

  useEffect(() => {
    if (isDesktop && providerParam && (providerParam === "google" || providerParam === "apple") && !oauthRedirecting) {
      setOauthRedirecting(true);
      setDesktopOAuthCookie();
      signIn(providerParam, { callbackUrl: "/api/auth/desktop-oauth-callback" });
    }
  }, [isDesktop, providerParam, isDevMode, stateParam, oauthRedirecting]);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [betaDenied, setBetaDenied] = useState(isBetaDenied);
  const [loading, setLoading] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [desktopDone, setDesktopDone] = useState(false);
  const [desktopUser, setDesktopUser] = useState<{ name?: string; avatarUrl?: string } | null>(null);
  const turnstileRef = useRef<TurnstileHandle>(null);
  const handleTurnstile = useCallback((token: string) => setTurnstileToken(token), []);

  /** Reset Turnstile so the next submission gets a fresh single-use token. */
  function resetCaptcha() {
    setTurnstileToken("");
    turnstileRef.current?.reset();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      if (isDesktop) {
        // Desktop flow: authenticate via API and redirect to deep link
        const res = await fetch("/api/auth/desktop-callback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password, turnstileToken, ...(isDevMode && { dev: true }) }),
        });

        const data = await res.json();
        if (!res.ok) {
          if (data.error === "beta_access_denied") {
            setBetaDenied(true);
            setLoading(false);
          } else {
            setError(data.error || "Sign in failed");
            setLoading(false);
          }
          resetCaptcha();
          return;
        }

        // Show success screen, then fire the callback
        setDesktopUser(data.user ?? null);
        setDesktopDone(true);
        setLoading(false);
        const deepLink = data.redirectUrl;

        // Fire the callback to complete sign-in.
        // Both dev (http://127.0.0.1:...) and production (cadence://) use direct
        // navigation. Iframes from HTTPS→HTTP localhost are blocked by Private
        // Network Access in modern browsers.
        setTimeout(() => {
          window.location.href = deepLink;
        }, 600);
        // Try to close the tab after 5 seconds
        setTimeout(() => {
          try { window.close(); } catch {}
        }, 5000);
        return;
      }

      // Website flow: use NextAuth
      const result = await signIn("credentials", {
        email,
        password,
        turnstileToken,
        redirect: false,
        callbackUrl,
      });

      if (result?.error) {
        setError("Invalid email or password");
        setLoading(false);
        resetCaptcha();
        return;
      }

      window.location.href = callbackUrl;
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
      resetCaptcha();
    }
  }

  // Show a loading state while auto-redirecting to OAuth provider
  if (oauthRedirecting) {
    return (
      <div className="auth-bg page-transition flex min-h-[calc(100vh-80px)] items-center justify-center px-4 py-16">
        <div className="rounded-2xl border border-border-default bg-bg-elevated shadow-[0_8px_32px_rgba(0,0,0,0.3)] w-full max-w-md p-8 text-center">
          <div className="flex flex-col items-center gap-5">
            <CadenceLogo size={40} />
            <h1 className="gradient-text text-2xl font-bold tracking-tight">
              Connecting to {providerParam === "apple" ? "Apple" : "Google"}&hellip;
            </h1>
            <p className="text-sm text-text-2 leading-relaxed">
              You&apos;ll be redirected to sign in.
            </p>
            <div className="mt-2 h-1.5 w-1.5 animate-pulse rounded-full bg-accent-pink" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-bg page-transition flex min-h-[calc(100vh-80px)] items-center justify-center px-4 py-16">
      {desktopDone ? (
        <div className="rounded-2xl border border-border-default bg-bg-elevated shadow-[0_8px_32px_rgba(0,0,0,0.3)] w-full max-w-md p-8 text-center">
          <div className="flex flex-col items-center gap-5">
            <CadenceLogo size={40} />
            {/* User avatar with success ring */}
            <div className="relative">
              {desktopUser?.avatarUrl ? (
                <Image
                  src={desktopUser.avatarUrl}
                  alt=""
                  width={64}
                  height={64}
                  className="rounded-full ring-2 ring-accent-green/40"
                />
              ) : (
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-accent-pink text-xl font-bold text-white ring-2 ring-accent-green/40">
                  {(desktopUser?.name?.[0] ?? email[0] ?? "U").toUpperCase()}
                </span>
              )}
              <div className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-accent-green ring-2 ring-bg-base">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
              </div>
            </div>
            <div className="space-y-2">
              <h1 className="gradient-text text-2xl font-bold tracking-tight">
                You&apos;re signed in!
              </h1>
              {desktopUser?.name && (
                <p className="text-sm font-medium text-text-1">{desktopUser.name}</p>
              )}
              <p className="text-sm text-text-2 leading-relaxed">
                Redirecting to the Cadence app&hellip;
              </p>
            </div>
            <div className="mt-2 flex items-center gap-2 text-xs text-text-3">
              <div className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent-green" />
              Connected
            </div>
          </div>
        </div>
      ) : (
      <div className="rounded-2xl border border-border-default bg-bg-elevated shadow-[0_8px_32px_rgba(0,0,0,0.3)] w-full max-w-md p-8 sm:p-10">
        {/* Logo + title */}
        <div className="mb-8 flex flex-col items-center gap-4">
          <CadenceLogo size={40} />
          <h1 className="gradient-text text-2xl font-bold tracking-tight">
            Sign in to Cadence
          </h1>
          {isDesktop && (
            <p className="text-center text-sm text-text-2">
              Connect to your Desktop App
            </p>
          )}
        </div>

        {betaDenied && (
          <div className="mb-4 rounded-lg bg-accent-orange/10 border border-accent-orange/20 px-4 py-4 text-center">
            <p className="text-sm font-medium text-accent-orange">
              You&apos;re on the waitlist!
            </p>
            <p className="mt-1 text-xs text-text-2">
              We&apos;ll notify you when your beta access is ready.
            </p>
          </div>
        )}

        {justRegistered && !betaDenied && (
          <div className="mb-4 rounded-lg bg-accent-green/10 border border-accent-green/20 px-4 py-4 text-center">
            <p className="text-sm text-accent-green font-medium">Account created!</p>
            <p className="mt-1 text-xs text-text-2">
              Check your email to verify your address, then sign in below.
            </p>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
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
                transition-colors focus:border-accent-pink focus:outline-none focus:ring-1 focus:ring-accent-pink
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
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={128}
                className="
                  w-full rounded-lg border border-border-default
                  bg-[var(--bg-surface)] px-4 py-2.5 pr-10 text-sm text-text-1
                  placeholder:text-text-3
                  transition-colors focus:border-accent-pink focus:outline-none focus:ring-1 focus:ring-accent-pink
                "
                placeholder="••••••••"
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

          <div className="flex justify-end">
            <Link
              href="/forgot-password"
              className="text-sm text-text-3 transition-colors hover:text-accent-pink"
            >
              Forgot password?
            </Link>
          </div>

          <Turnstile ref={turnstileRef} onVerify={handleTurnstile} className="flex justify-center" />

          {error && (
            <p className="rounded-lg bg-accent-red/10 px-3 py-2 text-sm text-accent-red">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="
              mt-2 rounded-[10px] py-2.5 text-sm font-semibold text-white
              btn-gradient
              shadow-[0_4px_16px_rgba(216,92,116,0.25),0_2px_4px_rgba(232,169,62,0.15)]
              transition-all
              disabled:opacity-50 disabled:cursor-not-allowed
            "
          >
            {loading ? "Signing in…" : "Sign In"}
          </button>
        </form>

        {/* OAuth divider + buttons */}
        <>
          <div className="mt-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-border-default" />
            <span className="text-xs text-text-3">or continue with</span>
            <div className="h-px flex-1 bg-border-default" />
          </div>

          <div className="mt-4 flex flex-col gap-3">
            <button
              type="button"
              onClick={() => {
                if (isDesktop) {
                  setDesktopOAuthCookie();
                  signIn("apple", { callbackUrl: "/api/auth/desktop-oauth-callback" });
                } else {
                  signIn("apple", { callbackUrl });
                }
              }}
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
              onClick={() => {
                if (isDesktop) {
                  setDesktopOAuthCookie();
                  signIn("google", { callbackUrl: "/api/auth/desktop-oauth-callback" });
                } else {
                  signIn("google", { callbackUrl });
                }
              }}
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
        </>

        {/* Footer link */}
        <p className="mt-6 text-center text-sm text-text-3">
          Don&apos;t have an account?{" "}
          <Link
            href={isDesktop ? "/signup?client=cadence-desktop" : "/signup"}
            className="font-medium text-accent-pink transition-colors hover:text-accent-orange"
          >
            Sign up
          </Link>
        </p>
      </div>
      )}
    </div>
  );
}
