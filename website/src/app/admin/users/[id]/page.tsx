"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import GlassCard from "@/components/GlassCard";

interface UserDetail {
  user: {
    id: string;
    email: string;
    name: string | null;
    firstName: string | null;
    lastName: string | null;
    artistName: string | null;
    country: string | null;
    phone: string | null;
    avatarUrl: string | null;
    emailVerified: boolean;
    marketingOptIn: boolean;
    betaAccess: boolean;
    betaInterest: boolean;
    betaInviteStatus: string | null;
    betaInvitedAt: string | null;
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
    activeDeviceId2: string | null;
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
      <div className="flex items-center justify-center py-32">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-border-default border-t-accent-pink" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="py-20 text-center">
        <h2 className="text-xl font-bold text-text-1">User not found</h2>
        <button
          onClick={() => router.push("/admin/users")}
          className="mt-4 text-[13px] text-accent-pink transition-colors hover:text-accent-orange"
        >
          &larr; Back to Users
        </button>
      </div>
    );
  }

  const { user, subscription: sub, oauthAccounts: oauthList, devices: devs, transfers, adminCredits: credits } = data;
  const isComp = sub?.stripeSubscriptionId.startsWith("comp_") || sub?.stripeSubscriptionId.startsWith("fnf_");
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.name;
  const authMethods: string[] = [];
  if (user.hasPassword) authMethods.push("Password");
  oauthList.forEach((oa) => authMethods.push(oa.provider.charAt(0).toUpperCase() + oa.provider.slice(1)));

  return (
    <div className="space-y-6">
      {/* Back link */}
      <button
        onClick={() => router.push("/admin/users")}
        className="inline-flex items-center gap-1 text-[13px] text-text-3 transition-colors hover:text-text-1"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>
        Back to Users
      </button>

      {/* ── Identity Header ─────────────────────────────── */}
      <div className="rounded-xl border border-border-default bg-bg-surface p-5">
        <div className="flex items-start gap-4">
          {/* Avatar */}
          <div className="hidden sm:block">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt=""
                className="h-14 w-14 rounded-full border border-border-default object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-full border border-border-default bg-bg-elevated text-lg font-bold text-text-3">
                {(user.email[0] ?? "?").toUpperCase()}
              </div>
            )}
          </div>

          {/* Identity */}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-text-1">{user.email}</h1>
              {user.betaAccess && (
                <span className="inline-flex rounded bg-accent-purple/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent-purple">Beta</span>
              )}
              {user.emailVerified && (
                <span className="inline-flex rounded bg-accent-green/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent-green">Verified</span>
              )}
              {!user.emailVerified && (
                <span className="inline-flex rounded bg-accent-orange/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent-orange">Unverified</span>
              )}
            </div>
            {fullName && <p className="mt-0.5 text-[13px] text-text-2">{fullName}{user.artistName ? ` · ${user.artistName}` : ""}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-text-3">
              <span className="tabular-nums">Joined {timeAgo(user.createdAt)}</span>
              <span>Auth: {authMethods.join(", ") || "None"}</span>
              {user.country && <span>{user.country}</span>}
              {sub && (
                <span>
                  Plan: <span className="font-medium text-text-2">{planLabel(sub.plan)}</span>
                  {isComp ? " (comp)" : " (paid)"}
                </span>
              )}
              {!sub && <span>Plan: Free</span>}
            </div>
          </div>

          {/* Quick status pills (right side) */}
          <div className="hidden shrink-0 flex-col items-end gap-1.5 sm:flex">
            {sub ? (
              <StatusDot status={sub.status} />
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-text-3">
                <span className="h-1.5 w-1.5 rounded-full bg-text-4" />
                No subscription
              </span>
            )}
            {user.marketingOptIn && (
              <span className="text-[11px] text-text-3">Marketing opt-in</span>
            )}
          </div>
        </div>
      </div>

      {/* Feedback message */}
      {message && (
        <div
          className={`rounded-lg px-4 py-3 text-[13px] ${
            message.type === "ok"
              ? "bg-accent-green/10 text-accent-green"
              : "bg-accent-red/10 text-accent-red"
          }`}
        >
          {message.text}
        </div>
      )}

      {/* ── Two-column layout ───────────────────────────── */}
      <div className="grid gap-6 lg:grid-cols-2">

        {/* LEFT COLUMN: State panels */}
        <div className="space-y-6">

          {/* Profile */}
          <GlassCard>
            <SectionLabel>Profile</SectionLabel>
            <dl className="grid gap-3 text-[13px] sm:grid-cols-2">
              <Info label="Email" value={user.email} />
              <Info label="Name" value={fullName || "—"} />
              {user.artistName && <Info label="Artist Name" value={user.artistName} />}
              {user.phone && <Info label="Phone" value={user.phone} />}
              {user.country && <Info label="Country" value={user.country} />}
              <Info label="Joined" value={new Date(user.createdAt).toLocaleDateString()} />
              <Info label="Has Password" value={user.hasPassword ? "Yes" : "No"} />
              <Info
                label="Stripe"
                value={
                  user.stripeCustomerId ? (
                    <a
                      href={`https://dashboard.stripe.com/customers/${user.stripeCustomerId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-accent-pink transition-colors hover:text-accent-orange"
                    >
                      {user.stripeCustomerId.slice(0, 18)}…
                    </a>
                  ) : (
                    "—"
                  )
                }
              />
            </dl>
          </GlassCard>

          {/* Beta & Access */}
          <GlassCard>
            <SectionLabel>Beta &amp; Access</SectionLabel>
            <dl className="grid gap-3 text-[13px] sm:grid-cols-2">
              <Info
                label="Beta Access"
                value={
                  user.betaAccess ? (
                    <span className="font-medium text-accent-purple">Active</span>
                  ) : (
                    <span className="text-text-3">No</span>
                  )
                }
              />
              <Info
                label="Beta Interest"
                value={user.betaInterest ? "Yes" : "No"}
              />
              <Info
                label="Invite Status"
                value={
                  user.betaInviteStatus ? (
                    <span className="capitalize">{user.betaInviteStatus}</span>
                  ) : (
                    "—"
                  )
                }
              />
              <Info
                label="Invited At"
                value={user.betaInvitedAt ? new Date(user.betaInvitedAt).toLocaleDateString() : "—"}
              />
              <Info
                label="Email Verified"
                value={
                  user.emailVerified ? (
                    <span className="text-accent-green">Yes</span>
                  ) : (
                    <span className="text-accent-orange">No</span>
                  )
                }
              />
              <Info label="Marketing Opt-In" value={user.marketingOptIn ? "Yes" : "No"} />
            </dl>
          </GlassCard>

          {/* OAuth Accounts */}
          <GlassCard>
            <SectionLabel>Auth Providers</SectionLabel>
            {oauthList.length === 0 && !user.hasPassword ? (
              <p className="text-[13px] text-accent-orange">No auth methods — user cannot sign in.</p>
            ) : oauthList.length === 0 ? (
              <p className="text-[13px] text-text-3">Password only — no linked OAuth accounts.</p>
            ) : (
              <div className="space-y-2">
                {oauthList.map((oa) => (
                  <div
                    key={oa.id}
                    className="flex items-center justify-between rounded-lg border border-border-default px-4 py-2.5 text-[13px]"
                  >
                    <div className="flex items-center gap-2">
                      <ProviderIcon provider={oa.provider} />
                      <span className="font-medium capitalize text-text-1">{oa.provider}</span>
                      <span className="text-[11px] text-text-3">{oa.providerAccountId.slice(0, 12)}…</span>
                    </div>
                    {confirm === `unlink-${oa.id}` ? (
                      <div className="flex items-center gap-2">
                        {!user.hasPassword && (
                          <span className="mr-1 text-[11px] text-accent-orange">No password!</span>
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
                          className="rounded bg-accent-red/10 px-2 py-1 text-[11px] text-accent-red transition-colors hover:bg-accent-red/20 disabled:opacity-50"
                        >
                          {actionLoading === `unlink-${oa.id}` ? "…" : "Confirm"}
                        </button>
                        <button
                          onClick={() => setConfirm(null)}
                          className="text-[11px] text-text-3 hover:text-text-1"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirm(`unlink-${oa.id}`)}
                        className="text-[11px] text-text-3 transition-colors hover:text-accent-red"
                      >
                        Unlink
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>

        {/* RIGHT COLUMN: Subscription + Devices */}
        <div className="space-y-6">

          {/* Subscription */}
          <GlassCard>
            <SectionLabel>Subscription</SectionLabel>
            {sub ? (
              <div className="space-y-4">
                <dl className="grid gap-3 text-[13px] sm:grid-cols-2">
                  <Info
                    label="Plan"
                    value={
                      <span className="flex items-center gap-2">
                        <PlanBadge plan={sub.plan} />
                        {isComp ? (
                          <span className="inline-flex rounded bg-accent-purple/10 px-1.5 py-0.5 text-[10px] font-medium text-accent-purple">Comp</span>
                        ) : (
                          <span className="inline-flex rounded bg-accent-green/10 px-1.5 py-0.5 text-[10px] font-medium text-accent-green">Paid</span>
                        )}
                      </span>
                    }
                  />
                  <Info label="Status" value={<StatusDot status={sub.status} />} />
                  <Info label="Period End" value={new Date(sub.currentPeriodEnd).toLocaleDateString()} />
                  <Info label="Active Devices" value={[sub.activeDeviceId, sub.activeDeviceId2].filter(Boolean).length.toString()} />
                </dl>

                <div className="space-y-3 border-t border-border-default pt-3">
                  {/* Comp: change plan */}
                  {isComp && sub.status === "active" && (
                    <ChangePlanButton
                      currentPlan={sub.plan}
                      loading={actionLoading === "grant-plan"}
                      onChangePlan={(newPlan) =>
                        doAction("grant-plan", "POST", undefined, { plan: newPlan })
                      }
                    />
                  )}

                  {/* Revoke comp */}
                  {isComp && sub.status !== "canceled" && (
                    <ConfirmAction
                      id="revoke-plan"
                      confirm={confirm}
                      setConfirm={setConfirm}
                      actionLoading={actionLoading}
                      onConfirm={() => doAction("revoke-plan")}
                      label="Revoke"
                      confirmLabel="Revoke subscription?"
                      variant="danger"
                    />
                  )}

                  {/* Cancel Stripe sub */}
                  {!isComp && sub.status !== "canceled" && (
                    <ConfirmAction
                      id="cancel-subscription"
                      confirm={confirm}
                      setConfirm={setConfirm}
                      actionLoading={actionLoading}
                      onConfirm={() => doAction("cancel-subscription")}
                      label="Cancel Subscription"
                      confirmLabel="Cancel this subscription?"
                      variant="danger"
                    />
                  )}

                  {/* Extend */}
                  {sub.status === "active" && (
                    <ExtendSubscriptionForm
                      loading={actionLoading === "extend-subscription"}
                      onExtend={(days, sendEmail) =>
                        doAction("extend-subscription", "POST", undefined, { days, sendEmail })
                      }
                    />
                  )}

                  {/* Re-grant after cancellation */}
                  {sub.status === "canceled" && (
                    <div className="border-t border-border-default pt-3">
                      <GrantPlanForm
                        loading={actionLoading === "grant-plan"}
                        onGrant={(plan, days) =>
                          doAction("grant-plan", "POST", undefined, { plan, periodEndDays: days })
                        }
                      />
                    </div>
                  )}
                </div>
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

          {/* Devices */}
          <GlassCard>
            <div className="flex items-center justify-between">
              <SectionLabel>Devices ({devs.length})</SectionLabel>
              {sub?.activeDeviceId && (
                <button
                  onClick={() => doAction("deactivate-device")}
                  disabled={actionLoading === "deactivate-device"}
                  className="text-[11px] font-medium text-accent-orange transition-colors hover:text-accent-pink disabled:opacity-50"
                >
                  {actionLoading === "deactivate-device" ? "Deactivating…" : "Deactivate All"}
                </button>
              )}
            </div>

            {devs.length === 0 ? (
              <p className="mt-3 text-[13px] text-text-3">No devices registered.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {devs.map((d) => (
                  <div
                    key={d.id}
                    className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-[13px] ${
                      d.isActive
                        ? "border-accent-green/20 bg-accent-green/[0.03]"
                        : "border-border-default"
                    }`}
                  >
                    <div>
                      <p className="font-medium text-text-1">
                        {d.deviceName || "Unnamed Device"}
                        {d.isActive && (
                          <span className="ml-2 inline-flex items-center gap-1 rounded bg-accent-green/10 px-1.5 py-0.5 text-[10px] font-medium text-accent-green">
                            <span className="h-1 w-1 rounded-full bg-accent-green" />
                            Active
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-[11px] text-text-3">
                        Last seen {timeAgo(d.lastSeenAt)}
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
                          className="rounded bg-accent-red/10 px-2 py-1 text-[11px] text-accent-red transition-colors hover:bg-accent-red/20 disabled:opacity-50"
                        >
                          {actionLoading === `remove-device-${d.id}` ? "…" : "Confirm"}
                        </button>
                        <button
                          onClick={() => setConfirm(null)}
                          className="text-[11px] text-text-3 hover:text-text-1"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirm(`remove-device-${d.id}`)}
                        className="text-[11px] text-text-3 transition-colors hover:text-accent-red"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Transfer History (inline) */}
            {transfers.length > 0 && (
              <div className="mt-4 border-t border-border-default pt-3">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">Transfers</p>
                <div className="space-y-1.5">
                  {transfers.map((t) => (
                    <div
                      key={t.id}
                      className="flex justify-between text-[11px] text-text-3"
                    >
                      <span className="font-mono">
                        {t.fromDeviceId?.slice(0, 8) || "—"} → {t.toDeviceId.slice(0, 8)}
                      </span>
                      <span className="tabular-nums">{new Date(t.createdAt).toLocaleDateString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </GlassCard>
        </div>
      </div>

      {/* ── Full-width bottom sections ──────────────────── */}

      {/* Admin Activity */}
      {credits.length > 0 && (
        <GlassCard>
          <SectionLabel>Admin Activity</SectionLabel>
          <div className="mt-3 space-y-2">
            {credits.map((c) => {
              const actionLabelsMap: Record<string, string> = {
                grant: "Granted",
                extension: "Extended",
                plan_change: "Changed plan",
                revoke: "Revoked",
                delete_user: "Deleted",
                set_password: "Set password",
                reset_password: "Reset password",
                cancel_subscription: "Canceled sub",
                deactivate_device: "Deactivated device",
                delete_device: "Deleted device",
                unlink_oauth: "Unlinked OAuth",
                create_user: "Created user",
              };
              const label = actionLabelsMap[c.action] ?? c.action;
              const planStr = c.plan ? planLabel(c.plan) : "";
              const daysStr =
                c.daysGranted === -1
                  ? "indefinite"
                  : c.daysGranted
                    ? `${c.daysGranted}d`
                    : "";

              let remaining = "";
              if ((c.action === "grant" || c.action === "extension") && c.daysGranted && c.daysGranted > 0) {
                const expiresAt = new Date(new Date(c.createdAt).getTime() + c.daysGranted * 86400000);
                const diff = expiresAt.getTime() - Date.now();
                if (diff > 0) {
                  remaining = `${Math.ceil(diff / 86400000)}d left`;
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
                delete_user: "text-accent-red",
                cancel_subscription: "text-accent-red",
                set_password: "text-accent-pink",
                reset_password: "text-accent-pink",
                create_user: "text-accent-green",
              };

              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-lg border border-border-default px-4 py-2.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`text-[11px] font-semibold uppercase ${colorMap[c.action] ?? "text-text-2"}`}>
                      {label}
                    </span>
                    <span className="text-[13px] text-text-1">
                      {planStr}
                      {daysStr && <span className="ml-1 text-text-3">({daysStr})</span>}
                    </span>
                    {remaining && (
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        remaining === "expired"
                          ? "bg-bg-hover text-text-3"
                          : remaining === "no expiry"
                            ? "bg-accent-green/10 text-accent-green"
                            : "bg-accent-orange/10 text-accent-orange"
                      }`}>
                        {remaining}
                      </span>
                    )}
                    {c.note && <span className="text-[11px] text-text-3 truncate">— {c.note}</span>}
                  </div>
                  <div className="shrink-0 ml-3 text-right">
                    <p className="text-[11px] text-text-3 tabular-nums">
                      {new Date(c.createdAt).toLocaleDateString()}
                    </p>
                    <p className="text-[10px] text-text-4">{c.adminEmail}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </GlassCard>
      )}

      {/* Actions */}
      <GlassCard>
        <SectionLabel>Account Actions</SectionLabel>
        <div className="mt-3 space-y-4">
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => doAction("reset-password")}
              disabled={actionLoading === "reset-password"}
              className="rounded-lg border border-border-default px-4 py-2 text-[13px] font-medium text-text-1 transition-colors hover:border-accent-pink hover:bg-accent-pink/5 disabled:opacity-50"
            >
              {actionLoading === "reset-password" ? "Sending…" : "Send Password Reset"}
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
        <SectionLabel>Admin Notes</SectionLabel>
        <div className="mt-3 space-y-3">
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
              placeholder="Add a note…"
              className="flex-1 rounded-lg border border-border-default bg-bg-elevated px-4 py-2 text-[13px] text-text-1 placeholder:text-text-3 outline-none transition-colors focus:border-accent-pink"
            />
            <button
              type="submit"
              disabled={noteLoading || !newNote.trim()}
              className="rounded-lg border border-border-default bg-bg-elevated px-4 py-2 text-[13px] font-medium text-text-1 transition-colors hover:bg-bg-hover disabled:opacity-50"
            >
              {noteLoading ? "…" : "Add"}
            </button>
          </form>
          {notes.length === 0 ? (
            <p className="text-[13px] text-text-3">No notes yet.</p>
          ) : (
            <div className="space-y-2">
              {notes.map((n) => (
                <div
                  key={n.id}
                  className="rounded-lg border border-border-default px-4 py-3"
                >
                  <p className="text-[13px] text-text-1">{n.content}</p>
                  <p className="mt-1 text-[11px] text-text-3">
                    {n.adminEmail} — {new Date(n.createdAt).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </GlassCard>

      {/* Danger Zone */}
      <div className="rounded-xl border border-accent-red/15 bg-bg-elevated p-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-accent-red">Danger Zone</p>
        <p className="mt-2 text-[13px] text-text-3">
          Permanently delete this user and all associated data. This cannot be undone.
        </p>
        {confirm === "delete-user" ? (
          <div className="mt-3 space-y-3">
            <p className="text-[13px] text-text-2">
              Type <span className="font-mono font-bold text-accent-red">delete</span> to confirm.
            </p>
            <input
              type="text"
              value={deleteInput}
              onChange={(e) => setDeleteInput(e.target.value)}
              placeholder="Type delete…"
              autoFocus
              className="w-full max-w-xs rounded-lg border border-accent-red/30 bg-bg-surface px-3 py-2 text-[13px] text-text-1 placeholder:text-text-4 outline-none transition-colors focus:border-accent-red"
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
                className="rounded-lg bg-accent-red/10 px-4 py-2 text-[13px] font-medium text-accent-red transition-colors hover:bg-accent-red/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {actionLoading === "delete-user" ? "Deleting…" : "Permanently Delete"}
              </button>
              <button
                onClick={() => { setConfirm(null); setDeleteInput(""); }}
                className="text-[13px] text-text-3 hover:text-text-1"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setConfirm("delete-user")}
            className="mt-3 rounded-lg border border-accent-red/20 px-4 py-2 text-[13px] font-medium text-accent-red transition-colors hover:bg-accent-red/5"
          >
            Delete User
          </button>
        )}
      </div>
    </div>
  );
}

/* ── Shared Components ──────────────────────────────── */

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">
      {children}
    </p>
  );
}

function StatusDot({ status }: { status: string }) {
  const map: Record<string, { color: string; dot: string }> = {
    active: { color: "text-accent-green", dot: "bg-accent-green" },
    canceled: { color: "text-accent-red", dot: "bg-accent-red" },
    past_due: { color: "text-accent-orange", dot: "bg-accent-orange" },
    trialing: { color: "text-accent-purple", dot: "bg-accent-purple" },
  };
  const info = map[status] ?? { color: "text-text-3", dot: "bg-text-3" };
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium capitalize ${info.color}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${info.dot}`} />
      {status.replace(/_/g, " ")}
    </span>
  );
}

function PlanBadge({ plan }: { plan: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    pro: { label: "Pro", cls: "bg-accent-pink/10 text-accent-pink" },
    max: { label: "Max", cls: "bg-accent-orange/10 text-accent-orange" },
    friends_family: { label: "F&F", cls: "bg-accent-purple/10 text-accent-purple" },
    free: { label: "Free", cls: "bg-bg-hover text-text-3" },
  };
  const info = map[plan] ?? { label: plan, cls: "bg-bg-hover text-text-3" };
  return (
    <span className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-medium ${info.cls}`}>
      {info.label}
    </span>
  );
}

function ProviderIcon({ provider }: { provider: string }) {
  if (provider === "google") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
      </svg>
    );
  }
  if (provider === "apple") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className="text-text-1" aria-hidden="true">
        <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"/>
      </svg>
    );
  }
  return <span className="h-3.5 w-3.5 rounded-full bg-text-3" />;
}

function ConfirmAction({
  id,
  confirm,
  setConfirm,
  actionLoading,
  onConfirm,
  label,
  confirmLabel,
  variant,
}: {
  id: string;
  confirm: string | null;
  setConfirm: (v: string | null) => void;
  actionLoading: string | null;
  onConfirm: () => void;
  label: string;
  confirmLabel: string;
  variant: "danger";
}) {
  if (confirm === id) {
    return (
      <div className="flex items-center gap-3">
        <span className="text-[13px] text-accent-red">{confirmLabel}</span>
        <button
          onClick={onConfirm}
          disabled={actionLoading === id}
          className="rounded-lg bg-accent-red/10 px-3 py-1.5 text-[11px] font-medium text-accent-red transition-colors hover:bg-accent-red/20 disabled:opacity-50"
        >
          {actionLoading === id ? "…" : "Confirm"}
        </button>
        <button
          onClick={() => setConfirm(null)}
          className="text-[11px] text-text-3 hover:text-text-1"
        >
          Cancel
        </button>
      </div>
    );
  }
  return (
    <button
      onClick={() => setConfirm(id)}
      className={`rounded-lg border px-3 py-1.5 text-[11px] font-medium transition-colors ${
        variant === "danger"
          ? "border-accent-red/20 text-accent-red hover:bg-accent-red/5"
          : "border-border-default text-text-2 hover:bg-bg-hover"
      }`}
    >
      {label}
    </button>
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
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="mb-1 block text-[11px] text-text-3">Plan</label>
          <select
            value={plan}
            onChange={(e) => setPlan(e.target.value)}
            className="rounded-lg border border-border-default bg-bg-surface px-3 py-2 text-[13px] text-text-1 outline-none transition-colors focus:border-accent-pink"
          >
            <option value="pro">Pro</option>
            <option value="max">Max</option>
            <option value="friends_family">Friends &amp; Family</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-text-3">Duration</label>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              value={indefinite ? 0 : days}
              disabled={indefinite}
              onChange={(e) => setDays(parseInt(e.target.value) || 365)}
              className="w-20 rounded-lg border border-border-default bg-bg-surface px-3 py-2 text-[13px] tabular-nums text-text-1 outline-none transition-colors focus:border-accent-pink disabled:opacity-30"
            />
            <span className={`text-[11px] ${indefinite ? "text-text-4" : "text-text-3"}`}>days</span>
          </div>
        </div>
        <label className="flex cursor-pointer items-center gap-2 pb-2">
          <input
            type="checkbox"
            checked={indefinite}
            onChange={(e) => setIndefinite(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-border-default bg-bg-surface accent-accent-pink"
          />
          <span className="text-[11px] text-text-2">Indefinite</span>
        </label>
        <button
          onClick={() => onGrant(plan, indefinite ? -1 : days)}
          disabled={loading}
          className="rounded-lg bg-accent-pink px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-accent-pink/90 disabled:opacity-50"
        >
          {loading ? "Granting…" : "Grant"}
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
        className="rounded-lg border border-accent-purple/20 px-3 py-1.5 text-[11px] font-medium text-accent-purple transition-colors hover:bg-accent-purple/5"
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
          className="rounded-lg border border-accent-purple/20 px-3 py-1.5 text-[11px] font-medium text-accent-purple transition-colors hover:bg-accent-purple/5 disabled:opacity-50"
        >
          {loading ? "…" : planLabel(p)}
        </button>
      ))}
      <button
        onClick={() => setOpen(false)}
        className="text-[11px] text-text-3 hover:text-text-1"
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
        className="rounded-lg border border-accent-green/20 px-3 py-1.5 text-[11px] font-medium text-accent-green transition-colors hover:bg-accent-green/5"
      >
        Add Courtesy Time
      </button>
    );
  }

  return (
    <div className="rounded-lg border border-border-default p-4 space-y-3">
      <p className="text-[13px] font-medium text-text-1">Add Courtesy Time</p>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="mb-1 block text-[11px] text-text-3">Days to add</label>
          <input
            type="number"
            min={1}
            value={days}
            onChange={(e) => setDays(parseInt(e.target.value) || 30)}
            className="w-24 rounded-lg border border-border-default bg-bg-surface px-3 py-2 text-[13px] text-text-1 outline-none transition-colors focus:border-accent-pink"
          />
        </div>
        <label className="flex cursor-pointer items-center gap-2 pb-0.5">
          <input
            type="checkbox"
            checked={sendEmail}
            onChange={(e) => setSendEmail(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-border-default bg-bg-surface accent-accent-pink"
          />
          <span className="text-[11px] text-text-2">Notify user</span>
        </label>
      </div>
      <div className="flex gap-2">
        <button
          onClick={() => { if (days > 0) onExtend(days, sendEmail); }}
          disabled={loading || days < 1}
          className="rounded-lg bg-accent-green/10 px-3 py-1.5 text-[11px] font-medium text-accent-green transition-colors hover:bg-accent-green/20 disabled:opacity-50"
        >
          {loading ? "Extending…" : `Add ${days} Days`}
        </button>
        <button
          onClick={() => setExpanded(false)}
          className="text-[11px] text-text-3 hover:text-text-1"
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
        className="rounded-lg border border-border-default px-4 py-2 text-[13px] font-medium text-text-1 transition-colors hover:border-accent-pink hover:bg-accent-pink/5"
      >
        Set Temporary Password
      </button>
    );
  }

  return (
    <div className="rounded-lg border border-border-default p-4 space-y-3">
      <p className="text-[13px] font-medium text-text-1">Set Temporary Password</p>
      <div className="flex gap-2">
        <input
          type="text"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          placeholder="Min 8 characters"
          className="flex-1 rounded-lg border border-border-default bg-bg-surface px-3 py-2 font-mono text-[13px] text-text-1 placeholder:text-text-3 outline-none transition-colors focus:border-accent-pink"
        />
        <button
          type="button"
          onClick={generatePassword}
          className="rounded-lg border border-border-default px-3 py-2 text-[11px] font-medium text-text-2 transition-colors hover:bg-bg-hover"
        >
          Generate
        </button>
      </div>
      <label className="flex cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          checked={sendEmail}
          onChange={(e) => setSendEmail(e.target.checked)}
          className="h-3.5 w-3.5 rounded border-border-default bg-bg-surface accent-accent-pink"
        />
        <span className="text-[13px] text-text-2">Email new password to user</span>
      </label>
      <div className="flex gap-2">
        <button
          onClick={() => { if (pw.length >= 8) onSubmit(pw, sendEmail); }}
          disabled={loading || pw.length < 8}
          className="rounded-lg bg-accent-pink/10 px-3 py-1.5 text-[11px] font-medium text-accent-pink transition-colors hover:bg-accent-pink/20 disabled:opacity-50"
        >
          {loading ? "Setting…" : "Set Password"}
        </button>
        <button
          onClick={() => { setExpanded(false); setPw(""); }}
          className="text-[11px] text-text-3 hover:text-text-1"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] text-text-3">{label}</dt>
      <dd className="mt-0.5 text-text-1">{value}</dd>
    </div>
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

const actionLabels: Record<string, string> = {
  "reset-password": "Password reset email sent",
  "deactivate-device": "Device deactivated",
  "cancel-subscription": "Subscription canceled",
  "grant-plan": "Plan granted",
  "revoke-plan": "Plan revoked",
  "set-password": "Temporary password set",
  "extend-subscription": "Subscription extended",
};
