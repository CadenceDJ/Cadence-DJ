"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import CadenceLogo from "@/components/CadenceLogo";

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordForm />
    </Suspense>
  );
}

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (password.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords don't match");
      return;
    }

    setLoading(true);

    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Something went wrong");
        setLoading(false);
        return;
      }

      setSuccess(true);
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <div className="auth-bg page-transition flex min-h-[calc(100vh-80px)] items-center justify-center px-4 py-16">
        <div className="rounded-2xl border border-border-default bg-bg-elevated shadow-[0_8px_32px_rgba(0,0,0,0.3)] w-full max-w-md p-8 sm:p-10 text-center">
          <CadenceLogo size={40} />
          <p className="mt-6 text-sm text-text-2">
            Invalid reset link. Please request a new one.
          </p>
          <Link
            href="/forgot-password"
            className="mt-4 inline-block text-sm font-medium text-accent-pink transition-colors hover:text-accent-orange"
          >
            Request new reset link
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-bg page-transition flex min-h-[calc(100vh-80px)] items-center justify-center px-4 py-16">
      <div className="rounded-2xl border border-border-default bg-bg-elevated shadow-[0_8px_32px_rgba(0,0,0,0.3)] w-full max-w-md p-8 sm:p-10">
        <div className="mb-8 flex flex-col items-center gap-4">
          <CadenceLogo size={40} />
          <h1 className="gradient-text text-2xl font-bold tracking-tight">
            Set new password
          </h1>
        </div>

        {success ? (
          <div className="space-y-4 text-center">
            <p className="text-sm text-text-2">
              Your password has been reset successfully.
            </p>
            <Link
              href="/login"
              className="
                mt-2 inline-block rounded-[10px] px-8 py-2.5 text-sm font-semibold text-white
                bg-accent-pink
                shadow-[0_2px_8px_rgba(216,92,116,0.2)]
                transition-opacity hover:opacity-90
              "
            >
              Sign in
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-text-2">
                New password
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
                  w-full rounded-lg border border-border-default
                  bg-[var(--bg-surface)] px-4 py-2.5 text-sm text-text-1
                  placeholder:text-text-3
                  transition-colors focus:border-accent-pink focus:outline-none
                "
                placeholder="Min. 8 characters"
              />
            </div>

            <div>
              <label htmlFor="confirm" className="mb-1.5 block text-sm font-medium text-text-2">
                Confirm password
              </label>
              <input
                id="confirm"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="
                  w-full rounded-lg border border-border-default
                  bg-[var(--bg-surface)] px-4 py-2.5 text-sm text-text-1
                  placeholder:text-text-3
                  transition-colors focus:border-accent-pink focus:outline-none
                "
                placeholder="Repeat password"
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
                mt-2 rounded-[10px] py-2.5 text-sm font-semibold text-white
                bg-accent-pink
                shadow-[0_2px_8px_rgba(216,92,116,0.2)]
                transition-opacity hover:opacity-90
                disabled:opacity-50 disabled:cursor-not-allowed
              "
            >
              {loading ? "Resetting..." : "Reset Password"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
