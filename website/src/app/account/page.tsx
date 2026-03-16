"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import GlassCard from "@/components/GlassCard";
import { toast } from "@/lib/use-toast";

interface EntitlementsResponse {
  plan: string;
  subscription: { id: string; status: string; currentPeriodEnd: string; isComp?: boolean } | null;
  features: Record<string, boolean>;
  isAdmin?: boolean;
}

export default function AccountPage() {
  return (
    <Suspense>
      <AccountOverview />
    </Suspense>
  );
}

function AccountOverview() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login?callbackUrl=/account");
  }, [status, router]);

  // Handle email verification redirect
  useEffect(() => {
    if (searchParams.get("email_verified") === "true") {
      toast.success("Email address verified and updated!");
      router.replace("/account");
    }
    if (searchParams.get("email_error")) {
      toast.error(searchParams.get("email_error") === "expired" ? "Verification link expired." : "Email verification failed.");
      router.replace("/account");
    }
  }, [searchParams, router]);

  const [entitlements, setEntitlements] = useState<EntitlementsResponse | null>(null);
  const [profileComplete, setProfileComplete] = useState(false);
  const [hasAvatar, setHasAvatar] = useState(false);

  const fetchEntitlements = useCallback(async () => {
    try {
      const res = await fetch("/api/entitlements?device_fingerprint=web-browser");
      if (!res.ok) throw new Error();
      const data: EntitlementsResponse = await res.json();
      setEntitlements(data);
    } catch {
      toast.error("Failed to load plan details.");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchProfileCheck = useCallback(async () => {
    try {
      const res = await fetch("/api/account/profile");
      if (res.ok) {
        const data = await res.json();
        setProfileComplete(!!(data.firstName || data.artistName));
      }
    } catch {
      // Non-critical
    }
  }, []);

  useEffect(() => {
    fetchEntitlements();
    fetchProfileCheck();
  }, [fetchEntitlements, fetchProfileCheck]);

  useEffect(() => {
    setHasAvatar(!!session?.user?.image);
  }, [session]);

  if (status === "loading") {
    return <div className="py-12 text-center text-sm text-text-3">Loading...</div>;
  }
  if (!session) return null;

  const sub = entitlements?.subscription;
  const planName = entitlements?.plan ?? "free";
  const isComp = sub?.isComp;
  const isAdmin = entitlements?.isAdmin;
  const isFree = !sub && !isAdmin;
  const isPro = planName === "pro";
  const isMax = planName === "max";

  const badgeStyles = isFree
    ? "border-border-default bg-[var(--bg-surface)] text-text-3"
    : isPro
      ? "border-accent-pink/30 bg-accent-pink/10 text-accent-pink"
      : isMax
        ? "border-transparent bg-accent-pink text-white shadow-[0_2px_8px_rgba(216,92,116,0.2)]"
        : "border-accent-pink/30 bg-accent-pink/10 text-accent-pink";

  return (
    <div className="space-y-6">
      {/* Download CTA */}
      {!loading && !!sub && (
        <Link
          href="/account/downloads"
          className="group block rounded-2xl border border-accent-pink/20 bg-accent-pink/5 p-4 transition-all hover:border-accent-pink/40 hover:shadow-[0_8px_24px_rgba(0,0,0,0.4)]"
        >
          <div className="flex items-center gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-pink shadow-[0_2px_8px_rgba(216,92,116,0.2)]">
              <svg className="h-5 w-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
              </svg>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-accent-pink">Download Cadence for Mac</p>
              <p className="text-xs text-text-3 mt-0.5">Your beta access is active — get the desktop app now</p>
            </div>
            <svg className="h-5 w-5 text-text-3 transition-transform group-hover:translate-x-0.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
            </svg>
          </div>
        </Link>
      )}

      {/* Getting Started Checklist */}
      {!loading && session.user && (() => {
        const hasSubscription = !!sub;
        const steps = [
          { label: "Create your account", done: true },
          { label: "Complete your profile", done: profileComplete, href: !profileComplete ? "/account/profile" : undefined },
          { label: "Choose a plan", done: hasSubscription, href: !hasSubscription ? "/pricing" : undefined },
          { label: "Upload a profile picture", done: hasAvatar, href: !hasAvatar ? "/account/profile" : undefined },
        ];
        const completed = steps.filter((s) => s.done).length;
        if (completed >= steps.length) return null;
        return (
          <GlassCard className="!p-4">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-semibold">Getting Started</h2>
              <span className="text-[10px] text-text-3">{completed}/{steps.length}</span>
            </div>
            <div className="w-full h-1 rounded-full bg-border-default mb-3 overflow-hidden">
              <div
                className="h-full rounded-full bg-accent-pink transition-all duration-500"
                style={{ width: `${(completed / steps.length) * 100}%` }}
              />
            </div>
            <ul className="space-y-1.5">
              {steps.map((step) => (
                <li key={step.label} className="flex items-center gap-2 text-xs">
                  {step.done ? (
                    <svg className="h-4 w-4 text-accent-green shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                    </svg>
                  ) : (
                    <div className="h-4 w-4 rounded-full border-2 border-border-default shrink-0" />
                  )}
                  {step.href && !step.done ? (
                    <Link href={step.href} className="text-accent-pink hover:text-accent-orange transition-colors">
                      {step.label} <span className="text-[10px] opacity-40">›</span>
                    </Link>
                  ) : (
                    <span className={step.done ? "text-text-3 line-through" : "text-text-1"}>
                      {step.label}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </GlassCard>
        );
      })()}

      {/* Account Summary */}
      <GlassCard className="!p-4">
        <div className="flex items-center gap-3">
          <div className="shrink-0">
            {session.user?.image ? (
              <Image src={session.user.image} alt="" width={48} height={48} className="rounded-full object-cover h-12 w-12" />
            ) : (
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-pink text-lg font-bold text-white">
                {(session.user?.name?.[0] ?? session.user?.email?.[0] ?? "U").toUpperCase()}
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold truncate">{session.user?.name ?? session.user?.email ?? "Account"}</h2>
            <p className="text-xs text-text-3 truncate">{session.user?.name ? (session.user?.email ?? "") : ""}</p>
            {!loading && (
              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                {(isComp || isAdmin) && (
                  <span className="text-[10px] font-medium text-text-3 uppercase tracking-wider">
                    {isComp ? "Complimentary" : "Admin"}
                  </span>
                )}
                <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${badgeStyles}`}>
                  {isMax && <span className="mr-0.5">✦</span>}
                  {planName}
                </span>
                {!isFree && !isComp && sub && (
                  <span className="text-[10px] text-text-3">
                    · Renews {new Date(sub.currentPeriodEnd).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </GlassCard>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <QuickAction href="/account/profile" label="Profile" desc="Name, email, notifications" />
        <QuickAction href="/account/billing" label="Billing" desc="Plan, subscription, referrals" />
        <QuickAction href="/account/security" label="Security" desc="Password, account deletion" />
        <QuickAction href="/account/devices" label="Devices" desc="Manage connected Macs" />
      </div>

      {/* Upgrade CTA for free users */}
      {!loading && isFree && (
        <GlassCard className="!p-4">
          <p className="text-xs text-text-2 mb-3">Upgrade to unlock the full power of Cadence.</p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs mb-3">
            {["Health scan + fix", "Duplicate removal", "rekordbox + Serato", "Cross-library sync", "Metadata editing"].map((f) => (
              <div key={f} className="flex items-center gap-1.5">
                <span className="text-accent-pink text-[10px]">+</span>
                <span className="text-text-2">{f}</span>
              </div>
            ))}
          </div>
          <Link
            href="/pricing"
            className="inline-block rounded-[10px] bg-accent-pink px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90"
          >
            View Plans
          </Link>
        </GlassCard>
      )}
    </div>
  );
}

function QuickAction({ href, label, desc }: { href: string; label: string; desc: string }) {
  return (
    <Link
      href={href}
      className="group flex items-center justify-between rounded-xl border border-border-default bg-bg-elevated p-3.5 transition-all hover:border-border-hover hover:bg-bg-hover"
    >
      <div>
        <p className="text-sm font-medium text-text-1">{label}</p>
        <p className="text-[11px] text-text-3 mt-0.5">{desc}</p>
      </div>
      <svg className="h-4 w-4 text-text-4 transition-transform group-hover:translate-x-0.5 group-hover:text-text-3 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
      </svg>
    </Link>
  );
}
