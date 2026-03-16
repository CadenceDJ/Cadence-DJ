"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import GlassCard from "@/components/GlassCard";

interface Stats {
  totalUsers: number;
  activeSubscriptions: number;
  waitlistEntries: number;
  newUsersLast7Days: number;
  newUsersLast30Days: number;
  newUsersPrev7Days: number;
  newUsersPrev30Days: number;
  marketingOptIns: number;
  freeUsers: number;
  plans: {
    pro: number;
    max: number;
    friendsFamily: number;
  };
  subscriptions: {
    active: number;
    canceled: number;
    paid: number;
    complimentary: number;
  };
  devices: {
    total: number;
    active: number;
  };
  conversionFunnel: {
    offersSent: number;
    offersRedeemed: number;
  };
  referrals: number;
  recentSignups: Array<{
    id: string;
    email: string;
    name: string | null;
    createdAt: string;
  }>;
}

export default function AdminDashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/admin/stats")
      .then((r) => r.json())
      .then((data) => {
        if (data && !data.error) setStats(data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest mb-2" style={{ color: "#D85C74" }}>Admin</p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Dashboard</h1>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <GlassCard key={i}>
              <div className="h-16 animate-pulse rounded bg-bg-hover" />
            </GlassCard>
          ))}
        </div>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="space-y-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest mb-2" style={{ color: "#D85C74" }}>Admin</p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Dashboard</h1>
        </div>
        <GlassCard>
          <p className="text-sm text-text-3">Failed to load stats.</p>
        </GlassCard>
      </div>
    );
  }

  const conversionRate = stats.totalUsers > 0
    ? ((stats.activeSubscriptions / stats.totalUsers) * 100).toFixed(1)
    : "0";

  const churnRate = (stats.subscriptions.active + stats.subscriptions.canceled) > 0
    ? ((stats.subscriptions.canceled / (stats.subscriptions.active + stats.subscriptions.canceled)) * 100).toFixed(1)
    : "0";

  const offerConversionRate = stats.conversionFunnel.offersSent > 0
    ? ((stats.conversionFunnel.offersRedeemed / stats.conversionFunnel.offersSent) * 100).toFixed(0)
    : "0";

  // Trend calculations (current vs previous period)
  const trend7d = computeTrend(stats.newUsersLast7Days, stats.newUsersPrev7Days);
  const trend30d = computeTrend(stats.newUsersLast30Days, stats.newUsersPrev30Days);

  return (
    <div className="space-y-8">
      {/* Header + Quick Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest mb-2" style={{ color: "#D85C74" }}>Admin</p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Dashboard</h1>
        </div>
        <div className="flex items-center gap-2">
          <QuickAction href="/admin/beta" label="Grant Beta" />
          <QuickAction href="/admin/users" label="Manage Users" />
          <QuickAction href="/admin/waitlist" label="View Waitlist" />
        </div>
      </div>

      {/* Primary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KPICard label="Total Users" value={stats.totalUsers} />
        <KPICard label="Active Subs" value={stats.activeSubscriptions} accent="green" />
        <KPICard label="New (7d)" value={stats.newUsersLast7Days} accent="pink" trend={trend7d} />
        <KPICard label="Conversion" value={`${conversionRate}%`} accent="purple" />
      </div>

      {/* Secondary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KPICard label="Waitlist" value={stats.waitlistEntries} accent="orange" />
        <KPICard label="New (30d)" value={stats.newUsersLast30Days} accent="pink" trend={trend30d} />
        <KPICard label="Churn Rate" value={`${churnRate}%`} accent="orange" />
        <KPICard label="Referrals" value={stats.referrals} accent="purple" />
      </div>

      {/* Subscription Breakdown + User Breakdown */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Subscriptions */}
        <GlassCard>
          <h2 className="text-sm font-semibold uppercase tracking-widest text-text-3 mb-4">
            Subscriptions
          </h2>
          <div className="space-y-3">
            <BreakdownRow label="Paid" value={stats.subscriptions.paid} color="var(--accent-green)" total={stats.activeSubscriptions} />
            <BreakdownRow label="Complimentary" value={stats.subscriptions.complimentary} color="var(--accent-purple)" total={stats.activeSubscriptions} />
            <BreakdownRow label="Canceled" value={stats.subscriptions.canceled} color="var(--accent-red)" total={stats.activeSubscriptions + stats.subscriptions.canceled} />
          </div>
          <div className="mt-4 pt-4 border-t border-border-default">
            <div className="grid grid-cols-3 gap-4 text-center">
              <MiniStat label="Pro" value={stats.plans.pro} />
              <MiniStat label="Max" value={stats.plans.max} />
              <MiniStat label="F&F" value={stats.plans.friendsFamily} />
            </div>
          </div>
        </GlassCard>

        {/* Users */}
        <GlassCard>
          <h2 className="text-sm font-semibold uppercase tracking-widest text-text-3 mb-4">
            Users
          </h2>
          <div className="space-y-3">
            <BreakdownRow label="Free" value={stats.freeUsers} color="var(--text-3)" total={stats.totalUsers} />
            <BreakdownRow label="Subscribed" value={stats.activeSubscriptions} color="var(--accent-green)" total={stats.totalUsers} />
          </div>
          <div className="mt-4 pt-4 border-t border-border-default">
            <div className="grid grid-cols-3 gap-4 text-center">
              <MiniStat label="Marketing" value={stats.marketingOptIns} />
              <MiniStat label="Free" value={stats.freeUsers} />
              <MiniStat label="Waitlist" value={stats.waitlistEntries} />
            </div>
          </div>
        </GlassCard>
      </div>

      {/* Devices + Conversion Funnel */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Devices */}
        <GlassCard>
          <h2 className="text-sm font-semibold uppercase tracking-widest text-text-3 mb-4">
            Devices
          </h2>
          <div className="grid grid-cols-2 gap-6">
            <div className="text-center">
              <p className="text-3xl font-bold text-text-1 tabular-nums">{stats.devices.total}</p>
              <p className="mt-1 text-xs text-text-3">Registered</p>
            </div>
            <div className="text-center">
              <p className="text-3xl font-bold text-accent-green tabular-nums">{stats.devices.active}</p>
              <p className="mt-1 text-xs text-text-3">Active</p>
            </div>
          </div>
          {stats.devices.total > 0 && (
            <div className="mt-4 pt-4 border-t border-border-default">
              <BreakdownRow
                label="Utilization"
                value={stats.devices.active}
                color="var(--accent-green)"
                total={stats.devices.total}
              />
            </div>
          )}
        </GlassCard>

        {/* Conversion Funnel */}
        <GlassCard>
          <h2 className="text-sm font-semibold uppercase tracking-widest text-text-3 mb-4">
            Conversion Funnel
          </h2>
          <div className="grid grid-cols-3 gap-4 text-center">
            <div>
              <p className="text-3xl font-bold text-text-1 tabular-nums">{stats.conversionFunnel.offersSent}</p>
              <p className="mt-1 text-xs text-text-3">Offers Sent</p>
            </div>
            <div>
              <p className="text-3xl font-bold text-accent-green tabular-nums">{stats.conversionFunnel.offersRedeemed}</p>
              <p className="mt-1 text-xs text-text-3">Redeemed</p>
            </div>
            <div>
              <p className="text-3xl font-bold text-accent-purple tabular-nums">{offerConversionRate}%</p>
              <p className="mt-1 text-xs text-text-3">Offer CVR</p>
            </div>
          </div>
          {stats.conversionFunnel.offersSent > 0 && (
            <div className="mt-4 pt-4 border-t border-border-default">
              <BreakdownRow
                label="Redemption Rate"
                value={stats.conversionFunnel.offersRedeemed}
                color="var(--accent-green)"
                total={stats.conversionFunnel.offersSent}
              />
            </div>
          )}
        </GlassCard>
      </div>

      {/* Recent Signups */}
      <GlassCard>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold uppercase tracking-widest text-text-3">
            Recent Signups
          </h2>
          <Link
            href="/admin/users"
            className="text-xs font-medium text-accent-pink hover:text-accent-pink/80 transition-colors"
          >
            View all
          </Link>
        </div>
        {stats.recentSignups.length === 0 ? (
          <p className="text-sm text-text-3">No recent signups.</p>
        ) : (
          <div className="space-y-1">
            {stats.recentSignups.map((u) => (
              <Link
                key={u.id}
                href={`/admin/users/${u.id}`}
                className="flex items-center justify-between rounded-lg px-3 py-2.5 text-sm transition-colors hover:bg-bg-hover"
              >
                <div className="min-w-0">
                  <p className="text-text-1 truncate">{u.email}</p>
                  {u.name && <p className="text-xs text-text-3 truncate">{u.name}</p>}
                </div>
                <span className="text-xs text-text-3 shrink-0 ml-3">
                  {timeAgo(u.createdAt)}
                </span>
              </Link>
            ))}
          </div>
        )}
      </GlassCard>

      {/* Quick Links */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <QuickLink href="/admin/users" title="Users" desc="Search & manage" />
        <QuickLink href="/admin/beta" title="Beta" desc="Invites & builds" />
        <QuickLink href="/admin/downloads" title="Downloads" desc="Stats & history" />
        <QuickLink href="/admin/activity" title="Activity" desc="Event log" />
        <QuickLink href="/admin/waitlist" title="Waitlist" desc="View & export" />
        <QuickLink href="/admin/marketing" title="Marketing" desc="Opt-in list" />
        <QuickLink href="/admin/webhooks" title="Webhooks" desc="Stripe events" />
        <QuickLink
          href="https://dashboard.stripe.com"
          title="Stripe"
          desc="Payments"
          external
        />
      </div>
    </div>
  );
}

/* ── Components ──────────────────────────────────────── */

function KPICard({
  label,
  value,
  accent,
  trend,
}: {
  label: string;
  value: number | string;
  accent?: "green" | "pink" | "purple" | "orange";
  trend?: { delta: number; direction: "up" | "down" | "flat"; label: string } | null;
}) {
  const colorMap = {
    green: "text-accent-green",
    pink: "text-accent-pink",
    purple: "text-accent-purple",
    orange: "text-accent-orange",
  };
  const valueColor = accent ? colorMap[accent] : "text-text-1";

  return (
    <GlassCard>
      <p className="text-xs font-semibold uppercase tracking-widest text-text-3">
        {label}
      </p>
      <div className="mt-2 flex items-baseline gap-2">
        <p className={`text-3xl font-bold tabular-nums ${valueColor}`}>
          {value}
        </p>
        {trend && trend.direction !== "flat" && (
          <span
            className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
              trend.direction === "up"
                ? "bg-accent-green/10 text-accent-green"
                : "bg-accent-red/10 text-accent-red"
            }`}
          >
            {trend.direction === "up" ? "↑" : "↓"}
            {trend.label}
          </span>
        )}
      </div>
    </GlassCard>
  );
}

function QuickAction({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="rounded-lg border border-border-default bg-bg-elevated px-3 py-1.5 text-xs font-medium text-text-2 transition-colors hover:border-border-hover hover:bg-bg-hover hover:text-text-1"
    >
      {label}
    </Link>
  );
}

function computeTrend(
  current: number,
  previous: number,
): { delta: number; direction: "up" | "down" | "flat"; label: string } {
  const delta = current - previous;
  if (delta === 0) return { delta: 0, direction: "flat", label: "0" };
  if (previous === 0) return { delta, direction: delta > 0 ? "up" : "down", label: `${delta > 0 ? "+" : ""}${delta}` };
  const pct = Math.round((delta / previous) * 100);
  return {
    delta,
    direction: delta > 0 ? "up" : "down",
    label: `${pct > 0 ? "+" : ""}${pct}%`,
  };
}

function BreakdownRow({
  label,
  value,
  color,
  total,
}: {
  label: string;
  value: number;
  color: string;
  total: number;
}) {
  const pct = total > 0 ? (value / total) * 100 : 0;

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <span className="text-sm text-text-2">{label}</span>
        <span className="text-sm font-medium text-text-1 tabular-nums">{value}</span>
      </div>
      <div className="h-1.5 rounded-full bg-bg-hover overflow-hidden">
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="text-xl font-bold text-text-1 tabular-nums">{value}</p>
      <p className="text-xs text-text-3">{label}</p>
    </div>
  );
}

function QuickLink({
  href,
  title,
  desc,
  external,
}: {
  href: string;
  title: string;
  desc: string;
  external?: boolean;
}) {
  const Tag = external ? "a" : Link;
  const extraProps = external ? { target: "_blank", rel: "noopener noreferrer" } : {};

  return (
    <Tag href={href} {...extraProps}>
      <GlassCard hover>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-text-1">{title}</p>
            <p className="text-xs text-text-3">{desc}</p>
          </div>
          <span className="text-text-3 text-lg">{external ? "↗" : "→"}</span>
        </div>
      </GlassCard>
    </Tag>
  );
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString();
}
