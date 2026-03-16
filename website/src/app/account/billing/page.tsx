"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import GlassCard from "@/components/GlassCard";
import Button from "@/components/Button";
import { toast } from "@/lib/use-toast";

interface EntitlementsResponse {
  plan: string;
  subscription: { id: string; status: string; currentPeriodEnd: string; isComp?: boolean } | null;
  features: Record<string, boolean>;
  isAdmin?: boolean;
}

export default function BillingPage() {
  const { status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login?callbackUrl=/account/billing");
  }, [status, router]);

  const [entitlements, setEntitlements] = useState<EntitlementsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [billingLoading, setBillingLoading] = useState(false);
  const [referralCode, setReferralCode] = useState<string | null>(null);
  const [referralRedemptions, setReferralRedemptions] = useState(0);
  const [referralLoading, setReferralLoading] = useState(false);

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
      // Optional
    }
  }, []);

  useEffect(() => {
    fetchEntitlements();
    fetchReferral();
  }, [fetchEntitlements, fetchReferral]);

  async function handleManageBilling() {
    setBillingLoading(true);
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      }
    } catch {
      toast.error("Failed to open billing portal.");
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
      toast.error("Failed to generate referral code.");
    } finally {
      setReferralLoading(false);
    }
  }

  if (status === "loading" || loading) {
    return <div className="py-12 text-center text-sm text-text-3">Loading...</div>;
  }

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
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3 mb-1">Account</p>
        <h1 className="text-2xl font-bold tracking-tight">Billing</h1>
      </div>

      {/* Current Plan */}
      <GlassCard className="!p-4">
        <h2 className="text-xs font-semibold text-text-3 uppercase tracking-wider mb-3">Current Plan</h2>
        <div className="flex items-center gap-3 mb-3">
          <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wide ${badgeStyles}`}>
            {isMax && <span className="mr-1">✦</span>}
            {planName}
          </span>
          {(isComp || isAdmin) && (
            <span className="text-[10px] font-medium text-text-3 uppercase tracking-wider">
              {isComp ? "Complimentary" : "Admin"}
            </span>
          )}
        </div>
        {!isFree && !isComp && sub && (
          <div className="space-y-2">
            <div className="flex items-center gap-4 text-xs text-text-2">
              <span>Status: <span className="text-text-1 font-medium capitalize">{sub.status}</span></span>
              <span>Renews: <span className="text-text-1 font-medium">{new Date(sub.currentPeriodEnd).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}</span></span>
            </div>
            <button
              onClick={handleManageBilling}
              disabled={billingLoading}
              className="rounded-md border border-border-default px-3 py-1.5 text-xs font-medium text-text-2 transition-colors hover:bg-bg-hover hover:text-text-1 disabled:opacity-50"
            >
              {billingLoading ? "Opening..." : "Manage Subscription"}
            </button>
          </div>
        )}
        {isFree && (
          <div className="space-y-3">
            <p className="text-xs text-text-2">Upgrade to unlock the full power of Cadence.</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
              {[
                "Health scan + fix",
                "Duplicate removal",
                "rekordbox + Serato",
                "Cross-library sync",
                "Metadata editing",
              ].map((feature) => (
                <div key={feature} className="flex items-center gap-1.5">
                  <span className="text-accent-pink text-[10px]">+</span>
                  <span className="text-text-2">{feature}</span>
                </div>
              ))}
            </div>
            <Button href="/pricing" variant="primary" size="sm">
              View Plans
            </Button>
          </div>
        )}
      </GlassCard>

      {/* Referral Code */}
      <GlassCard className="!p-4">
        <h2 className="text-xs font-semibold text-text-3 uppercase tracking-wider mb-3">Referral</h2>
        <div className="space-y-2">
          <p className="text-xs text-text-2">Share with friends — 10% off for both.</p>
          {referralCode ? (
            <>
              <div className="flex items-center gap-2">
                <code className="rounded-md bg-bg-elevated px-3 py-1.5 text-xs font-mono font-medium text-text-1 tracking-wider">
                  {referralCode}
                </code>
                <button
                  onClick={() => { navigator.clipboard.writeText(referralCode); toast.success("Copied!"); }}
                  className="text-[10px] font-medium text-accent-pink hover:text-accent-orange transition-colors"
                >
                  Copy
                </button>
              </div>
              <p className="text-[10px] text-text-3">
                {referralRedemptions} {referralRedemptions === 1 ? "referral" : "referrals"}
              </p>
            </>
          ) : (
            <button
              onClick={handleGenerateReferral}
              disabled={referralLoading}
              className="rounded-md bg-accent-pink px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {referralLoading ? "..." : "Generate Code"}
            </button>
          )}
        </div>
      </GlassCard>
    </div>
  );
}
