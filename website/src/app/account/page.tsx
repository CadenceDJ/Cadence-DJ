"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession, signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import GlassCard from "@/components/GlassCard";
import Button from "@/components/Button";
import AvatarUploadModal from "@/components/AvatarUploadModal";

interface EntitlementsResponse {
  plan: string;
  subscription: { id: string; status: string; currentPeriodEnd: string; isComp?: boolean } | null;
  features: Record<string, boolean>;
  isAdmin?: boolean;
}

export default function AccountPage() {
  return <AccountContent />;
}

function AccountContent() {
  const { data: session, update } = useSession();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [entitlements, setEntitlements] = useState<EntitlementsResponse | null>(null);
  const [billingLoading, setBillingLoading] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [referralCode, setReferralCode] = useState<string | null>(null);
  const [referralRedemptions, setReferralRedemptions] = useState(0);
  const [referralLoading, setReferralLoading] = useState(false);
  const [notifPrefs, setNotifPrefs] = useState({ marketingEmails: true, productUpdates: true, securityAlerts: true });
  const [notifSaving, setNotifSaving] = useState(false);
  const [avatarUploadEnabled, setAvatarUploadEnabled] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const googleImage = (session?.user as any)?.googleImage as string | undefined;

  const fetchEntitlements = useCallback(async () => {
    try {
      const res = await fetch("/api/entitlements?device_fingerprint=web-browser");
      if (!res.ok) throw new Error();
      const data: EntitlementsResponse = await res.json();
      setEntitlements(data);
    } catch {
      // Silently fail — user may not have a subscription
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchReferral = useCallback(async () => {
    try {
      const res = await fetch("/api/referral/generate");
      if (res.ok) {
        const data = await res.json();
        if (data.code) {
          setReferralCode(data.code);
          setReferralRedemptions(data.redemptions ?? 0);
        }
      }
    } catch {
      // Silently fail
    }
  }, []);

  const fetchNotifPrefs = useCallback(async () => {
    try {
      const res = await fetch("/api/account/notifications");
      if (res.ok) {
        const data = await res.json();
        setNotifPrefs(data);
      }
    } catch {
      // Silently fail
    }
  }, []);

  const fetchAvatarConfig = useCallback(async () => {
    try {
      const res = await fetch("/api/account/avatar");
      if (res.ok) {
        const data = await res.json();
        setAvatarUploadEnabled(data.uploadEnabled);
      }
    } catch {
      // Upload not available
    }
  }, []);

  useEffect(() => {
    fetchEntitlements();
    fetchReferral();
    fetchNotifPrefs();
    fetchAvatarConfig();
  }, [fetchEntitlements, fetchReferral, fetchNotifPrefs, fetchAvatarConfig]);


  async function handleAvatarUploadFile(file: File) {
    setAvatarUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/account/avatar", { method: "POST", body: formData });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data.error || "Upload failed");
        return;
      }
      // Refresh NextAuth session to pick up new avatar from DB
      await update();
      setAvatarModalOpen(false);
      // Small delay to let the JWT refresh propagate
      await new Promise((r) => setTimeout(r, 300));
      router.refresh();
    } catch (err) {
      console.error("Avatar upload error:", err);
      alert("Upload failed — please try again.");
    } finally {
      setAvatarUploading(false);
    }
  }

  async function handleAvatarRemove() {
    setAvatarUploading(true);
    try {
      await fetch("/api/account/avatar", { method: "DELETE" });
      await update();
      router.refresh(); // Force re-render to pick up avatar removal
    } catch {
      // Ignore
    } finally {
      setAvatarUploading(false);
    }
  }


  async function handleManageBilling() {
    setBillingLoading(true);
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      }
    } catch {
      // Ignore
    } finally {
      setBillingLoading(false);
    }
  }

  async function handleGenerateReferral() {
    setReferralLoading(true);
    try {
      const res = await fetch("/api/referral/generate", { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        setReferralCode(data.code);
        setReferralRedemptions(data.redemptions ?? 0);
      }
    } catch {
      // Ignore
    } finally {
      setReferralLoading(false);
    }
  }

  async function handleNotifToggle(key: keyof typeof notifPrefs) {
    const updated = { ...notifPrefs, [key]: !notifPrefs[key] };
    setNotifPrefs(updated);
    setNotifSaving(true);
    try {
      await fetch("/api/account/notifications", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: updated[key] }),
      });
    } catch {
      // Revert on error
      setNotifPrefs(notifPrefs);
    } finally {
      setNotifSaving(false);
    }
  }

  const sub = entitlements?.subscription;

  return (
    <div className="space-y-8">
      {/* Getting Started Checklist — shown for new users who haven't finished setup */}
      {!loading && session?.user && (() => {
        const hasSubscription = !!sub;
        const hasAvatar = !!session.user.image;
        const steps: { label: string; done: boolean; action?: () => void; href?: string }[] = [
          { label: "Create your account", done: true },
          { label: "Choose a plan", done: hasSubscription, href: !hasSubscription ? "/pricing" : undefined },
          { label: "Upload a profile picture", done: hasAvatar, action: !hasAvatar ? (avatarUploadEnabled ? () => setAvatarModalOpen(true) : undefined) : undefined },
        ];
        const completed = steps.filter((s) => s.done).length;
        if (completed >= steps.length) return null;
        return (
          <GlassCard className="!p-4">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-semibold">Getting Started</h2>
              <span className="text-[10px] text-[var(--text-3)]">{completed}/{steps.length}</span>
            </div>
            <div className="w-full h-1 rounded-full bg-[var(--border-glass)] mb-3 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-accent-orange via-accent-pink to-accent-purple transition-all duration-500"
                style={{ width: `${(completed / steps.length) * 100}%` }}
              />
            </div>
            <ul className="space-y-1.5">
              {steps.map((step) => {
                const isClickable = !step.done && (step.href || step.action);
                const content = (
                  <span className="flex items-center gap-1">
                    {step.label}
                    <span className="text-[10px] opacity-40">›</span>
                  </span>
                );
                return (
                  <li key={step.label} className="flex items-center gap-2 text-xs">
                    {step.done ? (
                      <svg className="h-4 w-4 text-green-400 shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                      </svg>
                    ) : (
                      <div className="h-4 w-4 rounded-full border-2 border-[var(--border-glass-strong)] shrink-0" />
                    )}
                    {step.href && !step.done ? (
                      <Link href={step.href} className="text-accent-pink hover:text-accent-orange transition-colors">
                        {content}
                      </Link>
                    ) : step.action && !step.done ? (
                      <button type="button" onClick={step.action} className="text-accent-pink hover:text-accent-orange transition-colors text-left cursor-pointer">
                        {content}
                      </button>
                    ) : (
                      <span className={step.done ? "text-[var(--text-3)] line-through" : "text-[var(--text-1)]"}>
                        {isClickable ? content : step.label}
                        {!step.done && !isClickable && <span className="text-[10px] opacity-40 ml-1">›</span>}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </GlassCard>
        );
      })()}

      {/* Profile & Plan */}
      <GlassCard className="!p-4">
        <div className="flex items-center gap-3">
          {/* Avatar with upload overlay */}
          <div className="relative group shrink-0">
            {session?.user?.image ? (
              <Image
                src={session.user.image}
                alt=""
                width={48}
                height={48}
                className="rounded-full object-cover h-12 w-12"
              />
            ) : (
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-accent-orange to-accent-pink text-lg font-bold text-white">
                {(session?.user?.name?.[0] ?? session?.user?.email?.[0] ?? "U").toUpperCase()}
              </span>
            )}
            {avatarUploadEnabled && (
              <button
                type="button"
                onClick={() => setAvatarModalOpen(true)}
                className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                aria-label="Change profile picture"
              >
                <svg className="h-4 w-4 text-white" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 0-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Z" />
                </svg>
              </button>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold truncate">{session?.user?.name ?? session?.user?.email ?? "Account"}</h2>
                <p className="text-xs text-[var(--text-3)] truncate">{session?.user?.name ? (session?.user?.email ?? "") : ""}</p>
              </div>
              {avatarUploadEnabled && session?.user?.image && (
                <button
                  onClick={handleAvatarRemove}
                  disabled={avatarUploading}
                  className="text-[10px] text-[var(--text-3)] hover:text-red-400 transition-colors disabled:opacity-50 shrink-0"
                >
                  Remove photo
                </button>
              )}
            </div>
            {/* Inline plan badge */}
            {!loading && (() => {
              const planName = entitlements?.plan ?? "free";
              const isComp = sub?.isComp;
              const isAdmin = entitlements?.isAdmin;
              const isFree = !sub && !isAdmin;
              const isPro = planName === "pro";
              const isMax = planName === "max";
              const badgeStyles = isFree
                ? "border-[var(--border-glass)] bg-[var(--bg-glass)] text-[var(--text-3)]"
                : isPro
                  ? "border-accent-pink/30 bg-accent-pink/10 text-accent-pink"
                  : isMax
                    ? "border-transparent bg-gradient-to-r from-accent-orange via-accent-pink to-accent-purple text-white shadow-lg shadow-accent-pink/20"
                    : "border-accent-pink/30 bg-accent-pink/10 text-accent-pink";
              return (
                <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                  {(isComp || isAdmin) && (
                    <span className="text-[10px] font-medium text-[var(--text-3)] uppercase tracking-wider">
                      {isComp ? "Complimentary" : "Admin"}
                    </span>
                  )}
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${badgeStyles}`}>
                    {isMax && <span className="mr-0.5">✦</span>}
                    {planName}
                  </span>
                  {!isFree && !isComp && sub && (
                    <span className="text-[10px] text-[var(--text-3)]">
                      · Renews {new Date(sub.currentPeriodEnd).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                    </span>
                  )}
                  {!isFree && !isComp && sub && (
                    <button
                      onClick={handleManageBilling}
                      disabled={billingLoading}
                      className="text-[10px] font-medium text-accent-pink hover:text-accent-orange transition-colors disabled:opacity-50"
                    >
                      {billingLoading ? "..." : "Manage"}
                    </button>
                  )}
                  {isFree && (
                    <Button href="/pricing" variant="primary" size="sm">
                      Upgrade
                    </Button>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      </GlassCard>

      {/* Upgrade CTA for free users */}
      {!loading && !sub && !entitlements?.isAdmin && (
        <GlassCard className="!p-4">
          <p className="text-xs text-[var(--text-2)] mb-3">Upgrade to unlock the full power of Cadence.</p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
            {[
              "Health scan + fix",
              "Duplicate removal",
              "Rekordbox + Serato",
              "Cross-library sync",
              "Metadata editing",
            ].map((feature) => (
              <div key={feature} className="flex items-center gap-1.5">
                <span className="text-accent-pink text-[10px]">+</span>
                <span className="text-[var(--text-2)]">{feature}</span>
              </div>
            ))}
          </div>
        </GlassCard>
      )}

      {/* Two-column grid: Manage + Referral / Notifications + Danger */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Quick Links */}
        <GlassCard className="!p-4">
          <h2 className="text-xs font-semibold text-[var(--text-3)] uppercase tracking-wider mb-3">Manage</h2>
          <div className="space-y-2">
            <Link
              href="/account/devices"
              className="flex items-center justify-between rounded-lg border border-[var(--border-glass)] px-3 py-2 text-xs text-[var(--text-1)] transition-colors hover:border-[var(--border-glass-strong)] hover:bg-[var(--bg-glass)]"
            >
              <span>Devices &amp; Transfers</span>
              <span className="text-[var(--text-3)] text-[10px]">→</span>
            </Link>
            <button
              onClick={() => signOut({ callbackUrl: "/" })}
              className="w-full flex items-center justify-between rounded-lg border border-[var(--border-glass)] px-3 py-2 text-xs text-[var(--text-1)] transition-colors hover:border-red-500/30 hover:bg-red-500/5 hover:text-red-400"
            >
              <span>Log out</span>
              <span className="text-[var(--text-3)] text-[10px]">→</span>
            </button>
          </div>
        </GlassCard>

        {/* Referral Code */}
        <GlassCard className="!p-4">
          <h2 className="text-xs font-semibold text-[var(--text-3)] uppercase tracking-wider mb-3">Referral</h2>
          <div className="space-y-2">
            <p className="text-xs text-[var(--text-2)]">Share with friends — 10% off for both.</p>
            <button
              onClick={handleGenerateReferral}
              disabled={referralLoading}
              className="rounded-md bg-gradient-to-r from-accent-orange via-accent-pink to-accent-purple px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {referralLoading ? "..." : "Generate Code"}
            </button>
            {referralCode && (
              <>
                <div className="flex items-center gap-2 pt-1">
                  <code className="rounded-md bg-[var(--bg-glass)] border border-[var(--border-glass)] px-3 py-1.5 text-xs font-mono font-medium text-[var(--text-1)] tracking-wider">
                    {referralCode}
                  </code>
                  <button
                    onClick={() => navigator.clipboard.writeText(referralCode)}
                    className="text-[10px] font-medium text-accent-pink hover:text-accent-orange transition-colors"
                  >
                    Copy
                  </button>
                </div>
                <p className="text-[10px] text-[var(--text-3)]">
                  {referralRedemptions} {referralRedemptions === 1 ? "referral" : "referrals"}
                </p>
              </>
            )}
          </div>
        </GlassCard>

        {/* Notification Preferences */}
        <GlassCard className="!p-4">
          <h2 className="text-xs font-semibold text-[var(--text-3)] uppercase tracking-wider mb-3">Notifications</h2>
          <div className="space-y-3">
            {([
              { key: "marketingEmails" as const, label: "Marketing", desc: "Tips & promos" },
              { key: "productUpdates" as const, label: "Updates", desc: "Features & releases" },
              { key: "securityAlerts" as const, label: "Security", desc: "Logins & changes" },
            ]).map(({ key, label, desc }) => (
              <label key={key} className="flex items-center justify-between cursor-pointer">
                <div>
                  <p className="text-xs font-medium text-[var(--text-1)]">{label}</p>
                  <p className="text-[10px] text-[var(--text-3)]">{desc}</p>
                </div>
                <button
                  role="switch"
                  aria-checked={notifPrefs[key]}
                  aria-label={`Toggle ${label}`}
                  onClick={() => handleNotifToggle(key)}
                  disabled={notifSaving}
                  className={`relative h-5 w-9 rounded-full transition-colors ${
                    notifPrefs[key] ? "bg-accent-pink" : "bg-[var(--border-glass-strong)]"
                  } disabled:opacity-50`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                      notifPrefs[key] ? "translate-x-4" : "translate-x-0"
                    }`}
                  />
                </button>
              </label>
            ))}
          </div>
        </GlassCard>

        {/* Delete Account */}
        <GlassCard className="!p-4">
          <h2 className="text-xs font-semibold text-[var(--text-3)] uppercase tracking-wider mb-2">Danger Zone</h2>
          <p className="text-[10px] text-[var(--text-3)] mb-3">
            Permanently delete your account and all data.
          </p>
          {deleteConfirm ? (
            <div className="space-y-2">
              <p className="text-xs text-red-400 font-medium">Are you sure? This cannot be undone.</p>
              <div className="flex items-center gap-2">
                <button
                  onClick={async () => {
                    setDeleteLoading(true);
                    try {
                      const res = await fetch("/api/account/delete", { method: "DELETE" });
                      if (res.ok) {
                        await signOut({ callbackUrl: "/" });
                      }
                    } catch {
                      // ignore
                    } finally {
                      setDeleteLoading(false);
                    }
                  }}
                  disabled={deleteLoading}
                  className="rounded-md bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/20 disabled:opacity-50"
                >
                  {deleteLoading ? "..." : "Delete Account"}
                </button>
                <button
                  onClick={() => setDeleteConfirm(false)}
                  className="text-xs text-[var(--text-3)] hover:text-[var(--text-1)]"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setDeleteConfirm(true)}
              className="rounded-md border border-red-500/20 px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/5"
            >
              Delete Account
            </button>
          )}
        </GlassCard>
      </div>

      {/* Avatar Upload Modal */}
      <AvatarUploadModal
        open={avatarModalOpen}
        onClose={() => setAvatarModalOpen(false)}
        onUpload={handleAvatarUploadFile}
        googleImage={googleImage}
        uploading={avatarUploading}
      />
    </div>
  );
}
