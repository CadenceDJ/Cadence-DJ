import { useState, useCallback, useRef, useEffect, useMemo } from "react";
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
  | "health-metadata"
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
type NavItem = { id: ActiveView; label: string; icon: string };

const NAV_LIBRARY: NavItem[] = [
  { id: "library-recent",   label: "Recently Added",  icon: "◷" },
  { id: "library-all",      label: "All Tracks",      icon: "♫" },
];

const NAV_HEALTH: NavItem[] = [
  { id: "health-overview",      label: "Overview",       icon: "♥" },
  { id: "health-duplicates",    label: "Duplicates",     icon: "⧉" },
  { id: "health-quality",       label: "Low Quality",    icon: "▽" },
  { id: "health-missing-tags",  label: "Missing Tags",   icon: "⊘" },
  { id: "health-missing-files", label: "Missing Files",  icon: "⚠" },
  { id: "health-orphans",       label: "Orphaned",       icon: "◇" },
  { id: "health-metadata",     label: "Metadata Fixer", icon: "✎" },
];

const NAV_PREP: NavItem[] = [
  { id: "prep-sets",        label: "AI Set Builder",    icon: "◉" },
  { id: "prep-suggestions", label: "AI Suggestions",   icon: "✦" },
];

const NAV_ORGANIZE: NavItem[] = [
  { id: "organize",          label: "File Consolidator", icon: "⇄" },
  { id: "stores",            label: "Music Stores",      icon: "♪" },
];

// Flat lookup for icon/label by view id
const ALL_NAV_ITEMS = [...NAV_LIBRARY, ...NAV_HEALTH, ...NAV_PREP, ...NAV_ORGANIZE];

/* ── View titles ─────────────────────────────────────── */
const VIEW_TITLES: Record<string, string> = {
  "library-all": "All Tracks",
  "library-recent": "Recently Added",
  "library-playlist": "Playlist",
  "prep-sets": "AI Set Builder",
  "prep-suggestions": "AI Suggestions",
  "organize": "File Consolidator",
  "stores": "Music Stores",
  "health-overview": "Health Overview",
  "health-duplicates": "Duplicates",
  "health-quality": "Low Quality",
  "health-missing-tags": "Missing Tags",
  "health-missing-files": "Missing Files",
  "health-orphans": "Orphaned Tracks",
  "health-metadata": "Metadata Fixer",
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
  { label: "Overview",      id: "health-overview",      icon: "♥" },
  { label: "Duplicates",    id: "health-duplicates",    icon: "⧉" },
  { label: "Missing Files", id: "health-missing-files", icon: "⚠" },
  { label: "Missing Tags",  id: "health-missing-tags",  icon: "⊘" },
  { label: "Low Quality",   id: "health-quality",       icon: "▽" },
  { label: "Orphaned",      id: "health-orphans",       icon: "◇" },
];

/* ── System playlist names to exclude from counts ───── */
const SYSTEM_PLAYLIST_NAMES = new Set(["ROOT", "All Tracks", "Playlist", ""]);

/* ── Bars Logo SVG ───────────────────────────────────── */
function BarsLogo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden>
      <rect x="1"  y="4"  width="3" height="12" rx="1.5" fill="#E8A93E"/>
      <rect x="6"  y="7"  width="3" height="7"  rx="1.5" fill="#D85C74"/>
      <rect x="11" y="2"  width="3" height="16" rx="1.5" fill="#C47AAC"/>
      <rect x="16" y="5"  width="3" height="10" rx="1.5" fill="#6656B2"/>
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
    return new Set(["Health", "Prep", "Playlists", "Organize"]);
  });

  // (Section drag-and-drop removed — nav is now hierarchical under Library)

  // Sidebar width (resizable)
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    try {
      const raw = localStorage.getItem("cadence_prefs");
      if (raw) { const s = JSON.parse(raw); if (s.sidebarWidth) return s.sidebarWidth; }
    } catch {}
    return 250;
  });
  const sidebarDragRef = useRef(false);

  // Sidebar resize handlers
  const handleResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    sidebarDragRef.current = true;
    const startX = e.clientX;
    const startW = sidebarWidth;
    let finalW = startW;
    const onMove = (ev: MouseEvent) => {
      finalW = Math.max(180, Math.min(400, startW + (ev.clientX - startX)));
      setSidebarWidth(finalW);
    };
    const onUp = () => {
      sidebarDragRef.current = false;
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      try {
        const raw = localStorage.getItem("cadence_prefs");
        const stored = raw ? JSON.parse(raw) : {};
        stored.sidebarWidth = finalW;
        localStorage.setItem("cadence_prefs", JSON.stringify(stored));
      } catch {}
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, [sidebarWidth]);

  // Topbar Health dropdown
  const [healthOpen, setHealthOpen] = useState(false);
  const healthMenuRef = useRef<HTMLDivElement>(null);

  // Auth avatar dropdown
  const { auth, signIn: authSignIn, signOut: authSignOut, inFlight: authInFlight } = useAuth();
  const [accountOpen, setAccountOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const accountBtnRef = useRef<HTMLButtonElement>(null);
  const [accountDropPos, setAccountDropPos] = useState<{ top: number; left: number } | null>(null);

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

  // Detected library counts (from OS file scan)
  const rbLib    = detected.find(d => d.type === "rekordbox");
  const srLib    = detected.find(d => d.type === "serato");

  // Fallback: count from preloaded tracks if detect_libraries returns 0
  const rbTrackCount = useMemo(() => {
    const detected_count = rbLib?.trackCount ?? 0;
    if (detected_count > 0) return detected_count;
    if (!preloadedTracks) return 0;
    return preloadedTracks.filter(t => t.source === "rb" || !t.source).length;
  }, [rbLib, preloadedTracks]);

  const srTrackCount = useMemo(() => {
    const detected_count = srLib?.trackCount ?? 0;
    if (detected_count > 0) return detected_count;
    if (!preloadedTracks) return 0;
    return preloadedTracks.filter(t => t.source === "sr").length;
  }, [srLib, preloadedTracks]);

  const totalTracks = activeLib === "rekordbox" ? rbTrackCount : srTrackCount;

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
      <nav className="sidebar" style={{ width: sidebarWidth }}>
        <div className="sidebar-resize" onMouseDown={handleResizeStart} />
        <div className="sidebar-top" onMouseDown={handleDrag}>
          <div className="traffic">
            <button className="dot dot-close" onClick={() => win.close()} />
            <button className="dot dot-min"   onClick={() => win.minimize()} />
            <button className="dot dot-max"   onClick={() => win.toggleMaximize()} />
          </div>
          <div className="logo-row">
            <BarsLogo size={26} />
            <span className="logo-text">Cadence</span>
            {/* Account button — inline with logo */}
            <div className="account-wrap account-sidebar" ref={accountMenuRef}>
              <button className="account-btn" ref={accountBtnRef} onClick={() => {
                if (!accountOpen && accountBtnRef.current) {
                  const r = accountBtnRef.current.getBoundingClientRect();
                  setAccountDropPos({ top: r.bottom + 6, left: r.left });
                }
                setAccountOpen(!accountOpen);
              }}>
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
              {accountOpen && accountDropPos && (
                <div className="quick-drop quick-drop-fixed"
                  style={{ position: "fixed", top: accountDropPos.top, left: accountDropPos.left }}>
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
          </div>
        </div>

        {/* Library switcher — always shows both libraries */}
        <div className="lib-switcher">
          <button
            className={`lib-switch-btn lib-btn-rb ${activeLib === "rekordbox" ? "active" : ""}`}
            onClick={() => setActiveLib("rekordbox")}
          >
            <span className="lib-dot lib-dot-rb"/>
            rekordbox
            <span className="lib-count">{rbTrackCount.toLocaleString()}</span>
          </button>
          <button
            className={`lib-switch-btn lib-btn-sr ${activeLib === "serato" ? "active" : ""}`}
            onClick={() => setActiveLib("serato")}
          >
            <span className="lib-dot lib-dot-sr"/>
            Serato
            <span className="lib-count">{srTrackCount.toLocaleString()}</span>
          </button>
        </div>

        <div className="sidebar-nav">
          {/* ═══ Library — top-level section ═══ */}
          <div className="nav-group">
            <button className="nav-label nav-label-toggle" onClick={() => toggleSection("Library")}>
              Library
              <span className={`nav-caret${collapsedSections.has("Library") ? " collapsed" : ""}`}>›</span>
            </button>
            {!collapsedSections.has("Library") && (
              <>
                {/* Direct items: Recently Added, All Tracks */}
                {NAV_LIBRARY.map(it => (
                  <button key={it.id}
                    className={`nav-item${view === it.id ? " active" : ""}`}
                    onClick={() => { setView(it.id); setActivePlaylistId(null); }}>
                    <span className="nav-icon">{it.icon}</span>
                    {it.label}
                    {navCounts[it.id] && <span className="nav-count">{navCounts[it.id]}</span>}
                  </button>
                ))}

                {/* ── Playlists subsection (under All Tracks) ── */}
                {(() => {
                  const plCollapsed = collapsedSections.has("Playlists");
                  const treeNodes = activeLib === "rekordbox" ? playlistTree.rekordbox : playlistTree.serato;
                  const activeNodes = treeNodes.filter(n => !SYSTEM_PLAYLIST_NAMES.has(n.name));
                  const libFolderState = folderOpen[activeLib] || {};
                  const isFolderOpen = (id: string, depth: number) =>
                    id in libFolderState ? libFolderState[id] : depth === 0;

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
                    <>
                      <button className="nav-label nav-label-toggle nav-sub-toggle" onClick={() => toggleSection("Playlists")}>
                        Playlists{activePlaylistCount > 0 ? ` (${activePlaylistCount})` : ""}
                        <span className={`nav-caret${plCollapsed ? " collapsed" : ""}`}>›</span>
                      </button>
                      {!plCollapsed && (
                        <>
                          {displayed.map(node => {
                            const isFolder = node.kind === "folder";
                            const open = isFolder && isFolderOpen(node.id, node.depth);
                            const pl = playlists.find(p => p.id === node.id);
                            const trackCount = pl ? pl.trackIds.length : 0;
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
                                {!isFolder && trackCount > 0 && <span className="nav-count">{trackCount}</span>}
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
                    </>
                  );
                })()}

                {/* ── Health subsection ── */}
                <button className="nav-label nav-label-toggle nav-sub-toggle" onClick={() => toggleSection("Health")}>
                  Health
                  <span className={`nav-caret${collapsedSections.has("Health") ? " collapsed" : ""}`}>›</span>
                </button>
                {!collapsedSections.has("Health") && NAV_HEALTH.map(it => (
                  <button key={it.id}
                    className={`nav-item nav-item-sub${view === it.id ? " active" : ""}`}
                    onClick={() => { setView(it.id); setActivePlaylistId(null); }}>
                    <span className="nav-icon">{it.icon}</span>
                    {it.label}
                    {navCounts[it.id] && <span className="nav-count">{navCounts[it.id]}</span>}
                  </button>
                ))}
              </>
            )}
          </div>

          {/* ═══ Prep — top-level section ═══ */}
          <div className="nav-group">
            <button className="nav-label nav-label-toggle" onClick={() => toggleSection("Prep")}>
              Prep
              <span className={`nav-caret${collapsedSections.has("Prep") ? " collapsed" : ""}`}>›</span>
            </button>
            {!collapsedSections.has("Prep") && NAV_PREP.map(it => (
              <button key={it.id}
                className={`nav-item${view === it.id ? " active" : ""}`}
                onClick={() => { setView(it.id); setActivePlaylistId(null); }}>
                <span className="nav-icon">{it.icon}</span>
                {it.label}
              </button>
            ))}
          </div>

          {/* ═══ Organize — separate top-level section ═══ */}
          <div className="nav-group">
            <button className="nav-label nav-label-toggle" onClick={() => toggleSection("Organize")}>
              Organize
              <span className={`nav-caret${collapsedSections.has("Organize") ? " collapsed" : ""}`}>›</span>
            </button>
            {!collapsedSections.has("Organize") && NAV_ORGANIZE.map(it => (
              <button key={it.id}
                className={`nav-item${view === it.id ? " active" : ""}`}
                onClick={() => { setView(it.id); setActivePlaylistId(null); }}>
                <span className="nav-icon">{it.icon}</span>
                {it.label}
              </button>
            ))}
          </div>
        </div>

      </nav>

      {/* ── Main ── */}
      <div className="main-area">
        {/* Ambient orbs */}
        <div className="orb" style={{
          width: "50vw", height: "50vw", top: "-15%", right: "-10%",
          background: "radial-gradient(ellipse, rgba(216,92,116,0.06) 0%, transparent 70%)",
          animation: "orbFloat1 25s ease-in-out infinite",
        }} />
        <div className="orb" style={{
          width: "40vw", height: "40vw", bottom: "-10%", left: "10%",
          background: "radial-gradient(ellipse, rgba(102,86,178,0.05) 0%, transparent 70%)",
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
                        <span className="quick-item-label">{it.label}</span>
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
                  <button key={it.id}
                    className={`quick-item${view === it.id ? " active" : ""}`}
                    onClick={() => { setView(it.id); setHealthOpen(false); }}>
                    <span className="quick-item-icon">{it.icon}</span>
                    <span className="quick-item-label">{it.label}</span>
                    {navCounts[it.id] && <span className="quick-count">{navCounts[it.id]}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>


        </header>

        {/* ── Content routing ── */}
        {isLibraryView ? (
          <div className="content-bleed">
            <LibraryPanel
              activeView={view}
              search={search}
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
          <div className="content-bleed">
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
          <div className="content">
            {/* Organize — File Consolidator */}
            {view === "organize" && (
              <OrganizePanel onUnknownArtistsFlagged={(n) => setHealthCounts(prev => ({ ...prev, unknownArtists: prev.unknownArtists + n }))} />
            )}

            {/* Music Stores */}
            {view === "stores" && (
              <div className="stores-grid">
                {[
                  { name: "Beatport", icon: "🎧", color: "#00d4ff" },
                  { name: "SoundCloud", icon: "☁", color: "#ff5500" },
                  { name: "Apple Music", icon: "🎵", color: "#fc3c44" },
                  { name: "Spotify", icon: "🟢", color: "#1db954" },
                  { name: "BeatSource", icon: "♪", color: "#6656B2" },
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
                  {ALL_NAV_ITEMS.find(i => i.id === view)?.icon}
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
