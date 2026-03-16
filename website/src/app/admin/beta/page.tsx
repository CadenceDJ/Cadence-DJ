"use client";

import { useCallback, useEffect, useState } from "react";
import GlassCard from "@/components/GlassCard";
import Link from "next/link";
import { siteConfig } from "@/lib/site-config";

/* ── Types ────────────────────────────────────────────── */

type Tab = "invites" | "builds";

interface BetaUser {
  id: string;
  email: string;
  name: string | null;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  createdAt: string | null;
  betaAccess: boolean;
  betaInterest: boolean;
  betaInviteStatus: string | null;
  betaInvitedBy: string | null;
  betaInvitedAt: string | null;
  plan: string | null;
  subscriptionStatus: string | null;
}

interface BetaStats {
  totalBetaUsers: number;
  pendingInvites: number;
  revokedCount: number;
  activeRecent7d: number;
  betaInterestCount: number;
  totalSignups: number;
  planDistribution: Record<string, number>;
}

interface BuildUserEntry {
  id: string;
  email: string;
  name: string | null;
}

/* ── Constants ────────────────────────────────────────── */

const CURRENT_VERSION = siteConfig.appVersion;
const DOWNLOAD_PAGE = "https://cadencedj.com/download";

/* ── Shared Helpers ──────────────────────────────────── */

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">
      {children}
    </p>
  );
}

function StatusDot({ status }: { status: string | null }) {
  let color = "bg-text-4";
  let label = status ?? "none";

  if (status === "active") {
    color = "bg-emerald-400";
    label = "Active";
  } else if (status === "invited") {
    color = "bg-amber-400";
    label = "Invited";
  } else if (status === "revoked") {
    color = "bg-red-400";
    label = "Revoked";
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-1.5 w-1.5 rounded-full ${color}`} />
      <span className="text-[13px] text-text-2 capitalize">{label}</span>
    </span>
  );
}

function timeAgo(dateStr: string | null): string {
  if (!dateStr) return "—";
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString();
}

const INPUT_CLS =
  "w-full rounded-lg border border-border-default bg-bg-surface px-4 py-2 text-[13px] text-text-1 placeholder:text-text-3 focus:border-accent-pink focus:outline-none";

/* ══════════════════════════════════════════════════════════
   Main Page
   ══════════════════════════════════════════════════════════ */

export default function AdminBetaPage() {
  const [tab, setTab] = useState<Tab>("invites");

  const tabs: { key: Tab; label: string }[] = [
    { key: "invites", label: "Invite Management" },
    { key: "builds", label: "Build Notifications" },
  ];

  return (
    <div className="space-y-8">
      {/* Page header */}
      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.15em] text-accent-pink">
          Beta Operations
        </p>
        <h1 className="text-2xl font-bold tracking-tight">Beta Management</h1>
        <p className="mt-1 text-[13px] text-text-3">
          Invite users, manage access, and send build notifications
        </p>
      </div>

      {/* Segmented tab control */}
      <div className="inline-flex rounded-xl border border-border-default bg-bg-surface p-1">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`rounded-lg px-5 py-2 text-[13px] font-medium transition-colors ${
              tab === t.key
                ? "bg-accent-pink/10 text-accent-pink"
                : "text-text-3 hover:text-text-1 hover:bg-bg-hover"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "invites" ? <InviteManagementTab /> : <BuildNotificationsTab />}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════
   Tab 1 — Invite Management
   ══════════════════════════════════════════════════════════ */

function InviteManagementTab() {
  const [stats, setStats] = useState<BetaStats | null>(null);
  const [betaUsers, setBetaUsers] = useState<BetaUser[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 20;

  // Invite form
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviting, setInviting] = useState(false);
  const [inviteResult, setInviteResult] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/beta/stats");
      if (res.ok) setStats(await res.json());
    } catch (err) {
      console.error("Failed to fetch beta stats:", err);
    }
  }, []);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(page * PAGE_SIZE),
      });
      if (search) params.set("q", search);
      if (statusFilter) params.set("status", statusFilter);

      const res = await fetch(`/api/admin/beta/users?${params}`);
      if (res.ok) {
        const data = await res.json();
        setBetaUsers(data.users);
        setTotal(data.total);
      }
    } catch (err) {
      console.error("Failed to fetch beta users:", err);
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // Reset page when filters change
  useEffect(() => {
    setPage(0);
  }, [search, statusFilter]);

  async function handleInvite() {
    setInviteResult(null);
    const email = inviteEmail.trim().toLowerCase();
    if (!email || !email.includes("@")) {
      setInviteResult({ type: "err", text: "Enter a valid email" });
      return;
    }
    setInviting(true);
    try {
      const res = await fetch("/api/admin/beta/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, name: inviteName.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setInviteResult({ type: "err", text: data.error ?? "Failed to invite" });
        return;
      }
      setInviteResult({ type: "ok", text: `Invite sent to ${email}` });
      setInviteEmail("");
      setInviteName("");
      fetchStats();
      fetchUsers();
    } catch {
      setInviteResult({ type: "err", text: "Network error" });
    } finally {
      setInviting(false);
    }
  }

  // Inline feedback for grant/revoke actions
  const [actionResult, setActionResult] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function handleRevoke(userId: string) {
    setActionResult(null);
    try {
      const res = await fetch("/api/admin/beta/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      if (res.ok) {
        setActionResult({ type: "ok", text: "Beta access revoked" });
        fetchStats();
        fetchUsers();
      } else {
        const data = await res.json();
        setActionResult({ type: "err", text: data.error ?? "Revoke failed" });
      }
    } catch (err) {
      console.error("Revoke failed:", err);
      setActionResult({ type: "err", text: "Network error — revoke failed" });
    }
  }

  async function handleGrant(userId: string) {
    setActionResult(null);
    try {
      const res = await fetch("/api/admin/beta/grant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      if (res.ok) {
        setActionResult({ type: "ok", text: "Beta access granted + welcome email sent" });
        fetchStats();
        fetchUsers();
      } else {
        const data = await res.json();
        setActionResult({ type: "err", text: data.error ?? "Grant failed" });
      }
    } catch (err) {
      console.error("Grant failed:", err);
      setActionResult({ type: "err", text: "Network error — grant failed" });
    }
  }

  const totalPages = Math.ceil(total / PAGE_SIZE);

  /* Status filter options as segments */
  const filterOptions = [
    { value: "all", label: "All" },
    { value: "", label: "Beta" },
    { value: "active", label: "Active" },
    { value: "invited", label: "Invited" },
    { value: "interested", label: "Interested" },
    { value: "revoked", label: "Revoked" },
  ];

  return (
    <div className="space-y-6">
      {/* Stats row */}
      {stats && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <StatCard label="Total Signups" value={stats.totalSignups} />
          <StatCard label="Beta Users" value={stats.totalBetaUsers} color="text-accent-pink" />
          <StatCard label="Interested" value={stats.betaInterestCount} color="text-violet-400" />
          <StatCard label="Pending" value={stats.pendingInvites} color="text-amber-400" />
          <StatCard label="New (7d)" value={stats.activeRecent7d} color="text-emerald-400" />
          <StatCard label="Revoked" value={stats.revokedCount} color="text-red-400" />
        </div>
      )}

      {/* Invite form */}
      <GlassCard>
        <SectionLabel>Send Invite</SectionLabel>

        {inviteResult && (
          <div
            className={`mb-4 rounded-lg px-4 py-2.5 text-[13px] ${
              inviteResult.type === "ok"
                ? "bg-emerald-400/10 text-emerald-400"
                : "bg-red-400/10 text-red-400"
            }`}
          >
            {inviteResult.text}
          </div>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label className="mb-1 block text-[11px] text-text-3">Email *</label>
            <input
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="dj@example.com"
              className={INPUT_CLS}
              onKeyDown={(e) => e.key === "Enter" && handleInvite()}
            />
          </div>
          <div className="sm:w-48">
            <label className="mb-1 block text-[11px] text-text-3">Name (optional)</label>
            <input
              type="text"
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="DJ Name"
              className={INPUT_CLS}
              onKeyDown={(e) => e.key === "Enter" && handleInvite()}
            />
          </div>
          <button
            onClick={handleInvite}
            disabled={inviting}
            className="rounded-lg bg-accent-pink px-6 py-2.5 text-[13px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
          >
            {inviting ? "Sending..." : "Send Invite"}
          </button>
        </div>
      </GlassCard>

      {/* Action feedback */}
      {actionResult && (
        <div
          className={`rounded-lg px-4 py-2.5 text-[13px] ${
            actionResult.type === "ok"
              ? "bg-emerald-400/10 text-emerald-400"
              : "bg-red-400/10 text-red-400"
          }`}
        >
          {actionResult.text}
        </div>
      )}

      {/* Beta users table */}
      <GlassCard>
        {/* Control bar */}
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <SectionLabel>
            Users{" "}
            <span className="text-[11px] font-normal normal-case tracking-normal text-text-4">
              {total}
            </span>
          </SectionLabel>

          <div className="flex items-center gap-2">
            {/* Search */}
            <div className="relative">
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
                placeholder="Search..."
                className="w-full rounded-lg border border-border-default bg-bg-surface py-1.5 pl-9 pr-3 text-[13px] text-text-1 placeholder:text-text-3 focus:border-accent-pink focus:outline-none sm:w-44"
              />
            </div>
          </div>
        </div>

        {/* Segmented filter */}
        <div className="mb-4 inline-flex flex-wrap rounded-lg border border-border-default bg-bg-surface p-0.5">
          {filterOptions.map((opt) => (
            <button
              key={opt.value}
              onClick={() => setStatusFilter(opt.value)}
              className={`rounded-md px-3 py-1 text-[11px] font-medium transition-colors ${
                statusFilter === opt.value
                  ? "bg-accent-pink/10 text-accent-pink"
                  : "text-text-3 hover:text-text-1"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-border-default border-t-accent-pink" />
          </div>
        ) : betaUsers.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-[13px] text-text-3">No users match this filter</p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border-default text-left">
                    <th className="pb-3 pr-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">User</th>
                    <th className="pb-3 pr-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">Status</th>
                    <th className="hidden pb-3 pr-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3 sm:table-cell">Plan</th>
                    <th className="hidden pb-3 pr-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3 md:table-cell">Invited</th>
                    <th className="hidden pb-3 pr-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3 md:table-cell">Joined</th>
                    <th className="pb-3 text-right text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-default">
                  {betaUsers.map((u) => (
                    <tr key={u.id} className="transition-colors hover:bg-bg-hover">
                      {/* User column — name + email stacked */}
                      <td className="py-3 pr-4">
                        <Link href={`/admin/users/${u.id}`} className="group block min-w-0">
                          <p className="truncate text-[13px] font-medium text-text-1 group-hover:text-accent-pink transition-colors">
                            {u.name || u.firstName || u.email.split("@")[0]}
                          </p>
                          <p className="truncate font-mono text-[11px] text-text-3">{u.email}</p>
                        </Link>
                      </td>

                      {/* Status — dot + label + interest badge */}
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2">
                          <StatusDot status={u.betaInviteStatus} />
                          {u.betaInterest && !u.betaAccess && (
                            <span className="rounded-md bg-violet-400/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-violet-400">
                              interested
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Plan */}
                      <td className="hidden py-3 pr-4 sm:table-cell">
                        <span className="text-[13px] text-text-2 capitalize">
                          {u.plan?.replace("_", " ") ?? "Free"}
                        </span>
                      </td>

                      {/* Invited at */}
                      <td className="hidden py-3 pr-4 md:table-cell">
                        <span className="text-[11px] text-text-3" title={u.betaInvitedAt ?? undefined}>
                          {u.betaInvitedAt ? timeAgo(u.betaInvitedAt) : "—"}
                        </span>
                      </td>

                      {/* Joined */}
                      <td className="hidden py-3 pr-4 md:table-cell">
                        <span className="text-[11px] text-text-3" title={u.createdAt ?? undefined}>
                          {u.createdAt ? timeAgo(u.createdAt) : "—"}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          {!u.betaAccess && (
                            <button
                              onClick={() => handleGrant(u.id)}
                              className="rounded-md border border-emerald-400/20 bg-emerald-400/5 px-2.5 py-1 text-[11px] font-medium text-emerald-400 transition-colors hover:bg-emerald-400/10"
                            >
                              Grant
                            </button>
                          )}
                          {(u.betaInviteStatus === "active" || u.betaInviteStatus === "invited") && (
                            <button
                              onClick={() => handleRevoke(u.id)}
                              className="rounded-md border border-red-400/20 bg-red-400/5 px-2.5 py-1 text-[11px] font-medium text-red-400 transition-colors hover:bg-red-400/10"
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between border-t border-border-default pt-4">
                <p className="text-[11px] text-text-3">
                  Page {page + 1} of {totalPages}
                </p>
                <div className="flex gap-1.5">
                  <button
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    disabled={page === 0}
                    className="rounded-md border border-border-default px-3 py-1 text-[11px] text-text-2 transition-colors hover:bg-bg-hover disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                    disabled={page >= totalPages - 1}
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

/* ── Stat Card ───────────────────────────────────────── */

function StatCard({ label, value, color }: { label: string; value: number; color?: string }) {
  return (
    <div className="rounded-xl border border-border-default bg-bg-elevated p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">{label}</p>
      <p className={`mt-1.5 text-2xl font-bold tabular-nums ${color ?? "text-text-1"}`}>{value}</p>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════
   Tab 2 — Build Notifications
   ══════════════════════════════════════════════════════════ */

function BuildNotificationsTab() {
  const [users, setUsers] = useState<BuildUserEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [manualEmails, setManualEmails] = useState("");

  const [version, setVersion] = useState<string>(CURRENT_VERSION);
  const [notes, setNotes] = useState("");

  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const fetchUsers = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/users?limit=500");
      if (!res.ok) return;
      const data = await res.json();
      setUsers(
        data.users.map((u: { id: string; email: string; name: string | null }) => ({
          id: u.id,
          email: u.email,
          name: u.name,
        }))
      );
    } catch (err) {
      console.error("Failed to fetch users:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const filteredUsers = users.filter(
    (u) =>
      u.email.toLowerCase().includes(search.toLowerCase()) ||
      (u.name && u.name.toLowerCase().includes(search.toLowerCase()))
  );

  function toggleUser(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAll() {
    if (selected.size === filteredUsers.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(filteredUsers.map((u) => u.id)));
    }
  }

  const totalRecipients =
    selected.size +
    (manualEmails.trim()
      ? manualEmails
          .split(/[,\n]+/)
          .filter((e) => e.trim().includes("@")).length
      : 0);

  async function handleSend() {
    setResult(null);

    const recipients: Array<{ email: string; name?: string }> = [];

    for (const u of users) {
      if (selected.has(u.id)) {
        recipients.push({ email: u.email, name: u.name ?? undefined });
      }
    }

    if (manualEmails.trim()) {
      const extras = manualEmails
        .split(/[,\n]+/)
        .map((e) => e.trim())
        .filter((e) => e.includes("@"));
      for (const email of extras) {
        if (!recipients.some((r) => r.email === email)) {
          recipients.push({ email });
        }
      }
    }

    if (recipients.length === 0) {
      setResult({ type: "err", text: "No recipients selected" });
      return;
    }
    if (!version.trim()) {
      setResult({ type: "err", text: "Version is required" });
      return;
    }

    setSending(true);
    try {
      const res = await fetch("/api/admin/beta-email/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipients,
          version: version.trim(),
          notes: notes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setResult({ type: "err", text: data.error ?? "Failed to send" });
        return;
      }
      const failedCount = data.failed?.length ?? 0;
      setResult({
        type: failedCount > 0 ? "err" : "ok",
        text: `Sent ${data.sent}/${data.total} emails${failedCount > 0 ? ` (${failedCount} failed)` : ""}`,
      });
    } catch {
      setResult({ type: "err", text: "Network error" });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Current build info */}
      <GlassCard>
        <SectionLabel>Current Build</SectionLabel>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-3xl font-bold tabular-nums text-accent-pink font-mono">v{CURRENT_VERSION}</p>
            <p className="mt-1 text-[11px] text-text-3">
              Beta emails link recipients to{" "}
              <code className="text-text-2 font-mono text-[11px]">{DOWNLOAD_PAGE}</code>
            </p>
          </div>
          <a
            href={DOWNLOAD_PAGE}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-accent-pink/20 bg-accent-pink/5 px-4 py-2 text-[13px] font-medium text-accent-pink transition-colors hover:bg-accent-pink/10"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
            </svg>
            Download Page
          </a>
        </div>
      </GlassCard>

      {result && (
        <div
          className={`rounded-lg px-4 py-2.5 text-[13px] ${
            result.type === "ok"
              ? "bg-emerald-400/10 text-emerald-400"
              : "bg-red-400/10 text-red-400"
          }`}
        >
          {result.text}
        </div>
      )}

      {/* Email details */}
      <GlassCard>
        <SectionLabel>Email Details</SectionLabel>
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-[11px] text-text-3">Version *</label>
            <input
              type="text"
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              placeholder="0.8.2"
              className={`sm:w-64 ${INPUT_CLS}`}
            />
            <p className="mt-1 text-[11px] text-text-3">
              Pre-filled with current version. Edit if sending for a different build.
            </p>
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-text-3">Release Notes (optional)</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder="What's new in this build..."
              className={`resize-none ${INPUT_CLS}`}
            />
          </div>
        </div>
      </GlassCard>

      {/* Recipients */}
      <GlassCard>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <SectionLabel>
            Recipients{" "}
            <span className="text-[11px] font-normal normal-case tracking-normal text-text-4">
              {selected.size} selected
            </span>
          </SectionLabel>
          <div className="relative">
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
              placeholder="Search users..."
              className="w-full rounded-lg border border-border-default bg-bg-surface py-1.5 pl-9 pr-3 text-[13px] text-text-1 placeholder:text-text-3 focus:border-accent-pink focus:outline-none sm:w-56"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-8">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-border-default border-t-accent-pink" />
          </div>
        ) : (
          <>
            <label className="mb-3 flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={selected.size === filteredUsers.length && filteredUsers.length > 0}
                onChange={selectAll}
                className="h-4 w-4 rounded border-border-default bg-bg-surface accent-accent-pink"
              />
              <span className="text-[11px] text-text-3">
                {selected.size === filteredUsers.length ? "Deselect all" : "Select all"}{" "}
                ({filteredUsers.length})
              </span>
            </label>

            <div className="max-h-64 space-y-0.5 overflow-y-auto rounded-lg border border-border-default p-1.5">
              {filteredUsers.length === 0 ? (
                <p className="py-4 text-center text-[13px] text-text-3">No users found</p>
              ) : (
                filteredUsers.map((u) => (
                  <label
                    key={u.id}
                    className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-bg-hover"
                  >
                    <input
                      type="checkbox"
                      checked={selected.has(u.id)}
                      onChange={() => toggleUser(u.id)}
                      className="h-4 w-4 shrink-0 rounded border-border-default bg-bg-surface accent-accent-pink"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-[13px] text-text-1">{u.email}</p>
                      {u.name && (
                        <p className="truncate text-[11px] text-text-3">{u.name}</p>
                      )}
                    </div>
                  </label>
                ))
              )}
            </div>
          </>
        )}

        <div className="mt-4">
          <label className="mb-1 block text-[11px] text-text-3">
            Additional emails (comma or newline separated)
          </label>
          <textarea
            value={manualEmails}
            onChange={(e) => setManualEmails(e.target.value)}
            rows={2}
            placeholder="friend@example.com, tester@example.com"
            className={`resize-none ${INPUT_CLS}`}
          />
        </div>
      </GlassCard>

      {/* Send */}
      <div className="flex items-center gap-4">
        <button
          onClick={handleSend}
          disabled={sending || totalRecipients === 0}
          className="rounded-lg bg-accent-pink px-6 py-2.5 text-[13px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {sending ? "Sending..." : "Send Beta Email"}
        </button>
        <span className="text-[11px] text-text-3">
          {totalRecipients} {totalRecipients === 1 ? "recipient" : "recipients"}
        </span>
      </div>
    </div>
  );
}
