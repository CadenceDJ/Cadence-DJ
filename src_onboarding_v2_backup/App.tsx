import { useState, useEffect, useCallback, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import "./App.css";
import Onboarding, { UserPreferences, DetectedLibrary } from "./Onboarding";
import { toCamelot, camelotColor } from "./camelot";

const API = "http://localhost:8765";

// ── DRAG HOOK ──────────────────────────────────────────────────────────────
// Uses invoke() to call a native Rust command for dragging.
// This is the only reliable approach in Tauri v2 + WebKit.
function useTitleBar(ref: React.RefObject<HTMLElement | null>, excludeSelector?: string) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const exclude = excludeSelector || "button, input, select, a, .stat-pill";

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      if ((e.target as HTMLElement).closest(exclude)) return;
      e.preventDefault();
      invoke("start_window_drag").catch(() => {});
    };

    const onDblClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest(exclude)) return;
      invoke("toggle_maximize").catch(() => {});
    };

    el.addEventListener("mousedown", onMouseDown);
    el.addEventListener("dblclick",  onDblClick);
    return () => {
      el.removeEventListener("mousedown", onMouseDown);
      el.removeEventListener("dblclick",  onDblClick);
    };
  }, [ref, excludeSelector]);
}

// ── TYPES ──────────────────────────────────────────────────────────────────
interface Track {
  id: number;
  title: string;
  artist: string;
  album: string;
  genre: string;
  bpm: number | null;
  key: string;
  duration: number | null;
  file_format: string;
  bitrate: number | null;
  quality_grade: string;
  play_count: number;
  date_added: string;
  comment: string;
  analyzed: boolean;
}

interface Playlist {
  id: number;
  name: string;
  parent_id: number | null;
  is_folder: boolean;
  sort_order: number;
  children?: Playlist[];
}

interface Stats {
  total_tracks: number;
  never_played: number;
  no_genre: number;
  analyzed: number;
  quality: { green: number; yellow: number; orange: number; red: number };
}

// ── HELPERS ────────────────────────────────────────────────────────────────
function formatDuration(secs: number | null): string {
  if (!secs) return "--:--";
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function formatBpm(bpm: number | null): string {
  if (!bpm) return "---";
  return bpm.toFixed(1);
}

// ── SIDEBAR ITEM ───────────────────────────────────────────────────────────
function PlaylistNode({
  item, activeId, onSelect, depth = 0,
}: {
  item: Playlist;
  activeId: number | null;
  onSelect: (id: number | null, name: string) => void;
  depth?: number;
}) {
  const [open, setOpen] = useState(depth === 0);

  if (item.is_folder) {
    return (
      <div>
        <div
          className="playlist-item"
          style={{ paddingLeft: `${12 + depth * 12}px` }}
          onClick={() => setOpen(!open)}
        >
          <span className="icon">{open ? "📂" : "📁"}</span>
          <span className="name">{item.name}</span>
        </div>
        {open && item.children && (
          <div>
            {item.children.map((child) => (
              <PlaylistNode key={child.id} item={child} activeId={activeId} onSelect={onSelect} depth={depth + 1} />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`playlist-item ${activeId === item.id ? "active" : ""}`}
      style={{ paddingLeft: `${12 + depth * 12}px` }}
      onClick={() => onSelect(item.id, item.name)}
    >
      <span className="icon">♫</span>
      <span className="name">{item.name}</span>
    </div>
  );
}

// ── MAIN APP ───────────────────────────────────────────────────────────────
function App() {
  const [onboarded, setOnboarded] = useState(() => !!localStorage.getItem("cadence_onboarded"));
  const [prefs, setPrefs] = useState<UserPreferences>(() => {
    const saved = localStorage.getItem("cadence_prefs");
    return saved ? JSON.parse(saved) : { exportFormat: "camelot", theme: "auto", trackDensity: "comfortable", topFeatures: [] };
  });

  const toolbarRef = useRef<HTMLDivElement>(null);
  useTitleBar(toolbarRef, "button, input, select, a, .stat-pill");

  const [stats, setStats] = useState<Stats | null>(null);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [totalTracks, setTotalTracks] = useState(0);
  const [activePlaylist, setActivePlaylist] = useState<{ id: number | null; name: string }>({ id: null, name: "All Tracks" });
  const [selectedTrack, setSelectedTrack] = useState<Track | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);

  const rowHeight = prefs.trackDensity === "compact" ? 28 : prefs.trackDensity === "spacious" ? 48 : 36;

  useEffect(() => {
    const apply = (theme: UserPreferences["theme"]) => {
      const resolved = theme === "auto"
        ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
        : theme;
      document.documentElement.setAttribute("data-theme", resolved);
    };

    apply(prefs.theme);

    if (prefs.theme === "auto") {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      const handler = () => apply("auto");
      mq.addEventListener("change", handler);
      return () => mq.removeEventListener("change", handler);
    }
  }, [prefs.theme]);

  useEffect(() => {
    fetch(`${API}/library/stats`).then(r => r.json()).then(setStats).catch(() => {});
  }, []);

  useEffect(() => {
    fetch(`${API}/playlists/tree`).then(r => r.json()).then(setPlaylists).catch(console.error);
  }, []);

  const loadTracks = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: "200", offset: "0" });
      if (search) params.set("search", search);
      if (activePlaylist.id) params.set("playlist_id", String(activePlaylist.id));
      const res = await fetch(`${API}/tracks?${params}`);
      const data = await res.json();
      setTracks(data.tracks || []);
      setTotalTracks(data.total || 0);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [search, activePlaylist]);

  useEffect(() => {
    const t = setTimeout(loadTracks, 200);
    return () => clearTimeout(t);
  }, [loadTracks]);

  if (!onboarded) {
    // Build detected libraries array from what the backend found
    const detected: DetectedLibrary[] = [];
    if (stats && stats.total_tracks > 0) {
      detected.push({
        type: "rekordbox",
        path: "~/Music/rekordbox/rekordbox.xml",
        trackCount: stats.total_tracks,
      });
    }

    return (
      <Onboarding
        detected={detected}
        onComplete={(p) => {
          setPrefs(p);
          setOnboarded(true);
          localStorage.setItem("cadence_prefs", JSON.stringify(p));
          localStorage.setItem("cadence_onboarded", "1");
          if (p.topFeatures?.length) {
            localStorage.setItem("cadence_top_features", JSON.stringify(p.topFeatures));
          }
        }}
      />
    );
  }

  return (
    <div className="app">
      {/* TOOLBAR — drag region */}
      <div ref={toolbarRef} className="toolbar">
        <div className="toolbar-drag-left" />
        <div className="toolbar-center">
          <input
            className="search-bar"
            placeholder="Search tracks, artists, albums..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="toolbar-right">
          {stats && (
            <>
              <div className="stat-pill"><span>{stats.total_tracks.toLocaleString()}</span> tracks</div>
              <div className="stat-pill"><span>{stats.analyzed.toLocaleString()}</span> analyzed</div>
              <div className="stat-pill"><span>{stats.quality.green.toLocaleString()}</span> lossless</div>
            </>
          )}
        </div>
      </div>

      {/* SIDEBAR */}
      <div className="sidebar">
        <div className="sidebar-section">Library</div>
        <div
          className={`playlist-item ${!activePlaylist.id ? "active" : ""}`}
          onClick={() => setActivePlaylist({ id: null, name: "All Tracks" })}
        >
          <span className="icon">🎵</span>
          <span className="name">All Tracks</span>
          {stats && <span className="count">{stats.total_tracks.toLocaleString()}</span>}
        </div>
        <div className="sidebar-section">Playlists</div>
        {playlists.map((p) => (
          <PlaylistNode
            key={p.id}
            item={p}
            activeId={activePlaylist.id}
            onSelect={(id, name) => { setActivePlaylist({ id, name }); setSelectedTrack(null); }}
          />
        ))}
      </div>

      {/* MAIN */}
      <div className="main">
        <div className="track-list-header">
          <div></div>
          <div>Title</div>
          <div>Artist</div>
          <div>Genre</div>
          <div>BPM</div>
          <div>Key</div>
          <div>Key ♩</div>
          <div>Time</div>
          <div>Format</div>
          <div></div>
        </div>
        <div className="track-list">
          {loading && <div className="loading">Loading...</div>}
          {!loading && tracks.length === 0 && (
            <div className="empty">
              <div className="icon">🎵</div>
              <div>No tracks found</div>
            </div>
          )}
          {!loading && tracks.map((track) => {
            const camelot = toCamelot(track.key);
            const keyColor = camelotColor(camelot);
            return (
              <div
                key={track.id}
                className={`track-row ${selectedTrack?.id === track.id ? "active" : ""}`}
                style={{ height: `${rowHeight}px` }}
                onClick={() => setSelectedTrack(track)}
              >
                <div><div className={`quality-dot ${track.quality_grade}`} /></div>
                <div className="title">{track.title || "Unknown Title"}</div>
                <div className="artist">{track.artist || "Unknown Artist"}</div>
                <div className="genre">{track.genre || "—"}</div>
                <div className="bpm">{formatBpm(track.bpm)}</div>
                <div className="key-cam" style={{ color: keyColor }}>{camelot || "—"}</div>
                <div className="key-mus">{track.key || "—"}</div>
                <div className="duration">{formatDuration(track.duration)}</div>
                <div className="format">{track.file_format || "—"}</div>
                <div></div>
              </div>
            );
          })}
          {!loading && totalTracks > 200 && (
            <div className="loading" style={{ fontSize: 11 }}>
              Showing 200 of {totalTracks.toLocaleString()} — search to filter
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default App;
