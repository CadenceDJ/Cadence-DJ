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

  // Account model (shared with portal)
  const [providers, setProviders] = useState<string[]>([]);
  const [emailVerified, setEmailVerified] = useState(false);
  const [betaAccess, setBetaAccess] = useState(false);

  // Unlink
  const [unlinkConfirm, setUnlinkConfirm] = useState<string | null>(null);
  const [unlinkLoading, setUnlinkLoading] = useState<string | null>(null);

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
  const [profileLoadError, setProfileLoadError] = useState(false);
  const fetchProfile = useCallback(async () => {
    setProfileLoadError(false);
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
        setProviders(data.providers ?? []);
        setEmailVerified(!!data.emailVerified);
        setBetaAccess(!!data.betaAccess);
      } else {
        setProfileLoadError(true);
        toast.error("Failed to load profile", "Try again later.");
      }
    } catch (err) {
      setProfileLoadError(true);
      toast.error("Failed to load profile", "Check your connection.");
    }
  }, [toast]);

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

  async function handleUnlinkProvider(provider: string) {
    setUnlinkLoading(provider);
    try {
      const res = await apiFetch("/account/unlink-oauth", {
        method: "POST",
        body: JSON.stringify({ provider }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Failed to unlink provider.");
        return;
      }
      toast.success(`${provider.charAt(0).toUpperCase() + provider.slice(1)} unlinked`);
      setProviders(prev => prev.filter(p => p !== provider));
    } catch {
      toast.error("Failed to unlink provider.");
    } finally {
      setUnlinkLoading(null);
      setUnlinkConfirm(null);
    }
  }

  const AUTH_PROVIDERS = ["google", "apple"] as const;
  const linkedSet = new Set(providers);
  const unlinkedProviders = AUTH_PROVIDERS.filter(p => !linkedSet.has(p));
  const canUnlink = profileHasPassword;
  const totalMethods = (profileHasPassword ? 1 : 0) + providers.length;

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
                {betaAccess && <span className="ap-badge-beta">Beta</span>}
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
          {profileLoadError && (
            <div className="ap-card" style={{ textAlign: "center", padding: "24px 16px", opacity: 0.7 }}>
              <div style={{ marginBottom: 8 }}>Failed to load profile</div>
              <button className="ap-link" onClick={fetchProfile}>Retry</button>
            </div>
          )}
          {!profileLoadError && <div className="ap-card">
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
                  <div className="ap-field-value">
                    {profileEmail || <span className="ap-placeholder">Not set</span>}
                    {profileEmail && (
                      <span className={`ap-email-badge ${emailVerified ? "ap-email-badge--verified" : "ap-email-badge--unverified"}`}>
                        <span className="ap-email-badge-dot" />
                        {emailVerified ? "Verified" : "Unverified"}
                      </span>
                    )}
                  </div>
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
                  <select className="ap-input" value={profileCountry} onChange={e => setProfileCountry(e.target.value)}>
                    <option value="">Select country</option>
                    <option value="US">United States</option>
                    <option value="GB">United Kingdom</option>
                    <option value="CA">Canada</option>
                    <option value="AU">Australia</option>
                    <option value="DE">Germany</option>
                    <option value="FR">France</option>
                    <option value="NL">Netherlands</option>
                    <option value="ES">Spain</option>
                    <option value="IT">Italy</option>
                    <option value="BR">Brazil</option>
                    <option value="MX">Mexico</option>
                    <option value="JP">Japan</option>
                    <option value="KR">South Korea</option>
                    <option value="IN">India</option>
                    <option value="SE">Sweden</option>
                    <option value="NO">Norway</option>
                    <option value="DK">Denmark</option>
                    <option value="BE">Belgium</option>
                    <option value="AT">Austria</option>
                    <option value="CH">Switzerland</option>
                    <option value="IE">Ireland</option>
                    <option value="PT">Portugal</option>
                    <option value="NZ">New Zealand</option>
                    <option value="ZA">South Africa</option>
                    <option value="AR">Argentina</option>
                    <option value="CO">Colombia</option>
                    <option value="CL">Chile</option>
                    <option value="PL">Poland</option>
                    <option value="SG">Singapore</option>
                    <option value="AE">United Arab Emirates</option>
                  </select>
                ) : (
                  <div className="ap-field-value">{profileCountry || <span className="ap-placeholder">Not set</span>}</div>
                )}
              </div>
            </div>
          </div>}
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

        {/* ── Sign-in Methods ── */}
        <div className="ap-section">
          <h3 className="ap-section-title">Sign-in Methods</h3>
          <div className="ap-card">
            {/* Password row */}
            <div className="ap-method-row">
              <div className="ap-method-info">
                <span className="ap-method-icon ap-method-icon--lock">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
                  </svg>
                </span>
                <div>
                  <div className="ap-method-name">Password</div>
                  <div className="ap-method-desc">{profileHasPassword ? "Set" : "Not set"}</div>
                </div>
              </div>
              <span className={`ap-method-dot ${profileHasPassword ? "ap-method-dot--on" : ""}`} />
            </div>

            {/* Linked providers */}
            {providers.map(provider => (
              <div key={provider} className="ap-method-row">
                <div className="ap-method-info">
                  <span className="ap-method-icon">
                    {provider === "google" ? (
                      <svg width="14" height="14" viewBox="0 0 24 24">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z" />
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23Z" />
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62Z" />
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53Z" />
                      </svg>
                    ) : provider === "apple" ? (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09ZM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25Z" />
                      </svg>
                    ) : (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" />
                      </svg>
                    )}
                  </span>
                  <div>
                    <div className="ap-method-name">{provider.charAt(0).toUpperCase() + provider.slice(1)}</div>
                    <div className="ap-method-desc">Linked</div>
                  </div>
                </div>
                <div className="ap-method-actions">
                  {canUnlink && totalMethods > 1 && (
                    <>
                      {unlinkConfirm === provider ? (
                        <div className="ap-unlink-confirm">
                          <button
                            className="ap-unlink-btn"
                            disabled={unlinkLoading === provider}
                            onClick={() => handleUnlinkProvider(provider)}
                          >
                            {unlinkLoading === provider ? "..." : "Confirm"}
                          </button>
                          <button className="ap-link ap-link--muted" onClick={() => setUnlinkConfirm(null)}>Cancel</button>
                        </div>
                      ) : (
                        <button className="ap-link ap-link--muted" onClick={() => setUnlinkConfirm(provider)}>Unlink</button>
                      )}
                    </>
                  )}
                  <span className="ap-method-dot ap-method-dot--on" />
                </div>
              </div>
            ))}

            {/* Unlinked / available providers */}
            {unlinkedProviders.map(provider => (
              <div key={provider} className="ap-method-row ap-method-row--dim">
                <div className="ap-method-info">
                  <span className="ap-method-icon ap-method-icon--dim">
                    {provider === "google" ? (
                      <svg width="14" height="14" viewBox="0 0 24 24" opacity="0.4">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z" />
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23Z" />
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62Z" />
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53Z" />
                      </svg>
                    ) : (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" opacity="0.4">
                        <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09ZM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25Z" />
                      </svg>
                    )}
                  </span>
                  <div>
                    <div className="ap-method-name">{provider.charAt(0).toUpperCase() + provider.slice(1)}</div>
                    <div className="ap-method-desc">Not linked</div>
                  </div>
                </div>
                <span className="ap-method-dot" />
              </div>
            ))}

            {/* Safety / linking hints */}
            {!profileHasPassword && providers.length > 0 && (
              <div className="ap-method-hint">Set a password to enable unlinking providers.</div>
            )}
            {unlinkedProviders.length > 0 && (
              <div className="ap-method-hint">
                Sign in at cadencedj.com with {unlinkedProviders.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(" or ")} using the same email to link.
              </div>
            )}
          </div>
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
