import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { API_BASE } from "../config";
import { getAccessToken } from "../auth/authClient";
import { clearLibraryCache } from "../lib/enrichment";
import { useToast } from "../components/Toast";
import { useTaskCenterAPI } from "../lib/TaskCenterContext";
import BetaNote from "../components/BetaNote";
import type { CSSCustomProperties } from "../types/css";
import appleMusicLogo from "../assets/logos/apple-music.svg";
import spotifyLogo from "../assets/logos/spotify.svg";
import soundcloudLogo from "../assets/logos/soundcloud.svg";
import tidalLogo from "../assets/logos/tidal.svg";
import deezerLogo from "../assets/logos/deezer.svg";
import musicbrainzLogo from "../assets/logos/musicbrainz.svg";
import beatportLogo from "../assets/logos/beatport.svg";
import beatsourceLogo from "../assets/logos/beatsource.svg";
import "./StoresPanel.css";

const hexToRgb = (hex: string) => {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `${r},${g},${b}`;
};

// ── Types ─────────────────────────────────────────────────────
interface Profile { display_name: string; avatar_url?: string; plan?: string; followers?: number; }
interface OAuthStatus { connected: boolean; profile?: Profile; }
interface AllStatus { spotify: OAuthStatus; soundcloud: OAuthStatus; tidal: OAuthStatus; apple: OAuthStatus; [key: string]: OAuthStatus; }

interface TrackResult {
  source: string; title: string; artist: string; album: string; genre: string;
  year: number | null; duration_ms: number | null; artwork_url: string;
  store_url: string; preview_url: string; track_number: number | null;
  isrc: string | null; label: string | null; bpm: number | null; key: string | null;
  popularity: number | null; spotify_id?: string;
  energy?: number; danceability?: number; valence?: number; _score?: number;
}

interface DiffField {
  field: string; current: string|number|null; suggested: string|number|null;
  changed: boolean; confidence: number; apply: boolean;
}
interface AnalysisResult {
  track_id: number; track_title: string; track_artist: string;
  track_file_path?: string;
  track_source?: string; // "rekordbox" | "serato" | "both" — which source DB(s) this track belongs to
  best_match: TrackResult | null; best_score: number; diff: DiffField[];
  service_counts: Record<string,number>; top_results: TrackResult[];
}

interface FingerprintInfoState {
  matched_title: string | null;
  matched_artist: string | null;
  confidence: number;
  is_derivative: boolean;
  derivative_reason: string;
}

interface LibraryTrack {
  title: string; artist: string; file_path: string; source: string;
  [key: string]: unknown;
}

const API = API_BASE;

/** Build headers with optional auth token. */
async function authHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...extra };
  const token = await getAccessToken();
  if (token) headers["Authorization"] = `Bearer ${token}`;
  return headers;
}

const PLATFORMS = [
  { id: "beatport",    label: "Beatport",     color: "#01FF95", hasApi: true, alwaysOn: false },
  { id: "beatsource",  label: "BeatSource",   color: "#FF6B35", hasApi: false, alwaysOn: false },
  { id: "apple",       label: "Apple Music",  color: "#FC3C44", hasApi: true,  alwaysOn: true  },
  { id: "spotify",     label: "Spotify",      color: "#1DB954", hasApi: true,  alwaysOn: false },
  { id: "soundcloud",  label: "SoundCloud",   color: "#FF5500", hasApi: true,  alwaysOn: false },
  { id: "tidal",       label: "TIDAL",        color: "#00FFFF", hasApi: true,  alwaysOn: false },
  { id: "deezer",      label: "Deezer",       color: "#A238FF", hasApi: true,  alwaysOn: true  },
  { id: "musicbrainz", label: "MusicBrainz",  color: "#BA478F", hasApi: true,  alwaysOn: true  },
];

const FIELD_LABELS: Record<string,string> = {
  title:"Title", artist:"Artist", album:"Album", genre:"Genre",
  year:"Year", label:"Label", bpm:"BPM", key:"Key",
};

const PLATFORM_DESCS: Record<string,string> = {
  spotify:     "Spotify has the deepest catalog worldwide. Connecting gives you live search, audio features (BPM, key, energy), and cross-analysis.",
  soundcloud:  "SoundCloud is essential for DJ culture — underground tracks, unreleased edits, and exclusive uploads not found anywhere else.",
  tidal:       "TIDAL provides lossless audio and is one of the few services that returns BPM and musical key natively. Connect to search and access your library.",
  deezer:      "Deezer has a massive global catalog with 90M+ tracks. Great for track matching and metadata enrichment.",
  musicbrainz: "MusicBrainz is an open music encyclopedia — community-maintained metadata, ISRCs, labels, and release info.",
  beatport:    "Beatport is the DJ store of record. Opening Beatport from here searches their full catalog in your default browser.",
  beatsource:  "BeatSource is Beatport's open-format platform covering hip-hop, pop, latin, and more — perfect for open-format DJs.",
};

// ── Icons ─────────────────────────────────────────────────────
const SearchIcon   = () => <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><circle cx="5.5" cy="5.5" r="4" stroke="currentColor" strokeWidth="1.3"/><path d="M9 9 L11.5 11.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>;
const ExternalIcon = () => <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M5.5 1 L9 1 L9 4.5 M9 1 L4.5 5.5 M2 3.5 L2 8 L6.5 8 L6.5 5.5" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round"/></svg>;
const SparkIcon    = () => <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M6 1 L7 5 L11 6 L7 7 L6 11 L5 7 L1 6 L5 5 Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" fill="none"/></svg>;
const CheckIcon    = () => <svg width="11" height="11" viewBox="0 0 11 11" fill="none"><path d="M2.5 5.5 L4.5 7.5 L8.5 3.5" stroke="var(--green)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>;

// ── Service logos — official brand assets ──
const logoMap: Record<string, string> = {
  apple: appleMusicLogo,
  spotify: spotifyLogo,
  soundcloud: soundcloudLogo,
  tidal: tidalLogo,
  deezer: deezerLogo,
  musicbrainz: musicbrainzLogo,
  beatport: beatportLogo,
  beatsource: beatsourceLogo,
};

// Logos that are white/transparent marks and need a dark background
const needsBg: Record<string, string> = { tidal: "#000", soundcloud: "#FF5500", beatport: "#01FF95", beatsource: "#000" };

function ServiceLogo({ id, size = 40 }: { id: string; size?: number }) {
  const src = logoMap[id];
  if (src) {
    const bg = needsBg[id];
    const r = size * 0.22;
    const pad = bg ? size * 0.15 : 0;
    return (
      <div style={{
        width: size, height: size, borderRadius: r, background: bg || "transparent",
        display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
      }}>
        <img src={src} width={size - pad * 2} height={size - pad * 2} alt={`${id} logo`} style={{ objectFit: "contain" }} />
      </div>
    );
  }
  // Fallback for logos not yet added (Beatport)
  const p = PLATFORMS.find(x => x.id === id);
  return (
    <div style={{
      width: size, height: size, borderRadius: size * 0.22,
      background: p?.color ? `${p.color}22` : "#333",
      border: `1.5px solid ${p?.color || "#555"}`,
      display: "flex", alignItems: "center", justifyContent: "center",
      color: p?.color || "#fff", fontSize: size * 0.35, fontWeight: 700, letterSpacing: -0.5,
    }}>
      {(p?.label || "?")[0]}
    </div>
  );
}

function HeroLogo({ id, color }: { id: string; color: string }) {
  return (
    <div className="stores-hero" style={{ "--svc-color": color, "--svc-color-rgb": hexToRgb(color) } as CSSCustomProperties}>
      <div className="stores-hero-glow" />
      <div className="stores-hero-ring" />
      <div className="stores-hero-disc">
        <ServiceLogo id={id} size={56} />
      </div>
    </div>
  );
}



function formatDuration(ms: number | null) {
  if (!ms) return "";
  const s = Math.round(ms / 1000);
  return `${Math.floor(s/60)}:${String(s%60).padStart(2,"0")}`;
}

function SourceBadge({ source }: { source: string }) {
  const p = PLATFORMS.find(x => x.id === source);
  return <span className="stores-source-badge" style={{ borderColor: p?.color, color: p?.color }}>{p?.label || source}</span>;
}

// ── Connect card (shown when not connected) ───────────────────
function ConnectCard({ provider, onConnect }: { provider: typeof PLATFORMS[0]; onConnect: () => void }) {
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  async function handleConnect() {
    setConnecting(true);
    setConnectError(null);
    try {
      await onConnect(); // Parent handles API call + openUrl
    } catch (err: unknown) {
      if (import.meta.env.DEV) console.error("Connect failed:", err);
      setConnectError(err instanceof Error ? err.message : "Could not connect. Is the backend running?");
    } finally {
      setConnecting(false);
    }
  }

  return (
    <div className="stores-connect-card">
      <HeroLogo id={provider.id} color={provider.color} />
      <div className="stores-connect-body">
        <div className="stores-connect-title">Connect your {provider.label} account</div>
        <div className="stores-connect-desc">{PLATFORM_DESCS[provider.id]}</div>
        <div className="stores-connect-steps">
          <div className="stores-connect-step"><span className="stores-step-num">1</span> Click Connect below</div>
          <div className="stores-connect-step"><span className="stores-step-num">2</span> Approve in {provider.label}</div>
          <div className="stores-connect-step"><span className="stores-step-num">3</span> Return here — you're in</div>
        </div>
      </div>
      <button
        className="stores-connect-btn"
        style={{ "--conn-color": provider.color } as CSSCustomProperties}
        onClick={handleConnect}
        disabled={connecting}
      >
        {connecting
          ? <><div className="stores-spinner" /> Opening {provider.label}…</>
          : <>Connect {provider.label}</>}
      </button>
      <div className="stores-connect-note">
        You'll be asked to approve once. Cadence never sees your password.
      </div>
      {connectError && (
        <div className="stores-connect-error">{connectError}</div>
      )}
    </div>
  );
}

// ── Connected account header ───────────────────────────────────
function ConnectedHeader({ provider, status, onDisconnect }: {
  provider: typeof PLATFORMS[0];
  status: OAuthStatus;
  onDisconnect: () => void;
}) {
  return (
    <div className="stores-conn-header">
      {status.profile?.avatar_url
        ? <img src={status.profile.avatar_url} className="stores-conn-avatar" alt={`${provider.label} profile`} />
        : <div className="stores-conn-avatar-placeholder">
            <ServiceLogo id={provider.id} size={36} />
          </div>}
      <div className="stores-conn-info">
        <div className="stores-conn-name">{status.profile?.display_name || "Connected"}</div>
        <div className="stores-conn-meta">
          <div className="stores-conn-logo-sm"><ServiceLogo id={provider.id} size={16}/></div>
          <span className="stores-conn-name-sm" style={{ color: provider.color }}>{provider.label}</span>
          {status.profile?.plan === "premium" && <span className="stores-conn-plan">Premium</span>}
          {status.profile?.followers !== undefined && status.profile.followers > 0 && (
            <span className="stores-conn-followers">{status.profile.followers.toLocaleString()} followers</span>
          )}
        </div>
      </div>
      <button className="stores-disconnect-btn" onClick={onDisconnect}>Disconnect</button>
    </div>
  );
}

// ── Result row ────────────────────────────────────────────────
function ResultRow({ result }: {
  result: TrackResult;
}) {
  return (
    <div className="stores-result-row">
      {result.artwork_url
        ? <img className="stores-artwork" src={result.artwork_url} alt="Track artwork" loading="lazy"/>
        : <div className="stores-artwork-placeholder"/>}
      <div className="stores-result-meta">
        <div className="stores-result-title">{result.title}</div>
        <div className="stores-result-artist">{result.artist}</div>
        <div className="stores-result-detail">
          {result.album    && <span>{result.album}</span>}
          {result.genre    && <><span className="stores-sep">·</span><span>{result.genre}</span></>}
          {result.year     && <><span className="stores-sep">·</span><span>{result.year}</span></>}
          {result.duration_ms && <><span className="stores-sep">·</span><span>{formatDuration(result.duration_ms)}</span></>}
          {result.bpm      && <><span className="stores-sep">·</span><span>{result.bpm} BPM</span></>}
          {result.key      && <><span className="stores-sep">·</span><span>{result.key}</span></>}
        </div>
      </div>
      <div className="stores-result-actions">
        <SourceBadge source={result.source} />
        {result.preview_url && (
          <audio controls src={result.preview_url} className="stores-preview-audio" title="Preview"/>
        )}
        {result.store_url && (
          <a className="stores-open-link" href={result.store_url} target="_blank" rel="noreferrer">
            <ExternalIcon /> Open
          </a>
        )}
      </div>
    </div>
  );
}

// ── Cross-Analyze panel ────────────────────────────────────────
function CrossAnalysisPanel({ prefillTitle, prefillArtist, prefillFilePath }: {
  prefillTitle?: string;
  prefillArtist?: string;
  prefillFilePath?: string;
}) {
  const [titleInput,  setTitleInput]  = useState(prefillTitle || "");
  const [artistInput, setArtistInput] = useState(prefillArtist || "");
  const prefillConsumed = useRef(false);
  const [analyzing,   setAnalyzing]   = useState(false);
  const [analysis,    setAnalysis]    = useState<AnalysisResult | null>(null);
  const [applyResult, setApplyResult] = useState<{ file: boolean; rekordbox?: boolean | string; serato?: boolean | string } | null>(null);
  const [fingerprintInfo, setFingerprintInfo] = useState<FingerprintInfoState | null>(null);
  const [fieldFlags,  setFieldFlags]  = useState<Record<string,boolean>>({});
  const [error,       setError]       = useState<string|null>(null);
  const activity = useTaskCenterAPI();

  // Auto-analyze when pre-filled from Health bridge (runs once)
  useEffect(() => {
    if (prefillConsumed.current) return;
    if (prefillTitle && prefillArtist) {
      prefillConsumed.current = true;
      // Small delay so the component is fully mounted
      const t = setTimeout(() => handleAnalyze(), 200);
      return () => clearTimeout(t);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleAnalyze() {
    let title = titleInput.trim();
    let artist = artistInput.trim();
    setAnalyzing(true); setAnalysis(null); setError(null); setApplyResult(null);
    setFingerprintInfo(null);
    try {
      // Look up local track to get current metadata + file path + source
      let currentMetadata: Record<string, string|number|null> = {};
      let filePath: string | undefined = prefillFilePath || undefined;
      let trackSource: string | undefined;
      try {
        const allTracks = await invoke<LibraryTrack[]>("list_library_tracks");
        const normPath = (p: string) => p.replace(/\\/g, "/").toLowerCase();
        const match = prefillFilePath
          ? allTracks.find(t => normPath(t.file_path) === normPath(prefillFilePath))
            || allTracks.find(t => t.title.toLowerCase() === title.toLowerCase() && t.artist.toLowerCase() === artist.toLowerCase())
          : allTracks.find(t =>
          t.title.toLowerCase() === title.toLowerCase() &&
          t.artist.toLowerCase() === artist.toLowerCase()
        );
        if (match) {
          filePath = match.file_path;
          trackSource = match.source;
          currentMetadata = {
            title: match.title, artist: match.artist,
            album: (match.album as string) ?? null,
            genre: (match.genre as string) ?? null,
            year: (match.year as number) ?? null,
            bpm: (match.bpm as string) ?? null,
            key: (match.key as string) ?? null,
            label: (match.label as string) ?? null,
          };
        }
      } catch { /* library lookup is best-effort */ }

      // If title or artist are empty, try audio fingerprinting to identify the track
      if ((!title || !artist) && filePath) {
        try {
          const acoustid = await invoke<{
            mbid: string | null; matched_title: string | null; matched_artist: string | null;
            matched_duration_secs: number | null; confidence: number;
            cached: boolean; is_derivative: boolean; derivative_reason: string;
          }>("lookup_acoustid", { filePath });

          if (acoustid.matched_title || acoustid.matched_artist) {
            const info: FingerprintInfoState = {
              matched_title: acoustid.matched_title,
              matched_artist: acoustid.matched_artist,
              confidence: acoustid.confidence,
              is_derivative: acoustid.is_derivative,
              derivative_reason: acoustid.derivative_reason,
            };
            setFingerprintInfo(info);

            // Use fingerprint result as search terms (candidate, not truth)
            if (!title && acoustid.matched_title) title = acoustid.matched_title;
            if (!artist && acoustid.matched_artist) artist = acoustid.matched_artist;
            // Update inputs so user sees what we're searching for
            if (acoustid.matched_title) setTitleInput(acoustid.matched_title);
            if (acoustid.matched_artist) setArtistInput(acoustid.matched_artist);
          }
        } catch (fpErr) {
          // Fingerprint failed — that's OK, just means we can't identify the track
          const msg = fpErr instanceof Error ? fpErr.message : String(fpErr);
          if (msg.includes("API key")) {
            setError("Audio fingerprinting requires an AcoustID API key. " + msg);
            setAnalyzing(false);
            return;
          }
          // Otherwise continue with whatever title/artist we have
        }
      }

      if (!title || !artist) {
        setError("Cannot identify track — title and artist are both missing and audio fingerprinting did not return a match.");
        setAnalyzing(false);
        return;
      }

      const hdrs = await authHeaders({ "Content-Type": "application/json" });
      const res = await fetch(`${API}/metadata/analyze`, {
        method: "POST", headers: hdrs,
        body: JSON.stringify({ title, artist, currentMetadata }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setError(errData.error || `HTTP ${res.status}`);
        setAnalyzing(false);
        return;
      }
      const data: AnalysisResult = await res.json();
      if ("error" in (data as unknown as Record<string, unknown>)) {
        setError((data as unknown as Record<string, unknown>).error as string);
      } else {
        if (filePath) data.track_file_path = filePath;
        if (trackSource) data.track_source = trackSource;
        setAnalysis(data);
        const flags: Record<string,boolean> = {};
        data.diff.forEach(d => { flags[d.field] = d.apply; });
        setFieldFlags(flags);
      }
    } catch { setError("Could not reach Cadence servers."); }
    setAnalyzing(false);
  }

  async function handleApplySelected() {
    if (!analysis) return;
    const payload: Record<string,string|number> = {};
    analysis.diff.forEach(d => {
      if (fieldFlags[d.field] && d.suggested !== null) payload[d.field] = d.suggested;
    });
    if (!Object.keys(payload).length) return;

    const filePath = analysis.track_file_path;
    if (!filePath) {
      setError("No local file path found for this track. Cannot write tags.");
      return;
    }

    setApplyResult(null);
    setError(null);

    try {
      const tagEdits: Record<string, string> = {};
      for (const [k, v] of Object.entries(payload)) {
        tagEdits[k] = String(v);
      }

      const res = await invoke<{ succeeded: number; failed: string[]; errors: string[] }>(
        "batch_write_tags", { request: { file_paths: [filePath], ...tagEdits } }
      );

      if (res.succeeded > 0) {
        const result: { file: boolean; rekordbox?: boolean | string; serato?: boolean | string } = { file: true };
        const source = analysis.track_source || "";
        const publishRequest = { file_paths: [filePath], ...tagEdits };
        const targetsLabel =
          source === "both" ? "rekordbox + Serato"
          : source === "rekordbox" ? "rekordbox"
          : source === "serato" ? "Serato"
          : "library";
        const taskId = activity.addTask(
          "tag-write",
          `Writing tags to ${targetsLabel} — ${analysis.track_title || filePath.split("/").pop() || filePath}`
        );
        let seratoFailed = false;
        let rbFailed = false;
        const errorNotes: string[] = [];

        if (source === "serato" || source === "both") {
          try {
            const sr = await invoke<{ updated: number; errors: string[] }>(
              "publish_tags_to_serato", { request: publishRequest }
            );
            if (sr.errors.length > 0) {
              result.serato = sr.errors[0];
              seratoFailed = true;
              errorNotes.push(`Serato: ${sr.errors[0]}`);
            } else if (sr.updated === 0) {
              result.serato = "not found in Serato database";
              seratoFailed = true;
              errorNotes.push("Serato: track not found in database");
            } else {
              result.serato = true;
            }
          } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            result.serato = msg;
            seratoFailed = true;
            errorNotes.push(`Serato: ${msg}`);
          }
        }

        if (source === "rekordbox" || source === "both") {
          try {
            const rb = await invoke<{ updated: number; errors: string[] }>(
              "publish_tags_to_rekordbox", { request: publishRequest }
            );
            if (rb.errors.length > 0) {
              result.rekordbox = rb.errors[0];
              rbFailed = true;
              errorNotes.push(`rekordbox: ${rb.errors[0]}`);
            } else if (rb.updated === 0) {
              result.rekordbox = "not found in rekordbox library";
              rbFailed = true;
              errorNotes.push("rekordbox: track not found in library");
            } else {
              result.rekordbox = true;
            }
          } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            result.rekordbox = msg;
            rbFailed = true;
            errorNotes.push(`rekordbox: ${msg}`);
          }
        }

        if (seratoFailed || rbFailed) {
          activity.markFailed(taskId, errorNotes.join(" · "));
        } else {
          activity.markCompleted(taskId);
        }

        setApplyResult(result);
      } else if (res.errors.length > 0) {
        setError(`Tag write failed: ${res.errors[0]}`);
      } else if (res.failed.length > 0) {
        setError(`Failed to write tags to: ${res.failed[0]}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to write tags to file.");
    }
  }

  const changedFields  = analysis?.diff.filter(d => d.changed) ?? [];
  const selectedCount  = changedFields.filter(d => fieldFlags[d.field]).length;

  return (
    <div className="stores-analyze-panel">
      <div className="stores-analyze-intro">
        <SparkIcon />
        <span>
          Enter a track&apos;s title and artist to cross-check metadata across all connected services.
        </span>
      </div>
      <div className="stores-analyze-search">
        <input className="stores-analyze-input" type="text" placeholder="Title"
          value={titleInput} onChange={e => setTitleInput(e.target.value)}
          onKeyDown={e => e.key === "Enter" && handleAnalyze()}/>
        <input className="stores-analyze-input" type="text" placeholder="Artist"
          value={artistInput} onChange={e => setArtistInput(e.target.value)}
          onKeyDown={e => e.key === "Enter" && handleAnalyze()}/>
        <button className="stores-analyze-btn" onClick={handleAnalyze}
          disabled={((!titleInput.trim() || !artistInput.trim()) && !prefillFilePath) || analyzing}>
          {analyzing ? <div className="stores-spinner"/> : (!titleInput.trim() || !artistInput.trim()) && prefillFilePath ? "Identify" : "Analyze"}
        </button>
      </div>
      {error && <div className="stores-analyze-error">{error}</div>}
      {fingerprintInfo && (
        <div className={`stores-fingerprint-info ${fingerprintInfo.is_derivative ? "stores-fingerprint-derivative" : ""}`}>
          <div className="stores-fingerprint-label">
            {fingerprintInfo.is_derivative ? "Possible original/reference track" : "Identified via audio fingerprint"}
          </div>
          <div className="stores-fingerprint-match">
            {fingerprintInfo.matched_title && <span className="stores-fingerprint-title">{fingerprintInfo.matched_title}</span>}
            {fingerprintInfo.matched_artist && <span className="stores-fingerprint-artist"> — {fingerprintInfo.matched_artist}</span>}
          </div>
          <div className="stores-fingerprint-meta">
            Confidence: {Math.round(fingerprintInfo.confidence * 100)}%
            {fingerprintInfo.is_derivative && (
              <span className="stores-fingerprint-warn"> · {fingerprintInfo.derivative_reason}</span>
            )}
          </div>
          {fingerprintInfo.is_derivative && (
            <div className="stores-fingerprint-note">
              This may be an edit, remix, or derivative version. Results are reference only — review carefully before applying.
            </div>
          )}
        </div>
      )}
      {analysis && (
        <div className="stores-analyze-results">
          <div className="stores-analyze-head">
            <div className="stores-analyze-track">
              {analysis.best_match?.artwork_url && (
                <img src={analysis.best_match.artwork_url} alt="Match artwork" className="stores-analyze-art"/>
              )}
              <div>
                <div className="stores-analyze-track-title">{analysis.track_title}</div>
                <div className="stores-analyze-track-artist">{analysis.track_artist}</div>
              </div>
            </div>
            <div className="stores-analyze-score-wrap">
              <div className={`stores-analyze-score ${analysis.best_score>=80?"high":analysis.best_score>=50?"mid":"low"}`}>
                {analysis.best_score}%
              </div>
              <div className="stores-analyze-score-label">match confidence</div>
            </div>
          </div>
          <div className="stores-analyze-services">
            {Object.entries(analysis.service_counts).map(([s,n]) => (
              <span key={s} className="stores-service-chip">
                <span className="stores-service-dot" style={{ background: PLATFORMS.find(p=>p.id===s)?.color }}/>
                {n} from {PLATFORMS.find(p=>p.id===s)?.label||s}
              </span>
            ))}
          </div>
          {changedFields.length > 0 ? (
            <>
              <div className="stores-diff-label">{changedFields.length} field{changedFields.length!==1?"s":""} can be updated</div>
              <div className="stores-diff-table">
                {analysis.diff.map(d => (
                  <div key={d.field} className={`stores-diff-row ${d.changed?"changed":"same"}`}>
                    <div className="stores-diff-field">{FIELD_LABELS[d.field]||d.field}</div>
                    <div className="stores-diff-current">{d.current!==null?String(d.current):<span className="stores-diff-empty">empty</span>}</div>
                    {d.changed ? (
                      <>
                        <div className="stores-diff-arrow">→</div>
                        <div className="stores-diff-suggested">{String(d.suggested)}</div>
                        <div className="stores-diff-confidence">{d.confidence}%</div>
                        <label className="stores-diff-toggle">
                          <input type="checkbox" checked={!!fieldFlags[d.field]}
                            onChange={e => setFieldFlags(p=>({...p,[d.field]:e.target.checked}))}/>
                          <span className="stores-diff-toggle-track"/>
                        </label>
                      </>
                    ) : (
                      <div className="stores-diff-same-badge">✓ Same</div>
                    )}
                  </div>
                ))}
              </div>
              <div className="stores-diff-actions">
                <button className="stores-apply-selected-btn" disabled={selectedCount===0} onClick={handleApplySelected}>
                  Apply {selectedCount} Selected Field{selectedCount!==1?"s":""}
                </button>
                {applyResult && (
                  <div className="stores-apply-result">
                    <div className="stores-apply-result-row stores-apply-result-ok">
                      <CheckIcon /> File tags updated
                    </div>
                    {applyResult.rekordbox === true && (
                      <div className="stores-apply-result-row stores-apply-result-ok">
                        <CheckIcon /> rekordbox updated
                      </div>
                    )}
                    {typeof applyResult.rekordbox === "string" && (
                      <div className="stores-apply-result-row stores-apply-result-warn">
                        <span className="stores-apply-result-warn-icon">!</span> rekordbox: {applyResult.rekordbox}
                      </div>
                    )}
                    {applyResult.serato === true && (
                      <div className="stores-apply-result-row stores-apply-result-ok">
                        <CheckIcon /> Serato updated
                      </div>
                    )}
                    {typeof applyResult.serato === "string" && (
                      <div className="stores-apply-result-row stores-apply-result-warn">
                        <span className="stores-apply-result-warn-icon">!</span> Serato: {applyResult.serato}
                      </div>
                    )}
                    {applyResult.rekordbox === undefined && applyResult.serato === undefined && (
                      <div className="stores-apply-result-row stores-apply-result-note">
                        Track not in a library database — file tags only
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="stores-diff-clean"><CheckIcon/> Metadata looks complete — no changes suggested</div>
          )}
          {analysis.best_match?.energy !== undefined && (
            <div className="stores-spotify-extras">
              <div className="stores-extras-label">Spotify Audio Analysis</div>
              <div className="stores-extras-row">
                {[
                  {label:"Energy",       value:analysis.best_match.energy},
                  {label:"Danceability", value:analysis.best_match.danceability},
                  {label:"Mood",         value:analysis.best_match.valence},
                ].map(({label,value}) => value!=null?(
                  <div key={label} className="stores-extras-pill">
                    <div className="stores-extras-bar"><div className="stores-extras-fill" style={{width:`${value}%`}}/></div>
                    <div className="stores-extras-pill-label">{label}</div>
                    <div className="stores-extras-pill-val">{value}%</div>
                  </div>
                ):null)}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Beatport section — in-app login + search ──────────────────
function BeatportSection({ connected, query, loading, results, searchError, onRefreshStatus, onSearch }: {
  connected: boolean;
  query: string;
  loading: boolean;
  results: TrackResult[];
  searchError: string | null;
  onRefreshStatus: () => void;
  onSearch?: (q: string) => void;
}) {
  const toast = useToast();
  const [bpUser, setBpUser] = useState("");
  const [bpPass, setBpPass] = useState("");
  const [bpLogging, setBpLogging] = useState(false);
  const [bpError, setBpError] = useState<string | null>(null);

  async function handleBeatportLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!bpUser.trim() || !bpPass) return;
    setBpLogging(true); setBpError(null);
    try {
      await invoke("beatport_login", { username: bpUser.trim(), password: bpPass });
      onRefreshStatus();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setBpError(msg.includes("login failed") ? "Invalid username or password" : msg);
    } finally {
      setBpPass(""); // always clear password from memory — success or failure
      setBpLogging(false);
    }
  }

  async function handleBeatportDisconnect() {
    try {
      await invoke("beatport_disconnect");
      onRefreshStatus();
    } catch (e) {
      toast.error("Disconnect failed", e instanceof Error ? e.message : String(e));
    }
  }

  if (!connected) {
    return (
      <div className="stores-external">
        <HeroLogo id="beatport" color="#01FF95" />
        <div className="stores-ext-name" style={{ color: "#01FF95" }}>Beatport</div>
        <div className="stores-ext-desc">
          Sign in with your Beatport account to search their full catalog and pull BPM, key, genre, label, and more.
        </div>
        <form className="stores-bp-login" onSubmit={handleBeatportLogin}>
          <input
            className="stores-bp-input" type="text" value={bpUser}
            onChange={e => setBpUser(e.target.value)}
            placeholder="Beatport username" autoComplete="username" spellCheck={false}
          />
          <input
            className="stores-bp-input" type="password" value={bpPass}
            onChange={e => setBpPass(e.target.value)}
            placeholder="Password" autoComplete="current-password"
          />
          {bpError && <div className="stores-bp-error">{bpError}</div>}
          <button className="stores-bp-btn" type="submit" disabled={bpLogging || !bpUser.trim() || !bpPass}>
            {bpLogging ? "Signing in…" : "Sign in to Beatport"}
          </button>
        </form>
      </div>
    );
  }

  // Connected — show search results
  return (
    <div className="stores-apple">
      <div className="stores-connected-bar">
        <span className="stores-connected-dot" style={{ background: "#01FF95" }} />
        <span className="stores-connected-label">Beatport connected</span>
        <button className="stores-disconnect-btn" onClick={handleBeatportDisconnect}>Disconnect</button>
      </div>
      {!query && !loading && (
        <div className="stores-empty-state">
          <HeroLogo id="beatport" color="#01FF95" />
          <div className="stores-empty-label">Search Beatport</div>
          <div className="stores-empty-sub">Search the DJ store of record — BPM, key, genre, label, ISRC, and more.</div>
          {onSearch && (
            <div className="stores-suggest">
              {["Tech House", "Melodic House", "Afro House", "Minimal / Deep Tech", "Drum & Bass", "Trance"].map(g => (
                <button key={g} className="stores-suggest-btn" onClick={() => onSearch(g)}>{g}</button>
              ))}
            </div>
          )}
        </div>
      )}
      {loading && <div className="stores-loading"><div className="stores-spinner-lg"/><div className="stores-loading-label">Searching Beatport…</div></div>}
      {!loading && query && results.length === 0 && (
        <div className="stores-empty-state">
          {searchError
            ? <div className="stores-search-error">{searchError}</div>
            : <div className="stores-empty-label">No results for &ldquo;{query}&rdquo;</div>}
        </div>
      )}
      {results.length > 0 && !loading && (
        <div className="stores-results">
          {results.map((r, i) => (
            <ResultRow key={r.store_url || `beatport-${r.title}-${r.artist}-${i}`} result={r} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────
export default function StoresPanel({ prefillTitle, prefillArtist, prefillFilePath, onPrefillConsumed, healthReturnView, onReturnToHealth }: {
  prefillTitle?: string;
  prefillArtist?: string;
  prefillFilePath?: string;
  onPrefillConsumed?: () => void;
  healthReturnView?: string | null;
  onReturnToHealth?: () => void;
} = {}) {
  const toast = useToast();
  // Auto-switch to analyze tab when pre-fill data arrives from Health bridge
  const [tab,        setTab]       = useState(prefillTitle ? "analyze" : "beatport");
  // Clear pending enrich state in AppShell once we've consumed it
  useEffect(() => {
    if (prefillTitle && onPrefillConsumed) {
      onPrefillConsumed();
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Clear library cache on unmount to prevent stale data for single-track enrichment
  useEffect(() => {
    return () => { clearLibraryCache(); };
  }, []);

  const [query,      setQuery]     = useState("");
  const [loading,    setLoading]   = useState(false);
  const [results,    setResults]   = useState<TrackResult[]>([]);
  const [authStatus, setAuthStatus]= useState<AllStatus>({
    spotify:    { connected: false },
    soundcloud: { connected: false },
    tidal:      { connected: false },
    apple:      { connected: true  },
  });
  // Track which services we're currently polling for (waiting for user to approve in browser)
  const [polling,    setPolling]   = useState<Record<string,boolean>>({});
  const pollTimers                  = useRef<Record<string,ReturnType<typeof setInterval>>>({});
  const loadStatusTimer             = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingOAuthStates          = useRef<Record<string, string>>({});

  // Load OAuth status on mount + listen for OAuth deep-link callbacks
  useEffect(() => {
    loadStatus();

    // Tauri fires "deep-link-oauth" when macOS delivers cadence://oauth/callback?code=...
    let aborted = false;
    let unlisten: (() => void) | null = null;
    listen<string>("deep-link-oauth", async (event) => {
      if (aborted) return;
      const url = event.payload;
      // Parse cadence://oauth/spotify/callback?code=...&state=...
      //      or cadence://oauth/soundcloud/callback?code=...&state=...
      try {
        // Custom schemes need a fake base for URL parsing
        const normalized = url.replace("cadence://", "https://cadence.app/");
        const parsed     = new URL(normalized);
        const parts      = parsed.pathname.split("/").filter(Boolean);
        // parts = ["oauth", "spotify", "callback"]
        const provider   = parts[1] as string;
        const code       = parsed.searchParams.get("code") || "";
        const state      = parsed.searchParams.get("state") || "";
        const error      = parsed.searchParams.get("error") || "";

        if (error) {
          if (import.meta.env.DEV) console.error("OAuth error from provider:", error);
          setPolling(p => ({ ...p, [provider]: false }));
          return;
        }
        if (!code || !state || !provider) return;

        // Validate state matches what we sent (CSRF protection)
        const expectedState = pendingOAuthStates.current[provider];
        if (expectedState && state !== expectedState) {
          if (import.meta.env.DEV) console.warn("[stores] OAuth state mismatch — possible CSRF, ignoring");
          setPolling(p => ({ ...p, [provider]: false }));
          return;
        }
        delete pendingOAuthStates.current[provider];

        // POST to backend to exchange the code for tokens
        const hdrs = await authHeaders({ "Content-Type": "application/json" });
        const res  = await fetch(`${API}/oauth/exchange`, {
          method:  "POST",
          headers: hdrs,
          body:    JSON.stringify({ provider, code, state }),
        });
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          const errMsg = errBody.error || `Connection failed (HTTP ${res.status})`;
          if (import.meta.env.DEV) console.error("Token exchange HTTP error:", res.status, errBody);
          setPolling(p => ({ ...p, [provider]: false }));
          setSearchError(errMsg);
          return;
        }
        const data = await res.json();

        if (data.ok) {
          setPolling(p => ({ ...p, [provider]: false }));
          setSearchError(null);
          // Refresh status to get profile info
          const statusRes = await fetch(`${API}/oauth/${provider}/status`, { headers: await authHeaders() });
          if (statusRes.ok) {
            const status = await statusRes.json();
            setAuthStatus(prev => ({ ...prev, [provider]: status }));
          }
        } else {
          const errMsg = data.error || "Token exchange failed. Please try again.";
          if (import.meta.env.DEV) console.error("Token exchange failed:", data.error);
          setPolling(p => ({ ...p, [provider]: false }));
          setSearchError(errMsg);
        }
      } catch (err) {
        if (import.meta.env.DEV) console.error("Deep-link parse error:", err);
      }
    }).then(fn => { if (aborted) fn(); else unlisten = fn; });

    return () => {
      aborted = true;
      Object.values(pollTimers.current).forEach(clearInterval);
      if (loadStatusTimer.current) clearTimeout(loadStatusTimer.current);
      if (unlisten) unlisten();
    };
  }, []);

  async function loadStatus(retryCount = 0) {
    try {
      const hdrs = await authHeaders();
      const res  = await fetch(`${API}/oauth/status`, { headers: hdrs });
      const data = await res.json();
      // Also check Beatport status via local Tauri command (token in keychain)
      try {
        const bpStatus = await invoke<{ connected: boolean }>("beatport_status");
        data.beatport = { connected: bpStatus.connected };
      } catch { data.beatport = { connected: false }; }
      setAuthStatus(data);
      // If no auth token was available, retry once after a short delay
      // to allow background token refresh to complete
      if (!hdrs["Authorization"] && retryCount < 1) {
        loadStatusTimer.current = setTimeout(() => loadStatus(retryCount + 1), 2000);
      }
    } catch (e) { if (import.meta.env.DEV) console.error("[stores] loadStatus failed:", e); toast.error("Could not load service status"); }
  }

  async function startPolling(provider: string) {
    // Clear any existing poll for this provider
    if (pollTimers.current[provider]) clearInterval(pollTimers.current[provider]);
    setPolling(p => ({ ...p, [provider]: true }));
    let attempts = 0;
    const id = setInterval(async () => {
      attempts++;
      // Auto-cancel after 2 minutes — user probably closed the browser tab
      if (attempts > 120) {
        clearInterval(id);
        setPolling(p => ({ ...p, [provider]: false }));
        return;
      }
      try {
        const res  = await fetch(`${API}/oauth/${provider}/status`, { headers: await authHeaders() });
        const data: OAuthStatus = await res.json();
        if (data.connected) {
          clearInterval(id);
          setPolling(p => ({ ...p, [provider]: false }));
          setAuthStatus(prev => ({ ...prev, [provider]: data }));
        }
      } catch (e) { if (import.meta.env.DEV) console.error("[stores] OAuth poll failed:", e); }
    }, 1000);
    pollTimers.current[provider] = id;
  }

  async function handleConnect(provider: string) {
    try {
      const devParam = import.meta.env.DEV ? "?dev=1" : "";
      const res  = await fetch(`${API}/oauth/${provider}/start${devParam}`);
      const data = await res.json();
      if (data.error) {
        const msg = data.error.includes("not configured")
          ? `${PLATFORMS.find(p=>p.id===provider)?.label} is not available yet.`
          : data.error;
        throw new Error(msg);
      }
      if (data.url) {
        // Store the state from the URL for local validation on callback
        try {
          const oauthUrl = new URL(data.url);
          const stateParam = oauthUrl.searchParams.get("state");
          if (stateParam) pendingOAuthStates.current[provider] = stateParam;
        } catch { /* URL parse failure is non-fatal */ }
        setPolling(p => ({ ...p, [provider]: true }));
        await openUrl(data.url);
        startPolling(provider);
      }
    } catch (err) {
      setPolling(p => ({ ...p, [provider]: false }));
      throw err; // Re-throw so ConnectCard's catch displays the error
    }
  }

  async function handleDisconnect(provider: string) {
    // Update UI immediately — don't block on API response
    setAuthStatus(prev => ({ ...prev, [provider]: { connected: false } }));
    setResults([]);
    try {
      await fetch(`${API}/oauth/${provider}`, { method: "DELETE", headers: await authHeaders() });
    } catch {
      // Token cleanup is best-effort; UI already reflects disconnected state
    }
  }

  const currentPlatform = PLATFORMS.find(p => p.id === tab)!;
  const isConnected     = (id: string) => authStatus[id as keyof AllStatus]?.connected ?? false;

  // Refs for values read inside tab-change effect without triggering re-runs
  const queryRef = useRef(query);
  queryRef.current = query;
  const currentPlatformRef = useRef(currentPlatform);
  currentPlatformRef.current = currentPlatform;
  const isConnectedRef = useRef(isConnected);
  isConnectedRef.current = isConnected;

  const [searchError, setSearchError] = useState<string|null>(null);

  async function handleSearch(e?: React.FormEvent, tabOverride?: string) {
    if (e) e.preventDefault();
    const activeTab = tabOverride || tab;
    const activePlatform = PLATFORMS.find(p => p.id === activeTab);
    const q = query.trim();
    if (!q || activeTab === "analyze" || !activePlatform?.hasApi) return;
    setLoading(true); setResults([]); setSearchError(null);
    try {
      // Beatport uses local Tauri command (direct API, token in keychain)
      if (activeTab === "beatport") {
        const searchRes = await invoke<{ results: TrackResult[] }>("beatport_search", { query: q, limit: 12 });
        setResults(searchRes.results || []);
      } else {
        const hdrs = await authHeaders();
        const res = await fetch(`${API}/metadata/search?q=${encodeURIComponent(q)}&source=${activeTab}&limit=12`, { headers: hdrs });
        const searchRes = await res.json();
        if (searchRes.error === "not_connected") {
          await loadStatus();
          setResults([]);
          setSearchError(`Sign in to ${activePlatform.label} to search.`);
        } else if (searchRes.error) {
          setResults([]);
          setSearchError(searchRes.error === "Too many requests" ? "Too many searches — wait a moment and try again." : `Search failed: ${searchRes.error}`);
        } else {
          setResults(searchRes.results || []);
        }
      }
    } catch (err: unknown) {
      setResults([]);
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("beatport_not_connected")) {
        setSearchError("Connect your Beatport account to search. Use the terminal to run: node ~/beatport-auth.mjs");
      } else if (msg.includes("beatport_token_expired")) {
        setSearchError("Beatport token expired. Re-authenticate: node ~/beatport-auth.mjs");
      } else {
        setSearchError("Could not reach Cadence servers. Check your connection.");
      }
    }
    setLoading(false);
  }

  useEffect(() => {
    if (queryRef.current.trim() && currentPlatformRef.current.hasApi && isConnectedRef.current(tab)) handleSearch(undefined, tab);
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="stores-panel">
      <BetaNote>Store search requires a connected account. Connect Beatport or other services below to enable search and preview.</BetaNote>

      {/* Health return banner */}
      {healthReturnView && onReturnToHealth && (
        <div className="stores-health-return-bar">
          <button className="stores-health-return-btn" onClick={onReturnToHealth}>
            ← Back to Health
          </button>
          <span className="stores-health-return-hint">Enriching from Health drilldown</span>
        </div>
      )}

      {/* Header */}
      <div className="stores-header">
        <div>
          <div className="stores-title"><span style={{ marginRight: 8 }}>♪</span>Music Stores</div>
          <div className="stores-subtitle">Search platforms · Fix track metadata · Cross-analyze your library</div>
        </div>
        <div className="stores-header-pills">
          {PLATFORMS.filter(p => !p.alwaysOn && p.hasApi !== false).slice(0,3).map(p => (
            isConnected(p.id)
              ? <div key={p.id} className="stores-header-pill connected" style={{"--pill-color": p.color} as CSSCustomProperties}>
                  <span className="stores-header-pill-dot" style={{ background: p.color }}/>
                  {p.label}
                </div>
              : null
          ))}
        </div>
      </div>

      {/* Search bar */}
      <form className="stores-search-row" onSubmit={handleSearch}>
        <div className="stores-search-wrap">
          <span className="stores-search-icon"><SearchIcon/></span>
          <input className="stores-search-input" value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={tab === "analyze" ? "Cross-Analyze uses Track IDs from your library…" : "Artist, title, or track name…"}
            autoComplete="off" spellCheck={false}
            disabled={tab === "analyze"}
          />
        </div>
        {tab !== "analyze" && (
          <button type="submit" className="stores-search-btn"
            disabled={!query.trim() || loading || !currentPlatform.hasApi || (!currentPlatform.alwaysOn && !isConnected(tab))}>
            {loading ? <div className="stores-spinner"/> : "Search"}
          </button>
        )}
      </form>

      {/* Tabs */}
      <div className="stores-tabs">
        {PLATFORMS.map(p => (
          <button key={p.id}
            className={`stores-tab ${tab === p.id ? "active" : ""}`}
            style={tab === p.id ? {"--tab-color": p.color} as CSSCustomProperties : {}}
            onClick={() => { setTab(p.id); setResults([]); }}>
            {p.label}
            {!p.alwaysOn && p.hasApi && (
              isConnected(p.id)
                ? <span className="stores-tab-dot" style={{ background: p.color }}/>
                : polling[p.id]
                  ? <span className="stores-tab-spinner"/>
                  : null
            )}
          </button>
        ))}
        <button className={`stores-tab ${tab==="analyze"?"active":""}`}
          style={tab==="analyze"?{"--tab-color":"#a78bfa"} as CSSCustomProperties:{}}
          onClick={() => { setTab("analyze"); setResults([]); }}>
          <SparkIcon/> Cross-Analyze
        </button>
      </div>

      {/* Content */}
      <div className="stores-content">

        {/* Cross-Analyze */}
        {tab === "analyze" && <CrossAnalysisPanel prefillTitle={prefillTitle} prefillArtist={prefillArtist} prefillFilePath={prefillFilePath}/>}

        {/* Apple Music — always on, no connect needed */}
        {tab === "apple" && (
          <div className="stores-apple">
            {!query && !loading && (
              <div className="stores-empty-state">
                <HeroLogo id="apple" color="#FC3C44" />
                <div className="stores-empty-label">Search Apple Music</div>
                <div className="stores-empty-sub">Live search from the iTunes catalog — no sign-in needed.</div>
                <div className="stores-suggest">
                  {["Tech House", "Melodic Techno", "Afro House", "Drum & Bass", "Deep House", "Amapiano"].map(g => (
                    <button key={g} className="stores-suggest-btn" onClick={() => { setQuery(g); queryRef.current = g; handleSearch(); }}>{g}</button>
                  ))}
                </div>
              </div>
            )}
            {loading && <div className="stores-loading"><div className="stores-spinner-lg"/><div className="stores-loading-label">Searching Apple Music…</div></div>}
            {!loading && query && results.length === 0 && <div className="stores-empty-state">{searchError ? <div className="stores-search-error">{searchError}</div> : <div className="stores-empty-label">No results for &ldquo;{query}&rdquo;</div>}</div>}
            {results.length > 0 && !loading && (
              <div className="stores-results">
                {results.map((r,i) => (
                  <ResultRow key={r.store_url || r.spotify_id || `${r.source}-${r.title}-${r.artist}-${i}`} result={r}/>
                ))}
              </div>
            )}
          </div>
        )}

        {/* OAuth services (Spotify, SoundCloud, TIDAL) — require sign-in */}
        {(tab === "spotify" || tab === "soundcloud" || tab === "tidal") && (
          <>
            {isConnected(tab) ? (
              <div>
                <ConnectedHeader
                  provider={currentPlatform}
                  status={authStatus[tab as keyof AllStatus]}
                  onDisconnect={() => handleDisconnect(tab)}/>
                <div className="stores-conn-divider"/>
                {!query && !loading && (
                  <div className="stores-empty-state">
                    <div className="stores-empty-label">Search {currentPlatform.label}</div>
                    <div className="stores-empty-sub">{PLATFORM_DESCS[tab]}</div>
                  </div>
                )}
                {loading && <div className="stores-loading"><div className="stores-spinner-lg"/><div className="stores-loading-label">Searching {currentPlatform.label}…</div></div>}
                {!loading && query && results.length === 0 && <div className="stores-empty-state">{searchError ? <div className="stores-search-error">{searchError}</div> : <div className="stores-empty-label">No results for &ldquo;{query}&rdquo;</div>}</div>}
                {results.length > 0 && !loading && (
                  <div className="stores-results">
                    {results.map((r,i) => (
                      <ResultRow key={r.store_url || r.spotify_id || `${r.source}-${r.title}-${r.artist}-${i}`} result={r}/>
                    ))}
                  </div>
                )}
              </div>
            ) : polling[tab] ? (
              <div className="stores-waiting-card">
                <div className="stores-waiting-spinner" style={{ borderTopColor: currentPlatform.color }}/>
                <div className="stores-waiting-title">Waiting for approval…</div>
                <div className="stores-waiting-sub">
                  Approve the connection in {currentPlatform.label} then return here.
                </div>
                <div className="stores-waiting-dots">
                  <div className="stores-waiting-dot" style={{ background: currentPlatform.color }}/>
                  <div className="stores-waiting-dot" style={{ background: currentPlatform.color, animationDelay: ".15s" }}/>
                  <div className="stores-waiting-dot" style={{ background: currentPlatform.color, animationDelay: ".3s" }}/>
                </div>
                <button className="stores-waiting-cancel" onClick={() => {
                  if (pollTimers.current[tab]) clearInterval(pollTimers.current[tab]);
                  setPolling(p => ({ ...p, [tab]: false }));
                }}>Cancel</button>
              </div>
            ) : (
              <ConnectCard
                provider={currentPlatform}
                onConnect={() => handleConnect(tab)}/>
            )}
          </>
        )}

        {/* Always-on API services (Deezer, MusicBrainz) — no sign-in needed */}
        {(tab === "deezer" || tab === "musicbrainz") && (
          <div className="stores-apple">
            {!query && !loading && (
              <div className="stores-empty-state">
                <HeroLogo id={tab} color={currentPlatform.color} />
                <div className="stores-empty-label">Search {currentPlatform.label}</div>
                <div className="stores-empty-sub">{PLATFORM_DESCS[tab]}</div>
              </div>
            )}
            {loading && <div className="stores-loading"><div className="stores-spinner-lg"/><div className="stores-loading-label">Searching {currentPlatform.label}…</div></div>}
            {!loading && query && results.length === 0 && <div className="stores-empty-state">{searchError ? <div className="stores-search-error">{searchError}</div> : <div className="stores-empty-label">No results for &ldquo;{query}&rdquo;</div>}</div>}
            {results.length > 0 && !loading && (
              <div className="stores-results">
                {results.map((r,i) => (
                  <ResultRow key={r.store_url || r.spotify_id || `${r.source}-${r.title}-${r.artist}-${i}`} result={r}/>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Beatport — in-app login + direct API search */}
        {tab === "beatport" && (
          <BeatportSection
            connected={authStatus.beatport?.connected ?? false}
            query={query} loading={loading} results={results}
            searchError={searchError}
            onRefreshStatus={loadStatus}
            onSearch={(q) => { setQuery(q); queryRef.current = q; handleSearch(); }}
          />
        )}

        {/* BeatSource — external browser search */}
        {tab === "beatsource" && (() => {
          const q = query.trim();
          return (
            <div className="stores-external">
              <HeroLogo id="beatsource" color={currentPlatform.color} />
              <div className="stores-ext-name" style={{ color: currentPlatform.color }}>BeatSource</div>
              <div className="stores-ext-desc">{PLATFORM_DESCS.beatsource}</div>
              {q
                ? <button className="stores-ext-btn" style={{"--btn-color": currentPlatform.color} as CSSCustomProperties}
                    onClick={() => openUrl(`https://www.beatsource.com/search?q=${encodeURIComponent(q)}`)}>
                    <ExternalIcon/> Search "{q}" on BeatSource
                  </button>
                : <div className="stores-ext-hint">Enter a search term above to open BeatSource</div>}
            </div>
          );
        })()}

      </div>
    </div>
  );
}
