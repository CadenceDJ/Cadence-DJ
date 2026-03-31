import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { ActiveView } from "../AppShell";
import "./Commander.css";

// ── Types ─────────────────────────────────────────────────────
export interface CommandItem {
  id:       string;
  label:    string;
  subtitle?: string;
  icon:     React.ReactNode;
  iconColor: "blue" | "green" | "amber" | "purple" | "neutral";
  category: string;
  keywords: string[];
  action:   () => void;
}

interface TrackResult {
  title: string;
  artist: string;
  file_path: string;
}

interface CommanderProps {
  open:           boolean;
  onClose:        () => void;
  onNavigate:     (view: ActiveView) => void;
  onStartScan:    () => void;
  onOpenJobQueue: () => void;
  onSwitchSource?: (source: "all" | "rekordbox" | "serato") => void;
  onReportBug?:   () => void;
  tracks?:        TrackResult[];
  onSelectTrack?: (filePath: string) => void;
}

// ── SVG Icons ─────────────────────────────────────────────────
const IconLibrary = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <rect x="1.5" y="2" width="3" height="10" rx="1"/>
    <rect x="5.5" y="2" width="3" height="10" rx="1"/>
    <path d="M9.5 3.5l2.8-.8a.5.5 0 01.6.5v7.8a.5.5 0 01-.6.5L9.5 10.5"/>
  </svg>
);
const IconClock = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="7" cy="7" r="5.5"/>
    <path d="M7 4.5V7l2 1.5"/>
  </svg>
);
// IconHeadphones and IconSparkle removed — Prep commands hidden until implemented
const IconHeart = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M7 11.5S1.5 8 1.5 4.5a2.83 2.83 0 015.5-1 2.83 2.83 0 015.5 1C12.5 8 7 11.5 7 11.5z"/>
  </svg>
);
const IconCopy = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <rect x="4.5" y="4.5" width="8" height="8" rx="1.5"/>
    <path d="M4.5 9.5H3a1 1 0 01-1-1V3a1 1 0 011-1h5.5a1 1 0 011 1v1.5"/>
  </svg>
);
const IconWifi = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M1.5 5.5a8 8 0 0111 0M4 8a4.5 4.5 0 016 0M6.5 10.5a1 1 0 011 0"/>
    <circle cx="7" cy="11.5" r=".5" fill="currentColor"/>
  </svg>
);
const IconTag = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 2h4.5l5 5a1.4 1.4 0 010 2L9 11.5a1.4 1.4 0 01-2 0L2 6.5V2z"/>
    <circle cx="5" cy="5" r=".8" fill="currentColor"/>
  </svg>
);
const IconFile = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 1.5h5.5L11 4v8.5a.5.5 0 01-.5.5h-7a.5.5 0 01-.5-.5v-11a.5.5 0 01.5-.5z"/>
    <path d="M8.5 1.5V4H11"/>
    <line x1="4.5" y1="7" x2="9.5" y2="7"/>
    <line x1="4.5" y1="9.5" x2="7.5" y2="9.5"/>
  </svg>
);
const IconCircle = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4">
    <circle cx="7" cy="7" r="5.5" strokeDasharray="2 2"/>
  </svg>
);
const IconRefresh = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11.5 7a4.5 4.5 0 11-1.1-2.9"/>
    <path d="M10 1.5v3h3"/>
  </svg>
);
const IconQueue = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
    <line x1="2" y1="4.5" x2="12" y2="4.5"/>
    <line x1="2" y1="7" x2="12" y2="7"/>
    <line x1="2" y1="9.5" x2="8" y2="9.5"/>
  </svg>
);
const IconFolder = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 3.5h3.5l1.5 1.5H12a.5.5 0 01.5.5v5a.5.5 0 01-.5.5H2a.5.5 0 01-.5-.5V4a.5.5 0 01.5-.5z"/>
  </svg>
);
const IconStore = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M1.5 5.5V12h11V5.5"/>
    <path d="M1 2.5h12l-1 3H2L1 2.5z"/>
    <path d="M5.5 8.5h3v3.5h-3z"/>
  </svg>
);
const IconBackup = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M7 10.5V3.5M7 3.5L4.5 6M7 3.5L9.5 6"/>
    <path d="M2 9v2.5a1 1 0 001 1h8a1 1 0 001-1V9"/>
  </svg>
);
const IconDisc = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4">
    <circle cx="7" cy="7" r="5.5"/>
    <circle cx="7" cy="7" r="1.5"/>
  </svg>
);
const IconGear = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="7" cy="7" r="2"/>
    <path d="M7 1.5v1M7 11.5v1M1.5 7h1M11.5 7h1M3.2 3.2l.7.7M10.1 10.1l.7.7M10.1 3.9l.7-.7M3.2 10.8l.7-.7"/>
  </svg>
);
const IconUser = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="7" cy="5" r="2.5"/>
    <path d="M2.5 12.5c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4"/>
  </svg>
);
const IconChat = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 2h10a1 1 0 011 1v6a1 1 0 01-1 1H8l-3 2.5V10H2a1 1 0 01-1-1V3a1 1 0 011-1z"/>
  </svg>
);
const IconBug = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="7" cy="8.5" rx="3" ry="3.5"/>
    <circle cx="7" cy="4" r="2"/>
    <path d="M1.5 7h2M10.5 7h2M2 10.5l1.5-1M12 10.5l-1.5-1M2.5 4.5l2 1M11.5 4.5l-2 1"/>
  </svg>
);

// ── Commander ─────────────────────────────────────────────────
export default function Commander({
  open, onClose, onNavigate, onStartScan, onOpenJobQueue, onSwitchSource, onReportBug, tracks, onSelectTrack,
}: CommanderProps) {
  const [query,        setQuery]        = useState("");
  const [selectedIdx,  setSelectedIdx]  = useState(0);
  const inputRef                        = useRef<HTMLInputElement>(null);
  const listRef                         = useRef<HTMLDivElement>(null);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ── All commands ────────────────────────────────────────────
  const allCommands = useMemo<CommandItem[]>(() => [
    // Navigate
    {
      id: "nav-library",   label: "All Tracks",       subtitle: "Your full library",
      icon: <IconLibrary />, iconColor: "blue", category: "Navigate",
      keywords: ["library","tracks","all","music","songs"],
      action: () => { onNavigate("library-all"); onClose(); },
    },
    {
      id: "nav-recent",    label: "Recently Added",   subtitle: "Tracks added in the last 30 days",
      icon: <IconClock />, iconColor: "blue", category: "Navigate",
      keywords: ["recent","added","new","latest"],
      action: () => { onNavigate("library-recent"); onClose(); },
    },
    {
      id: "nav-setbuilder", label: "AI Set Builder",   subtitle: "Generate a DJ set with energy flow",
      icon: <IconDisc />, iconColor: "amber", category: "Navigate",
      keywords: ["set","builder","ai","generate","playlist","mix","prep"],
      action: () => { onNavigate("prep-sets" as ActiveView); onClose(); },
    },
    {
      id: "nav-practice",  label: "Practice Mode",     subtitle: "Compare two tracks with crossfader",
      icon: <IconDisc />, iconColor: "green", category: "Navigate",
      keywords: ["practice","compare","mix","transition","crossfade","deck"],
      action: () => { onNavigate("practice" as ActiveView); onClose(); },
    },
    {
      id: "nav-health",    label: "Library Health",   subtitle: "Fix your library — ⌘⇧H",
      icon: <IconHeart />, iconColor: "amber", category: "Navigate",
      keywords: ["health","fix","issues","problems","clean"],
      action: () => { onNavigate("health-overview"); onClose(); },
    },
    {
      id: "nav-duplicates", label: "Duplicates",      subtitle: "Find and resolve duplicate tracks — ⌘⇧D",
      icon: <IconCopy />, iconColor: "amber", category: "Navigate",
      keywords: ["duplicates","duplicate","copies","dupe"],
      action: () => { onNavigate("health-duplicates"); onClose(); },
    },
    {
      id: "nav-quality",   label: "Low Quality",      subtitle: "Tracks below quality threshold",
      icon: <IconWifi />, iconColor: "amber", category: "Navigate",
      keywords: ["quality","bitrate","low","mp3","audio"],
      action: () => { onNavigate("health-quality"); onClose(); },
    },
    {
      id: "nav-tags",      label: "Missing Tags",          subtitle: "Tracks with incomplete metadata",
      icon: <IconTag />, iconColor: "amber", category: "Navigate",
      keywords: ["tags","metadata","missing","genre","artist","bpm"],
      action: () => { onNavigate("health-missing-tags"); onClose(); },
    },
    {
      id: "nav-files",     label: "Missing Files",    subtitle: "Broken or offline file paths",
      icon: <IconFile />, iconColor: "amber", category: "Navigate",
      keywords: ["missing","files","offline","broken","path"],
      action: () => { onNavigate("health-missing-files"); onClose(); },
    },
    {
      id: "nav-orphans",   label: "Unplayed in Software",  subtitle: "Zero software plays — CDJ/XDJ plays not counted",
      icon: <IconCircle />, iconColor: "neutral", category: "Navigate",
      keywords: ["stale","unplayed","unused","neglected","software","cdj"],
      action: () => { onNavigate("health-orphans"); onClose(); },
    },
    // Tools
    {
      id: "nav-organize",  label: "File Consolidator", subtitle: "Organize files by artist folder — ⌘⇧O",
      icon: <IconFolder />, iconColor: "blue", category: "Navigate",
      keywords: ["organize","consolidate","move","files","folders","artist"],
      action: () => { onNavigate("organize" as ActiveView); onClose(); },
    },
    {
      id: "nav-stores",    label: "Music Stores",      subtitle: "Browse and buy tracks — ⌘⇧S",
      icon: <IconStore />, iconColor: "green", category: "Navigate",
      keywords: ["stores","buy","purchase","beatport","bandcamp","juno"],
      action: () => { onNavigate("stores" as ActiveView); onClose(); },
    },
    {
      id: "nav-backups",   label: "Backups",            subtitle: "Library backup snapshots — ⌘⇧B",
      icon: <IconBackup />, iconColor: "blue", category: "Navigate",
      keywords: ["backups","backup","snapshot","restore","save"],
      action: () => { onNavigate("backups" as ActiveView); onClose(); },
    },
    {
      id: "nav-community", label: "Community",           subtitle: "Discover sets and connect with DJs",
      icon: <IconUser />, iconColor: "purple", category: "Navigate",
      keywords: ["community","social","dj","sets","discover","profile"],
      action: () => { onNavigate("community" as ActiveView); onClose(); },
    },
    {
      id: "nav-insights",  label: "Library Insights",    subtitle: "Genre, BPM, key analytics",
      icon: <IconGear />, iconColor: "blue", category: "Navigate",
      keywords: ["insights","analytics","stats","genre","bpm","key"],
      action: () => { onNavigate("insights" as ActiveView); onClose(); },
    },
    {
      id: "nav-export",    label: "USB Export",          subtitle: "Export tracks to USB for CDJs",
      icon: <IconBackup />, iconColor: "amber", category: "Navigate",
      keywords: ["export","usb","cdj","pioneer","denon","drive"],
      action: () => { onNavigate("export" as ActiveView); onClose(); },
    },
    // Sources
    ...(onSwitchSource ? [
      {
        id: "source-all",  label: "All Libraries",    subtitle: "Show tracks from all sources — ⌘1",
        icon: <IconDisc />, iconColor: "neutral" as const, category: "Sources",
        keywords: ["all","libraries","combined","everything"],
        action: () => { onSwitchSource("all"); onClose(); },
      },
      {
        id: "source-rb",   label: "rekordbox",        subtitle: "Show rekordbox tracks only — ⌘2",
        icon: <IconDisc />, iconColor: "amber" as const, category: "Sources",
        keywords: ["rekordbox","rb","pioneer"],
        action: () => { onSwitchSource("rekordbox"); onClose(); },
      },
      {
        id: "source-sr",   label: "Serato",           subtitle: "Show Serato tracks only — ⌘3",
        icon: <IconDisc />, iconColor: "blue" as const, category: "Sources",
        keywords: ["serato","sr","rane"],
        action: () => { onSwitchSource("serato"); onClose(); },
      },
    ] : []),
    // Actions
    {
      id: "action-scan",   label: "Scan Library",     subtitle: "Run a full health scan",
      icon: <IconRefresh />, iconColor: "green", category: "Actions",
      keywords: ["scan","run","health","check","analyze","library"],
      action: () => { onStartScan(); onClose(); },
    },
    {
      id: "action-jobs",   label: "Job Queue",        subtitle: "View running and queued jobs",
      icon: <IconQueue />, iconColor: "blue", category: "Actions",
      keywords: ["jobs","queue","running","progress","tasks"],
      action: () => { onOpenJobQueue(); onClose(); },
    },
    {
      id: "action-settings", label: "Settings",       subtitle: "App preferences and configuration",
      icon: <IconGear />, iconColor: "neutral", category: "Actions",
      keywords: ["settings","preferences","config","options"],
      action: () => { onNavigate("settings" as ActiveView); onClose(); },
    },
    {
      id: "action-account", label: "Account",         subtitle: "Manage your account and plan",
      icon: <IconUser />, iconColor: "purple", category: "Actions",
      keywords: ["account","profile","plan","subscription","billing"],
      action: () => { onNavigate("account" as ActiveView); onClose(); },
    },
    {
      id: "action-feedback", label: "Send Feedback",  subtitle: "Share ideas or suggestions",
      icon: <IconChat />, iconColor: "green", category: "Actions",
      keywords: ["feedback","suggestion","idea","feature","request"],
      action: () => { onNavigate("feedback" as ActiveView); onClose(); },
    },
    ...(onReportBug ? [{
      id: "action-bug",    label: "Report Bug",       subtitle: "Report an issue (⌘⇧F)",
      icon: <IconBug />, iconColor: "amber" as const, category: "Actions",
      keywords: ["bug","report","issue","crash","error","problem"],
      action: () => { onReportBug(); onClose(); },
    }] : []),
  ], [onNavigate, onClose, onStartScan, onOpenJobQueue, onSwitchSource, onReportBug]);

  // ── Filtered results (fuzzy match) ──────────────────────────
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allCommands;

    // Fuzzy match: each query char must appear in order within the target
    const fuzzy = (text: string, query: string): boolean => {
      let qi = 0;
      for (let i = 0; i < text.length && qi < query.length; i++) {
        if (text[i] === query[qi]) qi++;
      }
      return qi === query.length;
    };

    // Score: exact includes > fuzzy label > fuzzy keywords
    type Scored = { cmd: CommandItem; score: number };
    const scored: Scored[] = [];

    for (const cmd of allCommands) {
      const label = cmd.label.toLowerCase();
      const subtitle = cmd.subtitle?.toLowerCase() ?? "";
      const category = cmd.category.toLowerCase();
      const kws = cmd.keywords;

      if (label.includes(q) || subtitle.includes(q) || category.includes(q) || kws.some(k => k.includes(q))) {
        scored.push({ cmd, score: 100 }); // exact substring = highest
      } else if (fuzzy(label, q) || fuzzy(subtitle, q) || fuzzy(category, q)) {
        scored.push({ cmd, score: 50 }); // fuzzy match on visible text
      } else if (kws.some(k => fuzzy(k, q))) {
        scored.push({ cmd, score: 25 }); // fuzzy match on keywords
      }
    }

    return scored.sort((a, b) => b.score - a.score).map(s => s.cmd);
  }, [query, allCommands]);

  // Track search results (when query is 2+ chars)
  const trackResults = useMemo(() => {
    if (!tracks || query.trim().length < 2) return [];
    const q = query.trim().toLowerCase();
    return tracks
      .filter(t => `${t.title} ${t.artist}`.toLowerCase().includes(q))
      .slice(0, 8);
  }, [query, tracks]);

  // ── Grouped results ─────────────────────────────────────────
  const grouped = useMemo(() => {
    const map = new Map<string, CommandItem[]>();
    for (const cmd of filtered) {
      if (!map.has(cmd.category)) map.set(cmd.category, []);
      map.get(cmd.category)!.push(cmd);
    }
    return map;
  }, [filtered]);

  // ── Reset on open ───────────────────────────────────────────
  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  // ── Keep selectedIdx in range ───────────────────────────────
  useEffect(() => {
    if (selectedIdx >= filtered.length) setSelectedIdx(Math.max(0, filtered.length - 1));
  }, [filtered.length, selectedIdx]);

  // ── Scroll selected item into view ──────────────────────────
  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-idx="${selectedIdx}"]`) as HTMLElement | null;
    el?.scrollIntoView({ block: "nearest" });
  }, [selectedIdx]);

  // ── Keyboard navigation ─────────────────────────────────────
  const handleKey = useCallback((e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIdx(i => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIdx(i => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      filtered[selectedIdx]?.action();
    } else if (e.key === "Escape") {
      onClose();
    } else if (e.key === "Tab") {
      // Trap focus inside the command palette
      e.preventDefault();
      inputRef.current?.focus();
    }
  }, [filtered, selectedIdx, onClose]);

  if (!open) return null;

  // ── Render ───────────────────────────────────────────────────
  let flatIdx = -1;

  return (
    <div
      className={`cmd-overlay ${reduced ? "no-motion" : ""}`}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div className="cmd-panel" role="combobox" aria-expanded="true" aria-haspopup="listbox">

        {/* Search bar */}
        <div className="cmd-search-row">
          <svg className="cmd-search-icon" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
            <circle cx="6.5" cy="6.5" r="5" stroke="currentColor" strokeWidth="1.5"/>
            <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
          </svg>
          <input
            ref={inputRef}
            className="cmd-input"
            type="text"
            placeholder="Search commands…"
            value={query}
            onChange={e => { setQuery(e.target.value); setSelectedIdx(0); }}
            onKeyDown={handleKey}
            autoComplete="off"
            spellCheck={false}
            aria-autocomplete="list"
            aria-controls="cmd-list"
          />
          {query && (
            <button
              className="cmd-clear"
              onClick={() => { setQuery(""); inputRef.current?.focus(); }}
              aria-label="Clear"
            >
              <svg width="8" height="8" viewBox="0 0 8 8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                <path d="M1 1l6 6M7 1L1 7"/>
              </svg>
            </button>
          )}
        </div>

        <div className="cmd-divider" aria-hidden />

        {/* Results */}
        <div className="cmd-list" id="cmd-list" ref={listRef} role="listbox">
          {filtered.length === 0 && trackResults.length === 0 ? (
            <div className="cmd-empty">No results for "<strong>{query}</strong>"</div>
          ) : (
            <>
            {Array.from(grouped.entries()).map(([category, items]) => (
              <div key={category} className="cmd-group" role="group" aria-label={category}>
                <div className="cmd-group-label">{category}</div>
                {items.map(cmd => {
                  flatIdx++;
                  const idx = flatIdx;
                  const isSelected = idx === selectedIdx;
                  return (
                    <button
                      key={cmd.id}
                      className={`cmd-item ${isSelected ? "selected" : ""}`}
                      data-idx={idx}
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setSelectedIdx(idx)}
                      onClick={cmd.action}
                    >
                      <span
                        className="cmd-item-icon"
                        data-color={cmd.iconColor}
                        aria-hidden
                      >
                        {cmd.icon}
                      </span>
                      <span className="cmd-item-text">
                        <span className="cmd-item-label">{cmd.label}</span>
                        {cmd.subtitle && (
                          <span className="cmd-item-sub">{cmd.subtitle}</span>
                        )}
                      </span>
                      {isSelected && (
                        <span className="cmd-item-return" aria-hidden>
                          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                            <path
                              d="M11 4V7.5C11 8.6 10.1 9.5 9 9.5H3.5M3.5 9.5L6 7M3.5 9.5L6 12"
                              stroke="currentColor" strokeWidth="1.3"
                              strokeLinecap="round" strokeLinejoin="round"
                            />
                          </svg>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
            {trackResults.length > 0 && (
              <div className="cmd-group" role="group" aria-label="Tracks">
                <div className="cmd-group-label">Tracks</div>
                {trackResults.map((t, i) => (
                  <button key={t.file_path || i} className="cmd-item" onClick={() => {
                    if (onSelectTrack) onSelectTrack(t.file_path);
                    onClose();
                  }}>
                    <span className="cmd-item-icon cmd-icon-neutral">♪</span>
                    <span className="cmd-item-text">
                      <span className="cmd-item-label">{t.artist} — {t.title}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="cmd-footer" aria-hidden>
          <span><kbd>↑↓</kbd> navigate</span>
          <span><kbd>↵</kbd> run</span>
          <span><kbd>esc</kbd> close</span>
        </div>
      </div>
    </div>
  );
}
