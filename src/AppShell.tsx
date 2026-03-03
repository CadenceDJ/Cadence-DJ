import { useState, useCallback, useRef, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { openUrl } from "@tauri-apps/plugin-opener";
import "./AppShell.css";
import { UserPreferences, DetectedLibrary } from "./Onboarding";
import { useAuth } from "./auth/useAuth.ts";
import HealthPanel from "./panels/HealthPanel";
import LibraryPanel from "./panels/LibraryPanel";
import OrganizePanel from "./panels/OrganizePanel";
import TooltipSystem from "./components/TooltipSystem";
import type { TooltipId } from "./lib/tooltips";
import type { Playlist, PlaylistTree } from "./types/playlist";
import type { RawLibraryTrack, PlaylistResultRaw, PlaylistDTO } from "./App";

/* ── Types ───────────────────────────────────────────── */
export type ActiveView =
  | "library-all" | "library-recent" | "library-playlist"
  | "prep-sets" | "prep-suggestions"
  | "health-overview" | "health-duplicates" | "health-quality"
  | "health-missing-tags" | "health-missing-files" | "health-orphans"
  | "organize" | "stores";

export type ActiveLibrary = "rekordbox" | "serato";

export interface HealthCounts {
  duplicates: number; quality: number; missingTags: number;
  missingFiles: number; orphans: number; unknownArtists: number;
}
export interface ScanState {
  status: "idle" | "running" | "done";
  progress: number; phase: string;
}
export interface Job {
  id: string; name: string;
  type: "scan" | "analyze" | "publish" | "consolidate";
  progress: number; status: "running" | "paused" | "done" | "error";
  priority: number;
}
export interface TopTrack {
  title: string; artist: string; bpm: string; key: string;
  play_count: number; file_path: string;
}

interface Props {
  prefs: UserPreferences;
  topFeatures: string[];
  isFirstRun: boolean;
  detected: DetectedLibrary[];
  onFirstRunDone: () => void;
  topTracks?: TopTrack[];
  preloadedTracks?: RawLibraryTrack[] | null;
  preloadedPlaylists?: PlaylistResultRaw | null;
}

/* ── Nav data ────────────────────────────────────────── */
const NAV: { section: string; items: { id: ActiveView; label: string; icon: string; count?: string }[] }[] = [
  { section: "Library", items: [
    { id: "library-all",      label: "All Tracks",      icon: "♫" },
    { id: "library-recent",   label: "Recently Added",  icon: "◷" },
  ]},
  // Playlists section is now dynamic — rendered separately in the sidebar
  { section: "Prep", items: [
    { id: "prep-sets",        label: "Gig Sets",        icon: "◉" },
    { id: "prep-suggestions", label: "Suggestions",     icon: "✦" },
  ]},
  { section: "Organize", items: [
    { id: "organize",          label: "File Consolidator", icon: "⇄" },
    { id: "stores",            label: "Music Stores",      icon: "♪" },
  ]},
  { section: "Health", items: [
    { id: "health-overview",      label: "Overview",       icon: "◎" },
    { id: "health-duplicates",    label: "Duplicates",     icon: "❏" },
    { id: "health-quality",       label: "Low Quality",    icon: "▿" },
    { id: "health-missing-tags",  label: "Missing Tags",   icon: "≡" },
    { id: "health-missing-files", label: "Missing Files",  icon: "⚠" },
    { id: "health-orphans",       label: "Orphaned",       icon: "◌" },
  ]},
];

/* ── View titles ─────────────────────────────────────── */
const VIEW_TITLES: Record<string, string> = {
  "library-all": "All Tracks",
  "library-recent": "Recently Added",
  "library-playlist": "Playlist",
  "prep-sets": "Gig Sets",
  "prep-suggestions": "Suggestions",
  "organize": "File Consolidator",
  "stores": "Music Stores",
  "health-overview": "Health Overview",
  "health-duplicates": "Duplicates",
  "health-quality": "Low Quality",
  "health-missing-tags": "Missing Tags",
  "health-missing-files": "Missing Files",
  "health-orphans": "Orphaned Tracks",
};

/* ── Quick Jump menu config ──────────────────────────── */
const QUICK_MENU = [
  { section: "Go To", items: [
    { label: "All Tracks",       id: "library-all" as ActiveView,    shortcut: "⌘1" },
    { label: "Health Overview",  id: "health-overview" as ActiveView, shortcut: "⌘H" },
    { label: "Duplicates",       id: "health-duplicates" as ActiveView, shortcut: "⌘D" },
    { label: "File Consolidator",id: "organize" as ActiveView,       shortcut: "⌘F" },
    { label: "Music Stores",     id: "stores" as ActiveView,         shortcut: "⌘M" },
  ]},
  { section: "Actions", items: [
    { label: "Run Full Analysis", id: "_analyze" as any, shortcut: "⌘⇧A" },
    { label: "Export Library",    id: "_export" as any,  shortcut: "⌘E" },
    { label: "Settings",          id: "_settings" as any, shortcut: "⌘," },
  ]},
];

/* ── Health quick-access items ────────────────────────── */
const HEALTH_ITEMS: { label: string; id: ActiveView; icon: string }[] = [
  { label: "Overview",      id: "health-overview",      icon: "◎" },
  { label: "Duplicates",    id: "health-duplicates",    icon: "❏" },
  { label: "Missing Files", id: "health-missing-files", icon: "⚠" },
  { label: "Missing Tags",  id: "health-missing-tags",  icon: "≡" },
  { label: "Low Quality",   id: "health-quality",       icon: "▿" },
  { label: "Orphaned",      id: "health-orphans",       icon: "◌" },
];

/* ── System playlist names to exclude from counts ───── */
const SYSTEM_PLAYLIST_NAMES = new Set(["ROOT", "All Tracks", "Playlist", ""]);

/* ── Bars Logo SVG ───────────────────────────────────── */
function BarsLogo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden>
      <defs>
        <linearGradient id="barGrad" x1="0" y1="0" x2="20" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--accent-orange)" />
          <stop offset="50%" stopColor="var(--accent-pink)" />
          <stop offset="100%" stopColor="var(--accent-purple)" />
        </linearGradient>
      </defs>
      <rect x="1"  y="4"  width="3" height="12" rx="1.5" fill="url(#barGrad)" opacity="0.90"/>
      <rect x="6"  y="7"  width="3" height="7"  rx="1.5" fill="url(#barGrad)" opacity="0.55"/>
      <rect x="11" y="2"  width="3" height="16" rx="1.5" fill="url(#barGrad)" opacity="1.00"/>
      <rect x="16" y="5"  width="3" height="10" rx="1.5" fill="url(#barGrad)" opacity="0.70"/>
    </svg>
  );
}

/* ── Main Component ──────────────────────────────────── */
export default function AppShell({ detected, prefs, topFeatures, isFirstRun, onFirstRunDone, topTracks = [], preloadedTracks, preloadedPlaylists }: Props) {
  const [view, setView]             = useState<ActiveView>("library-all");
  const [search, setSearch]         = useState("");
  const [quickOpen, setQuickOpen]   = useState(false);
  const [dismissedTooltipIds, setDismissedTooltipIds] = useState<TooltipId[]>(prefs.dismissedTooltipIds ?? []);
  const [activeLib, setActiveLib]   = useState<ActiveLibrary>(() => {
    // Default to whichever library was selected in onboarding
    if (prefs.importSource === "serato") return "serato";
    return "rekordbox";
  });

  // Playlist state
  const [playlists, setPlaylists]           = useState<Playlist[]>([]);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [showAllPlaylists, setShowAllPlaylists] = useState(false);

  // On-demand playlist membership (normalized file paths)
  const [membershipPaths, setMembershipPaths] = useState<Set<string> | null>(null);
  const [membershipLoading, setMembershipLoading] = useState(false);

  // Lightweight playlist tree (names + hierarchy, no track membership)
  const [playlistTree, setPlaylistTree] = useState<PlaylistTree>({ rekordbox: [], serato: [] });

  // Playlist folder open/closed state — persisted per library in cadence_prefs
  const [folderOpen, setFolderOpen] = useState<Record<string, Record<string, boolean>>>(() => {
    try {
      const raw = localStorage.getItem("cadence_prefs");
      if (raw) {
        const stored = JSON.parse(raw);
        if (stored.playlistFolderOpen) return stored.playlistFolderOpen;
      }
    } catch {}
    return { rekordbox: {}, serato: {} };
  });

  // Backend-sourced playlist counts (lightweight, no track data)
  const [playlistCounts, setPlaylistCounts] = useState<{ rekordbox: number; serato: number }>({ rekordbox: 0, serato: 0 });

  // Sidebar collapse state
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(() => {
    const saved = prefs.collapsedSections;
    if (saved) return new Set(saved);
    return new Set(["Playlists", "Prep", "Organize"]);
  });

  // Topbar Health dropdown
  const [healthOpen, setHealthOpen] = useState(false);
  const healthMenuRef = useRef<HTMLDivElement>(null);

  // Auth avatar dropdown
  const { auth, signIn: authSignIn, signOut: authSignOut, inFlight: authInFlight } = useAuth();
  const [accountOpen, setAccountOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  // Health state
  const [healthCounts, setHealthCounts] = useState<HealthCounts>({
    duplicates: 0, quality: 0, missingTags: 0,
    missingFiles: 0, orphans: 0, unknownArtists: 0,
  });
  const [scanState, setScanState] = useState<ScanState>({
    status: "idle", progress: 0, phase: "",
  });

  const menuRef = useRef<HTMLDivElement>(null);
  const win = getCurrentWindow();

  // Detected library counts
  const rbLib    = detected.find(d => d.type === "rekordbox");
  const srLib    = detected.find(d => d.type === "serato");
  const hasBoth  = !!rbLib && !!srLib;
  const totalTracks = activeLib === "rekordbox"
    ? (rbLib?.trackCount ?? 0)
    : (srLib?.trackCount ?? 0);

  // Nav counts (dynamic based on active library)
  const navCounts: Record<string, string> = {
    "library-all": totalTracks > 0 ? totalTracks.toLocaleString() : "",
    "health-duplicates": healthCounts.duplicates > 0 ? String(healthCounts.duplicates) : "",
    "health-quality": healthCounts.quality > 0 ? String(healthCounts.quality) : "",
    "health-missing-tags": healthCounts.missingTags > 0 ? String(healthCounts.missingTags) : "",
    "health-missing-files": healthCounts.missingFiles > 0 ? String(healthCounts.missingFiles) : "",
    "health-orphans": healthCounts.orphans > 0 ? String(healthCounts.orphans) : "",
  };

  // Badge count — sourced from lightweight backend command
  const rbPlaylistCount = playlistCounts.rekordbox;
  const srPlaylistCount = playlistCounts.serato;
  const activePlaylistCount = activeLib === "rekordbox" ? rbPlaylistCount : srPlaylistCount;

  // Toggle sidebar section collapse
  const toggleSection = useCallback((section: string) => {
    setCollapsedSections(prev => {
      const next = new Set(prev);
      if (next.has(section)) next.delete(section); else next.add(section);
      try {
        const raw = localStorage.getItem("cadence_prefs");
        const stored = raw ? JSON.parse(raw) : {};
        stored.collapsedSections = [...next];
        localStorage.setItem("cadence_prefs", JSON.stringify(stored));
      } catch {}
      return next;
    });
  }, []);

  // Toggle a playlist folder open/closed and persist to cadence_prefs
  const toggleFolder = useCallback((lib: string, folderId: string, currentOpen: boolean) => {
    setFolderOpen(prev => {
      const libState = { ...(prev[lib] || {}) };
      libState[folderId] = !currentOpen;
      const next = { ...prev, [lib]: libState };
      try {
        const raw = localStorage.getItem("cadence_prefs");
        const stored = raw ? JSON.parse(raw) : {};
        stored.playlistFolderOpen = next;
        localStorage.setItem("cadence_prefs", JSON.stringify(stored));
      } catch {}
      return next;
    });
  }, []);

  // Close quick menu / health menu on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setQuickOpen(false);
      if (healthMenuRef.current && !healthMenuRef.current.contains(e.target as Node)) setHealthOpen(false);
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) setAccountOpen(false);
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // Load playlists — use preloaded data if available, otherwise fetch
  useEffect(() => {
    const mapResult = (result: PlaylistResultRaw) => {
      const mapped: Playlist[] = result.playlists.map((p: PlaylistDTO) => ({
        id: p.id,
        name: p.name,
        source: p.source as "rekordbox" | "serato",
        parentId: p.parent_id,
        kind: p.kind as "folder" | "playlist",
        trackIds: result.memberships[p.id] || [],
      }));
      setPlaylists(mapped);
    };

    if (preloadedPlaylists) {
      mapResult(preloadedPlaylists);
    } else {
      invoke<PlaylistResultRaw>("list_library_playlists")
        .then(mapResult)
        .catch(() => {});
    }
  }, [preloadedPlaylists]);

  // Fetch lightweight playlist counts from backend (no track data)
  useEffect(() => {
    invoke<{ rekordbox: number; serato: number }>("get_playlist_counts")
      .then(c => setPlaylistCounts(c))
      .catch(() => {});
  }, [detected]);

  // Fetch lightweight playlist tree (names + hierarchy, no membership)
  useEffect(() => {
    invoke<PlaylistTree>("list_playlists")
      .then(t => setPlaylistTree(t))
      .catch(() => {});
  }, [detected]);

  // Fetch playlist membership on-demand when a playlist is selected
  useEffect(() => {
    if (!activePlaylistId || view !== "library-playlist") {
      setMembershipPaths(null);
      setMembershipLoading(false);
      return;
    }
    setMembershipLoading(true);
    invoke<string[]>("get_playlist_membership", { source: activeLib, playlistId: activePlaylistId })
      .then(paths => {
        setMembershipPaths(new Set(paths));
        setMembershipLoading(false);
      })
      .catch(() => {
        setMembershipPaths(new Set());
        setMembershipLoading(false);
      });
  }, [activePlaylistId, view, activeLib]);

  // DEV sanity log — fires once per data/library change
  useEffect(() => {
    if (!import.meta.env.DEV || playlists.length === 0) return;
    console.log(
      `[Cadence][DEV] playlist_counts rb=${rbPlaylistCount} sr=${srPlaylistCount} active=${activeLib} shown=${activePlaylistCount}`,
    );
  }, [rbPlaylistCount, srPlaylistCount, activeLib, activePlaylistCount, playlists.length]);

  // Active playlist object
  const activePlaylist = activePlaylistId
    ? playlists.find(p => p.id === activePlaylistId) ?? null
    : null;

  // Dynamic view title for playlists
  const viewTitle = view === "library-playlist" && activePlaylist
    ? activePlaylist.name
    : VIEW_TITLES[view] || view;

  // Window drag
  const handleDrag = useCallback((e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest("button,input,a")) return;
    if (e.button !== 0) return;
    e.preventDefault();
    invoke("start_window_drag").catch(() => {});
  }, []);

  // Start scan handler
  const handleStartScan = useCallback(() => {
    setScanState({ status: "running", progress: 0, phase: "Initializing…" });
    // Simulate scan for now — will connect to real backend
    let p = 0;
    const phases = ["Reading library databases…", "Scanning file system…", "Analyzing metadata…", "Checking duplicates…", "Finalizing…"];
    const iv = setInterval(() => {
      p += Math.random() * 8 + 2;
      if (p >= 100) {
        p = 100;
        clearInterval(iv);
        setScanState({ status: "done", progress: 100, phase: "Complete" });
        try {
          const counts = { duplicates: 142, quality: 89, missingTags: 312, missingFiles: 7, orphans: 24, unknownArtists: 0 };
          setHealthCounts(counts);
        } catch {}
      } else {
        setScanState({ status: "running", progress: p, phase: phases[Math.min(Math.floor(p / 20), phases.length - 1)] });
      }
    }, 300);
  }, []);

  const handleTooltipsDone = useCallback((ids: TooltipId[]) => {
    setDismissedTooltipIds(ids);
    onFirstRunDone();
    // Persist into prefs
    try {
      const raw = localStorage.getItem("cadence_prefs");
      const stored = raw ? JSON.parse(raw) : {};
      stored.dismissedTooltipIds = ids;
      localStorage.setItem("cadence_prefs", JSON.stringify(stored));
    } catch {}
  }, [onFirstRunDone]);

  // Check if view is a library/track view
  const isLibraryView = view === "library-all" || view === "library-recent" || view === "library-playlist";
  const isHealthView = view.startsWith("health-");

  return (
    <div className="shell">

      {/* ── Sidebar ── */}
      <nav className="sidebar">
        <div className="sidebar-top" onMouseDown={handleDrag}>
          <div className="traffic">
            <button className="dot dot-close" onClick={() => win.close()} />
            <button className="dot dot-min"   onClick={() => win.minimize()} />
            <button className="dot dot-max"   onClick={() => win.toggleMaximize()} />
          </div>
          <div className="logo-row">
            <BarsLogo size={26} />
            <span className="logo-text">Cadence</span>
          </div>
        </div>

        {/* Library indicator — shows active library, switcher if both detected */}
        <div className="lib-switcher">
          {hasBoth ? (
            <>
              <button
                className={`lib-switch-btn ${activeLib === "rekordbox" ? "active" : ""}`}
                onClick={() => setActiveLib("rekordbox")}
              >
                rekordbox
                <span className="lib-count">{rbLib?.trackCount.toLocaleString()}</span>
              </button>
              <button
                className={`lib-switch-btn ${activeLib === "serato" ? "active" : ""}`}
                onClick={() => setActiveLib("serato")}
              >
                Serato
                <span className="lib-count">{srLib?.trackCount.toLocaleString()}</span>
              </button>
            </>
          ) : (
            <div className="lib-single-badge">
              <span className={`lib-single-dot ${activeLib === "rekordbox" ? "lib-dot-rb" : "lib-dot-sr"}`}/>
              {activeLib === "rekordbox" ? "rekordbox" : "Serato"} Library
              <span className="lib-count">{totalTracks.toLocaleString()}</span>
            </div>
          )}
        </div>

        <div className="sidebar-nav">
          {NAV.map((g, gi) => {
            const sectionCollapsed = collapsedSections.has(g.section);
            return (
              <div key={g.section}>
                <div className="nav-group">
                  <button className="nav-label nav-label-toggle" onClick={() => toggleSection(g.section)}>
                    {g.section}
                    <span className={`nav-caret${sectionCollapsed ? " collapsed" : ""}`}>▸</span>
                  </button>
                  {!sectionCollapsed && g.items.map((it) => (
                    <button
                      key={it.id}
                      className={`nav-item ${view === it.id && !(it.id === "library-playlist") ? "active" : ""}`}
                      onClick={() => { setView(it.id); if (it.id !== "library-playlist") setActivePlaylistId(null); }}
                    >
                      <span className="nav-icon">{it.icon}</span>
                      {it.label}
                      {navCounts[it.id] && (
                        <span className="nav-count">{navCounts[it.id]}</span>
                      )}
                    </button>
                  ))}
                </div>
                {/* Insert Playlists section after Library */}
                {gi === 0 && (() => {
                  const plCollapsed = collapsedSections.has("Playlists");
                  const treeNodes = activeLib === "rekordbox" ? playlistTree.rekordbox : playlistTree.serato;
                  const activeNodes = treeNodes.filter(n => !SYSTEM_PLAYLIST_NAMES.has(n.name));
                  const libFolderState = folderOpen[activeLib] || {};
                  const isFolderOpen = (id: string, depth: number) =>
                    id in libFolderState ? libFolderState[id] : depth === 0;

                  // Filter to visible nodes: hide descendants of closed folders
                  const closedAncestors = new Set<string>();
                  const visibleNodes: typeof activeNodes = [];
                  for (const node of activeNodes) {
                    if (node.parent_id && closedAncestors.has(node.parent_id)) {
                      if (node.kind === "folder") closedAncestors.add(node.id);
                      continue;
                    }
                    visibleNodes.push(node);
                    if (node.kind === "folder" && !isFolderOpen(node.id, node.depth)) {
                      closedAncestors.add(node.id);
                    }
                  }

                  const displayed = showAllPlaylists ? visibleNodes : visibleNodes.slice(0, 12);
                  return (
                    <div className="nav-group">
                      <button className="nav-label nav-label-toggle" onClick={() => toggleSection("Playlists")}>
                        Playlists{activePlaylistCount > 0 ? ` (${activePlaylistCount})` : ""}
                        <span className={`nav-caret${plCollapsed ? " collapsed" : ""}`}>▸</span>
                      </button>
                      {!plCollapsed && (
                        <>
                          {displayed.map(node => {
                            const isFolder = node.kind === "folder";
                            const open = isFolder && isFolderOpen(node.id, node.depth);
                            const trackCount = playlists.find(p => p.id === node.id)?.trackIds.length ?? 0;
                            return (
                              <button
                                key={node.id}
                                className={`nav-item nav-item-playlist${isFolder ? " nav-item-folder" : ""}${!isFolder && view === "library-playlist" && activePlaylistId === node.id ? " active" : ""}`}
                                style={node.depth > 0 ? { paddingLeft: `${12 + node.depth * 14}px` } : undefined}
                                onClick={() => {
                                  if (isFolder) { toggleFolder(activeLib, node.id, open); }
                                  else { setView("library-playlist"); setActivePlaylistId(node.id); }
                                }}
                              >
                                <span className="nav-icon">{isFolder ? (open ? "\u25BE" : "\u25B8") : "\u25B6"}</span>
                                {node.name}
                                {!isFolder && trackCount > 0 && (
                                  <span className="nav-count">{trackCount}</span>
                                )}
                              </button>
                            );
                          })}
                          {visibleNodes.length > 12 && !showAllPlaylists && (
                            <button className="nav-item nav-item-viewall" onClick={() => setShowAllPlaylists(true)}>
                              View All...
                            </button>
                          )}
                          {activeNodes.length === 0 && (
                            <div className="nav-item nav-item-empty">No playlists found</div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>

        <div className="sidebar-footer">
          Cadence © 2026
        </div>
      </nav>

      {/* ── Main ── */}
      <div className="main-area">
        {/* Ambient orbs */}
        <div className="orb" style={{
          width: "50vw", height: "50vw", top: "-15%", right: "-10%",
          background: "radial-gradient(ellipse, rgba(200,80,180,0.06) 0%, transparent 70%)",
          animation: "orbFloat1 25s ease-in-out infinite",
        }} />
        <div className="orb" style={{
          width: "40vw", height: "40vw", bottom: "-10%", left: "10%",
          background: "radial-gradient(ellipse, rgba(120,60,220,0.05) 0%, transparent 70%)",
          animation: "orbFloat2 30s ease-in-out infinite",
        }} />

        {/* ── Topbar ── */}
        <header className="topbar" onMouseDown={handleDrag}>
          <span className="topbar-title">{viewTitle}</span>

          {/* Search */}
          <div className="search-wrap">
            <span className="search-icon">⌕</span>
            <input
              className="search-bar"
              type="text"
              placeholder="Search tracks, artists, playlists…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>

          {/* Quick Jump */}
          <div className="quick-wrap" ref={menuRef}>
            <button className="quick-btn" onClick={() => setQuickOpen(!quickOpen)}>
              ⌘ Jump To <span className="kbd">⌘K</span>
            </button>
            {quickOpen && (
              <div className="quick-drop">
                {QUICK_MENU.map(s => (
                  <div key={s.section}>
                    <div className="quick-section">{s.section}</div>
                    {s.items.map(it => (
                      <button key={it.id} className="quick-item"
                        onClick={() => {
                          if (!String(it.id).startsWith("_")) setView(it.id);
                          setQuickOpen(false);
                        }}>
                        {it.label}
                        <span className="quick-shortcut">{it.shortcut}</span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Health quick-access */}
          <div className="health-quick-wrap" ref={healthMenuRef}>
            <button className="quick-btn" onClick={() => setHealthOpen(!healthOpen)}>
              ◎ Health
            </button>
            {healthOpen && (
              <div className="quick-drop">
                {HEALTH_ITEMS.map(it => (
                  <button key={it.id} className="quick-item"
                    onClick={() => { setView(it.id); setHealthOpen(false); }}>
                    <span style={{ marginRight: 8, fontSize: 11 }}>{it.icon}</span>
                    {it.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Account avatar */}
          <div className="account-wrap" ref={accountMenuRef}>
            <button className="account-btn" onClick={() => setAccountOpen(!accountOpen)}>
              {auth.status === "signedIn" && auth.profile?.avatarUrl ? (
                <img className="account-avatar" src={auth.profile.avatarUrl} alt="" />
              ) : auth.status === "signedIn" ? (
                <span className="account-initials">
                  {(auth.profile?.displayName || "?")[0].toUpperCase()}
                </span>
              ) : (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.5 }}>
                  <circle cx="8" cy="6" r="3"/><path d="M2.5 14c0-3 2.5-4.5 5.5-4.5s5.5 1.5 5.5 4.5"/>
                </svg>
              )}
              <span>{auth.status === "signedIn" ? (auth.profile?.displayName || "Account") : "Sign in"}</span>
            </button>
            {accountOpen && (
              <div className="quick-drop">
                {auth.status === "signedIn" ? (
                  <>
                    <button className="quick-item" onClick={() => { openUrl("https://cadence.app/account"); setAccountOpen(false); }}>
                      Account
                    </button>
                    <button className="quick-item" onClick={() => { openUrl("https://cadence.app/account"); setAccountOpen(false); }}>
                      Manage subscription
                    </button>
                    <button className="quick-item" onClick={() => { authSignOut(); setAccountOpen(false); }}>
                      Sign out
                    </button>
                  </>
                ) : (
                  <button
                    className="quick-item"
                    disabled={authInFlight}
                    onClick={() => { authSignIn(); setAccountOpen(false); }}
                  >
                    {authInFlight ? "Opening browser…" : "Sign in / Create account"}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Publish button — context-aware to active library */}
          <button className="publish-btn" title={`Write changes back to ${activeLib === "rekordbox" ? "rekordbox" : "Serato"}`}>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M7 1v9M4 4l3-3 3 3"/><path d="M1 9v3a1 1 0 001 1h10a1 1 0 001-1V9"/>
            </svg>
            Publish to {activeLib === "rekordbox" ? "rekordbox" : "Serato"}
          </button>

{/* Track count moved to unified bottom bar */}
        </header>

        {/* ── Content routing ── */}
        {isLibraryView ? (
          <div className="content-bleed" key={view}>
            <LibraryPanel
              activeView={view}
              search={search}
              onTrackSelect={() => {}}
              prefs={prefs}
              topTracks={topTracks}
              activeLibrary={activeLib}
              playlistFilter={activePlaylist?.trackIds ?? null}
              playlistName={activePlaylist?.name ?? null}
              membershipPaths={membershipPaths}
              membershipLoading={membershipLoading}
              preloadedTracks={preloadedTracks}
              playlistCount={playlists.filter(p => p.kind === "playlist" && (activeLib === "rekordbox" ? p.source === "rekordbox" : p.source === "serato")).length}
              totalLibraryTracks={totalTracks}
            />
          </div>
        ) : isHealthView ? (
          <div className="content-bleed" key={view}>
            <HealthPanel
              activeView={view}
              onNavigate={setView}
              counts={healthCounts}
              scan={scanState}
              onStartScan={handleStartScan}
              totalTracks={totalTracks}
              topTracks={topTracks}
            />
          </div>
        ) : (
          <div className="content" key={view}>
            {/* Organize — File Consolidator */}
            {view === "organize" && (
              <OrganizePanel onUnknownArtistsFlagged={(n) => setHealthCounts(prev => ({ ...prev, unknownArtists: prev.unknownArtists + n }))} />
            )}

            {/* Music Stores */}
            {view === "stores" && (
              <div className="stores-grid">
                {[
                  { name: "Beatport", icon: "🎧", color: "#00d4ff" },
                  { name: "SoundCloud", icon: "☁", color: "#ff6b35" },
                  { name: "Apple Music", icon: "🎵", color: "#c850b4" },
                  { name: "Spotify", icon: "🟢", color: "#1db954" },
                  { name: "BeatSource", icon: "♪", color: "#783cdc" },
                ].map(s => (
                  <div key={s.name} className="glass-card store-card">
                    <div className="store-card-icon" style={{
                      background: `${s.color}14`, border: `1px solid ${s.color}22`,
                      color: s.color,
                    }}>{s.icon}</div>
                    <div className="store-card-name">{s.name}</div>
                    <div className="store-card-desc">Search & enrich</div>
                  </div>
                ))}
              </div>
            )}

            {/* Generic placeholders */}
            {["prep-sets", "prep-suggestions"].includes(view) && (
              <div className="glass-card panel-placeholder">
                <div className="panel-placeholder-icon">
                  {NAV.flatMap(g => g.items).find(i => i.id === view)?.icon}
                </div>
                <div className="panel-placeholder-title">{VIEW_TITLES[view]}</div>
                <div className="panel-placeholder-desc">This panel is ready to be built.</div>
              </div>
            )}
          </div>
        )}

{/* Status bar is rendered inside LibraryPanel / HealthPanel — no duplicate footer */}
      </div>

      {/* Tooltip overlay — shown on first run after scan completes */}
      {isFirstRun && (
        <TooltipSystem
          topFeatures={topFeatures}
          dismissedIds={dismissedTooltipIds}
          onDone={handleTooltipsDone}
          scanDone={scanState.status === "done"}
        />
      )}
    </div>
  );
}
