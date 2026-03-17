"use client";

import { Suspense, useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import GlassCard from "@/components/GlassCard";
import Button from "@/components/Button";
import { CONTACT_EMAIL } from "@/lib/schema";

function UnsubscribeContent() {
  const params = useSearchParams();
  const id = params.get("id");
  const token = params.get("token");

  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");

  useEffect(() => {
    if (!id || !token) setStatus("error");
  }, [id, token]);

  async function handleUnsubscribe() {
    setStatus("loading");
    try {
      const res = await fetch("/api/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, token }),
      });
      if (!res.ok) throw new Error("Failed");
      setStatus("done");
    } catch {
      setStatus("error");
    }
  }

  return (
    <GlassCard className="w-full max-w-md p-8 text-center">
      {status === "done" ? (
        <>
          <h1 className="gradient-text mb-3 text-2xl font-bold">
            You&rsquo;ve been unsubscribed
          </h1>
          <p className="text-text-2 text-sm leading-relaxed">
            You won&rsquo;t receive any more marketing emails from Cadence.
            If this was a mistake, just rejoin the{" "}
            <Link href="/waitlist" className="text-accent-pink underline">
              waitlist
            </Link>
            .
          </p>
        </>
      ) : status === "error" ? (
        <>
          <h1 className="mb-3 text-2xl font-bold text-text-1">
            Something went wrong
          </h1>
          <p className="text-text-2 text-sm leading-relaxed">
            We couldn&rsquo;t process your unsubscribe request. Please try
            again or contact{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className="text-accent-pink underline">
              {CONTACT_EMAIL}
            </a>
            .
          </p>
        </>
      ) : (
        <>
          <h1 className="mb-3 text-2xl font-bold text-text-1">
            Unsubscribe
          </h1>
          <p className="text-text-2 mb-6 text-sm leading-relaxed">
            Click below to stop receiving marketing emails from Cadence.
          </p>
          <Button
            onClick={handleUnsubscribe}
            disabled={status === "loading"}
          >
            {status === "loading" ? "Processing…" : "Unsubscribe"}
          </Button>
        </>
      )}
    </GlassCard>
  );
}

export default function UnsubscribePage() {
  return (
    <div className="flex min-h-[calc(100vh-80px)] items-center justify-center px-4">
      <Suspense fallback={<GlassCard className="w-full max-w-md p-8 text-center"><p className="text-text-2 text-sm">Loading…</p></GlassCard>}>
        <UnsubscribeContent />
      </Suspense>
    </div>
  );
}
