"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import GlassCard from "@/components/GlassCard";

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
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-[var(--text-3)] mb-2">
          Admin
        </p>
        <h1 className="text-3xl font-bold tracking-tight">Activity Log</h1>
        {data && (
          <p className="mt-1 text-sm text-text-3">{data.total} total actions</p>
        )}
      </div>

      <GlassCard className="overflow-hidden !p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border-glass text-left">
                <th className="px-4 py-3 font-medium text-text-3">When</th>
                <th className="px-4 py-3 font-medium text-text-3">Admin</th>
                <th className="px-4 py-3 font-medium text-text-3">Action</th>
                <th className="px-4 py-3 font-medium text-text-3">User</th>
                <th className="px-4 py-3 font-medium text-text-3">Details</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-text-3">
                    Loading...
                  </td>
                </tr>
              ) : data?.activities.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-text-3">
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
                      className="border-b border-border-glass transition-colors hover:bg-bg-glass-hover"
                    >
                      <td className="px-4 py-3 text-text-3 whitespace-nowrap">
                        {new Date(a.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-text-2">{a.adminEmail}</td>
                      <td className="px-4 py-3">
                        <span className={`font-medium ${info.color}`}>
                          {info.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/admin/users/${a.userId}`}
                          className="text-accent-pink hover:text-accent-orange transition-colors"
                        >
                          {a.userEmail ?? a.userId}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-text-3">
                        {a.plan && (
                          <span className="capitalize">{a.plan}</span>
                        )}
                        {a.daysGranted != null && (
                          <span> +{a.daysGranted}d</span>
                        )}
                        {a.note && (
                          <span className="ml-2 text-text-3">— {a.note}</span>
                        )}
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
