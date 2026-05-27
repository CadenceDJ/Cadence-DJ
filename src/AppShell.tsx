import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import "./AppShell.css";
import { UserPreferences, DetectedLibrary } from "./Onboarding";
import { useAuth } from "./auth/useAuth.ts";
import { useEntitlements } from "./auth/useEntitlements.ts";
import { getAccessToken } from "./auth/authClient.ts";
import { API_BASE } from "./config.ts";
import { changelog } from "./changelog";
import HealthPanel from "./panels/HealthPanel";
import LibraryHealth from "./health-next/LibraryHealth";
import LibraryPanel from "./panels/LibraryPanel";
import OrganizePanel from "./panels/OrganizePanel";
import SyncPanel from "./panels/SyncPanel";
import StoresPanel from "./panels/StoresPanel";
import PrepPanel from "./panels/PrepPanel";
import BackupsPanel from "./panels/BackupsPanel";
import SettingsPanel from "./panels/SettingsPanel";
import FeedbackPanel from "./panels/FeedbackPanel";
import CommunityPanel from "./panels/CommunityPanel";
import InsightsPanel from "./panels/InsightsPanel";
import PracticePanel from "./panels/PracticePanel";
import ExportPanel from "./panels/ExportPanel";
import AccountPanel from "./panels/AccountPanel";
import ErrorBoundary from "./components/ErrorBoundary";
import LibraryCoherenceChip from "./components/LibraryCoherenceChip";
import { reconcileHealthCounts } from "./lib/healthCountsReconcile";
import { useToast, NotificationBell } from "./components/Toast";
import Activity from "./components/TaskCenter";
import { useTaskCenter, type TaskType } from "./lib/useTaskCenter";
import { TaskCenterProvider } from "./lib/TaskCenterContext";
import UpdateBanner from "./components/UpdateBanner";
import Commander from "./components/Commander";
import TooltipSystem from "./components/TooltipSystem";
import type { TooltipId } from "./lib/tooltips";
import type { Playlist, PlaylistTree } from "./types/playlist";
import type { RawLibraryTrack, PlaylistResultRaw, PlaylistDTO } from "./App";
import { useOffline } from "./lib/offlineDetect";
import { trackEvent } from "./lib/analytics";
import { useHeroActive, setHeroActive } from "./lib/heroState";

/* ── Prefs helper — single read-parse-update-write for localStorage ── */
function updatePrefs(updater: (prefs: Record<string, unknown>) => void) {
  try {
    const raw = localStorage.getItem("cadence_prefs");
    const stored = raw ? JSON.parse(raw) : {};
    updater(stored);
    localStorage.setItem("cadence_prefs", JSON.stringify(stored));
  } catch (e) { if (import.meta.env.DEV) console.warn("updatePrefs failed:", e); }
}

/* ── Types ───────────────────────────────────────────── */
export type ActiveView =
  | "library-all" | "library-recent" | "library-playlist"
  | "prep-sets" | "prep-suggestions" | "prep-setlist"
  | "health-overview" | "health-duplicates" | "health-quality"
  | "health-missing-tags" | "health-missing-files" | "health-orphans"
  | "health-metadata" | "library-health"
  | "organize" | "sync" | "backups" | "stores" | "export" | "community" | "insights" | "practice" | "feedback" | "account" | "settings";

export type ActiveLibrary = "all" | "rekordbox" | "serato";

export interface HealthCounts {
  duplicates: number; quality: number; missingTags: number;
  missingFiles: number; orphans: number; unknownArtists: number; metadata: number;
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
type NavItem = { id: ActiveView; label: string; icon: string; iconColor?: string };

const NAV_LIBRARY: NavItem[] = [
  { id: "library-recent",   label: "Recently Added",  icon: "◷",  iconColor: "#38bdf8" },
  { id: "library-all",      label: "All Tracks",      icon: "♫",  iconColor: "#a78bfa" },
  { id: "stores",            label: "Music Stores",    icon: "♪",  iconColor: "#E8A93E" },
];

const NAV_HEALTH_TOP: NavItem[] = [
  { id: "library-health",        label: "Library Health",  icon: "◉",  iconColor: "var(--status-ok)" },
  { id: "health-overview",      label: "Overview",        icon: "♥",  iconColor: "#f472b6" },
];

const NAV_HEALTH_SUB: NavItem[] = [
  { id: "health-missing-files", label: "Missing Files",    icon: "⚠",  iconColor: "#ef4444" },
  { id: "health-duplicates",    label: "Duplicates",       icon: "⧉",  iconColor: "#E8A93E" },
  { id: "health-quality",       label: "Low Quality",      icon: "▽",  iconColor: "#D85C74" },
  { id: "health-missing-tags",  label: "Missing Tags",          icon: "⊘",  iconColor: "#6656B2" },
  { id: "health-orphans",       label: "Stale Tracks", icon: "⧖", iconColor: "#00d4ff" },
  { id: "health-metadata",     label: "Sync Conflicts",   icon: "⇄",  iconColor: "#C47AAC" },
  { id: "organize",            label: "Organize Files",   icon: "⊞",  iconColor: "#34d399" },
];

// Tools section dissolved — items relocated to workflow-natural positions.
// Stores → Library group, Organize → Health group, USB Export → Perform group,
// Sync → top-level, Backups → bottom admin area.

// Prep sub-nav (available since v0.9.2)
// const NAV_PREP: NavItem[] = [
//   { id: "prep-sets",        label: "AI Set Builder",    icon: "◉" },
//   { id: "prep-suggestions", label: "AI Suggestions",   icon: "✦" },
//   { id: "prep-setlist",     label: "Gig Prep",          icon: "☰" },
// ];

// Flat lookup for icon/label by view id
/* ── View titles ─────────────────────────────────────── */
const VIEW_TITLES: Record<string, string> = {
  "library-all": "All Tracks",
  "library-recent": "Recently Added",
  "library-playlist": "Playlist",
  "prep-sets": "AI Set Builder",
  "prep-suggestions": "AI Suggestions",
  "prep-setlist": "Gig Prep",
  "organize": "File Consolidator",
  "sync": "Library Sync",
  "backups": "Backups",
  "stores": "Music Stores",
  "library-health": "Library Health",
  "health-overview": "Health Overview",
  "health-duplicates": "Duplicates",
  "health-quality": "Low Quality",
  "health-missing-tags": "Missing Tags",
  "health-missing-files": "Missing Files",
  "health-orphans": "Stale Tracks",
  "health-metadata": "Sync Conflicts",
  "export": "Export to USB",
  "feedback": "Feedback",
  "account": "Account",
  "settings": "Settings",
};


/* ── Health tray items ────────────────────────────────── */
const HEALTH_TRAY_ITEMS: { label: string; id: ActiveView; icon: string; key: keyof HealthCounts; color: string }[] = [
  { label: "Duplicates",    id: "health-duplicates",    icon: "⧉", key: "duplicates",   color: "var(--accent-orange)" },
  { label: "Low Quality",   id: "health-quality",       icon: "▽", key: "quality",       color: "var(--accent-pink)" },
  { label: "Missing Tags",      id: "health-missing-tags",  icon: "⊘", key: "missingTags",   color: "var(--accent-purple)" },
  { label: "Missing Files", id: "health-missing-files", icon: "⚠", key: "missingFiles",  color: "#ef4444" },
  { label: "Unplayed",      id: "health-orphans",       icon: "⧖", key: "orphans",       color: "#00d4ff" },
  { label: "Sync",          id: "health-metadata",      icon: "⇄", key: "metadata",      color: "var(--accent-orchid)" },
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

/* ── Nav-item needs-review dot ────────────────────────
   Tiny rose dot rendered next to a sidebar nav-item label when one or more
   Activity tasks are in needs_review state with that view's id as their
   reviewTarget. Stays silent (returns null) when count is 0 so the sidebar
   does not get noisy. Inline-styled to keep nav rendering bounded to this
   file pair (useTaskCenter.ts + AppShell.tsx). */
function NavReviewDot({ count }: { count: number }) {
  if (count <= 0) return null;
  const label = `${count} ${count === 1 ? "task needs" : "tasks need"} review`;
  return (
    <span
      aria-label={label}
      title={label}
      style={{
        display: "inline-block",
        width: 6,
        height: 6,
        borderRadius: "50%",
        background: "var(--accent-rose, #D85C74)",
        marginLeft: 6,
        flexShrink: 0,
        verticalAlign: "middle",
      }}
    />
  );
}

/* ── Main Component ──────────────────────────────────── */
export default function AppShell({ detected, prefs, topFeatures, isFirstRun, onFirstRunDone, topTracks = [], preloadedTracks, preloadedPlaylists }: Props) {
  const [view, setView]             = useState<ActiveView>("library-all");
  const [search, setSearch]         = useState("");
  const [showStats, setShowStats]   = useState(false);
  const [quickOpen, setQuickOpen]   = useState(false);
  const [dismissedTooltipIds, setDismissedTooltipIds] = useState<TooltipId[]>(prefs.dismissedTooltipIds ?? []);
  const [feedbackInitCat, setFeedbackInitCat] = useState<"bug" | undefined>(undefined);
  const [pendingEditPaths, setPendingEditPaths] = useState<string[] | null>(null);
  const [pendingEnrichTrack, setPendingEnrichTrack] = useState<{ title: string; artist: string; filePath: string } | null>(null);
  // Health → Library round-trip: remember which Health view to return to
  const [healthReturnView, setHealthReturnView] = useState<ActiveView | null>(null);
  const isOffline = useOffline();
  const panelHeroActive = useHeroActive();
  // Clear feedback pre-fill when navigating away
  useEffect(() => { if (view !== "feedback") setFeedbackInitCat(undefined); }, [view]);
  // Clear health return view when user manually navigates away from library/stores
  useEffect(() => {
    if (healthReturnView && !view.startsWith("library-") && view !== "stores") {
      setHealthReturnView(null);
    }
  }, [view, healthReturnView]);

  const [settingsTheme, setSettingsTheme] = useState<"dark" | "light" | "auto">(prefs.theme ?? "auto");
  const [settingsSource, setSettingsSource] = useState(prefs.importSource);
  const [activeLib, setActiveLib]   = useState<ActiveLibrary>(() => {
    if (prefs.importSource === "all") return "all";
    if (prefs.importSource === "serato") return "serato";
    return "rekordbox";
  });

  // Sync active library filter to Rust backend for scoped health analysis.
  // Backend uses this filter to gate which library a Health scan covers;
  // silent failure desyncs UI from backend, causing scoped scans to use
  // the wrong subset. Log so the desync is at least diagnosable.
  useEffect(() => {
    invoke("set_active_library_filter", { source: activeLib })
      .catch(e => { if (import.meta.env.DEV) console.warn("[appshell] set_active_library_filter:", e); });
  }, [activeLib]);

  // Playlist state
  const [playlists, setPlaylists]           = useState<Playlist[]>([]);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [showAllPlaylists, setShowAllPlaylists] = useState(false);

  // On-demand playlist membership (normalized file paths)
  const [membershipPaths, setMembershipPaths] = useState<Set<string> | null>(null);
  const [membershipLoading, setMembershipLoading] = useState(false);

  // Lightweight playlist tree (names + hierarchy, no track membership)
  const [playlistTree, setPlaylistTree] = useState<PlaylistTree>({ rekordbox: [], serato: [] });

  // Cadence-native playlists (user-created, stored locally)
  interface SmartRule { field: string; op: string; value: string; }
  interface CadencePlaylist { id: string; name: string; tracks: string[]; created_at: string; smart_rules: SmartRule[]; match_mode: string; }
  const [cadencePlaylists, setCadencePlaylists] = useState<CadencePlaylist[]>([]);
  const [renamingPlaylistId, setRenamingPlaylistId] = useState<string | null>(null);
  const [dragOverPlaylist, setDragOverPlaylist] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [smartEditor, setSmartEditor] = useState<{ id: string | null; name: string; rules: SmartRule[]; matchMode: string } | null>(null);

  // Playlist folder open/closed state — persisted per library in cadence_prefs
  const [folderOpen, setFolderOpen] = useState<Record<string, Record<string, boolean>>>(() => {
    try {
      const raw = localStorage.getItem("cadence_prefs");
      if (raw) {
        const stored = JSON.parse(raw);
        if (stored.playlistFolderOpen) return stored.playlistFolderOpen;
      }
    } catch {} // best-effort localStorage read
    return { rekordbox: {}, serato: {} };
  });

  // Backend-sourced playlist counts (lightweight, no track data)
  const [playlistCounts, setPlaylistCounts] = useState<{ rekordbox: number; serato: number }>({ rekordbox: 0, serato: 0 });

  // Sidebar collapse state
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(() => {
    const saved = prefs.collapsedSections;
    if (saved) return new Set(saved);
    return new Set([]);
  });
  // Playlist source tab — used in All Libraries mode to select which source's playlists to show
  const [plSourceTab, setPlSourceTab] = useState<"all" | "rekordbox" | "serato">(() => {
    const saved = prefs.playlistSourceTab;
    if (saved === "all" || saved === "rekordbox" || saved === "serato") return saved;
    return "all";
  });
  const handlePlSourceTab = useCallback((s: "all" | "rekordbox" | "serato") => {
    setPlSourceTab(s);
    updatePrefs(p => { p.playlistSourceTab = s; });
  }, []);

  // (Section drag-and-drop removed — nav is now hierarchical under Library)

  // Sidebar width (resizable)
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    try {
      const raw = localStorage.getItem("cadence_prefs");
      if (raw) { const s = JSON.parse(raw); if (s.sidebarWidth) return s.sidebarWidth; }
    } catch {} // best-effort localStorage read
    // Default 220 (was 250) — 30pt more for content. At 14" MBP default
    // scaling (1512pt window), 220pt sidebar leaves 1292pt content,
    // which now crosses the lowered 1200pt panel breakpoint.
    return 220;
  });
  const sidebarDragRef = useRef(false);

  // Sidebar resize handlers — use ref to avoid stale closure
  const sidebarWidthRef = useRef(sidebarWidth);
  sidebarWidthRef.current = sidebarWidth;
  const resizeCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => { resizeCleanupRef.current?.(); };
  }, []);

  /**
   * Keyboard-accessible adjust for the sidebar resize handle.
   * Arrow keys nudge ±10pt; Home/End snap to the min/max bounds
   * (matching `Math.max(180, Math.min(400, …))` in handleResizeStart).
   * Persists to localStorage via the same updatePrefs path as drag.
   */
  const handleResizeKeydown = useCallback((e: React.KeyboardEvent) => {
    let delta = 0;
    let snap: number | null = null;
    switch (e.key) {
      case "ArrowLeft":
      case "ArrowDown":
        delta = -10;
        break;
      case "ArrowRight":
      case "ArrowUp":
        delta = 10;
        break;
      case "Home":
        snap = 180;
        break;
      case "End":
        snap = 400;
        break;
      default:
        return;
    }
    e.preventDefault();
    const current = sidebarWidthRef.current;
    const target = snap !== null ? snap : current + delta;
    const clamped = Math.max(180, Math.min(400, target));
    setSidebarWidth(clamped);
    updatePrefs(p => { p.sidebarWidth = clamped; });
  }, []);

  const handleResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    sidebarDragRef.current = true;
    const startX = e.clientX;
    const startW = sidebarWidthRef.current;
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
      resizeCleanupRef.current = null;
      updatePrefs(p => { p.sidebarWidth = finalW; });
    };
    resizeCleanupRef.current = onUp;
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, []);

  // Playlist sidebar context menu
  const [plCtxMenu, setPlCtxMenu] = useState<{x:number,y:number,node:import("./types/playlist").PlaylistNode,trackCount:number}|null>(null);
  // Playlist create dropdown — positioned outside sidebar to avoid overflow clipping
  const [plCreateMenu, setPlCreateMenu] = useState<{x:number,y:number}|null>(null);
  const plNewBtnRef = useRef<HTMLButtonElement>(null);

  // Topbar Health dropdown
  const [healthOpen, setHealthOpen] = useState(false);
  const healthMenuRef = useRef<HTMLDivElement>(null);

  // Auth
  const { auth, signIn: authSignIn, signInWithProvider: authSignInWithProvider, signOut: authSignOut, cancelSignIn: authCancelSignIn } = useAuth();
  const { plan } = useEntitlements();

  // Devices — fire-and-forget registration ping when account view opens
  const fetchDevices = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    fetch(`${API_BASE}/account/devices`, { headers: { Authorization: `Bearer ${token}` } })
      .catch(() => { /* non-fatal — device registration is best-effort */ });
  }, []);
  useEffect(() => { if (view === "account" && auth.status === "signedIn") fetchDevices(); }, [view, auth.status, fetchDevices]);

  // Health state
  const [healthCounts, setHealthCounts] = useState<HealthCounts>({
    duplicates: 0, quality: 0, missingTags: 0,
    missingFiles: 0, orphans: 0, unknownArtists: 0, metadata: 0,
  });
  const [scanState, setScanState] = useState<ScanState>({
    status: "idle", progress: 0, phase: "",
  });
  const isScanningRef = useRef(false);
  const scanUnlistenRef = useRef<(() => void) | null>(null);
  // F-2 Flow Slice 1A — flipped true once the get_last_analysis probe resolves,
  // regardless of outcome. Gates the launch-scan-on-startup trigger so it
  // waits for the persisted-analysis check rather than racing it.
  const [analysisLoaded, setAnalysisLoaded] = useState(false);
  // Refresh health counts from persisted analysis (no full re-scan)
  const refreshHealthCounts = useCallback(async () => {
    // Trust Risk #14 fix — sidebar counts are derived from a snapshot
    // (analysis_meta.counts_json) that does NOT update when individual
    // tracks are fixed. After every fix, the snapshot stays stale and
    // the sidebar visibly drifts from the drilldown's live count.
    //
    // Live-reconcile the four lite categories on each refresh from
    // their existing per-view IPC (which walks the live health_tracks
    // table, post-deletion). Keep the snapshot value for `duplicates`
    // (re-derivation requires running detect_duplicates — heavy),
    // `metadata` (lives in metadata_issues_json blob, not health_tracks),
    // and `unknownArtists` (incremented from OrganizePanel).
    //
    // Defensive: if any of the four live invokes fails, fall back to
    // that category's snapshot value rather than tearing the displayed
    // counts.
    try {
      const result = await invoke<{ counts: HealthCounts; scanDate: string; trackCount: number; libFilter: string } | null>(
        "get_last_analysis"
      );
      if (result && result.counts) {
        // Live counts from the four lite categories. Each invoke runs in
        // parallel; settled (not all) so a single failure doesn't tear
        // the rest. The Rust filters are sub-100ms on typical libraries.
        const [qualityRes, missingTagsRes, missingFilesRes, orphansRes] = await Promise.allSettled([
          invoke<unknown[]>("get_low_quality_tracks"),
          invoke<unknown[]>("get_missing_tags_tracks"),
          invoke<unknown[]>("get_missing_files_tracks"),
          invoke<unknown[]>("get_stale_tracks"),
        ]);
        // Composition + per-category fallback live in src/lib/
        // healthCountsReconcile.ts (pinned by tests/healthCountsReconcile.test.ts).
        const reconciled = reconcileHealthCounts(result.counts, {
          quality: qualityRes,
          missingTags: missingTagsRes,
          missingFiles: missingFilesRes,
          orphans: orphansRes,
        });
        setHealthCounts(reconciled);
        if (scanState.status !== "running") {
          setScanState({ status: "done", progress: 100, phase: "Complete" });
        }
        if (import.meta.env.DEV) {
          const total = Object.values(reconciled).reduce((a: number, b: number) => a + b, 0);
          const drifts: string[] = [];
          if (reconciled.quality !== result.counts.quality) drifts.push(`quality ${result.counts.quality}→${reconciled.quality}`);
          if (reconciled.missingTags !== result.counts.missingTags) drifts.push(`missingTags ${result.counts.missingTags}→${reconciled.missingTags}`);
          if (reconciled.missingFiles !== result.counts.missingFiles) drifts.push(`missingFiles ${result.counts.missingFiles}→${reconciled.missingFiles}`);
          if (reconciled.orphans !== result.counts.orphans) drifts.push(`orphans ${result.counts.orphans}→${reconciled.orphans}`);
          const driftLog = drifts.length > 0 ? ` · live-reconciled: ${drifts.join(", ")}` : "";
          console.warn(`[health] cold-launch: loaded ${total} issues from ${result.trackCount} tracks (scanned ${result.scanDate})${driftLog}`);
        }
      } else if (import.meta.env.DEV) {
        console.warn("[health] cold-launch: no persisted analysis found");
      }
    } catch {
      // best-effort; still flip the launch-scan gate
    } finally {
      setAnalysisLoaded(true);
    }
  }, [scanState.status]);

  // Load persisted analysis summary from disk on mount
  useEffect(() => { refreshHealthCounts(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Check sqlcipher availability for rekordbox writes
  const [sqlcipherMissing, setSqlcipherMissing] = useState(false);
  const [rbLockWarning, setRbLockWarning] = useState(false);

  // What's New — show changelog highlights when version changes.
  // Match the entry to the running binary's version. The previous
  // implementation read `changelog[0]` (newest), which broke if the
  // changelog ever staged a future-version entry ahead of a bump:
  // a returning user would see highlights for a release they're not
  // running yet. Matching by version is robust to that.
  const [whatsNew, setWhatsNew] = useState<string[] | null>(() => {
    try {
      const lastSeen = localStorage.getItem("cadence_last_version");
      const current = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "0.0.0";
      if (lastSeen && lastSeen !== current && changelog.length > 0) {
        const entry = changelog.find(c => c.version === current);
        if (entry) return entry.highlights.slice(0, 5);
      }
      // Stamp current version for first-time users so future upgrades show What's New correctly
      if (!lastSeen) localStorage.setItem("cadence_last_version", current);
    } catch {}
    return null;
  });
  const dismissWhatsNew = useCallback(() => {
    setWhatsNew(null);
    try {
      const current = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "0.0.0";
      localStorage.setItem("cadence_last_version", current);
    } catch {}
  }, []);
  useEffect(() => {
    invoke<{ available: boolean; rekordboxFound: boolean }>("check_sqlcipher_status")
      .then(s => {
        if (!s.available && s.rekordboxFound) setSqlcipherMissing(true);
      })
      .catch((e) => {
        // If the error mentions "locked", rekordbox is likely open
        const msg = e instanceof Error ? e.message : String(e);
        if (msg.toLowerCase().includes("locked") || msg.toLowerCase().includes("rekordbox running")) {
          setRbLockWarning(true);
        }
      });
  }, []);

  const menuRef = useRef<HTMLDivElement>(null);

  // Detected library info
  const rbLib    = detected.find(d => d.type === "rekordbox");
  const srLib    = detected.find(d => d.type === "serato");

  // Track counts: prefer detected count, fall back to counting preloaded tracks
  const rbTrackCount = rbLib?.trackCount
    || (preloadedTracks?.filter(t => t.source === "rb" || !t.source).length ?? 0);
  const srTrackCount = srLib?.trackCount
    || (preloadedTracks?.filter(t => t.source === "sr").length ?? 0);

  // "All" count: deduplicated by file path (tracks in both libraries counted once)
  const allTrackCount = useMemo(() => {
    if (!preloadedTracks || preloadedTracks.length === 0) return rbTrackCount + srTrackCount;
    let count = 0;
    const seen = new Set<string>();
    for (const t of preloadedTracks) {
      const fp = (t.file_path || "").toLowerCase();
      if (fp) {
        if (!seen.has(fp)) { seen.add(fp); count++; }
      } else {
        count++; // tracks without paths still count
      }
    }
    return count;
  }, [preloadedTracks, rbTrackCount, srTrackCount]);

  const totalTracks = activeLib === "all" ? allTrackCount
    : activeLib === "rekordbox" ? rbTrackCount : srTrackCount;

  // Nav counts (dynamic based on active library)
  // Health counts only reveal after choreography finishes (user lands on overview or sub-panel)
  const scanDone = scanState.status === "done" && view !== "library-health";
  const navCounts: Record<string, string> = {
    "library-all": totalTracks > 0 ? totalTracks.toLocaleString() : "",
    "health-duplicates": scanDone && healthCounts.duplicates > 0 ? String(healthCounts.duplicates) : "",
    "health-quality": scanDone && healthCounts.quality > 0 ? String(healthCounts.quality) : "",
    "health-missing-tags": scanDone && healthCounts.missingTags > 0 ? String(healthCounts.missingTags) : "",
    "health-missing-files": scanDone && healthCounts.missingFiles > 0 ? String(healthCounts.missingFiles) : "",
    "health-orphans": scanDone && healthCounts.orphans > 0 ? String(healthCounts.orphans) : "",
    "health-metadata": scanDone && healthCounts.metadata > 0 ? String(healthCounts.metadata) : "",
  };

  // Health score (numeric, 0–100) — authoritative for tray/sidebar/hero-state.
  const healthScore = useMemo(() => {
    if (scanState.status !== "done") return 0;
    const catKeys = HEALTH_TRAY_ITEMS.map(i => i.key);
    const effectiveTotal = totalTracks > 0 ? totalTracks : Math.max(...catKeys.map(k => healthCounts[k] ?? 0), 1);
    const totalIssues = catKeys.reduce((s, k) => s + (healthCounts[k] ?? 0), 0);
    const catWeight = 100 / catKeys.length;
    return totalIssues === 0 ? 100 : Math.round(catKeys.reduce((s, k) => {
      const ratio = Math.min((healthCounts[k] ?? 0) / effectiveTotal, 1);
      return s + catWeight * (1 - ratio);
    }, 0));
  }, [scanState.status, healthCounts, totalTracks]);

  // Sidebar dot / tray ring color derives from the score.
  const healthDotColor = useMemo(() => {
    if (scanState.status !== "done") return "var(--status-ok)";
    return healthScore >= 80 ? "#28c840" : healthScore >= 60 ? "#E8A93E" : "#D85C74";
  }, [scanState.status, healthScore]);

  // Health Overview "Looking Good" is a hero surface — suppress the feedback nudge while here.
  useEffect(() => {
    const active = view === "health-overview" && scanState.status === "done" && healthScore >= 80;
    setHeroActive("overview-looking-good", active);
    return () => setHeroActive("overview-looking-good", false);
  }, [view, scanState.status, healthScore]);

  // Rollup count surfaced on the Health section label when collapsed — preserves
  // the issue signal without keeping all seven children visible at rest.
  const healthRollupCount = useMemo(() => {
    if (scanState.status !== "done") return 0;
    return (healthCounts.duplicates || 0)
      + (healthCounts.quality || 0)
      + (healthCounts.missingTags || 0)
      + (healthCounts.missingFiles || 0)
      + (healthCounts.orphans || 0)
      + (healthCounts.metadata || 0);
  }, [scanState.status, healthCounts]);

  // Badge count — sourced from lightweight backend command
  const rbPlaylistCount = playlistCounts.rekordbox;
  const srPlaylistCount = playlistCounts.serato;
  const activePlaylistCount = activeLib === "all"
    ? rbPlaylistCount + srPlaylistCount
    : activeLib === "rekordbox" ? rbPlaylistCount : srPlaylistCount;

  // Toggle sidebar section collapse
  const toggleSection = useCallback((section: string) => {
    setCollapsedSections(prev => {
      const next = new Set(prev);
      if (next.has(section)) next.delete(section); else next.add(section);
      updatePrefs(p => { p.collapsedSections = [...next]; });
      return next;
    });
  }, []);

  // Auto-collapse: clicking a nav item in one section collapses all others
  const selectNavItem = useCallback((itemId: ActiveView, section: string) => {
    setView(itemId);
    setActivePlaylistId(null);
    // Only expand the clicked section — don't collapse others (softer UX)
    setCollapsedSections(prev => {
      const next = new Set(prev);
      next.delete(section);
      if (section === "Library") next.delete("Playlists");
      updatePrefs(p => { p.collapsedSections = [...next]; });
      return next;
    });
  }, []);

  // Toggle a playlist folder open/closed and persist to cadence_prefs
  const toggleFolder = useCallback((lib: string, folderId: string, currentOpen: boolean) => {
    setFolderOpen(prev => {
      const libState = { ...(prev[lib] || {}) };
      libState[folderId] = !currentOpen;
      const next = { ...prev, [lib]: libState };
      updatePrefs(p => { p.playlistFolderOpen = next; });
      return next;
    });
  }, []);

  // Close health menu on outside click (Commander handles its own closing)
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (healthMenuRef.current && !healthMenuRef.current.contains(e.target as Node)) setHealthOpen(false);
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // Close playlist context menu on any click
  useEffect(() => {
    if (!plCtxMenu) return;
    const close = () => setPlCtxMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [plCtxMenu]);

  // Close playlist create menu on any click outside
  useEffect(() => {
    if (!plCreateMenu) return;
    const close = () => setPlCreateMenu(null);
    const tid = setTimeout(() => window.addEventListener("click", close), 10);
    return () => { clearTimeout(tid); window.removeEventListener("click", close); };
  }, [plCreateMenu]);

  // Auto-scroll sidebar to newly created playlist in rename mode
  useEffect(() => {
    if (!renamingPlaylistId) return;
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-playlist-id="${renamingPlaylistId}"]`);
      el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  }, [renamingPlaylistId]);

  // Clean up scan listener on unmount
  useEffect(() => {
    return () => {
      scanUnlistenRef.current?.();
    };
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
        .catch(e => { if (import.meta.env.DEV) console.warn("[playlists] load failed:", e); });
    }
  }, [preloadedPlaylists]);

  // Fetch lightweight playlist counts from backend (no track data)
  useEffect(() => {
    invoke<{ rekordbox: number; serato: number }>("get_playlist_counts")
      .then(c => setPlaylistCounts(c))
      .catch(e => { if (import.meta.env.DEV) console.warn("[playlists] count failed:", e); });
  }, [detected]);

  // Fetch lightweight playlist tree (names + hierarchy, no membership)
  useEffect(() => {
    invoke<PlaylistTree>("list_playlists")
      .then(t => setPlaylistTree(t))
      .catch(e => { if (import.meta.env.DEV) console.warn("[playlists] tree failed:", e); });
  }, [detected]);

  // Load Cadence-native playlists
  const refreshCadencePlaylists = useCallback(() => {
    invoke<CadencePlaylist[]>("list_cadence_playlists")
      .then(setCadencePlaylists)
      .catch(e => { if (import.meta.env.DEV) console.warn("[playlists] cadence list failed:", e); });
  }, []);
  useEffect(() => { refreshCadencePlaylists(); }, [refreshCadencePlaylists]);

  const handleCreatePlaylist = useCallback(async () => {
    try {
      const pl = await invoke<CadencePlaylist>("create_cadence_playlist", { name: "New Playlist" });
      refreshCadencePlaylists();
      setRenamingPlaylistId(pl.id);
      setRenameValue(pl.name);
    } catch (e) { if (import.meta.env.DEV) console.error("[playlists] create playlist failed:", e); toast.error("Could not create playlist"); }
  }, [refreshCadencePlaylists]);

  const handleRenamePlaylist = useCallback(async (id: string, name: string) => {
    if (!name.trim()) return;
    try {
      await invoke("rename_cadence_playlist", { playlistId: id, newName: name.trim() });
      refreshCadencePlaylists();
    } catch (e) { if (import.meta.env.DEV) console.error("[playlists] rename playlist failed:", e); toast.error("Could not rename playlist"); }
    setRenamingPlaylistId(null);
  }, [refreshCadencePlaylists]);

  const handleDeletePlaylist = useCallback(async (id: string) => {
    try {
      await invoke("delete_cadence_playlist", { playlistId: id });
      refreshCadencePlaylists();
      if (activePlaylistId === id) {
        setActivePlaylistId(null);
        setView("library-all");
      }
    } catch (e) { if (import.meta.env.DEV) console.error("[playlists] delete playlist failed:", e); toast.error("Could not delete playlist"); }
  }, [refreshCadencePlaylists, activePlaylistId]);

  // Fetch playlist membership on-demand when a playlist is selected
  useEffect(() => {
    if (!activePlaylistId || view !== "library-playlist") {
      setMembershipPaths(null);
      setMembershipLoading(false);
      return;
    }
    // Cadence-native playlists
    if (activePlaylistId.startsWith("cd:")) {
      const cdPl = cadencePlaylists.find(p => p.id === activePlaylistId);
      if (cdPl && cdPl.smart_rules.length > 0) {
        // Smart playlist — evaluate rules against library
        setMembershipLoading(true);
        invoke<string[]>("evaluate_smart_playlist", { playlistId: activePlaylistId })
          .then(paths => { setMembershipPaths(new Set(paths)); setMembershipLoading(false); })
          .catch(() => { setMembershipPaths(new Set()); setMembershipLoading(false); });
      } else {
        setMembershipPaths(new Set(cdPl?.tracks || []));
        setMembershipLoading(false);
      }
      return;
    }
    setMembershipLoading(true);
    if (activeLib === "all") {
      Promise.allSettled([
        invoke<string[]>("get_playlist_membership", { source: "rekordbox", playlistId: activePlaylistId }),
        invoke<string[]>("get_playlist_membership", { source: "serato", playlistId: activePlaylistId }),
      ]).then((results) => {
        const rb = results[0].status === "fulfilled" ? results[0].value : [];
        const sr = results[1].status === "fulfilled" ? results[1].value : [];
        setMembershipPaths(new Set([...rb, ...sr]));
        setMembershipLoading(false);
      });
    } else {
      invoke<string[]>("get_playlist_membership", { source: activeLib, playlistId: activePlaylistId })
        .then(paths => {
          setMembershipPaths(new Set(paths));
          setMembershipLoading(false);
        })
        .catch(() => {
          setMembershipPaths(new Set());
          setMembershipLoading(false);
        });
    }
  }, [activePlaylistId, view, activeLib, cadencePlaylists]);

  // DEV sanity log — fires once per data/library change
  useEffect(() => {
    if (!import.meta.env.DEV || playlists.length === 0) return;
    console.log(
      `[Cadence][DEV] playlist_counts rb=${rbPlaylistCount} sr=${srPlaylistCount} active=${activeLib} shown=${activePlaylistCount}`,
    );
  }, [rbPlaylistCount, srPlaylistCount, activeLib, activePlaylistCount, playlists.length]);

  // Active playlist object (check imported playlists + Cadence-native)
  const activePlaylist = activePlaylistId
    ? playlists.find(p => p.id === activePlaylistId)
      ?? (activePlaylistId.startsWith("cd:")
        ? (() => { const cp = cadencePlaylists.find(p => p.id === activePlaylistId); return cp ? { id: cp.id, name: cp.name, source: "cadence" as const, kind: "playlist" as const, trackIds: cp.tracks } : null; })()
        : null)
    : null;

  // Dynamic view title for playlists
  const viewTitle = view === "library-playlist" && activePlaylist
    ? activePlaylist.name
    : VIEW_TITLES[view] || view;

  // Window drag handled by CSS -webkit-app-region: drag on .topbar

  // Toast
  const toast = useToast();
  const taskCenter = useTaskCenter();

  // Welcome-back toast when user signs in from the main app
  const prevAuthStatus = useRef(auth.status);
  useEffect(() => {
    if (prevAuthStatus.current !== "signedIn" && auth.status === "signedIn") {
      const name = (auth.profile?.displayName || "DJ").split(" ")[0];
      toast.success(`Welcome back, ${name}!`, "Your account is connected and ready");
      setView("account");
    }
    prevAuthStatus.current = auth.status;
  }, [auth.status, auth.profile?.displayName, toast]);

  // One-time Cmd+K hint for new users
  useEffect(() => {
    if (localStorage.getItem("cadence_cmdk_hint_shown")) return;
    const timer = setTimeout(() => {
      toast.info("Press Cmd+K to search anything", "Navigate, find tracks, and run commands");
      localStorage.setItem("cadence_cmdk_hint_shown", "1");
    }, 3000); // Show after 3s of first use
    return () => clearTimeout(timer);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Needs-review surfacing — fire a one-time toast on every NEW transition
  // into needs_review during this session. The ref is null on first effect
  // run; we seed it with the IDs already in needs_review (loaded from
  // localStorage) so persisted tasks do not re-toast on app reload.
  const announcedReviewIdsRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    const reviewTasks = taskCenter.tasks.filter(t => t.status === "needs_review");
    if (announcedReviewIdsRef.current === null) {
      announcedReviewIdsRef.current = new Set(reviewTasks.map(t => t.id));
      return;
    }
    for (const t of reviewTasks) {
      if (announcedReviewIdsRef.current.has(t.id)) continue;
      const subtitle = (t.reviewAction?.trim()) || t.label;
      toast.info("Review needed", subtitle);
      announcedReviewIdsRef.current.add(t.id);
    }
  }, [taskCenter.tasks, toast]);

  // First-run nudge: suggest Health scan after onboarding
  useEffect(() => {
    if (!isFirstRun) return;
    const timer = setTimeout(() => {
      toast.info("Try Library Health first", "Scan your library to find and fix issues");
      onFirstRunDone();
    }, 6000); // 6s after landing — after Cmd+K hint clears at 3s
    return () => clearTimeout(timer);
  }, [isFirstRun]); // eslint-disable-line react-hooks/exhaustive-deps

  // DEV-ONLY: Auto-tour for visual inspection. Activate with:
  //   localStorage.setItem("cadence_dev_tour", "1"); then reload
  // Cycles through all major views, 2.5s each. Console logs current view for screenshot sync.
  useEffect(() => {
    if (!import.meta.env.DEV || !import.meta.env.VITE_DEV_TOUR) return;
    // Put health views first so they're captured with populated scan data.
    // When VITE_DEV_SMOKE is also set, health scan runs at 3s and takes ~30s,
    // so the 40s initial delay ensures scan is complete before health views show.
    const views: ActiveView[] = [
      "health-overview", "health-missing-files", "health-duplicates",
      "health-quality", "health-missing-tags", "health-orphans", "health-metadata",
      "library-all", "library-recent", "library-health",
      "organize", "prep-sets", "practice", "stores",
      "sync", "backups", "export", "insights", "community",
      "account", "settings", "feedback",
    ];
    const startDelay = import.meta.env.VITE_DEV_SMOKE ? 40000 : 0;
    let i = 0;
    let intervalId: ReturnType<typeof setInterval> | null = null;
    const startTour = () => {
      intervalId = setInterval(() => {
        if (i >= views.length) {
          if (intervalId) clearInterval(intervalId);
          console.log("[dev-tour] complete");
          return;
        }
        setView(views[i]);
        console.log(`[dev-tour] ${i + 1}/${views.length}: ${views[i]}`);
        i++;
      }, 2500);
    };
    const delayId = startDelay > 0 ? setTimeout(startTour, startDelay) : (startTour(), null);
    return () => { if (intervalId) clearInterval(intervalId); if (delayId) clearTimeout(delayId); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // DEV-ONLY: Smoke test — exercises critical backend functions.
  // Activate with: VITE_DEV_SMOKE=1 npx tauri dev
  // Results logged to console as [smoke] PASS/FAIL per function.
  useEffect(() => {
    if (!import.meta.env.DEV || !import.meta.env.VITE_DEV_SMOKE) return;
    const run = async () => {
      const results: { name: string; pass: boolean; detail: string }[] = [];
      const test = async (name: string, fn: () => Promise<string>) => {
        try { const d = await fn(); results.push({ name, pass: true, detail: d }); }
        catch (e) { results.push({ name, pass: false, detail: e instanceof Error ? e.message : String(e) }); }
      };

      await test("detect_libraries", async () => {
        const libs = await invoke<{ type: string; trackCount: number }[]>("detect_libraries");
        return `${libs.length} libraries, ${libs.reduce((a, b) => a + b.trackCount, 0)} total tracks`;
      });
      await test("list_library_tracks", async () => {
        const tracks = await invoke<unknown[]>("list_library_tracks");
        return `${tracks.length} tracks loaded`;
      });
      await test("compute_dj_analytics", async () => {
        const a = await invoke<{ trackCount: number; avgBpm: number }>("compute_dj_analytics");
        return `${a.trackCount} tracks, avg BPM ${a.avgBpm}`;
      });
      await test("build_set", async () => {
        const r = await invoke<{ tracks: unknown[] }>("build_set", {
          request: { seed_path: null, target_minutes: 30, energy_arc: "buildup", genre_lock: null, avg_track_secs: 300 }
        });
        return `${r.tracks.length} tracks in set`;
      });
      await test("create_manual_backup", async () => {
        const result = await invoke<{ count: number; icloud_paths: string[]; icloud_warning?: string }>("create_manual_backup");
        return `${result.count} backups created${result.icloud_paths.length > 0 ? ` · iCloud: ${result.icloud_paths.length}` : ""}`;
      });
      await test("get_last_analysis", async () => {
        const r = await invoke<{ counts: Record<string, number> } | null>("get_last_analysis");
        return r ? `counts: ${JSON.stringify(r.counts)}` : "no analysis data";
      });
      await test("detect_duplicates", async () => {
        const r = await invoke<{ clusters: unknown[]; totalScanned: number }>("detect_duplicates");
        return `${r.clusters.length} clusters from ${r.totalScanned} tracks`;
      });
      await test("get_enrichment_provider_status", async () => {
        const r = await invoke<Record<string, boolean>>("get_enrichment_provider_status");
        const active = Object.entries(r).filter(([, v]) => v).map(([k]) => k);
        return `${active.length} active: ${active.join(", ") || "none"}`;
      });
      await test("list_backups", async () => {
        const r = await invoke<unknown[]>("list_backups");
        return `${r.length} backups`;
      });
      await test("check_sqlcipher_status", async () => {
        const r = await invoke<{ available: boolean }>("check_sqlcipher_status");
        return r.available ? "sqlcipher available" : "sqlcipher NOT available";
      });
      // Health scan — the flagship function. Takes ~30s on large libraries.
      await test("analyze_libraries (health scan)", async () => {
        const counts = await invoke<Record<string, number>>("analyze_libraries");
        const total = Object.values(counts).reduce((a, b) => a + b, 0);
        return `${total} total issues: ${JSON.stringify(counts)}`;
      });

      // Drilldown data verification — exercise the exact commands each health drilldown uses
      await test("get_missing_files_tracks (drilldown)", async () => {
        const tracks = await invoke<unknown[]>("get_missing_files_tracks");
        return `${tracks.length} missing file tracks`;
      });
      await test("get_low_quality_tracks (drilldown)", async () => {
        const tracks = await invoke<unknown[]>("get_low_quality_tracks");
        return `${tracks.length} low quality tracks`;
      });
      await test("get_missing_tags_tracks (drilldown)", async () => {
        const tracks = await invoke<unknown[]>("get_missing_tags_tracks");
        return `${tracks.length} missing tag tracks`;
      });
      await test("get_stale_tracks (drilldown)", async () => {
        const tracks = await invoke<unknown[]>("get_stale_tracks");
        return `${tracks.length} stale tracks`;
      });
      await test("get_sync_conflicts_detailed (drilldown)", async () => {
        const result = await invoke<{ conflicts: unknown[] }>("get_sync_conflicts_detailed");
        return `${result.conflicts?.length ?? 0} sync conflicts`;
      });

      // Use console.warn so results appear in Tauri's stderr (visible in terminal)
      console.warn("[smoke] CADENCE SMOKE TEST RESULTS");
      for (const r of results) {
        console.warn(`[smoke] ${r.pass ? "PASS" : "FAIL"} ${r.name}: ${r.detail}`);
      }
      const passed = results.filter(r => r.pass).length;
      console.warn(`[smoke] ${passed}/${results.length} passed`);
      // Refresh health counts from the analysis we just ran
      refreshHealthCounts();
    };
    // Delay to let app initialize. Track the id so HMR remounts in dev
    // don't leak stale timers that fire against an unmounted tree
    // (would invoke smoke IPCs against a fresh mount before it's ready).
    const id = setTimeout(run, 3000);
    return () => clearTimeout(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Settings handlers — persist to localStorage + apply immediately
  const handleThemeChange = useCallback((t: "dark" | "light" | "auto") => {
    setSettingsTheme(t);
    updatePrefs(p => { p.theme = t; });
    const resolved = t === "auto"
      ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
      : t;
    document.documentElement.setAttribute("data-theme", resolved);
  }, []);

  // Auto theme — listen for system preference changes
  useEffect(() => {
    if (settingsTheme !== "auto") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const h = () => document.documentElement.setAttribute("data-theme", mq.matches ? "dark" : "light");
    mq.addEventListener("change", h);
    return () => mq.removeEventListener("change", h);
  }, [settingsTheme]);

  const handleDefaultSourceChange = useCallback((s: "all" | "rekordbox" | "serato") => {
    setSettingsSource(s);
    updatePrefs(p => { p.importSource = s; });
    setActiveLib(s === "all" ? "all" : s);
    toast.info(`Default source set to ${s === "all" ? "All Libraries" : s === "rekordbox" ? "rekordbox" : "Serato"}`);
  }, [toast]);

  // Start scan handler — calls real backend, progress rolls up smoothly
  const handleStartScan = useCallback(async () => {
    if (isScanningRef.current) return;
    isScanningRef.current = true;
    trackEvent("scan_started", { source: activeLib });
    setScanState({ status: "running", progress: 1, phase: "Starting analysis…" });
    const scanTaskId = taskCenter.addTask("health-scan", "Library health scan");
    setHealthCounts({ duplicates: 0, quality: 0, missingTags: 0, missingFiles: 0, orphans: 0, unknownArtists: 0, metadata: 0 });

    // Listen for real progress events from Rust backend
    const unlisten = await listen<{ phase: string; progress: number }>("scan-progress", (event) => {
      setScanState({ status: "running", progress: event.payload.progress, phase: event.payload.phase });
    });
    scanUnlistenRef.current = unlisten;

    try {
      // Set user's quality threshold before scanning
      try {
        const raw = localStorage.getItem("cadence_prefs");
        const qt = raw ? (JSON.parse(raw).qualityThreshold ?? 320) : 320;
        await invoke("set_quality_threshold", { threshold: qt });
      } catch { /* non-fatal */ }

      // Single-pass analysis — Rust emits granular progress across 6 phases
      const finalCounts = await invoke<HealthCounts>("analyze_libraries");

      // Pause at 100% so user sees completion before switching to done
      setScanState({ status: "running", progress: 100, phase: "Complete" });
      await new Promise(r => setTimeout(r, 800));

      // Set counts AFTER the visual pause — prevents sidebar from showing counts
      // while the scan ring is still animating to completion
      setHealthCounts(finalCounts);
      setScanState({ status: "done", progress: 100, phase: "Complete" });
      const total = Object.values(finalCounts).reduce((a, b) => a + b, 0);
      if (total > 0) {
        // Count distinct issue categories, not raw total (which can be overwhelming)
        const issueAreas = Object.values(finalCounts).filter(v => v > 0).length;
        taskCenter.markNeedsReview(scanTaskId, `Review ${issueAreas} health areas →`, "health-overview", issueAreas);
      } else {
        taskCenter.markCompleted(scanTaskId);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (import.meta.env.DEV) console.error("Health scan failed:", msg);
      setScanState({ status: "idle", progress: 0, phase: msg });
      toast.error("Library scan failed", msg);
      taskCenter.markFailed(scanTaskId, msg);
    } finally {
      isScanningRef.current = false;
      unlisten();
      scanUnlistenRef.current = null;
    }
  }, [toast]);

  // F-2 Flow Slice 1A — launch-scan-on-startup. When the persisted analysis
  // probe (refreshHealthCounts) resolves with no fresh data — meaning either
  // no prior scan or the rekordbox/Serato source DB mtimes have changed since
  // the last scan (per is_analysis_fresh in core::db) — automatically kick
  // off a Health scan so Cadence delivers on its proactive-scan product
  // promise on every launch where the library has changed.
  //
  // Gates: probe must have resolved (analysisLoaded), no fresh persisted
  // counts surfaced (scanState.status === "idle"), user is entitled
  // (analyze_libraries requires "pro"), and at least one library is
  // detected. handleStartScan has its own re-entrancy guard, but a ref here
  // prevents the effect from re-arming when handleStartScan's identity
  // changes mid-scan.
  //
  // No Cancel UI is added — analyze_libraries has no cancellation primitive
  // today and the scan runs through TaskCenter, so the user can navigate
  // away without blocking on it.
  const launchScanTriggeredRef = useRef(false);
  useEffect(() => {
    if (launchScanTriggeredRef.current) return;
    if (!analysisLoaded) return;
    if (scanState.status !== "idle") return;
    if (plan === "free") return;
    if (detected.length === 0) return;
    launchScanTriggeredRef.current = true;
    handleStartScan();
  }, [analysisLoaded, scanState.status, plan, detected.length, handleStartScan]);

  const handleTooltipsDone = useCallback((ids: TooltipId[]) => {
    setDismissedTooltipIds(ids);
    onFirstRunDone();
    updatePrefs(p => { p.dismissedTooltipIds = ids; });
  }, [onFirstRunDone]);

  // Check if view is a library/track view
  const isLibraryView = view === "library-all" || view === "library-recent" || view === "library-playlist";
  const isHealthView = view.startsWith("health-") || view === "library-health";

  // ── Global keyboard shortcuts ──
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      const target = e.target as HTMLElement;
      const inInput = target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;

      // Let standard edit shortcuts pass through to native/WebView handling
      if (meta && inInput && ["c", "v", "x", "z"].includes(e.key)) return;
      // Cmd+A in inputs — pass through for native select-all
      if (meta && inInput && e.key === "a") return;

      // Cmd+K — Quick Jump (always)
      if (meta && e.key === "k") {
        e.preventDefault();
        setQuickOpen(prev => !prev);
        return;
      }

      // Cmd+, — Settings
      if (meta && e.key === ",") {
        e.preventDefault();
        setView("settings" as ActiveView);
        return;
      }

      // Cmd+F — Focus search (library views only)
      if (meta && e.key === "f" && isLibraryView) {
        e.preventDefault();
        const searchInput = document.querySelector<HTMLInputElement>(".search-bar");
        searchInput?.focus();
        return;
      }

      // Escape — close menus, clear search, deselect
      if (e.key === "Escape") {
        if (quickOpen) { setQuickOpen(false); return; }
        if (healthOpen) { setHealthOpen(false); return; }
        if (search && isLibraryView) { setSearch(""); return; }
        if (inInput) { (target as HTMLElement).blur(); return; }
      }

      // Cmd+Shift+H — Jump to Health Overview
      if (meta && e.shiftKey && e.key === "H" && !inInput) {
        e.preventDefault();
        setView("library-health");
        return;
      }

      // Cmd+L — Jump to All Tracks
      if (meta && e.key === "l" && !inInput) {
        e.preventDefault();
        setView("library-all");
        return;
      }

      // Cmd+R — Re-scan (health views)
      if (meta && e.key === "r" && isHealthView && !inInput) {
        e.preventDefault();
        handleStartScan();
        return;
      }

      // Cmd+1/2/3 — Switch source
      if (meta && !e.shiftKey && !inInput) {
        if (e.key === "1") { e.preventDefault(); setActiveLib("all"); if (!isLibraryView) setView("library-all"); return; }
        if (e.key === "2") { e.preventDefault(); setActiveLib("rekordbox"); if (!isLibraryView) setView("library-all"); return; }
        if (e.key === "3") { e.preventDefault(); setActiveLib("serato"); if (!isLibraryView) setView("library-all"); return; }
      }

      // Cmd+Shift shortcuts — navigation
      if (meta && e.shiftKey && !inInput) {
        if (e.key === "F") { e.preventDefault(); setFeedbackInitCat("bug"); setView("feedback"); return; }
        if (e.key === "S") { e.preventDefault(); setView("stores" as ActiveView); return; }
        if (e.key === "O") { e.preventDefault(); setView("organize" as ActiveView); return; }
        if (e.key === "B") { e.preventDefault(); setView("backups" as ActiveView); return; }
        if (e.key === "D") { e.preventDefault(); setView("health-duplicates"); return; }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [quickOpen, healthOpen, search, isLibraryView, isHealthView, handleStartScan]);

  // ── Shortcut overlay — hold Cmd ALONE for 1.5s to show (cancelled if any other key pressed) ──
  const [showShortcuts, setShowShortcuts] = useState(false);
  const shortcutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shortcutCancelledRef = useRef(false);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "Meta" || e.key === "Control") {
        if (!shortcutTimerRef.current) {
          shortcutCancelledRef.current = false;
          shortcutTimerRef.current = setTimeout(() => {
            if (!shortcutCancelledRef.current) setShowShortcuts(true);
          }, 1500);
        }
      } else {
        // Any other key pressed while Cmd is held — cancel the overlay
        shortcutCancelledRef.current = true;
        if (shortcutTimerRef.current) { clearTimeout(shortcutTimerRef.current); shortcutTimerRef.current = null; }
        setShowShortcuts(false);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === "Meta" || e.key === "Control") {
        if (shortcutTimerRef.current) { clearTimeout(shortcutTimerRef.current); shortcutTimerRef.current = null; }
        setShowShortcuts(false);
      }
    };
    document.addEventListener("keydown", down);
    document.addEventListener("keyup", up);
    return () => { document.removeEventListener("keydown", down); document.removeEventListener("keyup", up); };
  }, []);

  const taskCenterAPI = {
    addTask: (type: TaskType, label: string): string => {
      const id = taskCenter.addTask(type, label);
      toast.info("Running in Activity", label);
      return id;
    },
    updateTask: taskCenter.updateTask,
    markNeedsReview: taskCenter.markNeedsReview,
    markCompleted: taskCenter.markCompleted,
    markFailed: taskCenter.markFailed,
    markCancelled: taskCenter.markCancelled,
  };

  return (
    <TaskCenterProvider value={taskCenterAPI}>
    <div className="shell">

      {/* ── Keyboard shortcut overlay ── */}
      {showShortcuts && (
        <div className="shortcut-overlay">
          <div className="shortcut-grid">
            <div className="shortcut-section">
              <div className="shortcut-section-title">Navigation</div>
              <div className="shortcut-row"><kbd>⌘K</kbd><span>Command Palette</span></div>
              <div className="shortcut-row"><kbd>⌘,</kbd><span>Settings</span></div>
              <div className="shortcut-row"><kbd>⌘L</kbd><span>All Tracks</span></div>
              <div className="shortcut-row"><kbd>⌘⇧H</kbd><span>Health</span></div>
              <div className="shortcut-row"><kbd>⌘⇧S</kbd><span>Stores</span></div>
              <div className="shortcut-row"><kbd>⌘⇧B</kbd><span>Backups</span></div>
              <div className="shortcut-row"><kbd>⌘1/2/3</kbd><span>Source</span></div>
            </div>
            <div className="shortcut-section">
              <div className="shortcut-section-title">Library</div>
              <div className="shortcut-row"><kbd>⌘F</kbd><span>Search</span></div>
              <div className="shortcut-row"><kbd>⌘A</kbd><span>Select All</span></div>
              <div className="shortcut-row"><kbd>↑↓</kbd><span>Navigate</span></div>
              <div className="shortcut-row"><kbd>Enter</kbd><span>Load in Deck</span></div>
              <div className="shortcut-row"><kbd>I</kbd><span>Track Info</span></div>
              <div className="shortcut-row"><kbd>Delete</kbd><span>Remove</span></div>
            </div>
            <div className="shortcut-section">
              <div className="shortcut-section-title">Deck</div>
              <div className="shortcut-row"><kbd>Space</kbd><span>Play / Pause</span></div>
              <div className="shortcut-row"><kbd>←→</kbd><span>Seek ±5s</span></div>
              <div className="shortcut-row"><kbd>+/−</kbd><span>Zoom Waveform</span></div>
              <div className="shortcut-row"><kbd>Esc</kbd><span>Close / Deselect</span></div>
            </div>
          </div>
        </div>
      )}

      {/* ── Sidebar ── */}
      <nav className="sidebar" style={{ width: sidebarWidth }}>
        <div
          className="sidebar-resize"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          aria-valuemin={180}
          aria-valuemax={400}
          aria-valuenow={sidebarWidth}
          tabIndex={0}
          onMouseDown={handleResizeStart}
          onKeyDown={handleResizeKeydown}
        />
        <div className="sidebar-top" onMouseDown={(e) => {
          if (e.button !== 0) return;
          const t = e.target as HTMLElement;
          if (t.closest("input,button,select,a")) return;
          invoke("start_window_drag").catch(() => {}); // best-effort
        }}>
          <div className="logo-row">
            <BarsLogo size={26} />
            <span className="logo-text">Cadence</span>
            <button className="logo-avatar-btn" onClick={() => setView("account")} title={auth.status === "signedIn" ? (auth.profile?.displayName || "Account") : "Sign in"}>
              {auth.status === "signedIn" ? (
                auth.profile?.avatarUrl
                  ? <img className="logo-avatar-img" src={auth.profile.avatarUrl} alt="" />
                  : <span className="logo-avatar-initials">{(auth.profile?.displayName || "?")[0].toUpperCase()}</span>
              ) : (
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="8" cy="5" r="3"/><path d="M2 14c0-3 2.7-5 6-5s6 2 6 5"/>
                </svg>
              )}
            </button>
          </div>
        </div>

        {/* Library switcher — All, rekordbox, Serato */}
        <div className="lib-switcher">
          <button
            className={`lib-switch-btn lib-btn-all ${activeLib === "all" ? "active" : ""}`}
            onClick={() => { setActiveLib("all"); if (!isLibraryView) setView("library-all"); }}
          >
            <span className="lib-dot lib-dot-all"/>
            All Libraries
            <span className="lib-count">{allTrackCount.toLocaleString()}</span>
          </button>
          <button
            className={`lib-switch-btn lib-btn-rb ${activeLib === "rekordbox" ? "active" : ""}`}
            onClick={() => { setActiveLib("rekordbox"); if (!isLibraryView) setView("library-all"); }}
          >
            <span className="lib-dot lib-dot-rb"/>
            rekordbox
            <span className="lib-count">{rbTrackCount.toLocaleString()}</span>
          </button>
          <button
            className={`lib-switch-btn lib-btn-sr ${activeLib === "serato" ? "active" : ""}`}
            onClick={() => { setActiveLib("serato"); if (!isLibraryView) setView("library-all"); }}
          >
            <span className="lib-dot lib-dot-sr"/>
            Serato
            <span className="lib-count">{srTrackCount.toLocaleString()}</span>
          </button>
        </div>

        <div className="sidebar-nav">
          {/* ═══ Health ═══ */}
          <div className="nav-group">
            <button className="nav-label nav-label-toggle" onClick={() => toggleSection("Health")}>
              <span>Health</span>
              {collapsedSections.has("Health") && healthRollupCount > 0 && (
                <span className="nav-count nav-count-rollup">{healthRollupCount}</span>
              )}
              <span className={`nav-caret${collapsedSections.has("Health") ? " collapsed" : ""}`}>›</span>
            </button>
            <div className={`nav-section-body${collapsedSections.has("Health") ? " collapsed" : ""}`}>
              {NAV_HEALTH_TOP.map(it => {
                const hasScanData = scanState.status !== "idle" || Object.values(healthCounts).some(v => v > 0);
                const disabled = it.id === "health-overview" && !hasScanData;
                return (
                <button key={it.id}
                  data-nav-id={`nav-${it.id}`}
                  className={`nav-item${view === it.id ? " active" : ""}${disabled ? " nav-item-disabled" : ""}`}
                  onClick={() => { if (!disabled) selectNavItem(it.id, "Health"); }}>
                  <span className="nav-icon" style={{ color: it.id === "library-health" ? healthDotColor : it.iconColor }}>{it.icon}</span>
                  {it.label}
                  <NavReviewDot count={taskCenter.needsReviewByTarget[it.id] ?? 0} />
                  {navCounts[it.id] && <span className="nav-count">{navCounts[it.id]}</span>}
                </button>
                );
              })}
              {/* Sub-items — grouped with accent border */}
              <div className="nav-health-subs">
              {NAV_HEALTH_SUB.map(it => {
                return (
                <button key={it.id}
                  data-nav-id={`nav-${it.id}`}
                  className={`nav-item nav-item-sub${view === it.id ? " active" : ""}`}
                  onClick={() => { selectNavItem(it.id, "Health"); }}>
                  <span className="nav-icon" style={it.iconColor ? { color: it.iconColor } : undefined}>{it.icon}</span>
                  {it.label}
                  <NavReviewDot count={taskCenter.needsReviewByTarget[it.id] ?? 0} />
                  {navCounts[it.id] && <span className="nav-count">{navCounts[it.id]}</span>}
                </button>
                );
              })}
              </div>
            </div>
          </div>

          {/* ═══ Library — top-level section ═══ */}
          <div className="nav-group">
            <button className="nav-label nav-label-toggle" onClick={() => toggleSection("Library")}>
              Library
              <span className={`nav-caret${collapsedSections.has("Library") ? " collapsed" : ""}`}>›</span>
            </button>
            <div className={`nav-section-body${collapsedSections.has("Library") ? " collapsed" : ""}`}>
                {/* Direct items: Recently Added, All Tracks */}
                {NAV_LIBRARY.map(it => (
                  <button key={it.id}
                    data-nav-id={`nav-${it.id}`}
                    className={`nav-item${view === it.id ? " active" : ""}`}
                    onClick={() => selectNavItem(it.id, "Library")}>
                    <span className="nav-icon" style={it.iconColor ? { color: it.iconColor } : undefined}>{it.icon}</span>
                    {it.label}
                    <NavReviewDot count={taskCenter.needsReviewByTarget[it.id] ?? 0} />
                    {it.id === "library-all" ? (
                      totalTracks > 0 && <span className="nav-count">{totalTracks.toLocaleString()}</span>
                    ) : (
                      navCounts[it.id] && <span className="nav-count">{navCounts[it.id]}</span>
                    )}
                  </button>
                ))}

                {/* ── Playlists subsection (under All Tracks) ── */}
                {(() => {
                  const plCollapsed = collapsedSections.has("Playlists");

                  // Helper: compute visible nodes for a source's tree
                  const computeVisible = (nodes: typeof playlistTree.rekordbox, source: string) => {
                    const filtered = nodes.filter(n => !SYSTEM_PLAYLIST_NAMES.has(n.name));
                    const fs = folderOpen[source] || {};
                    const isFolderOpenFn = (id: string, depth: number) => id in fs ? fs[id] : depth === 0;
                    const closedAncestors = new Set<string>();
                    const visible: typeof filtered = [];
                    for (const node of filtered) {
                      if (node.parent_id && closedAncestors.has(node.parent_id)) {
                        if (node.kind === "folder") closedAncestors.add(node.id);
                        continue;
                      }
                      visible.push(node);
                      if (node.kind === "folder" && !isFolderOpenFn(node.id, node.depth)) closedAncestors.add(node.id);
                    }
                    return { visible, isFolderOpen: isFolderOpenFn };
                  };

                  // Helper: render a playlist node button
                  const renderNode = (node: typeof playlistTree.rekordbox[0], source: string, isFolderOpenFn: (id: string, depth: number) => boolean) => {
                    const isFolder = node.kind === "folder";
                    const open = isFolder && isFolderOpenFn(node.id, node.depth);
                    const pl = playlists.find(p => p.id === node.id);
                    const trackCount = pl ? pl.trackIds.length : 0;
                    return (
                      <button
                        key={node.id}
                        className={`nav-item nav-item-playlist${isFolder ? " nav-item-folder" : ""}${!isFolder && view === "library-playlist" && activePlaylistId === node.id ? " active" : ""}`}
                        style={node.depth > 0 ? { paddingLeft: `${12 + node.depth * 14}px` } : undefined}
                        onClick={() => {
                          if (isFolder) { toggleFolder(source, node.id, open); }
                          else { setView("library-playlist"); setActivePlaylistId(node.id); }
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setPlCtxMenu({ x: e.clientX, y: e.clientY, node, trackCount });
                        }}
                      >
                        <span className="nav-icon">{isFolder ? (open ? "\u25BE" : "\u25B8") : "\u25B6"}</span>
                        {node.name}
                        {!isFolder && trackCount > 0 && <span className="nav-count">{trackCount}</span>}
                      </button>
                    );
                  };

                  // Render the playlist tree for a given source
                  const renderSourceTree = (source: "rekordbox" | "serato") => {
                    const nodes = source === "rekordbox" ? playlistTree.rekordbox : playlistTree.serato;
                    if (nodes.length === 0) return <div className="nav-item nav-item-empty">No playlists found</div>;
                    const { visible, isFolderOpen: isFolderOpenFn } = computeVisible(nodes, source);
                    const displayed = showAllPlaylists ? visible : visible.slice(0, 12);
                    return (
                      <>
                        {displayed.map(node => renderNode(node, source, isFolderOpenFn))}
                        {visible.length > 12 && !showAllPlaylists && (
                          <button className="nav-item nav-item-viewall" onClick={() => setShowAllPlaylists(true)}>
                            View All...
                          </button>
                        )}
                      </>
                    );
                  };

                  const hasAnyPlaylists = playlistTree.rekordbox.length > 0 || playlistTree.serato.length > 0;
                  const hasBothSources = playlistTree.rekordbox.length > 0 && playlistTree.serato.length > 0;

                  return (
                    <>
                      <div className="nav-label nav-label-toggle nav-sub-toggle" onClick={() => toggleSection("Playlists")} style={{ cursor: "pointer" }}>
                        <span>Playlists{activePlaylistCount > 0 ? ` (${activePlaylistCount})` : ""}</span>
                        <button ref={plNewBtnRef} className="nav-pl-new-btn" onClick={(e) => {
                          e.stopPropagation();
                          if (plCreateMenu) { setPlCreateMenu(null); return; }
                          const rect = plNewBtnRef.current?.getBoundingClientRect();
                          if (rect) setPlCreateMenu({ x: rect.left, y: rect.bottom + 4 });
                        }}>New</button>
                        <span className={`nav-caret${plCollapsed ? " collapsed" : ""}`}>›</span>
                      </div>
                      {!plCollapsed && (
                        <>
                          {/* Source tabs — only in All Libraries mode with both sources present */}
                          {activeLib === "all" && hasBothSources && (
                            <div className="nav-pl-tabs">
                              <button className={`nav-pl-tab${plSourceTab === "all" ? " active" : ""}`} onClick={() => handlePlSourceTab("all")}>
                                All
                              </button>
                              <button className={`nav-pl-tab nav-pl-tab-rb${plSourceTab === "rekordbox" ? " active" : ""}`} onClick={() => handlePlSourceTab("rekordbox")}>
                                rekordbox
                              </button>
                              <button className={`nav-pl-tab nav-pl-tab-sr${plSourceTab === "serato" ? " active" : ""}`} onClick={() => handlePlSourceTab("serato")}>
                                Serato
                              </button>
                            </div>
                          )}

                          {/* Playlist tree */}
                          {activeLib === "all" && plSourceTab === "all" ? (
                            <>
                              {playlistTree.rekordbox.length > 0 && (
                                <>
                                  <div className="nav-source-header">
                                    <span className="nav-source-badge nav-source-badge-rb">rekordbox</span>
                                  </div>
                                  {renderSourceTree("rekordbox")}
                                </>
                              )}
                              {playlistTree.serato.length > 0 && (
                                <>
                                  <div className="nav-source-header">
                                    <span className="nav-source-badge nav-source-badge-sr">Serato</span>
                                  </div>
                                  {renderSourceTree("serato")}
                                </>
                              )}
                            </>
                          ) : activeLib === "all" ? (
                            renderSourceTree(plSourceTab as "rekordbox" | "serato")
                          ) : (
                            renderSourceTree(activeLib as "rekordbox" | "serato")
                          )}

                          {!hasAnyPlaylists && cadencePlaylists.length === 0 && (
                            <div className="nav-item nav-item-empty">No playlists found</div>
                          )}

                          {/* My Playlists — user-created playlists managed by Cadence */}
                          {cadencePlaylists.length > 0 && (
                            <div className="nav-my-playlists-header">
                              My Playlists
                              <span className="nav-count">{cadencePlaylists.length}</span>
                            </div>
                          )}
                          {cadencePlaylists.map(cp => (
                            <button
                              key={cp.id}
                              data-playlist-id={cp.id}
                              className={`nav-item nav-item-playlist${view === "library-playlist" && activePlaylistId === cp.id ? " active" : ""}${dragOverPlaylist === cp.id ? " nav-item-drop-target" : ""}`}
                              onClick={() => {
                                if (renamingPlaylistId === cp.id) return;
                                setView("library-playlist"); setActivePlaylistId(cp.id);
                              }}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                setPlCtxMenu({
                                  x: e.clientX, y: e.clientY,
                                  node: { id: cp.id, name: cp.name, source: "cadence", parent_id: null, kind: "playlist", depth: 0 },
                                  trackCount: cp.tracks.length,
                                });
                              }}
                              onDragOver={(e) => { e.preventDefault(); setDragOverPlaylist(cp.id); }}
                              onDragLeave={() => setDragOverPlaylist(null)}
                              onDrop={async (e) => {
                                e.preventDefault();
                                setDragOverPlaylist(null);
                                const data = e.dataTransfer.getData("application/x-cadence-track");
                                if (!data) return;
                                try {
                                  const track = JSON.parse(data);
                                  const fp = track.file_path || track.filePath || "";
                                  if (!fp) return;
                                  const added = await invoke<number>("add_tracks_to_cadence_playlist", { playlistId: cp.id, filePaths: [fp] });
                                  if (added > 0) { refreshCadencePlaylists(); toast.success(`Added to ${cp.name}`); }
                                } catch {}
                              }}
                            >
                              <span className="nav-icon">{cp.smart_rules?.length > 0 ? "⚡" : "♫"}</span>
                              {renamingPlaylistId === cp.id ? (
                                <input
                                  className="nav-rename-input"
                                  value={renameValue}
                                  autoFocus
                                  onClick={e => e.stopPropagation()}
                                  onChange={e => setRenameValue(e.target.value)}
                                  onBlur={() => handleRenamePlaylist(cp.id, renameValue)}
                                  onKeyDown={e => {
                                    if (e.key === "Enter") handleRenamePlaylist(cp.id, renameValue);
                                    if (e.key === "Escape") setRenamingPlaylistId(null);
                                  }}
                                />
                              ) : cp.name}
                              {cp.tracks.length > 0 && <span className="nav-count">{cp.tracks.length}</span>}
                            </button>
                          ))}
                        </>
                      )}
                    </>
                  );
                })()}

            </div>
          </div>

          {/* ═══ Perform — gig prep, practice, export ═══ */}
          <div className="nav-group">
            <button className="nav-label nav-label-toggle" onClick={() => toggleSection("Perform")}>
              <span>Perform</span>
              <span className={`nav-caret${collapsedSections.has("Perform") ? " collapsed" : ""}`}>›</span>
            </button>
            <div className={`nav-section-body${collapsedSections.has("Perform") ? " collapsed" : ""}`}>
              <button
                className={`nav-item${view === "prep-sets" ? " active" : ""}`}
                onClick={() => selectNavItem("prep-sets" as ActiveView, "Perform")}
              >
                <span className="nav-icon" style={{ color: "var(--accent-orange)" }}>✦</span>
                Set Builder
              </button>
              <button
                className={`nav-item${view === "practice" ? " active" : ""}`}
                onClick={() => selectNavItem("practice" as ActiveView, "Perform")}
              >
                <span className="nav-icon" style={{ color: "#22c55e" }}>⟁</span>
                Practice
              </button>
              <button
                className={`nav-item${view === "export" ? " active" : ""}`}
                onClick={() => selectNavItem("export" as ActiveView, "Perform")}
              >
                <span className="nav-icon" style={{ color: "#fb923c" }}>⏏</span>
                USB Export
              </button>
            </div>
          </div>

          {/* ═══ Sync — top-level (important enough to surface) ═══ */}
          <div className="nav-group">
            <button
              className={`nav-item${view === "sync" ? " active" : ""}`}
              onClick={() => setView("sync" as ActiveView)}
            >
              <span className="nav-icon" style={{ color: "#60a5fa" }}>⇄</span>
              Library Sync
              <NavReviewDot count={taskCenter.needsReviewByTarget["sync"] ?? 0} />
            </button>
          </div>

          {/* ═══ Community ═══ */}
          <div className="nav-group">
            <button
              className={`nav-item${view === "community" ? " active" : ""}`}
              onClick={() => setView("community" as ActiveView)}
            >
              <span className="nav-icon" style={{ color: "#a78bfa" }}>◉</span>
              Community
            </button>
          </div>

        </div>

        {/* ═══ Account + Settings — pinned to bottom ═══ */}
        <div className="nav-group nav-group-settings">
          {auth.status === "signedIn" ? (
            <button
              className={`nav-item nav-item-account${view === "account" ? " active" : ""}`}
              onClick={() => setView("account")}
            >
              {auth.profile?.avatarUrl
                ? <img className="nav-account-avatar" src={auth.profile.avatarUrl} alt="" />
                : <span className="nav-account-initials">
                    {(auth.profile?.displayName || "?")[0].toUpperCase()}
                  </span>
              }
              <span className="nav-account-name">{(auth.profile?.displayName || "Account").split(" ")[0]}</span>
              <span className={`plan-badge plan-badge-${plan}`}>
                {plan === "friends_family" ? "MAX" : plan === "free" ? "BETA" : plan.toUpperCase()}
              </span>
            </button>
          ) : (
            <button
              className="nav-item nav-item-signin"
              onClick={() => setView("account")}
            >
              <span className="nav-icon">
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 2H3a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/><path d="M10 11l4-3-4-3"/><path d="M14 8H6"/>
                </svg>
              </span>
              Sign in
            </button>
          )}
          <button
            className={`nav-item${view === "backups" ? " active" : ""}`}
            onClick={() => setView("backups")}
          >
            <span className="nav-icon" style={{ color: "#a78bfa" }}>◈</span>
            Backups
            <NavReviewDot count={taskCenter.needsReviewByTarget["backups"] ?? 0} />
          </button>
          <button
            className={`nav-item${view === "feedback" ? " active" : ""}`}
            onClick={() => setView("feedback")}
          >
            <span className="nav-icon">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2 3h12a1 1 0 011 1v7a1 1 0 01-1 1H5l-3 3V4a1 1 0 011-1z"/>
              </svg>
            </span>
            Feedback
            {view !== "feedback" && <span className="fb-nav-dot" />}
          </button>
          <button
            data-nav-id="nav-settings"
            className={`nav-item${view === "settings" ? " active" : ""}`}
            onClick={() => setView("settings")}
          >
            <span className="nav-icon">&#x2699;</span>
            Settings
            <NavReviewDot count={taskCenter.needsReviewByTarget["settings"] ?? 0} />
          </button>
          {auth.status === "signedIn" && (
            <button className="nav-item nav-item-signout" onClick={() => authSignOut()}>
              <span className="nav-icon">
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 14H3a1 1 0 01-1-1V3a1 1 0 011-1h3M11 11l3-3-3-3M14 8H6"/>
                </svg>
              </span>
              Sign Out
            </button>
          )}
        </div>
      </nav>

      {/* ── Main ── */}
      <div className="main-area">

        {/* ── Topbar ── */}
        <header className="topbar" data-tauri-drag-region
          onMouseDown={(e) => {
            if (e.button !== 0) return;
            const t = e.target as HTMLElement;
            if (t.closest("input,button,select,a")) return;
            invoke("start_window_drag").catch(() => {}); // best-effort
          }}
          onDoubleClick={(e) => {
            const t = e.target as HTMLElement;
            if (t.closest("input,button,select,a")) return;
            invoke("toggle_maximize").catch(() => {}); // best-effort
          }}>
          <span className="topbar-title">{viewTitle}</span>
          {!isLibraryView && <div style={{ flex: 1 }} />}

          {/* Search — only shown on library/track views */}
          {isLibraryView && (
            <div className="search-wrap">
              <span className="search-icon">
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                  <circle cx="7" cy="7" r="5"/>
                  <path d="M11 11l3.5 3.5"/>
                </svg>
              </span>
              <input
                className="search-bar"
                type="text"
                placeholder="Search tracks, artists, playlists…"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
          )}

          {/* Insights button — library views only */}
          {isLibraryView && (
            <button className={`insights-btn${showStats ? " insights-btn-active" : ""}`} onClick={() => setShowStats(s => !s)}>
              <svg className="insights-icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M8 1v3M8 12v3M1 8h3M12 8h3"/><path d="M3.5 3.5l2 2M10.5 10.5l2 2M10.5 3.5l2 2M3.5 10.5l-2 2" strokeWidth="1.4"/><circle cx="8" cy="8" r="1.5" fill="currentColor" stroke="none"/></svg>
              Insights
            </button>
          )}

          {/* Quick Jump — opens Commander palette */}
          <div className="quick-wrap" ref={menuRef}>
            <button className="quick-btn" onClick={() => setQuickOpen(!quickOpen)}>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="6.5" cy="6.5" r="5"/><line x1="10.5" y1="10.5" x2="15" y2="15"/></svg>
              Jump To <span className="kbd">⌘K</span>
            </button>
          </div>
          <Commander
            open={quickOpen}
            onClose={() => setQuickOpen(false)}
            onNavigate={(v) => setView(v)}
            onStartScan={handleStartScan}
            onOpenJobQueue={() => {}}
            onSwitchSource={(source) => {
              setActiveLib(source);
              if (!view.startsWith("library-")) setView("library-all");
            }}
            onReportBug={() => {
              setFeedbackInitCat("bug");
              setView("feedback");
            }}
            tracks={preloadedTracks?.map(t => ({ title: t.title, artist: t.artist, file_path: t.file_path }))}
            onSelectTrack={(fp) => {
              setSearch(fp.split("/").pop()?.replace(/\.[^.]+$/, "") || "");
              setView("library-all");
            }}
          />

          {/* Health tray — CleanMyMac-style slide-out */}
          <div className="health-quick-wrap" ref={healthMenuRef}>
            <button className={`quick-btn${scanState.status === "done" ? " health-btn-done" : ""}`} style={scanState.status === "done" ? { borderColor: `${healthDotColor}26` } : undefined} onClick={() => setHealthOpen(!healthOpen)}>
              {scanState.status === "running" ? (
                <span className="health-btn-spinner" />
              ) : scanState.status === "done" ? (
                <span className="health-btn-dot" style={{ background: healthDotColor, boxShadow: `0 0 6px ${healthDotColor}66` }} />
              ) : null}
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M1 8h3l2-5 3 10 2-5h4"/></svg>
              Health
            </button>
            {healthOpen && (
              <div className="health-tray">
                {/* ── Idle: prompt to analyze ── */}
                {scanState.status === "idle" && (
                  <div className="ht-idle">
                    <div className="ht-idle-icon">
                      <svg width="32" height="32" viewBox="0 0 20 20" fill="none" aria-hidden>
                        <rect x="1"  y="4"  width="3" height="12" rx="1.5" fill="#E8A93E" opacity="0.5"/>
                        <rect x="6"  y="7"  width="3" height="7"  rx="1.5" fill="#D85C74" opacity="0.5"/>
                        <rect x="11" y="2"  width="3" height="16" rx="1.5" fill="#C47AAC" opacity="0.5"/>
                        <rect x="16" y="5"  width="3" height="10" rx="1.5" fill="#6656B2" opacity="0.5"/>
                      </svg>
                    </div>
                    <div className="ht-idle-title">Library Health</div>
                    <div className="ht-idle-desc">
                      {totalTracks > 0
                        ? `${totalTracks.toLocaleString()} tracks ready to analyze`
                        : "Connect a library to get started"}
                    </div>
                    <button className="ht-analyze-btn" onClick={() => { handleStartScan(); }}>
                      Analyze Library
                    </button>
                  </div>
                )}

                {/* ── Running: progress ── */}
                {scanState.status === "running" && (() => {
                  const pct = Math.round(scanState.progress);
                  const r = 24, circ = 2 * Math.PI * r;
                  const dashLen = (pct / 100) * circ;
                  return (
                  <div className="ht-running">
                    <div className="ht-progress-wrap">
                      <div className="ht-progress-ring">
                        <svg width="56" height="56" viewBox="0 0 56 56">
                          <circle cx="28" cy="28" r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="3"/>
                          <circle cx="28" cy="28" r={r} fill="none"
                            stroke="url(#htGrad)" strokeWidth="3" strokeLinecap="round"
                            strokeDasharray={`${dashLen} ${circ - dashLen}`}
                            transform="rotate(-90 28 28)"
                            style={{ transition: "stroke-dasharray 0.35s ease" }}
                          />
                          <defs>
                            <linearGradient id="htGrad" x1="0" y1="0" x2="56" y2="56" gradientUnits="userSpaceOnUse">
                              <stop offset="0%" stopColor="#E8A93E"/>
                              <stop offset="100%" stopColor="#D85C74"/>
                            </linearGradient>
                          </defs>
                        </svg>
                        <span className="ht-progress-num">{pct}%</span>
                      </div>
                      <div className="ht-progress-info">
                        <div className="ht-progress-title">Analyzing…</div>
                        <div className="ht-progress-phase">{scanState.phase}</div>
                      </div>
                    </div>
                  </div>
                  );
                })()}

                {/* ── Done: live health stats ── */}
                {scanState.status === "done" && (() => {
                  const catKeys = HEALTH_TRAY_ITEMS.map(i => i.key);
                  const effectiveTotal = totalTracks > 0 ? totalTracks : Math.max(...catKeys.map(k => healthCounts[k] ?? 0), 1);
                  const totalIssues = catKeys.reduce((s, k) => s + (healthCounts[k] ?? 0), 0);
                  const catWeight = 100 / catKeys.length;
                  const score = totalIssues === 0 ? 100 : Math.round(catKeys.reduce((s, k) => {
                    const ratio = Math.min((healthCounts[k] ?? 0) / effectiveTotal, 1);
                    return s + catWeight * (1 - ratio);
                  }, 0));
                  return (
                    <div className="ht-done">
                      {/* Score header */}
                      <div className="ht-score-row">
                        <div className="ht-score-ring">
                          <svg width="44" height="44" viewBox="0 0 44 44">
                            <circle cx="22" cy="22" r="18" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="3"/>
                            <circle cx="22" cy="22" r="18" fill="none"
                              stroke={score >= 80 ? "#28c840" : score >= 60 ? "#E8A93E" : "#D85C74"}
                              strokeWidth="3" strokeLinecap="round"
                              strokeDasharray={`${(score / 100) * 113.1} ${113.1 - (score / 100) * 113.1}`}
                              transform="rotate(-90 22 22)"
                            />
                          </svg>
                          <span className="ht-score-num">{score}</span>
                        </div>
                        <div className="ht-score-info">
                          <div className="ht-score-label">Library Health</div>
                          <div className="ht-score-status">
                            {score >= 80 ? "Looking Good" : score >= 50 ? "Needs Work" : score > 25 ? "Needs Attention" : "Critical"}
                          </div>
                        </div>
                      </div>

                      {/* Issue rows */}
                      <div className="ht-issues">
                        {HEALTH_TRAY_ITEMS.map(item => {
                          const count = healthCounts[item.key];
                          return (
                            <button key={item.id} className="ht-issue-row"
                              onClick={() => { setView(item.id); setHealthOpen(false); }}>
                              <span className="ht-issue-icon" style={{ color: item.color }}>{item.icon}</span>
                              <span className="ht-issue-label">{item.label}</span>
                              <span className="ht-issue-count" style={count > 0 ? { color: item.color } : undefined}>
                                {count > 0 ? count : "✓"}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Footer actions */}
                      <div className="ht-footer">
                        <button className="ht-footer-btn" onClick={() => { setView("library-health"); setHealthOpen(false); }}>
                          Full Overview
                        </button>
                        <button className="ht-footer-btn ht-footer-rescan" onClick={() => { handleStartScan(); }}>
                          Re-scan
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

          {/* S-5b — ambient sync-coherence signal. Sits adjacent to the
              Task Center so the user always sees, at a glance, when
              their libraries were last cleanly synced. Click → Sync. */}
          <LibraryCoherenceChip onClick={() => setView("sync" as ActiveView)} />
          <Activity
            tasks={taskCenter.tasks}
            badgeCount={taskCenter.badgeCount}
            reviewCount={taskCenter.reviewCount}
            runningCount={taskCenter.runningCount}
            onNavigate={(v) => setView(v as ActiveView)}
            onMarkCompleted={taskCenter.markCompleted}
            onDismiss={taskCenter.dismissTask}
            onClearCompleted={taskCenter.clearCompleted}
          />
          <NotificationBell />

        </header>

        {/* ── System warnings — always shown, not collapsible ── */}
        {isOffline && (
          <div className="offline-banner">
            <span className="offline-banner-icon">⚡</span>
            <span>You're offline. Some features require a connection.</span>
          </div>
        )}
        {sqlcipherMissing && (
          <div className="fb-nudge" style={{ borderColor: "rgba(232,169,62,0.2)", background: "rgba(232,169,62,0.04)" }}>
            <span className="fb-nudge-text">
              <strong>rekordbox writes require sqlcipher.</strong> Install: <code style={{ fontSize: 12, background: "rgba(255,255,255,0.06)", padding: "2px 6px", borderRadius: 4 }}>brew install sqlcipher</code>
            </span>
            <button className="fb-nudge-btn" style={{ background: "rgba(232,169,62,0.15)", color: "var(--accent-orange)" }} onClick={() => setSqlcipherMissing(false)}>
              Dismiss
            </button>
          </div>
        )}
        {rbLockWarning && (
          <div className="fb-nudge" style={{ borderColor: "rgba(239,68,68,0.2)", background: "rgba(239,68,68,0.04)" }}>
            <span className="fb-nudge-text">
              <strong>rekordbox is open.</strong> Close it before making changes.
            </span>
            <button className="fb-nudge-btn" style={{ background: "rgba(239,68,68,0.15)", color: "#ef4444" }} onClick={() => setRbLockWarning(false)}>
              Dismiss
            </button>
          </div>
        )}

        {/* ── Single info bar — shows ONE of: update, what's new, or feedback nudge (priority order) ── */}
        <UpdateBanner />
        {!whatsNew && view !== "feedback" && !panelHeroActive && !localStorage.getItem("cadence_fb_nudge_dismissed") && (
          <div className="fb-nudge">
            <span className="fb-nudge-text">
              <strong>Beta feedback?</strong> Share bugs, ideas, or suggestions.
            </span>
            <button className="fb-nudge-btn" onClick={() => setView("feedback")}>Send Feedback</button>
            <button className="fb-nudge-dismiss" onClick={() => { localStorage.setItem("cadence_fb_nudge_dismissed", "1"); setView(view); }} title="Dismiss">×</button>
          </div>
        )}
        {whatsNew && (
          <div className="fb-nudge">
            <span className="fb-nudge-text">
              <strong>New in {typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "this version"}</strong> — {whatsNew[0]?.split("—")[0]?.trim() ?? whatsNew[0]}
            </span>
            <button className="fb-nudge-btn" style={{ background: "rgba(102,86,178,0.15)", color: "#a78bfa" }} onClick={dismissWhatsNew}>Got it</button>
          </div>
        )}

        {/* ── Content routing ── */}
        {isLibraryView ? (
          <div className="content-bleed" key="panel-library">
            <ErrorBoundary name="Library"><LibraryPanel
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
              onEnrichTrack={(track) => { setPendingEnrichTrack(track); setView("stores"); }}
              playlistCount={playlists.filter(p => p.kind === "playlist" && (activeLib === "all" || (activeLib === "rekordbox" ? p.source === "rekordbox" : p.source === "serato"))).length}
              totalLibraryTracks={totalTracks}
              showStats={showStats}
              onCloseStats={() => setShowStats(false)}
              cadencePlaylists={cadencePlaylists}
              onPlaylistsChanged={refreshCadencePlaylists}
              pendingEditPaths={pendingEditPaths}
              onPendingEditConsumed={() => setPendingEditPaths(null)}
              healthReturnView={healthReturnView}
              onReturnToHealth={() => {
                if (healthReturnView) { setView(healthReturnView); setHealthReturnView(null); }
              }}
            /></ErrorBoundary>
          </div>
        ) : view === "library-health" ? (
          <div className="content-bleed" key="panel-library-health">
            <ErrorBoundary name="Health"><LibraryHealth
              counts={healthCounts}
              scan={scanState}
              onStartScan={handleStartScan}
              onNavigate={setView}
            /></ErrorBoundary>
          </div>
        ) : isHealthView ? (
          <div className="content-bleed" key="panel-health">
            <ErrorBoundary name="Health"><HealthPanel
              activeView={view}
              onNavigate={setView}
              counts={healthCounts}
              scan={scanState}
              onStartScan={handleStartScan}
              onRefreshCounts={refreshHealthCounts}
              totalTracks={totalTracks}
              topTracks={topTracks}
              onEditTrackTags={(paths) => {
                setPendingEditPaths(paths);
                setHealthReturnView(view);
                setView("library-all");
              }}
              onEnrichTrack={(track) => {
                setPendingEnrichTrack(track);
                setHealthReturnView(view);
                setView("stores");
              }}
            /></ErrorBoundary>
          </div>
        ) : (
          <div className="content" key={`panel-${view}`}>
            {/* Organize — File Consolidator */}
            {view === "organize" && (
              <ErrorBoundary name="Organize">
                <OrganizePanel onUnknownArtistsFlagged={(n) => setHealthCounts(prev => ({ ...prev, unknownArtists: prev.unknownArtists + n }))} />
              </ErrorBoundary>
            )}

            {/* Library Sync */}
            {view === "sync" && <ErrorBoundary name="Sync"><SyncPanel /></ErrorBoundary>}

            {/* Backups */}
            {view === "backups" && <ErrorBoundary name="Backups"><BackupsPanel /></ErrorBoundary>}

            {/* Music Stores */}
            {view === "stores" && <ErrorBoundary name="Stores"><StoresPanel
              prefillTitle={pendingEnrichTrack?.title}
              prefillArtist={pendingEnrichTrack?.artist}
              prefillFilePath={pendingEnrichTrack?.filePath}
              onPrefillConsumed={() => setPendingEnrichTrack(null)}
              healthReturnView={healthReturnView}
              onReturnToHealth={() => {
                if (healthReturnView) { setView(healthReturnView); setHealthReturnView(null); }
              }}
            /></ErrorBoundary>}

            {/* Prep */}
            {["prep-sets", "prep-suggestions", "prep-setlist"].includes(view) && (
              <ErrorBoundary name="Prep"><PrepPanel /></ErrorBoundary>
            )}

            {/* Account */}
            {view === "account" && (
              auth.status !== "signedIn" && plan === "free" ? (
                <div className="sp-root">
                  <div className="acct-signin-page">
                    {auth.status === "signingIn" ? (
                      <div className="acct-signin-waiting">
                        <div className="acct-signin-spinner" />
                        <div style={{ fontSize: 18, fontWeight: 700, color: "var(--text-1)", marginBottom: 6 }}>Waiting for sign in...</div>
                        <div style={{ fontSize: 13, color: "var(--text-3)", marginBottom: 24, lineHeight: 1.5 }}>Complete sign in in your browser</div>
                        <button className="acct-cancel-btn" onClick={() => authCancelSignIn()}>Cancel</button>
                      </div>
                    ) : (
                      <>
                        <div className="acct-signin-logo">
                          <svg width="48" height="48" viewBox="0 0 20 20" fill="none">
                            <rect x="1" y="4" width="3" height="12" rx="1.5" fill="#E8A93E"/>
                            <rect x="6" y="7" width="3" height="7" rx="1.5" fill="#D85C74"/>
                            <rect x="11" y="2" width="3" height="16" rx="1.5" fill="#C47AAC"/>
                            <rect x="16" y="5" width="3" height="10" rx="1.5" fill="#6656B2"/>
                          </svg>
                        </div>
                        <div style={{ fontSize: 22, fontWeight: 800, color: "var(--text-1)", marginBottom: 8 }}>Sign in to Cadence</div>
                        <div style={{ fontSize: 13, color: "var(--text-3)", marginBottom: 32, lineHeight: 1.5, maxWidth: 280, textAlign: "center" }}>Sync your preferences, unlock features, and manage your subscription</div>
                        <button className="acct-cta-btn" onClick={() => authSignIn()}>
                          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="2" y="4" width="20" height="16" rx="2"/>
                            <path d="M22 4L12 13 2 4"/>
                          </svg>
                          Sign in with Email
                        </button>
                        {/* OAuth divider */}
                        <div style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", maxWidth: 280, margin: "20px 0 16px" }}>
                          <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,0.08)" }} />
                          <span style={{ fontSize: 11, color: "var(--text-3)", whiteSpace: "nowrap" }}>or continue with</span>
                          <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,0.08)" }} />
                        </div>
                        {/* OAuth buttons */}
                        <div style={{ display: "flex", flexDirection: "column", gap: 10, width: "100%", maxWidth: 280 }}>
                          <button className="acct-oauth-btn acct-oauth-google" onClick={() => authSignInWithProvider("google")}>
                            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
                              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                            </svg>
                            Continue with Google
                          </button>
                          <button className="acct-oauth-btn acct-oauth-apple" onClick={() => authSignInWithProvider("apple")}>
                            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                              <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" fill="white"/>
                            </svg>
                            Continue with Apple
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <AccountPanel />
              )
            )}

            {/* Feedback */}
            {view === "feedback" && <ErrorBoundary name="Feedback"><FeedbackPanel initialCategory={feedbackInitCat} /></ErrorBoundary>}
            {view === "community" && <ErrorBoundary name="Community"><CommunityPanel /></ErrorBoundary>}
            {view === "insights" && <ErrorBoundary name="Insights"><InsightsPanel /></ErrorBoundary>}
            {view === "export" && <ErrorBoundary name="Export"><ExportPanel playlists={playlists.map(p => ({ id: p.id, name: p.name, source: p.source, trackCount: p.trackIds.length }))} /></ErrorBoundary>}
            {view === "practice" && <ErrorBoundary name="Practice"><PracticePanel libraryTracks={preloadedTracks?.map(t => ({ title: t.title, artist: t.artist, bpm: t.bpm, key: t.key, genre: t.genre, file_path: t.file_path })) || []} /></ErrorBoundary>}

            {/* Settings */}
            {view === "settings" && (<ErrorBoundary name="Settings">
              <SettingsPanel
                theme={settingsTheme}
                onThemeChange={handleThemeChange}
                defaultSource={settingsSource}
                onDefaultSourceChange={handleDefaultSourceChange}
              />
            </ErrorBoundary>)}
          </div>
        )}

        {/* ── Global status bar — always visible ── */}
        {!isLibraryView && (
          <div className="app-statusbar">
            <span className="app-statusbar-context">
              {isHealthView && scanState.status === "done" && view !== "library-health" ? (
                <>
                  <span style={{ color: "rgba(var(--status-ok-rgb), 0.75)" }}>✓ Analysis complete</span>
                  <div className="app-statusbar-divider"/>
                  <span>{Object.values(healthCounts).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0)} issues found</span>
                </>
              ) : isHealthView && scanState.status === "running" ? (
                <>
                  <span style={{ color: "rgba(232,169,62,0.75)" }}>⟳ Analyzing…</span>
                  <div className="app-statusbar-divider"/>
                  <span>{Math.round(scanState.progress)}%</span>
                </>
              ) : isHealthView ? (
                <span>Library Health</span>
              ) : (
                <span>{VIEW_TITLES[view] || view}</span>
              )}
            </span>
            <div className="app-statusbar-spacer"/>
            <span className="app-statusbar-version" data-selectable>Cadence v{__APP_VERSION__}</span>
          </div>
        )}
      </div>

      {/* ── Playlist create dropdown (rendered outside sidebar to avoid overflow clipping) ── */}
      {plCreateMenu && (
        <div className="nav-pl-create-menu" style={{ position: "fixed", top: plCreateMenu.y, left: plCreateMenu.x, zIndex: 200 }}
          onClick={e => e.stopPropagation()}>
          <button className="nav-pl-create-option" onClick={() => { handleCreatePlaylist(); setPlCreateMenu(null); }}>
            <span className="nav-pl-create-icon">♫</span>New Playlist
          </button>
          <button className="nav-pl-create-option" onClick={() => { setSmartEditor({ id: null, name: "Smart Playlist", rules: [{ field: "bpm", op: "range", value: "120-130" }], matchMode: "all" }); setPlCreateMenu(null); }}>
            <span className="nav-pl-create-icon">⚡</span>New Smart Playlist
          </button>
        </div>
      )}

      {/* ── Playlist sidebar context menu ── */}
      {plCtxMenu && (
        <div className="pl-ctx-menu" style={{ top: plCtxMenu.y, left: plCtxMenu.x }}
          onClick={e => e.stopPropagation()}>
          <div className="pl-ctx-header">{plCtxMenu.node.name}</div>
          {plCtxMenu.node.kind === "playlist" && (
            <button className="pl-ctx-item" onClick={() => {
              setView("library-playlist"); setActivePlaylistId(plCtxMenu.node.id); setPlCtxMenu(null);
            }}>
              Show in Library
            </button>
          )}
          {plCtxMenu.node.kind === "folder" && (
            <>
              <button className="pl-ctx-item" onClick={() => {
                const lib = plCtxMenu.node.source;
                const treeNodes = lib === "rekordbox" ? playlistTree.rekordbox : playlistTree.serato;
                // Find all child folders under this folder
                const toExpand: string[] = [plCtxMenu.node.id];
                const parentStack = [plCtxMenu.node.id];
                for (const n of treeNodes) {
                  if (n.kind === "folder" && n.depth > plCtxMenu.node.depth && n.parent_id && parentStack.includes(n.parent_id)) {
                    toExpand.push(n.id);
                    parentStack.push(n.id);
                  }
                }
                setFolderOpen(prev => {
                  const libState = { ...(prev[lib] || {}) };
                  for (const id of toExpand) libState[id] = true;
                  const next = { ...prev, [lib]: libState };
                  updatePrefs(p => { p.playlistFolderOpen = next; });
                  return next;
                });
                setPlCtxMenu(null);
              }}>
                Expand All
              </button>
              <button className="pl-ctx-item" onClick={() => {
                const lib = plCtxMenu.node.source;
                const treeNodes = lib === "rekordbox" ? playlistTree.rekordbox : playlistTree.serato;
                const toCollapse: string[] = [plCtxMenu.node.id];
                const parentStack = [plCtxMenu.node.id];
                for (const n of treeNodes) {
                  if (n.kind === "folder" && n.depth > plCtxMenu.node.depth && n.parent_id && parentStack.includes(n.parent_id)) {
                    toCollapse.push(n.id);
                    parentStack.push(n.id);
                  }
                }
                setFolderOpen(prev => {
                  const libState = { ...(prev[lib] || {}) };
                  for (const id of toCollapse) libState[id] = false;
                  const next = { ...prev, [lib]: libState };
                  updatePrefs(p => { p.playlistFolderOpen = next; });
                  return next;
                });
                setPlCtxMenu(null);
              }}>
                Collapse All
              </button>
            </>
          )}
          {plCtxMenu.node.kind === "playlist" && plCtxMenu.trackCount > 0 && (
            <>
              <div className="pl-ctx-divider"/>
              <button className="pl-ctx-item" onClick={async () => {
                const { node } = plCtxMenu;
                setPlCtxMenu(null);
                try {
                  const path = await invoke<string>("export_playlist", {
                    source: node.source, playlistId: node.id,
                    playlistName: node.name, format: "m3u",
                  });
                  toast.success(`Exported "${node.name}"`, `Saved as ${path.split("/").pop()}`);
                } catch (e: unknown) {
                  if (!String(e).includes("cancelled")) toast.error("Export failed", String(e));
                }
              }}>
                Export as M3U
              </button>
              <button className="pl-ctx-item" onClick={async () => {
                const { node } = plCtxMenu;
                setPlCtxMenu(null);
                try {
                  const path = await invoke<string>("export_playlist", {
                    source: node.source, playlistId: node.id,
                    playlistName: node.name, format: "csv",
                  });
                  toast.success(`Exported "${node.name}"`, `Saved as ${path.split("/").pop()}`);
                } catch (e: unknown) {
                  if (!String(e).includes("cancelled")) toast.error("Export failed", String(e));
                }
              }}>
                Export as CSV
              </button>
              <button className="pl-ctx-item" onClick={async () => {
                const { node } = plCtxMenu;
                setPlCtxMenu(null);
                try {
                  const pl = playlists.find(p => p.id === node.id);
                  if (!pl || pl.trackIds.length === 0) { toast.error("No tracks to share"); return; }
                  const token = await getAccessToken();
                  if (!token) { toast.error("Sign in to share playlists"); return; }
                  const tracks = pl.trackIds.map(fp => {
                    const t = preloadedTracks?.find(tr => tr.file_path === fp);
                    return t ? { title: t.title, artist: t.artist, bpm: t.bpm, key: t.key, genre: t.genre } : { title: fp.split("/").pop() || "", artist: "" };
                  });
                  const res = await fetch(`${API_BASE}/social/playlists`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                    body: JSON.stringify({ title: node.name, tracks }),
                  });
                  const data = await res.json();
                  if (res.ok && data.url) {
                    navigator.clipboard.writeText(data.url).catch(() => {});
                    toast.success("Playlist shared — link copied!", data.url);
                  } else {
                    toast.error(data.error || "Share failed");
                  }
                } catch (e) {
                  toast.error("Could not share playlist");
                }
              }}>
                Share as Link
              </button>
              <div className="pl-ctx-divider"/>
              <div className="pl-ctx-meta">{plCtxMenu.trackCount} track{plCtxMenu.trackCount !== 1 ? "s" : ""} · {plCtxMenu.node.source === "cadence" ? "Cadence" : plCtxMenu.node.source}</div>
            </>
          )}
          {/* Cadence playlist actions */}
          {plCtxMenu.node.id.startsWith("cd:") && (
            <>
              <div className="pl-ctx-divider"/>
              {plCtxMenu.node.id.startsWith("cd:smart:") && (
                <button className="pl-ctx-item" onClick={() => {
                  const cp = cadencePlaylists.find(p => p.id === plCtxMenu.node.id);
                  if (cp) setSmartEditor({ id: cp.id, name: cp.name, rules: [...cp.smart_rules], matchMode: cp.match_mode });
                  setPlCtxMenu(null);
                }}>
                  Edit Rules
                </button>
              )}
              <button className="pl-ctx-item" onClick={() => {
                setRenamingPlaylistId(plCtxMenu.node.id);
                setRenameValue(plCtxMenu.node.name);
                setPlCtxMenu(null);
              }}>
                Rename
              </button>
              <button className="pl-ctx-item pl-ctx-item-danger" onClick={() => {
                handleDeletePlaylist(plCtxMenu.node.id);
                setPlCtxMenu(null);
              }}>
                Delete Playlist
              </button>
            </>
          )}
        </div>
      )}

      {/* ── Smart Playlist Editor ── */}
      {smartEditor && (
        <div className="smart-editor-overlay" onClick={() => setSmartEditor(null)}>
          <div className="smart-editor" onClick={e => e.stopPropagation()}>
            <div className="smart-editor-title">{smartEditor.id ? "Edit Smart Playlist" : "New Smart Playlist"}</div>
            <div className="smart-editor-field">
              <label>Name</label>
              <input value={smartEditor.name} onChange={e => setSmartEditor(s => s ? { ...s, name: e.target.value } : s)} />
            </div>
            <div className="smart-editor-field">
              <label>Match</label>
              <select value={smartEditor.matchMode} onChange={e => setSmartEditor(s => s ? { ...s, matchMode: e.target.value } : s)}>
                <option value="all">All rules</option>
                <option value="any">Any rule</option>
              </select>
            </div>
            <div className="smart-editor-rules">
              {smartEditor.rules.map((rule, i) => (
                <div key={i} className="smart-editor-rule">
                  <select value={rule.field} onChange={e => {
                    const rules = [...smartEditor.rules];
                    rules[i] = { ...rule, field: e.target.value };
                    setSmartEditor(s => s ? { ...s, rules } : s);
                  }}>
                    <option value="bpm">BPM</option>
                    <option value="key">Key</option>
                    <option value="genre">Genre</option>
                    <option value="artist">Artist</option>
                    <option value="title">Title</option>
                    <option value="album">Album</option>
                    <option value="label">Label</option>
                    <option value="year">Year</option>
                    <option value="rating">Rating</option>
                    <option value="bitrate">Bitrate</option>
                    <option value="comment">Comment</option>
                    <option value="source">Source</option>
                  </select>
                  <select value={rule.op} onChange={e => {
                    const rules = [...smartEditor.rules];
                    rules[i] = { ...rule, op: e.target.value };
                    setSmartEditor(s => s ? { ...s, rules } : s);
                  }}>
                    <option value="contains">contains</option>
                    <option value="eq">equals</option>
                    <option value="gte">≥</option>
                    <option value="lte">≤</option>
                    <option value="range">range</option>
                  </select>
                  <input value={rule.value} placeholder={rule.op === "range" ? "min-max" : "value"} onChange={e => {
                    const rules = [...smartEditor.rules];
                    rules[i] = { ...rule, value: e.target.value };
                    setSmartEditor(s => s ? { ...s, rules } : s);
                  }} />
                  <button className="smart-editor-remove" onClick={() => {
                    const rules = smartEditor.rules.filter((_, j) => j !== i);
                    setSmartEditor(s => s ? { ...s, rules } : s);
                  }}>×</button>
                </div>
              ))}
              <button className="smart-editor-add" onClick={() => {
                setSmartEditor(s => s ? { ...s, rules: [...s.rules, { field: "bpm", op: "range", value: "" }] } : s);
              }}>+ Add Rule</button>
            </div>
            <div className="smart-editor-actions">
              <button className="smart-editor-cancel" onClick={() => setSmartEditor(null)}>Cancel</button>
              <button className="smart-editor-save" onClick={async () => {
                if (!smartEditor.name.trim() || smartEditor.rules.length === 0) return;
                try {
                  if (smartEditor.id) {
                    await invoke("update_smart_playlist_rules", { playlistId: smartEditor.id, rules: smartEditor.rules, matchMode: smartEditor.matchMode });
                    await invoke("rename_cadence_playlist", { playlistId: smartEditor.id, newName: smartEditor.name.trim() });
                  } else {
                    await invoke<CadencePlaylist>("create_smart_playlist", { name: smartEditor.name.trim(), rules: smartEditor.rules, matchMode: smartEditor.matchMode });
                  }
                  refreshCadencePlaylists();
                } catch (e) { if (import.meta.env.DEV) console.error("[playlists] save smart playlist failed:", e); toast.error("Could not save smart playlist"); }
                setSmartEditor(null);
              }}>Save</button>
            </div>
          </div>
        </div>
      )}

      {/* Tooltip overlay — shown on first run after scan completes */}
      {isFirstRun && (
        <TooltipSystem
          topFeatures={topFeatures}
          dismissedIds={dismissedTooltipIds}
          onDone={handleTooltipsDone}
          scanDone={scanState.status === "done"}
          onExpandSection={(name) => {
            setCollapsedSections(prev => {
              if (!prev.has(name)) return prev;
              const next = new Set(prev);
              next.delete(name);
              return next;
            });
          }}
        />
      )}
    </div>
    </TaskCenterProvider>
  );
}
