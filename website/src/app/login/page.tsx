"use client";

import { Suspense, useState, useCallback } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import CadenceLogo from "@/components/CadenceLogo";
import Turnstile from "@/components/Turnstile";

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
  const justRegistered = searchParams.get("registered") === "true";
  const callbackUrl = searchParams.get("callbackUrl") || "/account";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [desktopDone, setDesktopDone] = useState(false);
  const handleTurnstile = useCallback((token: string) => setTurnstileToken(token), []);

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
          setError(data.error || "Sign in failed");
          setLoading(false);
          return;
        }

        // Show success screen, then fire deep link after a beat so user sees it
        setDesktopDone(true);
        setLoading(false);
        const deepLink = data.redirectUrl;
        // Short delay so the success screen renders before the deep link fires
        setTimeout(() => { window.location.href = deepLink; }, 600);
        // Close the tab after 3 seconds
        const tryClose = () => {
          try { window.open("", "_self"); } catch {}
          try { window.close(); } catch {}
        };
        setTimeout(tryClose, 3000);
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
        return;
      }

      window.location.href = callbackUrl;
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  }

  return (
    <div className="page-transition flex min-h-[calc(100vh-80px)] items-center justify-center px-4 py-16">
      {desktopDone ? (
        <div className="glass-panel gradient-border w-full max-w-md p-8 text-center">
          <div className="mb-6 flex flex-col items-center gap-3">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-green-500/10">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="rgb(74,222,128)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
            </div>
            <h1 className="gradient-text text-2xl font-bold tracking-tight">
              You&apos;re signed in!
            </h1>
            <p className="text-sm text-text-2">
              Return to the Cadence app. You can close this tab.
            </p>
          </div>
        </div>
      ) : (
      <div className="glass-panel gradient-border w-full max-w-md p-8">
        {/* Logo + title */}
        <div className="mb-8 flex flex-col items-center gap-3">
          <CadenceLogo size={36} />
          <h1 className="gradient-text text-2xl font-bold tracking-tight">
            Sign in to Cadence
          </h1>
          {isDesktop && (
            <p className="text-center text-sm text-text-2">
              Sign in to connect your desktop app
            </p>
          )}
        </div>

        {justRegistered && (
          <div className="mb-4 rounded-lg bg-green-500/10 border border-green-500/20 px-3 py-3 text-center">
            <p className="text-sm text-green-400 font-medium">Account created! Sign in below.</p>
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
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="
                w-full rounded-lg border border-border-glass-strong
                bg-bg-glass px-4 py-2.5 text-sm text-text-1
                placeholder:text-text-3
                transition-colors focus:border-accent-pink focus:outline-none
              "
              placeholder="••••••••"
            />
          </div>

          <div className="flex justify-end">
            <Link
              href="/forgot-password"
              className="text-sm text-text-3 transition-colors hover:text-accent-pink"
            >
              Forgot password?
            </Link>
          </div>

          <Turnstile onVerify={handleTurnstile} className="flex justify-center" />

          {error && (
            <p className="rounded-lg bg-accent-red/10 px-3 py-2 text-sm text-accent-red">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="
              mt-2 rounded-full py-2.5 text-sm font-semibold text-white
              bg-gradient-to-r from-accent-orange via-accent-pink to-accent-purple
              shadow-lg shadow-accent-pink/20
              transition-opacity hover:opacity-90
              disabled:opacity-50 disabled:cursor-not-allowed
            "
          >
            {loading ? "Signing in…" : "Sign In"}
          </button>
        </form>

        {/* OAuth divider + buttons */}
        <div className="mt-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-border-glass" />
          <span className="text-xs text-text-3">or continue with</span>
          <div className="h-px flex-1 bg-border-glass" />
        </div>

        <div className="mt-4 flex flex-col gap-3">
          <button
            type="button"
            onClick={() => signIn("google", { callbackUrl })}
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
