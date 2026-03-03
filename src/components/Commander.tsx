import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { ActiveView } from "../AppShell";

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

interface CommanderProps {
  open:           boolean;
  onClose:        () => void;
  onNavigate:     (view: ActiveView) => void;
  onStartScan:    () => void;
  onOpenJobQueue: () => void;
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
const IconHeadphones = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2.5 8V7a4.5 4.5 0 019 0v1"/>
    <rect x="1.5" y="8" width="2.5" height="4" rx="1.25"/>
    <rect x="10" y="8" width="2.5" height="4" rx="1.25"/>
  </svg>
);
const IconSparkle = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M7 1.5v2M7 10.5v2M1.5 7h2M10.5 7h2M3.2 3.2l1.4 1.4M9.4 9.4l1.4 1.4M9.4 4.6l1.4-1.4M3.2 10.8l1.4-1.4"/>
    <circle cx="7" cy="7" r="2.2" fill="currentColor" fillOpacity=".2"/>
  </svg>
);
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

// ── Commander ─────────────────────────────────────────────────
export default function Commander({
  open, onClose, onNavigate, onStartScan, onOpenJobQueue,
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
      id: "nav-prep",      label: "Gig Sets",         subtitle: "Manage your gig playlists",
      icon: <IconHeadphones />, iconColor: "purple", category: "Navigate",
      keywords: ["prep","gig","sets","playlist","performance"],
      action: () => { onNavigate("prep-sets"); onClose(); },
    },
    {
      id: "nav-suggestions", label: "Suggestions",   subtitle: "AI-powered track recommendations",
      icon: <IconSparkle />, iconColor: "purple", category: "Navigate",
      keywords: ["suggestions","ai","recommend","ideas"],
      action: () => { onNavigate("prep-suggestions"); onClose(); },
    },
    {
      id: "nav-health",    label: "Library Health",   subtitle: "Fix your library",
      icon: <IconHeart />, iconColor: "amber", category: "Navigate",
      keywords: ["health","fix","issues","problems","clean"],
      action: () => { onNavigate("health-overview"); onClose(); },
    },
    {
      id: "nav-duplicates", label: "Duplicates",      subtitle: "Find and resolve duplicate tracks",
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
      id: "nav-tags",      label: "Missing Tags",     subtitle: "Tracks with incomplete metadata",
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
      id: "nav-orphans",   label: "Orphaned Tracks",  subtitle: "Tracks not in any playlist",
      icon: <IconCircle />, iconColor: "neutral", category: "Navigate",
      keywords: ["orphans","orphaned","unused","unplayed"],
      action: () => { onNavigate("health-orphans"); onClose(); },
    },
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
  ], [onNavigate, onClose, onStartScan, onOpenJobQueue]);

  // ── Filtered results ────────────────────────────────────────
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allCommands;
    return allCommands.filter(cmd =>
      cmd.label.toLowerCase().includes(q) ||
      (cmd.subtitle?.toLowerCase().includes(q)) ||
      cmd.category.toLowerCase().includes(q) ||
      cmd.keywords.some(k => k.includes(q))
    );
  }, [query, allCommands]);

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
          {filtered.length === 0 ? (
            <div className="cmd-empty">No results for "<strong>{query}</strong>"</div>
          ) : (
            Array.from(grouped.entries()).map(([category, items]) => (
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
            ))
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
