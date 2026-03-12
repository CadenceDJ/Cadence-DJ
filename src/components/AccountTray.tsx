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
  onSignInWithProvider?: (provider: "google" | "apple") => void;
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
  open, onClose, auth, plan, entitlements, onSignIn, onSignInWithProvider, onSignOut, authInFlight,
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
              {authInFlight ? "Opening browser..." : "Sign in with Email"}
            </button>
            {onSignInWithProvider && !authInFlight && (
              <>
                <div className="at-so-divider">
                  <span className="at-so-divider-line" />
                  <span className="at-so-divider-text">or</span>
                  <span className="at-so-divider-line" />
                </div>
                <button className="at-so-oauth at-so-oauth-google" onClick={() => onSignInWithProvider("google")}>
                  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                  </svg>
                  Google
                </button>
                <button className="at-so-oauth at-so-oauth-apple" onClick={() => onSignInWithProvider("apple")}>
                  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" fill="white"/>
                  </svg>
                  Apple
                </button>
              </>
            )}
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
