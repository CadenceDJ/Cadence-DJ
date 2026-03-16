"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import GlassCard from "@/components/GlassCard";
import { siteConfig } from "@/lib/site-config";
import { toast } from "@/lib/use-toast";
import { timeAgo } from "@/lib/utils";

interface DownloadStats {
  total: number;
  uniqueUsers: number;
  last24h: number;
  last7Days: number;
  byVersion: Array<{ version: string; count: number }>;
  byPlatform: Array<{ platform: string; count: number }>;
  recent: Array<{
    id: string;
    version: string;
    platform: string;
    downloadedAt: string;
    userId: string;
    userName: string | null;
    userEmail: string | null;
  }>;
  pagination: {
    page: number;
    limit: number;
    totalPages: number;
  };
}

/* ── Shared Helpers ──────────────────────────────────── */

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">
      {children}
    </p>
  );
}

function platformLabel(p: string) {
  const map: Record<string, string> = {
    macos: "macOS",
    windows: "Windows",
    linux: "Linux",
    unknown: "Unknown",
  };
  return map[p] ?? p;
}

function platformColor(p: string) {
  const map: Record<string, string> = {
    macos: "#6656B2",
    windows: "#E8A93E",
    linux: "#28c840",
    unknown: "rgba(255,255,255,0.3)",
  };
  return map[p] ?? "rgba(255,255,255,0.3)";
}

/* ══════════════════════════════════════════════════════════
   Main Page
   ══════════════════════════════════════════════════════════ */

export default function AdminDownloads() {
  const [data, setData] = useState<DownloadStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  function fetchData(p: number) {
    setLoading(true);
    fetch(`/api/admin/downloads?page=${p}`)
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body?.error ?? `HTTP ${r.status}`);
        return body;
      })
      .then((d) => {
        if (d && !d.error) setData(d);
        else toast.error(d?.error ?? "Failed to load download stats.");
      })
      .catch((err) => toast.error(`Downloads: ${err.message}`))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    fetchData(page);
  }, [page]);

  if (loading && !data) {
    return (
      <div className="space-y-8">
        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.15em]" style={{ color: "#6656B2" }}>
            Release Operations
          </p>
          <h1 className="text-2xl font-bold tracking-tight">Downloads</h1>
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
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.15em]" style={{ color: "#6656B2" }}>
            Release Operations
          </p>
          <h1 className="text-2xl font-bold tracking-tight">Downloads</h1>
        </div>
        <GlassCard>
          <p className="text-[13px] text-text-3">No download data yet.</p>
        </GlassCard>
      </div>
    );
  }

  const latestVersion = siteConfig.appVersion;
  const dbLatestVersion = data.byVersion[0]?.version ?? null;
  const latestVersionCount = data.byVersion.find((v) => v.version === latestVersion)?.count ?? 0;

  return (
    <div className="space-y-8">
      {/* Page header */}
      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.15em] text-accent-pink">
          Release Operations
        </p>
        <h1 className="text-2xl font-bold tracking-tight">Downloads</h1>
        <p className="mt-1 text-[13px] text-text-3">
          Download metrics, version distribution, and release activity
        </p>
      </div>

      {/* Current build + KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {/* Current build — spans full width on mobile, first card on lg */}
        <div className="rounded-xl border bg-bg-elevated p-4 sm:col-span-2 lg:col-span-1" style={{ borderColor: "#6656B230" }}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em]" style={{ color: "#6656B2" }}>
            Latest Build
          </p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-text-1">
            v{latestVersion}
          </p>
          <p className="mt-1 text-[11px] text-text-3">
            {latestVersionCount} download{latestVersionCount !== 1 ? "s" : ""}
          </p>
        </div>
        <StatCard label="Total Downloads" value={data.total} />
        <StatCard label="Unique Users" value={data.uniqueUsers} color="text-accent-purple" />
        <StatCard label="Last 24h" value={data.last24h} color="text-accent-green" />
        <StatCard label="Last 7 Days" value={data.last7Days} color="text-accent-pink" />
      </div>

      {/* Breakdowns */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* By Version */}
        <GlassCard>
          <SectionLabel>By Version</SectionLabel>
          {data.byVersion.length === 0 ? (
            <p className="text-[13px] text-text-3">No data.</p>
          ) : (
            <div className="space-y-3">
              {data.byVersion.map((v) => (
                <BreakdownRow
                  key={v.version}
                  label={`v${v.version}`}
                  value={v.count}
                  total={data.total}
                  color="#C47AAC"
                  isLatest={v.version === siteConfig.appVersion}
                />
              ))}
            </div>
          )}
        </GlassCard>

        {/* By Platform */}
        <GlassCard>
          <SectionLabel>By Platform</SectionLabel>
          {data.byPlatform.length === 0 ? (
            <p className="text-[13px] text-text-3">No data.</p>
          ) : (
            <div className="space-y-3">
              {data.byPlatform.map((p) => (
                <BreakdownRow
                  key={p.platform}
                  label={platformLabel(p.platform)}
                  value={p.count}
                  total={data.total}
                  color={platformColor(p.platform)}
                />
              ))}
            </div>
          )}
        </GlassCard>
      </div>

      {/* Recent Downloads */}
      <GlassCard>
        <SectionLabel>Recent Downloads</SectionLabel>
        {data.recent.length === 0 ? (
          <p className="text-[13px] text-text-3">No downloads recorded yet.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border-default text-left">
                    <th className="pb-3 pr-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">User</th>
                    <th className="pb-3 pr-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">Version</th>
                    <th className="hidden pb-3 pr-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3 sm:table-cell">Platform</th>
                    <th className="pb-3 text-right text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">When</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-default">
                  {data.recent.map((d) => (
                    <tr key={d.id} className="transition-colors hover:bg-bg-hover">
                      <td className="py-3 pr-4">
                        <Link
                          href={`/admin/users/${d.userId}`}
                          className="group block min-w-0"
                        >
                          <p className="truncate text-[13px] font-medium text-text-1 transition-colors group-hover:text-accent-pink">
                            {d.userEmail ?? d.userId}
                          </p>
                          {d.userName && (
                            <p className="truncate text-[11px] text-text-3">{d.userName}</p>
                          )}
                        </Link>
                      </td>
                      <td className="py-3 pr-4">
                        <span className="inline-flex items-center rounded-md bg-accent-purple/10 px-2 py-0.5 text-[11px] font-semibold text-accent-purple">
                          v{d.version}
                        </span>
                      </td>
                      <td className="hidden py-3 pr-4 sm:table-cell">
                        <span className="text-[13px] text-text-2">
                          {platformLabel(d.platform)}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        <span className="text-[11px] text-text-3" title={d.downloadedAt}>
                          {timeAgo(d.downloadedAt)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {data.pagination.totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between border-t border-border-default pt-4">
                <p className="text-[11px] text-text-3">
                  Page {data.pagination.page} of {data.pagination.totalPages}
                </p>
                <div className="flex gap-1.5">
                  <button
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page <= 1}
                    className="rounded-md border border-border-default px-3 py-1 text-[11px] text-text-2 transition-colors hover:bg-bg-hover disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    onClick={() => setPage((p) => Math.min(data.pagination.totalPages, p + 1))}
                    disabled={page >= data.pagination.totalPages}
                    className="rounded-md border border-border-default px-3 py-1 text-[11px] text-text-2 transition-colors hover:bg-bg-hover disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </GlassCard>
    </div>
  );
}

/* ── Components ──────────────────────────────────────── */

function StatCard({ label, value, color }: { label: string; value: number; color?: string }) {
  return (
    <div className="rounded-xl border border-border-default bg-bg-elevated p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">{label}</p>
      <p className={`mt-1.5 text-2xl font-bold tabular-nums ${color ?? "text-text-1"}`}>{value}</p>
    </div>
  );
}

function BreakdownRow({
  label,
  value,
  color,
  total,
  isLatest,
}: {
  label: string;
  value: number;
  color: string;
  total: number;
  isLatest?: boolean;
}) {
  const pct = total > 0 ? (value / total) * 100 : 0;

  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="flex items-center gap-2 text-[13px] text-text-2">
          {label}
          {isLatest && (
            <span className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase" style={{ backgroundColor: "#6656B220", color: "#6656B2" }}>
              latest
            </span>
          )}
        </span>
        <span className="text-[13px] font-medium tabular-nums text-text-1">{value}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-bg-hover">
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}
