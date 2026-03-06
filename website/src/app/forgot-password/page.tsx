"use client";

import { useState } from "react";
import Link from "next/link";
import CadenceLogo from "@/components/CadenceLogo";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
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
    <div className="page-transition flex min-h-[calc(100vh-80px)] items-center justify-center px-4 py-16">
      <div className="glass-panel gradient-border w-full max-w-md p-8">
        <div className="mb-8 flex flex-col items-center gap-3">
          <CadenceLogo size={36} />
          <h1 className="gradient-text text-2xl font-bold tracking-tight">
            Reset your password
          </h1>
        </div>

        {submitted ? (
          <div className="space-y-4 text-center">
            <p className="text-sm text-text-2">
              If an account exists with that email, you&apos;ll receive a
              password reset link shortly. Check your inbox.
            </p>
            <Link
              href="/login"
              className="inline-block text-sm font-medium text-accent-pink transition-colors hover:text-accent-orange"
            >
              Back to sign in
            </Link>
          </div>
        ) : (
          <>
            <p className="mb-6 text-center text-sm text-text-2">
              Enter your email and we&apos;ll send you a link to reset your password.
            </p>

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
                {loading ? "Sending..." : "Send Reset Link"}
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-text-3">
              Remember your password?{" "}
              <Link
                href="/login"
                className="font-medium text-accent-pink transition-colors hover:text-accent-orange"
              >
                Sign in
              </Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
