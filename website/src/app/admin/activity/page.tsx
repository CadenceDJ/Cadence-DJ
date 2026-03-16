"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import GlassCard from "@/components/GlassCard";
import { timeAgo } from "@/lib/utils";

interface Activity {
  id: string;
  userId: string;
  userEmail: string | null;
  userName: string | null;
  adminEmail: string;
  action: string;
  plan: string | null;
  daysGranted: number | null;
  note: string | null;
  createdAt: string;
}

interface ActivityResponse {
  activities: Activity[];
  total: number;
  limit: number;
  offset: number;
}

const PAGE_SIZE = 50;

const actionLabels: Record<string, { label: string; color: string }> = {
  grant: { label: "Granted Plan", color: "text-accent-green" },
  extension: { label: "Extended Time", color: "text-accent-purple" },
  plan_change: { label: "Changed Plan", color: "text-accent-orange" },
  revoke: { label: "Revoked Plan", color: "text-accent-red" },
};

export default function AdminActivityPage() {
  const [data, setData] = useState<ActivityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);

  const fetchActivity = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/activity?offset=${page * PAGE_SIZE}`);
      const json: ActivityResponse = await res.json();
      setData(json);
    } catch (err) {
      console.error("Failed to fetch activity:", err);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    fetchActivity();
  }, [fetchActivity]);

  const totalPages = data ? Math.ceil(data.total / PAGE_SIZE) : 0;

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.15em]" style={{ color: "#E8A93E" }}>
          Audit Trail
        </p>
        <h1 className="text-2xl font-bold tracking-tight">Activity Log</h1>
        <p className="mt-1 text-[13px] text-text-3">
          {data ? `${data.total} admin actions recorded` : "Admin actions and credit operations"}
        </p>
      </div>

      {/* Table */}
      <GlassCard className="overflow-hidden !p-0">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border-default text-left">
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">When</th>
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">Admin</th>
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">Action</th>
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">User</th>
                <th className="hidden px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3 md:table-cell">Details</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center">
                    <div className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-border-default border-t-accent-pink" />
                  </td>
                </tr>
              ) : data?.activities.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-[13px] text-text-3">
                    No admin actions recorded yet.
                  </td>
                </tr>
              ) : (
                data?.activities.map((a) => {
                  const info = actionLabels[a.action] ?? {
                    label: a.action,
                    color: "text-text-2",
                  };
                  return (
                    <tr
                      key={a.id}
                      className="border-b border-border-default transition-colors hover:bg-bg-hover"
                    >
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="text-[11px] text-text-3" title={new Date(a.createdAt).toLocaleString()}>
                          {timeAgo(a.createdAt)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-[13px] text-text-2">{a.adminEmail}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-[13px] font-medium ${info.color}`}>
                          {info.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/admin/users/${a.userId}`}
                          className="group block min-w-0"
                        >
                          <span className="text-[13px] text-text-1 transition-colors group-hover:text-accent-pink">
                            {a.userEmail ?? a.userId}
                          </span>
                        </Link>
                      </td>
                      <td className="hidden px-4 py-3 md:table-cell">
                        <span className="text-[11px] text-text-3">
                          {a.plan && (
                            <span className="capitalize">{a.plan}</span>
                          )}
                          {a.daysGranted != null && (
                            <span> +{a.daysGranted}d</span>
                          )}
                          {a.note && (
                            <span className="ml-1.5 text-text-4">— {a.note}</span>
                          )}
                          {!a.plan && a.daysGranted == null && !a.note && "—"}
                        </span>
                      </td>
                    </tr>
                  );
                })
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
