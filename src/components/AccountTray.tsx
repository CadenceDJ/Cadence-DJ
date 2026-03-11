import { useEffect, useRef } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { CADENCE_DOMAIN } from "../config.ts";
import type { AuthState } from "../auth/types";
import type { Entitlements, Plan } from "../auth/entitlements";
import "./AccountTray.css";

interface AccountTrayProps {
  open: boolean;
  onClose: () => void;
  auth: Readonly<AuthState>;
  plan: Plan;
  entitlements: Readonly<Entitlements>;
  onSignIn: () => void;
  onSignOut: () => void;
  authInFlight: boolean;
}

function planLabel(plan: Plan): string {
  if (plan === "friends_family") return "Friends & Family";
  return plan.charAt(0).toUpperCase() + plan.slice(1);
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-US", {
      month: "short", day: "numeric", year: "numeric",
    });
  } catch { return iso; }
}

export default function AccountTray({
  open, onClose, auth, plan, entitlements, onSignIn, onSignOut, authInFlight,
}: AccountTrayProps) {
  const trayRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handle = (e: MouseEvent) => {
      if (trayRef.current && !trayRef.current.contains(e.target as Node)) {
        // Don't close if clicking the account button itself (parent handles toggle)
        const btn = (e.target as HTMLElement).closest?.(".account-btn");
        if (!btn) onClose();
      }
    };
    // Small delay so the opening click doesn't immediately close
    const id = setTimeout(() => document.addEventListener("mousedown", handle), 10);
    return () => { clearTimeout(id); document.removeEventListener("mousedown", handle); };
  }, [open, onClose]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handle = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handle);
    return () => document.removeEventListener("keydown", handle);
  }, [open, onClose]);

  const isSignedIn = auth.status === "signedIn";
  const sub = entitlements.subscription;
  const seat = entitlements.seat;
  const maxDevices = entitlements.features.maxDevices;

  return (
    <>
      {/* Backdrop — invisible click-catcher */}
      <div className={`at-backdrop ${open ? "at-backdrop-visible" : ""}`} onClick={onClose} />

      {/* Tray panel */}
      <div ref={trayRef} className={`at-tray ${open ? "at-tray-open" : ""}`}>

        {isSignedIn ? (
          <>
            {/* ── Profile header ──────────────── */}
            <div className="at-header">
              <div className="at-profile-row">
                {auth.profile?.avatarUrl ? (
                  <img className="at-avatar" src={auth.profile.avatarUrl} alt="" />
                ) : (
                  <span className="at-avatar at-avatar-initials">
                    {(auth.profile?.displayName || "?")[0].toUpperCase()}
                  </span>
                )}
                <div className="at-profile-info">
                  <span className="at-display-name">{auth.profile?.displayName || "Account"}</span>
                  <span className={`at-plan-badge at-plan-${plan}`}>{planLabel(plan)}</span>
                </div>
              </div>
            </div>

            {/* ── Subscription card ───────────── */}
            <div className="at-section">
              <div className="at-section-label">Subscription</div>
              <div className="at-card">
                <div className="at-card-row">
                  <span className="at-card-key">Plan</span>
                  <span className="at-card-val">{planLabel(plan)}</span>
                </div>
                {sub && (
                  <>
                    <div className="at-card-row">
                      <span className="at-card-key">Status</span>
                      <span className={`at-status at-status-${sub.status}`}>
                        {sub.status === "active" ? "Active" : sub.status.charAt(0).toUpperCase() + sub.status.slice(1)}
                      </span>
                    </div>
                    <div className="at-card-row">
                      <span className="at-card-key">Renews</span>
                      <span className="at-card-val">{formatDate(sub.currentPeriodEnd)}</span>
                    </div>
                  </>
                )}
                {!sub && plan === "free" && (
                  <div className="at-card-row">
                    <span className="at-card-key">Status</span>
                    <span className="at-status at-status-free">Free tier</span>
                  </div>
                )}
              </div>
            </div>

            {/* ── Devices card ────────────────── */}
            {maxDevices > 0 && (
              <div className="at-section">
                <div className="at-section-label">Devices</div>
                <div className="at-card">
                  <div className="at-card-row">
                    <span className="at-card-key">Active</span>
                    <span className="at-card-val">
                      {seat ? seat.activeDeviceIds.length : 0} of {maxDevices}
                    </span>
                  </div>
                  {seat && (
                    <>
                      <div className="at-card-row">
                        <span className="at-card-key">This device</span>
                        <span className={`at-status ${seat.isThisDeviceActive ? "at-status-active" : "at-status-inactive"}`}>
                          {seat.isThisDeviceActive ? "Active" : "Inactive"}
                        </span>
                      </div>
                      <div className="at-card-row">
                        <span className="at-card-key">Transfers left</span>
                        <span className="at-card-val">{seat.transfersRemaining} / yr</span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* ── Actions ─────────────────────── */}
            <div className="at-actions">
              <button className="at-action" onClick={() => { openUrl(`${CADENCE_DOMAIN}/account`); onClose(); }}>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><circle cx="8" cy="6" r="3"/><path d="M2.5 14c0-3 2.5-4.5 5.5-4.5s5.5 1.5 5.5 4.5"/></svg>
                Manage Account
              </button>
              {plan === "free" && (
                <button className="at-action at-action-upgrade" onClick={() => { openUrl(`${CADENCE_DOMAIN}/pricing`); onClose(); }}>
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M8 2v12M4 6l4-4 4 4"/></svg>
                  Upgrade Plan
                </button>
              )}
              <button className="at-action at-action-signout" onClick={onSignOut}>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M6 14H3a1 1 0 01-1-1V3a1 1 0 011-1h3M11 11l3-3-3-3M14 8H6"/></svg>
                Sign Out
              </button>
            </div>
          </>
        ) : (
          /* ── Signed-out state ──────────── */
          <div className="at-signed-out">
            <div className="at-so-icon">
              <svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.4 }}>
                <circle cx="16" cy="12" r="6"/><path d="M4 28c0-6 5.5-9 12-9s12 3 12 9"/>
              </svg>
            </div>
            <span className="at-so-title">Sign in to Cadence</span>
            <span className="at-so-desc">Unlock features, sync your preferences, and manage your subscription.</span>
            <button className="at-so-btn" disabled={authInFlight} onClick={onSignIn}>
              {authInFlight ? "Opening browser..." : "Sign in / Create account"}
            </button>
          </div>
        )}

        {/* ── Footer ──────────────────────── */}
        <div className="at-footer">
          <span className="at-footer-brand">Cadence</span>
          <span className="at-footer-version">v{__APP_VERSION__}</span>
        </div>
      </div>
    </>
  );
}
