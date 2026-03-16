"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import GlassCard from "@/components/GlassCard";
import { toast } from "@/lib/use-toast";
import { timeAgo } from "@/lib/utils";

interface ReferralStats {
  totalCodes: number;
  totalRedemptions: number;
  redemptions7d: number;
  redemptions30d: number;
}

interface CodeRow {
  userId: string;
  code: string;
  redemptions: number;
  maxRedemptions: number | null;
  createdAt: string;
  userEmail: string;
  userName: string | null;
}

interface RedemptionRow {
  id: string;
  code: string;
  referrer: { email: string; name: string | null };
  referred: { email: string; name: string | null };
  createdAt: string;
}

interface ReferralsData {
  stats: ReferralStats;
  codes: CodeRow[];
  recentRedemptions: RedemptionRow[];
}

export default function AdminReferrals() {
  const [data, setData] = useState<ReferralsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/admin/referrals")
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body?.error ?? `HTTP ${r.status}`);
        return body;
      })
      .then((d) => {
        if (d && !d.error) setData(d);
        else toast.error(d?.error ?? "Failed to load referral data.");
      })
      .catch((err) => toast.error(`Referrals: ${err.message}`))
      .finally(() => setLoading(false));
  }, []);

  if (loading && !data) {
    return (
      <div className="space-y-8">
        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.15em] text-accent-pink">
            Growth Operations
          </p>
          <h1 className="text-2xl font-bold tracking-tight">Referrals</h1>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="rounded-xl border border-border-default bg-bg-elevated p-4">
              <div className="h-14 animate-pulse rounded-lg bg-bg-hover" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="space-y-8">
        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.15em] text-accent-pink">
            Growth Operations
          </p>
          <h1 className="text-2xl font-bold tracking-tight">Referrals</h1>
        </div>
        <GlassCard>
          <p className="text-[13px] text-text-3">No referral data available.</p>
        </GlassCard>
      </div>
    );
  }

  const { stats, codes, recentRedemptions } = data;
  const activeCodes = codes.filter((c) => c.redemptions > 0);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.15em] text-accent-pink">
          Growth Operations
        </p>
        <h1 className="text-2xl font-bold tracking-tight">Referrals</h1>
        <p className="mt-1 text-[13px] text-text-3">
          Referral code activity and redemption tracking
        </p>
      </div>

      {/* KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border-default bg-bg-elevated p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">Total Codes</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-text-1">{stats.totalCodes}</p>
        </div>
        <div className="rounded-xl border border-border-default bg-bg-elevated p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">Total Redemptions</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-accent-pink">{stats.totalRedemptions}</p>
        </div>
        <div className="rounded-xl border border-border-default bg-bg-elevated p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">Last 7 Days</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-accent-green">{stats.redemptions7d}</p>
        </div>
        <div className="rounded-xl border border-border-default bg-bg-elevated p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">Last 30 Days</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-accent-purple">{stats.redemptions30d}</p>
        </div>
      </div>

      {/* Two-column: Codes + Recent Redemptions */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Referral Codes */}
        <GlassCard>
          <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">
            Referral Codes
            <span className="ml-2 font-normal text-text-3/60">({codes.length})</span>
          </p>
          {codes.length === 0 ? (
            <p className="text-[13px] text-text-3">No referral codes created yet.</p>
          ) : (
            <div className="space-y-2">
              {codes.map((c) => (
                <div
                  key={c.code}
                  className="flex items-center justify-between rounded-lg border border-border-default px-3 py-2.5 transition-colors hover:bg-bg-hover"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[13px] font-semibold text-text-1">{c.code}</span>
                      {c.redemptions > 0 && (
                        <span className="rounded-md bg-accent-green/10 px-1.5 py-0.5 text-[10px] font-semibold text-accent-green">
                          {c.redemptions} used
                        </span>
                      )}
                    </div>
                    <Link
                      href={`/admin/users/${c.userId}`}
                      className="text-[11px] text-text-3 transition-colors hover:text-accent-pink"
                    >
                      {c.userEmail}
                    </Link>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[11px] text-text-3" title={c.createdAt}>
                      {timeAgo(c.createdAt)}
                    </p>
                    {c.maxRedemptions != null && (
                      <p className="text-[10px] text-text-3/60">
                        limit: {c.maxRedemptions}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>

        {/* Recent Redemptions */}
        <GlassCard>
          <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">
            Recent Redemptions
          </p>
          {recentRedemptions.length === 0 ? (
            <p className="text-[13px] text-text-3">No redemptions yet.</p>
          ) : (
            <div className="space-y-2">
              {recentRedemptions.map((r) => (
                <div
                  key={r.id}
                  className="rounded-lg border border-border-default px-3 py-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[13px] text-text-1">
                        <span className="text-text-3">Code</span>{" "}
                        <span className="font-mono font-semibold">{r.code}</span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-text-3">
                        <span className="text-accent-pink">{r.referred.email}</span>
                        {" ← "}
                        {r.referrer.email}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] text-text-3" title={r.createdAt}>
                      {timeAgo(r.createdAt)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      </div>

      {/* Conversion insight */}
      {stats.totalCodes > 0 && (
        <GlassCard>
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">
            Conversion
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <p className="text-[11px] text-text-3">Codes with redemptions</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-text-1">
                {activeCodes.length}
                <span className="ml-1 text-[11px] font-normal text-text-3">
                  / {stats.totalCodes} ({stats.totalCodes > 0 ? Math.round((activeCodes.length / stats.totalCodes) * 100) : 0}%)
                </span>
              </p>
            </div>
            <div>
              <p className="text-[11px] text-text-3">Avg redemptions per active code</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-text-1">
                {activeCodes.length > 0
                  ? (activeCodes.reduce((sum, c) => sum + c.redemptions, 0) / activeCodes.length).toFixed(1)
                  : "—"}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-text-3">Top referrer</p>
              <p className="mt-0.5 text-[13px] font-medium text-text-1">
                {activeCodes.length > 0 ? activeCodes[0].userEmail : "—"}
                {activeCodes.length > 0 && (
                  <span className="ml-1 text-[11px] font-normal text-accent-pink">
                    ({activeCodes[0].redemptions})
                  </span>
                )}
              </p>
            </div>
          </div>
        </GlassCard>
      )}
    </div>
  );
}
