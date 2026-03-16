"use client";

import { useCallback, useEffect, useState } from "react";
import GlassCard from "@/components/GlassCard";
import { timeAgo } from "@/lib/utils";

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
      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.15em]" style={{ color: "#C47AAC" }}>
            Growth
          </p>
          <h1 className="text-2xl font-bold tracking-tight">Waitlist</h1>
          <p className="mt-1 text-[13px] text-text-3">
            {data ? `${data.total} entries` : "Waitlist signups and management"}
          </p>
        </div>
        <button
          onClick={handleExportCSV}
          disabled={exporting}
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-border-default px-4 py-2 text-[13px] font-medium text-text-2 transition-colors hover:bg-bg-hover disabled:opacity-50"
        >
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
          </svg>
          {exporting ? "Exporting..." : "Export CSV"}
        </button>
      </div>

      {/* Search */}
      <form onSubmit={handleSearch} className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <svg
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-3"
            fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
          </svg>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by email..."
            className="w-full rounded-lg border border-border-default bg-bg-surface py-2 pl-9 pr-4 text-[13px] text-text-1 placeholder:text-text-3 focus:border-accent-pink focus:outline-none"
          />
        </div>
        <button
          type="submit"
          className="self-start rounded-lg bg-bg-hover px-4 py-2 text-[13px] font-medium text-text-1 transition-colors hover:bg-border-default sm:self-auto"
        >
          Search
        </button>
      </form>

      {/* Table */}
      <GlassCard className="overflow-hidden !p-0">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border-default text-left">
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">Email</th>
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">Joined</th>
                <th className="px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3" />
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={3} className="px-4 py-12 text-center">
                    <div className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-border-default border-t-accent-pink" />
                  </td>
                </tr>
              ) : data?.entries.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-12 text-center text-[13px] text-text-3">
                    No entries found.
                  </td>
                </tr>
              ) : (
                data?.entries.map((entry) => (
                  <tr
                    key={entry.id}
                    className="border-b border-border-default transition-colors hover:bg-bg-hover"
                  >
                    <td className="px-4 py-3">
                      <span className="text-[13px] text-text-1">{entry.email}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-[11px] text-text-3" title={new Date(entry.createdAt).toLocaleString()}>
                        {timeAgo(entry.createdAt)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => handleRemove(entry.id)}
                        disabled={removing === entry.id}
                        className="text-[11px] text-text-3 transition-colors hover:text-accent-red disabled:opacity-50"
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
