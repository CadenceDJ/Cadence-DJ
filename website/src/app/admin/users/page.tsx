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
}

interface UsersResponse {
  users: UserRow[];
  total: number;
  limit: number;
  offset: number;
}

const PAGE_SIZE = 20;

export default function AdminUsersPage() {
  const router = useRouter();
  const [data, setData] = useState<UsersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [showCreate, setShowCreate] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkLoading, setBulkLoading] = useState(false);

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
      "email,name,status,joined",
      ...selectedUsers.map(
        (u) =>
          `${u.email},${u.name ?? ""},${u.subscriptionStatus ?? "free"},${u.createdAt ?? ""}`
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

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(page * PAGE_SIZE),
      });
      if (search) params.set("q", search);

      const res = await fetch(`/api/admin/users?${params}`);
      const json: UsersResponse = await res.json();
      setData(json);
    } catch (err) {
      console.error("Failed to fetch users:", err);
    } finally {
      setLoading(false);
    }
  }, [search, page]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(0);
    fetchUsers();
  }

  const totalPages = data ? Math.ceil(data.total / PAGE_SIZE) : 0;

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[var(--text-3)] mb-2">
            Admin
          </p>
          <h1 className="text-3xl font-bold tracking-tight">Users</h1>
          {data && (
            <p className="mt-1 text-sm text-text-3">{data.total} total users</p>
          )}
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="rounded-lg bg-gradient-to-r from-accent-orange via-accent-pink to-accent-purple px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-accent-pink/20 transition-opacity hover:opacity-90"
        >
          Create User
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

      {/* Bulk actions bar */}
      {selected.size > 0 && (
        <div className="flex items-center gap-3 rounded-lg border border-accent-pink/20 bg-accent-pink/5 px-4 py-3">
          <span className="text-sm font-medium text-text-1">
            {selected.size} selected
          </span>
          <button
            onClick={bulkExport}
            className="rounded-lg border border-border-glass px-3 py-1.5 text-xs font-medium text-text-1 transition-colors hover:bg-bg-glass-hover"
          >
            Export CSV
          </button>
          <button
            onClick={bulkSendReset}
            disabled={bulkLoading}
            className="rounded-lg border border-border-glass px-3 py-1.5 text-xs font-medium text-text-1 transition-colors hover:bg-bg-glass-hover disabled:opacity-50"
          >
            {bulkLoading ? "Sending..." : "Send Password Reset"}
          </button>
          <button
            onClick={() => setSelected(new Set())}
            className="ml-auto text-xs text-text-3 hover:text-text-1"
          >
            Clear
          </button>
        </div>
      )}

      {/* Table */}
      <GlassCard className="overflow-hidden !p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border-glass text-left">
                <th className="px-4 py-3 w-10">
                  <input
                    type="checkbox"
                    checked={data ? selected.size === data.users.length && data.users.length > 0 : false}
                    onChange={toggleAll}
                    className="h-4 w-4 rounded border-border-glass-strong bg-bg-glass accent-[var(--accent-pink)]"
                  />
                </th>
                <th className="px-4 py-3 font-medium text-text-3">Email</th>
                <th className="px-4 py-3 font-medium text-text-3">Name</th>
                <th className="px-4 py-3 font-medium text-text-3">Plan</th>
                <th className="px-4 py-3 font-medium text-text-3">Joined</th>
                <th className="px-4 py-3 font-medium text-text-3" />
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-text-3">
                    Loading...
                  </td>
                </tr>
              ) : data?.users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-text-3">
                    No users found.
                  </td>
                </tr>
              ) : (
                data?.users.map((user) => (
                  <tr
                    key={user.id}
                    className="border-b border-border-glass transition-colors hover:bg-bg-glass-hover"
                  >
                    <td className="px-4 py-3 w-10">
                      <input
                        type="checkbox"
                        checked={selected.has(user.id)}
                        onChange={() => toggleSelect(user.id)}
                        className="h-4 w-4 rounded border-border-glass-strong bg-bg-glass accent-[var(--accent-pink)]"
                      />
                    </td>
                    <td className="px-4 py-3 text-text-1">{user.email}</td>
                    <td className="px-4 py-3 text-text-2">{user.name || "—"}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={user.subscriptionStatus} />
                    </td>
                    <td className="px-4 py-3 text-text-3">
                      {user.createdAt
                        ? new Date(user.createdAt).toLocaleDateString()
                        : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/users/${user.id}`}
                        className="text-sm font-medium text-accent-pink hover:text-accent-orange transition-colors"
                      >
                        View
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="glass-panel gradient-border w-full max-w-md mx-4 p-6">
        <h2 className="text-lg font-semibold text-text-1 mb-4">Create User</h2>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-text-2">
              Email <span className="text-accent-red">*</span>
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-border-glass-strong bg-bg-glass px-4 py-2.5 text-sm text-text-1 placeholder:text-text-3 focus:border-accent-pink focus:outline-none"
              placeholder="user@example.com"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-text-2">
              Name <span className="text-text-3">(optional)</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-border-glass-strong bg-bg-glass px-4 py-2.5 text-sm text-text-1 placeholder:text-text-3 focus:border-accent-pink focus:outline-none"
              placeholder="Display name"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-text-2">
              Temporary Password <span className="text-accent-red">*</span>
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                required
                minLength={8}
                value={tempPassword}
                onChange={(e) => setTempPassword(e.target.value)}
                className="flex-1 rounded-lg border border-border-glass-strong bg-bg-glass px-4 py-2.5 text-sm text-text-1 font-mono placeholder:text-text-3 focus:border-accent-pink focus:outline-none"
                placeholder="Min 8 characters"
              />
              <button
                type="button"
                onClick={generatePassword}
                className="rounded-lg border border-border-glass px-3 py-2 text-xs font-medium text-text-2 transition-colors hover:bg-bg-glass-hover"
              >
                Generate
              </button>
            </div>
          </div>
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={sendEmail}
              onChange={(e) => setSendEmail(e.target.checked)}
              className="h-4 w-4 rounded border-border-glass-strong bg-bg-glass accent-[var(--accent-pink)]"
            />
            <span className="text-sm text-text-2">Send account email with credentials</span>
          </label>

          {error && (
            <p className="rounded-lg bg-accent-red/10 px-3 py-2 text-sm text-accent-red">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-border-glass px-4 py-2 text-sm font-medium text-text-2 transition-colors hover:bg-bg-glass-hover"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-gradient-to-r from-accent-orange via-accent-pink to-accent-purple px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {loading ? "Creating..." : "Create User"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string | null }) {
  if (!status) {
    return (
      <span className="inline-flex rounded-full bg-bg-glass px-2.5 py-0.5 text-xs font-medium text-text-3">
        Free
      </span>
    );
  }

  const colors: Record<string, string> = {
    active: "bg-accent-green/10 text-accent-green",
    canceled: "bg-accent-red/10 text-accent-red",
    past_due: "bg-accent-orange/10 text-accent-orange",
    trialing: "bg-accent-purple/10 text-accent-purple",
  };

  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
        colors[status] ?? "bg-bg-glass text-text-3"
      }`}
    >
      {status.replace(/_/g, " ")}
    </span>
  );
}
