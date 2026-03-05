"use client";

import { useCallback, useEffect, useState } from "react";
import GlassCard from "@/components/GlassCard";
import Button from "@/components/Button";

interface SeatInfo {
  activeDeviceId: string | null;
  isThisDeviceActive: boolean;
  transfersUsed: number;
  transfersRemaining: number;
  windowStart: string;
  windowEnd: string;
}

interface EntitlementsResponse {
  subscription: { id: string; status: string; currentPeriodEnd: string } | null;
  features: Record<string, boolean>;
  seat: SeatInfo | null;
}

interface ActiveDevice {
  id: string;
  name: string | null;
  lastSeen: string;
}

const SUPPORT_EMAIL = "support@cadencedj.com";

export default function DevicesPage() {
  const [loading, setLoading] = useState(true);
  const [entitlements, setEntitlements] = useState<EntitlementsResponse | null>(null);
  const [activeDevice, setActiveDevice] = useState<ActiveDevice | null>(null);
  const [transferring, setTransferring] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const fetchEntitlements = useCallback(async () => {
    try {
      const res = await fetch("/api/entitlements?device_fingerprint=web-browser");
      if (!res.ok) throw new Error("Failed to load entitlements");
      const data: EntitlementsResponse = await res.json();
      setEntitlements(data);
    } catch {
      setError("Unable to load account information.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEntitlements();
  }, [fetchEntitlements]);

  const handleTransfer = async () => {
    setTransferring(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/devices/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          device_fingerprint: "web-transfer-" + Date.now(),
          device_name: "Web Transfer",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.error === "transfer_limit_reached") {
          setError("Transfer limit reached (2 per year). Please contact support.");
        } else {
          setError(data.error ?? "Transfer failed.");
        }
        return;
      }
      setSuccess("Device activation transferred successfully.");
      await fetchEntitlements();
    } catch {
      setError("Transfer failed. Please try again.");
    } finally {
      setTransferring(false);
    }
  };

  const handleDeactivate = async () => {
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/devices/deactivate", { method: "POST" });
      if (!res.ok) throw new Error();
      setSuccess("Device deactivated. You can activate a new device from the Cadence app.");
      await fetchEntitlements();
    } catch {
      setError("Deactivation failed.");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <p className="text-[var(--text-3)]">Loading...</p>
      </div>
    );
  }

  const seat = entitlements?.seat;
  const sub = entitlements?.subscription;
  const limitReached = seat ? seat.transfersRemaining <= 0 : false;

  return (
    <div className="space-y-8">
      {/* ── Header ─────────────────────────────────────── */}
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-[var(--text-3)] mb-2">
          Account
        </p>
        <h1 className="text-3xl font-bold tracking-tight">Devices</h1>
        <p className="mt-2 text-[var(--text-2)]">
          Manage your active Mac and device transfers.
        </p>
      </div>

      {/* ── Status Messages ────────────────────────────── */}
      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-lg border border-green-500/30 bg-green-500/10 px-4 py-3 text-sm text-green-400">
          {success}
        </div>
      )}

      {/* ── No Subscription ────────────────────────────── */}
      {!sub && (
        <GlassCard>
          <p className="text-[var(--text-2)]">
            No active subscription found. Device management requires a Pro or Team plan.
          </p>
          <div className="mt-4">
            <Button href="/pricing" variant="secondary" size="sm">
              View Plans
            </Button>
          </div>
        </GlassCard>
      )}

      {/* ── Active Device ──────────────────────────────── */}
      {sub && seat && (
        <>
          <GlassCard>
            <h2 className="text-lg font-semibold mb-4">Active Device</h2>
            {seat.activeDeviceId ? (
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <div className="h-2.5 w-2.5 rounded-full bg-accent-green shrink-0" />
                  <span className="text-[var(--text-1)] font-medium">
                    {activeDevice?.name ?? "Mac"}
                  </span>
                </div>
                {activeDevice?.lastSeen && (
                  <p className="text-xs text-[var(--text-3)] ml-[22px]">
                    Last seen: {new Date(activeDevice.lastSeen).toLocaleDateString()}
                  </p>
                )}
                <div className="mt-4">
                  <button
                    onClick={handleDeactivate}
                    className="text-sm text-[var(--text-3)] hover:text-[var(--text-2)] underline underline-offset-2 transition-colors"
                  >
                    Deactivate this device
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[var(--text-3)]">
                No device currently active. Launch Cadence on a Mac to activate.
              </p>
            )}
          </GlassCard>

          {/* ── Transfers ──────────────────────────────── */}
          <GlassCard>
            <h2 className="text-lg font-semibold mb-4">Device Transfers</h2>
            <div className="space-y-4">
              <div className="flex items-baseline justify-between">
                <span className="text-[var(--text-2)]">Transfers remaining</span>
                <span className={`text-xl font-bold tabular-nums ${limitReached ? "text-accent-red" : "text-[var(--text-1)]"}`}>
                  {seat.transfersRemaining} / 2
                </span>
              </div>
              <p className="text-xs text-[var(--text-3)] leading-relaxed">
                You can transfer your Cadence activation to a different Mac up to 2 times
                per rolling 365-day window. The current window resets on{" "}
                {new Date(seat.windowEnd).toLocaleDateString()}.
              </p>

              {limitReached ? (
                <div className="rounded-lg border border-[var(--border-glass-strong)] bg-[var(--bg-glass)] px-4 py-3 space-y-2">
                  <p className="text-sm text-[var(--text-2)]">
                    Transfer limit reached. Need to move to a new Mac?
                  </p>
                  <a
                    href={`mailto:${SUPPORT_EMAIL}?subject=Device%20transfer%20limit%20reached`}
                    className="inline-block text-sm font-medium text-accent-pink hover:underline"
                  >
                    Contact Support
                  </a>
                </div>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleTransfer}
                  disabled={transferring}
                >
                  {transferring ? "Transferring..." : "Transfer activation to this Mac"}
                </Button>
              )}
            </div>
          </GlassCard>

          {/* ── Subscription Info ──────────────────────── */}
          <GlassCard>
            <h2 className="text-lg font-semibold mb-4">Subscription</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-[var(--text-3)]">Status</dt>
                <dd className="text-[var(--text-1)] capitalize">{sub.status}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-3)]">Current period ends</dt>
                <dd className="text-[var(--text-1)]">
                  {new Date(sub.currentPeriodEnd).toLocaleDateString()}
                </dd>
              </div>
            </dl>
          </GlassCard>
        </>
      )}
    </div>
  );
}
