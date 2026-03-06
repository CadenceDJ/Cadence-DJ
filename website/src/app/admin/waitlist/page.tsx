"use client";

import { useCallback, useEffect, useState } from "react";
import GlassCard from "@/components/GlassCard";

interface WaitlistEntry {
  id: string;
  email: string;
  createdAt: string;
}

interface WaitlistResponse {
  entries: WaitlistEntry[];
  total: number;
  limit: number;
  offset: number;
}

const PAGE_SIZE = 30;

export default function AdminWaitlistPage() {
  const [data, setData] = useState<WaitlistResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [removing, setRemoving] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const fetchWaitlist = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(page * PAGE_SIZE),
      });
      if (search) params.set("q", search);

      const res = await fetch(`/api/admin/waitlist?${params}`);
      const json: WaitlistResponse = await res.json();
      setData(json);
    } catch (err) {
      console.error("Waitlist operation failed:", err);
    } finally {
      setLoading(false);
    }
  }, [search, page]);

  useEffect(() => {
    fetchWaitlist();
  }, [fetchWaitlist]);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(0);
    fetchWaitlist();
  }

  async function handleRemove(id: string) {
    setRemoving(id);
    try {
      await fetch(`/api/admin/waitlist/${id}`, { method: "DELETE" });
      fetchWaitlist();
    } catch (err) {
      console.error("Waitlist operation failed:", err);
    } finally {
      setRemoving(null);
    }
  }

  async function handleExportCSV() {
    setExporting(true);
    try {
      // Fetch all entries (up to 10k)
      const res = await fetch("/api/admin/waitlist?limit=10000");
      const json: WaitlistResponse = await res.json();

      const csv = [
        "email,joined",
        ...json.entries.map(
          (e) => `${e.email},${new Date(e.createdAt).toISOString()}`
        ),
      ].join("\n");

      const blob = new Blob([csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `cadence-waitlist-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Waitlist operation failed:", err);
    } finally {
      setExporting(false);
    }
  }

  const totalPages = data ? Math.ceil(data.total / PAGE_SIZE) : 0;

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[var(--text-3)] mb-2">
            Admin
          </p>
          <h1 className="text-3xl font-bold tracking-tight">Waitlist</h1>
          {data && (
            <p className="mt-1 text-sm text-text-3">{data.total} entries</p>
          )}
        </div>
        <button
          onClick={handleExportCSV}
          disabled={exporting}
          className="rounded-lg border border-border-glass px-4 py-2 text-sm font-medium text-text-2 transition-colors hover:bg-bg-glass-hover disabled:opacity-50"
        >
          {exporting ? "Exporting..." : "Export CSV"}
        </button>
      </div>

      {/* Search */}
      <form onSubmit={handleSearch} className="flex gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by email..."
          className="flex-1 rounded-lg border border-border-glass bg-bg-glass px-4 py-2 text-sm text-text-1 placeholder:text-text-3 focus:border-accent-pink focus:outline-none"
        />
        <button
          type="submit"
          className="rounded-lg bg-bg-glass-hover px-4 py-2 text-sm font-medium text-text-1 transition-colors hover:bg-border-glass"
        >
          Search
        </button>
      </form>

      {/* Table */}
      <GlassCard className="overflow-hidden !p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border-glass text-left">
                <th className="px-4 py-3 font-medium text-text-3">Email</th>
                <th className="px-4 py-3 font-medium text-text-3">Joined</th>
                <th className="px-4 py-3 font-medium text-text-3" />
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={3} className="px-4 py-8 text-center text-text-3">
                    Loading...
                  </td>
                </tr>
              ) : data?.entries.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-8 text-center text-text-3">
                    No entries found.
                  </td>
                </tr>
              ) : (
                data?.entries.map((entry) => (
                  <tr
                    key={entry.id}
                    className="border-b border-border-glass transition-colors hover:bg-bg-glass-hover"
                  >
                    <td className="px-4 py-3 text-text-1">{entry.email}</td>
                    <td className="px-4 py-3 text-text-3">
                      {new Date(entry.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => handleRemove(entry.id)}
                        disabled={removing === entry.id}
                        className="text-xs text-text-3 hover:text-accent-red transition-colors disabled:opacity-50"
                      >
                        {removing === entry.id ? "Removing..." : "Remove"}
                      </button>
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
