"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import GlassCard from "@/components/GlassCard";
import Button from "@/components/Button";
import { CONTACT_EMAIL } from "@/lib/schema";

interface DeviceInfo {
  id: string;
  name: string | null;
  isActive: boolean;
  lastSeenAt: string;
  createdAt: string;
}

interface DevicesResponse {
  subscription: {
    id: string;
    plan: string;
    status: string;
    currentPeriodEnd: string;
  } | null;
  devices: DeviceInfo[];
  activeDeviceIds: string[];
  maxDevices: number;
  transfers: {
    used: number;
    limit: number;
    remaining: number;
    windowResetDate: string;
  };
}

export default function DevicesPage() {
  const { status } = useSession();
  const router = useRouter();
  const [loading, setLoading] = useState(true);

  // Client-side auth fallback (proxy.ts handles server-side)
  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login?callbackUrl=/account/devices");
  }, [status, router]);
  const [data, setData] = useState<DevicesResponse | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState<string | null>(null);

  const fetchDevices = useCallback(async () => {
    try {
      const res = await fetch("/api/account/devices");
      if (!res.ok) throw new Error();
      setData(await res.json());
    } catch {
      setError("Unable to load device information.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDevices();
  }, [fetchDevices]);

  async function handleDeactivate(deviceId: string) {
    setActionLoading(`deactivate-${deviceId}`);
    setError(null);
    setSuccess(null);
    setConfirmDeactivate(null);
    try {
      const res = await fetch("/api/devices/deactivate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ device_id: deviceId }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d.error ?? "Deactivation failed.");
        return;
      }
      setSuccess("Device deactivated. You can activate a new device from the Cadence app.");
      await fetchDevices();
    } catch {
      setError("Deactivation failed.");
    } finally {
      setActionLoading(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-border-default border-t-accent-pink" />
      </div>
    );
  }

  const sub = data?.subscription;
  const deviceList = data?.devices ?? [];
  const activeDevices = deviceList.filter((d) => d.isActive);
  const inactiveDevices = deviceList.filter((d) => !d.isActive);
  const maxDevices = data?.maxDevices ?? 0;
  const transfers = data?.transfers;
  const slotsUsed = activeDevices.length;
  const limitReached = transfers ? transfers.remaining <= 0 : false;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3 mb-1">Account</p>
        <h1 className="text-2xl font-bold tracking-tight">Devices</h1>
        <p className="mt-1 text-sm text-text-2">
          Manage which Macs can use your Cadence license.
        </p>
      </div>

      {/* Status Messages */}
      {error && (
        <div className="rounded-lg border border-accent-red/30 bg-accent-red/10 px-4 py-3 text-sm text-accent-red">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-lg border border-accent-green/30 bg-accent-green/10 px-4 py-3 text-sm text-accent-green">
          {success}
        </div>
      )}

      {/* No Subscription */}
      {!sub && (
        <GlassCard>
          <p className="text-text-2">
            No active subscription. Device management requires a Pro or Max plan.
          </p>
          <div className="mt-4">
            <Button href="/pricing" variant="secondary" size="sm">
              View Plans
            </Button>
          </div>
        </GlassCard>
      )}

      {sub && (
        <>
          {/* Device Slots Overview */}
          <GlassCard>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold">Active Devices</h2>
              <span className="text-sm text-text-3">
                <span className={`font-bold tabular-nums ${slotsUsed >= maxDevices ? "text-accent-orange" : "text-text-1"}`}>
                  {slotsUsed}
                </span>
                <span className="text-text-3"> / {maxDevices} slot{maxDevices !== 1 ? "s" : ""}</span>
              </span>
            </div>

            {/* Slot usage bar */}
            <div className="mb-6">
              <div className="h-2 rounded-full bg-bg-hover overflow-hidden">
                <div
                  className="h-full rounded-full bg-accent-pink transition-all"
                  style={{ width: `${maxDevices > 0 ? (slotsUsed / maxDevices) * 100 : 0}%` }}
                />
              </div>
            </div>

            {activeDevices.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border-default px-4 py-6 text-center">
                <p className="text-text-3 text-sm">
                  No devices currently active. Launch Cadence on a Mac to activate.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {activeDevices.map((device) => (
                  <div
                    key={device.id}
                    className="flex items-center justify-between rounded-lg border border-accent-green/20 bg-accent-green/5 px-4 py-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-2.5 w-2.5 rounded-full bg-accent-green shrink-0" />
                      <div>
                        <p className="text-sm font-medium text-text-1">
                          {device.name || "Mac"}
                        </p>
                        <p className="text-xs text-text-3">
                          Last seen {new Date(device.lastSeenAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    {confirmDeactivate === device.id ? (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleDeactivate(device.id)}
                          disabled={actionLoading === `deactivate-${device.id}`}
                          className="rounded-lg bg-accent-red/10 px-3 py-1.5 text-xs font-medium text-accent-red hover:bg-accent-red/20 disabled:opacity-50"
                        >
                          {actionLoading === `deactivate-${device.id}` ? "..." : "Confirm"}
                        </button>
                        <button
                          onClick={() => setConfirmDeactivate(null)}
                          className="text-xs text-text-3 hover:text-text-1"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmDeactivate(device.id)}
                        className="text-xs text-text-3 hover:text-accent-red transition-colors"
                      >
                        Deactivate
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </GlassCard>

          {/* Previous Devices */}
          {inactiveDevices.length > 0 && (
            <GlassCard>
              <h2 className="text-lg font-semibold mb-4">Previous Devices</h2>
              <div className="space-y-3">
                {inactiveDevices.map((device) => (
                  <div
                    key={device.id}
                    className="flex items-center justify-between rounded-lg border border-border-default px-4 py-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-2.5 w-2.5 rounded-full bg-text-3/30 shrink-0" />
                      <div>
                        <p className="text-sm font-medium text-text-2">
                          {device.name || "Mac"}
                        </p>
                        <p className="text-xs text-text-3">
                          Last seen {new Date(device.lastSeenAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs text-text-3">Inactive</span>
                  </div>
                ))}
              </div>
            </GlassCard>
          )}

          {/* Transfers */}
          {transfers && (
            <GlassCard>
              <h2 className="text-lg font-semibold mb-4">Device Transfers</h2>
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-text-2">Transfers remaining this year</span>
                  <span className={`text-xl font-bold tabular-nums ${limitReached ? "text-accent-red" : "text-text-1"}`}>
                    {transfers.remaining} / {transfers.limit}
                  </span>
                </div>

                {/* Transfer progress */}
                <div className="h-1.5 rounded-full bg-bg-hover overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${limitReached ? "bg-accent-red" : "bg-accent-green"}`}
                    style={{ width: `${(transfers.used / transfers.limit) * 100}%` }}
                  />
                </div>

                <p className="text-xs text-text-3 leading-relaxed">
                  Transfer your Cadence activation when switching to a new Mac. You get {transfers.limit} transfers per rolling 365-day window.
                  Transfers are handled automatically when you sign in on a new device.
                </p>

                {limitReached && (
                  <div className="rounded-lg border border-border-default bg-bg-surface px-4 py-3 space-y-2">
                    <p className="text-sm text-text-2">
                      Transfer limit reached. Need to move to a new Mac?
                    </p>
                    <a
                      href={`mailto:${CONTACT_EMAIL}?subject=Device%20transfer%20limit%20reached`}
                      className="inline-block text-sm font-medium text-accent-pink hover:underline"
                    >
                      Contact Support
                    </a>
                  </div>
                )}
              </div>
            </GlassCard>
          )}

          {/* Plan Info */}
          <GlassCard>
            <h2 className="text-lg font-semibold mb-4">Your Plan</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-text-3">Plan</dt>
                <dd className="text-text-1 font-medium capitalize">{sub.plan}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-text-3">Device slots</dt>
                <dd className="text-text-1">{maxDevices} Mac{maxDevices !== 1 ? "s" : ""}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-text-3">Transfers per year</dt>
                <dd className="text-text-1">{transfers?.limit ?? 2}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-text-3">Renews</dt>
                <dd className="text-text-1">
                  {new Date(sub.currentPeriodEnd).toLocaleDateString()}
                </dd>
              </div>
            </dl>
            {sub.plan === "pro" && (
              <div className="mt-4 pt-4 border-t border-border-default">
                <p className="text-xs text-text-3 mb-2">
                  Need more device slots? Upgrade to Max for 2 Macs.
                </p>
                <Button href="/pricing" variant="secondary" size="sm">
                  Upgrade
                </Button>
              </div>
            )}
          </GlassCard>
        </>
      )}
    </div>
  );
}
