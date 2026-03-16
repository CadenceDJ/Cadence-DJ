"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import GlassCard from "@/components/GlassCard";
import { siteConfig } from "@/lib/site-config";
import { toast } from "@/lib/use-toast";

const DOWNLOAD_URL = "https://cadencedj.com/api/download";

const requirements = [
  { label: "Platform", value: "macOS 13 (Ventura) or later" },
  { label: "Chip", value: "Apple Silicon or Intel" },
  { label: "Storage", value: "~150 MB" },
  { label: "Account", value: "Free Cadence account (sign in on first launch)" },
];

const whatsNew = [
  "All features unlocked for beta users — no restrictions",
  "Redesigned onboarding with Apple glass card aesthetic",
  "Profile pictures and verified badges now display correctly",
  "Apple-signed and notarized — opens without Gatekeeper warnings",
  "Security hardening: tighter file access, network policies, and secret management",
  "Improved accessibility and light theme contrast (WCAG AA)",
];

const quickStartSteps = [
  { n: 1, text: <>Open the <code className="text-text-1">.dmg</code> and drag Cadence to your Applications folder.</> },
  { n: 2, text: "Launch Cadence. It will ask for permission to read your Music and Library folders." },
  { n: 3, text: "Sign in with your Cadence account. Your rekordbox and Serato libraries are detected automatically." },
];

interface EntitlementsResponse {
  plan: string;
  subscription: { id: string; status: string; currentPeriodEnd: string; isComp?: boolean } | null;
  features: Record<string, boolean>;
  isAdmin?: boolean;
}

export default function DownloadsPage() {
  const { status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login?callbackUrl=/account/downloads");
  }, [status, router]);

  const [entitlements, setEntitlements] = useState<EntitlementsResponse | null>(null);
  const [loading, setLoading] = useState(true);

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

  useEffect(() => {
    fetchEntitlements();
  }, [fetchEntitlements]);

  const appVersion = siteConfig.appVersion;

  if (status === "loading" || loading) {
    return <div className="py-12 text-center text-sm text-text-3">Loading...</div>;
  }

  const hasAccess = !!entitlements?.subscription || !!entitlements?.isAdmin;

  // No access state
  if (!hasAccess) {
    return (
      <div className="space-y-6">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3 mb-1">Account</p>
          <h1 className="text-2xl font-bold tracking-tight">Downloads</h1>
        </div>
        <GlassCard className="!p-6">
          <div className="flex flex-col items-center text-center">
            <span className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-accent-pink/20 bg-accent-pink/5 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-accent-pink">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-accent-pink animate-pulse" />
              Invite-Only Beta
            </span>
            <h2 className="text-lg font-bold text-text-1">You&apos;re on the list</h2>
            <p className="mt-2 text-sm text-text-2 max-w-sm">
              Cadence is currently in invite-only beta. We&apos;ll send you an email with download access when your spot opens up.
            </p>
            <div className="mt-6 flex flex-col items-center gap-3">
              <Link
                href="/pricing"
                className="rounded-[10px] bg-accent-pink px-5 py-2.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
              >
                View Plans
              </Link>
              <p className="text-[10px] text-text-3">
                Already received an invite but can&apos;t see the download?{" "}
                <a href="mailto:hello@cadencedj.com" className="text-accent-pink hover:underline">
                  Email us
                </a>
              </p>
              <p className="text-[10px] text-text-3">
                You&apos;ll receive an email when your access is activated.
              </p>
            </div>
          </div>
        </GlassCard>

        {/* System Requirements — always visible */}
        <GlassCard className="!p-4">
          <h2 className="text-xs font-semibold text-text-3 uppercase tracking-wider mb-3">System Requirements</h2>
          <dl className="space-y-2">
            {requirements.map((r) => (
              <div key={r.label} className="flex items-baseline gap-3 text-xs">
                <dt className="w-20 shrink-0 font-medium text-text-3">{r.label}</dt>
                <dd className="text-text-2">{r.value}</dd>
              </div>
            ))}
          </dl>
        </GlassCard>
      </div>
    );
  }

  // Has access — full download page
  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3 mb-1">Account</p>
        <h1 className="text-2xl font-bold tracking-tight">Downloads</h1>
      </div>
      {/* Download Card */}
      <GlassCard className="!p-6">
        <div className="flex flex-col items-center text-center">
          <span className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-accent-pink/20 bg-accent-pink/5 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-accent-pink">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-accent-pink animate-pulse" />
            Beta Access Active
          </span>
          <h2 className="text-lg font-bold text-text-1">Download Cadence</h2>
          <p className="mt-1 text-sm text-text-2">
            You&apos;re in. Download the beta and start organizing your DJ library.
          </p>
          <p className="mt-1.5 text-xs text-text-3">
            Latest beta: <span className="text-accent-pink font-medium">v{appVersion}</span>
          </p>
          <a
            href={DOWNLOAD_URL}
            className="mt-5 inline-flex items-center gap-2 rounded-[10px] bg-accent-pink px-6 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            <AppleIcon />
            Download for macOS
          </a>
          <span className="mt-2 text-[10px] text-text-3">
            Universal (Apple Silicon + Intel) &middot; ~150 MB
          </span>
        </div>
      </GlassCard>

      {/* Quick Start */}
      <GlassCard className="!p-4">
        <h2 className="text-xs font-semibold text-text-3 uppercase tracking-wider mb-3">Quick Start</h2>
        <ol className="space-y-3">
          {quickStartSteps.map((step) => (
            <li key={step.n} className="flex gap-3 text-xs text-text-2">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-pink/10 text-[10px] font-bold text-accent-pink">
                {step.n}
              </span>
              <span>{step.text}</span>
            </li>
          ))}
        </ol>
      </GlassCard>

      {/* What's New */}
      <GlassCard className="!p-4">
        <h2 className="text-xs font-semibold text-text-3 uppercase tracking-wider mb-3">
          What&apos;s New in v{appVersion}
        </h2>
        <ul className="space-y-2">
          {whatsNew.map((item) => (
            <li key={item} className="flex gap-2 text-xs text-text-2">
              <span className="shrink-0 text-accent-pink">&bull;</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[10px] text-text-3">
          <Link href="/changelog" className="text-accent-pink hover:underline">
            View full release history &rarr;
          </Link>
        </p>
      </GlassCard>

      {/* System Requirements */}
      <GlassCard className="!p-4">
        <h2 className="text-xs font-semibold text-text-3 uppercase tracking-wider mb-3">System Requirements</h2>
        <dl className="space-y-2">
          {requirements.map((r) => (
            <div key={r.label} className="flex items-baseline gap-3 text-xs">
              <dt className="w-20 shrink-0 font-medium text-text-3">{r.label}</dt>
              <dd className="text-text-2">{r.value}</dd>
            </div>
          ))}
        </dl>
      </GlassCard>

      {/* Support */}
      <p className="text-xs text-text-3 text-center">
        Having trouble?{" "}
        <a href="mailto:hello@cadencedj.com" className="text-accent-pink hover:underline">
          hello@cadencedj.com
        </a>
      </p>
    </div>
  );
}

function AppleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" className="-ml-0.5" aria-hidden="true">
      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z" />
    </svg>
  );
}
