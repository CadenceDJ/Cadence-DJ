"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import GlassCard from "@/components/GlassCard";
import AvatarUploadModal from "@/components/AvatarUploadModal";
import { toast } from "@/lib/use-toast";
import { COUNTRIES, detectCountryFromLocale } from "@/lib/countries";

/* ── Shared ──────────────────────────────────────────── */

const INPUT_CLS =
  "w-full rounded-lg border border-border-default bg-bg-surface px-3 py-2 text-[13px] text-text-1 placeholder:text-text-3 focus:outline-none focus:border-accent-pink transition-colors";

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">
      {children}
    </p>
  );
}

/* ══════════════════════════════════════════════════════════
   Profile Page
   ══════════════════════════════════════════════════════════ */

export default function ProfilePage() {
  const { data: session, status, update } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login?callbackUrl=/account/profile");
  }, [status, router]);

  const [profileFirstName, setProfileFirstName] = useState("");
  const [profileLastName, setProfileLastName] = useState("");
  const [profileArtistName, setProfileArtistName] = useState("");
  const [profileEmail, setProfileEmail] = useState("");
  const [profilePhone, setProfilePhone] = useState("");
  const [profileCountry, setProfileCountry] = useState("");
  const [profileEditing, setProfileEditing] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [emailPending, setEmailPending] = useState(false);
  const [emailPendingAddress, setEmailPendingAddress] = useState("");

  const [emailVerified, setEmailVerified] = useState(false);
  const [betaAccess, setBetaAccess] = useState(false);
  const [providers, setProviders] = useState<string[]>([]);

  const [notifPrefs, setNotifPrefs] = useState({ marketingEmails: true, productUpdates: true, securityAlerts: true });
  const [notifSaving, setNotifSaving] = useState(false);

  const [avatarUploadEnabled, setAvatarUploadEnabled] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  const [avatarRemoving, setAvatarRemoving] = useState(false);
  const googleImage = (session?.user as { googleImage?: string } | undefined)?.googleImage;

  const fetchProfile = useCallback(async () => {
    try {
      const res = await fetch("/api/account/profile");
      if (res.ok) {
        const data = await res.json();
        setProfileFirstName(data.firstName ?? "");
        setProfileLastName(data.lastName ?? "");
        setProfileArtistName(data.artistName ?? "");
        setProfileEmail(data.email ?? "");
        setProfilePhone(data.phone ?? "");
        setProfileCountry(data.country ?? "");
        setEmailPending(!!data.emailPending);
        setEmailVerified(data.emailVerified ?? false);
        setBetaAccess(data.betaAccess ?? false);
        setProviders(data.providers ?? []);
        if (!data.country) {
          const detected = detectCountryFromLocale();
          if (detected) setProfileCountry(detected);
        }
      }
    } catch {
      // Profile fetch is non-critical
    }
  }, []);

  const fetchNotifPrefs = useCallback(async () => {
    try {
      const res = await fetch("/api/account/notifications");
      if (res.ok) {
        const data = await res.json();
        setNotifPrefs(data);
      }
    } catch {
      // Non-critical
    }
  }, []);

  const fetchAvatarConfig = useCallback(async () => {
    try {
      const res = await fetch("/api/account/avatar");
      if (res.ok) {
        const data = await res.json();
        setAvatarUploadEnabled(data.uploadEnabled);
      }
    } catch {
      // Upload not available
    }
  }, []);

  useEffect(() => {
    fetchProfile();
    fetchNotifPrefs();
    fetchAvatarConfig();
  }, [fetchProfile, fetchNotifPrefs, fetchAvatarConfig]);

  async function handleSaveProfile() {
    setProfileSaving(true);
    try {
      const payload: Record<string, string | undefined> = {
        firstName: profileFirstName.trim() || undefined,
        lastName: profileLastName.trim() || undefined,
        artistName: profileArtistName.trim() || undefined,
        phone: profilePhone.trim() || undefined,
        country: profileCountry || undefined,
      };
      if (profileEmail.trim().toLowerCase() !== (session?.user?.email ?? "").toLowerCase()) {
        payload.email = profileEmail.trim();
      }
      const res = await fetch("/api/account/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save profile.");
        return;
      }
      if (data.emailPending) {
        setEmailPending(true);
        setEmailPendingAddress(profileEmail.trim());
        toast.success("Verification email sent to your new address.");
      } else {
        toast.success("Profile updated.");
      }
      setProfileEditing(false);
      await update();
    } catch {
      toast.error("Failed to save profile.");
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleNotifToggle(key: keyof typeof notifPrefs) {
    const updated = { ...notifPrefs, [key]: !notifPrefs[key] };
    setNotifPrefs(updated);
    setNotifSaving(true);
    try {
      await fetch("/api/account/notifications", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: updated[key] }),
      });
    } catch {
      setNotifPrefs(notifPrefs);
      toast.error("Failed to update notification preferences.");
    } finally {
      setNotifSaving(false);
    }
  }

  async function handleAvatarUploadFile(file: File) {
    setAvatarUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/account/avatar", { method: "POST", body: formData });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Upload failed");
        return;
      }
      await update();
      setAvatarModalOpen(false);
      await new Promise((r) => setTimeout(r, 300));
      router.refresh();
    } catch (err) {
      console.error("Avatar upload error:", err);
      toast.error("Upload failed — please try again.");
    } finally {
      setAvatarUploading(false);
    }
  }

  async function handleAvatarRemove() {
    setAvatarRemoving(true);
    try {
      const res = await fetch("/api/account/avatar", { method: "DELETE" });
      if (!res.ok) {
        toast.error("Failed to remove photo.");
        return;
      }
      await update();
      toast.success("Profile photo removed.");
      await new Promise((r) => setTimeout(r, 300));
      router.refresh();
    } catch {
      toast.error("Failed to remove photo.");
    } finally {
      setAvatarRemoving(false);
    }
  }

  if (status === "loading") {
    return (
      <div className="flex justify-center py-12">
        <div className="h-5 w-5 animate-spin rounded-full border-2 border-border-default border-t-accent-pink" />
      </div>
    );
  }
  if (!session) return null;

  const hasAvatar = !!session.user?.image;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3 mb-1">Account</p>
        <h1 className="text-2xl font-bold tracking-tight">Profile</h1>
      </div>

      {/* Profile Picture */}
      <GlassCard>
        <SectionLabel>Profile Picture</SectionLabel>
        <div className="flex items-center gap-4">
          <div className="relative group shrink-0">
            {hasAvatar ? (
              <Image
                src={session.user!.image!}
                alt=""
                width={64}
                height={64}
                className="rounded-full object-cover h-16 w-16"
              />
            ) : (
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-accent-pink text-xl font-bold text-white">
                {(session.user?.name?.[0] ?? session.user?.email?.[0] ?? "U").toUpperCase()}
              </span>
            )}
            {avatarUploadEnabled && (
              <button
                type="button"
                onClick={() => setAvatarModalOpen(true)}
                className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                aria-label="Change profile picture"
              >
                <svg className="h-4 w-4 text-white" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 0-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Z" />
                </svg>
              </button>
            )}
          </div>
          <div className="space-y-1">
            {avatarUploadEnabled ? (
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setAvatarModalOpen(true)}
                  className="text-[13px] font-medium text-accent-pink transition-colors hover:text-accent-orange"
                >
                  {hasAvatar ? "Change photo" : "Upload photo"}
                </button>
                {hasAvatar && (
                  <button
                    onClick={handleAvatarRemove}
                    disabled={avatarRemoving}
                    className="text-[11px] text-text-3 transition-colors hover:text-accent-red disabled:opacity-50"
                  >
                    {avatarRemoving ? "Removing..." : "Remove"}
                  </button>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-text-3">Avatar upload not available</p>
            )}
            <p className="text-[11px] text-text-4">JPEG, PNG, WebP, or GIF — max 2 MB</p>
          </div>
        </div>
      </GlassCard>

      {/* Account Status */}
      <GlassCard>
        <SectionLabel>Account</SectionLabel>
        <div className="flex flex-wrap items-center gap-2">
          {/* Email verified status */}
          <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium ${
            emailVerified
              ? "bg-accent-green/10 text-accent-green"
              : "bg-accent-orange/10 text-accent-orange"
          }`}>
            <span className={`h-1.5 w-1.5 rounded-full ${emailVerified ? "bg-accent-green" : "bg-accent-orange"}`} />
            {emailVerified ? "Verified" : "Unverified"}
          </span>
          {/* Beta badge */}
          {betaAccess && (
            <span className="rounded-md bg-accent-purple/10 px-2 py-0.5 text-[11px] font-semibold uppercase text-accent-purple">
              Beta
            </span>
          )}
          {/* Auth providers */}
          {providers.length > 0 && (
            <span className="text-[11px] text-text-3">
              Linked: {providers.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(", ")}
            </span>
          )}
        </div>
      </GlassCard>

      {/* Identity */}
      <GlassCard>
        <div className="flex items-center justify-between mb-4">
          <SectionLabel>Identity</SectionLabel>
          {!profileEditing ? (
            <button
              onClick={() => setProfileEditing(true)}
              className="rounded-md border border-border-default px-2.5 py-1 text-[11px] font-medium text-text-2 transition-colors hover:bg-bg-hover hover:text-text-1"
            >
              Edit
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setProfileEditing(false);
                  fetchProfile();
                }}
                className="rounded-md border border-border-default px-2.5 py-1 text-[11px] font-medium text-text-3 transition-colors hover:bg-bg-hover hover:text-text-1"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveProfile}
                disabled={profileSaving}
                className="rounded-md bg-accent-pink px-3 py-1 text-[11px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {profileSaving ? "Saving..." : "Save"}
              </button>
            </div>
          )}
        </div>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <ProfileField label="First Name" value={profileFirstName} editing={profileEditing} onChange={setProfileFirstName} placeholder="First" maxLength={50} autoComplete="given-name" />
            <ProfileField label="Last Name" value={profileLastName} editing={profileEditing} onChange={setProfileLastName} placeholder="Last" maxLength={50} autoComplete="family-name" />
          </div>
          <ProfileField label="Artist / DJ Name" value={profileArtistName} editing={profileEditing} onChange={setProfileArtistName} placeholder="Your stage name" maxLength={100} />
        </div>
      </GlassCard>

      {/* Contact */}
      <GlassCard>
        <SectionLabel>Contact</SectionLabel>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-[11px] text-text-3">Email</label>
            {profileEditing ? (
              <>
                <input
                  type="email"
                  value={profileEmail}
                  onChange={(e) => setProfileEmail(e.target.value)}
                  autoComplete="email"
                  className={INPUT_CLS}
                  placeholder="you@example.com"
                />
                {profileEmail.trim().toLowerCase() !== (session.user?.email ?? "").toLowerCase() && profileEmail.trim() && (
                  <p className="mt-1 px-1 text-[11px] text-accent-orange">
                    Changing your email will require verification at the new address.
                  </p>
                )}
              </>
            ) : (
              <div>
                <p className="text-[13px] text-text-1">{session.user?.email ?? ""}</p>
                {emailPending && (
                  <p className="mt-0.5 text-[11px] text-accent-orange">
                    Pending verification — check {emailPendingAddress || "your new email"}
                  </p>
                )}
              </div>
            )}
          </div>
          <ProfileField label="Phone" value={profilePhone} editing={profileEditing} onChange={setProfilePhone} placeholder="+1 (555) 123-4567" maxLength={30} autoComplete="tel" type="tel" />
          <div>
            <label className="mb-1 block text-[11px] text-text-3">Country</label>
            {profileEditing ? (
              <select
                value={profileCountry}
                onChange={(e) => setProfileCountry(e.target.value)}
                className={`${INPUT_CLS} appearance-none`}
              >
                <option value="">Select country</option>
                {COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>{c.name}</option>
                ))}
              </select>
            ) : (
              <p className="text-[13px] text-text-1">
                {profileCountry
                  ? (COUNTRIES.find((c) => c.code === profileCountry)?.name ?? profileCountry)
                  : <span className="text-text-3">—</span>}
              </p>
            )}
          </div>
        </div>
      </GlassCard>

      {/* Notification Preferences */}
      <GlassCard>
        <SectionLabel>Notifications</SectionLabel>
        <div className="space-y-3">
          {([
            { key: "marketingEmails" as const, label: "Marketing", desc: "Tips & promos" },
            { key: "productUpdates" as const, label: "Updates", desc: "Features & releases" },
            { key: "securityAlerts" as const, label: "Security", desc: "Logins & changes" },
          ]).map(({ key, label, desc }) => (
            <label key={key} className="flex cursor-pointer items-center justify-between">
              <div>
                <p className="text-[13px] font-medium text-text-1">{label}</p>
                <p className="text-[11px] text-text-3">{desc}</p>
              </div>
              <button
                role="switch"
                aria-checked={notifPrefs[key]}
                aria-label={`Toggle ${label}`}
                onClick={() => handleNotifToggle(key)}
                disabled={notifSaving}
                className={`relative h-5 w-9 rounded-full transition-colors ${
                  notifPrefs[key] ? "bg-accent-pink" : "bg-border-default"
                } disabled:opacity-50`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                    notifPrefs[key] ? "translate-x-4" : "translate-x-0"
                  }`}
                />
              </button>
            </label>
          ))}
        </div>
      </GlassCard>

      <AvatarUploadModal
        open={avatarModalOpen}
        onClose={() => setAvatarModalOpen(false)}
        onUpload={handleAvatarUploadFile}
        googleImage={googleImage}
        uploading={avatarUploading}
      />
    </div>
  );
}

/* ── ProfileField ────────────────────────────────────── */

function ProfileField({
  label, value, editing, onChange, placeholder, maxLength, autoComplete, type = "text",
}: {
  label: string; value: string; editing: boolean; onChange: (v: string) => void;
  placeholder?: string; maxLength?: number; autoComplete?: string; type?: string;
}) {
  return (
    <div>
      <label className="mb-1 block text-[11px] text-text-3">{label}</label>
      {editing ? (
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={maxLength}
          autoComplete={autoComplete}
          className={INPUT_CLS}
          placeholder={placeholder}
        />
      ) : (
        <p className="text-[13px] text-text-1">{value || <span className="text-text-3">—</span>}</p>
      )}
    </div>
  );
}
