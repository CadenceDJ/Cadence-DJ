"use client";

import { useCallback, useEffect, useState } from "react";
import GlassCard from "@/components/GlassCard";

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
  ignored: "bg-bg-glass text-text-3",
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

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-[var(--text-3)] mb-2">
          Admin
        </p>
        <h1 className="text-3xl font-bold tracking-tight">Stripe Webhooks</h1>
      </div>

      {/* Stats */}
      {data && (
        <div className="grid grid-cols-3 gap-4">
          <GlassCard>
            <p className="text-xs font-medium text-text-3 uppercase tracking-wider">Total</p>
            <p className="text-2xl font-bold text-text-1 mt-1">{data.stats.total}</p>
          </GlassCard>
          <GlassCard>
            <p className="text-xs font-medium text-text-3 uppercase tracking-wider">Processed</p>
            <p className="text-2xl font-bold text-accent-green mt-1">{data.stats.processed}</p>
          </GlassCard>
          <GlassCard>
            <p className="text-xs font-medium text-text-3 uppercase tracking-wider">Failed</p>
            <p className="text-2xl font-bold text-accent-red mt-1">{data.stats.failed}</p>
          </GlassCard>
        </div>
      )}

      {/* Filter tabs */}
      <div className="flex gap-2">
        {[null, "processed", "failed", "ignored"].map((f) => (
          <button
            key={f ?? "all"}
            onClick={() => { setStatusFilter(f); setPage(0); }}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
              statusFilter === f
                ? "bg-accent-pink/10 text-accent-pink"
                : "text-text-3 hover:text-text-1 hover:bg-bg-glass-hover"
            }`}
          >
            {f ? f.charAt(0).toUpperCase() + f.slice(1) : "All"}
          </button>
        ))}
      </div>

      {/* Table */}
      <GlassCard className="overflow-hidden !p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border-glass text-left">
                <th className="px-4 py-3 font-medium text-text-3">When</th>
                <th className="px-4 py-3 font-medium text-text-3">Type</th>
                <th className="px-4 py-3 font-medium text-text-3">Status</th>
                <th className="px-4 py-3 font-medium text-text-3">Event ID</th>
                <th className="px-4 py-3 font-medium text-text-3">Error</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-text-3">
                    Loading...
                  </td>
                </tr>
              ) : data?.events.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-text-3">
                    No webhook events recorded yet.
                  </td>
                </tr>
              ) : (
                data?.events.map((e) => (
                  <tr
                    key={e.id}
                    className="border-b border-border-glass transition-colors hover:bg-bg-glass-hover"
                  >
                    <td className="px-4 py-3 text-text-3 whitespace-nowrap">
                      {new Date(e.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-text-1 font-mono text-xs">
                      {e.type}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                          statusStyles[e.status] ?? ""
                        }`}
                      >
                        {e.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-text-3 font-mono text-xs truncate max-w-[180px]">
                      {e.stripeEventId}
                    </td>
                    <td className="px-4 py-3 text-accent-red text-xs truncate max-w-[200px]">
                      {e.error || "—"}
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
            className="rounded-lg border border-border-glass px-4 py-2 text-sm text-text-2 transition-colors hover:bg-bg-glass-hover disabled:opacity-30"
          >
            Previous
          </button>
          <span className="text-sm text-text-3">
            Page {page + 1} of {totalPages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            disabled={page >= totalPages - 1}
            className="rounded-lg border border-border-glass px-4 py-2 text-sm text-text-2 transition-colors hover:bg-bg-glass-hover disabled:opacity-30"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
