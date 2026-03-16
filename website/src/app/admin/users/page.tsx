"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import GlassCard from "@/components/GlassCard";

interface UserRow {
  id: string;
  email: string;
  name: string | null;
  createdAt: string | null;
  subscriptionStatus: string | null;
  subscriptionPlan: string | null;
  betaAccess: boolean;
}

interface UsersResponse {
  users: UserRow[];
  total: number;
  limit: number;
  offset: number;
}

const PAGE_SIZE = 20;

const STATUS_FILTERS = [
  { value: "", label: "All" },
  { value: "free", label: "Free" },
  { value: "active", label: "Active" },
  { value: "canceled", label: "Canceled" },
  { value: "beta", label: "Beta" },
] as const;

export default function AdminUsersPage() {
  const router = useRouter();
  const [data, setData] = useState<UsersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(0);
  const [showCreate, setShowCreate] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkLoading, setBulkLoading] = useState(false);
  const [showPlanChange, setShowPlanChange] = useState(false);
  const [bulkPlan, setBulkPlan] = useState("friends_family");
  const [bulkResult, setBulkResult] = useState<{ granted: number; skipped: number } | null>(null);

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (!data) return;
    if (selected.size === data.users.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(data.users.map((u) => u.id)));
    }
  }

  async function bulkExport() {
    if (selected.size === 0) return;
    const selectedUsers = data?.users.filter((u) => selected.has(u.id)) ?? [];
    const csv = [
      "email,name,plan,status,beta,joined",
      ...selectedUsers.map(
        (u) =>
          `${u.email},${u.name ?? ""},${u.subscriptionPlan ?? "free"},${u.subscriptionStatus ?? "free"},${u.betaAccess},${u.createdAt ?? ""}`
      ),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cadence-users-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function bulkSendReset() {
    if (selected.size === 0) return;
    setBulkLoading(true);
    try {
      for (const userId of selected) {
        await fetch(`/api/admin/users/${userId}/reset-password`, { method: "POST" });
      }
      setSelected(new Set());
    } catch (err) {
      console.error("Bulk reset failed:", err);
    } finally {
      setBulkLoading(false);
    }
  }

  async function bulkChangePlan() {
    if (selected.size === 0) return;
    setBulkLoading(true);
    setBulkResult(null);
    try {
      const res = await fetch("/api/admin/users/bulk-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userIds: Array.from(selected),
          plan: bulkPlan,
          periodEndDays: -1,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        console.error("Bulk plan change failed:", data.error);
        return;
      }
      setBulkResult({ granted: data.granted, skipped: data.skipped });
      setSelected(new Set());
      setShowPlanChange(false);
      fetchUsers();
    } catch (err) {
      console.error("Bulk plan change failed:", err);
    } finally {
      setBulkLoading(false);
    }
  }

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(page * PAGE_SIZE),
      });
      if (search) params.set("q", search);
      if (statusFilter) params.set("status", statusFilter);

      const res = await fetch(`/api/admin/users?${params}`);
      const json: UsersResponse = await res.json();
      setData(json);
    } catch (err) {
      console.error("Failed to fetch users:", err);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, page]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(0);
    fetchUsers();
  }

  function handleStatusChange(value: string) {
    setStatusFilter(value);
    setPage(0);
  }

  const totalPages = data ? Math.ceil(data.total / PAGE_SIZE) : 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">
            Admin
          </p>
          <h1 className="text-2xl font-bold tracking-tight">Users</h1>
          {data && (
            <p className="mt-1 text-[13px] text-text-3 tabular-nums">
              {data.total} total user{data.total !== 1 ? "s" : ""}
            </p>
          )}
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="self-start rounded-lg bg-accent-pink px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-accent-pink/90"
        >
          Create User
        </button>
      </div>

      {/* Search + Filter bar */}
      <div className="rounded-xl border border-border-default bg-bg-surface p-3">
        <form onSubmit={handleSearch} className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-text-3"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by email…"
              className="w-full rounded-lg border border-border-default bg-bg-elevated py-2 pl-9 pr-4 text-[13px] text-text-1 placeholder:text-text-3 outline-none transition-colors focus:border-accent-pink"
            />
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-border-default bg-bg-elevated">
              {STATUS_FILTERS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  onClick={() => handleStatusChange(f.value)}
                  className={`px-3 py-1.5 text-[11px] font-medium transition-colors first:rounded-l-lg last:rounded-r-lg ${
                    statusFilter === f.value
                      ? "bg-accent-pink/10 text-accent-pink"
                      : "text-text-3 hover:text-text-1"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <button
              type="submit"
              className="rounded-lg bg-bg-elevated px-3.5 py-1.5 text-[13px] font-medium text-text-2 transition-colors hover:bg-bg-hover hover:text-text-1 border border-border-default"
            >
              Search
            </button>
          </div>
        </form>
      </div>

      {/* Bulk result toast */}
      {bulkResult && (
        <div className="flex items-center gap-3 rounded-xl border border-accent-green/20 bg-accent-green/5 px-4 py-3">
          <span className="text-[13px] text-text-1">
            Plan changed for <strong>{bulkResult.granted}</strong> user{bulkResult.granted !== 1 ? "s" : ""}
            {bulkResult.skipped > 0 && (
              <span className="text-text-3"> ({bulkResult.skipped} skipped — active Stripe subs)</span>
            )}
          </span>
          <button
            onClick={() => setBulkResult(null)}
            className="ml-auto text-[11px] text-text-3 hover:text-text-1"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Bulk actions bar */}
      {selected.size > 0 && (
        <div className="flex flex-col gap-2.5 rounded-xl border border-accent-pink/20 bg-accent-pink/5 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[13px] font-medium text-text-1 tabular-nums">
              {selected.size} selected
            </span>
            <div className="h-4 w-px bg-border-default" />
            <button
              onClick={() => setShowPlanChange((v) => !v)}
              className={`rounded-lg border px-3 py-1.5 text-[11px] font-medium transition-colors ${
                showPlanChange
                  ? "border-accent-pink bg-accent-pink/10 text-accent-pink"
                  : "border-border-default text-text-1 hover:bg-bg-hover"
              }`}
            >
              Change Plan
            </button>
            <button
              onClick={bulkExport}
              className="rounded-lg border border-border-default px-3 py-1.5 text-[11px] font-medium text-text-1 transition-colors hover:bg-bg-hover"
            >
              Export CSV
            </button>
            <button
              onClick={bulkSendReset}
              disabled={bulkLoading}
              className="rounded-lg border border-border-default px-3 py-1.5 text-[11px] font-medium text-text-1 transition-colors hover:bg-bg-hover disabled:opacity-50"
            >
              {bulkLoading ? "Sending…" : "Send Password Reset"}
            </button>
            <button
              onClick={() => { setSelected(new Set()); setShowPlanChange(false); }}
              className="ml-auto text-[11px] text-text-3 transition-colors hover:text-text-1"
            >
              Clear
            </button>
          </div>

          {/* Inline plan change row */}
          {showPlanChange && (
            <div className="flex flex-wrap items-center gap-2.5 border-t border-border-default pt-2.5">
              <span className="text-[11px] text-text-3">Set plan to:</span>
              <select
                value={bulkPlan}
                onChange={(e) => setBulkPlan(e.target.value)}
                className="rounded-lg border border-border-default bg-bg-elevated px-3 py-1.5 text-[11px] text-text-1 outline-none focus:border-accent-pink"
              >
                <option value="pro">Pro</option>
                <option value="max">Max</option>
                <option value="friends_family">Friends &amp; Family</option>
              </select>
              <button
                onClick={bulkChangePlan}
                disabled={bulkLoading}
                className="rounded-lg bg-accent-pink px-3.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-accent-pink/90 disabled:opacity-50"
              >
                {bulkLoading ? "Applying…" : `Apply to ${selected.size} user${selected.size !== 1 ? "s" : ""}`}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Table */}
      <GlassCard className="overflow-hidden !p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-border-default text-left">
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={data ? selected.size === data.users.length && data.users.length > 0 : false}
                    onChange={toggleAll}
                    className="h-3.5 w-3.5 rounded border-border-default bg-bg-elevated accent-accent-pink"
                  />
                </th>
                <th className="px-4 py-3 font-medium text-text-3">Email</th>
                <th className="px-4 py-3 font-medium text-text-3">Name</th>
                <th className="px-4 py-3 font-medium text-text-3">Plan</th>
                <th className="px-4 py-3 font-medium text-text-3">Status</th>
                <th className="px-4 py-3 font-medium text-text-3">Joined</th>
                <th className="w-16 px-4 py-3 font-medium text-text-3" />
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center">
                    <div className="inline-flex items-center gap-2 text-text-3">
                      <div className="h-4 w-4 animate-spin rounded-full border-2 border-border-default border-t-accent-pink" />
                      <span className="text-[13px]">Loading users…</span>
                    </div>
                  </td>
                </tr>
              ) : data?.users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-text-3">
                    No users found{search ? ` for "${search}"` : ""}{statusFilter ? ` with status "${statusFilter}"` : ""}.
                  </td>
                </tr>
              ) : (
                data?.users.map((user) => (
                  <tr
                    key={user.id}
                    className={`border-b border-border-default transition-colors hover:bg-bg-hover ${
                      selected.has(user.id) ? "bg-accent-pink/[0.03]" : ""
                    }`}
                  >
                    <td className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selected.has(user.id)}
                        onChange={() => toggleSelect(user.id)}
                        className="h-3.5 w-3.5 rounded border-border-default bg-bg-elevated accent-accent-pink"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="text-text-1">{user.email}</span>
                        {user.betaAccess && (
                          <span className="inline-flex rounded bg-accent-purple/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent-purple">
                            Beta
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-text-2">{user.name || "—"}</td>
                    <td className="px-4 py-3">
                      <PlanBadge plan={user.subscriptionPlan} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={user.subscriptionStatus} />
                    </td>
                    <td className="px-4 py-3 text-text-3 tabular-nums whitespace-nowrap">
                      {user.createdAt
                        ? timeAgo(user.createdAt)
                        : "—"}
                    </td>
                    <td className="w-16 px-4 py-3">
                      <Link
                        href={`/admin/users/${user.id}`}
                        className="inline-flex items-center gap-1 text-[13px] font-medium text-accent-pink transition-colors hover:text-accent-orange"
                      >
                        View
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="m9 18 6-6-6-6" />
                        </svg>
                      </Link>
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
            className="rounded-lg border border-border-default px-3.5 py-1.5 text-[13px] font-medium text-text-2 transition-colors hover:bg-bg-hover disabled:opacity-30"
          >
            Previous
          </button>
          <span className="text-[13px] text-text-3 tabular-nums">
            Page {page + 1} of {totalPages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            disabled={page >= totalPages - 1}
            className="rounded-lg border border-border-default px-3.5 py-1.5 text-[13px] font-medium text-text-2 transition-colors hover:bg-bg-hover disabled:opacity-30"
          >
            Next
          </button>
        </div>
      )}

      {/* Create User Modal */}
      {showCreate && (
        <CreateUserModal
          onClose={() => setShowCreate(false)}
          onCreated={(userId) => {
            setShowCreate(false);
            router.push(`/admin/users/${userId}`);
          }}
        />
      )}
    </div>
  );
}

/* ── Components ──────────────────────────────────────── */

function CreateUserModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (userId: string) => void;
}) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [sendEmail, setSendEmail] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function generatePassword() {
    const chars = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let pw = "";
    for (let i = 0; i < 12; i++) pw += chars[Math.floor(Math.random() * chars.length)];
    setTempPassword(pw);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/admin/users/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, name: name || undefined, tempPassword, sendEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to create user");
        return;
      }
      onCreated(data.userId);
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="mx-4 w-full max-w-md rounded-xl border border-border-default bg-bg-elevated p-6 shadow-[0_16px_48px_rgba(0,0,0,0.5)]">
        <h2 className="mb-4 text-lg font-semibold text-text-1">Create User</h2>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label className="mb-1.5 block text-[13px] font-medium text-text-2">
              Email <span className="text-accent-red">*</span>
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-border-default bg-bg-surface px-4 py-2.5 text-[13px] text-text-1 placeholder:text-text-3 outline-none transition-colors focus:border-accent-pink"
              placeholder="user@example.com"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-[13px] font-medium text-text-2">
              Name <span className="text-text-3">(optional)</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-border-default bg-bg-surface px-4 py-2.5 text-[13px] text-text-1 placeholder:text-text-3 outline-none transition-colors focus:border-accent-pink"
              placeholder="Display name"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-[13px] font-medium text-text-2">
              Temporary Password <span className="text-accent-red">*</span>
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                required
                minLength={8}
                value={tempPassword}
                onChange={(e) => setTempPassword(e.target.value)}
                className="flex-1 rounded-lg border border-border-default bg-bg-surface px-4 py-2.5 font-mono text-[13px] text-text-1 placeholder:text-text-3 outline-none transition-colors focus:border-accent-pink"
                placeholder="Min 8 characters"
              />
              <button
                type="button"
                onClick={generatePassword}
                className="rounded-lg border border-border-default px-3 py-2 text-[11px] font-medium text-text-2 transition-colors hover:bg-bg-hover"
              >
                Generate
              </button>
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              checked={sendEmail}
              onChange={(e) => setSendEmail(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-border-default bg-bg-surface accent-accent-pink"
            />
            <span className="text-[13px] text-text-2">Send account email with credentials</span>
          </label>

          {error && (
            <p className="rounded-lg bg-accent-red/10 px-3 py-2 text-[13px] text-accent-red">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-border-default px-4 py-2 text-[13px] font-medium text-text-2 transition-colors hover:bg-bg-hover"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-accent-pink px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-accent-pink/90 disabled:opacity-50"
            >
              {loading ? "Creating…" : "Create User"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PlanBadge({ plan }: { plan: string | null }) {
  if (!plan) {
    return (
      <span className="inline-flex rounded-md bg-bg-hover px-2 py-0.5 text-[11px] font-medium text-text-3">
        Free
      </span>
    );
  }

  const planMap: Record<string, { label: string; classes: string }> = {
    pro: { label: "Pro", classes: "bg-accent-pink/10 text-accent-pink" },
    max: { label: "Max", classes: "bg-accent-orange/10 text-accent-orange" },
    friends_family: { label: "F&F", classes: "bg-accent-purple/10 text-accent-purple" },
    free: { label: "Free", classes: "bg-bg-hover text-text-3" },
  };

  const info = planMap[plan] ?? { label: plan, classes: "bg-bg-hover text-text-3" };

  return (
    <span className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-medium ${info.classes}`}>
      {info.label}
    </span>
  );
}

function StatusBadge({ status }: { status: string | null }) {
  if (!status) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-text-3">
        <span className="h-1.5 w-1.5 rounded-full bg-text-4" />
        No sub
      </span>
    );
  }

  const statusMap: Record<string, { color: string; dotColor: string }> = {
    active: { color: "text-accent-green", dotColor: "bg-accent-green" },
    canceled: { color: "text-accent-red", dotColor: "bg-accent-red" },
    past_due: { color: "text-accent-orange", dotColor: "bg-accent-orange" },
    trialing: { color: "text-accent-purple", dotColor: "bg-accent-purple" },
  };

  const info = statusMap[status] ?? { color: "text-text-3", dotColor: "bg-text-3" };

  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium capitalize ${info.color}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${info.dotColor}`} />
      {status.replace(/_/g, " ")}
    </span>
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
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  return new Date(dateStr).toLocaleDateString();
}
