"use client";

import { useCallback, useEffect, useState } from "react";
import GlassCard from "@/components/GlassCard";

interface MarketingUser {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  marketingOptIn: boolean;
  createdAt: string;
}

interface MarketingResponse {
  users: MarketingUser[];
  total: number;
  limit: number;
  offset: number;
}

const PAGE_SIZE = 30;

export default function AdminMarketingPage() {
  const [data, setData] = useState<MarketingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "opted-in" | "opted-out">("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [toggling, setToggling] = useState<string | null>(null);

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        filter,
        offset: String(page * PAGE_SIZE),
      });
      if (search) params.set("q", search);

      const res = await fetch(`/api/admin/marketing?${params}`);
      const json: MarketingResponse = await res.json();
      setData(json);
    } catch (err) {
      console.error("Marketing operation failed:", err);
    } finally {
      setLoading(false);
    }
  }, [filter, search, page]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(0);
    fetchList();
  }

  async function toggleOptIn(userId: string, optIn: boolean) {
    setToggling(userId);
    try {
      await fetch("/api/admin/marketing/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, optIn }),
      });
      // Update locally for instant feedback
      setData((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((u) =>
                u.id === userId ? { ...u, marketingOptIn: optIn } : u
              ),
            }
          : prev
      );
    } catch (err) {
      console.error("Marketing operation failed:", err);
    } finally {
      setToggling(null);
    }
  }

  function handleExport() {
    const params = new URLSearchParams({ filter });
    window.open(`/api/admin/marketing/export?${params}`, "_blank");
  }

  const totalPages = data ? Math.ceil(data.total / PAGE_SIZE) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest mb-2" style={{ color: "#6656B2" }}>
            Marketing
          </p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Marketing List</h1>
          {data && (
            <p className="mt-1 text-sm text-text-3">{data.total} users matching filter</p>
          )}
        </div>
        <button
          onClick={handleExport}
          className="self-start rounded-lg border border-border-default px-4 py-2 text-sm font-medium text-text-1 transition-colors hover:bg-bg-hover"
        >
          Export CSV
        </button>
      </div>

      {/* Filter tabs */}
      <div className="flex flex-wrap gap-2">
        {(["all", "opted-in", "opted-out"] as const).map((f) => (
          <button
            key={f}
            onClick={() => { setFilter(f); setPage(0); }}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
              filter === f
                ? "bg-[#6656B2]/10 text-[#6656B2]"
                : "text-text-3 hover:text-text-1 hover:bg-bg-hover"
            }`}
          >
            {f === "all" ? "All Users" : f === "opted-in" ? "Opted In" : "Opted Out"}
          </button>
        ))}
      </div>

      {/* Search */}
      <form onSubmit={handleSearch} className="flex flex-col gap-3 sm:flex-row">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by email..."
          className="flex-1 rounded-lg border border-border-default bg-[var(--bg-surface)] px-4 py-2 text-sm text-text-1 placeholder:text-text-3 focus:border-accent-pink focus:outline-none"
        />
        <button
          type="submit"
          className="self-start rounded-lg border border-border-default bg-bg-elevated px-4 py-2 text-sm font-medium text-text-1 transition-colors hover:bg-bg-hover sm:self-auto"
        >
          Search
        </button>
      </form>

      {/* Table */}
      <GlassCard className="overflow-hidden !p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border-default text-left">
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">Email</th>
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">Name</th>
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">Phone</th>
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">Opted In</th>
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">Joined</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-text-3">
                    Loading...
                  </td>
                </tr>
              ) : data?.users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-text-3">
                    No users found.
                  </td>
                </tr>
              ) : (
                data?.users.map((user) => (
                  <tr
                    key={user.id}
                    className="border-b border-border-default transition-colors hover:bg-bg-hover"
                  >
                    <td className="px-4 py-3 text-text-1">{user.email}</td>
                    <td className="px-4 py-3 text-text-2">{user.name || "—"}</td>
                    <td className="px-4 py-3 text-text-2">{user.phone || "—"}</td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => toggleOptIn(user.id, !user.marketingOptIn)}
                        disabled={toggling === user.id}
                        role="switch"
                        aria-checked={user.marketingOptIn}
                        aria-label={`Toggle marketing opt-in for ${user.email}`}
                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors disabled:opacity-50 ${
                          user.marketingOptIn ? "bg-accent-green" : "bg-border-default"
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                            user.marketingOptIn ? "translate-x-6" : "translate-x-1"
                          }`}
                        />
                      </button>
                    </td>
                    <td className="px-4 py-3 text-text-3">
                      {new Date(user.createdAt).toLocaleDateString()}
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
            className="rounded-lg border border-border-default px-4 py-2 text-sm text-text-2 transition-colors hover:bg-bg-hover disabled:opacity-30"
          >
            Previous
          </button>
          <span className="text-sm text-text-3">
            Page {page + 1} of {totalPages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            disabled={page >= totalPages - 1}
            className="rounded-lg border border-border-default px-4 py-2 text-sm text-text-2 transition-colors hover:bg-bg-hover disabled:opacity-30"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
