"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import Button from "@/components/Button";
import GlassCard from "@/components/GlassCard";

function SuccessContent() {
  const searchParams = useSearchParams();
  const [plan, setPlan] = useState<string | null>(null);

  useEffect(() => {
    const sessionId = searchParams.get("session_id");
    if (!sessionId) return;

    fetch(`/api/checkout/session?session_id=${encodeURIComponent(sessionId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.plan) setPlan(data.plan);
      })
      .catch(() => { /* Plan lookup is non-critical — page still works */ });
  }, [searchParams]);

  const planLabel = plan === "max" ? "Max" : plan === "pro" ? "Pro" : null;

  return (
    <div className="mx-auto max-w-lg px-6 pt-8 pb-24">
      <GlassCard className="text-center space-y-6">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-accent-green/10">
          <span className="text-3xl text-accent-green">&#10003;</span>
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-bold text-text-1">
            You&apos;re all set!
          </h1>
          <p className="text-text-2">
            Your Cadence{planLabel ? ` ${planLabel}` : ""} subscription is now
            active. Open the Cadence app on your Mac to get started.
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Button
            href="cadence://open"
            variant="primary"
            size="md"
            onClick={(e: React.MouseEvent) => {
              e.preventDefault();
              window.location.href = "cadence://open";
              // If the app isn't installed, the deep link silently fails —
              // redirect to account page after a short timeout as fallback
              setTimeout(() => {
                if (!document.hidden) {
                  window.location.href = "/account";
                }
              }, 1500);
            }}
          >
            Open Cadence
          </Button>
          <Button href="/account" variant="secondary" size="md">
            Go to Account
          </Button>
        </div>
      </GlassCard>
    </div>
  );
}

export default function CheckoutSuccessPage() {
  return (
    <Suspense>
      <SuccessContent />
    </Suspense>
  );
}
