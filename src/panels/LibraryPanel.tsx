import { useState, useRef, useEffect, useCallback, useMemo, startTransition, Fragment } from "react";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { ActiveView, ActiveLibrary, TopTrack } from "../AppShell";
import { UserPreferences } from "../Onboarding";
import type { RawLibraryTrack } from "../App";
import { camelotColor, toCamelot, toMusical, isKeyCompatible, getCompatibleKeys } from "../camelot";
import { normalizePath } from "../lib/normalizePath";
import { libraryRowKey } from "../lib/libraryRowKey";
import { useToast } from "../components/Toast";
import { useTaskCenterAPI } from "../lib/TaskCenterContext";
import AudioPreviewManager from "../lib/AudioPreviewManager";
import { WaveformBar, WaveformOverview, HotCueRow } from "../components/WaveformRenderer";
import CamelotWheel from "../components/CamelotWheel";
import "../components/CamelotWheel.css";
import type { WaveformData, CuePoint } from "../components/WaveformRenderer";
import "../components/WaveformRenderer.css";
import "./LibraryPanel.css";
import LibraryBulkActionBar from "../components/LibraryBulkActionBar";
import LibraryEmptyState from "../components/LibraryEmptyState";
import type { ColumnDef } from "./LibraryColumns";
// Column definitions, ColumnPicker, SortArrow, BatchEditModal also available
// from ./LibraryColumns.tsx for external consumers.
const ALL_COLUMNS: ColumnDef[] = [
  { id: "status",      label: "",              group: "_fixed",   init: 22,  min: 22,  defaultVisible: true,  sortable: false, align: "center" },
  { id: "source",      label: "Src",           group: "Track",    init: 58,  min: 50,  defaultVisible: true,  sortable: true, align: "center" },

  // ── Core track info (visible by default) ──
  { id: "artwork",     label: "Art",           group: "Track",    init: 36,  min: 36,  defaultVisible: false, sortable: false, align: "center" },
  { id: "title",       label: "Title",         group: "Track",    init: 200, min: 80,  flex: true, defaultVisible: true,  sortable: true },
  { id: "artist",      label: "Artist",        group: "Track",    init: 160, min: 60,  flex: true, defaultVisible: true,  sortable: true },
  { id: "album",       label: "Album",         group: "Track",    init: 140, min: 60,  flex: true, defaultVisible: false, sortable: true },
  { id: "genre",       label: "Genre",         group: "Track",    init: 100, min: 50,  defaultVisible: true,  sortable: true },
  { id: "bpm",         label: "BPM",           group: "DJ",       init: 60,  min: 44,  defaultVisible: true,  sortable: true, align: "right" },
  { id: "key",         label: "Key",           group: "DJ",       init: 52,  min: 40,  defaultVisible: true,  sortable: true, align: "center" },
  { id: "musicalKey",  label: "M. Key",        group: "DJ",       init: 56,  min: 44,  defaultVisible: false, sortable: true, align: "center" },
  { id: "duration",    label: "Time",          group: "Track",    init: 56,  min: 44,  defaultVisible: true,  sortable: true, align: "right" },
  { id: "rating",      label: "Rating",        group: "Track",    init: 76,  min: 56,  defaultVisible: true,  sortable: true, align: "center" },
  { id: "dateAdded",   label: "Date Added",    group: "Track",    init: 90,  min: 68,  defaultVisible: true,  sortable: true },

  // ── Audio quality ──
  { id: "bitrate",     label: "Bitrate",       group: "Audio",    init: 64,  min: 44,  defaultVisible: false, sortable: true, align: "right" },
  { id: "quality",     label: "Format",        group: "Audio",    init: 56,  min: 44,  defaultVisible: false, sortable: true, align: "center" },
  { id: "sampleRate",  label: "Sample Rate",   group: "Audio",    init: 76,  min: 56,  defaultVisible: false, sortable: true, align: "right" },
  { id: "channels",    label: "Ch",            group: "Audio",    init: 36,  min: 28,  defaultVisible: false, sortable: true, align: "center" },
  { id: "loudness",    label: "Loudness",      shortLabel: "LUFS", group: "Audio", init: 64,  min: 48,  defaultVisible: false, sortable: true, align: "right" },

  // ── DJ metadata ──
  { id: "match",       label: "Match",         group: "DJ",       init: 52,  min: 40,  defaultVisible: false, sortable: true, align: "center" },
  { id: "energy",      label: "Energy",        group: "DJ",       init: 56,  min: 40,  defaultVisible: false, sortable: true, align: "right" },
  { id: "danceability",label: "Dance",         group: "DJ",       init: 56,  min: 40,  defaultVisible: false, sortable: true, align: "right" },
  { id: "valence",     label: "Mood",          group: "DJ",       init: 56,  min: 40,  defaultVisible: false, sortable: true, align: "right" },
  { id: "cueCount",    label: "Cues",          group: "DJ",       init: 44,  min: 32,  defaultVisible: false, sortable: true, align: "center" },
  { id: "loopCount",   label: "Loops",         group: "DJ",       init: 44,  min: 32,  defaultVisible: false, sortable: true, align: "center" },
  { id: "gridStatus",  label: "Grid",          group: "DJ",       init: 48,  min: 36,  defaultVisible: false, sortable: true, align: "center" },
  { id: "color",       label: "Color",         group: "DJ",       init: 36,  min: 28,  defaultVisible: false, sortable: false, align: "center" },
  { id: "notes",       label: "Notes",         group: "DJ",       init: 120, min: 60,  flex: true, defaultVisible: false, sortable: false },

  // ── Library / history ──
  { id: "playCount",   label: "Plays",         group: "History",  init: 48,  min: 36,  defaultVisible: false, sortable: true, align: "right" },
  { id: "lastPlayed",  label: "Last Played",   group: "History",  init: 90,  min: 68,  defaultVisible: false, sortable: true },
  { id: "importDate",  label: "Imported",       group: "History", init: 90,  min: 68,  defaultVisible: false, sortable: true },

  // ── Metadata ──
  { id: "comment",     label: "Comment",       group: "Meta",     init: 140, min: 60,  flex: true, defaultVisible: false, sortable: true },
  { id: "label",       label: "Label",         group: "Meta",     init: 100, min: 50,  defaultVisible: false, sortable: true },
  { id: "remixer",     label: "Remixer",       group: "Meta",     init: 110, min: 50,  defaultVisible: false, sortable: true },
  { id: "year",        label: "Year",          group: "Meta",     init: 48,  min: 36,  defaultVisible: false, sortable: true, align: "center" },
  { id: "grouping",    label: "Grouping",      group: "Meta",     init: 100, min: 50,  defaultVisible: false, sortable: true },
  { id: "composer",    label: "Composer",      group: "Meta",     init: 110, min: 50,  defaultVisible: false, sortable: true },
  { id: "isrc",        label: "ISRC",          group: "Meta",     init: 100, min: 60,  defaultVisible: false, sortable: true },

  // ── Track numbering ──
  { id: "trackNumber", label: "#",             group: "Track",    init: 36,  min: 28,  defaultVisible: false, sortable: true, align: "right" },

  // ── Analysis ──
  { id: "analyzed",    label: "Analyzed",      group: "DJ",       init: 64,  min: 48,  defaultVisible: false, sortable: true, align: "center" },

  // ── File info ──
  { id: "fileType",    label: "Type",          group: "File",     init: 48,  min: 36,  defaultVisible: false, sortable: true, align: "center" },
  { id: "fileName",    label: "File Name",     group: "File",     init: 180, min: 80,  flex: true, defaultVisible: false, sortable: true },
  { id: "filePath",    label: "Location",      group: "File",     init: 220, min: 80,  flex: true, defaultVisible: false, sortable: true },
  { id: "fileSize",    label: "Size",          group: "File",     init: 56,  min: 40,  defaultVisible: false, sortable: true, align: "right" },
  { id: "dateModified",label: "Modified",      group: "File",     init: 90,  min: 68,  defaultVisible: false, sortable: true },
];

// Column groups for the right-click picker menu
const COL_GROUPS = ["Track", "DJ", "Audio", "History", "Meta", "File"];
const FIXED_COLS = new Set(["status"]);

// Default visible set — the "rekordbox Pro" standard layout
const DEFAULT_VISIBLE = new Set(
  ALL_COLUMNS.filter(c => c.defaultVisible).map(c => c.id)
);

// Build a fast lookup map
const COL_MAP = new Map(ALL_COLUMNS.map(c => [c.id, c]));

// ═══════════════════════════════════════════════════════════════
//  TYPES
// ═══════════════════════════════════════════════════════════════
type SortDir = "asc" | "desc";

interface Track {
  // Core
  title: string; artist: string; album?: string; genre?: string;
  bpm: string; key: string; musicalKey?: string;
  duration?: string;
  // Source
  source?: "rb" | "sr" | "rb+sr";
  // Audio
  quality: string; bitrate?: number | null;
  sampleRate?: number | null; channels?: number | null;
  loudness?: number | null;
  // DJ
  energy?: number | null; danceability?: number | null; valence?: number | null;
  cueCount?: number | null; loopCount?: number | null;
  gridStatus?: "analyzed" | "none" | "partial";
  color?: string;
  // History
  rating?: number; dateAdded?: string;
  playCount?: number; lastPlayed?: string; importDate?: string;
  // Meta
  comment?: string; label?: string; remixer?: string; year?: string;
  grouping?: string; composer?: string; isrc?: string;
  // Track numbering
  trackNumber?: number | null;
  // Analysis
  analyzed?: "yes" | "partial" | "no";
  // File
  fileType?: string; fileName?: string; filePath?: string; fileSize?: string;
  dateModified?: string;
  file_path?: string;
  // Internal
  warn?: boolean; seed: number;
  artwork_url?: string;
  /** Pre-computed normalizePath(file_path) — avoids O(n) regex work on every library switch */
  _normPath: string;
}

// WaveformData and CuePoint imported from ../components/WaveformRenderer

interface BeatEntry {
  beat: number; // 1-4
  bpm: number;
  time_ms: number;
}

interface AnlzData {
  cues: CuePoint[];
  beats: BeatEntry[];
  has_waveform: boolean;
}

interface DeckState {
  track: Track; waveform: WaveformData | null;
  loading: boolean; playing: boolean; currentTime: number;
  cues?: CuePoint[];
  beats?: BeatEntry[];
  waveformError?: boolean;
}

interface CadencePlaylistRef { id: string; name: string; tracks: string[]; }

interface Props {
  activeView: ActiveView; search: string;
  prefs: UserPreferences; topTracks?: TopTrack[];
  activeLibrary: ActiveLibrary;
  playlistFilter?: string[] | null;    // file paths of tracks in the active playlist
  playlistName?: string | null;
  membershipPaths?: Set<string> | null; // on-demand normalized paths from get_playlist_membership
  membershipLoading?: boolean;          // true while membership is being fetched
  preloadedTracks?: RawLibraryTrack[] | null;  // pre-fetched raw tracks from App.tsx splash
  playlistCount?: number;              // total playlists for active library
  totalLibraryTracks?: number;         // total tracks in active library (from detection)
  showStats?: boolean;
  onCloseStats?: () => void;
  cadencePlaylists?: CadencePlaylistRef[];
  onPlaylistsChanged?: () => void;
  pendingEditPaths?: string[] | null;
  onPendingEditConsumed?: () => void;
  healthReturnView?: string | null;
  onReturnToHealth?: () => void;
  onEnrichTrack?: (track: { title: string; artist: string; filePath: string }) => void;
}


// ═══════════════════════════════════════════════════════════════
//  UTILITIES
// ═══════════════════════════════════════════════════════════════
function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

// S-6.11 — map LibraryPanel's "rb" / "sr" / "rb+sr" source values to the
// canonical `chip-source` data-source set ("rekordbox" / "serato" / "both")
// so all in-app source markers share one foundation primitive.
function sourceChipKind(s: "rb" | "sr" | "rb+sr"): "rekordbox" | "serato" | "both" {
  return s === "rb+sr" ? "both" : s === "rb" ? "rekordbox" : "serato";
}

function pathBasename(fp: string): string {
  const parts = fp.split(/[/\\]/);
  return (parts[parts.length - 1] || fp).replace(/\.[^.]+$/, "");
}

// Star rating renderer
// ── Health dot with custom tooltip ────────────────────────────
function HealthDot({ level, tip }: { level: string; tip: string }) {
  const [show, setShow] = useState(false);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      className={`lp-health-dot lp-health-${level}`}
      onMouseEnter={() => {
        if (ref.current) {
          const r = ref.current.getBoundingClientRect();
          setPos({ x: r.left + r.width / 2, y: r.top - 4 });
        }
        setShow(true);
      }}
      onMouseLeave={() => setShow(false)}
    >
      {show && (
        <div className="lp-health-tip" style={{ left: pos.x, top: pos.y }}>
          <span className={`lp-health-tip-dot lp-health-${level}`}/>
          {tip}
        </div>
      )}
    </div>
  );
}

// ── Status column legend popup ────────────────────────────────
function StatusLegend() {
  const [show, setShow] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  return (
    <div
      ref={ref}
      className="lp-status-legend-trigger"
      onMouseEnter={() => {
        if (ref.current) {
          const r = ref.current.getBoundingClientRect();
          setPos({ x: r.left, y: r.bottom + 6 });
        }
        setShow(true);
      }}
      onMouseLeave={() => setShow(false)}
    >
      ●
      {show && (
        <div className="lp-status-legend" style={{ left: pos.x, top: pos.y }}>
          <div className="lp-status-legend-title">Tag Health</div>
          <div className="lp-status-legend-row">
            <span className="lp-health-dot lp-health-green"/>
            <span>All tags complete</span>
          </div>
          <div className="lp-status-legend-row">
            <span className="lp-health-dot lp-health-amber"/>
            <span>1 tag missing</span>
          </div>
          <div className="lp-status-legend-row">
            <span className="lp-health-dot lp-health-red"/>
            <span>2+ tags missing</span>
          </div>
        </div>
      )}
    </div>
  );
}

function Stars({ count, onRate }: { count: number; onRate?: (rating: number) => void }) {
  if (count === 0 && !onRate) return null;
  return (
    <span className={`lp-stars${onRate ? " lp-stars-interactive" : ""}`} title={`${count}/5`}>
      {[1,2,3,4,5].map(i => (
        <span key={i}
          className={i <= count ? "lp-star-on" : "lp-star-off"}
          onClick={onRate ? (e) => { e.stopPropagation(); onRate(i === count ? 0 : i); } : undefined}
        >★</span>
      ))}
    </span>
  );
}

// WaveformBar, WaveformOverview, HotCueRow imported from ../components/WaveformRenderer

// ── Info panel artwork — loads from file tags on demand ──
function InfoArtwork({ filePath, fallbackUrl }: { filePath: string; fallbackUrl?: string }) {
  const [artUrl, setArtUrl] = useState<string | null>(fallbackUrl || null);
  useEffect(() => {
    if (!filePath) return;
    invoke<string | null>("get_track_artwork", { filePath }).then(url => {
      if (url) setArtUrl(url);
    }).catch(() => {});
  }, [filePath]);

  return artUrl
    ? <img className="lp-info-art" src={artUrl} alt="Album artwork" onError={() => setArtUrl(null)} />
    : <div className="lp-info-art-placeholder">♫</div>;
}

// ── Info panel cue section — loads ANLZ data on demand ──
function InfoCueSection({ filePath }: { filePath: string }) {
  const toast = useToast();
  const [cues, setCues] = useState<CuePoint[] | null>(null);
  const [generating, setGenerating] = useState(false);
  useEffect(() => {
    if (!filePath) { setCues(null); return; }
    invoke<{ cues: CuePoint[] } | null>("get_anlz_data", { filePath }).then(data => {
      setCues(data?.cues ?? []);
    }).catch(() => setCues([]));
  }, [filePath]);

  const handleGenerateCues = async () => {
    if (!filePath || generating) return;
    setGenerating(true);
    try {
      const result = await invoke<{ cues: { label: string; time_ms: number; kind: string }[] }>(
        "generate_smart_cues", { filePath, bpmHint: null }
      );
      if (result.cues && result.cues.length > 0) {
        // Convert to CuePoint format for display
        const generated: CuePoint[] = result.cues.map((c, i) => ({
          hot_cue: i,
          time_ms: c.time_ms,
          loop_end_ms: 0,
          kind: c.kind === "loop" ? "loop" as const : "cue" as const,
          color: "",
          label: c.label,
        }));
        setCues(generated);
        toast.success(`Generated ${generated.length} cue points`);
      } else {
        toast.info("No cue points detected — track may be too short");
      }
    } catch (e) {
      toast.error("Cue generation failed", e instanceof Error ? e.message : String(e));
    }
    setGenerating(false);
  };

  return (
    <div className="lp-info-section">
      <div className="lp-info-section-title" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        Cue Points
        <button
          className="lp-info-generate-btn"
          onClick={handleGenerateCues}
          disabled={generating}
          title="Auto-detect intro, drop, breakdown, and outro cue points"
        >
          {generating ? "Analyzing..." : cues && cues.length > 0 ? "Regenerate" : "Generate Cues"}
        </button>
      </div>
      {cues && cues.length > 0 && (
        <div className="lp-info-cues">
          {cues.map((cue, i) => {
            const color = cue.color || (cue.hot_cue >= 0 ? ["#28c840","#00c8ff","#ff2800","#ffa500","#c800ff","#ff00ff","#00ff80","#ffff00"][cue.hot_cue % 8] : "#888");
            const timeSec = cue.time_ms / 1000;
            const min = Math.floor(timeSec / 60);
            const sec = Math.floor(timeSec % 60);
            const label = cue.label || (cue.hot_cue >= 0 ? `Hot Cue ${cue.hot_cue + 1}` : "Memory");
            return (
              <div key={i} className="lp-info-cue-row">
                <span className="lp-info-cue-dot" style={{ background: color }} />
                <span className="lp-info-cue-label">{label}</span>
                <span className="lp-info-cue-time">{min}:{sec.toString().padStart(2, "0")}</span>
                {cue.kind === "loop" && <span className="lp-info-cue-loop">Loop</span>}
              </div>
            );
          })}
        </div>
      )}
      {(!cues || cues.length === 0) && !generating && (
        <div className="lp-info-cue-empty">No cue points found — click Generate to auto-detect</div>
      )}
    </div>
  );
}

// WaveformOverview imported from ../components/WaveformRenderer

// ── Cell renderer — maps column id to JSX for a given track ───
function renderCell(colId: string, t: Track): React.ReactNode {
  switch (colId) {
    case "status": {
      // Health indicator: check essential tag completeness
      const hasKey = !!t.key;
      const hasBpm = !!t.bpm && t.bpm !== "0" && t.bpm !== "0.00";
      const hasGenre = !!t.genre;
      const hasArtist = !!t.artist;
      const missing: string[] = [];
      if (!hasArtist) missing.push("artist");
      if (!hasBpm) missing.push("BPM");
      if (!hasKey) missing.push("key");
      if (!hasGenre) missing.push("genre");
      const level = t.warn ? "red" : missing.length === 0 ? "green" : missing.length <= 1 ? "amber" : "red";
      const tip = level === "green" ? "All tags complete" : `Missing: ${missing.join(", ")}`;
      return <HealthDot level={level} tip={tip}/>;
    }
    case "artwork":    return t.artwork_url
      ? <img className="lp-artwork" src={t.artwork_url} alt="Artwork" loading="lazy"/>
      : <div className="lp-artwork-placeholder"/>;
    case "title":      return <span className="lp-title">{t.title}</span>;
    case "artist":     return <span className="lp-artist">{t.artist}</span>;
    case "album":      return <span className="lp-meta">{t.album ?? ""}</span>;
    case "genre":      return <span className="lp-meta">{t.genre ?? ""}</span>;
    case "bpm":        return <span className="lp-mono">{t.bpm !== "0" && t.bpm !== "0.00" ? t.bpm : ""}</span>;
    case "key":        return <span className="lp-key" style={{ color: camelotColor(t.key) }}>{t.key || ""}</span>;
    case "musicalKey": return <span className="lp-key" style={{ color: camelotColor(t.musicalKey ?? "") }}>{t.musicalKey ?? ""}</span>;
    case "duration":   return <span className="lp-mono">{t.duration ?? ""}</span>;
    // "rating" handled inline at render site (needs click handler)
    case "dateAdded":  return <span className="lp-meta">{t.dateAdded ?? ""}</span>;
    case "source":     return t.source
      ? <span className="chip-source" data-source={sourceChipKind(t.source)}>
          {t.source === "rb" ? "RB" : t.source === "sr" ? "SR" : "RB+SR"}
        </span>
      : null;
    case "bitrate":    return <span className="lp-mono">{t.bitrate ? `${t.bitrate}` : ""}</span>;
    case "quality":    return <span className={qualityClass(t.quality, t.warn)}>{t.quality || ""}</span>;
    case "sampleRate": return <span className="lp-mono">{t.sampleRate ? `${(t.sampleRate/1000).toFixed(1)}k` : ""}</span>;
    case "channels":   return <span className="lp-dim">{t.channels ?? ""}</span>;
    case "loudness":   return <span className="lp-mono">{t.loudness != null ? `${t.loudness.toFixed(1)}` : ""}</span>;
    // "notes" handled inline at render site (needs click handler)
    case "match": {
      const score = (t as unknown as Record<string, number>).match;
      if (!score) return null;
      const cls = score >= 70 ? "lp-match-high" : score >= 40 ? "lp-match-mid" : "lp-match-low";
      return <span className={`lp-match ${cls}`}>{score}</span>;
    }
    case "energy":     return <EnergyBar value={t.energy}/>;
    case "danceability": return <EnergyBar value={t.danceability}/>;
    case "valence":    return <EnergyBar value={t.valence}/>;
    case "cueCount":   return <span className="lp-dim">{t.cueCount ?? ""}</span>;
    case "loopCount":  return <span className="lp-dim">{t.loopCount ?? ""}</span>;
    case "gridStatus": return <GridBadge status={t.gridStatus}/>;
    case "color":      return t.color ? <div className="lp-color-dot" style={{ background: t.color }}/> : null;
    case "playCount":  return <span className="lp-mono">{t.playCount ?? ""}</span>;
    case "lastPlayed": return <span className="lp-meta">{t.lastPlayed ?? ""}</span>;
    case "importDate": return <span className="lp-meta">{t.importDate ?? ""}</span>;
    case "comment":    return <span className="lp-meta lp-comment">{t.comment ?? ""}</span>;
    case "label":      return <span className="lp-meta">{t.label ?? ""}</span>;
    case "remixer":    return <span className="lp-meta">{t.remixer ?? ""}</span>;
    case "year":       return <span className="lp-mono">{t.year ?? ""}</span>;
    case "grouping":   return <span className="lp-meta">{t.grouping ?? ""}</span>;
    case "composer":   return <span className="lp-meta">{t.composer ?? ""}</span>;
    case "isrc":       return <span className="lp-mono">{t.isrc ?? ""}</span>;
    case "fileType":   return <span className="lp-dim">{t.fileType ?? ""}</span>;
    case "trackNumber": return <span className="lp-mono">{t.trackNumber ?? ""}</span>;
    case "analyzed":   return <span className={`lp-analyzed lp-analyzed-${t.analyzed ?? "no"}`}>{t.analyzed === "yes" ? "✓" : t.analyzed === "partial" ? "◐" : ""}</span>;
    case "fileName":   return <span className="lp-meta">{t.fileName ?? (t.file_path ? pathBasename(t.file_path) : "")}</span>;
    case "filePath":   return <span className="lp-filepath">{t.filePath ?? t.file_path ?? ""}</span>;
    case "fileSize":   return <span className="lp-mono">{t.fileSize ?? ""}</span>;
    case "dateModified": return <span className="lp-dim">{t.dateModified ? t.dateModified.slice(0, 10) : ""}</span>;
    default:           return null;
  }
}

// Small cell components
function qualityClass(q: string, warn?: boolean) {
  if (warn) return "badge badge-amber";
  if (q === "FLAC" || q === "AIFF" || q === "WAV") return "badge badge-green";
  if (q === "320") return "badge badge-neutral";
  return "badge badge-amber";
}

function EnergyBar({ value }: { value?: number | null }) {
  if (value == null) return <span className="lp-dim">—</span>;
  return (
    <div className="lp-energy-bar" title={`${value}%`}>
      <div className="lp-energy-fill" style={{ transform: `scaleX(${value / 100})` }}/>
    </div>
  );
}

function GridBadge({ status }: { status?: string }) {
  if (status === "analyzed") return <span className="lp-grid-badge lp-grid-ok">✓</span>;
  if (status === "partial")  return <span className="lp-grid-badge lp-grid-partial">½</span>;
  return <span className="lp-dim">—</span>;
}

// ── Sort logic ────────────────────────────────────────────────
const NUMERIC_COLS = new Set(["bpm", "bitrate", "sampleRate", "energy", "danceability", "valence", "playCount", "rating", "cueCount", "loopCount", "loudness", "fileSize", "year", "channels", "trackNumber", "match"]);

function compareByCol(a: Track, b: Track, col: string, dir: SortDir): number {
  let av: string | number = (a as unknown as Record<string, string | number | null | undefined>)[col] as string ?? "";
  let bv: string | number = (b as unknown as Record<string, string | number | null | undefined>)[col] as string ?? "";
  if (NUMERIC_COLS.has(col)) {
    av = parseFloat(av as string) || 0; bv = parseFloat(bv as string) || 0;
  }
  const cmp = av < bv ? -1 : av > bv ? 1 : 0;
  return dir === "asc" ? cmp : -cmp;
}

function sortTracks(tracks: Track[], col: string, dir: SortDir, extraKeys?: { col: string; dir: SortDir }[]): Track[] {
  return [...tracks].sort((a, b) => {
    const primary = compareByCol(a, b, col, dir);
    if (primary !== 0 || !extraKeys?.length) return primary;
    for (const k of extraKeys) {
      const cmp = compareByCol(a, b, k.col, k.dir);
      if (cmp !== 0) return cmp;
    }
    return 0;
  });
}

// ═══════════════════════════════════════════════════════════════
//  COLUMN PICKER — right-click header to toggle columns
// ═══════════════════════════════════════════════════════════════
function ColumnPicker({ x, y, visible, onToggle, onClose, onReset }: {
  x: number; y: number;
  visible: Set<string>;
  onToggle: (id: string) => void;
  onClose: () => void;
  onReset?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    const tid = setTimeout(() => document.addEventListener("mousedown", h), 10);
    document.addEventListener("keydown", k, true);
    return () => { clearTimeout(tid); document.removeEventListener("mousedown", h); document.removeEventListener("keydown", k, true); };
  }, [onClose]);

  // Clamp position to viewport — measure actual menu size after render
  const [pos, setPos] = useState({ top: y, left: x });
  useEffect(() => {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const clampedLeft = Math.min(x, window.innerWidth - rect.width - 8);
    const clampedTop = Math.min(y, window.innerHeight - rect.height - 8);
    setPos({ top: Math.max(8, clampedTop), left: Math.max(8, clampedLeft) });
  }, [x, y]);
  const style: React.CSSProperties = {
    position: "fixed", top: pos.top, left: pos.left, zIndex: 200,
  };

  return (
    <div ref={ref} className="lp-col-picker" style={style}>
      <div className="lp-col-picker-title">Show Columns</div>
      {COL_GROUPS.map(group => {
        const cols = ALL_COLUMNS.filter(c => c.group === group);
        if (!cols.length) return null;
        return (
          <div key={group}>
            <div className="lp-col-picker-group">{group}</div>
            {cols.map(c => (
              <label key={c.id} className="lp-col-picker-item">
                <input type="checkbox"
                  checked={visible.has(c.id)}
                  onChange={() => onToggle(c.id)}
                />
                <span className="lp-col-picker-check"/>
                <span>{c.label || c.shortLabel || c.id}</span>
              </label>
            ))}
          </div>
        );
      })}
      <div className="lp-col-picker-divider"/>
      <button className="lp-col-picker-reset" onClick={() => {
        // Reset to defaults — parent handles
        ALL_COLUMNS.forEach(c => {
          if (c.defaultVisible && !visible.has(c.id)) onToggle(c.id);
          if (!c.defaultVisible && visible.has(c.id)) onToggle(c.id);
        });
        if (onReset) onReset();
      }}>Reset to Default</button>
    </div>
  );
}

// ── Sort arrow (module-scope — pure presentational) ──────────
function SortArrow({ col, sortKeys }: { col: string; sortKeys: { col: string; dir: SortDir }[] }) {
  const def = COL_MAP.get(col);
  if (!def?.sortable) return null;
  const keyIdx = sortKeys.findIndex(k => k.col === col);
  if (keyIdx < 0) return (
    <svg className="lp-sort-arrow lp-sort-arrow-idle" width="8" height="8" viewBox="0 0 8 8" fill="none">
      <path d="M4 1v6M1.5 3.5L4 1L6.5 3.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" opacity=".35"/>
    </svg>);
  const dir = sortKeys[keyIdx].dir;
  return (
    <span className="lp-sort-indicator">
      {sortKeys.length > 1 && <span className="lp-sort-level">{keyIdx + 1}</span>}
      <svg className="lp-sort-arrow lp-sort-arrow-active" width="8" height="8" viewBox="0 0 8 8" fill="none">
        {dir === "asc"
          ? <path d="M4 7V1M1.5 3.5L4 1L6.5 3.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
          : <path d="M4 1v6M1.5 4.5L4 7L6.5 4.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>}
      </svg>
    </span>);
}

// ═══════════════════════════════════════════════════════════════
//  BATCH TAG EDIT MODAL
// ═══════════════════════════════════════════════════════════════
type BFieldKey = "title" | "artist" | "album" | "genre" | "bpm" | "key" | "comment" | "label" | "remixer" | "year";
interface BatchEditEdits {
  title?: string; artist?: string; album?: string;
  genre?: string; bpm?: string; key?: string;
  comment?: string; label?: string; remixer?: string; year?: string;
  rating?: number;
}

function BatchEditModal({ tracks, initVals, ratingInit, saving, onSave, onClose }: {
  tracks: Track[];
  initVals: Record<BFieldKey, { mixed: boolean; value: string }>;
  ratingInit: { mixed: boolean; value: number };
  saving: boolean;
  onSave: (edits: BatchEditEdits) => void;
  onClose: () => void;
}) {
  const fields: BFieldKey[] = ["title", "artist", "album", "genre", "bpm", "key", "label", "remixer", "year", "comment"];
  const fieldLabels: Record<BFieldKey, string> = { title: "Title", artist: "Artist", album: "Album", genre: "Genre", bpm: "BPM", key: "Key", comment: "Comment", label: "Label", remixer: "Remixer", year: "Year" };
  const [values, setValues] = useState<Record<BFieldKey, string>>(() => {
    const v: Record<string, string> = {};
    for (const f of fields) v[f] = initVals[f].value;
    return v as Record<BFieldKey, string>;
  });
  const [dirty, setDirty] = useState<Set<BFieldKey>>(new Set());
  const [rating, setRating] = useState(ratingInit.value);
  const [ratingDirty, setRatingDirty] = useState(false);

  const handleChange = (field: BFieldKey, val: string) => {
    setValues(prev => ({ ...prev, [field]: val }));
    setDirty(prev => new Set(prev).add(field));
  };

  const handleSave = () => {
    const edits: BatchEditEdits = {};
    for (const f of fields) {
      if (dirty.has(f)) (edits as Record<string, string>)[f] = values[f];
    }
    if (ratingDirty) edits.rating = rating;
    // Only save if something changed
    if (Object.keys(edits).length === 0) { onClose(); return; }
    onSave(edits);
  };

  const hasChanges = dirty.size > 0 || ratingDirty;

  return (
    <div className="lp-dialog-overlay" onClick={() => !saving && onClose()}>
      <div className="lp-dialog lp-batch-dialog" onClick={e => e.stopPropagation()}>
        <div className="lp-dialog-title">
          Edit Tags — {tracks.length} track{tracks.length !== 1 ? "s" : ""}
        </div>
        <div className="lp-batch-body">
          {fields.map(f => (
            <div key={f} className="lp-batch-field">
              <label className="lp-batch-label">{fieldLabels[f]}</label>
              <div className="lp-batch-input-wrap">
                <input
                  className="lp-batch-input"
                  type="text"
                  value={values[f]}
                  placeholder={initVals[f].mixed ? "Mixed values" : ""}
                  onChange={e => handleChange(f, e.target.value)}
                />
                {initVals[f].mixed && !dirty.has(f) && (
                  <span className="lp-batch-mixed">mixed</span>
                )}
              </div>
            </div>
          ))}
          <div className="lp-batch-field">
            <label className="lp-batch-label">Rating</label>
            <div className="lp-batch-stars">
              {[1,2,3,4,5].map(i => (
                <button key={i} className={`lp-batch-star ${i <= rating ? "on" : ""}`}
                  onClick={() => { setRating(prev => prev === i ? 0 : i); setRatingDirty(true); }}>
                  ★
                </button>
              ))}
              {ratingInit.mixed && !ratingDirty && (
                <span className="lp-batch-mixed">mixed</span>
              )}
            </div>
          </div>
        </div>
        <div className="lp-dialog-actions">
          <button className="lp-dialog-btn-cancel" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="lp-dialog-btn-confirm" disabled={saving || !hasChanges} onClick={handleSave}>
            {saving ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════
export default function LibraryPanel({ activeView, search, prefs, topTracks = [], activeLibrary, playlistFilter, playlistName, preloadedTracks, playlistCount = 0, totalLibraryTracks = 0, membershipPaths, membershipLoading, showStats = false, onCloseStats, cadencePlaylists = [], onPlaylistsChanged, pendingEditPaths, onPendingEditConsumed, healthReturnView, onReturnToHealth, onEnrichTrack }: Props) {
  const toast = useToast();
  const activity = useTaskCenterAPI();
  // Multi-column sort — up to 3 levels. First entry is primary sort.
  const [sortKeys, setSortKeys] = useState<{ col: string; dir: SortDir }[]>(() => {
    try {
      const raw = localStorage.getItem("cadence_prefs");
      if (raw) { const s = JSON.parse(raw); if (s.sortKeys?.length) return s.sortKeys; }
    } catch {}
    return [{ col: "title", dir: "asc" }];
  });
  // Compat shims for code that reads sortCol/sortDir
  const sortCol = sortKeys[0]?.col ?? "title";
  const sortDir = sortKeys[0]?.dir ?? "asc";
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);     // keyboard cursor / focus
  const [selectionAnchor, setSelectionAnchor] = useState<number | null>(null); // Shift-range anchor
  const [selectedIdxs, setSelectedIdxs] = useState<Set<number>>(new Set());
  const [visibleCols, setVisibleCols] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem("cadence_prefs");
      if (raw) { const s = JSON.parse(raw); if (s.visibleCols) return new Set(s.visibleCols); }
    } catch {} // best-effort
    const defaults = new Set(DEFAULT_VISIBLE);
    // When user chose "both" key formats, show both key columns
    if (prefs.exportFormat === "both") defaults.add("musicalKey");
    // When user chose "musical" only, swap Camelot for Musical
    if (prefs.exportFormat === "musical") { defaults.delete("key"); defaults.add("musicalKey"); }
    return defaults;
  });
  const [colPickerPos, setColPickerPos] = useState<{x:number,y:number}|null>(null);
  const handleColPickerClose = useCallback(() => setColPickerPos(null), []);

  // Quick preview — AudioPreviewManager singleton handles debounce + cleanup
  const previewMgr = useMemo(() => AudioPreviewManager.getInstance(), []);

  // Track notes (loaded from analysis.db)
  const [trackNotes, setTrackNotes] = useState<Record<string, string>>({});
  useEffect(() => {
    invoke<Record<string, string>>("get_all_track_notes").then(setTrackNotes).catch(() => {});
  }, []);

  // BPM proximity filter — show only tracks within ±5% of deck BPM
  const [bpmFilterActive, setBpmFilterActive] = useState(false);
  const [harmonyFilter, setHarmonyFilter] = useState<string | null>(null); // Camelot key like "8A"
  const [showHarmonyWheel, setShowHarmonyWheel] = useState(false);

  // Inline cell editing
  const EDITABLE_FIELDS = new Set(["title","artist","album","genre","bpm","key","comment","label","remixer","year","notes"]);
  const [editingCell, setEditingCell] = useState<{trackIdx: number; colId: string; value: string; filePath: string} | null>(null);

  const handleCellDoubleClick = useCallback((trackIdx: number, colId: string, track: Track) => {
    if (!EDITABLE_FIELDS.has(colId)) {
      loadTrackIntoDeck(track);
      return;
    }
    const val = String((track as unknown as Record<string, unknown>)[colId] ?? "");
    const fp = track.file_path || track.filePath || "";
    setEditingCell({ trackIdx, colId, value: val, filePath: fp });
  }, []);

  const handleInlineEditSave = useCallback(async () => {
    if (!editingCell || !editingCell.filePath) { setEditingCell(null); return; }

    const fp = editingCell.filePath;
    const col = editingCell.colId;
    const val = editingCell.value;

    try {
      if (col === "notes") {
        // Notes go to analysis.db, not file tags
        await invoke("set_track_note", { filePath: fp, note: val });
        setTrackNotes(prev => ({ ...prev, [fp]: val }));
        toast.success("Note saved");
      } else {
        const edits: Record<string, string | undefined> = {};
        edits[col] = val;
        await invoke("batch_write_tags", {
          request: { file_paths: [fp], ...edits }
        });
        setLibraryTracks(prev => prev.map(t => {
          const p = t.file_path || t.filePath || "";
          if (p !== fp) return t;
          return { ...t, [col]: val || undefined };
        }));
        toast.success("Tag updated");
      }
    } catch (e) {
      toast.error("Failed to save", e instanceof Error ? e.message : String(e));
    }
    setEditingCell(null);
  }, [editingCell, toast]);

  // Column resize widths — maps column id to custom pixel width
  const [colWidths, setColWidths] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem("cadence_prefs");
      if (raw) { const s = JSON.parse(raw); if (s.columnWidths) return s.columnWidths; }
    } catch {} // best-effort
    return {};
  });

  // Column reorder — user-defined column order
  const [colOrder, setColOrder] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem("cadence_prefs");
      if (raw) { const s = JSON.parse(raw); if (s.columnOrder) return s.columnOrder; }
    } catch {} // best-effort
    return [];
  });

  // Resize state
  const [resizeCol, setResizeCol] = useState<string | null>(null);
  const resizeStartX = useRef(0);
  const resizeStartW = useRef(0);

  // Drag reorder state
  const [dragCol, setDragCol] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const dragJustFinished = useRef(false);

  // Track removal UI state
  const [ctxMenu, setCtxMenu] = useState<{x:number,y:number,track:Track,idx:number}|null>(null);
  const [removeDialog, setRemoveDialog] = useState<{tracks:Track[],action:"refs"|"trash"|"both"}|null>(null);
  const [crossRefDialog, setCrossRefDialog] = useState<{checks:{path:string,in_serato:boolean,in_rekordbox:boolean}[],tracks:Track[]}|null>(null);
  const [removing, setRemoving] = useState(false);

  // Track info slide-out
  const [infoTrack, setInfoTrack] = useState<Track | null>(null);

  // Batch tag editing
  const [batchEditTracks, setBatchEditTracks] = useState<Track[] | null>(null);
  const [batchSaving, setBatchSaving] = useState(false);
  const [pendingPublish, setPendingPublish] = useState<{ paths: string[]; edits: BatchEditEdits; sources: Set<string> } | null>(null);
  const [publishing, setPublishing] = useState(false);


  // Deck state
  const [deck, setDeck] = useState<DeckState | null>(null);
  const [dropHover, setDropHover] = useState(false);
  // Deck height — 0 = collapsed, default ~120px (info bar + waveform)
  const DECK_DEFAULT_H = 0; // Start collapsed — auto-expands when a track loads
  const DECK_MIN_H = 0;
  const DECK_MAX_H = 350;
  const [deckHeight, setDeckHeight] = useState(() => {
    try {
      const raw = localStorage.getItem("cadence_prefs");
      if (raw) { const s = JSON.parse(raw); if (typeof s.deckHeight === "number") return s.deckHeight; }
    } catch {} // best-effort
    return DECK_DEFAULT_H;
  });
  const deckDragRef = useRef<{ startY: number; startH: number } | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioEndedRef = useRef<(() => void) | null>(null);
  const animRef  = useRef<number>(0);
  const waveProgressRef = useRef<number>(0); // 60fps progress for waveform viewport scrolling
  const playheadRef = useRef<HTMLDivElement>(null);
  const waveClickRef = useRef<HTMLDivElement>(null);
  const deckRequestRef = useRef<number>(0);  // "latest wins" counter for deck loads
  /** Timeout id for the 30s waveform safety net. Cleared on each new
   *  track load so rapid track-hops don't accumulate stale timers. */
  const deckWaveformTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Token shared with the latest in-flight loadLibrary() call so the
   *  unmount cleanup can short-circuit a slow list_library_tracks. */
  const loadLibraryCancelRef = useRef<{ current: boolean } | null>(null);
  const [waveZoom, setWaveZoom] = useState<number>(() => {
    try {
      const raw = localStorage.getItem("cadence_prefs");
      if (raw) { const s = JSON.parse(raw); if (typeof s.waveZoom === "number" && s.waveZoom >= 1) return s.waveZoom; }
    } catch {}
    return 1;
  });

  // Persist zoom level
  useEffect(() => {
    try {
      const raw = localStorage.getItem("cadence_prefs");
      const prefs = raw ? JSON.parse(raw) : {};
      prefs.waveZoom = waveZoom;
      localStorage.setItem("cadence_prefs", JSON.stringify(prefs));
    } catch {}
  }, [waveZoom]);

  // Real library from backend
  const [libraryTracks, setLibraryTracks] = useState<Track[]>([]);
  const [libLoaded, setLibLoaded] = useState(false);
  const [libLoadError, setLibLoadError] = useState(false);

  // Consume pending edit paths from Health bridge
  useEffect(() => {
    if (!pendingEditPaths || pendingEditPaths.length === 0) return;
    const timer = setTimeout(() => {
      const pathSet = new Set(pendingEditPaths.map(p => p.replace(/\\/g, "/").toLowerCase()));
      const matches = libraryTracks.filter(t => {
        const fp = (t.file_path || t.filePath || "").replace(/\\/g, "/").toLowerCase();
        return pathSet.has(fp);
      });
      if (matches.length > 0) {
        setBatchEditTracks(matches);
      }
      onPendingEditConsumed?.();
    }, 500);
    return () => clearTimeout(timer);
  }, [pendingEditPaths, libraryTracks, onPendingEditConsumed]);

  // Virtual scrolling
  const listRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [listHeight, setListHeight] = useState(600);

  // ── Derive active columns from visibility set + user order ──
  const activeCols = useMemo(() => {
    const visible = ALL_COLUMNS.filter(c => FIXED_COLS.has(c.id) || visibleCols.has(c.id));
    if (colOrder.length === 0) return visible;
    // Sort by colOrder; status always first; unknowns go to end
    const orderMap = new Map(colOrder.map((id, i) => [id, i]));
    return visible.sort((a, b) => {
      if (a.id === "status") return -1;
      if (b.id === "status") return 1;
      const ai = orderMap.get(a.id) ?? 9999;
      const bi = orderMap.get(b.id) ?? 9999;
      return ai - bi;
    });
  }, [visibleCols, colOrder]);

  // Reset scroll and selection when library switches
  // Wrap in startTransition so React can yield to the browser between the
  // state resets and the expensive sourceList/filtered recomputation,
  // preventing the perceptible freeze on large libraries.
  useEffect(() => {
    startTransition(() => {
      setSelectedIdx(null);
      setSelectionAnchor(null);
      setSelectedIdxs(new Set());
      setScrollTop(0);
    });
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [activeLibrary]);

  // ── Build CSS grid template from active columns ──
  const gridTemplate = useMemo(() =>
    activeCols.map(c => {
      const custom = colWidths[c.id];
      if (custom) return `${custom}px`;
      // Flex columns use minmax(0, 1fr) — the `0` min lets the track
      // shrink below the cell's min-content, which keeps the grid total
      // ≤ container width even when titles/artists are unbreakable
      // strings. The original `minmax(${c.min}px, 1fr)` floor was a
      // soft preference that CSS Grid had to violate at narrow widths
      // anyway. `min-width: 0` on `.lp-cell` + ellipsis handles the
      // visual collapse so a column never disappears entirely; it just
      // gets very narrow when there's not enough room.
      return c.flex ? `minmax(0, 1fr)` : `${c.init}px`;
    }).join(" "),
    [activeCols, colWidths]
  );

  // Persist column state helper
  const persistColState = useCallback((patch: Record<string, unknown>) => {
    try {
      const raw = localStorage.getItem("cadence_prefs");
      const stored = raw ? JSON.parse(raw) : {};
      Object.assign(stored, patch);
      localStorage.setItem("cadence_prefs", JSON.stringify(stored));
    } catch {} // best-effort
  }, []);

  // Column toggle handler
  const toggleCol = useCallback((id: string) => {
    if (FIXED_COLS.has(id)) return;
    setVisibleCols(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      persistColState({ visibleCols: [...next] });
      return next;
    });
  }, [persistColState]);

  // Column resize handlers
  const handleResizeStart = useCallback((e: React.MouseEvent, colId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const col = COL_MAP.get(colId);
    if (!col) return;
    resizeStartX.current = e.clientX;
    resizeStartW.current = colWidths[colId] || col.init;
    setResizeCol(colId);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, [colWidths]);

  // Auto-size column on double-click of resize handle
  const handleResizeDblClick = useCallback((e: React.MouseEvent, colId: string) => {
    e.preventDefault();
    e.stopPropagation();
    // Measure the widest content for this column across all visible rows
    const cells = document.querySelectorAll(`[data-col="${colId}"]`);
    let maxW = COL_MAP.get(colId)?.min || 40;
    cells.forEach(cell => {
      const child = cell.firstElementChild as HTMLElement | null;
      if (child) {
        // Temporarily remove overflow constraints to measure natural width
        const prev = (cell as HTMLElement).style.overflow;
        (cell as HTMLElement).style.overflow = "visible";
        maxW = Math.max(maxW, child.scrollWidth + 20); // 20px padding
        (cell as HTMLElement).style.overflow = prev;
      }
    });
    maxW = Math.min(maxW, 600); // upper bound
    setColWidths(prev => {
      const next = { ...prev, [colId]: maxW };
      persistColState({ columnWidths: next });
      return next;
    });
  }, [persistColState]);

  // Resize mousemove/mouseup effect
  useEffect(() => {
    if (!resizeCol) return;
    const col = COL_MAP.get(resizeCol);
    if (!col) return;
    const onMove = (e: MouseEvent) => {
      const delta = e.clientX - resizeStartX.current;
      const newW = Math.max(col.min, resizeStartW.current + delta);
      setColWidths(prev => ({ ...prev, [resizeCol]: newW }));
    };
    const onUp = () => {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      setColWidths(prev => {
        persistColState({ columnWidths: prev });
        return prev;
      });
      setResizeCol(null);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    return () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
  }, [resizeCol, persistColState]);

  // Column drag-and-drop handlers
  const handleColDragStart = useCallback((e: React.DragEvent, colId: string) => {
    if (colId === "status") { e.preventDefault(); return; }
    setDragCol(colId);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", colId);
    dragJustFinished.current = false;

    // Custom drag ghost — small pill that follows cursor naturally
    const ghost = document.createElement("div");
    ghost.textContent = (e.currentTarget as HTMLElement).textContent?.trim() || colId;
    ghost.style.cssText = `
      position: fixed; top: -100px; left: -100px;
      padding: 4px 10px; border-radius: 6px;
      background: rgba(216,92,116,0.85); color: #fff;
      font-size: 11px; font-weight: 700; font-family: var(--font);
      white-space: nowrap; pointer-events: none; z-index: 300;
    `;
    document.body.appendChild(ghost);
    e.dataTransfer.setDragImage(ghost, ghost.offsetWidth / 2, ghost.offsetHeight / 2);
    requestAnimationFrame(() => document.body.removeChild(ghost));
  }, []);

  const handleColDragOver = useCallback((e: React.DragEvent, colId: string) => {
    e.preventDefault();
    if (colId !== "status") setDropTarget(colId);
  }, []);

  const handleColDrop = useCallback((e: React.DragEvent, colId: string) => {
    e.preventDefault();
    if (!dragCol || dragCol === colId || colId === "status") {
      setDragCol(null); setDropTarget(null); return;
    }
    // Build new order from current activeCols
    const order = activeCols.map(c => c.id);
    const fromIdx = order.indexOf(dragCol);
    const toIdx = order.indexOf(colId);
    if (fromIdx >= 0 && toIdx >= 0) {
      order.splice(fromIdx, 1);
      order.splice(toIdx, 0, dragCol);
      setColOrder(order);
      persistColState({ columnOrder: order });
    }
    setDragCol(null); setDropTarget(null);
    dragJustFinished.current = true;
    setTimeout(() => { dragJustFinished.current = false; }, 50);
  }, [dragCol, activeCols, persistColState]);

  const handleColDragEnd = useCallback(() => {
    setDragCol(null); setDropTarget(null);
  }, []);

  // ── Map raw backend tracks into Track objects ──
  const mapRawTracks = useCallback((tracks: RawLibraryTrack[]): Track[] => {
    return tracks.map((t: RawLibraryTrack, i: number) => ({
      title: t.title || pathBasename(t.file_path),
      artist: t.artist || "",
      album: t.album || undefined,
      genre: t.genre || undefined,
      bpm: t.bpm && t.bpm !== "0" && t.bpm !== "0.00" ? t.bpm : "",
      key: t.key ? (toCamelot(t.key) || t.key) : "",
      musicalKey: t.key ? toMusical(t.key) : undefined,
      duration: t.duration || "",
      source: (t.source === "rb" || t.source === "sr" || t.source === "rb+sr" ? t.source : "rb") as Track["source"],
      quality: t.bitrate ? (t.bitrate >= 900 ? "FLAC" : `${t.bitrate}`) : "",
      bitrate: t.bitrate,
      sampleRate: t.sample_rate,
      channels: t.channels,
      rating: t.rating,
      dateAdded: t.date_added,
      playCount: t.play_count,
      cueCount: t.cue_count,
      loopCount: t.loop_count,
      gridStatus: t.grid_status as Track["gridStatus"],
      energy: t.energy,
      danceability: t.danceability,
      valence: t.valence,
      color: t.color,
      label: t.label,
      remixer: t.remixer,
      year: t.year,
      comment: t.comment,
      trackNumber: (t as unknown as Record<string, unknown>).track_number as number | null ?? null,
      analyzed: (t.cue_count ?? 0) > 0 || (t.grid_status && t.grid_status !== "none") || t.energy != null
        ? ((t.grid_status === "partial") ? "partial" : "yes")
        : "no",
      fileType: t.file_path?.split(".").pop()?.toUpperCase(),
      fileSize: t.file_size ? `${(t.file_size / 1048576).toFixed(1)} MB` : undefined,
      dateModified: (t as unknown as Record<string, unknown>).date_modified as string ?? undefined,
      warn: t.bitrate != null && t.bitrate > 0 && t.bitrate < 256,
      seed: i,
      file_path: t.file_path,
      _normPath: normalizePath(t.file_path),
    }));
  }, []);

  // ── Load library tracks — use preloaded data if available, otherwise fetch ──
  const loadLibrary = useCallback(() => {
    setLibLoadError(false);
    if (preloadedTracks && preloadedTracks.length > 0) {
      setLibraryTracks(mapRawTracks(preloadedTracks));
      setLibLoaded(true);
    } else {
      // Cancel-on-unmount so a slow load that finishes after the user
      // navigates away doesn't call setLibraryTracks on an unmounted
      // tree (React dev warning + leaked 50K-track closure on big
      // libraries). The check fires inside .then / .catch; if cancelled
      // we drop the result silently.
      //
      // Race fix (audit feedback 2026-05-26): if loadLibrary is called
      // again before the cleanup fires (e.g. rapid prop change to
      // preloadedTracks / mapRawTracks / toast), flip the PREVIOUS
      // token's cancelled flag before installing a new one. Otherwise
      // the first call's closure keeps reading `false` from its own
      // captured object and both setState paths race.
      if (loadLibraryCancelRef.current) {
        loadLibraryCancelRef.current.current = true;
      }
      const cancelled = { current: false };
      loadLibraryCancelRef.current = cancelled;
      invoke<RawLibraryTrack[]>("list_library_tracks")
        .then(tracks => {
          if (cancelled.current) return;
          setLibraryTracks(mapRawTracks(tracks));
          setLibLoaded(true);
        })
        .catch((e) => {
          if (cancelled.current) return;
          if (import.meta.env.DEV) console.error("[library] Failed to load tracks:", e);
          setLibLoaded(true);
          setLibLoadError(true);
          toast.error("Failed to load library", e instanceof Error ? e.message : "Check your library path in Settings.");
        });
    }
  }, [preloadedTracks, mapRawTracks, toast]);
  useEffect(() => {
    loadLibrary();
    return () => {
      // Mark the in-flight loadLibrary's `cancelled` token. Any pending
      // list_library_tracks promise will short-circuit in its then/catch.
      if (loadLibraryCancelRef.current) loadLibraryCancelRef.current.current = true;
    };
  }, [loadLibrary]);

  // ── Audio playback: smooth 60fps playhead via direct DOM, throttled React state for time display ──
  useEffect(() => {
    if (!deck?.playing) return;
    let lastStateUpdate = 0;
    const tick = (now: number) => {
      const audio = audioRef.current;
      const wf = deckRef.current?.waveform;
      if (!audio || !wf || wf.duration_secs <= 0) {
        animRef.current = requestAnimationFrame(tick);
        return;
      }
      const progress = Math.min(1, audio.currentTime / wf.duration_secs);
      waveProgressRef.current = progress;

      // GPU-composited playhead update at 60fps (bypasses React)
      if (playheadRef.current && waveClickRef.current) {
        const waveW = waveClickRef.current.offsetWidth;
        const zoom = waveZoom;
        const visibleFrac = 1 / zoom;
        const halfVisible = visibleFrac / 2;
        const center = Math.max(halfVisible, Math.min(1 - halfVisible, progress));
        const startFrac = center - halfVisible;
        const rel = (progress - startFrac) / visibleFrac;
        if (rel >= 0 && rel <= 1) {
          playheadRef.current.style.transform = `translateX(${rel * waveW}px)`;
          playheadRef.current.style.display = "";
        } else {
          playheadRef.current.style.display = "none";
        }
      }

      // React state update at ~10fps for time display only
      if (now - lastStateUpdate > 100) {
        lastStateUpdate = now;
        setDeck(prev => prev ? { ...prev, currentTime: audio.currentTime } : prev);
      }
      animRef.current = requestAnimationFrame(tick);
    };
    animRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animRef.current);
  }, [deck?.playing, waveZoom]);

  useEffect(() => () => {
    if (audioRef.current) {
      if (audioEndedRef.current) audioRef.current.removeEventListener("ended", audioEndedRef.current);
      audioRef.current.pause(); audioRef.current.remove(); audioRef.current = null;
    }
    audioEndedRef.current = null;
  }, []);

  // ── Source selection ──
  const realTracks: Track[] = useMemo(() =>
    topTracks.map((t, i) => ({
      title: t.title || "", artist: t.artist || "",
      bpm: t.bpm || "", key: t.key ? (toCamelot(t.key) || t.key) : "", musicalKey: t.key || undefined, quality: "", seed: i + 100,
      file_path: t.file_path,
      _normPath: normalizePath(t.file_path),
    })), [topTracks]);

  const isRecentView = activeView === "library-recent";
  const activeSourceKey = activeLibrary === "all" ? "all"
    : activeLibrary === "rekordbox" ? "rb" : "sr";
  const allTracks = isRecentView && realTracks.length > 0 ? realTracks
    : libraryTracks;

  // Source filtering + deduplication for "All Libraries" mode
  // Uses pre-computed _normPath to avoid O(n) regex work per switch.
  const sourceList = useMemo(() => {
    let list: Track[];
    if (activeSourceKey === "all") {
      // Deduplicate by file path: if same file exists in both rb and sr, merge into one "rb+sr" entry
      const byPath = new Map<string, Track>();
      for (const t of allTracks) {
        const fp = t._normPath || `__seed_${t.seed}`;
        const existing = byPath.get(fp);
        if (existing) {
          // Track exists in both libraries — mark as "rb+sr"
          if (existing.source !== "rb+sr") {
            byPath.set(fp, { ...existing, source: "rb+sr" });
          }
        } else {
          byPath.set(fp, t);
        }
      }
      list = Array.from(byPath.values());
    } else {
      list = allTracks.filter(t => !t.source || t.source === activeSourceKey);
    }
    // Playlist filtering via membershipPaths (canonical normalized paths from backend)
    if (activeView === "library-playlist" && membershipPaths && membershipPaths.size > 0) {
      list = list.filter(t => t._normPath && membershipPaths.has(t._normPath));
    } else if (activeView === "library-playlist" && playlistFilter && playlistFilter.length > 0) {
      const pathSet = new Set(playlistFilter.map(p => normalizePath(p)));
      list = list.filter(t => t._normPath && pathSet.has(t._normPath));
    }
    return list;
  }, [allTracks, activeSourceKey, activeView, playlistFilter, membershipPaths]);

  // ── Library stats (deferred until panel is visible) ──
  const stats = useMemo(() => {
    if (!showStats) return null;
    const tracks = sourceList;
    const total = tracks.length;
    if (total === 0) return null;

    // Genre distribution
    const genres = new Map<string, number>();
    for (const t of tracks) {
      const g = t.genre?.trim() || "Unknown";
      genres.set(g, (genres.get(g) || 0) + 1);
    }
    const topGenres = [...genres.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);

    // BPM distribution (buckets)
    const bpmBuckets = new Map<string, number>();
    let bpmMin = Infinity, bpmMax = 0, bpmCount = 0;
    for (const t of tracks) {
      const bpm = parseFloat(t.bpm);
      if (!isNaN(bpm) && bpm > 0) {
        bpmMin = Math.min(bpmMin, bpm);
        bpmMax = Math.max(bpmMax, bpm);
        bpmCount++;
        const bucket = `${Math.floor(bpm / 10) * 10}–${Math.floor(bpm / 10) * 10 + 9}`;
        bpmBuckets.set(bucket, (bpmBuckets.get(bucket) || 0) + 1);
      }
    }
    const topBpmBuckets = [...bpmBuckets.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

    // Key distribution
    const keys = new Map<string, number>();
    for (const t of tracks) {
      const k = t.key?.trim();
      if (k) keys.set(k, (keys.get(k) || 0) + 1);
    }
    const topKeys = [...keys.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);

    // Format/quality breakdown
    const formats = new Map<string, number>();
    for (const t of tracks) {
      const fmt = t.quality || t.fileType || "Unknown";
      formats.set(fmt, (formats.get(fmt) || 0) + 1);
    }
    const topFormats = [...formats.entries()].sort((a, b) => b[1] - a[1]);

    // Source split
    let rbCount = 0, srCount = 0, bothCount = 0;
    for (const t of tracks) {
      if (t.source === "rb+sr") bothCount++;
      else if (t.source === "rb") rbCount++;
      else if (t.source === "sr") srCount++;
    }

    // Total duration
    let totalSecs = 0;
    for (const t of tracks) {
      if (t.duration) {
        const parts = t.duration.split(":").map(Number);
        if (parts.length === 2) totalSecs += parts[0] * 60 + parts[1];
        else if (parts.length === 3) totalSecs += parts[0] * 3600 + parts[1] * 60 + parts[2];
      }
    }
    const totalHrs = Math.floor(totalSecs / 3600);
    const totalMins = Math.floor((totalSecs % 3600) / 60);

    return {
      total, topGenres, topBpmBuckets,
      bpmMin: bpmCount > 0 ? Math.round(bpmMin) : null,
      bpmMax: bpmCount > 0 ? Math.round(bpmMax) : null,
      topKeys, topFormats,
      rbCount, srCount, bothCount,
      totalHrs, totalMins,
    };
  }, [sourceList, showStats]);

  // DEV-only: membership matching diagnostics
  useEffect(() => {
    if (!import.meta.env.DEV || !membershipPaths || membershipLoading) return;
    const membershipCount = membershipPaths.size;
    const libSourceTracks = allTracks.filter(t => !t.source || t.source === activeSourceKey);
    const trackPathSet = new Set(libSourceTracks.map(t => t._normPath));
    const matchedCount = [...membershipPaths].filter(p => trackPathSet.has(p)).length;
    const unmatched = [...membershipPaths].filter(p => !trackPathSet.has(p));
    if (import.meta.env.DEV) {
      console.log(
        `[Cadence] Playlist membership: ${membershipCount} paths, ${matchedCount} matched, ${unmatched.length} unmatched`
      );
      if (unmatched.length > 0) {
        console.log("[Cadence] First 10 unmatched membership paths:", unmatched.slice(0, 10));
      }
      if (matchedCount === 0 && membershipCount > 0) {
        console.warn(
          "[Cadence] ⚠ likely normalization mismatch — 0 tracks matched from",
          membershipCount,
          "membership paths. Sample Track.file_path values:",
          libSourceTracks.slice(0, 5).map(t => t.file_path || t.filePath),
          "Sample membership paths:",
          [...membershipPaths].slice(0, 5)
        );
      }
    }
  }, [membershipPaths, membershipLoading, allTracks, activeSourceKey]);

  // ── Filter (search) — only reruns when search text or source list changes ──
  const searchFiltered = useMemo(() => {
    const q = search.toLowerCase();
    if (!q) return sourceList;
    return sourceList.filter(t =>
      t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q) ||
      (t.album?.toLowerCase().includes(q)) || (t.genre?.toLowerCase().includes(q)) ||
      t.bpm.includes(q) || t.key.toLowerCase().includes(q) ||
      (t.label?.toLowerCase().includes(q)) || (t.comment?.toLowerCase().includes(q))
    );
  }, [search, sourceList]);

  // ── Sort — only reruns when filtered base, sort column, or direction changes ──
  // Splitting filter/sort avoids O(n log n) re-sort when only search text changes
  // with identical results, and avoids O(n) re-filter when only sort params change.
  // Track compatibility scores (computed when deck has a track)
  const matchScores = useMemo(() => {
    if (!deck?.track) return new Map<string, number>();
    const dt = deck.track;
    const deckBpm = parseFloat(dt.bpm || "0");
    const deckKey = dt.key || "";
    const deckEnergy = dt.energy ?? null;
    const deckGenre = (dt.genre || "").toLowerCase();

    const scores = new Map<string, number>();
    for (const t of libraryTracks) {
      const fp = t.file_path || t.filePath || "";
      if (fp === (dt.file_path || dt.filePath || "")) continue;

      let score = 0;
      if (deckKey && t.key && isKeyCompatible(deckKey, t.key)) score += 40;
      if (deckBpm > 0 && t.bpm) {
        const trackBpm = parseFloat(t.bpm);
        if (trackBpm > 0) score += Math.round((Math.min(deckBpm, trackBpm) / Math.max(deckBpm, trackBpm)) * 30);
      }
      if (deckEnergy != null && t.energy != null) score += Math.max(0, 15 - Math.round(Math.abs(deckEnergy - t.energy) / 7));
      if (deckGenre && t.genre && (t.genre as string).toLowerCase() === deckGenre) score += 15;

      if (score > 0) scores.set(fp, score);
    }
    return scores;
  }, [deck?.track, libraryTracks]);

  // Attach match scores to tracks for sorting
  const tracksWithMatch = useMemo(() => {
    if (matchScores.size === 0) return searchFiltered;
    return searchFiltered.map(t => {
      const fp = t.file_path || t.filePath || "";
      const score = matchScores.get(fp) ?? 0;
      return score > 0 ? { ...t, match: score } : t;
    });
  }, [searchFiltered, matchScores]);

  // Apply BPM proximity filter if active
  const bpmFiltered = useMemo(() => {
    if (!bpmFilterActive || !deck?.track?.bpm) return tracksWithMatch;
    const deckBpm = parseFloat(deck.track.bpm);
    if (!deckBpm || deckBpm <= 0) return searchFiltered;
    const lo = deckBpm * 0.95;
    const hi = deckBpm * 1.05;
    return tracksWithMatch.filter(t => {
      const bpm = parseFloat(t.bpm);
      return bpm > 0 && bpm >= lo && bpm <= hi;
    });
  }, [searchFiltered, bpmFilterActive, deck?.track?.bpm]);

  // Apply harmonic key filter from Camelot wheel
  const harmonyFiltered = useMemo(() => {
    if (!harmonyFilter) return bpmFiltered;
    const compat = getCompatibleKeys(harmonyFilter);
    return bpmFiltered.filter(t => {
      if (!t.key) return false;
      const cam = toCamelot(t.key);
      return compat.has(cam);
    });
  }, [bpmFiltered, harmonyFilter]);

  const filtered = useMemo(() =>
    sortTracks(harmonyFiltered, sortCol, sortDir, sortKeys.slice(1)),
    [harmonyFiltered, sortKeys],
  );

  // Clear selection when the filtered list changes (sort, search, or source change)
  useEffect(() => {
    startTransition(() => {
      setSelectedIdx(null);
      setSelectionAnchor(null);
      setSelectedIdxs(new Set());
    });
  }, [searchFiltered, sortKeys]);

  // Track Info follows focused row when open (Quick Look pattern)
  useEffect(() => {
    if (infoTrack && selectedIdx !== null && filtered[selectedIdx]) {
      const t = filtered[selectedIdx];
      if (t.file_path !== infoTrack.file_path) {
        setInfoTrack(t);
      }
    }
  }, [selectedIdx, filtered, infoTrack]);

  const rowH = prefs.trackDensity === "compact" ? 28 : prefs.trackDensity === "spacious" ? 48 : 36;

  // Virtual scrolling — only render visible rows + buffer
  const OVERSCAN = 15;
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const ro = new ResizeObserver(entries => {
      for (const e of entries) setListHeight(e.contentRect.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  const totalHeight = filtered.length * rowH;
  const startIdx = Math.max(0, Math.floor(scrollTop / rowH) - OVERSCAN);
  const visibleCount = Math.ceil(listHeight / rowH) + OVERSCAN * 2;
  const endIdx = Math.min(filtered.length, startIdx + visibleCount);
  const visibleRows = filtered.slice(startIdx, endIdx);
  const offsetY = startIdx * rowH;

  // ── Deck handlers ──
  const deckRef = useRef(deck);
  deckRef.current = deck;

  const loadTrackIntoDeck = useCallback((track: Track) => {
    // Prevent double-trigger: same track already loaded/loading
    if (deckRef.current?.track?.file_path === track.file_path && deckRef.current?.track?.seed === track.seed) return;

    // Cancel previous audio + animation
    if (audioRef.current) {
      if (audioEndedRef.current) audioRef.current.removeEventListener("ended", audioEndedRef.current);
      const oldSrc = audioRef.current.src;
      audioRef.current.pause(); audioRef.current.remove(); audioRef.current = null;
      if (oldSrc.startsWith("blob:")) URL.revokeObjectURL(oldSrc);
    }
    audioEndedRef.current = null;
    cancelAnimationFrame(animRef.current);

    // "Latest wins" — bump counter; stale results will be ignored
    const reqId = ++deckRequestRef.current;
    // Clear the previous track's 30s waveform-fallback timer so its
    // setDeck closure doesn't fire against the new track. (Stale-result
    // guard above would also drop it, but freeing the timer avoids the
    // pinned closure on rapid track hops in long DJ sessions.)
    if (deckWaveformTimeoutRef.current) {
      clearTimeout(deckWaveformTimeoutRef.current);
      deckWaveformTimeoutRef.current = null;
    }

    setDeck({ track, waveform: null, loading: true, playing: false, currentTime: 0 });

    // Auto-expand deck if collapsed
    if (deckHeight === 0) {
      setDeckHeight(160);
      try {
        const raw = localStorage.getItem("cadence_prefs");
        const stored = raw ? JSON.parse(raw) : {};
        stored.deckHeight = 160;
        localStorage.setItem("cadence_prefs", JSON.stringify(stored));
      } catch {} // best-effort
    }

    // Record to play history (persisted in localStorage, max 50)
    try {
      const histRaw = localStorage.getItem("cadence_play_history");
      const hist: { path: string; title: string; artist: string; time: number }[] = histRaw ? JSON.parse(histRaw) : [];
      const fp = track.file_path || track.filePath || "";
      hist.unshift({ path: fp, title: track.title || "", artist: track.artist || "", time: Date.now() });
      // Dedupe by path, keep latest 50
      const seen = new Set<string>();
      const deduped = hist.filter(h => { if (seen.has(h.path)) return false; seen.add(h.path); return true; }).slice(0, 50);
      localStorage.setItem("cadence_play_history", JSON.stringify(deduped));
    } catch {} // best-effort

    // Zoom persists across track changes (saved to localStorage)

    if (track.file_path) {
      const filePath = track.file_path; // capture for closures
      if (import.meta.env.DEV) console.log("[deck] loading track:", filePath);
      // Load waveform (ANLZ → cache → FFT fallback) and ANLZ data (cues + beats) in parallel
      invoke<WaveformData>("analyze_waveform", { filePath })
        .then(wf => {
          if (deckRequestRef.current !== reqId) return;  // stale
          // "pending" means FFT is running in background — keep loading spinner
          // visible until waveform_ready event fires with real data.
          const isPending = wf.source === "pending" || wf.bass.length === 0;
          setDeck(prev => prev ? { ...prev, waveform: isPending ? null : wf, loading: isPending } : prev);
          // Safety timeout: if background FFT doesn't deliver within 30s, show error
          if (isPending) {
            // Clear any prior 30s timer first so rapid track-hops don't
            // accumulate stale timers each holding a setDeck closure.
            if (deckWaveformTimeoutRef.current) {
              clearTimeout(deckWaveformTimeoutRef.current);
            }
            deckWaveformTimeoutRef.current = setTimeout(() => {
              deckWaveformTimeoutRef.current = null;
              if (deckRequestRef.current !== reqId) return;
              setDeck(prev => prev?.loading ? { ...prev, loading: false, waveformError: true } : prev);
            }, 30_000);
          }
        })
        .catch(() => {
          if (deckRequestRef.current !== reqId) return;
          setDeck(prev => prev ? { ...prev, loading: false, waveformError: true } : prev);
        });
      invoke<AnlzData | null>("get_anlz_data", { filePath })
        .then(anlz => {
          if (deckRequestRef.current !== reqId || !anlz) return;
          setDeck(prev => prev ? { ...prev, cues: anlz.cues, beats: anlz.beats } : prev);
        })
        .catch(() => {}); // best-effort — cues/beats are optional
      // Load audio via Rust command — read file, base64 encode, create blob URL
      const audio = document.createElement("audio");
      audio.style.display = "none";
      document.body.appendChild(audio);
      const onEnded = () => setDeck(prev => prev ? { ...prev, playing: false, currentTime: 0 } : prev);
      audio.addEventListener("ended", onEnded);
      audioEndedRef.current = onEnded;
      audioRef.current = audio;
      audio.preload = "auto";

      // ── Audio loading with automatic fallback ──
      // Strategy: try asset protocol URL first (zero IPC overhead).
      // If the audio element fails to load (wrong scope, encoding, etc.),
      // fall back to reading bytes via Rust IPC and creating a blob URL.
      let triedFallback = false;

      // {once: true} matches the canplay pattern below: this listener
      // self-removes after the first error so a subsequent audio.load()
      // retry (or a second error on the same element) can't double-fire
      // the fallback / double-toast.
      audio.addEventListener("error", () => {
        if (!triedFallback && deckRequestRef.current === reqId) {
          // Asset protocol failed — try IPC blob fallback
          triedFallback = true;
          if (import.meta.env.DEV) console.warn("[deck] asset URL failed, trying IPC fallback for:", filePath);
          invoke<number[]>("get_audio_data", { filePath })
            .then(bytes => {
              if (deckRequestRef.current !== reqId) return;
              const ext = filePath.split(".").pop()?.toLowerCase() ?? "";
              const mime = ({ mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", flac: "audio/flac", wav: "audio/wav", aiff: "audio/aiff", ogg: "audio/ogg", opus: "audio/opus" } as Record<string, string>)[ext] || "audio/mpeg";
              const blob = new Blob([new Uint8Array(bytes)], { type: mime });
              audio.src = URL.createObjectURL(blob);
              audio.load();
            })
            .catch(err => {
              if (import.meta.env.DEV) console.error("[deck] IPC fallback also failed:", err);
              toast.error("Audio file can't be opened", "Check if the file has been moved or removed, then try locating it in Health.");
              if (deckRequestRef.current === reqId) {
                setDeck(prev => prev ? { ...prev, loading: false } : prev);
              }
            });
        } else if (triedFallback) {
          // Both paths failed
          toast.error("Audio file can't be opened", "Check if the file has been moved or removed, then try locating it in Health.");
          if (deckRequestRef.current === reqId) {
            setDeck(prev => prev ? { ...prev, loading: false } : prev);
          }
        }
      }, { once: true });

      // Try asset protocol first
      const assetUrl = convertFileSrc(filePath);
      audio.src = assetUrl;
      audio.load();
      if (import.meta.env.DEV) console.log("[deck] asset URL:", assetUrl);
    } else {
      setDeck(prev => prev ? { ...prev, loading: false } : prev);
    }
  }, []); // stable identity — guard uses deckRef

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    const d = deckRef.current;
    if (!d || !audio) return;
    if (import.meta.env.DEV) console.log("[deck] togglePlay:", { paused: audio.paused, readyState: audio.readyState, duration: audio.duration });
    if (!audio.paused) {
      // Currently playing — pause
      audio.pause();
      setDeck(prev => prev ? { ...prev, playing: false } : prev);
    } else {
      // Currently paused — play
      const markPlaying = () => setDeck(prev => prev ? { ...prev, playing: true } : prev);
      if (audio.readyState >= 2) {
        audio.play().then(markPlaying).catch(err => {
          if (import.meta.env.DEV) console.error("[deck] play failed:", err);
        });
      } else {
        // Audio not ready yet — wait for canplay then auto-play
        if (import.meta.env.DEV) console.warn("[deck] audio not ready, readyState:", audio.readyState, "— waiting for canplay");
        audio.addEventListener("canplay", () => {
          audio.play().then(markPlaying).catch(e => {
            if (import.meta.env.DEV) console.error("[deck] play on canplay failed:", e);
          });
        }, { once: true });
        // Retry load in case it stalled
        if (audio.readyState === 0) audio.load();
      }
    }
  }, []);

  const handleWaveformClick = useCallback((e: React.MouseEvent) => {
    if (!deck?.waveform || !audioRef.current || !waveClickRef.current) return;
    const rect = waveClickRef.current.getBoundingClientRect();
    const clickPct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    // When zoomed, clickPct maps to the visible portion, not the full track
    const visibleFrac = 1 / waveZoom;
    const halfVisible = visibleFrac / 2;
    const playPct = deck.waveform.duration_secs > 0 ? deck.currentTime / deck.waveform.duration_secs : 0;
    const center = Math.max(halfVisible, Math.min(1 - halfVisible, playPct));
    const startFrac = center - halfVisible;
    const actualPct = startFrac + clickPct * visibleFrac;
    audioRef.current.currentTime = Math.max(0, Math.min(deck.waveform.duration_secs, actualPct * deck.waveform.duration_secs));
    setDeck(prev => prev ? { ...prev, currentTime: audioRef.current!.currentTime } : prev);
  }, [deck, waveZoom]);

  // Max zoom: don't zoom in tighter than 16 bars visible.
  // 16 bars = 64 beats. At BPM b, that's 64 * (60/b) seconds.
  // Max zoom = duration / (64 * 60/bpm). Falls back to 16x if no BPM.
  // Previously read deckRef.current with deps on `deck.*` and a lint
  // disable — fragile (recompute timing depended on deckRef.current
  // being assigned in sync with the deck state value). Now reads
  // `deck` directly so the dependency graph matches the data flow.
  const maxZoom = useMemo(() => {
    const dur = deck?.waveform?.duration_secs ?? 0;
    const bpm = deck ? parseFloat(deck.track.bpm) || 0 : 0;
    if (dur <= 0) return 16;
    if (bpm <= 0) return Math.min(16, dur / 10); // fallback: min 10s visible
    const sixteenBarsSec = 64 * (60 / bpm);
    return Math.max(1, Math.min(32, dur / sixteenBarsSec));
  }, [deck]);

  const handleWaveformWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    setWaveZoom(prev => {
      const delta = e.deltaY < 0 ? 1.25 : 0.8; // scroll up = zoom in
      // Clamp: 1x (full track) to maxZoom (16-bar minimum view)
      return Math.max(1, Math.min(maxZoom, prev * delta));
    });
  }, [maxZoom]);

  const ejectDeck = useCallback(() => {
    if (audioRef.current) {
      if (audioEndedRef.current) audioRef.current.removeEventListener("ended", audioEndedRef.current);
      audioRef.current.pause(); audioRef.current.remove(); audioRef.current = null;
    }
    audioEndedRef.current = null;
    cancelAnimationFrame(animRef.current);
    ++deckRequestRef.current;  // invalidate any in-flight waveform request
    setDeck(null);
  }, []);

  // Keyboard shortcuts: arrows, Cmd+A, Space, Enter, Home/End, Page
  const filteredRef = useRef(filtered);
  filteredRef.current = filtered;
  const togglePlayRef = useRef(togglePlay);
  togglePlayRef.current = togglePlay;
  const selectedIdxRef = useRef(selectedIdx);
  selectedIdxRef.current = selectedIdx;
  const selectedIdxsRef = useRef(selectedIdxs);
  selectedIdxsRef.current = selectedIdxs;
  const anchorRef = useRef(selectionAnchor);
  anchorRef.current = selectionAnchor;
  const loadTrackRef = useRef(loadTrackIntoDeck);
  loadTrackRef.current = loadTrackIntoDeck;
  const infoTrackRef = useRef(infoTrack);
  infoTrackRef.current = infoTrack;

  // Scroll a track index into view within the virtual list
  const scrollToIdx = useCallback((idx: number) => {
    const el = listRef.current;
    if (!el) return;
    const top = idx * rowH;
    const bottom = top + rowH;
    if (top < el.scrollTop) {
      el.scrollTop = top;
    } else if (bottom > el.scrollTop + el.clientHeight) {
      el.scrollTop = bottom - el.clientHeight;
    }
  }, [rowH]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!activeView.startsWith("library")) return;
      const meta = e.metaKey || e.ctrlKey;
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;

      // Escape: close info panel if open
      if (e.key === "Escape" && infoTrackRef.current) {
        setInfoTrack(null);
        return;
      }

      const len = filteredRef.current.length;
      if (len === 0) return;
      const cur = selectedIdxRef.current ?? -1;
      const pageSize = Math.max(1, Math.floor((listRef.current?.clientHeight ?? 400) / rowH) - 1);

      // Helper: build range selection from anchor to target
      const selectRange = (target: number) => {
        const anchor = anchorRef.current ?? cur;
        const lo = Math.min(anchor, target), hi = Math.max(anchor, target);
        const n = new Set<number>();
        for (let s = lo; s <= hi; s++) n.add(s);
        setSelectedIdxs(n);
        setSelectedIdx(target);
        scrollToIdx(target);
      };

      // Arrow navigation
      if (e.key === "ArrowDown") {
        e.preventDefault();
        const next = Math.min(cur + 1, len - 1);
        if (e.shiftKey) {
          selectRange(next);
        } else {
          setSelectionAnchor(next);
          setSelectedIdx(next);
          setSelectedIdxs(new Set([next]));
          scrollToIdx(next);
        }
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        const next = Math.max(cur <= 0 ? 0 : cur - 1, 0);
        if (e.shiftKey) {
          selectRange(next);
        } else {
          setSelectionAnchor(next);
          setSelectedIdx(next);
          setSelectedIdxs(new Set([next]));
          scrollToIdx(next);
        }
        return;
      }
      if (e.key === "Home") {
        e.preventDefault();
        setSelectedIdx(0); setSelectionAnchor(0); setSelectedIdxs(new Set([0]));
        scrollToIdx(0);
        return;
      }
      if (e.key === "End") {
        e.preventDefault();
        const last = len - 1;
        setSelectedIdx(last); setSelectionAnchor(last); setSelectedIdxs(new Set([last]));
        scrollToIdx(last);
        return;
      }
      if (e.key === "PageDown") {
        e.preventDefault();
        const next = Math.min(cur + pageSize, len - 1);
        setSelectedIdx(next); setSelectionAnchor(next); setSelectedIdxs(new Set([next]));
        scrollToIdx(next);
        return;
      }
      if (e.key === "PageUp") {
        e.preventDefault();
        const next = Math.max(cur - pageSize, 0);
        setSelectedIdx(next); setSelectionAnchor(next); setSelectedIdxs(new Set([next]));
        scrollToIdx(next);
        return;
      }
      // Enter: load selected track into deck
      if (e.key === "Enter" && !meta && cur >= 0 && cur < len) {
        e.preventDefault();
        loadTrackRef.current(filteredRef.current[cur]);
        return;
      }
      // Delete/Backspace: prompt to remove selected tracks
      if ((e.key === "Delete" || e.key === "Backspace") && !meta && selectedIdxsRef.current.size > 0) {
        e.preventDefault();
        const tracks = [...selectedIdxsRef.current].map(idx => filteredRef.current[idx]).filter(Boolean);
        if (tracks.length > 0) setRemoveDialog({ tracks, action: "refs" });
        return;
      }
      // i: toggle Track Info panel for focused track (macOS Quick Look pattern)
      if (e.key === "i" && !meta && !e.shiftKey && cur >= 0 && cur < len) {
        e.preventDefault();
        const track = filteredRef.current[cur];
        setInfoTrack(prev => prev?.file_path === track.file_path ? null : track);
        return;
      }
      // Cmd+A: select all
      if (meta && e.key === "a") {
        e.preventDefault();
        const all = new Set(filteredRef.current.map((_, i) => i));
        setSelectedIdx(0);
        setSelectedIdxs(all);
        return;
      }
      // A: analyze selected track(s) — BPM, key, energy, cues
      if (e.key === "a" && !meta && !e.shiftKey && !e.ctrlKey) {
        e.preventDefault();
        const selected = [...(selectedIdxsRef.current || new Set())];
        const tracks = selected.map(i => filteredRef.current[i]).filter(Boolean);
        if (tracks.length === 0 && cur >= 0) {
          const t = filteredRef.current[cur];
          if (t) tracks.push(t);
        }
        if (tracks.length > 0) {
          toast.info(`Analyzing ${tracks.length} track${tracks.length > 1 ? "s" : ""}...`);
          Promise.all(
            tracks.map(t =>
              invoke("analyze_track_full", { filePath: t.file_path }).catch(() => null)
            )
          ).then(results => {
            const ok = results.filter(Boolean).length;
            if (ok > 0) toast.success(`Analysis complete — ${ok} track${ok > 1 ? "s" : ""} updated`);
            else toast.error("Analysis failed — could not process tracks");
          });
        }
        return;
      }
      // Space: play/pause
      if (e.key === " " && !meta) {
        e.preventDefault();
        togglePlayRef.current();
        return;
      }
      // ← → : seek ±5s when deck is loaded
      if (e.key === "ArrowLeft" && deckRef.current && audioRef.current) {
        e.preventDefault();
        audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - 5);
        return;
      }
      if (e.key === "ArrowRight" && deckRef.current && audioRef.current) {
        e.preventDefault();
        const dur = deckRef.current.waveform?.duration_secs ?? audioRef.current.duration ?? 0;
        audioRef.current.currentTime = Math.min(dur, audioRef.current.currentTime + 5);
        return;
      }
      // + / - / = : zoom in/out when deck is loaded
      if ((e.key === "=" || e.key === "+") && !meta && deckRef.current) {
        e.preventDefault();
        setWaveZoom(prev => Math.min(32, prev * 1.25));
        return;
      }
      if (e.key === "-" && !meta && deckRef.current) {
        e.preventDefault();
        setWaveZoom(prev => Math.max(1, prev * 0.8));
        return;
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [activeView, rowH, scrollToIdx]);

  // ── Waveform silent upgrade listener ──
  // When background FFT finishes, swap in the high-res V3 waveform
  useEffect(() => {
    const unlistenPromise = listen<{ file_path: string; waveform: WaveformData }>("waveform_ready", (event) => {
      const deckTrack = deckRef.current?.track;
      if (!deckTrack) return;
      const deckPath = deckTrack.file_path || (deckTrack as any).filePath || "";
      if (event.payload.file_path === deckPath) {
        setDeck(prev => prev ? { ...prev, waveform: event.payload.waveform, loading: false, waveformError: false } : prev);
      }
    });
    return () => { unlistenPromise.then(fn => fn()); };
  }, []);

  // Background auto-analysis disabled — was causing CPU saturation on large libraries.
  // Use the manual "Analyze" button in the status bar or keyboard shortcut A instead.


  // Deck resize — drag the bar between deck and column headers
  const handleDeckResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    deckDragRef.current = { startY: e.clientY, startH: deckHeight };
    document.body.style.cursor = "row-resize";
    document.body.style.userSelect = "none";
    const onMove = (ev: MouseEvent) => {
      if (!deckDragRef.current) return;
      const delta = ev.clientY - deckDragRef.current.startY;
      const h = Math.max(DECK_MIN_H, Math.min(DECK_MAX_H, deckDragRef.current.startH + delta));
      setDeckHeight(h);
    };
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      deckDragRef.current = null;
      // persist
      setDeckHeight((h: number) => {
        try {
          const raw = localStorage.getItem("cadence_prefs");
          const stored = raw ? JSON.parse(raw) : {};
          stored.deckHeight = h;
          localStorage.setItem("cadence_prefs", JSON.stringify(stored));
        } catch {} // best-effort
        return h;
      });
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }, [deckHeight]);

  // Double-click the resize bar to toggle collapse/expand
  const toggleDeckCollapse = useCallback(() => {
    setDeckHeight((prev: number) => {
      const next = prev > 0 ? 0 : DECK_DEFAULT_H;
      try {
        const raw = localStorage.getItem("cadence_prefs");
        const stored = raw ? JSON.parse(raw) : {};
        stored.deckHeight = next;
        localStorage.setItem("cadence_prefs", JSON.stringify(stored));
      } catch {} // best-effort
      return next;
    });
  }, []);

  // ── Row + header interactions ──
  const handleRowDragStart = useCallback((e: React.DragEvent, track: Track) => {
    e.dataTransfer.setData("application/x-cadence-track", JSON.stringify(track));
    e.dataTransfer.effectAllowed = "copy";
  }, []);

  const handleDeckDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); setDropHover(false);
    const data = e.dataTransfer.getData("application/x-cadence-track");
    if (data) { try { loadTrackIntoDeck(JSON.parse(data)); } catch (e) { if (import.meta.env.DEV) console.error("[deck] drop parse failed:", e); } }
  }, [loadTrackIntoDeck]);

  const handleHeaderClick = (col: string, e?: React.MouseEvent) => {
    if (dragJustFinished.current) return; // guard: don't sort after drag
    const def = COL_MAP.get(col);
    if (!def?.sortable) return;

    setSortKeys(prev => {
      if (e?.shiftKey) {
        // Shift+click: add/toggle secondary sort (max 3 levels)
        const existingIdx = prev.findIndex(k => k.col === col);
        if (existingIdx >= 0) {
          // Toggle direction of existing key
          const next = [...prev];
          next[existingIdx] = { ...next[existingIdx], dir: next[existingIdx].dir === "asc" ? "desc" : "asc" };
          return next;
        }
        if (prev.length >= 3) return prev; // Max 3 sort levels
        return [...prev, { col, dir: "asc" }];
      }
      // Normal click: replace all with single primary sort
      if (prev.length === 1 && prev[0].col === col) {
        return [{ col, dir: prev[0].dir === "asc" ? "desc" : "asc" }];
      }
      return [{ col, dir: "asc" }];
    });
  };

  // Persist sortKeys to localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem("cadence_prefs");
      const prefs = raw ? JSON.parse(raw) : {};
      prefs.sortKeys = sortKeys;
      localStorage.setItem("cadence_prefs", JSON.stringify(prefs));
    } catch {}
  }, [sortKeys]);

  // Deck computed values
  const deckProgress = deck?.waveform ? Math.min(1, deck.currentTime / deck.waveform.duration_secs) : 0;
  const deckDuration = deck?.waveform?.duration_secs ?? 0;
  const deckBPM = deck ? parseFloat(deck.track.bpm) || 0 : 0;


  // ═══════════════════════════════════════════════════════════════
  //  TRACK REMOVAL HANDLERS
  // ═══════════════════════════════════════════════════════════════
  const getSelectedTracks = useCallback((): Track[] => {
    if (selectedIdxs.size > 0) return Array.from(selectedIdxs).sort((a,b) => a - b).map(i => filtered[i]).filter(Boolean);
    if (selectedIdx !== null && filtered[selectedIdx]) return [filtered[selectedIdx]];
    return [];
  }, [selectedIdxs, selectedIdx, filtered]);

  // ── Library Slice 1: bulk-action handlers extracted so the bar and
  // any other call site share identical semantics. ────────────────
  const [analyzingSelected, setAnalyzingSelected] = useState(false);

  const handleAnalyzeSelected = useCallback(async () => {
    if (analyzingSelected) return;
    const tracks = getSelectedTracks();
    if (tracks.length === 0) return;
    const paths = tracks.map(t => t.file_path || t.filePath || "").filter(Boolean);
    if (paths.length === 0) return;
    const taskId = activity.addTask("analyze", `Analyzing ${paths.length} track${paths.length > 1 ? "s" : ""}`);
    setAnalyzingSelected(true);
    const unlisten = await listen<{ current: number; total: number; track: string }>(
      "batch-analyze-progress",
      (e) => {
        const pct = e.payload.total > 0 ? Math.round((e.payload.current / e.payload.total) * 100) : undefined;
        activity.updateTask(taskId, {
          detail: `${e.payload.current}/${e.payload.total} · ${e.payload.track}`,
          progress: pct,
        });
      }
    );
    try {
      const res = await invoke<{ analyzed?: number; bpmFilled?: number; keyFilled?: number; bpm_filled?: number; key_filled?: number; errors?: number | string[]; total?: number }>(
        "batch_analyze_tracks", { filePaths: paths }
      );
      const bpm = res.bpmFilled ?? res.bpm_filled ?? 0;
      const key = res.keyFilled ?? res.key_filled ?? 0;
      const errCount = Array.isArray(res.errors) ? res.errors.length : (res.errors ?? 0);
      const analyzed = res.analyzed ?? 0;
      const summary = `${bpm} BPM, ${key} key detected`;
      if (errCount > 0 && analyzed === 0) {
        const detail = `${errCount} of ${paths.length} failed`;
        activity.updateTask(taskId, { detail });
        activity.markFailed(taskId, detail);
        toast.error("Batch analysis failed", `${errCount} error${errCount > 1 ? "s" : ""}`);
      } else if (errCount > 0) {
        activity.updateTask(taskId, { detail: `${summary} — ${errCount} error${errCount > 1 ? "s" : ""}` });
        activity.markNeedsReview(
          taskId,
          `Review ${errCount} analyze error${errCount > 1 ? "s" : ""}`,
          "library-all",
          errCount,
        );
        toast.success(
          `Analysis partial — ${summary}`,
          `${errCount} error${errCount > 1 ? "s" : ""}`,
        );
      } else {
        activity.updateTask(taskId, { detail: summary });
        activity.markCompleted(taskId);
        toast.success(`Analysis complete — ${summary}`);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      activity.markFailed(taskId, msg);
      toast.error("Batch analysis failed", msg);
    } finally {
      unlisten();
      setAnalyzingSelected(false);
    }
  }, [analyzingSelected, getSelectedTracks, activity, toast]);

  const handleEditSelected = useCallback(() => {
    const tracks = getSelectedTracks();
    if (tracks.length === 0) return;
    setBatchEditTracks(tracks);
  }, [getSelectedTracks]);

  const handleCopySelected = useCallback(() => {
    const tracks = getSelectedTracks();
    if (tracks.length === 0) return;
    const lines = tracks.map(t => `${t.artist || ""} - ${t.title || ""}`.trim().replace(/^- /, ""));
    navigator.clipboard.writeText(lines.join("\n")).catch(() => { /* best-effort */ });
  }, [getSelectedTracks]);

  const handleClearSelection = useCallback(() => {
    setSelectedIdxs(new Set());
    setSelectedIdx(null);
  }, []);

  const handleRemoveRefs = useCallback(async (tracks: Track[]) => {
    const paths = tracks.map(t => t.file_path || t.filePath || "").filter(Boolean);
    if (paths.length === 0) return;
    setRemoving(true);
    const targetLabel = activeLibrary === "all" ? "rekordbox + Serato" : activeLibrary;
    const taskId = activity.addTask(
      "bulk-remove",
      `Removing ${paths.length} track${paths.length === 1 ? "" : "s"} from ${targetLabel}`,
    );
    setRemoveDialog(null);
    const rejections: string[] = [];
    try {
      if (activeLibrary === "all") {
        // Remove from both libraries
        activity.updateTask(taskId, { progress: 20, detail: `Removing from rekordbox + Serato` });
        const results = await Promise.allSettled([
          invoke("remove_rekordbox_track_refs", { paths }),
          invoke("remove_serato_track_refs", { paths }),
        ]);
        results.forEach((r, i) => {
          if (r.status === "rejected") {
            const which = i === 0 ? "rekordbox" : "Serato";
            const msg = r.reason instanceof Error ? r.reason.message : String(r.reason);
            rejections.push(`${which}: ${msg}`);
            if (import.meta.env.DEV) console.warn(`[library] remove refs[${i}] failed:`, r.reason);
          }
        });
      } else if (activeLibrary === "serato") {
        activity.updateTask(taskId, { progress: 30, detail: `Removing from Serato` });
        await invoke("remove_serato_track_refs", { paths });
      } else {
        activity.updateTask(taskId, { progress: 30, detail: `Removing from rekordbox` });
        await invoke("remove_rekordbox_track_refs", { paths });
      }
      // Remove from local state
      setLibraryTracks(prev => prev.filter(t => !paths.includes(t.file_path || t.filePath || "")));
      setSelectedIdx(null); setSelectionAnchor(null); setSelectedIdxs(new Set());
      const summary = `Removed ${paths.length} track${paths.length === 1 ? "" : "s"} from ${targetLabel}`;
      if (rejections.length > 0) {
        activity.updateTask(taskId, { detail: `${summary} — ${rejections.length} partial failure${rejections.length === 1 ? "" : "s"}` });
        activity.markNeedsReview(
          taskId,
          `Review ${rejections.length} remove failure${rejections.length === 1 ? "" : "s"}`,
          "library-all",
          rejections.length,
        );
      } else {
        activity.updateTask(taskId, { detail: summary });
        activity.markCompleted(taskId);
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "An unexpected error occurred";
      activity.markFailed(taskId, msg);
      if (import.meta.env.DEV) console.error("Remove refs failed:", e);
      toast.error("Failed to remove track references", msg);
    } finally {
      setRemoving(false); setRemoveDialog(null);
    }
  }, [activeLibrary, toast]);

  const handleTrashFiles = useCallback(async (tracks: Track[]) => {
    const paths = tracks.map(t => t.file_path || t.filePath || "").filter(Boolean);
    if (paths.length === 0) return;
    // First check cross-references
    try {
      const checks: {path:string,in_serato:boolean,in_rekordbox:boolean}[] = await invoke("check_cross_references", { paths });
      const crossRefs = activeLibrary === "all" ? [] : checks.filter(c =>
        (activeLibrary === "serato" && c.in_rekordbox) ||
        (activeLibrary === "rekordbox" && c.in_serato)
      );
      if (crossRefs.length > 0) {
        setCrossRefDialog({ checks: crossRefs, tracks });
        setRemoveDialog(null);
        return;
      }
    } catch (e) {
      if (import.meta.env.DEV) console.error("Cross-ref check failed:", e);
    }
    // No cross-refs — proceed
    await executeTrash(tracks);
  }, [activeLibrary]);

  const executeTrash = useCallback(async (tracks: Track[]) => {
    const paths = tracks.map(t => t.file_path || t.filePath || "").filter(Boolean);
    if (paths.length === 0) return;
    setRemoving(true);
    const targetLabel = activeLibrary === "all" ? "rekordbox + Serato" : activeLibrary;
    const taskId = activity.addTask(
      "bulk-remove",
      `Trashing ${paths.length} file${paths.length === 1 ? "" : "s"} — ${targetLabel}`,
    );
    setRemoveDialog(null); setCrossRefDialog(null);
    try {
      activity.updateTask(taskId, { progress: 15, detail: `Moving files to Trash and removing refs from ${targetLabel}` });
      const res = await invoke<{
        files_trashed: string[];
        files_trash_failed: string[];
        errors: string[];
        cross_ref_warnings: string[];
        rekordbox_removed: number;
        serato_db_removed: number;
      }>("trash_audio_files", {
        request: { paths, source: activeLibrary === "all" ? "both" : activeLibrary, also_remove_refs: true }
      });
      if (import.meta.env.DEV) {
        console.log("[trash] result:", {
          trashed: res.files_trashed.length,
          failed: res.files_trash_failed,
          errors: res.errors,
          crossRefs: res.cross_ref_warnings,
          rbRemoved: res.rekordbox_removed,
          srRemoved: res.serato_db_removed,
        });
      }
      if (res.cross_ref_warnings.length > 0) {
        toast.error(`${res.cross_ref_warnings.length} track${res.cross_ref_warnings.length !== 1 ? "s" : ""} still referenced`, "Tracks used in other playlists were not trashed");
      } else if (res.files_trash_failed.length > 0) {
        toast.error(`Failed to trash ${res.files_trash_failed.length} file${res.files_trash_failed.length !== 1 ? "s" : ""}`, "Check file permissions and try again");
      } else if (res.files_trashed.length > 0) {
        toast.success(`${res.files_trashed.length} file${res.files_trashed.length !== 1 ? "s" : ""} moved to Trash`, "Files can be recovered from your system Trash");
      }
      setLibraryTracks(prev => prev.filter(t => !paths.includes(t.file_path || t.filePath || "")));
      setSelectedIdx(null); setSelectionAnchor(null); setSelectedIdxs(new Set());

      const summary = `Trashed ${res.files_trashed.length}, removed ${res.rekordbox_removed} rekordbox / ${res.serato_db_removed} Serato ref${res.serato_db_removed === 1 ? "" : "s"}`;
      const reviewCount = res.cross_ref_warnings.length + res.files_trash_failed.length + res.errors.length;
      if (reviewCount > 0) {
        activity.updateTask(taskId, { detail: `${summary} — ${reviewCount} issue${reviewCount === 1 ? "" : "s"} to review` });
        activity.markNeedsReview(
          taskId,
          `Review ${reviewCount} trash issue${reviewCount === 1 ? "" : "s"}`,
          "library-all",
          reviewCount,
        );
      } else {
        activity.updateTask(taskId, { detail: summary });
        activity.markCompleted(taskId);
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      activity.markFailed(taskId, msg);
      toast.error(`Trash failed: ${msg}`);
    } finally {
      setRemoving(false); setRemoveDialog(null); setCrossRefDialog(null);
    }
  }, [activeLibrary, toast]);

  // Close context menu on outside click or Escape
  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
    window.addEventListener("click", close);
    window.addEventListener("keydown", onKey, true);
    return () => { window.removeEventListener("click", close); window.removeEventListener("keydown", onKey, true); };
  }, [ctxMenu]);

  // ═══════════════════════════════════════════════════════════════
  //  RENDER
  // ═══════════════════════════════════════════════════════════════
  return (
    <div className="lp-root">

      {/* ── Health return banner ── */}
      {healthReturnView && onReturnToHealth && (
        <div className="lp-health-return-bar">
          <button className="lp-health-return-btn" onClick={onReturnToHealth}>
            ← Back to Health
          </button>
          <span className="lp-health-return-hint">Editing tags from Health drilldown</span>
        </div>
      )}

      {/* ══ DECK — resizable beatgrid / waveform viewer ══ */}
      <div className="lp-deck-container" style={{ height: deckHeight > 0 ? deckHeight : 0, overflow: "hidden" }}>
      <div
        className={`lp-deck ${deck ? "lp-deck-loaded" : "lp-deck-empty"} ${dropHover ? "lp-deck-hover" : ""}`}
        onDrop={handleDeckDrop}
        onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setDropHover(true); }}
        onDragLeave={() => setDropHover(false)}
      >
        {!deck ? (
          <div className="lp-deck-dropzone">
            <svg width="24" height="24" viewBox="0 0 20 20" fill="none" aria-hidden>
              <rect x="2.5" y="4.6" width="2.9" height="10.7" rx="1.4" fill="#E8A93E"/>
              <rect x="6.6" y="6.9" width="2.9" height="6.2"  rx="1.4" fill="#D85C74"/>
              <rect x="10.6" y="2.9" width="2.9" height="14.1" rx="1.4" fill="#C47AAC"/>
              <rect x="14.7" y="5.6" width="2.9" height="8.8"  rx="1.4" fill="#6656B2"/>
            </svg>
            <span>Double-click a track or drag here to load deck</span>
          </div>
        ) : (
          <>
            {/* Track info bar */}
            <div className="lp-deck-info">
              <div className="lp-deck-title-row">
                <span className="lp-deck-title">{deck.track.title}</span>
                <span className="lp-deck-artist">{deck.track.artist}</span>
              </div>
              <div className="lp-deck-meta">
                {deckBPM > 0 && <span className="lp-deck-bpm">{deck.track.bpm} BPM</span>}
                <span className="lp-deck-key" style={{ color: camelotColor(deck.track.key) }}>{deck.track.key}</span>
                {deck.track.musicalKey && <span className="lp-deck-musical-key" style={{ color: camelotColor(deck.track.musicalKey) }}>{deck.track.musicalKey}</span>}
                <span className="lp-deck-time">
                  {deck.waveform ? `${formatTime(deck.currentTime)} / ${formatTime(deckDuration)}` : deck.track.duration || ""}
                </span>
                {deck.track.genre && (
                  <span className="lp-deck-genre">{deck.track.genre}</span>
                )}
                {deck.track.energy != null && (
                  <span className="lp-deck-energy" title={`Energy ${deck.track.energy}%`}>
                    ⚡ {deck.track.energy}%
                  </span>
                )}
              </div>
              <div className="lp-deck-controls">
                <button className={`lp-deck-btn${deck.playing ? " lp-deck-btn-playing" : ""}`} onClick={togglePlay} title={deck.playing ? "Pause" : "Play"}>
                  {deck.playing
                    ? <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><rect x="2" y="1" width="3.5" height="12" rx="1"/><rect x="8.5" y="1" width="3.5" height="12" rx="1"/></svg>
                    : <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><path d="M3 1.5v11l9-5.5z"/></svg>}
                </button>
                <button className={`lp-deck-btn${bpmFilterActive ? " lp-deck-btn-active" : ""}`}
                  onClick={() => setBpmFilterActive(v => !v)}
                  title={bpmFilterActive ? "Show all tracks" : "Filter to ±5% BPM"}>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M1 2h10M3 6h6M5 10h2"/></svg>
                </button>
                <button className={`lp-deck-btn${harmonyFilter ? " lp-deck-btn-active" : ""}`}
                  onClick={() => setShowHarmonyWheel(v => !v)}
                  title={harmonyFilter ? `Key filter: ${harmonyFilter} (click to toggle wheel)` : "Harmonic key filter"}>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><circle cx="6" cy="6" r="4.5" /><path d="M6 1.5v9M1.5 6h9"/></svg>
                </button>
                <button className="lp-deck-btn lp-deck-btn-eject" onClick={ejectDeck} title="Eject">
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor"><path d="M6 1L1 7h10L6 1zM1 9h10v2H1V9z"/></svg>
                </button>
              </div>
            </div>

            {/* Overview strip — thin full-track waveform with viewport indicator */}
            {deck.waveform && waveZoom > 1 && (
              <WaveformOverview data={deck.waveform} zoom={waveZoom} position={deckProgress}
                playing={deck.playing} progressRef={waveProgressRef}
                onClick={(pct) => {
                  const audio = audioRef.current;
                  const dur = deck.waveform?.duration_secs ?? audio?.duration ?? 0;
                  if (audio && dur > 0) audio.currentTime = pct * dur;
                }} />
            )}

            {/* Waveform — mirrored, frequency-colored, zoomable beatgrid */}
            <div className="lp-deck-wave" ref={waveClickRef} onClick={handleWaveformClick} onWheel={handleWaveformWheel}>
              {deck.loading ? (
                <div className="lp-deck-loading">
                  <div className="lp-deck-spinner"/>
                  <span>Loading waveform…</span>
                </div>
              ) : deck.waveformError && !deck.waveform ? (
                <div className="lp-deck-loading lp-deck-error">
                  <span>Waveform analysis failed</span>
                  <button className="lp-deck-retry-btn" onClick={() => {
                    const fp = deck.track.file_path;
                    if (!fp) return;
                    setDeck(prev => prev ? { ...prev, loading: true, waveformError: false } : prev);
                    invoke<WaveformData>("analyze_waveform", { filePath: fp })
                      .then(wf => {
                        const isPending = wf.source === "pending" || wf.bass.length === 0;
                        setDeck(prev => prev ? { ...prev, waveform: isPending ? null : wf, loading: isPending } : prev);
                        if (isPending) {
                          setTimeout(() => {
                            setDeck(prev => prev?.loading ? { ...prev, loading: false, waveformError: true } : prev);
                          }, 30_000);
                        }
                      })
                      .catch(() => {
                        setDeck(prev => prev ? { ...prev, loading: false, waveformError: true } : prev);
                      });
                  }}>Retry</button>
                </div>
              ) : (
                (() => {
                  // Zoom calculations — shared by waveform, playhead, beatgrid, elapsed
                  const visibleFrac = 1 / waveZoom;
                  const halfVisible = visibleFrac / 2;
                  const center = Math.max(halfVisible, Math.min(1 - halfVisible, deckProgress));
                  const startFrac = center - halfVisible;
                  // Map a global 0–1 position to viewport 0–100% (returns null if out of view)
                  const toViewPct = (globalPct: number): number | null => {
                    const rel = (globalPct - startFrac) / visibleFrac;
                    if (rel < -0.01 || rel > 1.01) return null;
                    return Math.max(0, Math.min(100, rel * 100));
                  };
                  const elapsedPct = toViewPct(deckProgress);

                  return (
                    <>
                      <WaveformBar seed={deck.track.seed} data={deck.waveform}
                        zoom={waveZoom} zoomCenter={deckProgress}
                        playing={deck.playing} progressRef={waveProgressRef} />

                      {/* Dev-mode waveform source indicator — helps validate ANLZ reuse quality */}
                      {import.meta.env.DEV && deck.waveform?.source && (
                        <span className="lp-deck-wf-source" title={`Waveform: ${deck.waveform.source === "anlz" ? "rekordbox ANLZ PWV5 reuse" : deck.waveform.source === "fft" ? "FFT audio analysis" : "cached"}`}>
                          {deck.waveform.source === "anlz" ? "ANLZ" : deck.waveform.source === "fft" ? "FFT" : "CACHE"}
                        </span>
                      )}

                      {/* Playhead — positioned via ref at 60fps for GPU-composited smoothness */}
                      <div ref={playheadRef} className="lp-deck-playhead" />

                      {/* Beat grid — use ANLZ data if available, fall back to BPM-computed grid */}
                      {deckDuration > 0 && (deck.beats?.length || deckBPM > 0) && (
                        <div className="lp-deck-beatgrid">
                          {(() => {
                            const ticks = [];
                            if (deck.beats && deck.beats.length > 10) {
                              // ANLZ beat grid — precise positions from rekordbox analysis
                              const maxTicks = waveZoom > 2 ? 1200 : 600;
                              const step = deck.beats.length > maxTicks ? Math.ceil(deck.beats.length / maxTicks) : 1;
                              for (let i = 0; i < deck.beats.length; i += step) {
                                const b = deck.beats[i];
                                const globalPct = (b.time_ms / 1000) / deckDuration;
                                const viewPct = toViewPct(globalPct);
                                if (viewPct == null) continue;
                                const beatIdx = i; // approximate bar position from sequential index
                                const isSection = beatIdx % 64 === 0;
                                const isPhrase = beatIdx % 16 === 0;
                                const isBar = b.beat === 1;
                                const cls = isSection ? "lp-beat-section"
                                  : isPhrase ? "lp-beat-phrase"
                                  : isBar ? "lp-beat-bar" : "";
                                ticks.push(<div key={i} className={`lp-beat-tick ${cls}`} style={{ left: `${viewPct}%` }}/>);
                              }
                            } else if (deckBPM > 0) {
                              // Fallback: compute evenly-spaced beats from BPM
                              const beatSec = 60 / deckBPM;
                              const totalBeats = Math.floor(deckDuration / beatSec);
                              const maxTicks = waveZoom > 2 ? 1200 : 600;
                              const step = totalBeats > maxTicks ? Math.ceil(totalBeats / maxTicks) : 1;
                              for (let b = 0; b < totalBeats; b += step) {
                                const globalPct = (b * beatSec / deckDuration);
                                const viewPct = toViewPct(globalPct);
                                if (viewPct == null) continue;
                                const isSection = b % 64 === 0;
                                const isPhrase = b % 16 === 0;
                                const isBar = b % 4 === 0;
                                const cls = isSection ? "lp-beat-section"
                                  : isPhrase ? "lp-beat-phrase"
                                  : isBar ? "lp-beat-bar" : "";
                                ticks.push(<div key={b} className={`lp-beat-tick ${cls}`} style={{ left: `${viewPct}%` }}/>);
                              }
                            }
                            return ticks;
                          })()}
                        </div>
                      )}

                      {/* Phrase markers — numbered labels at top for sections */}
                      {deckBPM > 0 && deckDuration > 0 && (
                        <div className="lp-deck-phrase-markers">
                          {(() => {
                            const beatSec = 60 / deckBPM;
                            const totalBeats = Math.floor(deckDuration / beatSec);
                            const markers = [];
                            for (let b = 0; b < totalBeats; b += 16) {
                              const globalPct = (b * beatSec / deckDuration);
                              const viewPct = toViewPct(globalPct);
                              if (viewPct == null) continue;
                              markers.push(
                                <div key={b} className="lp-phrase-marker" style={{ left: `${viewPct}%` }}>
                                  {Math.floor(b / 16) + 1}
                                </div>
                              );
                            }
                            return markers;
                          })()}
                        </div>
                      )}

                      {/* Cue point markers — rekordbox ANLZ + Serato Markers2 */}
                      {deck.cues && deck.cues.length > 0 && deckDuration > 0 && (
                        <div className="lp-deck-cue-markers">
                          {deck.cues.map((cue, i) => {
                            const globalPct = (cue.time_ms / 1000) / deckDuration;
                            const viewPct = toViewPct(globalPct);
                            if (viewPct == null) return null;
                            const color = cue.color || (cue.hot_cue >= 0 ? ["#28c840","#00c8ff","#ff2800","#ffa500","#c800ff","#ff00ff","#00ff80","#ffff00"][cue.hot_cue % 8] : "#fff");
                            // Loop region: show the range from start to end
                            const loopEndPct = cue.kind === "loop" && cue.loop_end_ms > cue.time_ms
                              ? toViewPct((cue.loop_end_ms / 1000) / deckDuration)
                              : null;
                            return (
                              <Fragment key={i}>
                                {loopEndPct != null && viewPct != null && (
                                  <div className="lp-cue-loop-region"
                                    style={{ left: `${viewPct}%`, width: `${loopEndPct - viewPct}%`, background: color }}
                                  />
                                )}
                                <div className={`lp-cue-marker${cue.kind === "loop" ? " lp-cue-loop" : ""}`}
                                  style={{ left: `${viewPct}%`, borderBottomColor: color }}
                                  title={`${cue.hot_cue >= 0 ? `Hot Cue ${cue.hot_cue + 1}` : "Memory Cue"} — ${(cue.time_ms / 1000).toFixed(1)}s${cue.kind === "loop" ? ` → ${(cue.loop_end_ms / 1000).toFixed(1)}s` : ""}${cue.label ? ` · ${cue.label}` : ""}`}
                                />
                              </Fragment>
                            );
                          })}
                        </div>
                      )}

                      {/* Elapsed overlay */}
                      {elapsedPct != null && (
                        <div className="lp-deck-elapsed" style={{ width: `${elapsedPct}%` }}/>
                      )}

                      {/* Zoom indicator */}
                      {waveZoom > 1.05 && (
                        <div className="lp-deck-zoom-badge">{waveZoom.toFixed(1)}x</div>
                      )}
                    </>
                  );
                })()
              )}
            </div>

            {/* Hot cue buttons */}
            {deck.waveform && deck.cues && (
              <HotCueRow
                cues={deck.cues}
                duration={deck.waveform.duration_secs}
                onSeek={(t) => { if (audioRef.current) audioRef.current.currentTime = t; }}
              />
            )}
          </>
        )}
      </div>
      </div>{/* end lp-deck-container */}

      {/* ══ Camelot Wheel popover — harmonic key filter ══ */}
      {showHarmonyWheel && (
        <div className="lp-harmony-backdrop" onClick={() => setShowHarmonyWheel(false)}>
        <div className="lp-harmony-popover" onClick={e => e.stopPropagation()}>
          <CamelotWheel
            activeFilter={harmonyFilter}
            deckKey={deck?.track?.key || null}
            onFilter={(key) => {
              setHarmonyFilter(key);
              if (key) setShowHarmonyWheel(false);
            }}
          />
          {harmonyFilter && (
            <div className="lp-harmony-status">
              Showing keys compatible with <strong>{harmonyFilter}</strong>
              <button className="lp-harmony-clear" onClick={() => { setHarmonyFilter(null); setShowHarmonyWheel(false); }}>Clear</button>
            </div>
          )}
        </div>
        </div>
      )}

      {/* ══ Deck resize handle — drag to expand/collapse the beatgrid ══ */}
      <div
        className="lp-deck-resize"
        onMouseDown={handleDeckResizeStart}
        onDoubleClick={toggleDeckCollapse}
        title="Drag to resize deck · Double-click to toggle"
      />

      {/* ══ COLUMN HEADERS — right-click to toggle columns ══ */}
      <div className="lp-header-bar">
        <div className="lp-header"
          style={{ display: "grid", gridTemplateColumns: gridTemplate, flex: 1 }}
          onContextMenu={e => { e.preventDefault(); setColPickerPos({ x: e.clientX, y: e.clientY }); }}>
          {activeCols.map(col => (
            <div key={col.id}
              className={`lp-header-cell ${col.sortable ? "lp-header-sortable" : ""} ${sortKeys.some(k => k.col === col.id) ? "lp-header-sorted" : ""}${dragCol === col.id ? " lp-header-dragging" : ""}${dropTarget === col.id ? " lp-header-drop-target" : ""}`}
              style={{ justifyContent: col.align === "center" ? "center" : col.align === "right" ? "flex-end" : "flex-start" }}
              onClick={(e) => handleHeaderClick(col.id, e)}
              title={col.id === "status" || col.id === "artwork" ? undefined : `Sort by ${col.label} · Shift+click for secondary sort · Right-click to manage columns`}
              aria-sort={sortKeys[0]?.col === col.id ? (sortKeys[0].dir === "asc" ? "ascending" : "descending") : undefined}
              role="columnheader"
              draggable={col.id !== "status"}
              onDragStart={e => handleColDragStart(e, col.id)}
              onDragOver={e => handleColDragOver(e, col.id)}
              onDrop={e => handleColDrop(e, col.id)}
              onDragEnd={handleColDragEnd}>
              {col.id === "status" ? <StatusLegend/> : col.label}
              {col.sortable && <SortArrow col={col.id} sortKeys={sortKeys}/>}
              {col.id !== "status" && (
                <div className="lp-resize-handle"
                  onClick={e => e.stopPropagation()}
                  onMouseDown={e => handleResizeStart(e, col.id)}
                  onDoubleClick={e => handleResizeDblClick(e, col.id)}
                />
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ══ Library Slice 1: bulk-action bar (visible when N selected > 0) ══ */}
      <LibraryBulkActionBar
        selectedCount={selectedIdxs.size}
        analyzing={analyzingSelected}
        onAnalyze={handleAnalyzeSelected}
        onEditTags={handleEditSelected}
        onCopy={handleCopySelected}
        onClear={handleClearSelection}
      />

      {/* ══ TRACK ROWS — virtualized ══ */}
      {membershipLoading && (
        <div className="lp-empty-state">Loading playlist…</div>
      )}
      {!membershipLoading && activeView === "library-playlist" && membershipPaths && membershipPaths.size === 0 && (
        <LibraryEmptyState variant="empty-playlist" />
      )}
      {libLoaded && filtered.length === 0 && activeView !== "library-playlist" && search && (
        <LibraryEmptyState variant="no-search-match" searchTerm={search} />
      )}
      {libLoaded && filtered.length === 0 && activeView !== "library-playlist" && !search && libLoadError && (
        <LibraryEmptyState variant="failed-load" onRetry={loadLibrary} />
      )}
      {libLoaded && filtered.length === 0 && activeView !== "library-playlist" && !search && !libLoadError && (
        <LibraryEmptyState variant="no-tracks" />
      )}
      <div className="lp-list" ref={listRef} onScroll={handleScroll}>
        <div style={{ height: totalHeight, position: "relative" }}>
          <div style={{ position: "absolute", top: offsetY, left: 0, right: 0 }}>
            {visibleRows.map((t, vi) => {
              const i = startIdx + vi;
              const isSelected = selectedIdxs.has(i) || selectedIdx === i;
              const isFocused = selectedIdx === i;
              return (
                <div key={libraryRowKey(t)}
                  className={`lp-row ${isSelected ? "lp-row-selected" : ""} ${isFocused ? "lp-row-focused" : ""} ${deck?.track?.file_path && deck.track.file_path === t.file_path ? "lp-row-deck" : ""} ${deck?.track?.key && t.key && isKeyCompatible(deck.track.key, t.key) && deck.track.file_path !== t.file_path ? "lp-row-harmonic" : ""}`}
                  style={{ height: rowH, display: "grid", gridTemplateColumns: gridTemplate }}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey) {
                      // Cmd/Ctrl+Click: toggle item, update focus to clicked row
                      setSelectedIdx(i);
                      setSelectionAnchor(i);
                      setSelectedIdxs(prev => { const n = new Set(prev); if (n.has(i)) n.delete(i); else n.add(i); return n; });
                    } else if (e.shiftKey) {
                      // Shift+Click: extend from anchor to clicked row
                      const anchor = selectionAnchor ?? selectedIdx ?? i;
                      const lo = Math.min(anchor, i), hi = Math.max(anchor, i);
                      const n = new Set<number>(); for (let s = lo; s <= hi; s++) n.add(s);
                      setSelectedIdx(i);
                      setSelectedIdxs(n);
                      // Anchor stays — Shift+Click extends from the original anchor
                    } else {
                      // Plain click: single select, set new anchor
                      setSelectedIdx(i);
                      setSelectionAnchor(i);
                      setSelectedIdxs(new Set([i]));
                    }
                  }}
                  onContextMenu={(e) => { e.preventDefault(); setSelectedIdx(i); if (!selectedIdxs.has(i)) setSelectedIdxs(new Set([i])); setCtxMenu({ x: e.clientX, y: e.clientY, track: t, idx: i }); }}
                  onDoubleClick={() => loadTrackIntoDeck(t)}
                  draggable
                  onDragStart={e => handleRowDragStart(e, t)}
                  onMouseLeave={() => previewMgr.stop()}
                >
                  {activeCols.map(col => {
                    const isEditing = editingCell?.trackIdx === i && editingCell?.colId === col.id;
                    return (
                      <div key={col.id} className="lp-cell" data-col={col.id}
                        style={{ justifyContent: col.align === "center" ? "center" : col.align === "right" ? "flex-end" : "flex-start" }}
                        onDoubleClick={(e) => {
                          if (EDITABLE_FIELDS.has(col.id) && e.altKey) {
                            e.stopPropagation();
                            handleCellDoubleClick(i, col.id, t);
                          }
                        }}
                      >
                        {isEditing ? (
                          <input
                            className="lp-inline-edit"
                            autoFocus
                            value={editingCell.value}
                            onChange={e => setEditingCell(prev => prev ? { ...prev, value: e.target.value } : null)}
                            onBlur={handleInlineEditSave}
                            onKeyDown={e => {
                              if (e.key === "Enter") handleInlineEditSave();
                              if (e.key === "Escape") setEditingCell(null);
                            }}
                            onClick={e => e.stopPropagation()}
                          />
                        ) : col.id === "rating" ? (
                          <Stars count={t.rating ?? 0} onRate={async (r) => {
                            const fp = t.file_path || t.filePath || "";
                            if (!fp) return;
                            try {
                              await invoke("batch_write_tags", { request: { file_paths: [fp], rating: r } });
                              setLibraryTracks(prev => prev.map(tr => {
                                const p = tr.file_path || tr.filePath || "";
                                if (p !== fp) return tr;
                                return { ...tr, rating: r || undefined };
                              }));
                            } catch {}
                          }} />
                        ) : col.id === "notes" ? (() => {
                          const fp = t.file_path || t.filePath || "";
                          const note = trackNotes[fp] || "";
                          return note ? <span className="lp-note" title={note}>{note}</span> : <span className="lp-dim">—</span>;
                        })() : renderCell(col.id, t)}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ══ STATUS BAR — canon (left) vs view (right) hierarchy (Slice 3) ══ */}
      <div className="lp-statusbar">
        <div className="lp-statusbar-left">
          <span className={activeLibrary === "all" ? "lp-statusbar-all" : activeLibrary === "rekordbox" ? "lp-statusbar-rb" : "lp-statusbar-sr"}>
            {activeLibrary === "all" ? "All Libraries" : activeLibrary === "rekordbox" ? "rekordbox" : "Serato"}
          </span>
          <div className="lp-statusbar-divider"/>
          {activeView === "library-playlist" && playlistName ? (
            <>
              <span className="lp-statusbar-playlist">▶ {playlistName}</span>
              <span className="lp-statusbar-dot" aria-hidden="true">·</span>
              <span>{filtered.length.toLocaleString()} tracks</span>
            </>
          ) : (
            <span>
              {search
                ? `${filtered.length.toLocaleString()} / ${(totalLibraryTracks || libraryTracks.length).toLocaleString()} tracks`
                : `${(totalLibraryTracks || filtered.length).toLocaleString()} tracks`
              }
            </span>
          )}
          {playlistCount > 0 && (
            <>
              <span className="lp-statusbar-dot" aria-hidden="true">·</span>
              <span>{playlistCount} playlists</span>
            </>
          )}
          {selectedIdxs.size > 0 && (
            <>
              <div className="lp-statusbar-divider"/>
              <span className="lp-statusbar-sel">{selectedIdxs.size} selected</span>
            </>
          )}
        </div>
        <div className="lp-statusbar-right">
          <span>{sortKeys.map(k => `${k.col} ${k.dir === "asc" ? "↑" : "↓"}`).join(" · ")}</span>
          <span className="lp-statusbar-dot" aria-hidden="true">·</span>
          <span className="lp-statusbar-cols">{activeCols.length - 2} columns</span>
          {deck && (
            <>
              <div className="lp-statusbar-divider"/>
              <span className="lp-statusbar-deck">⏏ Deck loaded</span>
            </>
          )}
          {search && (
            <>
              <div className="lp-statusbar-divider"/>
              <span className="lp-statusbar-search">“{search}”</span>
            </>
          )}
        </div>
      </div>

      {/* ══ COLUMN PICKER (right-click overlay) ══ */}
      {colPickerPos && (
        <ColumnPicker
          x={colPickerPos.x} y={colPickerPos.y}
          visible={visibleCols}
          onToggle={toggleCol}
          onClose={handleColPickerClose}
          onReset={() => {
            setColWidths({});
            setColOrder([]);
            persistColState({ columnWidths: {}, columnOrder: [], visibleCols: [...DEFAULT_VISIBLE] });
          }}
        />
      )}

      {/* ══ TRACK CONTEXT MENU ══ */}
      {ctxMenu && (() => {
        const isMulti = selectedIdxs.size > 1;
        const count = isMulti ? selectedIdxs.size : 1;
        const source = ctxMenu.track.source || "";
        const hasRb = source === "rb" || source === "rb+sr";
        const hasSr = source === "sr" || source === "rb+sr";
        return (
        <div className="lp-ctx-menu" style={{ top: ctxMenu.y, left: ctxMenu.x }}
          onClick={e => e.stopPropagation()}>
          {/* ── Header ── */}
          <div className="lp-ctx-header">
            {isMulti
              ? <>{count} tracks selected</>
              : <>{ctxMenu.track.title || "Untitled"}<span className="lp-ctx-header-artist">{ctxMenu.track.artist ? ` — ${ctxMenu.track.artist}` : ""}</span></>
            }
          </div>
          {/* Source badge */}
          {!isMulti && (hasRb || hasSr) && (
            <div className="lp-ctx-source-row">
              {hasRb && <span className="chip-source" data-source="rekordbox" style={{marginRight: 4}}>RB</span>}
              {hasSr && <span className="chip-source" data-source="serato">SR</span>}
            </div>
          )}
          <div className="lp-ctx-divider"/>

          {/* ── Primary actions (most common first) ── */}
          {!isMulti && (
            <button className="lp-ctx-item" onClick={() => { loadTrackIntoDeck(ctxMenu.track); setCtxMenu(null); }}>
              Load in Deck<span className="lp-ctx-shortcut">↵</span>
            </button>
          )}
          <button className="lp-ctx-item" onClick={() => {
            setBatchEditTracks(getSelectedTracks());
            setCtxMenu(null);
          }}>
            Edit Tags{isMulti ? ` (${count})` : ""}
          </button>
          {!isMulti && (
            <button className="lp-ctx-item" onClick={() => { setInfoTrack(ctxMenu.track); setCtxMenu(null); }}>
              Track Info<span className="lp-ctx-shortcut">I</span>
            </button>
          )}
          {!isMulti && onEnrichTrack && (
            <button className="lp-ctx-item" onClick={() => {
              const t = ctxMenu.track;
              onEnrichTrack({ title: t.title || "", artist: t.artist || "", filePath: t.filePath || t.file_path || "" });
              setCtxMenu(null);
            }}>
              Enrich Metadata
            </button>
          )}

          {/* ── Analysis actions ── */}
          {!isMulti && (
            <>
              <div className="lp-ctx-divider"/>
              <button className="lp-ctx-item" onClick={async () => {
                const path = ctxMenu.track.filePath || ctxMenu.track.file_path || "";
                setCtxMenu(null);
                if (!path) return;
                toast.info("Running full track analysis...");
                try {
                  const result = await invoke<{
                    bpm?: { bpm: number; confidence: number } | null;
                    key?: { key: string; camelot: string; confidence: number } | null;
                    energy?: { energy: number; danceability: number } | null;
                    cues?: { cues: { name: string }[] } | null;
                  }>("analyze_track_full", { filePath: path });

                  const updates: Record<string, unknown> = {};
                  const parts: string[] = [];
                  // Track which writes failed so the user isn't told "Analysis
                  // complete" when the file tags couldn't actually be written.
                  const writeFailures: string[] = [];

                  if (result.bpm) {
                    const bpmStr = result.bpm.bpm.toFixed(2);
                    updates.bpm = bpmStr;
                    parts.push(`BPM: ${bpmStr}`);
                    try {
                      await invoke("batch_write_tags", { request: { file_paths: [path], bpm: bpmStr } });
                    } catch (e) {
                      writeFailures.push(`BPM (${e instanceof Error ? e.message : String(e)})`);
                    }
                  }
                  if (result.key) {
                    updates.key = result.key.camelot;
                    updates.musicalKey = result.key.key;
                    parts.push(`Key: ${result.key.camelot}`);
                    try {
                      await invoke("batch_write_tags", { request: { file_paths: [path], key: result.key.camelot } });
                    } catch (e) {
                      writeFailures.push(`Key (${e instanceof Error ? e.message : String(e)})`);
                    }
                  }
                  if (result.energy) {
                    updates.energy = result.energy.energy;
                    updates.danceability = result.energy.danceability;
                    parts.push(`Energy: ${result.energy.energy}%`);
                  }
                  if (result.cues?.cues?.length) {
                    parts.push(`${result.cues.cues.length} cues`);
                  }

                  if (Object.keys(updates).length > 0) {
                    setLibraryTracks(prev => prev.map(t => {
                      const p = t.file_path || t.filePath || "";
                      if (p !== path) return t;
                      return { ...t, ...updates } as typeof t;
                    }));
                  }

                  if (writeFailures.length > 0) {
                    // Some analysis values computed fine but couldn't be written
                    // to the file's tags — surface this so the user knows the
                    // sidebar's value won't match the file on next scan.
                    toast.error(
                      "Analysis partial — could not write tags",
                      writeFailures.join("; "),
                    );
                  } else {
                    toast.success("Analysis complete", parts.join(" · "));
                  }
                } catch (e) {
                  toast.error("Analysis failed", e instanceof Error ? e.message : String(e));
                }
              }}>
                Analyze Track
              </button>
            </>
          )}

          {/* ── Discovery actions ── */}
          {!isMulti && (
            <>
              <div className="lp-ctx-divider"/>
              <button className="lp-ctx-item" onClick={async () => {
                const path = ctxMenu.track.filePath || ctxMenu.track.file_path || "";
                setCtxMenu(null);
                if (!path) return;
                toast.info("Finding similar tracks...");
                try {
                  const res = await invoke<{ tracks: { file_path: string; title: string; artist: string; bpm: string; key: string; transition: { compatibility: number } }[] }>(
                    "build_set", { request: { seed_path: path, target_minutes: 30, energy_arc: "wave", genre_lock: null, avg_track_secs: 300 } }
                  );
                  if (res.tracks.length > 1) {
                    toast.success(`Found ${res.tracks.length - 1} similar tracks`, res.tracks.slice(1, 4).map(t => `${t.artist} — ${t.title}`).join(", "));
                  } else {
                    toast.info("No similar tracks found — try importing more music");
                  }
                } catch (e) {
                  toast.error("Similarity search failed", e instanceof Error ? e.message : String(e));
                }
              }}>
                Find Similar Tracks
              </button>
            </>
          )}

          {/* ── File actions ── */}
          <div className="lp-ctx-divider"/>
          {!isMulti && (
            <button className="lp-ctx-item" onClick={() => {
              const path = ctxMenu.track.filePath || ctxMenu.track.file_path || "";
              if (path) revealItemInDir(path).catch(e => { if (import.meta.env.DEV) console.error("[library] reveal in Finder failed:", e); toast.error("Could not reveal in Finder"); });
              setCtxMenu(null);
            }}>
              Reveal in Finder
            </button>
          )}
          <button className="lp-ctx-item" onClick={() => {
            const tracks = isMulti ? getSelectedTracks() : [ctxMenu.track];
            const lines = tracks.map(t => `${t.artist || ""} - ${t.title || ""}`.trim().replace(/^- /, ""));
            navigator.clipboard.writeText(lines.join("\n")).catch(() => {});
            setCtxMenu(null);
          }}>
            Copy Artist — Title{isMulti ? ` (${count})` : ""}
          </button>

          {/* ── Playlist actions ── */}
          {cadencePlaylists.length > 0 && (
            <>
              <div className="lp-ctx-divider"/>
              <div className="lp-ctx-sub-label">Add to Playlist</div>
              {cadencePlaylists.map(cp => (
                <button key={cp.id} className="lp-ctx-item lp-ctx-item-indent" onClick={async () => {
                  const tracks = getSelectedTracks();
                  const paths = tracks.map(t => t.filePath || t.file_path || "").filter(Boolean);
                  if (paths.length === 0) { setCtxMenu(null); return; }
                  try {
                    const added = await invoke<number>("add_tracks_to_cadence_playlist", { playlistId: cp.id, filePaths: paths });
                    if (added > 0) onPlaylistsChanged?.();
                  } catch (e) { if (import.meta.env.DEV) console.error("[library] add tracks to playlist failed:", e); toast.error("Could not add tracks to playlist"); }
                  setCtxMenu(null);
                }}>
                  {cp.name}
                </button>
              ))}
            </>
          )}

          {/* ── Destructive actions (always last, clearly separated) ── */}
          <div className="lp-ctx-divider"/>
          <button className="lp-ctx-item lp-ctx-cautious" onClick={() => {
            const tracks = getSelectedTracks();
            setRemoveDialog({ tracks, action: "refs" });
            setCtxMenu(null);
          }}>
            Remove from Library{isMulti ? ` (${count})` : ""}
          </button>
          <button className="lp-ctx-item lp-ctx-danger" onClick={() => {
            const tracks = getSelectedTracks();
            setRemoveDialog({ tracks, action: "both" });
            setCtxMenu(null);
          }}>
            Move to Trash{isMulti ? ` (${count})` : ""}
          </button>
        </div>
        );
      })()}

      {/* ══ REMOVE CONFIRMATION DIALOG ══ */}
      {removeDialog && (
        <div className="lp-dialog-overlay" onClick={() => !removing && setRemoveDialog(null)}>
          <div className="lp-dialog" onClick={e => e.stopPropagation()}>
            <div className="lp-dialog-title">
              {removeDialog.action === "both" ? "Move to Trash" : "Remove from Library"}
            </div>
            <div className="lp-dialog-body">
              {removeDialog.action === "both" ? (
                <p>This will remove {removeDialog.tracks.length === 1 ? "this track" : `these ${removeDialog.tracks.length} tracks`} from
                  {" "}{activeLibrary === "all" ? "all libraries" : activeLibrary === "rekordbox" ? "rekordbox" : "Serato"} and move the audio {removeDialog.tracks.length === 1 ? "file" : "files"} to Trash.
                  {" "}The {activeLibrary === "serato" ? "Serato" : "rekordbox"} database will be updated automatically.</p>
              ) : (
                <p>This will remove {removeDialog.tracks.length === 1 ? "this track" : `these ${removeDialog.tracks.length} tracks`} from
                  {" "}{activeLibrary === "all" ? "all libraries" : activeLibrary === "rekordbox" ? "rekordbox" : "Serato"}. Audio files will not be deleted.
                  {" "}The {activeLibrary === "all" ? "rekordbox and Serato databases" : activeLibrary === "serato" ? "Serato database" : "rekordbox database"} will be updated automatically.</p>
              )}
              <div className="lp-dialog-tracklist">
                {removeDialog.tracks.slice(0, 8).map((t, i) => (
                  <div key={i} className="lp-dialog-track">
                    <span className="lp-dialog-track-title">{t.title}</span>
                    <span className="lp-dialog-track-artist">{t.artist}</span>
                  </div>
                ))}
                {removeDialog.tracks.length > 8 && (
                  <div className="lp-dialog-more">…and {removeDialog.tracks.length - 8} more</div>
                )}
              </div>
              <p className="lp-dialog-note">A backup will be created before any changes are made.</p>
            </div>
            <div className="lp-dialog-actions">
              <button className="lp-dialog-btn-cancel" onClick={() => setRemoveDialog(null)} disabled={removing}>Cancel</button>
              <button className={`lp-dialog-btn-confirm ${removeDialog.action === "both" ? "lp-dialog-btn-danger" : ""}`}
                disabled={removing}
                onClick={() => {
                  if (removeDialog.action === "both") handleTrashFiles(removeDialog.tracks);
                  else handleRemoveRefs(removeDialog.tracks);
                }}>
                {removing ? "Working…" : removeDialog.action === "both" ? "Move to Trash" : "Remove"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══ BATCH TAG EDIT MODAL ══ */}
      {batchEditTracks && batchEditTracks.length > 0 && (() => {
        const fields: BFieldKey[] = ["title","artist","album","genre","bpm","key","label","remixer","year","comment"];
        // Compute initial values: uniform or mixed
        const initVals: Record<BFieldKey, { mixed: boolean; value: string }> = {} as Record<BFieldKey, { mixed: boolean; value: string }>;
        for (const f of fields) {
          const vals = new Set(batchEditTracks.map(t => {
            const v = t[f as keyof Track];
            return String(v ?? "");
          }));
          initVals[f] = vals.size === 1 ? { mixed: false, value: [...vals][0] } : { mixed: true, value: "" };
        }
        // Compute rating
        const ratingVals = new Set(batchEditTracks.map(t => t.rating ?? 0));
        const ratingInit = ratingVals.size === 1 ? { mixed: false, value: [...ratingVals][0] } : { mixed: true, value: 0 };
        return <BatchEditModal
          tracks={batchEditTracks}
          initVals={initVals}
          ratingInit={ratingInit}
          saving={batchSaving}
          onSave={async (edits) => {
            const paths = batchEditTracks.map(t => t.file_path || t.filePath || "").filter(Boolean);
            if (paths.length === 0) return;
            setBatchSaving(true);
            const editedFields = Object.keys(edits).filter(k => (edits as Record<string, unknown>)[k] !== undefined);
            const fieldLabel = editedFields.length === 0
              ? "tags"
              : editedFields.length === 1
                ? editedFields[0]
                : `${editedFields.length} fields`;
            const taskId = activity.addTask(
              "tag-write",
              `Writing ${fieldLabel} to ${paths.length} track${paths.length === 1 ? "" : "s"}`,
            );
            try {
              activity.updateTask(taskId, { progress: 20, detail: `Writing tag changes to ${paths.length} audio file${paths.length === 1 ? "" : "s"}` });
              const res = await invoke<{ succeeded: number; failed: string[]; errors: string[] }>(
                "batch_write_tags", { request: { file_paths: paths, ...edits } }
              );
              if (res.succeeded > 0) {
                // Determine which sources these tracks belong to
                const sources = new Set<string>();
                for (const t of batchEditTracks) {
                  if (t.source === "rb" || t.source === "rb+sr") sources.add("rb");
                  if (t.source === "sr" || t.source === "rb+sr") sources.add("sr");
                }
                if (sources.size > 0) {
                  setPendingPublish({ paths, edits, sources });
                  toast.success(`Updated tags on ${res.succeeded} file${res.succeeded !== 1 ? "s" : ""}`, "Publish to sync changes with your DJ libraries");
                } else {
                  toast.success(`Updated tags on ${res.succeeded} file${res.succeeded !== 1 ? "s" : ""}`, "Metadata written to audio files");
                }
                // Update in-memory state
                const pathSet = new Set(paths);
                setLibraryTracks(prev => prev.map(t => {
                  const p = t.file_path || t.filePath || "";
                  if (!pathSet.has(p)) return t;
                  const updated = { ...t };
                  if (edits.title !== undefined) updated.title = edits.title || "";
                  if (edits.artist !== undefined) updated.artist = edits.artist || "";
                  if (edits.album !== undefined) updated.album = edits.album || undefined;
                  if (edits.genre !== undefined) updated.genre = edits.genre || undefined;
                  if (edits.bpm !== undefined) updated.bpm = edits.bpm || "";
                  if (edits.key !== undefined) updated.key = edits.key || "";
                  if (edits.comment !== undefined) updated.comment = edits.comment || undefined;
                  if (edits.label !== undefined) updated.label = edits.label || undefined;
                  if (edits.remixer !== undefined) updated.remixer = edits.remixer || undefined;
                  if (edits.year !== undefined) updated.year = edits.year || undefined;
                  if (edits.rating !== undefined) updated.rating = edits.rating;
                  return updated;
                }));
              }
              if (res.failed.length > 0) {
                const detail = res.errors.length > 0 ? `: ${res.errors[0]}` : "";
                toast.error(`Failed on ${res.failed.length} file${res.failed.length !== 1 ? "s" : ""}${detail}`);
              }
              const summary = res.failed.length > 0
                ? `${res.succeeded} written, ${res.failed.length} failed`
                : `${res.succeeded} track${res.succeeded === 1 ? "" : "s"} updated`;
              if (res.failed.length > 0) {
                activity.updateTask(taskId, { detail: summary });
                activity.markNeedsReview(
                  taskId,
                  `Review ${res.failed.length} tag-write failure${res.failed.length === 1 ? "" : "s"}`,
                  "library-all",
                  res.failed.length,
                );
              } else {
                activity.updateTask(taskId, { detail: summary });
                activity.markCompleted(taskId);
              }
              setBatchEditTracks(null);
            } catch (e: unknown) {
              const msg = e instanceof Error ? e.message : String(e);
              activity.markFailed(taskId, msg);
              toast.error(`Tag write failed: ${msg}`);
            } finally {
              setBatchSaving(false);
            }
          }}
          onClose={() => setBatchEditTracks(null)}
        />;
      })()}

      {/* ══ PUBLISH TAGS DIALOG ══ */}
      {pendingPublish && (
        <div className="lp-dialog-overlay" onClick={() => !publishing && setPendingPublish(null)}>
          <div className="lp-dialog lp-publish-dialog" onClick={e => e.stopPropagation()}>
            <div className="lp-dialog-title">Publish Tags to DJ Libraries</div>
            <div className="lp-dialog-body">
              <p style={{ margin: "0 0 12px", color: "var(--text-2)", fontSize: 13 }}>
                File tags updated. Publish these changes to your DJ software databases?
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {pendingPublish.sources.has("rb") && pendingPublish.sources.has("sr") && (
                  <button className="lp-publish-btn lp-publish-both" disabled={publishing} onClick={async () => {
                    setPublishing(true);
                    const n = pendingPublish.paths.length;
                    const taskId = activity.addTask(
                      "tag-write",
                      `Publishing ${n} track${n === 1 ? "" : "s"} to rekordbox + Serato`,
                    );
                    try {
                    type PRes = { updated: number; not_found: number; errors: string[] };
                    activity.updateTask(taskId, { progress: 20, detail: "Writing tag changes to rekordbox and Serato databases in parallel" });
                    const results = await Promise.allSettled([
                      invoke<PRes>("publish_tags_to_rekordbox", { request: { file_paths: pendingPublish.paths, ...pendingPublish.edits } }),
                      invoke<PRes>("publish_tags_to_serato", { request: { file_paths: pendingPublish.paths, ...pendingPublish.edits } }),
                    ]);
                    const rbOk = results[0].status === "fulfilled" ? results[0].value : null;
                    const srOk = results[1].status === "fulfilled" ? results[1].value : null;
                    if (rbOk && srOk) {
                      toast.success("Published to both libraries", `Rekordbox: ${rbOk.updated} tracks, Serato: ${srOk.updated} tracks`);
                    } else {
                      if (rbOk) toast.success("Published to rekordbox", `${rbOk.updated} track${rbOk.updated !== 1 ? "s" : ""} updated in rekordbox database`);
                      if (srOk) toast.success("Published to Serato", `${srOk.updated} track${srOk.updated !== 1 ? "s" : ""} updated in Serato database`);
                    }
                    if (results[0].status === "rejected") toast.error("rekordbox publish failed", String(results[0].reason));
                    if (results[1].status === "rejected") toast.error("Serato publish failed", String(results[1].reason));
                    if (rbOk?.errors.length) toast.error("rekordbox errors", rbOk.errors[0]);
                    if (srOk?.errors.length) toast.error("Serato errors", srOk.errors[0]);

                    // Aggregate outcome for the one Task Center task
                    const rbUpdated = rbOk?.updated ?? 0;
                    const srUpdated = srOk?.updated ?? 0;
                    const rbResult = results[0];
                    const srResult = results[1];
                    const rbRejectedReason = rbResult.status === "rejected" ? String(rbResult.reason) : null;
                    const srRejectedReason = srResult.status === "rejected" ? String(srResult.reason) : null;
                    if (rbRejectedReason !== null && srRejectedReason !== null) {
                      activity.markFailed(taskId, `rekordbox: ${rbRejectedReason}; Serato: ${srRejectedReason}`);
                    } else if (rbOk && srOk && rbOk.not_found + rbOk.errors.length === 0 && srOk.not_found + srOk.errors.length === 0) {
                      const total = rbUpdated + srUpdated;
                      activity.updateTask(taskId, { detail: `${total} track-write${total === 1 ? "" : "s"} completed — ${rbUpdated} rekordbox / ${srUpdated} Serato` });
                      activity.markCompleted(taskId);
                    } else {
                      const rbIssues = rbOk ? (rbOk.not_found + rbOk.errors.length) : 0;
                      const srIssues = srOk ? (srOk.not_found + srOk.errors.length) : 0;
                      const issueCount = rbIssues + srIssues + (rbRejectedReason !== null ? 1 : 0) + (srRejectedReason !== null ? 1 : 0);
                      let detail: string;
                      if (rbRejectedReason !== null && srOk) {
                        detail = `Serato succeeded (${srUpdated}), rekordbox failed — ${rbRejectedReason}`;
                      } else if (srRejectedReason !== null && rbOk) {
                        detail = `rekordbox succeeded (${rbUpdated}), Serato failed — ${srRejectedReason}`;
                      } else {
                        detail = `Updated ${rbUpdated} rekordbox / ${srUpdated} Serato — ${issueCount} issue${issueCount === 1 ? "" : "s"} to review`;
                      }
                      activity.updateTask(taskId, { detail });
                      activity.markNeedsReview(
                        taskId,
                        `Review ${issueCount} publish issue${issueCount === 1 ? "" : "s"}`,
                        "library-all",
                        issueCount,
                      );
                    }
                    setPendingPublish(null);
                    } catch (e: unknown) {
                      const msg = e instanceof Error ? e.message : String(e);
                      activity.markFailed(taskId, msg);
                      toast.error("Publish failed", msg);
                    } finally { setPublishing(false); }
                  }}>
                    Publish to Both
                  </button>
                )}
                {pendingPublish.sources.has("rb") && (
                  <button className="lp-publish-btn lp-publish-rb" disabled={publishing} onClick={async () => {
                    setPublishing(true);
                    const n = pendingPublish.paths.length;
                    const taskId = activity.addTask(
                      "tag-write",
                      `Publishing ${n} track${n === 1 ? "" : "s"} to rekordbox`,
                    );
                    try {
                      activity.updateTask(taskId, { progress: 20, detail: "Writing tag changes into the rekordbox database" });
                      const res = await invoke<{ updated: number; not_found: number; errors: string[] }>(
                        "publish_tags_to_rekordbox", { request: { file_paths: pendingPublish.paths, ...pendingPublish.edits } }
                      );
                      if (res.updated > 0) toast.success("Published to rekordbox", `${res.updated} track${res.updated !== 1 ? "s" : ""} updated in rekordbox database`);
                      if (res.not_found > 0) toast.error(`${res.not_found} track${res.not_found !== 1 ? "s" : ""} not found`, "Tracks may have been moved or renamed in rekordbox");
                      if (res.errors.length > 0) toast.error("rekordbox error", res.errors[0]);
                      const issueCount = res.not_found + res.errors.length;
                      const summary = issueCount > 0
                        ? `Updated ${res.updated}, not found ${res.not_found}, errors ${res.errors.length}`
                        : `${res.updated} track${res.updated === 1 ? "" : "s"} updated in rekordbox`;
                      if (issueCount > 0) {
                        activity.updateTask(taskId, { detail: summary });
                        activity.markNeedsReview(
                          taskId,
                          `Review ${issueCount} rekordbox publish issue${issueCount === 1 ? "" : "s"}`,
                          "library-all",
                          issueCount,
                        );
                      } else {
                        activity.updateTask(taskId, { detail: summary });
                        activity.markCompleted(taskId);
                      }
                    } catch (e: unknown) {
                      const msg = e instanceof Error ? e.message : String(e);
                      activity.markFailed(taskId, msg);
                      toast.error("rekordbox publish failed", msg);
                    } finally { setPublishing(false); }
                    setPendingPublish(prev => {
                      if (!prev) return null;
                      const next = new Set(prev.sources);
                      next.delete("rb");
                      return next.size === 0 ? null : { ...prev, sources: next };
                    });
                  }}>
                    Publish to Rekordbox
                  </button>
                )}
                {pendingPublish.sources.has("sr") && (
                  <button className="lp-publish-btn lp-publish-sr" disabled={publishing} onClick={async () => {
                    setPublishing(true);
                    const n = pendingPublish.paths.length;
                    const taskId = activity.addTask(
                      "tag-write",
                      `Publishing ${n} track${n === 1 ? "" : "s"} to Serato`,
                    );
                    try {
                      activity.updateTask(taskId, { progress: 20, detail: "Writing tag changes into the Serato database" });
                      const res = await invoke<{ updated: number; not_found: number; errors: string[] }>(
                        "publish_tags_to_serato", { request: { file_paths: pendingPublish.paths, ...pendingPublish.edits } }
                      );
                      if (res.updated > 0) toast.success("Published to Serato", `${res.updated} track${res.updated !== 1 ? "s" : ""} updated in Serato database`);
                      if (res.not_found > 0) toast.error(`${res.not_found} track${res.not_found !== 1 ? "s" : ""} not found`, "Tracks may have been moved or renamed in Serato");
                      if (res.errors.length > 0) toast.error("Serato error", res.errors[0]);
                      const issueCount = res.not_found + res.errors.length;
                      const summary = issueCount > 0
                        ? `Updated ${res.updated}, not found ${res.not_found}, errors ${res.errors.length}`
                        : `${res.updated} track${res.updated === 1 ? "" : "s"} updated in Serato`;
                      if (issueCount > 0) {
                        activity.updateTask(taskId, { detail: summary });
                        activity.markNeedsReview(
                          taskId,
                          `Review ${issueCount} Serato publish issue${issueCount === 1 ? "" : "s"}`,
                          "library-all",
                          issueCount,
                        );
                      } else {
                        activity.updateTask(taskId, { detail: summary });
                        activity.markCompleted(taskId);
                      }
                    } catch (e: unknown) {
                      const msg = e instanceof Error ? e.message : String(e);
                      activity.markFailed(taskId, msg);
                      toast.error("Serato publish failed", msg);
                    } finally { setPublishing(false); }
                    setPendingPublish(prev => {
                      if (!prev) return null;
                      const next = new Set(prev.sources);
                      next.delete("sr");
                      return next.size === 0 ? null : { ...prev, sources: next };
                    });
                  }}>
                    Publish to Serato
                  </button>
                )}
              </div>
            </div>
            <div className="lp-dialog-actions">
              <button className="lp-dialog-btn-cancel" onClick={() => setPendingPublish(null)}>Skip</button>
            </div>
          </div>
        </div>
      )}

      {/* ══ TRACK INFO SLIDE-OUT PANEL ══ */}
      <div className={`lp-info-panel ${infoTrack ? "lp-info-open" : ""}`}>
        {infoTrack && (
          <>
            <div className="lp-info-header">
              <span className="lp-info-heading">Track Info</span>
              <button className="lp-info-close" onClick={() => setInfoTrack(null)} aria-label="Close track info">✕</button>
            </div>

            {/* Artwork + title block */}
            <div className="lp-info-hero">
              <InfoArtwork filePath={infoTrack.filePath || infoTrack.file_path || ""} fallbackUrl={infoTrack.artwork_url} />
              <div className="lp-info-title-block">
                <div className="lp-info-title">{infoTrack.title}</div>
                <div className="lp-info-artist">{infoTrack.artist}</div>
                {infoTrack.album && <div className="lp-info-album">{infoTrack.album}</div>}
              </div>
            </div>

            {/* DJ Section */}
            <div className="lp-info-section">
              <div className="lp-info-section-title">DJ</div>
              <div className="lp-info-grid">
                <div className="lp-info-field"><span className="lp-info-label">BPM</span><span className="lp-info-value">{infoTrack.bpm !== "0" && infoTrack.bpm !== "0.00" ? infoTrack.bpm : ""}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">Key</span><span className="lp-info-value" style={{ color: camelotColor(infoTrack.key) }}>{infoTrack.key || ""}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">Musical Key</span><span className="lp-info-value" style={{ color: camelotColor(infoTrack.musicalKey ?? "") }}>{infoTrack.musicalKey ?? ""}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">Energy</span><span className="lp-info-value">{infoTrack.energy != null ? `${infoTrack.energy}%` : ""}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">Cues</span><span className="lp-info-value">{infoTrack.cueCount ?? ""}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">Loops</span><span className="lp-info-value">{infoTrack.loopCount ?? ""}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">Grid</span><span className="lp-info-value">{infoTrack.gridStatus ?? ""}</span></div>
              </div>
            </div>

            {/* Track Section */}
            <div className="lp-info-section">
              <div className="lp-info-section-title">Track</div>
              <div className="lp-info-grid">
                <div className="lp-info-field"><span className="lp-info-label">Genre</span><span className="lp-info-value">{infoTrack.genre ?? "—"}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">Duration</span><span className="lp-info-value">{infoTrack.duration ?? "—"}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">Rating</span><span className="lp-info-value">{infoTrack.rating != null ? "★".repeat(infoTrack.rating) + "☆".repeat(5 - infoTrack.rating) : "—"}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">Year</span><span className="lp-info-value">{infoTrack.year ?? "—"}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">Label</span><span className="lp-info-value">{infoTrack.label ?? "—"}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">Remixer</span><span className="lp-info-value">{infoTrack.remixer ?? "—"}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">Composer</span><span className="lp-info-value">{infoTrack.composer ?? "—"}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">ISRC</span><span className="lp-info-value">{infoTrack.isrc ?? "—"}</span></div>
              </div>
            </div>

            {/* Audio Section */}
            <div className="lp-info-section">
              <div className="lp-info-section-title">Audio</div>
              <div className="lp-info-grid">
                <div className="lp-info-field"><span className="lp-info-label">Format</span><span className="lp-info-value">{infoTrack.quality || infoTrack.fileType || "—"}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">Bitrate</span><span className="lp-info-value">{infoTrack.bitrate ? `${infoTrack.bitrate} kbps` : "—"}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">Sample Rate</span><span className="lp-info-value">{infoTrack.sampleRate ? `${(infoTrack.sampleRate / 1000).toFixed(1)} kHz` : "—"}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">Channels</span><span className="lp-info-value">{infoTrack.channels ?? "—"}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">Loudness</span><span className="lp-info-value">{infoTrack.loudness != null ? `${infoTrack.loudness.toFixed(1)} LUFS` : "—"}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">Size</span><span className="lp-info-value">{infoTrack.fileSize ?? "—"}</span></div>
              </div>
            </div>

            {/* History Section */}
            <div className="lp-info-section">
              <div className="lp-info-section-title">History</div>
              <div className="lp-info-grid">
                <div className="lp-info-field"><span className="lp-info-label">Date Added</span><span className="lp-info-value">{infoTrack.dateAdded ?? "—"}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">Play Count</span><span className="lp-info-value">{infoTrack.playCount ?? "—"}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">Last Played</span><span className="lp-info-value">{infoTrack.lastPlayed ?? "—"}</span></div>
                <div className="lp-info-field"><span className="lp-info-label">Source</span><span className="lp-info-value">{infoTrack.source === "rb" ? "rekordbox" : infoTrack.source === "sr" ? "Serato" : "—"}</span></div>
              </div>
            </div>

            {/* Cue Points — loaded on demand from ANLZ */}
            <InfoCueSection filePath={infoTrack.filePath || infoTrack.file_path || ""} />

            {/* DJ Notes */}
            <div className="lp-info-section">
              <div className="lp-info-section-title">DJ Notes</div>
              <textarea
                className="lp-info-notes"
                placeholder="Add a personal note... (e.g., great opener, mix at 1:32)"
                value={trackNotes[infoTrack.filePath || infoTrack.file_path || ""] || ""}
                onChange={e => {
                  const fp = infoTrack.filePath || infoTrack.file_path || "";
                  setTrackNotes(prev => ({ ...prev, [fp]: e.target.value }));
                }}
                onBlur={async e => {
                  const fp = infoTrack.filePath || infoTrack.file_path || "";
                  try {
                    await invoke("set_track_note", { filePath: fp, note: e.target.value });
                  } catch (err) {
                    // Note never persisted — tell the user so they can retry,
                    // rather than silently losing what they typed.
                    toast.error(
                      "Could not save note",
                      err instanceof Error ? err.message : String(err),
                    );
                  }
                }}
              />
            </div>

            {/* Comment */}
            {infoTrack.comment && (
              <div className="lp-info-section">
                <div className="lp-info-section-title">Comment</div>
                <div className="lp-info-comment">{infoTrack.comment}</div>
              </div>
            )}

            {/* File path */}
            <div className="lp-info-section lp-info-section-file">
              <div className="lp-info-section-title">File</div>
              <div className="lp-info-filepath">{infoTrack.filePath || infoTrack.file_path || infoTrack.fileName || "—"}</div>
            </div>
          </>
        )}
      </div>

      {/* ══ CROSS-REFERENCE WARNING DIALOG ══ */}
      {crossRefDialog && (
        <div className="lp-dialog-overlay" onClick={() => !removing && setCrossRefDialog(null)}>
          <div className="lp-dialog" onClick={e => e.stopPropagation()}>
            <div className="lp-dialog-title lp-dialog-title-warn">Tracks Found in Both Libraries</div>
            <div className="lp-dialog-body">
              <p>{crossRefDialog.checks.length === 1 ? "This track is" : `${crossRefDialog.checks.length} tracks are`} also referenced
                in {activeLibrary === "serato" ? "rekordbox" : "Serato"}. What would you like to do?</p>
              <div className="lp-dialog-tracklist">
                {crossRefDialog.checks.slice(0, 5).map((c, i) => {
                  const basename = c.path.split("/").pop() || c.path;
                  return <div key={i} className="lp-dialog-track"><span className="lp-dialog-track-title">{basename}</span></div>;
                })}
                {crossRefDialog.checks.length > 5 && (
                  <div className="lp-dialog-more">…and {crossRefDialog.checks.length - 5} more</div>
                )}
              </div>
            </div>
            <div className="lp-dialog-actions lp-dialog-actions-col">
              <button className="lp-dialog-btn-confirm"
                disabled={removing}
                onClick={() => handleRemoveRefs(crossRefDialog.tracks)}>
                {removing ? "Working…" : `Remove from ${activeLibrary === "all" ? "All Libraries" : activeLibrary === "rekordbox" ? "rekordbox" : "Serato"} only (keep files)`}
              </button>
              <button className="lp-dialog-btn-confirm lp-dialog-btn-danger"
                disabled={removing}
                onClick={() => executeTrash(crossRefDialog.tracks)}>
                {removing ? "Working…" : "Remove from both libraries & trash files"}
              </button>
              <button className="lp-dialog-btn-cancel" onClick={() => setCrossRefDialog(null)} disabled={removing}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* ══ LIBRARY STATS OVERLAY ══ */}
      {showStats && stats && (
        <div className="lp-stats-overlay" onClick={() => onCloseStats?.()}>
          <div className="lp-stats-panel" onClick={e => e.stopPropagation()}>
            <div className="lp-stats-header">
              <span className="lp-stats-title">Library Insights</span>
              <button className="lp-stats-close" onClick={() => onCloseStats?.()} aria-label="Close insights">✕</button>
            </div>

            <div className="lp-stats-grid">
              {/* Summary */}
              <div className="lp-stats-card lp-stats-summary">
                <div className="lp-stats-card-title">Overview</div>
                <div className="lp-stats-big-number">{stats.total.toLocaleString()}</div>
                <div className="lp-stats-big-label">tracks</div>
                <div className="lp-stats-meta">
                  {stats.totalHrs > 0 && <span>{stats.totalHrs}h {stats.totalMins}m total</span>}
                  {stats.bpmMin && <span>{stats.bpmMin}–{stats.bpmMax} BPM</span>}
                </div>
                {(stats.rbCount > 0 || stats.srCount > 0) && (
                  <div className="lp-stats-sources">
                    {stats.rbCount > 0 && <span className="lp-stats-src-rb">rekordbox {stats.rbCount}</span>}
                    {stats.srCount > 0 && <span className="lp-stats-src-sr">Serato {stats.srCount}</span>}
                    {stats.bothCount > 0 && <span className="lp-stats-src-both">Both {stats.bothCount}</span>}
                  </div>
                )}
              </div>

              {/* Genres */}
              <div className="lp-stats-card">
                <div className="lp-stats-card-title">Top Genres</div>
                <div className="lp-stats-bars">
                  {stats.topGenres.slice(0, 6).map(([genre, count]) => (
                    <div key={genre} className="lp-stats-bar-row">
                      <span className="lp-stats-bar-label">{genre}</span>
                      <div className="lp-stats-bar-track">
                        <div className="lp-stats-bar-fill lp-stats-bar-genre"
                          style={{ transform: `scaleX(${count / stats.topGenres[0][1]})` }} />
                      </div>
                      <span className="lp-stats-bar-count">{count}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* BPM */}
              <div className="lp-stats-card">
                <div className="lp-stats-card-title">BPM Range</div>
                <div className="lp-stats-bars">
                  {stats.topBpmBuckets.map(([bucket, count]) => (
                    <div key={bucket} className="lp-stats-bar-row">
                      <span className="lp-stats-bar-label">{bucket}</span>
                      <div className="lp-stats-bar-track">
                        <div className="lp-stats-bar-fill lp-stats-bar-bpm"
                          style={{ transform: `scaleX(${count / stats.topBpmBuckets[0][1]})` }} />
                      </div>
                      <span className="lp-stats-bar-count">{count}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Keys */}
              <div className="lp-stats-card">
                <div className="lp-stats-card-title">Top Keys</div>
                <div className="lp-stats-bars">
                  {stats.topKeys.slice(0, 8).map(([key, count]) => (
                    <div key={key} className="lp-stats-bar-row">
                      <span className="lp-stats-bar-label" style={{ color: camelotColor(key) }}>{key}</span>
                      <div className="lp-stats-bar-track">
                        <div className="lp-stats-bar-fill"
                          style={{ transform: `scaleX(${count / stats.topKeys[0][1]})`, background: camelotColor(key) }} />
                      </div>
                      <span className="lp-stats-bar-count">{count}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Formats */}
              <div className="lp-stats-card">
                <div className="lp-stats-card-title">Formats</div>
                <div className="lp-stats-bars">
                  {stats.topFormats.slice(0, 5).map(([fmt, count]) => (
                    <div key={fmt} className="lp-stats-bar-row">
                      <span className="lp-stats-bar-label">{fmt}</span>
                      <div className="lp-stats-bar-track">
                        <div className="lp-stats-bar-fill lp-stats-bar-format"
                          style={{ transform: `scaleX(${count / stats.topFormats[0][1]})` }} />
                      </div>
                      <span className="lp-stats-bar-count">{count}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
