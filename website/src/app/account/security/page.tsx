"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession, signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import GlassCard from "@/components/GlassCard";
import { toast } from "@/lib/use-toast";

/* ── Shared ──────────────────────────────────────────── */

const INPUT_CLS =
  "w-full rounded-lg border border-border-default bg-bg-surface px-3 py-2 text-[13px] text-text-1 placeholder:text-text-3 focus:outline-none focus:border-accent-pink transition-colors";

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">
      {children}
    </p>
  );
}

/* ── All possible auth providers ─────────────────────── */

const AUTH_PROVIDERS = ["google", "apple"] as const;

/* ══════════════════════════════════════════════════════════
   Security Page
   ══════════════════════════════════════════════════════════ */

export default function SecurityPage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login?callbackUrl=/account/security");
  }, [status, router]);

  /* ── Profile / provider state ─────────────────────── */
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileHasPassword, setProfileHasPassword] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const [providers, setProviders] = useState<string[]>([]);
  const [userEmail, setUserEmail] = useState("");

  /* ── Password form ────────────────────────────────── */
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNew, setPwNew] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwShowCurrent, setPwShowCurrent] = useState(false);
  const [pwShowNew, setPwShowNew] = useState(false);

  /* ── Unlink state ─────────────────────────────────── */
  const [unlinkConfirm, setUnlinkConfirm] = useState<string | null>(null);
  const [unlinkLoading, setUnlinkLoading] = useState<string | null>(null);

  /* ── Danger zone ──────────────────────────────────── */
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteInput, setDeleteInput] = useState("");
  const [deleteLoading, setDeleteLoading] = useState(false);

  const fetchProfile = useCallback(async () => {
    try {
      const res = await fetch("/api/account/profile");
      if (res.ok) {
        const data = await res.json();
        setProfileHasPassword(!!data.hasPassword);
        setProviders(data.providers ?? []);
        setEmailVerified(!!data.emailVerified);
        setUserEmail(data.email ?? "");
      }
    } catch {
      // Non-critical
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  /* ── Password change ──────────────────────────────── */

  async function handleChangePassword() {
    if (pwNew.length < 8) {
      toast.error("New password must be at least 8 characters.");
      return;
    }
    if (pwNew !== pwConfirm) {
      toast.error("Passwords don't match.");
      return;
    }
    setPwSaving(true);
    try {
      const res = await fetch("/api/account/password", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(profileHasPassword ? { currentPassword: pwCurrent } : {}),
          newPassword: pwNew,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to change password.");
        return;
      }
      toast.success(
        profileHasPassword
          ? "Password updated. All sessions have been signed out."
          : "Password set successfully."
      );
      setPwCurrent("");
      setPwNew("");
      setPwConfirm("");
      setPwShowCurrent(false);
      setPwShowNew(false);
      setProfileHasPassword(true);
    } catch {
      toast.error("Failed to change password.");
    } finally {
      setPwSaving(false);
    }
  }

  /* ── Unlink provider ──────────────────────────────── */

  async function handleUnlink(provider: string) {
    setUnlinkLoading(provider);
    try {
      const res = await fetch("/api/account/unlink-oauth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to unlink provider.");
        return;
      }
      toast.success(`${capitalize(provider)} unlinked.`);
      setProviders((prev) => prev.filter((p) => p !== provider));
    } catch {
      toast.error("Failed to unlink provider.");
    } finally {
      setUnlinkLoading(null);
      setUnlinkConfirm(null);
    }
  }

  /* ── Derived ──────────────────────────────────────── */

  const linkedSet = new Set(providers);
  const unlinkedProviders = AUTH_PROVIDERS.filter((p) => !linkedSet.has(p));
  // Can unlink only if user has a password (safety)
  const canUnlink = profileHasPassword;
  // Total sign-in method count (for safety messaging)
  const totalMethods = (profileHasPassword ? 1 : 0) + providers.length;

  /* ── Loading / auth gates ─────────────────────────── */

  if (status === "loading" || profileLoading) {
    return (
      <div className="flex justify-center py-12">
        <div className="h-5 w-5 animate-spin rounded-full border-2 border-border-default border-t-accent-pink" />
      </div>
    );
  }
  if (!session) return null;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3 mb-1">Account</p>
        <h1 className="text-2xl font-bold tracking-tight">Security</h1>
      </div>

      {/* ── Sign-in Methods ──────────────────────────── */}
      <GlassCard>
        <SectionLabel>Sign-in Methods</SectionLabel>

        {/* Email / verification context */}
        {userEmail && (
          <div className="mb-4 flex items-center gap-2 rounded-lg bg-bg-hover px-3 py-2">
            <span className="text-[13px] text-text-2">{userEmail}</span>
            {emailVerified ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-accent-green/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-accent-green">
                <span className="h-1.5 w-1.5 rounded-full bg-accent-green" />
                Verified
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-md bg-accent-orange/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-accent-orange">
                <span className="h-1.5 w-1.5 rounded-full bg-accent-orange" />
                Unverified
              </span>
            )}
          </div>
        )}

        <div className="space-y-2">
          {/* Password row */}
          <div className="flex items-center justify-between rounded-lg border border-border-default px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-bg-hover">
                <LockIcon />
              </div>
              <div>
                <p className="text-[13px] font-medium text-text-1">Password</p>
                <p className="text-[11px] text-text-3">
                  {profileHasPassword ? "Set — you can sign in with email + password" : "Not set"}
                </p>
              </div>
            </div>
            <StatusDot active={profileHasPassword} />
          </div>

          {/* Linked OAuth providers */}
          {providers.map((provider) => (
            <div key={provider} className="flex items-center justify-between rounded-lg border border-border-default px-4 py-3">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-bg-hover">
                  <ProviderIcon provider={provider} />
                </div>
                <div>
                  <p className="text-[13px] font-medium text-text-1">{capitalize(provider)}</p>
                  <p className="text-[11px] text-text-3">Linked — sign in with {capitalize(provider)}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                {canUnlink && totalMethods > 1 && (
                  <>
                    {unlinkConfirm === provider ? (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleUnlink(provider)}
                          disabled={unlinkLoading === provider}
                          className="rounded-md bg-accent-red/10 px-2.5 py-1 text-[11px] font-medium text-accent-red transition-colors hover:bg-accent-red/20 disabled:opacity-50"
                        >
                          {unlinkLoading === provider ? "..." : "Confirm"}
                        </button>
                        <button
                          onClick={() => setUnlinkConfirm(null)}
                          className="text-[11px] text-text-3 hover:text-text-1"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setUnlinkConfirm(provider)}
                        className="text-[11px] text-text-3 transition-colors hover:text-accent-red"
                      >
                        Unlink
                      </button>
                    )}
                  </>
                )}
                <StatusDot active />
              </div>
            </div>
          ))}

          {/* Unlinked / available providers */}
          {unlinkedProviders.map((provider) => (
            <div key={provider} className="flex items-center justify-between rounded-lg border border-dashed border-border-default px-4 py-3">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-bg-hover opacity-40">
                  <ProviderIcon provider={provider} />
                </div>
                <div>
                  <p className="text-[13px] font-medium text-text-2">{capitalize(provider)}</p>
                  <p className="text-[11px] text-text-3">Not linked</p>
                </div>
              </div>
              <StatusDot active={false} />
            </div>
          ))}
        </div>

        {/* Safety messaging */}
        {!profileHasPassword && providers.length > 0 && (
          <p className="mt-3 text-[11px] text-text-3 leading-relaxed">
            Set a password below to unlock the ability to unlink providers and add email + password sign-in.
          </p>
        )}

        {unlinkedProviders.length > 0 && (
          <p className="mt-3 text-[11px] text-text-3 leading-relaxed">
            To link {unlinkedProviders.map(capitalize).join(" or ")}, sign in with that provider using the same email address. It will be linked automatically.
          </p>
        )}
      </GlassCard>

      {/* ── Password ─────────────────────────────────── */}
      <GlassCard>
        <SectionLabel>{profileHasPassword ? "Change Password" : "Set Password"}</SectionLabel>

        {!profileHasPassword && (
          <p className="mb-4 text-[13px] text-text-3 leading-relaxed">
            Add a password so you can sign in with email + password in addition to{" "}
            {providers.length > 0 ? providers.map(capitalize).join(" and ") : "your linked providers"}.
          </p>
        )}

        <div className="max-w-md space-y-3">
          {profileHasPassword && (
            <div>
              <label className="mb-1 block text-[11px] text-text-3">Current Password</label>
              <div className="relative">
                <input
                  type={pwShowCurrent ? "text" : "password"}
                  value={pwCurrent}
                  onChange={(e) => setPwCurrent(e.target.value)}
                  className={`pr-9 ${INPUT_CLS}`}
                  placeholder="••••••••"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setPwShowCurrent(!pwShowCurrent)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-text-3 transition-colors hover:text-text-1"
                  aria-label={pwShowCurrent ? "Hide password" : "Show password"}
                >
                  <EyeIcon open={pwShowCurrent} />
                </button>
              </div>
            </div>
          )}
          <div>
            <label className="mb-1 block text-[11px] text-text-3">New Password</label>
            <div className="relative">
              <input
                type={pwShowNew ? "text" : "password"}
                value={pwNew}
                onChange={(e) => setPwNew(e.target.value)}
                className={`pr-9 ${INPUT_CLS}`}
                placeholder="Min 8 characters"
                autoComplete="new-password"
              />
              <button
                type="button"
                onClick={() => setPwShowNew(!pwShowNew)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-text-3 transition-colors hover:text-text-1"
                aria-label={pwShowNew ? "Hide password" : "Show password"}
              >
                <EyeIcon open={pwShowNew} />
              </button>
            </div>
            {pwNew.length > 0 && pwNew.length < 8 && (
              <p className="mt-1 text-[11px] text-accent-orange">At least 8 characters required.</p>
            )}
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-text-3">Confirm New Password</label>
            <input
              type="password"
              value={pwConfirm}
              onChange={(e) => setPwConfirm(e.target.value)}
              className={INPUT_CLS}
              placeholder="Re-enter new password"
              autoComplete="new-password"
            />
          </div>
          {pwNew.length > 0 && pwConfirm.length > 0 && pwNew !== pwConfirm && (
            <p className="text-[11px] text-accent-red">Passwords don&apos;t match.</p>
          )}

          <div className="flex items-center gap-3">
            <button
              onClick={handleChangePassword}
              disabled={pwSaving || !pwNew || !pwConfirm || pwNew !== pwConfirm || (profileHasPassword && !pwCurrent)}
              className="rounded-lg bg-accent-pink px-4 py-2 text-[13px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              {pwSaving ? "Saving..." : profileHasPassword ? "Update Password" : "Set Password"}
            </button>
          </div>

          {profileHasPassword && (
            <p className="text-[11px] text-text-4">
              Changing your password will sign you out of all devices.
            </p>
          )}
        </div>
      </GlassCard>

      {/* ── Session ──────────────────────────────────── */}
      <GlassCard>
        <SectionLabel>Session</SectionLabel>
        <p className="mb-3 text-[13px] text-text-3">
          Sign out of this browser and all other devices where you&apos;re signed in.
        </p>
        <button
          onClick={() => signOut({ callbackUrl: "/" })}
          className="rounded-lg border border-border-default px-4 py-2 text-[13px] font-medium text-text-2 transition-colors hover:bg-bg-hover hover:text-text-1"
        >
          Sign out everywhere
        </button>
      </GlassCard>

      {/* ── Danger Zone ──────────────────────────────── */}
      <div className="rounded-xl border border-accent-red/15 bg-bg-elevated p-6">
        <SectionLabel>Danger Zone</SectionLabel>
        <p className="mb-3 text-[13px] text-text-3">
          Permanently delete your Cadence account. This action has a 30-day grace period — contact{" "}
          <span className="text-text-2">hello@cadencedj.com</span> within 30 days to cancel.
        </p>

        {deleteOpen ? (
          <div className="max-w-md space-y-4">
            {/* Scope of deletion */}
            <div className="rounded-lg border border-accent-red/10 bg-accent-red/[0.03] px-4 py-3">
              <p className="mb-2 text-[12px] font-semibold text-accent-red">This will delete:</p>
              <ul className="space-y-1 text-[12px] text-text-3">
                <li>Your account profile and email</li>
                <li>All linked sign-in methods (Google, Apple, password)</li>
                <li>Your subscription and billing (canceled immediately)</li>
                <li>Cloud backups, devices, and session data</li>
                <li>All refresh tokens and active sessions</li>
              </ul>
            </div>

            {/* Type email to confirm */}
            <div>
              <label className="mb-1.5 block text-[12px] text-text-3">
                Type <span className="font-semibold text-text-2">{userEmail}</span> to confirm
              </label>
              <input
                type="email"
                value={deleteInput}
                onChange={(e) => setDeleteInput(e.target.value)}
                className={INPUT_CLS}
                placeholder="your@email.com"
                autoComplete="off"
                spellCheck={false}
              />
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={async () => {
                  setDeleteLoading(true);
                  try {
                    const res = await fetch("/api/account/delete", {
                      method: "DELETE",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ confirmEmail: deleteInput.trim() }),
                    });
                    const data = await res.json();
                    if (res.ok) {
                      toast.success(data.message || "Account scheduled for deletion.");
                      // Small delay so user sees the toast
                      setTimeout(() => signOut({ callbackUrl: "/" }), 1500);
                    } else {
                      toast.error(data.error || "Failed to delete account.");
                    }
                  } catch {
                    toast.error("Failed to delete account. Please try again.");
                  } finally {
                    setDeleteLoading(false);
                  }
                }}
                disabled={deleteLoading || deleteInput.trim().toLowerCase() !== userEmail.toLowerCase()}
                className="rounded-lg bg-accent-red px-4 py-2 text-[13px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-30"
              >
                {deleteLoading ? "Deleting..." : "Permanently Delete Account"}
              </button>
              <button
                onClick={() => { setDeleteOpen(false); setDeleteInput(""); }}
                className="text-[13px] text-text-3 hover:text-text-1"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setDeleteOpen(true)}
            className="rounded-lg bg-accent-red/5 px-4 py-2 text-[13px] font-medium text-accent-red transition-colors hover:bg-accent-red/10"
          >
            Delete Account
          </button>
        )}
      </div>
    </div>
  );
}

/* ── Status Dot ─────────────────────────────────────── */

function StatusDot({ active }: { active: boolean }) {
  return <span className={`h-2 w-2 shrink-0 rounded-full ${active ? "bg-accent-green" : "bg-text-4"}`} />;
}

/* ── Provider Icon ───────────────────────────────────── */

function ProviderIcon({ provider }: { provider: string }) {
  if (provider === "google") {
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24">
        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z" />
        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23Z" />
        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62Z" />
        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53Z" />
      </svg>
    );
  }
  if (provider === "apple") {
    return (
      <svg className="h-4 w-4 text-text-1" viewBox="0 0 24 24" fill="currentColor">
        <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09ZM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25Z" />
      </svg>
    );
  }
  return (
    <svg className="h-4 w-4 text-text-2" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" />
    </svg>
  );
}

/* ── Lock Icon ───────────────────────────────────────── */

function LockIcon() {
  return (
    <svg className="h-4 w-4 text-text-2" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
    </svg>
  );
}

/* ── Eye Icon ────────────────────────────────────────── */

function EyeIcon({ open }: { open: boolean }) {
  return open ? (
    <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12c1.292 4.338 5.31 7.5 10.066 7.5.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
    </svg>
  ) : (
    <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
    </svg>
  );
}

/* ── Helpers ─────────────────────────────────────────── */

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
