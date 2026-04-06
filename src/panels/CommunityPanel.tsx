/**
 * CommunityPanel — Set-focused DJ community hub.
 * Visual-first: Set Cards with genre tags, track counts, energy arcs.
 * Profile editing is compact, not the main view. Private by default.
 */
import { useState, useEffect, useCallback } from "react";
import { API_BASE } from "../config";
import { getAccessToken } from "../auth/authClient";
import { useAuth } from "../auth/useAuth";
import { useToast } from "../components/Toast";
import "./CommunityPanel.css";
import BetaNote from "../components/BetaNote";

interface DjProfile {
  id?: string;
  handle: string;
  displayName: string;
  bio: string;
  location: string;
  genres: string[];
  socialLinks: Record<string, string>;
  shareLibraryStats: boolean;
  visibility: string;
  ageConfirmed?: boolean;
  termsAccepted?: boolean;
}

interface SetCard {
  id: string;
  title: string;
  venue: string;
  trackCount: number;
  visibility: "stealth" | "anonymized" | "public" | string;
  date?: string;
  dj?: { handle: string; displayName: string };
  genres?: string[];
  energyArc?: number[]; // normalized 0-1 energy values for sparkline
}

const GENRE_OPTIONS = [
  "House", "Tech House", "Deep House", "Progressive House",
  "Techno", "Minimal Techno", "Hard Techno", "Melodic Techno",
  "Drum & Bass", "Jungle", "Breakbeat",
  "Trance", "Progressive Trance", "Psytrance",
  "Dubstep", "Bass Music", "Future Bass",
  "Hip Hop", "R&B", "Afrobeats",
  "Disco", "Nu Disco", "Funk",
  "Amapiano", "Afro House",
  "EDM", "Big Room", "Festival",
  "Downtempo", "Ambient", "Lo-Fi",
  "Reggaeton", "Latin", "Dancehall",
  "Open Format", "Top 40", "Commercial",
];

/** Mini energy sparkline SVG for set cards */
function EnergySparkline({ data }: { data?: number[] }) {
  if (!data || data.length < 3) return null;
  const w = 120, h = 24;
  const step = w / (data.length - 1);
  const pts = data.map((v, i) => `${i * step},${h - v * (h - 2) - 1}`).join(" ");
  return (
    <svg width={w} height={h} className="cp-sparkline" viewBox={`0 0 ${w} ${h}`}>
      <polyline points={pts} fill="none" stroke="url(#spark-grad)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <defs>
        <linearGradient id="spark-grad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#22c55e" />
          <stop offset="50%" stopColor="#eab308" />
          <stop offset="100%" stopColor="#ef4444" />
        </linearGradient>
      </defs>
    </svg>
  );
}

async function apiFetch(path: string, options?: RequestInit) {
  const token = await getAccessToken();
  return fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options?.headers,
    },
  });
}

export default function CommunityPanel() {
  const { auth } = useAuth();
  const toast = useToast();
  const isSignedIn = auth.status === "signedIn";

  // Default to discover — sets-first, not profile-first
  const [tab, setTab] = useState<"discover" | "my-sets" | "publish" | "profile">("discover");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);

  const [mySets, setMySets] = useState<SetCard[]>([]);
  const [discoverSets, setDiscoverSets] = useState<SetCard[]>([]);
  const [discoverArtists, setDiscoverArtists] = useState<{ handle: string; displayName: string; location: string; genres: string[]; avatarUrl: string | null }[]>([]);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoverView, setDiscoverView] = useState<"sets" | "artists">("sets");

  const [playHistory, setPlayHistory] = useState<{ path: string; title: string; artist: string; time: number }[]>([]);
  const [setTitle, setSetTitle] = useState("");
  const [setVenue, setSetVenue] = useState("");
  const [setLocation, setSetLocation] = useState("");
  const [publishing, setPublishing] = useState(false);

  const [profile, setProfile] = useState<DjProfile>({
    handle: "", displayName: "", bio: "", location: "",
    genres: [], socialLinks: {}, shareLibraryStats: false, visibility: "stealth", // Stealth by default — nothing shared
  });
  const [hasProfile, setHasProfile] = useState(false);

  // Load profile
  const loadProfile = useCallback(async () => {
    if (!isSignedIn) { setLoading(false); return; }
    try {
      const res = await apiFetch("/social/profile");
      if (res.ok) {
        const data = await res.json();
        if (data.profile) {
          setProfile({
            id: data.profile.id, handle: data.profile.handle,
            displayName: data.profile.displayName, bio: data.profile.bio || "",
            location: data.profile.location || "", genres: data.profile.genres || [],
            socialLinks: data.profile.socialLinks || {},
            shareLibraryStats: data.profile.shareLibraryStats || false,
            visibility: data.profile.visibility || "private",
          });
          setHasProfile(true);
        } else {
          setProfile(prev => ({
            ...prev,
            displayName: auth.status === "signedIn" ? auth.profile?.displayName || "" : "",
          }));
        }
      }
    } catch { /* non-critical */ }
    setLoading(false);
  }, [isSignedIn, auth]);

  useEffect(() => { loadProfile(); }, [loadProfile]);

  // Load discover data
  useEffect(() => {
    if (tab !== "discover" || !isSignedIn) return;
    setDiscoverLoading(true);
    const endpoint = discoverView === "artists" ? "/social/discover?tab=artists" : "/social/discover?tab=sets";
    apiFetch(endpoint).then(r => r.json()).then(d => {
      if (discoverView === "artists") setDiscoverArtists(d.artists || []);
      else setDiscoverSets(d.sets || []);
    }).catch(() => {}).finally(() => setDiscoverLoading(false));
  }, [tab, discoverView, isSignedIn]);

  // Load my sets
  useEffect(() => {
    if (tab === "my-sets" && isSignedIn) {
      apiFetch("/social/sets").then(r => r.json()).then(d => setMySets(d.sets || [])).catch(() => {});
    }
    if (tab === "publish") {
      try {
        const raw = localStorage.getItem("cadence_play_history");
        setPlayHistory(raw ? JSON.parse(raw) : []);
      } catch { setPlayHistory([]); }
    }
  }, [tab, isSignedIn]);

  const handlePublishSet = async () => {
    if (!setTitle.trim() || playHistory.length === 0) return;
    setPublishing(true);
    try {
      const tracklist = playHistory.map(h => ({ title: h.title, artist: h.artist }));
      const res = await apiFetch("/social/sets", {
        method: "POST",
        body: JSON.stringify({ title: setTitle, venue: setVenue, location: setLocation, tracklist }),
      });
      if (res.ok) {
        toast.success("Set published");
        setSetTitle(""); setSetVenue(""); setSetLocation("");
        setTab("my-sets");
      } else {
        const d = await res.json();
        toast.error(d.error || "Failed to publish");
      }
    } catch {
      toast.error("Publish failed");
    }
    setPublishing(false);
  };

  const handleDeleteSet = async (id: string) => {
    try {
      const res = await apiFetch(`/social/sets/${id}`, { method: "DELETE" });
      if (res.ok) { setMySets(prev => prev.filter(s => s.id !== id)); toast.success("Set deleted"); }
    } catch { toast.error("Delete failed"); }
  };

  const handleSave = async () => {
    if (!profile.handle.trim() || !profile.displayName.trim()) {
      toast.error("Handle and display name are required"); return;
    }
    setSaving(true);
    try {
      const res = await apiFetch("/social/profile", { method: "PUT", body: JSON.stringify(profile) });
      if (res.ok) {
        setHasProfile(true); setEditingProfile(false);
        toast.success(hasProfile ? "Profile updated" : "Profile created");
      } else {
        const data = await res.json();
        toast.error(data.error || "Failed to save profile");
      }
    } catch { toast.error("Could not save profile"); }
    setSaving(false);
  };

  const toggleGenre = (genre: string) => {
    setProfile(prev => ({
      ...prev,
      genres: prev.genres.includes(genre)
        ? prev.genres.filter(g => g !== genre)
        : prev.genres.length < 10 ? [...prev.genres, genre] : prev.genres,
    }));
  };

  // ── Not signed in ──
  if (!isSignedIn) {
    return (
      <div className="cp-root">
        <div className="cp-empty">
          <div className="cp-empty-gradient" />
          <div className="cp-empty-icon">◉</div>
          <div className="cp-empty-title">DJ Community</div>
          <div className="cp-empty-desc">Share sets, discover DJs, get discovered. Sign in to join.</div>
        </div>
      </div>
    );
  }

  if (loading) return <div className="cp-root"><div className="cp-loading">Loading...</div></div>;

  // ── Main community view (shown whether or not profile exists) ──
  return (
    <div className="cp-root">
      <BetaNote>Community is in preview. More features as more DJs join.</BetaNote>

      {/* Inline profile setup prompt — shown when no profile exists */}
      {!hasProfile && (
        <div className="cp-setup-inline">
          <div className="cp-setup-inline-text">
            <div className="cp-setup-eyebrow">DJ Community</div>
            <div className="cp-setup-inline-title">Create your DJ profile to share sets and get discovered</div>
          </div>
          <button className="cp-setup-inline-btn" onClick={() => setEditingProfile(true)}>
            Set Up Profile
          </button>
        </div>
      )}

      {/* Inline profile setup form — expandable */}
      {!hasProfile && editingProfile && (
        <div className="cp-setup-expand">
          <div className="cp-setup-form">
            <div className="cp-field-row">
              <div className="cp-field" style={{ flex: 1 }}>
                <label className="cp-label">Handle</label>
                <div className="cp-handle-wrap">
                  <span className="cp-handle-prefix">@</span>
                  <input className="cp-input" value={profile.handle}
                    onChange={e => setProfile(prev => ({ ...prev, handle: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "") }))}
                    maxLength={30} placeholder="your-name" />
                </div>
              </div>
              <div className="cp-field" style={{ flex: 1 }}>
                <label className="cp-label">Display Name</label>
                <input className="cp-input" value={profile.displayName}
                  onChange={e => setProfile(prev => ({ ...prev, displayName: e.target.value }))}
                  maxLength={50} placeholder="DJ Name" />
              </div>
            </div>
            <div className="cp-field">
              <label className="cp-label">Your Genres <span className="cp-hint-inline">(pick up to 5)</span></label>
              <div className="cp-genre-grid cp-genre-grid-capped">
                {GENRE_OPTIONS.map(g => (
                  <button key={g} className={`cp-genre-tag${profile.genres.includes(g) ? " active" : ""}`}
                    onClick={() => toggleGenre(g)}>{g}</button>
                ))}
              </div>
            </div>
            <div className="cp-field">
              <label className="cp-toggle-row">
                <input type="checkbox" checked={profile.ageConfirmed ?? false}
                  onChange={e => setProfile(prev => ({ ...prev, ageConfirmed: e.target.checked } as typeof prev))} />
                <span className="cp-toggle-label">I am 18+ and agree to the <a href="https://cadencedj.com/terms" target="_blank" rel="noopener" className="cp-link">Terms</a></span>
              </label>
            </div>
            <div className="cp-setup-expand-actions">
              <button className="cp-save cp-save-glass" disabled={saving || !profile.handle.trim() || !profile.displayName.trim() || !profile.ageConfirmed}
                onClick={() => { setProfile(prev => ({ ...prev, termsAccepted: true })); handleSave(); }}>
                {saving ? "Creating..." : "Create Profile"}
              </button>
              <button className="cp-setup-expand-cancel" onClick={() => setEditingProfile(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Header with profile card + nav */}
      <div className="cp-header">
        <div className="cp-header-row">
          {hasProfile && (
          <div className="cp-profile-mini" onClick={() => setEditingProfile(!editingProfile)}>
            {auth.status === "signedIn" && auth.profile?.avatarUrl
              ? <img src={auth.profile.avatarUrl} alt="" className="cp-mini-avatar" />
              : <div className="cp-mini-avatar-ph">{profile.displayName.charAt(0)}</div>
            }
            <div className="cp-mini-info">
              <span className="cp-mini-name">{profile.displayName}</span>
              <span className="cp-mini-handle">@{profile.handle}</span>
            </div>
            <span className="cp-mini-edit">{editingProfile ? "Close" : "Edit"}</span>
          </div>
          )}
          <div className="cp-nav">
            <button className={`cp-nav-btn${tab === "discover" ? " active" : ""}`} onClick={() => setTab("discover")}>Discover</button>
            <button className={`cp-nav-btn${tab === "my-sets" ? " active" : ""}`} onClick={() => setTab("my-sets")}>My Sets</button>
            <button className={`cp-nav-btn${tab === "publish" ? " active" : ""}`} onClick={() => setTab("publish")}>Publish</button>
          </div>
        </div>

        {/* Inline profile editor — compact, collapsible */}
        {editingProfile && (
          <div className="cp-profile-editor">
            <div className="cp-field-row">
              <div className="cp-field" style={{ flex: 1 }}>
                <label className="cp-label">Handle</label>
                <input className="cp-input" value={profile.handle}
                  onChange={e => setProfile(prev => ({ ...prev, handle: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "") }))}
                  maxLength={30} />
              </div>
              <div className="cp-field" style={{ flex: 1 }}>
                <label className="cp-label">Name</label>
                <input className="cp-input" value={profile.displayName}
                  onChange={e => setProfile(prev => ({ ...prev, displayName: e.target.value }))}
                  maxLength={50} />
              </div>
              <div className="cp-field" style={{ flex: 1 }}>
                <label className="cp-label">Location</label>
                <input className="cp-input" value={profile.location}
                  onChange={e => setProfile(prev => ({ ...prev, location: e.target.value }))}
                  maxLength={100} placeholder="City" />
              </div>
            </div>
            <div className="cp-field">
              <label className="cp-label">Bio</label>
              <input className="cp-input" value={profile.bio}
                onChange={e => setProfile(prev => ({ ...prev, bio: e.target.value }))}
                maxLength={200} placeholder="One-liner about your sound" />
            </div>
            <div className="cp-field">
              <label className="cp-label">Genres</label>
              <div className="cp-genre-grid cp-genre-grid-compact">
                {GENRE_OPTIONS.map(g => (
                  <button key={g} className={`cp-genre-tag${profile.genres.includes(g) ? " active" : ""}`}
                    onClick={() => toggleGenre(g)}>{g}</button>
                ))}
              </div>
            </div>
            <div className="cp-editor-actions">
              <div className="cp-vis-row">
                <span className="cp-vis-label">Sharing:</span>
                <button className={`cp-vis-btn${profile.visibility === "stealth" ? " active" : ""}`}
                  onClick={() => setProfile(prev => ({ ...prev, visibility: "stealth" }))}
                  title="Everything stays local — nothing shared">Stealth</button>
                <button className={`cp-vis-btn${profile.visibility === "anonymized" ? " active" : ""}`}
                  onClick={() => setProfile(prev => ({ ...prev, visibility: "anonymized" }))}
                  title="Energy arcs and genres visible — track names hidden">Anon</button>
                <button className={`cp-vis-btn${profile.visibility === "public" ? " active" : ""}`}
                  onClick={() => setProfile(prev => ({ ...prev, visibility: "public" }))}
                  title="Full tracklists visible to the community">Public</button>
              </div>
              <button className="cp-save cp-save-sm" disabled={saving} onClick={handleSave}>
                {saving ? "Saving..." : "Save"}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── Discover ── */}
      {tab === "discover" && (
        <div className="cp-discover">
          <div className="cp-discover-toggle">
            <button className={`cp-dtab${discoverView === "sets" ? " active" : ""}`} onClick={() => setDiscoverView("sets")}>Sets</button>
            <button className={`cp-dtab${discoverView === "artists" ? " active" : ""}`} onClick={() => setDiscoverView("artists")}>Artists</button>
          </div>

          {discoverLoading && <div className="cp-loading">Loading...</div>}

          {!discoverLoading && discoverView === "sets" && (
            <div className="cp-set-grid">
              {discoverSets.length === 0 ? (
                <div className="cp-discover-empty">No public sets yet. Publish one from the Set Builder to be the first.</div>
              ) : discoverSets.map(s => (
                <div key={s.id} className="cp-set-card">
                  <div className="cp-set-card-header">
                    <span className="cp-set-card-dj">{s.dj?.displayName || "Anonymous"}</span>
                    <span className="cp-set-card-count">{s.trackCount} tracks</span>
                  </div>
                  <div className="cp-set-card-title">{s.title}</div>
                  {s.venue && <div className="cp-set-card-venue">{s.venue}</div>}
                  <EnergySparkline data={s.energyArc} />
                  {s.genres && s.genres.length > 0 && (
                    <div className="cp-set-card-genres">
                      {s.genres.slice(0, 3).map(g => <span key={g} className="cp-set-card-genre">{g}</span>)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {!discoverLoading && discoverView === "artists" && (
            <div className="cp-artist-grid">
              {discoverArtists.length === 0 ? (
                <div className="cp-discover-empty">No public profiles yet. Create yours to get discovered.</div>
              ) : discoverArtists.map(a => (
                <div key={a.handle} className="cp-artist-card">
                  <div className="cp-artist-avatar">
                    {a.avatarUrl
                      ? <img src={a.avatarUrl} alt="" className="cp-artist-avatar-img" />
                      : <div className="cp-artist-avatar-ph">{a.displayName.charAt(0)}</div>}
                  </div>
                  <div className="cp-artist-name">{a.displayName}</div>
                  <div className="cp-artist-handle">@{a.handle}</div>
                  {a.location && <div className="cp-artist-loc">{a.location}</div>}
                  {a.genres.length > 0 && (
                    <div className="cp-artist-genres">
                      {a.genres.slice(0, 3).map(g => <span key={g} className="cp-artist-genre">{g}</span>)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── My Sets ── */}
      {tab === "my-sets" && (
        <div className="cp-my-sets">
          {mySets.length === 0 ? (
            <div className="cp-empty-inline">
              <div className="cp-empty-title">No sets yet</div>
              <div className="cp-empty-desc">Play tracks in the deck, then publish your tracklist.</div>
              <button className="cp-save cp-save-sm" onClick={() => setTab("publish")}>Publish a Set</button>
            </div>
          ) : (
            <div className="cp-set-grid">
              {mySets.map(s => (
                <div key={s.id} className="cp-set-card cp-set-card-mine">
                  <div className="cp-set-card-header">
                    <span className={`cp-set-card-vis cp-vis-${s.visibility}`}>{s.visibility}</span>
                    <button className="cp-set-card-delete" onClick={() => handleDeleteSet(s.id)} title="Delete" aria-label="Delete set">x</button>
                  </div>
                  <div className="cp-set-card-title">{s.title}</div>
                  <div className="cp-set-card-meta">{s.trackCount} tracks{s.venue ? ` · ${s.venue}` : ""}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Publish ── */}
      {tab === "publish" && (
        <div className="cp-publish">
          <div className="cp-publish-form">
            <input className="cp-input cp-input-lg" value={setTitle} onChange={e => setSetTitle(e.target.value)}
              maxLength={200} placeholder="Set title — e.g. Friday Night at Basement" />
            <div className="cp-field-row">
              <input className="cp-input" value={setVenue} onChange={e => setSetVenue(e.target.value)}
                maxLength={200} placeholder="Venue" style={{ flex: 1 }} />
              <input className="cp-input" value={setLocation} onChange={e => setSetLocation(e.target.value)}
                maxLength={200} placeholder="City" style={{ flex: 1 }} />
            </div>
            {playHistory.length > 0 ? (
              <div className="cp-tracklist-preview">
                <div className="cp-tracklist-header">{playHistory.length} tracks from recent plays</div>
                {playHistory.slice(0, 8).map((t, i) => (
                  <div key={i} className="cp-track-row">
                    <span className="cp-track-num">{i + 1}</span>
                    <span className="cp-track-title">{t.artist} — {t.title}</span>
                  </div>
                ))}
                {playHistory.length > 8 && <div className="cp-track-more">+{playHistory.length - 8} more</div>}
              </div>
            ) : (
              <div className="cp-hint" style={{ padding: "16px 0" }}>No play history. Load and play tracks in the deck first.</div>
            )}
            <button className="cp-save" disabled={publishing || !setTitle.trim() || playHistory.length === 0}
              onClick={handlePublishSet}>
              {publishing ? "Publishing..." : "Publish Set"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
