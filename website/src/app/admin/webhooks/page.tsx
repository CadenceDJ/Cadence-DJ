"use client";

import { useCallback, useEffect, useState } from "react";
import GlassCard from "@/components/GlassCard";
import { timeAgo } from "@/lib/utils";

interface WebhookEvent {
  id: string;
  stripeEventId: string;
  type: string;
  status: "processed" | "failed" | "ignored";
  error: string | null;
  createdAt: string;
}

interface WebhookResponse {
  events: WebhookEvent[];
  stats: { total: number; processed: number; failed: number };
  limit: number;
  offset: number;
}

const PAGE_SIZE = 50;

const statusStyles: Record<string, string> = {
  processed: "bg-accent-green/10 text-accent-green",
  failed: "bg-accent-red/10 text-accent-red",
  ignored: "bg-bg-hover text-text-3",
};

export default function AdminWebhooksPage() {
  const [data, setData] = useState<WebhookResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState<string | null>(null);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ offset: String(page * PAGE_SIZE) });
      if (statusFilter) params.set("status", statusFilter);
      const res = await fetch(`/api/admin/webhooks?${params}`);
      const json: WebhookResponse = await res.json();
      setData(json);
    } catch (err) {
      console.error("Failed to fetch webhooks:", err);
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  const totalPages = data ? Math.ceil(data.stats.total / PAGE_SIZE) : 0;

  const filterOptions: { value: string | null; label: string }[] = [
    { value: null, label: "All" },
    { value: "processed", label: "Processed" },
    { value: "failed", label: "Failed" },
    { value: "ignored", label: "Ignored" },
  ];

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.15em]" style={{ color: "#D85C74" }}>
          Integrations
        </p>
        <h1 className="text-2xl font-bold tracking-tight">Stripe Webhooks</h1>
        <p className="mt-1 text-[13px] text-text-3">
          Incoming webhook events and processing status
        </p>
      </div>

      {/* Stats */}
      {data && (
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-border-default bg-bg-elevated p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">Total</p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-text-1">{data.stats.total}</p>
          </div>
          <div className="rounded-xl border border-border-default bg-bg-elevated p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">Processed</p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-accent-green">{data.stats.processed}</p>
          </div>
          <div className="rounded-xl border border-border-default bg-bg-elevated p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">Failed</p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-accent-red">{data.stats.failed}</p>
          </div>
        </div>
      )}

      {/* Segmented filter */}
      <div className="inline-flex rounded-xl border border-border-default bg-bg-surface p-1">
        {filterOptions.map((opt) => (
          <button
            key={opt.value ?? "all"}
            onClick={() => { setStatusFilter(opt.value); setPage(0); }}
            className={`rounded-lg px-4 py-1.5 text-[11px] font-medium transition-colors ${
              statusFilter === opt.value
                ? "bg-[#D85C74]/10 text-[#D85C74]"
                : "text-text-3 hover:text-text-1"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Table */}
      <GlassCard className="overflow-hidden !p-0">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border-default text-left">
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">When</th>
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">Type</th>
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">Status</th>
                <th className="hidden px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3 md:table-cell">Event ID</th>
                <th className="hidden px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3 lg:table-cell">Error</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center">
                    <div className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-border-default border-t-accent-pink" />
                  </td>
                </tr>
              ) : data?.events.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-[13px] text-text-3">
                    No webhook events recorded yet.
                  </td>
                </tr>
              ) : (
                data?.events.map((e) => (
                  <tr
                    key={e.id}
                    className="border-b border-border-default transition-colors hover:bg-bg-hover"
                  >
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="text-[11px] text-text-3" title={new Date(e.createdAt).toLocaleString()}>
                        {timeAgo(e.createdAt)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-[11px] text-text-1">{e.type}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          statusStyles[e.status] ?? ""
                        }`}
                      >
                        {e.status}
                      </span>
                    </td>
                    <td className="hidden max-w-[180px] truncate px-4 py-3 md:table-cell">
                      <span className="font-mono text-[11px] text-text-3">{e.stripeEventId}</span>
                    </td>
                    <td className="hidden max-w-[200px] truncate px-4 py-3 lg:table-cell">
                      <span className="text-[11px] text-accent-red">
                        {e.error || "—"}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </GlassCard>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <button
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={page === 0}
            className="rounded-md border border-border-default px-3 py-1 text-[11px] text-text-2 transition-colors hover:bg-bg-hover disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-[11px] text-text-3">
            Page {page + 1} of {totalPages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            disabled={page >= totalPages - 1}
            className="rounded-md border border-border-default px-3 py-1 text-[11px] text-text-2 transition-colors hover:bg-bg-hover disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
