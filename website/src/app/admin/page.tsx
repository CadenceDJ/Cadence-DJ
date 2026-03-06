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
          <p className="text-xs font-semibold uppercase tracking-widest text-[var(--text-3)] mb-2">Admin</p>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <GlassCard key={i}>
              <div className="h-16 animate-pulse rounded bg-bg-glass" />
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
          <p className="text-xs font-semibold uppercase tracking-widest text-[var(--text-3)] mb-2">Admin</p>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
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

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-[var(--text-3)] mb-2">Admin</p>
        <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
      </div>

      {/* Primary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KPICard label="Total Users" value={stats.totalUsers} />
        <KPICard label="Active Subs" value={stats.activeSubscriptions} accent="green" />
        <KPICard label="New (7d)" value={stats.newUsersLast7Days} accent="pink" />
        <KPICard label="Conversion" value={`${conversionRate}%`} accent="purple" />
      </div>

      {/* Subscription Breakdown + User Breakdown */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Subscriptions */}
        <GlassCard>
          <h2 className="text-sm font-semibold uppercase tracking-widest text-[var(--text-3)] mb-4">
            Subscriptions
          </h2>
          <div className="space-y-3">
            <BreakdownRow label="Paid" value={stats.subscriptions.paid} color="var(--accent-green)" total={stats.activeSubscriptions} />
            <BreakdownRow label="Complimentary" value={stats.subscriptions.complimentary} color="var(--accent-purple)" total={stats.activeSubscriptions} />
            <BreakdownRow label="Canceled" value={stats.subscriptions.canceled} color="var(--accent-red)" total={stats.activeSubscriptions + stats.subscriptions.canceled} />
          </div>
          <div className="mt-4 pt-4 border-t border-[var(--border-glass)]">
            <div className="grid grid-cols-3 gap-4 text-center">
              <MiniStat label="Pro" value={stats.plans.pro} />
              <MiniStat label="Max" value={stats.plans.max} />
              <MiniStat label="F&F" value={stats.plans.friendsFamily} />
            </div>
          </div>
        </GlassCard>

        {/* Users */}
        <GlassCard>
          <h2 className="text-sm font-semibold uppercase tracking-widest text-[var(--text-3)] mb-4">
            Users
          </h2>
          <div className="space-y-3">
            <BreakdownRow label="Free" value={stats.freeUsers} color="var(--text-3)" total={stats.totalUsers} />
            <BreakdownRow label="Subscribed" value={stats.activeSubscriptions} color="var(--accent-green)" total={stats.totalUsers} />
          </div>
          <div className="mt-4 pt-4 border-t border-[var(--border-glass)]">
            <div className="grid grid-cols-3 gap-4 text-center">
              <MiniStat label="New (30d)" value={stats.newUsersLast30Days} />
              <MiniStat label="Marketing" value={stats.marketingOptIns} />
              <MiniStat label="Waitlist" value={stats.waitlistEntries} />
            </div>
          </div>
        </GlassCard>
      </div>

      {/* Devices + Recent Signups */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Devices */}
        <GlassCard>
          <h2 className="text-sm font-semibold uppercase tracking-widest text-[var(--text-3)] mb-4">
            Devices
          </h2>
          <div className="grid grid-cols-2 gap-6">
            <div className="text-center">
              <p className="text-3xl font-bold text-text-1 tabular-nums">{stats.devices.total}</p>
              <p className="mt-1 text-xs text-[var(--text-3)]">Registered</p>
            </div>
            <div className="text-center">
              <p className="text-3xl font-bold text-accent-green tabular-nums">{stats.devices.active}</p>
              <p className="mt-1 text-xs text-[var(--text-3)]">Active</p>
            </div>
          </div>
        </GlassCard>

        {/* Recent Signups */}
        <GlassCard>
          <h2 className="text-sm font-semibold uppercase tracking-widest text-[var(--text-3)] mb-4">
            Recent Signups
          </h2>
          {stats.recentSignups.length === 0 ? (
            <p className="text-sm text-text-3">No recent signups.</p>
          ) : (
            <div className="space-y-2">
              {stats.recentSignups.map((u) => (
                <Link
                  key={u.id}
                  href={`/admin/users/${u.id}`}
                  className="flex items-center justify-between rounded-lg px-3 py-2 text-sm transition-colors hover:bg-[var(--bg-glass-hover)]"
                >
                  <div className="min-w-0">
                    <p className="text-text-1 truncate">{u.email}</p>
                    {u.name && <p className="text-xs text-[var(--text-3)] truncate">{u.name}</p>}
                  </div>
                  <span className="text-xs text-[var(--text-3)] shrink-0 ml-3">
                    {timeAgo(u.createdAt)}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </GlassCard>
      </div>

      {/* Quick Links */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <QuickLink href="/admin/users" title="Users" desc="Search & manage" />
        <QuickLink href="/admin/waitlist" title="Waitlist" desc="View & export" />
        <QuickLink href="/admin/marketing" title="Marketing" desc="Opt-in list" />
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
}: {
  label: string;
  value: number | string;
  accent?: "green" | "pink" | "purple" | "orange";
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
      <p className="text-xs font-semibold uppercase tracking-widest text-[var(--text-3)]">
        {label}
      </p>
      <p className={`mt-2 text-3xl font-bold tabular-nums ${valueColor}`}>
        {value}
      </p>
    </GlassCard>
  );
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
        <span className="text-sm text-[var(--text-2)]">{label}</span>
        <span className="text-sm font-medium text-text-1 tabular-nums">{value}</span>
      </div>
      <div className="h-1.5 rounded-full bg-[var(--bg-glass)] overflow-hidden">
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
      <p className="text-xs text-[var(--text-3)]">{label}</p>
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
            <p className="text-xs text-[var(--text-3)]">{desc}</p>
          </div>
          <span className="text-[var(--text-3)] text-lg">{external ? "↗" : "→"}</span>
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
