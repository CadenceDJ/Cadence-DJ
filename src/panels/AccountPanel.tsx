import { useState, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { API_BASE, CADENCE_DOMAIN } from "../config.ts";
import { getAccessToken } from "../auth/authClient.ts";
import { useAuth } from "../auth/useAuth.ts";
import { useEntitlements } from "../auth/useEntitlements.ts";
import { useToast } from "../components/Toast";
import "./AccountPanel.css";

// ── Helpers ──────────────────────────────────────────────

async function apiFetch(path: string, opts: RequestInit = {}) {
  const token = await getAccessToken();
  return fetch(`${API_BASE}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers || {}),
    },
  });
}

function planLabel(plan: string): string {
  if (plan === "friends_family") return "Friends & Family";
  if (plan === "free") return "Beta";
  return plan.charAt(0).toUpperCase() + plan.slice(1);
}

// ── Component ────────────────────────────────────────────

export default function AccountPanel() {
  const { auth } = useAuth();
  const { plan, entitlements } = useEntitlements();
  const toast = useToast();

  // Profile
  const [profileFirstName, setProfileFirstName] = useState("");
  const [profileLastName, setProfileLastName] = useState("");
  const [profileArtistName, setProfileArtistName] = useState("");
  const [profilePhone, setProfilePhone] = useState("");
  const [profileEmail, setProfileEmail] = useState("");
  const [profileCountry, setProfileCountry] = useState("");
  const [profileHasPassword, setProfileHasPassword] = useState(false);
  const [profileEditing, setProfileEditing] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);

  // Password
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNew, setPwNew] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwExpanded, setPwExpanded] = useState(false);

  // Notifications
  const [notifPrefs, setNotifPrefs] = useState({ marketingEmails: true, productUpdates: true, securityAlerts: true });
  const [notifSaving, setNotifSaving] = useState(false);

  // Referral
  const [referralCode, setReferralCode] = useState<string | null>(null);
  const [referralRedemptions, setReferralRedemptions] = useState(0);
  const [referralLoading, setReferralLoading] = useState(false);


  // ── Fetch profile on mount ──
  const fetchProfile = useCallback(async () => {
    try {
      const res = await apiFetch("/account/profile");
      if (import.meta.env.DEV) console.log("[account] profile response status:", res.status);
      if (res.ok) {
        const data = await res.json();
        if (import.meta.env.DEV) console.log("[account] profile data:", data);
        setProfileFirstName(data.firstName ?? "");
        setProfileLastName(data.lastName ?? "");
        setProfileArtistName(data.artistName ?? "");
        setProfilePhone(data.phone ?? "");
        setProfileEmail(data.email ?? "");
        setProfileCountry(data.country ?? "");
        setProfileHasPassword(!!data.hasPassword);
      } else {
        if (import.meta.env.DEV) console.warn("[account] profile fetch failed:", res.status, await res.text().catch(() => ""));
      }
    } catch (err) { if (import.meta.env.DEV) console.error("[account] profile fetch error:", err); }
  }, []);

  const fetchNotifPrefs = useCallback(async () => {
    try {
      const res = await apiFetch("/account/notifications");
      if (res.ok) {
        const data = await res.json();
        setNotifPrefs(data);
      }
    } catch { /* non-critical */ }
  }, []);

  const fetchReferral = useCallback(async () => {
    try {
      const res = await apiFetch("/referral/generate");
      if (res.ok) {
        const data = await res.json();
        if (data.code) {
          setReferralCode(data.code);
          setReferralRedemptions(data.redemptions ?? 0);
        }
      }
    } catch { /* non-critical */ }
  }, []);

  useEffect(() => {
    if (auth.status === "signedIn") {
      fetchProfile();
      fetchNotifPrefs();
      fetchReferral();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps — fetch fns are stable (empty deps)
  }, [auth.status]);

  // ── Handlers ──

  async function handleSaveProfile() {
    setProfileSaving(true);
    try {
      const res = await apiFetch("/account/profile", {
        method: "PUT",
        body: JSON.stringify({
          firstName: profileFirstName.trim(),
          lastName: profileLastName.trim(),
          artistName: profileArtistName.trim(),
          email: profileEmail.trim(),
          phone: profilePhone.trim(),
          country: profileCountry.trim(),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Failed to save profile.");
        return;
      }
      toast.success("Profile updated", "Your account details have been saved");
      setProfileEditing(false);
    } catch {
      toast.error("Failed to save profile.");
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleChangePassword() {
    if (pwNew.length < 8) { toast.error("Password must be at least 8 characters."); return; }
    if (pwNew !== pwConfirm) { toast.error("Passwords don't match."); return; }
    setPwSaving(true);
    try {
      const res = await apiFetch("/account/password", {
        method: "PUT",
        body: JSON.stringify({
          ...(profileHasPassword ? { currentPassword: pwCurrent } : {}),
          newPassword: pwNew,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Failed to change password.");
        return;
      }
      toast.success("Password updated", "Your new password is now active");
      setPwCurrent(""); setPwNew(""); setPwConfirm("");
      setPwExpanded(false);
      setProfileHasPassword(true);
    } catch {
      toast.error("Failed to change password.");
    } finally {
      setPwSaving(false);
    }
  }

  async function handleNotifToggle(key: keyof typeof notifPrefs) {
    const updated = { ...notifPrefs, [key]: !notifPrefs[key] };
    const previous = { ...notifPrefs };
    setNotifPrefs(updated);
    setNotifSaving(true);
    try {
      const res = await apiFetch("/account/notifications", {
        method: "PUT",
        body: JSON.stringify({ [key]: updated[key] }),
      });
      if (!res.ok) {
        setNotifPrefs(previous);
        toast.error("Failed to update.");
      }
    } catch {
      setNotifPrefs(previous);
    } finally {
      setNotifSaving(false);
    }
  }

  async function handleGenerateReferral() {
    setReferralLoading(true);
    try {
      const res = await apiFetch("/referral/generate", { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        setReferralCode(data.code);
        setReferralRedemptions(data.redemptions ?? 0);
      }
    } catch {
      toast.error("Failed to generate referral code.");
    } finally {
      setReferralLoading(false);
    }
  }

  const sub = entitlements.subscription;
  const displayName = auth.profile?.displayName || "Cadence User";

  return (
    <div className="ap-root">
      <div className="ap-header">
        <h2 className="ap-title">Account</h2>
      </div>

      <div className="ap-scroll">
        {/* ── Profile ── */}
        <div className="ap-section">
          <div className="ap-section-header">
            <div className="ap-profile-inline">
              <div className="ap-avatar">
                {auth.profile?.avatarUrl
                  ? <img src={auth.profile.avatarUrl} alt="" className="ap-avatar-img" />
                  : <span className="ap-avatar-letter">{displayName[0].toUpperCase()}</span>
                }
              </div>
              <div className="ap-profile-name">{displayName}</div>
              <div className="ap-profile-badges">
                <span className={`ap-plan-badge ap-plan-${plan}`}>
                  {(plan === "max" || plan === "friends_family") && <span style={{ marginRight: 2 }}>✦</span>}
                  {plan === "friends_family" ? "Max" : planLabel(plan)}
                </span>
                {sub?.isComp && <span className="ap-badge-comp">Comp</span>}
              </div>
            </div>
            {!profileEditing ? (
              <button className="ap-link" onClick={() => setProfileEditing(true)}>Edit</button>
            ) : (
              <div style={{ display: "flex", gap: 8 }}>
                <button className="ap-link ap-link--muted" onClick={() => { setProfileEditing(false); fetchProfile(); }}>Cancel</button>
                <button className="ap-link" disabled={profileSaving} onClick={handleSaveProfile}>
                  {profileSaving ? "Saving..." : "Save"}
                </button>
              </div>
            )}
          </div>
          <div className="ap-card">
            <div className="ap-field-row">
              <div className="ap-field">
                <label className="ap-field-label">First Name</label>
                {profileEditing ? (
                  <input className="ap-input" value={profileFirstName} onChange={e => setProfileFirstName(e.target.value)} maxLength={50} placeholder="First" />
                ) : (
                  <div className="ap-field-value">{profileFirstName || <span className="ap-placeholder">Not set</span>}</div>
                )}
              </div>
              <div className="ap-field">
                <label className="ap-field-label">Last Name</label>
                {profileEditing ? (
                  <input className="ap-input" value={profileLastName} onChange={e => setProfileLastName(e.target.value)} maxLength={50} placeholder="Last" />
                ) : (
                  <div className="ap-field-value">{profileLastName || <span className="ap-placeholder">Not set</span>}</div>
                )}
              </div>
            </div>
            <div className="ap-field-row">
              <div className="ap-field">
                <label className="ap-field-label">Email</label>
                {profileEditing ? (
                  <input className="ap-input" type="email" value={profileEmail} onChange={e => setProfileEmail(e.target.value)} maxLength={100} placeholder="you@example.com" />
                ) : (
                  <div className="ap-field-value">{profileEmail || <span className="ap-placeholder">Not set</span>}</div>
                )}
              </div>
              <div className="ap-field">
                <label className="ap-field-label">Phone</label>
                {profileEditing ? (
                  <input className="ap-input" type="tel" value={profilePhone} onChange={e => {
                    const digits = e.target.value.replace(/\D/g, "").slice(0, 10);
                    const formatted = digits.length > 6
                      ? `(${digits.slice(0,3)}) ${digits.slice(3,6)}-${digits.slice(6)}`
                      : digits.length > 3
                      ? `(${digits.slice(0,3)}) ${digits.slice(3)}`
                      : digits;
                    setProfilePhone(formatted);
                  }} maxLength={14} placeholder="(555) 123-4567" />
                ) : (
                  <div className="ap-field-value">{profilePhone ? (() => {
                    const d = profilePhone.replace(/\D/g, "");
                    return d.length === 10 ? `(${d.slice(0,3)}) ${d.slice(3,6)}-${d.slice(6)}` : profilePhone;
                  })() : <span className="ap-placeholder">Not set</span>}</div>
                )}
              </div>
            </div>
            <div className="ap-field-row">
              <div className="ap-field">
                <label className="ap-field-label">Artist / DJ Name</label>
                {profileEditing ? (
                  <input className="ap-input" value={profileArtistName} onChange={e => setProfileArtistName(e.target.value)} maxLength={100} placeholder="Your stage name" />
                ) : (
                  <div className="ap-field-value">{profileArtistName || <span className="ap-placeholder">Not set</span>}</div>
                )}
              </div>
              <div className="ap-field">
                <label className="ap-field-label">Country</label>
                {profileEditing ? (
                  <input className="ap-input" value={profileCountry} onChange={e => setProfileCountry(e.target.value.toUpperCase().slice(0, 2))} maxLength={2} placeholder="US" />
                ) : (
                  <div className="ap-field-value">{profileCountry || <span className="ap-placeholder">Not set</span>}</div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ── Password (inline when collapsed) ── */}
        <div className="ap-section">
          <div className="ap-section-header">
            <h3 className="ap-section-title">{profileHasPassword ? "Password" : "Set Password"}</h3>
            {!pwExpanded && (
              <button className="ap-link" onClick={() => setPwExpanded(true)}>
                {profileHasPassword ? "Change" : "Set"}
              </button>
            )}
          </div>
          {pwExpanded && (
            <div className="ap-card">
              {profileHasPassword && (
                <div className="ap-field">
                  <label className="ap-field-label">Current Password</label>
                  <input className="ap-input" type="password" value={pwCurrent} onChange={e => setPwCurrent(e.target.value)} placeholder="••••••••" />
                </div>
              )}
              <div className="ap-field-row">
                <div className="ap-field">
                  <label className="ap-field-label">New Password</label>
                  <input className="ap-input" type="password" value={pwNew} onChange={e => setPwNew(e.target.value)} placeholder="Min 8 characters" />
                </div>
                <div className="ap-field">
                  <label className="ap-field-label">Confirm</label>
                  <input className="ap-input" type="password" value={pwConfirm} onChange={e => setPwConfirm(e.target.value)} placeholder="Re-enter password" />
                </div>
              </div>
              {pwNew.length > 0 && pwConfirm.length > 0 && pwNew !== pwConfirm && (
                <div className="ap-field-error">Passwords don't match.</div>
              )}
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  className="ap-btn ap-btn--primary"
                  disabled={pwSaving || !pwNew || !pwConfirm || pwNew !== pwConfirm || (profileHasPassword && !pwCurrent)}
                  onClick={handleChangePassword}
                >
                  {pwSaving ? "Saving..." : "Save"}
                </button>
                <button className="ap-btn" onClick={() => { setPwExpanded(false); setPwCurrent(""); setPwNew(""); setPwConfirm(""); }}>Cancel</button>
              </div>
            </div>
          )}
        </div>

        {/* ── Subscription + Devices ── */}
        <div className="ap-two-col">
          <div className="ap-section">
            <h3 className="ap-section-title">Subscription</h3>
            <div className="ap-card">
              <div className="ap-detail-row">
                <span className="ap-detail-key">Plan</span>
                <span className="ap-detail-val">{planLabel(plan)}</span>
              </div>
              {sub && (
                <>
                  <div className="ap-detail-row">
                    <span className="ap-detail-key">Status</span>
                    <span className={`ap-status ap-status--${sub.status}`}>
                      {sub.status === "active" ? "Active" : sub.status.charAt(0).toUpperCase() + sub.status.slice(1)}
                    </span>
                  </div>
                  <div className="ap-detail-row">
                    <span className="ap-detail-key">Renews</span>
                    <span className="ap-detail-val">
                      {new Date(sub.currentPeriodEnd).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                    </span>
                  </div>
                  {!sub.isComp && (
                    <button className="ap-link" style={{ fontSize: 11 }} onClick={() => invoke("open_url_fallback", { url: `${CADENCE_DOMAIN}/account` }).catch(() => {})}> {/* best-effort */}
                      Manage billing →
                    </button>
                  )}
                </>
              )}
              {!sub && plan === "free" && (
                <div className="ap-detail-row">
                  <span className="ap-detail-key">Status</span>
                  <span className="ap-status ap-status--free">Beta</span>
                </div>
              )}
            </div>
          </div>

          {entitlements.features.maxDevices > 0 && (
            <div className="ap-section">
              <h3 className="ap-section-title">Devices</h3>
              <div className="ap-card">
                <div className="ap-detail-row">
                  <span className="ap-detail-key">Active</span>
                  <span className="ap-detail-val">
                    {entitlements.seat ? entitlements.seat.activeDeviceIds.length : 0} of {entitlements.features.maxDevices}
                  </span>
                </div>
                {entitlements.seat && (
                  <>
                    <div className="ap-detail-row">
                      <span className="ap-detail-key">This device</span>
                      <span className={`ap-status ${entitlements.seat.isThisDeviceActive ? "ap-status--active" : "ap-status--inactive"}`}>
                        {entitlements.seat.isThisDeviceActive ? "Active" : "Inactive"}
                      </span>
                    </div>
                    <div className="ap-detail-row">
                      <span className="ap-detail-key">Transfers</span>
                      <span className="ap-detail-val">
                        {entitlements.seat.transfersRemaining} left
                        {sub?.currentPeriodEnd && (() => {
                          const months = Math.max(0, Math.ceil((new Date(sub.currentPeriodEnd).getTime() - Date.now()) / (1000 * 60 * 60 * 24 * 30)));
                          return months > 0 ? ` · ${months}mo` : "";
                        })()}
                      </span>
                    </div>
                  </>
                )}
                <button className="ap-link" style={{ fontSize: 11 }} onClick={() => invoke("open_url_fallback", { url: `${CADENCE_DOMAIN}/account/devices` }).catch(() => {})}> {/* best-effort */}
                  Manage devices →
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ── Notifications + Referral ── */}
        <div className="ap-two-col">
          <div className="ap-section">
            <h3 className="ap-section-title">Notifications</h3>
            <div className="ap-card">
              {([
                { key: "marketingEmails" as const, label: "Marketing", desc: "Tips & promos" },
                { key: "productUpdates" as const, label: "Updates", desc: "Features & releases" },
                { key: "securityAlerts" as const, label: "Security", desc: "Logins & changes" },
              ]).map(({ key, label, desc }) => (
                <div key={key} className="ap-toggle-row">
                  <div>
                    <div className="ap-toggle-label">{label}</div>
                    <div className="ap-toggle-desc">{desc}</div>
                  </div>
                  <button
                    className={`ap-switch ${notifPrefs[key] ? "ap-switch--on" : ""}`}
                    disabled={notifSaving}
                    onClick={() => handleNotifToggle(key)}
                    aria-label={`Toggle ${label} notifications`}
                    aria-pressed={notifPrefs[key]}
                  >
                    <span className="ap-switch-thumb" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="ap-section">
            <h3 className="ap-section-title">Referral</h3>
            <div className="ap-card">
              <div className="ap-toggle-desc">Share with friends — 10% off for both.</div>
              {referralCode ? (
                <>
                  <div className="ap-referral-code">
                    <code>{referralCode}</code>
                    <button className="ap-link" onClick={() => { navigator.clipboard.writeText(referralCode); toast.success("Copied!"); }}>Copy</button>
                  </div>
                  <div className="ap-toggle-desc">{referralRedemptions} referral{referralRedemptions !== 1 ? "s" : ""}</div>
                </>
              ) : (
                <button className="ap-btn ap-btn--primary" disabled={referralLoading} onClick={handleGenerateReferral}>
                  {referralLoading ? "..." : "Generate Code"}
                </button>
              )}
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
