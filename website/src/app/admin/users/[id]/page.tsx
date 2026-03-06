"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import GlassCard from "@/components/GlassCard";

interface UserDetail {
  user: {
    id: string;
    email: string;
    name: string | null;
    createdAt: string;
    stripeCustomerId: string | null;
    hasPassword: boolean;
  };
  subscription: {
    id: string;
    stripeSubscriptionId: string;
    plan: string;
    status: string;
    currentPeriodEnd: string;
    activeDeviceId: string | null;
    createdAt: string;
  } | null;
  oauthAccounts: Array<{
    id: string;
    provider: string;
    providerAccountId: string;
    createdAt: string;
  }>;
  devices: Array<{
    id: string;
    deviceFingerprint: string;
    deviceName: string | null;
    createdAt: string;
    lastSeenAt: string;
    isActive: boolean;
  }>;
  transfers: Array<{
    id: string;
    fromDeviceId: string | null;
    toDeviceId: string;
    createdAt: string;
  }>;
  adminCredits: Array<{
    id: string;
    adminEmail: string;
    action: string;
    plan: string | null;
    daysGranted: number | null;
    note: string | null;
    createdAt: string;
  }>;
}

const PLAN_LABELS: Record<string, string> = {
  pro: "Pro",
  max: "Max",
  friends_family: "Friends & Family",
  free: "Free",
};

function planLabel(plan: string): string {
  return PLAN_LABELS[plan] ?? plan;
}

export default function AdminUserDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<UserDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [deleteInput, setDeleteInput] = useState("");
  const [notes, setNotes] = useState<Array<{ id: string; adminEmail: string; content: string; createdAt: string }>>([]);
  const [newNote, setNewNote] = useState("");
  const [noteLoading, setNoteLoading] = useState(false);

  const fetchNotes = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/users/${params.id}/notes`);
      if (res.ok) {
        const data = await res.json();
        setNotes(data.notes);
      }
    } catch (err) {
      console.error("Failed to fetch notes:", err);
    }
  }, [params.id]);

  const fetchUser = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/users/${params.id}`);
      if (!res.ok) throw new Error();
      setData(await res.json());
    } catch (err) {
      console.error("Failed to fetch user:", err);
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    fetchUser();
    fetchNotes();
  }, [fetchUser, fetchNotes]);

  async function doAction(action: string, method = "POST", url?: string, body?: unknown) {
    setActionLoading(action);
    setMessage(null);
    setConfirm(null);
    try {
      const endpoint = url ?? `/api/admin/users/${params.id}/${action}`;
      const res = await fetch(endpoint, {
        method,
        ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ type: "err", text: resData.error ?? "Failed" });
        return;
      }
      setMessage({ type: "ok", text: actionLabels[action] ?? "Done" });
      fetchUser();
    } catch {
      setMessage({ type: "err", text: "Network error" });
    } finally {
      setActionLoading(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-border-glass-strong border-t-accent-pink" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="py-20 text-center">
        <h2 className="text-xl font-bold text-text-1">User not found</h2>
        <button
          onClick={() => router.push("/admin/users")}
          className="mt-4 text-sm text-accent-pink hover:text-accent-orange"
        >
          Back to Users
        </button>
      </div>
    );
  }

  const { user, subscription: sub, oauthAccounts: oauthList, devices: devs, transfers, adminCredits: credits } = data;
  const isComp = sub?.stripeSubscriptionId.startsWith("comp_") || sub?.stripeSubscriptionId.startsWith("fnf_");

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="px-2">
        <button
          onClick={() => router.push("/admin/users")}
          className="text-sm text-text-3 hover:text-text-1 transition-colors"
        >
          &larr; Back to Users
        </button>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-text-1">{user.email}</h1>
        <p className="text-sm text-text-3 mt-0.5">ID: {user.id}</p>
      </div>

      {/* Feedback message */}
      {message && (
        <div
          className={`rounded-lg px-4 py-3 text-sm ${
            message.type === "ok"
              ? "bg-accent-green/10 text-accent-green"
              : "bg-accent-red/10 text-accent-red"
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Profile */}
      <GlassCard>
        <h2 className="text-lg font-semibold mb-4">Profile</h2>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <Info label="Email" value={user.email} />
          <Info label="Name" value={user.name || "—"} />
          <Info label="Joined" value={new Date(user.createdAt).toLocaleString()} />
          <Info label="Has Password" value={user.hasPassword ? "Yes" : "No"} />
          <Info
            label="Stripe Customer"
            value={
              user.stripeCustomerId ? (
                <a
                  href={`https://dashboard.stripe.com/customers/${user.stripeCustomerId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-accent-pink hover:text-accent-orange transition-colors"
                >
                  {user.stripeCustomerId.slice(0, 18)}...
                </a>
              ) : (
                "—"
              )
            }
          />
        </dl>
      </GlassCard>

      {/* OAuth Accounts */}
      <GlassCard>
        <h2 className="text-lg font-semibold mb-4">OAuth Accounts</h2>
        {oauthList.length === 0 ? (
          <p className="text-sm text-text-3">No linked OAuth accounts.</p>
        ) : (
          <div className="space-y-3">
            {oauthList.map((oa) => (
              <div
                key={oa.id}
                className="flex items-center justify-between rounded-lg border border-border-glass px-4 py-3 text-sm"
              >
                <div>
                  <p className="font-medium text-text-1 capitalize">{oa.provider}</p>
                  <p className="text-xs text-text-3">ID: {oa.providerAccountId}</p>
                </div>
                {confirm === `unlink-${oa.id}` ? (
                  <div className="flex items-center gap-2">
                    {!user.hasPassword && (
                      <span className="text-xs text-accent-orange mr-2">User has no password!</span>
                    )}
                    <button
                      onClick={() =>
                        doAction(
                          `unlink-${oa.id}`,
                          "POST",
                          `/api/admin/users/${params.id}/unlink-oauth`,
                          { oauthAccountId: oa.id }
                        )
                      }
                      disabled={actionLoading === `unlink-${oa.id}` || !user.hasPassword}
                      className="rounded bg-accent-red/10 px-2 py-1 text-xs text-accent-red hover:bg-accent-red/20 disabled:opacity-50"
                    >
                      {actionLoading === `unlink-${oa.id}` ? "..." : "Confirm"}
                    </button>
                    <button
                      onClick={() => setConfirm(null)}
                      className="text-xs text-text-3 hover:text-text-1"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirm(`unlink-${oa.id}`)}
                    className="text-xs text-text-3 hover:text-accent-red transition-colors"
                  >
                    Unlink
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </GlassCard>

      {/* Subscription */}
      <GlassCard>
        <h2 className="text-lg font-semibold mb-4">Subscription</h2>
        {sub ? (
          <div className="space-y-4">
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <Info
                label="Plan"
                value={
                  <span className="flex items-center gap-2">
                    <span>{planLabel(sub.plan)}</span>
                    {isComp ? (
                      <span className="inline-flex rounded-full bg-accent-purple/10 px-2 py-0.5 text-xs font-medium text-accent-purple">
                        Comp
                      </span>
                    ) : (
                      <span className="inline-flex rounded-full bg-accent-green/10 px-2 py-0.5 text-xs font-medium text-accent-green">
                        Paid
                      </span>
                    )}
                  </span>
                }
              />
              <Info label="Status" value={<span className="capitalize">{sub.status.replace(/_/g, " ")}</span>} />
              <Info label="Period End" value={new Date(sub.currentPeriodEnd).toLocaleString()} />
              <Info label="Active Device" value={sub.activeDeviceId || "None"} />
            </dl>

            <div className="space-y-3 pt-2">
              {/* Comp: change plan */}
              {isComp && sub.status === "active" && (
                <div>
                  <ChangePlanButton
                    currentPlan={sub.plan}
                    loading={actionLoading === "grant-plan"}
                    onChangePlan={(newPlan) =>
                      doAction("grant-plan", "POST", undefined, { plan: newPlan })
                    }
                  />
                </div>
              )}

              {/* Revoke comp subscription */}
              {isComp && sub.status !== "canceled" && (
                <div>
                  {confirm === "revoke-plan" ? (
                    <div className="flex items-center gap-3">
                      <span className="text-sm text-accent-red">Revoke subscription?</span>
                      <button
                        onClick={() => doAction("revoke-plan")}
                        disabled={actionLoading === "revoke-plan"}
                        className="rounded-lg bg-accent-red/10 px-3 py-1.5 text-xs font-medium text-accent-red hover:bg-accent-red/20 disabled:opacity-50"
                      >
                        {actionLoading === "revoke-plan" ? "Revoking..." : "Confirm"}
                      </button>
                      <button
                        onClick={() => setConfirm(null)}
                        className="text-xs text-text-3 hover:text-text-1"
                      >
                        Nevermind
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirm("revoke-plan")}
                      className="rounded-lg border border-accent-red/20 px-3 py-1.5 text-xs font-medium text-accent-red hover:bg-accent-red/5"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              )}

              {/* Cancel Stripe sub */}
              {!isComp && sub.status !== "canceled" && (
                <div>
                  {confirm === "cancel-subscription" ? (
                    <div className="flex items-center gap-3">
                      <span className="text-sm text-accent-red">Cancel this subscription?</span>
                      <button
                        onClick={() => doAction("cancel-subscription")}
                        disabled={actionLoading === "cancel-subscription"}
                        className="rounded-lg bg-accent-red/10 px-3 py-1.5 text-xs font-medium text-accent-red hover:bg-accent-red/20 disabled:opacity-50"
                      >
                        {actionLoading === "cancel-subscription" ? "Canceling..." : "Confirm"}
                      </button>
                      <button
                        onClick={() => setConfirm(null)}
                        className="text-xs text-text-3 hover:text-text-1"
                      >
                        Nevermind
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirm("cancel-subscription")}
                      className="rounded-lg border border-accent-red/20 px-3 py-1.5 text-xs font-medium text-accent-red hover:bg-accent-red/5"
                    >
                      Cancel Subscription
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Extend subscription — separate block so it doesn't break button layout */}
            {sub.status === "active" && (
              <div className="pt-2">
                <ExtendSubscriptionForm
                  loading={actionLoading === "extend-subscription"}
                  onExtend={(days, sendEmail) =>
                    doAction("extend-subscription", "POST", undefined, { days, sendEmail })
                  }
                />
              </div>
            )}

            {/* Re-grant after cancellation/revocation */}
            {sub.status === "canceled" && (
              <div className="pt-2 border-t border-border-glass mt-2">
                <GrantPlanForm
                  loading={actionLoading === "grant-plan"}
                  onGrant={(plan, days) =>
                    doAction("grant-plan", "POST", undefined, { plan, periodEndDays: days })
                  }
                />
              </div>
            )}
          </div>
        ) : (
          <GrantPlanForm
            loading={actionLoading === "grant-plan"}
            onGrant={(plan, days) =>
              doAction("grant-plan", "POST", undefined, { plan, periodEndDays: days })
            }
          />
        )}
      </GlassCard>

      {/* Admin Activity */}
      {credits.length > 0 && (
        <GlassCard>
          <h2 className="text-lg font-semibold mb-4">Admin Activity</h2>
          <div className="space-y-3">
            {credits.map((c) => {
              const actionLabelsMap: Record<string, string> = {
                grant: "Granted",
                extension: "Extended",
                plan_change: "Changed plan",
                revoke: "Revoked",
              };
              const label = actionLabelsMap[c.action] ?? c.action;
              const planStr = c.plan ? planLabel(c.plan) : "";
              const daysStr =
                c.daysGranted === -1
                  ? "indefinite"
                  : c.daysGranted
                    ? `${c.daysGranted}d`
                    : "";

              // Calculate time remaining for grants/extensions
              let remaining = "";
              if ((c.action === "grant" || c.action === "extension") && c.daysGranted && c.daysGranted > 0) {
                const expiresAt = new Date(new Date(c.createdAt).getTime() + c.daysGranted * 86400000);
                const diff = expiresAt.getTime() - Date.now();
                if (diff > 0) {
                  const daysLeft = Math.ceil(diff / 86400000);
                  remaining = `${daysLeft}d left`;
                } else {
                  remaining = "expired";
                }
              } else if (c.daysGranted === -1) {
                remaining = "no expiry";
              }

              const colorMap: Record<string, string> = {
                grant: "text-accent-green",
                extension: "text-accent-orange",
                plan_change: "text-accent-purple",
                revoke: "text-accent-red",
              };

              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-lg border border-[var(--border-glass)] px-4 py-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`text-xs font-semibold uppercase ${colorMap[c.action] ?? "text-text-2"}`}>
                      {label}
                    </span>
                    <span className="text-sm text-text-1">
                      {planStr}
                      {daysStr && <span className="text-text-3 ml-1">({daysStr})</span>}
                    </span>
                    {remaining && (
                      <span className={`text-xs px-2 py-0.5 rounded-full ${
                        remaining === "expired"
                          ? "bg-text-3/10 text-text-3"
                          : remaining === "no expiry"
                            ? "bg-accent-green/10 text-accent-green"
                            : "bg-accent-orange/10 text-accent-orange"
                      }`}>
                        {remaining}
                      </span>
                    )}
                  </div>
                  <div className="text-right shrink-0 ml-3">
                    <p className="text-xs text-text-3">
                      {new Date(c.createdAt).toLocaleDateString()}
                    </p>
                    <p className="text-xs text-text-3/60">{c.adminEmail}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </GlassCard>
      )}

      {/* Devices */}
      <GlassCard>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Devices ({devs.length})</h2>
          {sub?.activeDeviceId && (
            <button
              onClick={() => doAction("deactivate-device")}
              disabled={actionLoading === "deactivate-device"}
              className="text-xs font-medium text-accent-orange hover:text-accent-pink transition-colors disabled:opacity-50"
            >
              {actionLoading === "deactivate-device" ? "Deactivating..." : "Deactivate Active Device"}
            </button>
          )}
        </div>

        {devs.length === 0 ? (
          <p className="text-sm text-text-3">No devices registered.</p>
        ) : (
          <div className="space-y-3">
            {devs.map((d) => (
              <div
                key={d.id}
                className={`flex items-center justify-between rounded-lg border px-4 py-3 text-sm ${
                  d.isActive
                    ? "border-accent-green/20 bg-accent-green/5"
                    : "border-border-glass"
                }`}
              >
                <div>
                  <p className="font-medium text-text-1">
                    {d.deviceName || "Unnamed Device"}
                    {d.isActive && (
                      <span className="ml-2 inline-flex rounded-full bg-accent-green/10 px-2 py-0.5 text-xs text-accent-green">
                        Active
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-text-3">
                    Last seen: {new Date(d.lastSeenAt).toLocaleString()}
                  </p>
                </div>
                {confirm === `remove-device-${d.id}` ? (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() =>
                        doAction(
                          `remove-device-${d.id}`,
                          "DELETE",
                          `/api/admin/users/${params.id}/devices/${d.id}`
                        )
                      }
                      disabled={actionLoading === `remove-device-${d.id}`}
                      className="rounded bg-accent-red/10 px-2 py-1 text-xs text-accent-red hover:bg-accent-red/20 disabled:opacity-50"
                    >
                      {actionLoading === `remove-device-${d.id}` ? "..." : "Confirm"}
                    </button>
                    <button
                      onClick={() => setConfirm(null)}
                      className="text-xs text-text-3 hover:text-text-1"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirm(`remove-device-${d.id}`)}
                    className="text-xs text-text-3 hover:text-accent-red transition-colors"
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </GlassCard>

      {/* Transfers */}
      {transfers.length > 0 && (
        <GlassCard>
          <h2 className="text-lg font-semibold mb-4">Transfer History</h2>
          <div className="space-y-2 text-sm">
            {transfers.map((t) => (
              <div
                key={t.id}
                className="flex justify-between rounded-lg border border-border-glass px-4 py-2"
              >
                <span className="text-text-2">
                  {t.fromDeviceId?.slice(0, 8) || "None"} &rarr; {t.toDeviceId.slice(0, 8)}
                </span>
                <span className="text-text-3">{new Date(t.createdAt).toLocaleDateString()}</span>
              </div>
            ))}
          </div>
        </GlassCard>
      )}

      {/* Actions */}
      <GlassCard>
        <h2 className="text-lg font-semibold mb-4">Actions</h2>
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => doAction("reset-password")}
              disabled={actionLoading === "reset-password"}
              className="rounded-lg border border-border-glass px-4 py-2 text-sm font-medium text-text-1 transition-colors hover:border-accent-pink hover:bg-accent-pink/5 disabled:opacity-50"
            >
              {actionLoading === "reset-password" ? "Sending..." : "Send Password Reset"}
            </button>
          </div>

          <SetTempPasswordForm
            loading={actionLoading === "set-password"}
            onSubmit={(pw, sendEmail) =>
              doAction("set-password", "POST", undefined, { tempPassword: pw, sendEmail })
            }
          />
        </div>
      </GlassCard>

      {/* Admin Notes */}
      <GlassCard>
        <h2 className="text-lg font-semibold mb-4">Admin Notes</h2>
        <div className="space-y-3">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newNote.trim()) return;
              setNoteLoading(true);
              try {
                const res = await fetch(`/api/admin/users/${params.id}/notes`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ content: newNote }),
                });
                if (res.ok) {
                  setNewNote("");
                  fetchNotes();
                }
              } catch (err) {
                console.error("Failed to save note:", err);
              } finally {
                setNoteLoading(false);
              }
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="Add a note..."
              className="flex-1 rounded-lg border border-border-glass bg-bg-glass px-4 py-2 text-sm text-text-1 placeholder:text-text-3 focus:border-accent-pink focus:outline-none"
            />
            <button
              type="submit"
              disabled={noteLoading || !newNote.trim()}
              className="rounded-lg bg-bg-glass-hover px-4 py-2 text-sm font-medium text-text-1 transition-colors hover:bg-border-glass disabled:opacity-50"
            >
              {noteLoading ? "..." : "Add"}
            </button>
          </form>
          {notes.length === 0 ? (
            <p className="text-sm text-text-3">No notes yet.</p>
          ) : (
            <div className="space-y-2">
              {notes.map((n) => (
                <div
                  key={n.id}
                  className="rounded-lg border border-border-glass px-4 py-3"
                >
                  <p className="text-sm text-text-1">{n.content}</p>
                  <p className="mt-1 text-xs text-text-3">
                    {n.adminEmail} — {new Date(n.createdAt).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </GlassCard>

      {/* Danger Zone */}
      <GlassCard>
        <h2 className="text-lg font-semibold mb-2 text-accent-red">Danger Zone</h2>
        <p className="text-sm text-text-3 mb-4">
          Permanently delete this user and all associated data. This cannot be undone.
        </p>
        {confirm === "delete-user" ? (
          <div className="space-y-3">
            <p className="text-sm text-text-2">
              Type <span className="font-mono font-bold text-accent-red">delete</span> to confirm permanent deletion.
            </p>
            <input
              type="text"
              value={deleteInput}
              onChange={(e) => setDeleteInput(e.target.value)}
              placeholder="Type delete..."
              autoFocus
              className="w-full max-w-xs rounded-lg border border-accent-red/30 bg-bg-glass px-3 py-2 text-sm text-text-1 placeholder:text-text-3/50 focus:border-accent-red focus:outline-none"
            />
            <div className="flex items-center gap-3">
              <button
                onClick={async () => {
                  setActionLoading("delete-user");
                  setConfirm(null);
                  setDeleteInput("");
                  try {
                    const res = await fetch(`/api/admin/users/${params.id}/delete`, { method: "DELETE" });
                    if (res.ok) {
                      router.push("/admin/users");
                    } else {
                      const d = await res.json().catch(() => ({}));
                      setMessage({ type: "err", text: d.error ?? "Failed to delete user" });
                    }
                  } catch {
                    setMessage({ type: "err", text: "Network error" });
                  } finally {
                    setActionLoading(null);
                  }
                }}
                disabled={actionLoading === "delete-user" || deleteInput.toLowerCase() !== "delete"}
                className="rounded-lg bg-accent-red/10 px-4 py-2 text-sm font-medium text-accent-red hover:bg-accent-red/20 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {actionLoading === "delete-user" ? "Deleting..." : "Permanently Delete"}
              </button>
              <button
                onClick={() => { setConfirm(null); setDeleteInput(""); }}
                className="text-sm text-text-3 hover:text-text-1"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setConfirm("delete-user")}
            className="rounded-lg border border-accent-red/20 px-4 py-2 text-sm font-medium text-accent-red hover:bg-accent-red/5"
          >
            Delete User
          </button>
        )}
      </GlassCard>
    </div>
  );
}

function GrantPlanForm({
  loading,
  onGrant,
}: {
  loading: boolean;
  onGrant: (plan: string, days: number) => void;
}) {
  const [plan, setPlan] = useState("pro");
  const [days, setDays] = useState(365);
  const [indefinite, setIndefinite] = useState(false);

  return (
    <div className="space-y-3">
      <div className="flex items-end gap-3">
        <div>
          <label className="mb-1 block text-xs text-text-3">Plan</label>
          <select
            value={plan}
            onChange={(e) => setPlan(e.target.value)}
            className="rounded-lg border border-border-glass-strong bg-bg-glass px-3 py-2 text-sm text-text-1 focus:border-accent-pink focus:outline-none"
          >
            <option value="pro">Pro</option>
            <option value="max">Max</option>
            <option value="friends_family">Friends &amp; Family</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs text-text-3">Duration</label>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              value={indefinite ? 0 : days}
              disabled={indefinite}
              onChange={(e) => setDays(parseInt(e.target.value) || 365)}
              className="w-20 rounded-lg border border-border-glass-strong bg-bg-glass px-3 py-2 text-sm text-text-1 tabular-nums focus:border-accent-pink focus:outline-none disabled:opacity-30"
            />
            <span className={`text-xs ${indefinite ? "text-text-3/30" : "text-text-3"}`}>days</span>
          </div>
        </div>
        <label className="flex items-center gap-2 cursor-pointer pb-2">
          <input
            type="checkbox"
            checked={indefinite}
            onChange={(e) => setIndefinite(e.target.checked)}
            className="h-4 w-4 rounded border-border-glass-strong bg-bg-glass accent-[var(--accent-pink)]"
          />
          <span className="text-xs text-text-2">Indefinite</span>
        </label>
        <button
          onClick={() => onGrant(plan, indefinite ? -1 : days)}
          disabled={loading}
          className="rounded-lg bg-gradient-to-r from-accent-orange via-accent-pink to-accent-purple px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {loading ? "Granting..." : "Grant"}
        </button>
      </div>
    </div>
  );
}

function ChangePlanButton({
  currentPlan,
  loading,
  onChangePlan,
}: {
  currentPlan: string;
  loading: boolean;
  onChangePlan: (plan: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const plans = ["pro", "max", "friends_family"].filter((p) => p !== currentPlan);

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="rounded-lg border border-accent-purple/20 px-3 py-1.5 text-xs font-medium text-accent-purple hover:bg-accent-purple/5"
      >
        Change Plan
      </button>
    );
  }

  return (
    <div className="flex items-center gap-2">
      {plans.map((p) => (
        <button
          key={p}
          onClick={() => {
            onChangePlan(p);
            setOpen(false);
          }}
          disabled={loading}
          className="rounded-lg border border-accent-purple/20 px-3 py-1.5 text-xs font-medium text-accent-purple hover:bg-accent-purple/5 disabled:opacity-50"
        >
          {loading ? "..." : planLabel(p)}
        </button>
      ))}
      <button
        onClick={() => setOpen(false)}
        className="text-xs text-text-3 hover:text-text-1"
      >
        Cancel
      </button>
    </div>
  );
}

function ExtendSubscriptionForm({
  loading,
  onExtend,
}: {
  loading: boolean;
  onExtend: (days: number, sendEmail: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [days, setDays] = useState(30);
  const [sendEmail, setSendEmail] = useState(true);

  if (!expanded) {
    return (
      <button
        onClick={() => setExpanded(true)}
        className="rounded-lg border border-accent-green/20 px-3 py-1.5 text-xs font-medium text-accent-green hover:bg-accent-green/5"
      >
        Add Courtesy Time
      </button>
    );
  }

  return (
    <div className="rounded-lg border border-border-glass p-4 space-y-3">
      <p className="text-sm font-medium text-text-1">Add Courtesy Time</p>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="mb-1 block text-xs text-text-3">Days to add</label>
          <input
            type="number"
            min={1}
            value={days}
            onChange={(e) => setDays(parseInt(e.target.value) || 30)}
            className="w-24 rounded-lg border border-border-glass-strong bg-bg-glass px-3 py-2 text-sm text-text-1 focus:border-accent-pink focus:outline-none"
          />
        </div>
        <label className="flex items-center gap-2 cursor-pointer pb-0.5">
          <input
            type="checkbox"
            checked={sendEmail}
            onChange={(e) => setSendEmail(e.target.checked)}
            className="h-4 w-4 rounded border-border-glass-strong bg-bg-glass accent-[var(--accent-pink)]"
          />
          <span className="text-xs text-text-2">Notify user</span>
        </label>
      </div>
      <div className="flex gap-2">
        <button
          onClick={() => {
            if (days > 0) onExtend(days, sendEmail);
          }}
          disabled={loading || days < 1}
          className="rounded-lg bg-accent-green/10 px-3 py-1.5 text-xs font-medium text-accent-green hover:bg-accent-green/20 disabled:opacity-50"
        >
          {loading ? "Extending..." : `Add ${days} Days`}
        </button>
        <button
          onClick={() => setExpanded(false)}
          className="text-xs text-text-3 hover:text-text-1"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

function SetTempPasswordForm({
  loading,
  onSubmit,
}: {
  loading: boolean;
  onSubmit: (password: string, sendEmail: boolean) => void;
}) {
  const [pw, setPw] = useState("");
  const [sendEmail, setSendEmail] = useState(true);
  const [expanded, setExpanded] = useState(false);

  function generatePassword() {
    const chars = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let result = "";
    for (let i = 0; i < 12; i++) result += chars[Math.floor(Math.random() * chars.length)];
    setPw(result);
  }

  if (!expanded) {
    return (
      <button
        onClick={() => setExpanded(true)}
        className="rounded-lg border border-border-glass px-4 py-2 text-sm font-medium text-text-1 transition-colors hover:border-accent-pink hover:bg-accent-pink/5"
      >
        Set Temporary Password
      </button>
    );
  }

  return (
    <div className="rounded-lg border border-border-glass p-4 space-y-3">
      <p className="text-sm font-medium text-text-1">Set Temporary Password</p>
      <div className="flex gap-2">
        <input
          type="text"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          placeholder="Min 8 characters"
          className="flex-1 rounded-lg border border-border-glass-strong bg-bg-glass px-3 py-2 text-sm text-text-1 font-mono placeholder:text-text-3 focus:border-accent-pink focus:outline-none"
        />
        <button
          type="button"
          onClick={generatePassword}
          className="rounded-lg border border-border-glass px-3 py-2 text-xs font-medium text-text-2 transition-colors hover:bg-bg-glass-hover"
        >
          Generate
        </button>
      </div>
      <label className="flex items-center gap-3 cursor-pointer">
        <input
          type="checkbox"
          checked={sendEmail}
          onChange={(e) => setSendEmail(e.target.checked)}
          className="h-4 w-4 rounded border-border-glass-strong bg-bg-glass accent-[var(--accent-pink)]"
        />
        <span className="text-sm text-text-2">Email new password to user</span>
      </label>
      <div className="flex gap-2">
        <button
          onClick={() => {
            if (pw.length >= 8) onSubmit(pw, sendEmail);
          }}
          disabled={loading || pw.length < 8}
          className="rounded-lg bg-accent-pink/10 px-3 py-1.5 text-xs font-medium text-accent-pink hover:bg-accent-pink/20 disabled:opacity-50"
        >
          {loading ? "Setting..." : "Set Password"}
        </button>
        <button
          onClick={() => { setExpanded(false); setPw(""); }}
          className="text-xs text-text-3 hover:text-text-1"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

const actionLabels: Record<string, string> = {
  "reset-password": "Password reset email sent",
  "deactivate-device": "Device deactivated",
  "cancel-subscription": "Subscription canceled",
  "grant-plan": "Plan granted",
  "revoke-plan": "Plan revoked",
  "set-password": "Temporary password set",
  "extend-subscription": "Subscription extended",
};

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-text-3">{label}</dt>
      <dd className="mt-0.5 text-text-1">{value}</dd>
    </div>
  );
}
