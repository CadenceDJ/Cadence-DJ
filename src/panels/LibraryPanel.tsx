import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { ActiveView, TopTrack } from "../AppShell";
import { UserPreferences } from "../Onboarding";
import { camelotColor } from "../camelot";
import { useColResize } from "../hooks/useColResize";

// ── Column label map (used for header + ghost) ──────────────────
const COL_LABELS = ["", "Title", "Artist", "BPM", "Key", "Quality"] as const;

// ── Column specs: dot | title | artist | bpm | key | quality ───
const LP_COL_SPECS = [
  { init: 20,  min: 20              }, // status dot — not resizable
  { init: 200, min: 80,  flex: true }, // title
  { init: 160, min: 60,  flex: true }, // artist
  { init: 64,  min: 48              }, // bpm
  { init: 76,  min: 60              }, // key  ← wide enough for "11A" / "Dbm"
  { init: 80,  min: 56              }, // quality
];

interface Props {
  activeView:    ActiveView;
  search:        string;
  onTrackSelect: () => void;
  prefs:         UserPreferences;
  topTracks?:    TopTrack[];
}

// ── Types ──────────────────────────────────────────────────────
type SortCol = "title" | "artist" | "bpm" | "key" | "quality";
type SortDir = "asc" | "desc";

interface Track {
  title:   string;
  artist:  string;
  bpm:     string;
  key:     string;
  quality: string;
  warn?:   boolean;
  seed:    number; // for deterministic waveform
}

// ── Mock data ──────────────────────────────────────────────────
const MOCK: Track[] = [
  { title: "Red Lights",       artist: "Tiësto",        bpm: "128.0", key: "8A",  quality: "FLAC", seed: 1   },
  { title: "Miracle Maker",    artist: "Mark Ronson",   bpm: "122.0", key: "5B",  quality: "320",  seed: 2   },
  { title: "New Gold",         artist: "Gorillaz",      bpm: "118.0", key: "11A", quality: "AIFF", seed: 3   },
  { title: "Rhyme Dust",       artist: "MK",            bpm: "126.0", key: "3A",  quality: "320",  seed: 4   },
  { title: "Padam Padam",      artist: "Kylie Minogue", bpm: "124.0", key: "6B",  quality: "192",  warn:true, seed: 5 },
  { title: "Actual Life",      artist: "Fred again..",  bpm: "132.0", key: "9B",  quality: "FLAC", seed: 6   },
  { title: "Escapism",         artist: "RAYE",          bpm: "140.0", key: "1A",  quality: "WAV",  seed: 7   },
  { title: "Barricade",        artist: "Underworld",    bpm: "136.0", key: "4A",  quality: "320",  seed: 8   },
  { title: "Push The Feeling", artist: "Nightcrawlers", bpm: "132.0", key: "7B",  quality: "128",  warn:true, seed: 9 },
  { title: "French Kiss",      artist: "Lil Louis",     bpm: "120.0", key: "2A",  quality: "FLAC", seed: 10  },
  { title: "Saturn",           artist: "Stevie Wonder", bpm: "94.0",  key: "6A",  quality: "AIFF", seed: 11  },
  { title: "One More Time",    artist: "Daft Punk",     bpm: "123.0", key: "7A",  quality: "FLAC", seed: 12  },
];

// ── Waveform overview ──────────────────────────────────────────
// Deterministic pseudo-random using seed
function prng(seed: number) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) & 0xffffffff; return (s >>> 0) / 4294967296; };
}

function WaveformBar({ seed, color, height = 36 }: { seed: number; color: string; height?: number }) {
  const bars   = 80;
  const rand   = prng(seed);
  const values = Array.from({ length: bars }, () => 0.15 + rand() * 0.85);
  const w      = 100 / bars;

  return (
    <svg
      viewBox={`0 0 100 1`}
      preserveAspectRatio="none"
      style={{ width: "100%", height, display: "block" }}
      aria-hidden
    >
      {values.map((v, i) => {
        const barH = v * 0.9;
        const y    = (1 - barH) / 2;
        return (
          <rect
            key={i}
            x={i * w + w * 0.08}
            y={y}
            width={w * 0.84}
            height={barH}
            fill={color}
            opacity={0.55 + v * 0.45}
            rx={0.02}
          />
        );
      })}
    </svg>
  );
}

// ── Quality badge ──────────────────────────────────────────────
function qualityVariant(q: string, warn?: boolean) {
  if (warn) return "badge badge-amber";
  if (q === "FLAC" || q === "AIFF" || q === "WAV") return "badge badge-green";
  if (q === "320") return "badge badge-neutral";
  return "badge badge-amber";
}

// ── Context menu ───────────────────────────────────────────────
interface CtxMenu { x: number; y: number; col: SortCol | null }

const ALL_COLS: { id: SortCol; label: string }[] = [
  { id: "title",   label: "Title"   },
  { id: "artist",  label: "Artist"  },
  { id: "bpm",     label: "BPM"     },
  { id: "key",     label: "Key"     },
  { id: "quality", label: "Quality" },
];

function ContextMenu({
  menu, sortCol, sortDir, onSort, onClose,
}: {
  menu: CtxMenu;
  sortCol: SortCol;
  sortDir: SortDir;
  onSort: (col: SortCol, dir: SortDir) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    setTimeout(() => document.addEventListener("mousedown", h), 10);
    return () => document.removeEventListener("mousedown", h);
  }, [onClose]);

  const sortBy = (col: SortCol) => {
    const newDir = col === sortCol && sortDir === "asc" ? "desc" : "asc";
    onSort(col, newDir);
    onClose();
  };

  return (
    <div
      ref={ref}
      className="lp-ctx-menu"
      style={{ top: menu.y, left: menu.x }}
      role="menu"
    >
      <div className="lp-ctx-section-label">Sort by</div>
      {ALL_COLS.map(c => (
        <button
          key={c.id}
          className={`lp-ctx-item ${sortCol === c.id ? "lp-ctx-item-active" : ""}`}
          onClick={() => sortBy(c.id)}
          role="menuitem"
        >
          <span>{c.label}</span>
          {sortCol === c.id && (
            <svg width="9" height="9" viewBox="0 0 9 9" fill="none">
              {sortDir === "asc"
                ? <path d="M4.5 7V2M2 4.5L4.5 2L7 4.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
                : <path d="M4.5 2v5M2 4.5L4.5 7L7 4.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
              }
            </svg>
          )}
        </button>
      ))}
      <div className="lp-ctx-divider"/>
      <div className="lp-ctx-section-label">View options</div>
      <button className="lp-ctx-item lp-ctx-item-dim" role="menuitem" onClick={onClose}>
        Show waveform overview
        <span className="lp-ctx-item-check">✓</span>
      </button>
      <button className="lp-ctx-item lp-ctx-item-dim" role="menuitem" onClick={onClose}>
        Show status column
        <span className="lp-ctx-item-check">✓</span>
      </button>
      <div className="lp-ctx-divider"/>
      <button className="lp-ctx-item" role="menuitem" onClick={onClose}>
        Track Details
        <span className="lp-ctx-item-hint">⌘I</span>
      </button>
      <button className="lp-ctx-item" role="menuitem" onClick={onClose}>
        Analyse Selected
        <span className="lp-ctx-item-hint">⌘A</span>
      </button>
    </div>
  );
}

// ── Sort helpers ───────────────────────────────────────────────
function sortTracks(tracks: Track[], col: SortCol, dir: SortDir): Track[] {
  return [...tracks].sort((a, b) => {
    let av: string | number = a[col];
    let bv: string | number = b[col];
    if (col === "bpm") { av = parseFloat(av as string); bv = parseFloat(bv as string); }
    const cmp = av < bv ? -1 : av > bv ? 1 : 0;
    return dir === "asc" ? cmp : -cmp;
  });
}

// ── Main component ─────────────────────────────────────────────
export default function LibraryPanel({ activeView, search, onTrackSelect, prefs, topTracks = [] }: Props) {
  const [sortCol,      setSortCol]      = useState<SortCol>("title");
  const [sortDir,      setSortDir]      = useState<SortDir>("asc");
  const [selectedIdx,  setSelectedIdx]  = useState<number | null>(null);
  const [ctxMenu,      setCtxMenu]      = useState<CtxMenu | null>(null);
  const waveContainerRef = useRef<HTMLDivElement>(null);

  // Resizable + reorderable columns
  const { containerRef: colRef, gridTemplate, order, startResize, startReorder, dragState } = useColResize(LP_COL_SPECS);

  // Convert real TopTracks → internal Track shape for the "most played" view
  const realTracks: Track[] = useMemo(() =>
    topTracks.map((t, i) => ({
      title:   t.title   || "Unknown Title",
      artist:  t.artist  || "Unknown Artist",
      bpm:     t.bpm     || "—",
      key:     t.key     || "—",
      quality: "—",   // not available from top-track scan
      seed:    i + 100, // deterministic waveform seed
    })),
  [topTracks]);

  // Which track list to use: real tracks for "most played", mock for everything else
  const isRecentView  = activeView === "library-recent";
  const sourceList    = isRecentView && realTracks.length > 0 ? realTracks : MOCK;

  // Filter + sort
  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    const base = q
      ? sourceList.filter(t =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.bpm.includes(q) ||
          t.key.toLowerCase().includes(q)
        )
      : sourceList;
    return sortTracks(base, sortCol, sortDir);
  }, [search, sortCol, sortDir, sourceList]);

  const selectedTrack = selectedIdx != null ? filtered[selectedIdx] : filtered[0];

  const rowH = prefs.trackDensity === "compact" ? 28
    : prefs.trackDensity === "spacious"  ? 48
    : 36;

  // Column header click → sort
  const handleHeaderClick = (col: SortCol) => {
    if (sortCol === col) {
      setSortDir(d => d === "asc" ? "desc" : "asc");
    } else {
      setSortCol(col);
      setSortDir("asc");
    }
  };

  // Column header right-click → context menu
  const handleHeaderRightClick = useCallback((e: React.MouseEvent, col: SortCol) => {
    e.preventDefault();
    setCtxMenu({ x: e.clientX, y: e.clientY, col });
  }, []);

  // Track row right-click
  const handleRowRightClick = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setCtxMenu({ x: e.clientX, y: e.clientY, col: null });
  }, []);

  // Sort indicator
  const SortArrow = ({ col }: { col: SortCol }) => {
    if (sortCol !== col) return (
      <svg className="lp-sort-arrow lp-sort-arrow-idle" width="8" height="8" viewBox="0 0 8 8" fill="none">
        <path d="M4 1v6M1.5 3.5L4 1L6.5 3.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" opacity=".35"/>
      </svg>
    );
    return (
      <svg className="lp-sort-arrow lp-sort-arrow-active" width="8" height="8" viewBox="0 0 8 8" fill="none">
        {sortDir === "asc"
          ? <path d="M4 7V1M1.5 3.5L4 1L6.5 3.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
          : <path d="M4 1v6M1.5 4.5L4 7L6.5 4.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
        }
      </svg>
    );
  };

  return (
    <div className="lp-root">

      {/* ── Waveform overview strip ── */}
      <div className="lp-wave-strip" ref={waveContainerRef} aria-label="Waveform overview">
        {selectedTrack && (
          <>
            <div className="lp-wave-meta">
              <span className="lp-wave-title">{selectedTrack.title}</span>
              <span className="lp-wave-artist">{selectedTrack.artist}</span>
              <span className="lp-wave-bpm">{selectedTrack.bpm} BPM</span>
              <span
                className="lp-wave-key"
                style={{ color: camelotColor(selectedTrack.key) }}
              >
                {selectedTrack.key}
              </span>
            </div>
            <div className="lp-wave-viz">
              <WaveformBar
                seed={selectedTrack.seed}
                color={camelotColor(selectedTrack.key)}
              />
              {/* Playhead line */}
              <div className="lp-wave-playhead"/>
              {/* Beat grid ticks */}
              <div className="lp-wave-grid">
                {Array.from({ length: 16 }).map((_, i) => (
                  <div key={i} className={`lp-wave-tick ${i % 4 === 0 ? "lp-wave-tick-beat" : ""}`}/>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      {/* ── Column headers ── */}
      <div
        ref={colRef}
        className="lp-header"
        style={{ display: "grid", gridTemplateColumns: gridTemplate, position: "relative" }}
        onContextMenu={e => { e.preventDefault(); setCtxMenu({ x: e.clientX, y: e.clientY, col: null }); }}
      >
        {/* dot cell — not sortable */}
        <div className="lp-header-cell" style={{ position: "relative" }}>
          <div className="col-resize-handle" onMouseDown={e => startResize(0, e)}/>
        </div>
        {(["title", "artist", "bpm", "key", "quality"] as SortCol[]).map((col, vi) => {
          const visualIdx = vi + 1; // offset for dot col
          const isDraggingThis = dragState?.live && dragState.fromVisual === visualIdx;
          return (
            <div
              key={col}
              className={`lp-header-cell lp-header-sortable ${sortCol === col ? "lp-header-sorted" : ""} ${isDraggingThis ? "lp-col-dragging" : ""}`}
              style={{ position: "relative", cursor: "grab" }}
              onMouseDown={e => startReorder(visualIdx, e, () => handleHeaderClick(col))}
              onContextMenu={e => handleHeaderRightClick(e, col)}
              title={`Drag to reorder · Click to sort by ${col}`}
            >
              {["Title", "Artist", "BPM", "Key", "Quality"][vi]}
              <SortArrow col={col}/>
              {/* Resize handle on all but last column */}
              {vi < 4 && (
                <div className="col-resize-handle" onMouseDown={e => { e.stopPropagation(); startResize(visualIdx, e); }}/>
              )}
            </div>
          );
        })}

        {/* Drop indicator — blue line at insertion point */}
        {dragState?.live && (() => {
          const el = colRef.current;
          if (!el) return null;
          const cells = Array.from(el.children) as HTMLElement[];
          const idx = Math.min(dragState.toVisual, cells.length - 1);
          const refCell = cells[Math.max(0, idx - (dragState.toVisual > 0 ? 1 : 0))];
          if (!refCell) return null;
          const parentRect = el.getBoundingClientRect();
          const cellRect   = refCell.getBoundingClientRect();
          const xPos = dragState.toVisual === 0
            ? cellRect.left - parentRect.left
            : cellRect.right - parentRect.left;
          return (
            <div
              className="lp-col-drop-indicator"
              style={{ left: xPos }}
              aria-hidden
            />
          );
        })()}
      </div>

      {/* Column drag ghost — follows cursor */}
      {dragState?.live && (() => {
        const specIdx = order[dragState.fromVisual];
        const label   = COL_LABELS[specIdx] ?? "";
        return (
          <div
            className="lp-col-ghost"
            style={{ left: dragState.clientX, top: dragState.clientY }}
            aria-hidden
          >
            {label}
          </div>
        );
      })()}

      {/* ── Track rows ── */}
      <div className="lp-list">
        {filtered.map((t, i) => (
          <div
            key={i}
            className={`lp-row ${selectedIdx === i ? "lp-row-selected" : ""}`}
            style={{ height: rowH, display: "grid", gridTemplateColumns: gridTemplate }}
            onClick={() => { setSelectedIdx(i); onTrackSelect(); }}
            onContextMenu={handleRowRightClick}
          >
            <div className={`lp-status-dot ${t.warn ? "lp-status-warn" : "lp-status-ok"}`}/>
            <div className="lp-title">{t.title}</div>
            <div className="lp-artist">{t.artist}</div>
            <div className="lp-bpm">{t.bpm}</div>
            <div className="lp-key" style={{ color: camelotColor(t.key) }}>{t.key}</div>
            <div>
              <span className={qualityVariant(t.quality, t.warn)}>{t.quality}</span>
            </div>
          </div>
        ))}
      </div>

      {/* ── Status bar ── */}
      <div className="lp-statusbar">
        <span>{filtered.length} tracks</span>
        {isRecentView && realTracks.length > 0 && (
          <>
            <div className="lp-statusbar-divider"/>
            <span className="lp-statusbar-source">Most played from your library</span>
          </>
        )}
        <div className="lp-statusbar-divider"/>
        <span>
          Sorted by {sortCol} {sortDir === "asc" ? "↑" : "↓"}
        </span>
        {search && (
          <>
            <div className="lp-statusbar-divider"/>
            <span>Filtering: "{search}"</span>
          </>
        )}
      </div>

      {/* ── Context menu ── */}
      {ctxMenu && (
        <ContextMenu
          menu={ctxMenu}
          sortCol={sortCol}
          sortDir={sortDir}
          onSort={(col, dir) => { setSortCol(col); setSortDir(dir); }}
          onClose={() => setCtxMenu(null)}
        />
      )}
    </div>
  );
}
