import { ActiveView, HealthCounts, ScanState, TopTrack } from "../AppShell";
import { camelotColor } from "../camelot";
import "./HealthPanel.css";
import { useRef, useEffect, useState, useCallback, useMemo } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { DuplicateCluster, DuplicateResult, ApplyResult, BucketItem, LastApplyRecord, RemovalToggles, ClusterDecision } from "../lib/duplicates";
import { buildDupCleanupSubstitutes } from "../lib/duplicates";
import TurntableVinyl from "../components/TurntableVinyl";
import UpgradeGate from "../components/UpgradeGate";
import { useToast } from "../components/Toast";
import BatchEnrichUI, { type BatchEnrichHandle } from "../components/BatchEnrichUI";
import SelectAllControl from "../components/SelectAllControl";
import { pruneSelectionToVisible } from "../lib/selection";
import {
  buildQualityHistogram,
  THRESHOLD_STEPS,
  thresholdFromStepIndex,
  stepIndexFromThreshold,
} from "../lib/quality";
import { buildGapFillItems, buildSourceWriteItems } from "../lib/syncConflicts";
import HealthContextMenu from "../components/HealthContextMenu";
import BetaNote from "../components/BetaNote";
import { PermissionPrimer } from "../components/PermissionPrimer";
import { ActivityRunningBanner } from "../components/ActivityRunningBanner";
import { ConfirmCleanupModal, AutoCleanConsentModal, BatchConfirmModal, BatchCompleteModal, ReplaceCompareModal, WalkthroughStep, WalkthroughFinale } from "../components/HealthModals";
import type { PendingBatchAction, BatchCompleteInfo, AudioProbe, ReplaceCandidate, WalkthroughResult } from "../components/HealthModals";
import { VirtualDrillList } from "../components/HealthDrillComponents";
import type { HealthTrack } from "../components/HealthDrillComponents";
import { useTaskCenterAPI } from "../lib/TaskCenterContext";
import { setHeroActive } from "../lib/heroState";
import { applyEnrichmentActivity } from "../lib/enrichment";

/** Convert hex color like "#E8A93E" to "232,169,62" for rgba() usage */
const hexToRgb = (hex: string) => {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `${r},${g},${b}`;
};

/* ── Per-cluster action decisions: types live in lib/duplicates ── */
type DupPhase = "idle" | "scanning" | "review" | "applying" | "done";
type AutoCleanMode = "conservative" | "balanced" | "aggressive";

interface Props {
  activeView:  ActiveView;
  onNavigate:  (v: ActiveView) => void;
  counts:      HealthCounts;
  scan:        ScanState;
  onStartScan: () => void;
  onRefreshCounts?: () => void;
  totalTracks: number;
  topTracks:   TopTrack[];
  onEditTrackTags?: (filePaths: string[]) => void;
  onEnrichTrack?: (track: { title: string; artist: string; filePath: string }) => void;
}


// ── Scan ring SVG ─────────────────────────────────────────────
function ScanRing({ progress }: { progress: number }) {
  const r    = 52;
  const circ = 2 * Math.PI * r;
  const pct  = Math.round(progress);
  const displayDash = (pct / 100) * circ;

  return (
    <svg width="130" height="130" viewBox="0 0 130 130" fill="none">
      {/* Track ring */}
      <circle cx="65" cy="65" r={r} stroke="rgba(255,255,255,0.06)" strokeWidth="5" fill="none"/>
      {/* Progress ring — synced with displayed number */}
      <circle cx="65" cy="65" r={r}
        stroke="url(#scanGrad)" strokeWidth="5" fill="none"
        strokeDasharray={`${displayDash} ${circ - displayDash}`}
        strokeLinecap="round"
        style={{ transform: "rotate(-90deg)", transformOrigin: "50% 50%", transition: "stroke-dasharray 0.3s ease" }}
      />
      {/* Glow on the leading edge */}
      <circle cx="65" cy="65" r={r}
        stroke="url(#scanGrad)" strokeWidth="5" fill="none"
        strokeDasharray={`${displayDash} ${circ - displayDash}`}
        strokeLinecap="round"
        style={{ transform: "rotate(-90deg)", transformOrigin: "50% 50%", transition: "stroke-dasharray 0.3s ease", filter: "blur(4px)", opacity: 0.5 }}
      />
      <defs>
        <linearGradient id="scanGrad" x1="0" y1="0" x2="130" y2="130" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E8A93E"/>
          <stop offset="100%" stopColor="#D85C74"/>
        </linearGradient>
      </defs>
      <text x="65" y="62" textAnchor="middle" dominantBaseline="central" fill="rgba(255,255,255,0.95)"
        style={{ fontSize: 26, fontWeight: 800, fontFamily: "var(--font, 'Plus Jakarta Sans', sans-serif)", letterSpacing: "-0.03em" }}>
        {pct}%
      </text>
      <text x="65" y="82" textAnchor="middle" dominantBaseline="central" fill="rgba(255,255,255,0.35)"
        style={{ fontSize: 12, fontWeight: 600, fontFamily: "var(--font, 'Plus Jakarta Sans', sans-serif)", letterSpacing: "0.06em", textTransform: "uppercase" as const }}>
        complete
      </text>
    </svg>
  );
}

// ── Health score ring (matches Library Health styling) ─────────
function ScoreRing({ score = 0 }: { score?: number }) {
  const size = 140, cx = size / 2, r = 62;
  const c = 2 * Math.PI * r;
  const offset = c - (score / 100) * c;
  const color = score >= 80 ? "var(--status-ok)" : score >= 50 ? "#E8A93E" : score > 25 ? "#fb923c" : "#ef4444";
  const fontSize = score === 100 ? 30 : 36;
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={cx} cy={cx} r={r} fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth="3" />
        <circle cx={cx} cy={cx} r={r} fill="none"
          stroke={color} strokeWidth="3" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={offset}
          transform={`rotate(-90 ${cx} ${cx})`}
          style={{ transition: "stroke-dashoffset 1.2s ease" }}
        />
      </svg>
      <div style={{
        position: "absolute", inset: 0,
        display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
      }}>
        <div style={{ color, lineHeight: 1 }}>
          <span style={{ fontSize, fontWeight: 800, letterSpacing: "-0.03em" }}>{score}</span>
          <span style={{ fontSize: fontSize * 0.4, fontWeight: 700, verticalAlign: "super", marginLeft: 1 }}>%</span>
        </div>
        <span style={{ fontSize: 12, fontWeight: 600, color: "rgba(255,255,255,0.25)", textTransform: "uppercase", letterSpacing: "0.1em", marginTop: 4 }}>Score</span>
      </div>
    </div>
  );
}

// ── Confirmation modal ────────────────────────────────────────
// ── Results-view health cards — deliberate repair order ──
// Order matters: fix broken paths → resolve truth conflicts → fill identity gaps → clean duplicates → upgrade quality → trim stale
const RESULT_CARDS: { view: ActiveView; label: string; key: keyof HealthCounts; color: string; icon: string; action: string; reason: string; resultFn: (n: number) => string }[] = [
  { view: "health-missing-files", label: "Missing Files",    key: "missingFiles",  color: "#ef4444", icon: "⚠", action: "Locate",   reason: "Fix first — nothing works if files can't be found",                       resultFn: (n) => n > 0 ? "Reconnect broken paths" : "All files found" },
  { view: "health-metadata",      label: "Sync Conflicts",   key: "metadata",      color: "#C47AAC", icon: "⇄", action: "Resolve",  reason: "Resolve before editing — Rekordbox and Serato disagree on these",          resultFn: (n) => n > 0 ? "Align your libraries" : "Libraries in sync" },
  { view: "health-missing-tags",  label: "Missing Tags",     key: "missingTags",   color: "#6656B2", icon: "⊘", action: "Fix Tags", reason: "Complete identity so search, sort, and dedup work correctly",                resultFn: (n) => n > 0 ? "Complete your metadata" : "All tagged" },
  { view: "health-duplicates",    label: "Duplicates",       key: "duplicates",    color: "#E8A93E", icon: "⧉", action: "Clean Up", reason: "Safe to clean once identity is solid — reclaim space",                      resultFn: (n) => n > 0 ? "Free up space" : "No duplicates" },
  { view: "health-quality",       label: "Low Quality",      key: "quality",       color: "#D85C74", icon: "▽", action: "Review",   reason: "Upgrade files once the library is clean",                                   resultFn: (n) => n > 0 ? "Upgrade your sound" : "All tracks pass" },
  { view: "health-orphans",       label: "Stale Tracks", key: "orphans",    color: "#00d4ff", icon: "⧖", action: "Review",   reason: "No software plays — normal in large libraries. CDJ/XDJ plays not tracked.",           resultFn: (n) => n > 0 ? "Review unplayed" : "All tracks played" },
];

// HealthTrack type imported from ../components/HealthDrillComponents.tsx

// ── Drilldown cache — persists across navigations within the same session ──
const drilldownCache: Record<string, HealthTrack[]> = {};
function clearDrilldownCache() {
  Object.keys(drilldownCache).forEach(k => delete drilldownCache[k]);
}

// DupClusterList + VirtualDrillList extracted to ../components/HealthDrillComponents.tsx

function HealthDrilldown({ activeView, onBack, onNavigate, onEditTrackTags, onEnrichTrack, onRefreshCounts, totalTracks }: {
  activeView: ActiveView;
  onBack: () => void;
  onNavigate?: (view: ActiveView) => void;
  onEditTrackTags?: (filePaths: string[]) => void;
  onEnrichTrack?: (track: { title: string; artist: string; filePath: string }) => void;
  onRefreshCounts?: () => void;
  totalTracks: number;
}) {
  const toast = useToast();
  const activity = useTaskCenterAPI();
  const analyzeTaskRef = useRef<string | null>(null);
  const [tracks, setTracks] = useState<HealthTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [showSpinner, setShowSpinner] = useState(false);
  const spinnerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sortCol, setSortCol] = useState<"title" | "artist" | "source" | "info">(
    activeView === "health-orphans" ? "info" : "title"
  );
  const [sortAsc, setSortAsc] = useState(true);
  const [userPickedSort, setUserPickedSort] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [tagFilters, setTagFilters] = useState<Set<string>>(new Set());
  const [folderFilter, setFolderFilter] = useState<string>("all");
  // Missing Files folder chips collapse to top-N by count by default to avoid
  // a wall of 18+ chips on libraries with many scattered folders.
  const [folderChipsExpanded, setFolderChipsExpanded] = useState(false);
  const [bitrateTierFilter, setBitrateTierFilter] = useState<number | null>(null);
  const [top5Only, setTop5Only] = useState(false);
  const sessionStartCount = useRef(0);
  const sessionStartCaptured = useRef(false);
  const [qualityThreshold, setQualityThresholdLocal] = useState<number>(() => {
    try {
      const raw = localStorage.getItem("cadence_prefs");
      const v = raw ? JSON.parse(raw).qualityThreshold : undefined;
      return typeof v === "number" && [128, 192, 256, 320].includes(v) ? v : 320;
    } catch {
      return 320;
    }
  });

  // Batch scan state
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<{ found: [string, string][]; unfound: string[]; files_scanned: number } | null>(null);

  // Relocate undo
  const [relocateUndoCount, setRelocateUndoCount] = useState(0);
  const [undoingRelocate, setUndoingRelocate] = useState(false);
  useEffect(() => {
    if (activeView !== "health-missing-files") return;
    invoke<{ entries: unknown[] }>("get_last_relocate_batch").then(r => {
      setRelocateUndoCount(r.entries?.length ?? 0);
    }).catch(() => {});
  }, [activeView, tracks]);

  // Multi-select for batch operations (missing-tags, quality, orphans, missing-files)
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const isMissingTags = activeView === "health-missing-tags";

  // F-2 Layer 3A — cached enrichment counts for the Complete-your-metadata header.
  // null = not yet fetched; populated shape (even all-zero) = honest cold/warm cache state.
  const [cachedCounts, setCachedCounts] = useState<{ matches: number; worthCheck: number; derivatives: number } | null>(null);
  // F-2 Slice 4 — per-track tier so the drilldown can render a confidence chip per row.
  // Slice 5 — top_suggestions per track so the chip tooltip can preview what's being proposed.
  type EnrichTier = "match" | "worth_check" | "derivative" | "none";
  interface EnrichTopSuggestion { field: string; suggested_value: string; confidence: number }
  interface EnrichTierInfo { tier: EnrichTier; conf: number | null; top: EnrichTopSuggestion[] }
  const [enrichmentTiersByPath, setEnrichmentTiersByPath] = useState<Map<string, EnrichTierInfo> | null>(null);
  const [tierFilter, setTierFilter] = useState<EnrichTier | null>(null);
  const [applyingSafe, setApplyingSafe] = useState(false);
  const [applyProgress, setApplyProgress] = useState<{ current: number; total: number } | null>(null);
  // S-5a 5.3 — truthful cancel state for batch analyze. The task stays "running"
  // in the Task Center until Rust returns with cancelled:true; this flag only
  // drives the local Cancel button label ("Cancel" → "Cancelling…").
  const [isCancellingAnalyze, setIsCancellingAnalyze] = useState(false);
  // Sync Conflicts Slice 1 — filter rows by conflict class (gaps vs mismatches).
  const [conflictClassFilter, setConflictClassFilter] = useState<"gap-only" | "has-mismatches" | null>(null);
  const enrichRef = useRef<BatchEnrichHandle>(null);
  const refreshCachedCounts = useCallback(async (pathsOverride?: string[]) => {
    if (!isMissingTags) return;
    const paths = pathsOverride ?? tracks.map(t => t.filePath);
    if (paths.length === 0) {
      setCachedCounts({ matches: 0, worthCheck: 0, derivatives: 0 });
      setEnrichmentTiersByPath(new Map());
      return;
    }
    try {
      const [counts, tiers] = await Promise.all([
        invoke<{ matches: number; worth_check: number; derivatives: number }>(
          "get_cached_enrichment_counts", { filePaths: paths },
        ),
        invoke<Array<{ file_path: string; tier: string; best_confidence: number | null; top_suggestions: EnrichTopSuggestion[] }>>(
          "get_cached_enrichment_tiers", { filePaths: paths },
        ),
      ]);
      setCachedCounts({ matches: counts.matches, worthCheck: counts.worth_check, derivatives: counts.derivatives });
      const m = new Map<string, EnrichTierInfo>();
      for (const t of tiers) {
        const tier = (t.tier === "match" || t.tier === "worth_check" || t.tier === "derivative") ? t.tier : "none";
        m.set(t.file_path, {
          tier: tier as EnrichTier,
          conf: t.best_confidence ?? null,
          top: Array.isArray(t.top_suggestions) ? t.top_suggestions : [],
        });
      }
      setEnrichmentTiersByPath(m);
    } catch {
      setCachedCounts({ matches: 0, worthCheck: 0, derivatives: 0 });
      setEnrichmentTiersByPath(new Map());
    }
  }, [isMissingTags, tracks]);
  useEffect(() => {
    if (isMissingTags && tracks.length > 0) refreshCachedCounts();
    else if (!isMissingTags) { setCachedCounts(null); setEnrichmentTiersByPath(null); setTierFilter(null); }
  }, [isMissingTags, tracks, refreshCachedCounts]);

  // F-2 Slice 6 — Apply every safe-match (tier === "match") track in one sweep.
  // Uses the existing per-track apply path (applyEnrichmentActivity) wrapped
  // in one umbrella Activity task with progress updates.
  const handleApplySafeMatches = useCallback(async () => {
    if (applyingSafe) return;
    if (!isMissingTags || !enrichmentTiersByPath) return;
    // Snapshot the safe-match paths at click time so the iteration is stable
    // even as we remove applied tracks from state.
    const matchPaths: string[] = [];
    for (const t of tracks) {
      if (enrichmentTiersByPath.get(t.filePath)?.tier === "match") {
        matchPaths.push(t.filePath);
      }
    }
    if (matchPaths.length === 0) return;

    const taskId = activity.addTask("tag-write", `Applying ${matchPaths.length} safe match${matchPaths.length === 1 ? "" : "es"}`);
    setApplyingSafe(true);
    setApplyProgress({ current: 0, total: matchPaths.length });
    let applied = 0;
    let failed = 0;
    const appliedPaths: string[] = [];

    try {
      for (let i = 0; i < matchPaths.length; i++) {
        const path = matchPaths[i];
        activity.updateTask(taskId, { progress: Math.round((i / matchPaths.length) * 100), detail: `${i + 1} of ${matchPaths.length}` });
        setApplyProgress({ current: i + 1, total: matchPaths.length });

        let suggestions: Array<{ field: string; suggested_value: string; confidence: number; is_derivative_match: boolean }> = [];
        try {
          const res = await invoke<{ suggestions: Array<{ field: string; suggested_value: string; confidence: number; is_derivative_match: boolean }> }>(
            "get_enrichment_suggestions", { filePath: path }
          );
          suggestions = Array.isArray(res?.suggestions) ? res.suggestions : [];
        } catch {
          failed += 1;
          continue;
        }
        // Skip if any derivative flag slipped in (should not happen for match tier, defensive).
        if (suggestions.some(s => s.is_derivative_match)) { failed += 1; continue; }

        // Build fields record: max-confidence value wins per field.
        const fields: Record<string, string> = {};
        const bestConfPerField: Record<string, number> = {};
        for (const s of suggestions) {
          const v = (s.suggested_value || "").trim();
          if (!v) continue;
          if (!(s.field in bestConfPerField) || s.confidence > bestConfPerField[s.field]) {
            bestConfPerField[s.field] = s.confidence;
            fields[s.field] = v;
          }
        }
        if (Object.keys(fields).length === 0) { failed += 1; continue; }

        const { result, error } = await applyEnrichmentActivity(
          path, fields, "both",
          { addTask: activity.addTask, markCompleted: activity.markCompleted, markFailed: activity.markFailed },
          `Applying safe match — ${path.split("/").pop() || path}`
        );
        const sideError = typeof result?.rekordbox === "string" || typeof result?.serato === "string";
        if (error || !result?.file || sideError) {
          failed += 1;
        } else {
          applied += 1;
          appliedPaths.push(path);
        }
      }

      // Update UI state in one pass after the loop
      if (appliedPaths.length > 0) {
        const appliedSet = new Set(appliedPaths);
        setTracks(prev => prev.filter(t => !appliedSet.has(t.filePath)));
        setSelectedPaths(prev => { const next = new Set(prev); for (const p of appliedPaths) next.delete(p); return next; });
        for (const p of appliedPaths) {
          invoke("clear_health_track_by_path", { filePath: p }).catch(e => { if (import.meta.env.DEV) console.warn("[health] clear_health_track_by_path:", e); });
        }
        if (drilldownCache[activeView]) delete drilldownCache[activeView];
        onRefreshCounts?.();
      }

      if (failed === 0) {
        activity.updateTask(taskId, { progress: 100, detail: `${applied} applied` });
        activity.markCompleted(taskId);
        toast.success(`Applied ${applied} safe match${applied === 1 ? "" : "es"}`, "File tags + rekordbox + Serato updated.");
      } else {
        activity.updateTask(taskId, { detail: `${applied} applied, ${failed} need review` });
        activity.markNeedsReview(taskId, `Review ${failed} failure${failed === 1 ? "" : "s"}`, "health-missing-tags", failed);
        toast.info(`Applied ${applied}, ${failed} failed`, "Failures stay in the list for manual review.");
      }
    } catch (e) {
      activity.markFailed(taskId, e instanceof Error ? e.message : String(e));
      toast.error("Apply safe matches failed", e instanceof Error ? e.message : String(e));
    } finally {
      setApplyingSafe(false);
      setApplyProgress(null);
    }
  }, [applyingSafe, isMissingTags, enrichmentTiersByPath, tracks, activity, activeView, toast, onRefreshCounts]);

  const hasMultiSelect = ["health-missing-tags", "health-quality", "health-orphans", "health-missing-files", "health-metadata"].includes(activeView);
  const toggleSelectPath = useCallback((fp: string) => {
    setSelectedPaths(prev => {
      const next = new Set(prev);
      if (next.has(fp)) next.delete(fp); else next.add(fp);
      return next;
    });
  }, []);
  const toggleSelectAll = useCallback((filteredTracks: HealthTrack[]) => {
    setSelectedPaths(prev => {
      const allPaths = filteredTracks.map(t => t.filePath);
      const allSelected = allPaths.every(p => prev.has(p));
      return allSelected ? new Set() : new Set(allPaths);
    });
  }, []);

  // Batch enrichment is now in <BatchEnrichUI /> component

  // ── Batch actions for multi-select drilldowns ───────────────

  const [batchRemoving, setBatchRemoving] = useState(false);
  const [pendingBatchAction, setPendingBatchAction] = useState<PendingBatchAction | null>(null);

  // Build track preview list for confirmation modals (first 6 selected tracks)
  const buildPreviews = useCallback((paths: Set<string>) => {
    return tracks
      .filter(t => paths.has(t.filePath))
      .slice(0, 6)
      .map(t => ({ title: t.title, artist: t.artist, source: t.source }));
  }, [tracks]);
  const [batchRelocating, setBatchRelocating] = useState(false);
  const [batchComplete, setBatchComplete] = useState<BatchCompleteInfo | null>(null);
  const [analysisProgress, setAnalysisProgress] = useState<{ current: number; total: number; track: string } | null>(null);
  const [relocatePreview, setRelocatePreview] = useState<{ relocations: [string, string][]; commonPrefix: string; newFolder: string; shortPrefix: boolean } | null>(null);
  // Folder-move detection for Missing Files
  const [folderGroups, setFolderGroups] = useState<{ old_prefix: string; track_count: number }[]>([]);

  // Mirrors Rust `RemovalResult` (src-tauri/src/lib.rs).
  // We only read the mixed-result fields so we can map full/partial/failed accurately.
  interface RemovalResult {
    serato_db_removed?: number;
    rekordbox_removed?: number;
    files_trashed?: string[];
    files_trash_failed?: string[];
    errors?: string[];
    cross_ref_warnings?: string[];
    serato_crates_modified?: string[];
  }

  const handleBatchRemove = useCallback(async (target: "rekordbox" | "serato" | "both") => {
    if (selectedPaths.size === 0) return;
    setBatchRemoving(true);
    const paths = [...selectedPaths];
    const targetLabel = target === "both" ? "rekordbox + Serato" : target;
    const taskId = activity.addTask(
      "bulk-remove",
      `Removing ${paths.length} track${paths.length === 1 ? "" : "s"} from ${targetLabel}`,
    );
    let rbResult: RemovalResult | null = null;
    let srResult: RemovalResult | null = null;
    try {
      if (target === "rekordbox" || target === "both") {
        activity.updateTask(taskId, { progress: 10, detail: `Removing from rekordbox` });
        rbResult = await invoke<RemovalResult>("remove_rekordbox_track_refs", { paths });
      }
      if (target === "serato" || target === "both") {
        activity.updateTask(taskId, { progress: 55, detail: `Removing from Serato` });
        srResult = await invoke<RemovalResult>("remove_serato_track_refs", { paths });
      }
      // Remove from UI
      const removedSet = new Set(paths);
      setTracks(prev => prev.filter(t => !removedSet.has(t.filePath)));
      setSelectedPaths(new Set());
      for (const p of paths) {
        invoke("clear_health_track_by_path", { filePath: p }).catch(e => { if (import.meta.env.DEV) console.warn("[health] clear_health_track_by_path:", e); });
      }

      // Aggregate mixed-result fields — partial success must route to needs-review,
      // not be masked as a clean completion.
      const errors = [...(rbResult?.errors ?? []), ...(srResult?.errors ?? [])];
      const crossRefWarnings = [...(rbResult?.cross_ref_warnings ?? []), ...(srResult?.cross_ref_warnings ?? [])];
      const trashFailed = [...(rbResult?.files_trash_failed ?? []), ...(srResult?.files_trash_failed ?? [])];
      const warningCount = errors.length + crossRefWarnings.length + trashFailed.length;

      const remaining = tracks.length - paths.length;
      const breakdown: BatchCompleteInfo["breakdown"] = [];
      if (target === "rekordbox" || target === "both") breakdown.push({ label: "Removed from rekordbox", value: `${paths.length} refs`, badge: "rb" });
      if (target === "serato" || target === "both") breakdown.push({ label: "Removed from Serato", value: `${paths.length} refs`, badge: "sr" });

      const detailParts: string[] = [];
      if (errors.length > 0) detailParts.push(`${errors.length} error${errors.length === 1 ? "" : "s"}`);
      if (crossRefWarnings.length > 0) detailParts.push(`${crossRefWarnings.length} cross-ref${crossRefWarnings.length === 1 ? "" : "s"}`);
      if (trashFailed.length > 0) detailParts.push(`${trashFailed.length} trash failure${trashFailed.length === 1 ? "" : "s"}`);
      const warnDetail = detailParts.join(" · ");

      setBatchComplete({
        action: "removed",
        count: paths.length,
        breakdown,
        warnings: warningCount > 0 ? warningCount : undefined,
        detail: warningCount > 0 ? warnDetail : undefined,
        remaining: remaining > 0 ? remaining : undefined,
      });
      if (drilldownCache[activeView]) delete drilldownCache[activeView];
      onRefreshCounts?.();

      if (warningCount > 0) {
        activity.updateTask(taskId, { detail: `Removed ${paths.length} · ${warnDetail}` });
        activity.markNeedsReview(
          taskId,
          `Review ${warningCount} batch-remove warning${warningCount === 1 ? "" : "s"}`,
          activeView,
          warningCount,
        );
      } else {
        activity.updateTask(taskId, { detail: `Removed ${paths.length} from ${targetLabel}` });
        activity.markCompleted(taskId);
      }
    } catch (e) {
      activity.markFailed(taskId, e instanceof Error ? e.message : String(e));
      toast.error("Batch remove failed", e instanceof Error ? e.message : String(e));
    }
    setBatchRemoving(false);
  }, [selectedPaths, activeView, tracks, toast, onRefreshCounts]);

  const handleBatchFlag = useCallback(async () => {
    if (selectedPaths.size === 0) return;
    const paths = [...selectedPaths];
    try {
      await invoke("batch_flag_tracks", { paths, flagValue: true });
      // Store flagged tracks before removing from main list
      const flaggedSet = new Set(paths);
      const newlyFlagged = tracks.filter(t => flaggedSet.has(t.filePath));
      setFlaggedTracks(prev => [...prev, ...newlyFlagged]);
      setTracks(prev => prev.filter(t => !flaggedSet.has(t.filePath)));
      setSelectedPaths(new Set());
      if (drilldownCache[activeView]) delete drilldownCache[activeView];
      setFlaggedPaths(prev => {
        const next = new Set(prev);
        for (const p of paths) next.add(p);
        return next;
      });
      const remaining = tracks.length - paths.length;
      setBatchComplete({ action: "dismissed", count: paths.length, remaining: remaining > 0 ? remaining : undefined });
      onRefreshCounts?.();
    } catch (e) {
      toast.error("Batch flag failed", e instanceof Error ? e.message : String(e));
    }
  }, [selectedPaths, activeView, tracks, toast, onRefreshCounts]);

  // Step 1: pick folder + compute preview
  const handleBatchRelocate = useCallback(async () => {
    if (selectedPaths.size === 0) return;
    try {
      const newFolder = await invoke<string | null>("pick_directory");
      if (!newFolder) return;

      const selectedTracks = tracks.filter(t => selectedPaths.has(t.filePath));
      const oldPaths = selectedTracks.map(t => t.filePath);

      // Find common directory prefix
      const parts = oldPaths.map(p => p.split("/"));
      let commonPrefix = "";
      if (parts.length > 0) {
        const first = parts[0];
        for (let i = 0; i < first.length; i++) {
          if (parts.every(pp => pp[i] === first[i])) {
            commonPrefix += first[i] + "/";
          } else break;
        }
      }
      if (commonPrefix && !commonPrefix.endsWith("/")) {
        commonPrefix = commonPrefix.substring(0, commonPrefix.lastIndexOf("/") + 1);
      }

      const relocations: [string, string][] = oldPaths.map(old => {
        const relative = commonPrefix ? old.substring(commonPrefix.length) : old.split("/").pop() || old;
        const newPath = `${newFolder.replace(/\/$/, "")}/${relative}`;
        return [old, newPath];
      });

      const prefixSegments = commonPrefix.split("/").filter(Boolean).length;
      setRelocatePreview({ relocations, commonPrefix, newFolder, shortPrefix: prefixSegments < 3 });
    } catch (e) {
      toast.error("Failed to prepare relocate", e instanceof Error ? e.message : String(e));
    }
  }, [selectedPaths, tracks, toast]);

  // Step 2: execute after user confirms preview
  const executeRelocate = useCallback(async () => {
    if (!relocatePreview) return;
    const preview = relocatePreview; // capture before dismiss
    setBatchRelocating(true);
    const n = preview.relocations.length;
    const taskId = activity.addTask("relocate", `Relocating ${n} missing file${n === 1 ? "" : "s"}`);
    setRelocatePreview(null); // dismiss overlay immediately — task tracked in Activity
    try {
      const result = await invoke<{ rbUpdated: number; srUpdated: number; skipped?: number; errors: string[] }>(
        "batch_relocate_tracks", { relocations: preview.relocations }
      );

      const relocated = new Set(preview.relocations.map(([old]) => old));
      setTracks(prev => prev.filter(t => !relocated.has(t.filePath)));
      setSelectedPaths(new Set());
      setScanResult(null); // Clear stale scan results so counts refresh

      const actual = preview.relocations.length - (result.skipped || 0);
      const warnings = result.errors.length + (result.skipped || 0);
      const remaining = tracks.length - relocated.size;
      const breakdown: BatchCompleteInfo["breakdown"] = [];
      if (result.rbUpdated > 0) breakdown.push({ label: "rekordbox paths updated", value: String(result.rbUpdated), badge: "rb" });
      if (result.srUpdated > 0) breakdown.push({ label: "Serato paths updated", value: String(result.srUpdated), badge: "sr" });
      if (result.skipped) breakdown.push({ label: "Skipped (file missing)", value: String(result.skipped), badge: "skip" });
      setBatchComplete({
        action: "relocated", count: actual, breakdown,
        remaining: remaining > 0 ? remaining : undefined,
        warnings: warnings > 0 ? warnings : undefined,
        detail: result.errors.length > 0 ? result.errors[0] : undefined,
      });
      if (drilldownCache[activeView]) delete drilldownCache[activeView];
      onRefreshCounts?.();
      const summary = `Updated ${result.rbUpdated} rekordbox, ${result.srUpdated} Serato${result.skipped ? `, skipped ${result.skipped}` : ""}`;
      activity.updateTask(taskId, { detail: summary });
      if (warnings > 0) activity.markNeedsReview(taskId, `Review ${warnings} relocate warning${warnings === 1 ? "" : "s"}`, activeView, warnings);
      else activity.markCompleted(taskId);
    } catch (e) {
      activity.markFailed(taskId, e instanceof Error ? e.message : String(e));
      toast.error("Batch relocate failed", e instanceof Error ? e.message : String(e));
    }
    setBatchRelocating(false);
  }, [relocatePreview, activeView, tracks, toast, onRefreshCounts]);

  // Sync Conflicts detailed data (both rb and sr values) — declared here so batch handler can reference it
  interface SyncConflictDetail {
    file_path: string;
    title: string;
    artist: string;
    source: string;
    conflicts: { field: string; rb_value: string; sr_value: string }[];
  }
  const [syncDetails, setSyncDetails] = useState<Map<string, SyncConflictDetail>>(new Map());
  // Load detailed sync conflict data when viewing metadata issues
  useEffect(() => {
    if (activeView !== "health-metadata") return;
    invoke<SyncConflictDetail[]>("get_sync_conflicts_detailed")
      .then(details => {
        const map = new Map<string, SyncConflictDetail>();
        for (const d of details) {
          map.set(d.file_path.replace(/\\/g, "/").toLowerCase(), d);
        }
        setSyncDetails(map);
      })
      .catch(() => {}); // best-effort
  }, [activeView]);

  const [batchResolving, setBatchResolving] = useState(false);
  const [applyingGapFill, setApplyingGapFill] = useState(false);

  const handleBatchResolveConflicts = useCallback(async (useSource: "rekordbox" | "serato") => {
    if (selectedPaths.size === 0) return;
    setBatchResolving(true);
    const selectedTracks = tracks.filter(t => selectedPaths.has(t.filePath));

    // Trust fix: helper guarantees use_value is never empty after trim.
    // Closes the silent-overwrite footgun the inline path used to have
    // (an empty source-side would otherwise nuke the real value on the
    // target side via the unguarded Rust write path).
    const { items, skippedTracks, skippedConflicts } = buildSourceWriteItems(
      selectedTracks, syncDetails, useSource,
    );

    const sourceLabel = useSource === "rekordbox" ? "rekordbox" : "Serato";
    const targetLib = useSource === "rekordbox" ? "Serato" : "rekordbox";

    if (items.length === 0) {
      // Every selected track had the source side empty for every field.
      // Don't dispatch — there's nothing to write.
      const msg = skippedConflicts > 0
        ? `Every selected track had ${sourceLabel} empty for the field — nothing to copy.`
        : "No conflicts found for selected tracks.";
      toast.info("Nothing to resolve", msg);
      setBatchResolving(false);
      return;
    }

    const taskTitle = skippedConflicts > 0
      ? `Resolving ${items.length} sync conflict${items.length === 1 ? "" : "s"} — writing to ${targetLib} (skipping ${skippedConflicts} where ${sourceLabel} was empty)`
      : `Resolving ${items.length} sync conflict${items.length === 1 ? "" : "s"} — writing to ${targetLib}`;
    const taskId = activity.addTask("sync-resolve", taskTitle);
    try {
      activity.updateTask(taskId, { progress: 20, detail: `Using ${sourceLabel} as source` });
      const result = await invoke<{ resolved: number; errors: string[] }>(
        "batch_resolve_sync_conflicts", { items }
      );

      // Compose suffix used in toast / Activity detail when items were skipped.
      const skipSuffix = skippedConflicts > 0
        ? ` · skipped ${skippedConflicts} where ${sourceLabel} was empty`
        : "";

      if (result.resolved > 0 && result.errors.length === 0) {
        // All dispatched items resolved. Tracks where every conflict was
        // skipped stay in the list (they couldn't be acted on with this
        // source). Tracks that produced ≥1 item are removed.
        const resolvedTrackPaths = new Set(items.map(i => i.file_path));
        const removedTracks = selectedTracks.filter(t => resolvedTrackPaths.has(t.filePath));
        setTracks(prev => prev.filter(t => !resolvedTrackPaths.has(t.filePath)));
        setSyncDetails(prev => {
          const next = new Map(prev);
          for (const t of removedTracks) {
            next.delete(t.filePath.replace(/\\/g, "/").toLowerCase());
          }
          return next;
        });
        setSelectedPaths(new Set());
        const remaining = tracks.length - removedTracks.length;
        setBatchComplete({
          action: "resolved", count: result.resolved,
          breakdown: [
            { label: `${targetLib} updated to match ${sourceLabel}`, value: `${result.resolved} field${result.resolved !== 1 ? "s" : ""}`, badge: useSource === "rekordbox" ? "rb" : "sr" },
          ],
          remaining: remaining > 0 ? remaining : undefined,
        });
        onRefreshCounts?.();
        activity.updateTask(taskId, { detail: `${targetLib} updated to match ${sourceLabel} — ${result.resolved} field${result.resolved !== 1 ? "s" : ""}${skipSuffix}` });
        if (skippedTracks > 0) {
          activity.markNeedsReview(
            taskId,
            `Review ${skippedTracks} track${skippedTracks === 1 ? "" : "s"} where ${sourceLabel} was empty for every field`,
            activeView,
            skippedTracks,
          );
        } else {
          activity.markCompleted(taskId);
        }
      } else if (result.resolved > 0 && result.errors.length > 0) {
        // Partial success — keep all in UI so user can see what failed
        toast.info(
          `Resolved ${result.resolved} but ${result.errors.length} failed${skipSuffix}`,
          `${result.errors[0]}. Conflicts kept in list — re-check before dismissing.`,
        );
        activity.updateTask(taskId, { detail: `${result.resolved} resolved, ${result.errors.length} failed${skipSuffix}` });
        activity.markNeedsReview(
          taskId,
          `Review ${result.errors.length} sync-resolve failure${result.errors.length === 1 ? "" : "s"}`,
          activeView,
          result.errors.length,
        );
      } else {
        // Nothing resolved — show clear error, keep everything in UI
        const errText = result.errors.length > 0 ? result.errors[0] : `Target "${targetLib}" did not accept the write.`;
        toast.error("Could not resolve conflicts", errText);
        activity.markFailed(taskId, errText);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      activity.markFailed(taskId, msg);
      toast.error("Batch resolve failed", msg);
    }
    setBatchResolving(false);
  }, [selectedPaths, tracks, syncDetails, activity, activeView, toast, onRefreshCounts]);

  // Flag for replacement (Low Quality + Stale Tracks)
  const [flaggedPaths, setFlaggedPaths] = useState<Set<string>>(new Set());
  // Tracks that were flagged/dismissed — kept for "Show Flagged" toggle
  const [flaggedTracks, setFlaggedTracks] = useState<HealthTrack[]>([]);
  const [showFlagged, setShowFlagged] = useState(false);
  // Scan for missing file on disk
  const [scanResults, setScanResults] = useState<{ track: HealthTrack; paths: string[]; x: number; y: number } | null>(null);
  const [primerOpen, setPrimerOpen] = useState(false);
  const primerResolveRef = useRef<((granted: boolean) => void) | null>(null);

  const showPermissionPrimer = useCallback((): Promise<boolean> => {
    return new Promise((resolve) => {
      primerResolveRef.current = resolve;
      setPrimerOpen(true);
    });
  }, []);

  const handleScanForFile = useCallback(async (track: HealthTrack, e: React.MouseEvent) => {
    // localStorage (not sessionStorage) — see comment in Onboarding step 8.
    // TCC grants persist across restarts; this flag should too.
    if (localStorage.getItem("cadence_fs_primed") !== "true") {
      const granted = await showPermissionPrimer();
      if (!granted) return;
      localStorage.setItem("cadence_fs_primed", "true");
    }
    const filename = track.filePath.split("/").pop() || "";
    if (!filename) { toast.error("No filename to search"); return; }
    try {
      // Use stored search roots from prefs, or fall back to common macOS music locations
      const prefs = JSON.parse(localStorage.getItem("cadence_prefs") || "{}");
      let searchRoots: string[] = Array.isArray(prefs.scanSearchRoots) && prefs.scanSearchRoots.length > 0
        ? prefs.scanSearchRoots
        : [];
      if (searchRoots.length === 0) {
        // Infer home dir from the track's own path (e.g. /Users/dj/Music/... → /Users/dj)
        const parts = track.filePath.split("/");
        const homeDir = parts.length >= 3 && parts[1] === "Users" ? `/${parts[1]}/${parts[2]}` : "";
        searchRoots = homeDir
          ? [`${homeDir}/Music`, `${homeDir}/Downloads`, "/Volumes"]
          : ["/Users", "/Volumes"];
      }
      const paths = await invoke<string[]>("scan_for_file", { filename, searchRoots });
      if (paths.length === 0) {
        toast.info("Not found on disk", `"${filename}" was not found in common locations.`);
      } else {
        setScanResults({ track, paths, x: e.clientX, y: e.clientY });
      }
    } catch (err) {
      toast.error("Scan failed", err instanceof Error ? err.message : String(err));
    }
  }, [toast, showPermissionPrimer]);

  const handleScanRelocate = useCallback(async (oldPath: string, newPath: string) => {
    const fname = oldPath.split("/").pop() || oldPath;
    const taskId = activity.addTask("relocate", `Relocating "${fname}"`);
    try {
      const result = await invoke<{ rekordboxUpdated: boolean; seratoUpdated: boolean; errors: string[] }>(
        "relocate_track", { oldPath, newPath }
      );
      if (result.errors.length > 0) {
        toast.info("Relocated with warnings", result.errors[0]);
        activity.updateTask(taskId, { detail: result.errors[0] });
        activity.markNeedsReview(taskId, `Review warning`, activeView, result.errors.length);
      } else {
        toast.success("File found and relocated");
        activity.markCompleted(taskId);
      }
      setTracks(prev => prev.filter(t => t.filePath !== oldPath));
      invoke("clear_health_track_by_path", { filePath: oldPath }).catch(e => { if (import.meta.env.DEV) console.warn("[health] clear_health_track_by_path:", e); });
      if (drilldownCache[activeView]) delete drilldownCache[activeView];
      onRefreshCounts?.();
    } catch (err) {
      activity.markFailed(taskId, err instanceof Error ? err.message : String(err));
      toast.error("Relocate failed", err instanceof Error ? err.message : String(err));
    }
    setScanResults(null);
  }, [activeView, toast, onRefreshCounts]);

  const handleFlagTrack = useCallback(async (track: HealthTrack) => {
    try {
      const nowFlagged = await invoke<boolean>("toggle_health_track_flag", { filePath: track.filePath });
      if (nowFlagged) {
        // Store flagged track before removing from main list
        setFlaggedTracks(prev => [...prev, track]);
        setTracks(prev => prev.filter(t => t.filePath !== track.filePath));
        setSelectedPaths(prev => { const next = new Set(prev); next.delete(track.filePath); return next; });
        if (drilldownCache[activeView]) delete drilldownCache[activeView];
        toast.success("Dismissed", track.title || "Track");
      } else {
        // Unflagged — move back to main list, remove from flagged list
        setFlaggedTracks(prev => prev.filter(t => t.filePath !== track.filePath));
        if (!tracks.some(t => t.filePath === track.filePath)) {
          setTracks(prev => [...prev, track]);
        }
        if (drilldownCache[activeView]) delete drilldownCache[activeView];
        toast.success("Restored", track.title || "Track");
      }
      setFlaggedPaths(prev => {
        const next = new Set(prev);
        if (nowFlagged) next.add(track.filePath); else next.delete(track.filePath);
        return next;
      });
      onRefreshCounts?.();
    } catch {} // best-effort
  }, [activeView, tracks, toast, onRefreshCounts]);

  // ── Right-click context menu for Health drilldown rows ──────
  const [drillCtx, setDrillCtx] = useState<{ x: number; y: number; track: HealthTrack } | null>(null);

  const handleDrillContextMenu = useCallback((track: HealthTrack, e: React.MouseEvent) => {
    setDrillCtx({ x: e.clientX, y: e.clientY, track });
  }, []);

  // Track removal from drilldown — available for missing-files, quality, orphans
  const canRemove = ["health-missing-files", "health-quality", "health-orphans"].includes(activeView);
  const canEnrich = activeView === "health-missing-tags" || activeView === "health-quality";

  // Relocate handler for missing files
  const handleRelocateTrack = useCallback(async (track: HealthTrack) => {
    // Open native file picker first — cancel here is not a remediation task
    const newPath = await invoke<string | null>("pick_library_file").catch(() => null);
    if (!newPath) return; // User cancelled
    const taskId = activity.addTask("relocate", `Relocating "${track.title || track.filePath.split("/").pop() || "track"}"`);
    try {
      const result = await invoke<{ rekordboxUpdated: boolean; seratoUpdated: boolean; errors: string[] }>(
        "relocate_track", { oldPath: track.filePath, newPath }
      );
      if (result.errors.length > 0) {
        toast.info( "Relocated with warnings", result.errors.join(", "));
        activity.updateTask(taskId, { detail: result.errors[0] });
        activity.markNeedsReview(taskId, `Review ${result.errors.length} warning${result.errors.length === 1 ? "" : "s"}`, activeView, result.errors.length);
      } else {
        toast.success( "Track relocated");
        activity.markCompleted(taskId);
      }
      // Remove from local list + durable cache (path is now valid — issue resolved)
      setTracks(prev => prev.filter(t => t.filePath !== track.filePath));
      invoke("clear_health_track_by_path", { filePath: track.filePath }).catch(e => { if (import.meta.env.DEV) console.warn("[health] clear_health_track_by_path:", e); });
      if (drilldownCache[activeView]) delete drilldownCache[activeView];
      onRefreshCounts?.();
    } catch (e) {
      activity.markFailed(taskId, e instanceof Error ? e.message : String(e));
      toast.error( "Failed to relocate", e instanceof Error ? e.message : String(e));
    }
  }, [activeView, toast, onRefreshCounts]);

  // Replace file flow for Low Quality — split into: pick → probe both files → compare modal → apply.
  // The trust moment lives in the modal; this handler only opens it.
  const [replaceCandidate, setReplaceCandidate] = useState<ReplaceCandidate | null>(null);
  const [replaceApplying, setReplaceApplying] = useState(false);

  // Walkthrough — guided session over a selected priority queue.
  interface WalkthroughEntry { track: HealthTrack; probe: AudioProbe | null }
  interface WalkthroughState { entries: WalkthroughEntry[]; index: number; results: WalkthroughResult[] }
  const [walkthrough, setWalkthrough] = useState<WalkthroughState | null>(null);
  const [walkthroughStarting, setWalkthroughStarting] = useState(false);
  // Walkthrough finale is a success moment — suppress the feedback nudge.
  useEffect(() => {
    const finaleActive = !!walkthrough && walkthrough.index >= walkthrough.entries.length;
    setHeroActive("walkthrough-finale", finaleActive);
    return () => setHeroActive("walkthrough-finale", false);
  }, [walkthrough]);

  const handleReplaceTrack = useCallback(async (track: HealthTrack) => {
    try {
      const newPath = await invoke<string | null>("pick_library_file");
      if (!newPath) return;
      if (newPath === track.filePath) {
        toast.info("Same file", "The selected file is the same as the current one.");
        return;
      }
      const [current, candidate] = await Promise.all([
        invoke<AudioProbe>("probe_audio_file", { filePath: track.filePath }).catch(() => null),
        invoke<AudioProbe>("probe_audio_file", { filePath: newPath }).catch(() => null),
      ]);
      setReplaceCandidate({
        trackTitle: track.title,
        trackArtist: track.artist,
        oldPath: track.filePath,
        newPath,
        current,
        candidate,
      });
    } catch (e) {
      toast.error("Could not prepare replacement", e instanceof Error ? e.message : String(e));
    }
  }, [toast]);

  const confirmReplaceTrack = useCallback(async () => {
    if (!replaceCandidate) return;
    const { oldPath, newPath, trackTitle, current, candidate } = replaceCandidate;
    setReplaceApplying(true);
    // C-1: Quality Coach Replace is a destructive corrective action (Rust
    // trashes original + updates RB/SR refs); user must see it in Activity.
    // R-1 split-aware: this handler lifts intact into a future QualityCoach
    // module; the addTask wrap is part of its contract and moves with it.
    const taskId = activity.addTask("replace", "Replace low-quality track");
    activity.updateTask(taskId, { detail: "Checking replacement and updating library references…" });
    try {
      const result = await invoke<{ oldTrashed: boolean; rbUpdated: number; srUpdated: number; errors: string[] }>(
        "replace_audio_file", { oldPath, newPath }
      );
      const errCount = result.errors.length;
      let toastDetail = result.oldTrashed ? "Original moved to Trash" : "Library references updated";
      if (current && candidate) {
        const before = current.isLossless ? "Lossless" : `${current.bitrateKbps} kbps`;
        const after = candidate.isLossless ? "Lossless" : `${candidate.bitrateKbps} kbps`;
        toastDetail = `${before} → ${after}`;
      }
      if (errCount > 0) {
        activity.updateTask(taskId, {
          detail: `Replacement finished with ${errCount} warning${errCount === 1 ? "" : "s"}. Review before moving on.`,
        });
        activity.markNeedsReview(
          taskId,
          `Review ${errCount} replace warning${errCount === 1 ? "" : "s"}`,
          "health-quality",
          errCount,
        );
        toast.info("Replaced with warnings", result.errors[0]);
      } else {
        activity.updateTask(taskId, { detail: "Replacement complete. Library references updated." });
        activity.markCompleted(taskId);
        toast.success(trackTitle ? `Replaced ${trackTitle}` : "Track replaced", toastDetail);
      }
      setTracks(prev => prev.filter(t => t.filePath !== oldPath));
      invoke("clear_health_track_by_path", { filePath: oldPath }).catch(e => { if (import.meta.env.DEV) console.warn("[health] clear_health_track_by_path:", e); });
      if (drilldownCache[activeView]) delete drilldownCache[activeView];
      onRefreshCounts?.();
      // If walking through a selection, record the delta and advance.
      setWalkthrough(prev => {
        if (!prev) return prev;
        const cur = prev.entries[prev.index];
        if (!cur || cur.track.filePath !== oldPath) return prev;
        return {
          ...prev,
          index: prev.index + 1,
          results: [...prev.results, {
            path: oldPath,
            outcome: "replaced",
            oldBitrateKbps: current?.bitrateKbps,
            newBitrateKbps: candidate?.bitrateKbps,
            oldLossless: current?.isLossless,
            newLossless: candidate?.isLossless,
          }],
        };
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      activity.markFailed(taskId, msg);
      toast.error("Replace failed", msg);
    } finally {
      setReplaceApplying(false);
      setReplaceCandidate(null);
    }
  }, [replaceCandidate, activeView, toast, onRefreshCounts, activity]);

  // Walkthrough handlers are declared after priorityByPath (below) to avoid TDZ.

  const handleEnrichTrack = useCallback((track: HealthTrack) => {
    if (activeView === "health-missing-tags") {
      // Use cleaned title if available (derived from filename), otherwise raw title
      const title = track.cleanedTitle || track.title.trim();
      const artist = track.artist.trim();
      if (onEnrichTrack && (title || artist)) {
        onEnrichTrack({ title, artist, filePath: track.filePath });
      } else if (onEnrichTrack) {
        // Even with no title/artist, route to stores — fingerprinting can identify
        onEnrichTrack({ title: "", artist: "", filePath: track.filePath });
      } else if (onEditTrackTags) {
        onEditTrackTags([track.filePath]);
      }
    } else if (activeView === "health-quality") {
      // For low quality: navigate to Stores with track identity pre-filled for HQ search
      if (onEnrichTrack) {
        onEnrichTrack({ title: track.title.trim(), artist: track.artist.trim(), filePath: track.filePath });
      } else if (onNavigate) {
        onNavigate("stores" as ActiveView);
      }
    }
  }, [activeView, onNavigate, onEditTrackTags, onEnrichTrack]);

  const handleResolveConflict = useCallback(async (filePath: string, field: string, useValue: string, target: string) => {
    const fileLabel = filePath.split("/").pop() || filePath;
    const taskId = activity.addTask("sync-resolve", `Resolving ${field} → ${target}: ${fileLabel}`);
    try {
      const result = await invoke<{ ok: boolean; errors: string[] }>(
        "resolve_sync_conflict", { filePath, field, useValue, target }
      );
      if (!result.ok || result.errors.length > 0) {
        // Write didn't fully succeed — keep conflict visible
        const errMsg = result.errors.length > 0 ? result.errors[0] : `Target "${target}" did not accept the write.`;
        activity.updateTask(taskId, { detail: errMsg });
        activity.markNeedsReview(taskId, `Review conflict: ${field} → ${target}`, "health-metadata", 1);
        toast.error("Could not resolve conflict", errMsg);
        return;
      }
      activity.markCompleted(taskId);
      onRefreshCounts?.();
      toast.success("Conflict resolved");
      // Only remove from UI on confirmed success
      setSyncDetails(prev => {
        const next = new Map(prev);
        const key = filePath.replace(/\\/g, "/").toLowerCase();
        const detail = next.get(key);
        if (detail) {
          const remaining = detail.conflicts.filter(c => c.field !== field);
          if (remaining.length === 0) {
            next.delete(key);
            setTracks(prev => prev.filter(t => t.filePath.replace(/\\/g, "/").toLowerCase() !== key));
          } else {
            next.set(key, { ...detail, conflicts: remaining });
          }
        }
        return next;
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      activity.markFailed(taskId, msg);
      toast.error("Failed to resolve", msg);
    }
  }, [toast, activity, onRefreshCounts]);
  // Remove menu state — shows per-library choice, then confirmation
  const [removeMenu, setRemoveMenu] = useState<{ track: HealthTrack; x: number; y: number; confirmTarget?: "rekordbox" | "serato" | "both" } | null>(null);

  const handleRemoveTrack = useCallback((track: HealthTrack, e?: React.MouseEvent) => {
    // Show source-aware remove menu at click position
    const x = e ? e.clientX : 200;
    const y = e ? e.clientY : 200;
    setRemoveMenu({ track, x, y });
  }, []);

  const executeRemove = useCallback(async (track: HealthTrack, target: "rekordbox" | "serato" | "both", confirmed?: boolean) => {
    // Two-step: first call sets confirmTarget, second call (confirmed=true) executes
    if (!confirmed) {
      setRemoveMenu(prev => prev ? { ...prev, confirmTarget: target } : null);
      return;
    }
    const path = track.filePath;
    try {
      // Single-track remove has no "kept" concept — pass substitutes: undefined
      // so the Rust IPC preserves its bare-DELETE behavior (C-3 contract).
      if (target === "rekordbox" || target === "both") {
        await invoke("remove_rekordbox_track_refs", { paths: [path], substitutes: undefined });
      }
      if (target === "serato" || target === "both") {
        await invoke("remove_serato_track_refs", { paths: [path], substitutes: undefined });
      }
      setTracks(prev => prev.filter(t => t.filePath !== path));
      // Clear from durable analysis cache
      invoke("clear_health_track_by_path", { filePath: path }).catch(e => { if (import.meta.env.DEV) console.warn("[health] clear_health_track_by_path:", e); });
      if (drilldownCache[activeView]) delete drilldownCache[activeView];
      onRefreshCounts?.();
    } catch (e) {
      toast.error( "Failed to remove track", e instanceof Error ? e.message : String(e));
    }
    setRemoveMenu(null);
  }, [activeView, toast, onRefreshCounts]);

  const config: Record<string, { command: string; title: string; icon: string; color: string; emptyTitle?: string; emptyMsg: string; description: string }> = {
    "health-quality":      { command: "get_low_quality_tracks",  title: "Low Quality",              icon: "\u25BD", color: "var(--accent-pink)", emptyTitle: "Sound quality is solid", emptyMsg: "Every track in your library meets your quality threshold. Your audience hears what you intended.", description: "Tracks with bitrate below your quality threshold. Lossless formats are excluded." },
    "health-missing-tags": { command: "get_missing_tags_tracks", title: "Complete your metadata",                 icon: "\u2298", color: "var(--accent-purple)", emptyTitle: "Metadata is complete", emptyMsg: "Every track has title, artist, genre, BPM, and key. Search, sort, and smart playlists will work reliably.", description: "Tracks missing essential metadata fields like artist, title, genre, BPM, or key." },
    "health-missing-files":{ command: "get_missing_files_tracks",title: "Missing Files",            icon: "\u26A0", color: "#ef4444", emptyTitle: "All files accounted for", emptyMsg: "Every track in your library points to a real file on disk. Nothing is broken or missing.", description: "Tracks whose audio files can't be found. Search your drives, reconnect moved files, or clean up dead references." },
    "health-orphans":      { command: "get_stale_tracks",        title: "Stale Tracks",     icon: "\u29D6", color: "#00d4ff", emptyTitle: "All tracks have software plays", emptyMsg: "Every track in your library has been played at least once in rekordbox or Serato, or was added recently.", description: "Tracks with zero rekordbox or Serato software plays after 30+ days. CDJ/XDJ hardware plays are not tracked. A large number here is normal — most DJs have a deep collection." },
    "health-metadata":     { command: "get_metadata_issues",     title: "Sync Conflicts",           icon: "\u21C4", color: "var(--accent-orchid)", emptyTitle: "Libraries are in sync", emptyMsg: "Rekordbox and Serato agree on all metadata. You can switch between apps without surprises.", description: "Tracks where rekordbox and Serato have different metadata values." },
  };

  const cfg = config[activeView];

  useEffect(() => {
    if (!cfg) return;
    // Reset flagged state on view change
    setFlaggedTracks([]);
    setShowFlagged(false);
    setFolderFilter("all");
    setBitrateTierFilter(null);
    setUserPickedSort(false);
    setTop5Only(false);
    setTierFilter(null);
    setConflictClassFilter(null);
    sessionStartCount.current = 0;
    sessionStartCaptured.current = false;
    // Use cache if available
    if (drilldownCache[activeView]) {
      setTracks(drilldownCache[activeView]);
      setLoading(false);
      setShowSpinner(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setShowSpinner(false);
    setError(null);

    // Defer spinner — only show after 150ms so cached/fast responses skip it
    if (spinnerTimer.current) clearTimeout(spinnerTimer.current);
    spinnerTimer.current = setTimeout(() => { if (!cancelled) setShowSpinner(true); }, 150);

    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Request timed out — try again")), 30000)
    );

    // Missing Files uses enhanced command with folder-move detection
    const loadPromise = activeView === "health-missing-files"
      ? invoke<{ tracks: HealthTrack[]; folder_groups: { old_prefix: string; track_count: number }[] } | null>("get_missing_files_with_groups")
          .then(r => { setFolderGroups(r?.folder_groups ?? []); return r?.tracks ?? []; })
      : invoke<HealthTrack[] | null>(cfg.command).then(r => r ?? []);

    Promise.race([loadPromise, timeout])
      .then((result) => {
        if (!cancelled) {
          // Defensive: any unexpected null/non-array response renders as empty
          // rather than crashing downstream useMemos that iterate `tracks`.
          const safeResult = Array.isArray(result) ? result : [];
          drilldownCache[activeView] = safeResult;
          setTracks(safeResult);
          setLoading(false);
          setShowSpinner(false);
          if (spinnerTimer.current) clearTimeout(spinnerTimer.current);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(String(err));
          setLoading(false);
          setShowSpinner(false);
          if (spinnerTimer.current) clearTimeout(spinnerTimer.current);
        }
      });

    return () => {
      cancelled = true;
      if (spinnerTimer.current) clearTimeout(spinnerTimer.current);
    };
  }, [activeView, cfg?.command]);

  // Per-field counts for missing tags filter
  const fieldCounts = useMemo(() => {
    const m: Record<string, number> = {};
    if (activeView === "health-missing-tags") {
      tracks.forEach(t => t.missingFields.forEach(f => { m[f] = (m[f] || 0) + 1; }));
    }
    return m;
  }, [tracks, activeView]);

  // Bitrate distribution for quality view
  const bitrateDistribution = useMemo(() => {
    if (activeView !== "health-quality") return null;
    const m: Record<number, number> = {};
    tracks.forEach(t => { if (t.bitrate) { m[t.bitrate] = (m[t.bitrate] || 0) + 1; } });
    return Object.entries(m).sort(([a], [b]) => Number(a) - Number(b))
      .map(([br, count]) => ({ bitrate: Number(br), count }));
  }, [tracks, activeView]);

  // Capture initial count on view entry so "Handled N" can track session progress.
  useEffect(() => {
    if (activeView !== "health-quality") return;
    if (!sessionStartCaptured.current && tracks.length > 0) {
      sessionStartCount.current = tracks.length;
      sessionStartCaptured.current = true;
    }
  }, [activeView, tracks.length]);

  // Top genre signal for stat header — most-represented non-blank genre.
  const topGenre = useMemo(() => {
    if (activeView !== "health-quality") return null;
    const counts = new Map<string, number>();
    tracks.forEach(t => {
      const g = (t.genre || "").trim();
      if (!g) return;
      counts.set(g, (counts.get(g) ?? 0) + 1);
    });
    if (counts.size === 0) return null;
    let best = "";
    let bestN = 0;
    counts.forEach((n, g) => { if (n > bestN) { bestN = n; best = g; } });
    return bestN >= 2 ? best : null;
  }, [activeView, tracks]);

  // Sync Conflicts — classify each track as "gap-only" (every conflict is
  // one side empty, the other filled) vs "has-mismatches" (at least one
  // conflict is a real value disagreement). Strict empty-after-trim rule
  // so placeholder values like "Unknown" or "0" count as mismatches, not
  // gaps. Lets the UI say "N fillable · M judgment calls" without claiming
  // a real disagreement is trivially resolvable.
  type ConflictClass = "gap-only" | "has-mismatches" | "none";
  const conflictClassByPath = useMemo<Map<string, ConflictClass> | null>(() => {
    if (activeView !== "health-metadata") return null;
    const map = new Map<string, ConflictClass>();
    tracks.forEach(t => {
      const key = t.filePath.replace(/\\/g, "/").toLowerCase();
      const detail = syncDetails.get(key);
      if (!detail || detail.conflicts.length === 0) {
        map.set(t.filePath, "none");
        return;
      }
      const allGaps = detail.conflicts.every(c => {
        const rb = (c.rb_value ?? "").trim();
        const sr = (c.sr_value ?? "").trim();
        return (rb === "" && sr !== "") || (rb !== "" && sr === "");
      });
      map.set(t.filePath, allGaps ? "gap-only" : "has-mismatches");
    });
    return map;
  }, [activeView, tracks, syncDetails]);

  // Missing Files Slice 1 — lift the aggregate scan report (N found · M unfound)
  // into per-row chips. Empty map when no scan result exists (pre-scan or
  // dismissed) so chips vanish automatically on dismiss.
  type ScanOutcome = { kind: "found"; newPath: string } | { kind: "unfound" };
  const scanOutcomeByPath = useMemo<Map<string, ScanOutcome> | null>(() => {
    if (activeView !== "health-missing-files" || !scanResult) return null;
    const m = new Map<string, ScanOutcome>();
    for (const [oldPath, newPath] of scanResult.found) {
      m.set(oldPath, { kind: "found", newPath });
    }
    for (const p of scanResult.unfound) {
      m.set(p, { kind: "unfound" });
    }
    return m;
  }, [activeView, scanResult]);

  const conflictClassCounts = useMemo(() => {
    if (!conflictClassByPath) return { fillable: 0, mismatches: 0 };
    let fillable = 0, mismatches = 0;
    conflictClassByPath.forEach(v => {
      if (v === "gap-only") fillable += 1;
      else if (v === "has-mismatches") mismatches += 1;
    });
    return { fillable, mismatches };
  }, [conflictClassByPath]);

  // Sync Conflicts Slice 2 — one-click safe gap-fill action. Builds per-conflict
  // items via the pure helper (which enforces the empty-string-write
  // invariant), then submits through the existing batch_resolve_sync_conflicts
  // IPC. No new Rust path; the safety belt is the helper's "use_value never
  // empty after trim" pinned by tests/syncConflicts.test.ts.
  const handleApplySafeGapFills = useCallback(async () => {
    if (applyingGapFill || activeView !== "health-metadata") return;
    if (!conflictClassByPath) return;
    const gapOnlyTracks = tracks.filter(t => conflictClassByPath.get(t.filePath) === "gap-only");
    if (gapOnlyTracks.length === 0) return;
    const items = buildGapFillItems(gapOnlyTracks, syncDetails);
    if (items.length === 0) return;

    const trackCount = gapOnlyTracks.length;
    const taskId = activity.addTask(
      "sync-resolve",
      `Filling ${items.length} gap${items.length === 1 ? "" : "s"} across ${trackCount} track${trackCount === 1 ? "" : "s"}`,
    );
    setApplyingGapFill(true);
    try {
      activity.updateTask(taskId, { progress: 20, detail: "Writing the non-empty side to the empty side per conflict" });
      const result = await invoke<{ resolved: number; rb_resolved?: number; serato_resolved?: number; errors: string[] }>(
        "batch_resolve_sync_conflicts", { items }
      );

      if (result.resolved > 0 && result.errors.length === 0) {
        const resolvedSet = new Set(gapOnlyTracks.map(t => t.filePath));
        setTracks(prev => prev.filter(t => !resolvedSet.has(t.filePath)));
        setSyncDetails(prev => {
          const next = new Map(prev);
          for (const t of gapOnlyTracks) next.delete(t.filePath.replace(/\\/g, "/").toLowerCase());
          return next;
        });
        if (conflictClassFilter === "gap-only") setConflictClassFilter(null);
        if (drilldownCache[activeView]) delete drilldownCache[activeView];
        onRefreshCounts?.();
        const rbN = result.rb_resolved ?? 0;
        const srN = result.serato_resolved ?? 0;
        activity.updateTask(taskId, { detail: `Filled ${result.resolved} gap${result.resolved === 1 ? "" : "s"} — rekordbox ${rbN}, Serato ${srN}` });
        activity.markCompleted(taskId);
        toast.success(
          `Filled ${result.resolved} safe gap${result.resolved === 1 ? "" : "s"}`,
          `Wrote the non-empty side to fill ${trackCount} track${trackCount === 1 ? "" : "s"}.`,
        );
      } else if (result.resolved > 0 && result.errors.length > 0) {
        activity.updateTask(taskId, { detail: `${result.resolved} filled, ${result.errors.length} failed` });
        activity.markNeedsReview(
          taskId,
          `Review ${result.errors.length} gap-fill failure${result.errors.length === 1 ? "" : "s"}`,
          activeView,
          result.errors.length,
        );
        toast.info(
          `Filled ${result.resolved} but ${result.errors.length} failed`,
          `${result.errors[0]}. Tracks kept in list — re-check before dismissing.`,
        );
      } else {
        const errText = result.errors.length > 0 ? result.errors[0] : "No gaps were filled.";
        activity.markFailed(taskId, errText);
        toast.error("Could not fill gaps", errText);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      activity.markFailed(taskId, msg);
      toast.error("Apply safe gap-fills failed", msg);
    } finally {
      setApplyingGapFill(false);
    }
  }, [applyingGapFill, activeView, conflictClassByPath, conflictClassFilter, tracks, syncDetails, activity, toast, onRefreshCounts]);

  // Quality Coach priority ranking — score = bitrate_gap × play-count boost.
  // Tracks with the widest gap from the threshold, weighted by what the DJ actually plays.
  const priorityByPath = useMemo(() => {
    if (activeView !== "health-quality") return null;
    const scores = new Map<string, number>();
    tracks.forEach(t => {
      const br = t.bitrate ?? 0;
      const gap = Math.max(0, qualityThreshold - br);
      const pc = t.playCount ?? 0;
      scores.set(t.filePath, gap * (1 + Math.log2(1 + pc)));
    });
    const ranks = new Map<string, number>();
    [...scores.entries()]
      .sort((a, b) => b[1] - a[1])
      .forEach(([path], i) => ranks.set(path, i + 1));
    return { scores, ranks };
  }, [activeView, tracks, qualityThreshold]);

  // Walkthrough handlers — declared here to follow priorityByPath (TDZ-safe).
  const startWalkthrough = useCallback(async () => {
    if (selectedPaths.size === 0 || walkthroughStarting) return;
    const selectedTracks = tracks.filter(t => selectedPaths.has(t.filePath));
    if (selectedTracks.length === 0) return;
    const ranks = priorityByPath?.ranks;
    const ordered = ranks
      ? [...selectedTracks].sort((a, b) =>
          (ranks.get(a.filePath) ?? 9999) - (ranks.get(b.filePath) ?? 9999))
      : selectedTracks;
    setWalkthroughStarting(true);
    try {
      const probes = await Promise.all(
        ordered.map(t =>
          invoke<AudioProbe>("probe_audio_file", { filePath: t.filePath }).catch(() => null))
      );
      const entries: WalkthroughEntry[] = ordered.map((track, i) => ({ track, probe: probes[i] }));
      setWalkthrough({ entries, index: 0, results: [] });
      setSelectedPaths(new Set());
    } finally {
      setWalkthroughStarting(false);
    }
  }, [selectedPaths, tracks, priorityByPath, walkthroughStarting]);

  const walkthroughSkip = useCallback(() => {
    setWalkthrough(prev => {
      if (!prev) return prev;
      const cur = prev.entries[prev.index];
      if (!cur) return prev;
      return {
        ...prev,
        index: prev.index + 1,
        results: [...prev.results, { path: cur.track.filePath, outcome: "skipped" }],
      };
    });
  }, []);

  const walkthroughExit = useCallback(() => {
    setWalkthrough(null);
  }, []);

  const walkthroughPickReplacement = useCallback(() => {
    if (!walkthrough) return;
    const cur = walkthrough.entries[walkthrough.index];
    if (!cur) return;
    handleReplaceTrack(cur.track);
  }, [walkthrough, handleReplaceTrack]);

  // Source counts
  const sourceCounts = useMemo(() => {
    const m: Record<string, number> = {};
    tracks.forEach(t => { m[t.source] = (m[t.source] || 0) + 1; });
    return m;
  }, [tracks]);

  // Whether flagged toggle is relevant for this view
  const hasFlaggedToggle = activeView === "health-quality" || activeView === "health-orphans";

  // Filter + sort
  const filtered = useMemo(() => {
    let list = showFlagged && hasFlaggedToggle ? [...tracks, ...flaggedTracks] : tracks;
    // Source filter
    if (sourceFilter !== "all") {
      list = list.filter(t => t.source === sourceFilter);
    }
    // Tag field filter (missing tags view)
    if (tagFilters.size > 0 && activeView === "health-missing-tags") {
      list = list.filter(t => t.missingFields.some(f => tagFilters.has(f)));
    }
    // Folder filter (missing files view)
    if (folderFilter !== "all" && activeView === "health-missing-files") {
      list = list.filter(t => t.filePath.startsWith(folderFilter));
    }
    // Bitrate tier filter (quality view — click a histogram segment to focus that tier)
    if (bitrateTierFilter !== null && activeView === "health-quality") {
      list = list.filter(t => t.bitrate === bitrateTierFilter);
    }
    // Top 5 only (quality view — focus mode for a single-night session)
    if (top5Only && activeView === "health-quality" && priorityByPath) {
      list = list.filter(t => (priorityByPath.ranks.get(t.filePath) ?? 9999) <= 5);
    }
    // Enrichment tier filter (Missing Tags — narrow to one confidence bucket)
    if (tierFilter && activeView === "health-missing-tags" && enrichmentTiersByPath) {
      list = list.filter(t => (enrichmentTiersByPath.get(t.filePath)?.tier ?? "none") === tierFilter);
    }
    // Conflict class filter (Sync Conflicts — narrow to gaps or mismatches)
    if (conflictClassFilter && activeView === "health-metadata" && conflictClassByPath) {
      list = list.filter(t => conflictClassByPath.get(t.filePath) === conflictClassFilter);
    }
    // Search
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(t =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.filePath.toLowerCase().includes(q)
      );
    }
    // Quality Coach default: rank by priority score until the user explicitly picks a column.
    if (activeView === "health-quality" && !userPickedSort && priorityByPath) {
      const scores = priorityByPath.scores;
      return [...list].sort((a, b) =>
        (scores.get(b.filePath) ?? 0) - (scores.get(a.filePath) ?? 0)
      );
    }
    // Schwartzian transform: extract sort key once per track to avoid
    // repeated localeCompare/parseFloat inside O(n log n) comparisons.
    const isNumeric = sortCol === "info" && activeView === "health-quality";
    const keyed = list.map((t, i) => {
      let key: string | number;
      if (sortCol === "title") key = t.title;
      else if (sortCol === "artist") key = t.artist;
      else if (sortCol === "source") key = t.source;
      else if (sortCol === "info") {
        if (activeView === "health-quality") key = t.bitrate || 0;
        else if (activeView === "health-orphans") key = t.dateAdded || "9999";
        else key = (t.missingFields || []).join(",");
      } else key = "";
      return { key, i };
    });
    if (isNumeric) {
      keyed.sort((a, b) => {
        const cmp = (a.key as number) - (b.key as number);
        return sortAsc ? cmp : -cmp;
      });
    } else {
      // Pre-lowercase for fast comparison instead of localeCompare
      const lower = keyed.map(k => ({ ...k, lk: (k.key as string).toLowerCase() }));
      lower.sort((a, b) => {
        const cmp = a.lk < b.lk ? -1 : a.lk > b.lk ? 1 : 0;
        return sortAsc ? cmp : -cmp;
      });
      return lower.map(k => list[k.i]);
    }
    return keyed.map(k => list[k.i]);
  }, [tracks, search, sortCol, sortAsc, activeView, sourceFilter, tagFilters, folderFilter, bitrateTierFilter, userPickedSort, priorityByPath, top5Only, tierFilter, enrichmentTiersByPath, conflictClassFilter, conflictClassByPath]);

  // Flow Slice 1B — when the visible (filtered) set changes, drop any
  // selected paths that are no longer visible. Prevents hidden-but-selected
  // items from lingering invisibly when the user changes filters. The pure
  // helper returns the same Set reference if nothing was pruned, so this
  // effect cannot loop on its own setState.
  useEffect(() => {
    if (!hasMultiSelect) return;
    const visiblePaths = filtered.map(t => t.filePath);
    setSelectedPaths(prev => pruneSelectionToVisible(prev, visiblePaths));
  }, [filtered, hasMultiSelect]);

  // Memoized count of selected items currently visible — drives the
  // SelectAllControl indeterminate state and the batch-bar count language.
  const selectedInFilteredCount = useMemo(
    () => filtered.reduce((n, t) => (selectedPaths.has(t.filePath) ? n + 1 : n), 0),
    [filtered, selectedPaths],
  );

  const handleSort = (col: typeof sortCol) => {
    setUserPickedSort(true);
    if (sortCol === col) setSortAsc(p => !p);
    else { setSortCol(col); setSortAsc(true); }
  };

  const handleThresholdChange = useCallback((next: number) => {
    setQualityThresholdLocal(next);
    try {
      const raw = localStorage.getItem("cadence_prefs");
      const stored = raw ? JSON.parse(raw) : {};
      stored.qualityThreshold = next;
      localStorage.setItem("cadence_prefs", JSON.stringify(stored));
    } catch { /* ignore */ }
    invoke("set_quality_threshold", { threshold: next }).catch(() => { /* best-effort */ });
    delete drilldownCache["health-quality"];
    setLoading(true);
    setError(null);
    invoke<HealthTrack[]>("get_low_quality_tracks")
      .then(r => { drilldownCache["health-quality"] = r; setTracks(r); setLoading(false); })
      .catch(e => { setError(String(e)); setLoading(false); });
    onRefreshCounts?.();
  }, [onRefreshCounts]);

  if (!cfg) return null;

  const sourceLabel = (s: string) =>
    s === "rekordbox" ? "RB" : s === "serato" ? "SR" : s === "orphan" ? "File" : s;

  return (
    <div className="hp-drill-view" style={{ "--drill-color": cfg.color, "--drill-color-rgb": hexToRgb(cfg.color) } as React.CSSProperties}>
      {/* Drilldown header — back + icon + count anchor + secondary hint.
          The drilldown's name is already shown by the top toolbar; the inner
          h2 was redundant. Description is folded into the same header as a
          quiet hint instead of a separate full-width row. */}
      <div className="hp-drill-header">
        <button className="hp-drill-back" onClick={onBack} aria-label="Back to health overview">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 3 L5 8 L10 13"/>
          </svg>
        </button>
        <span className="hp-drill-icon" style={{ color: cfg.color }}>{cfg.icon}</span>
        <div className="hp-drill-title-block">
          {!loading && !error && tracks.length > 0 && (
            <span className="hp-drill-count">
              {`${filtered.length}${search ? ` / ${tracks.length}` : ""} track${filtered.length !== 1 ? "s" : ""}`}
            </span>
          )}
          {!loading && !error && tracks.length > 0 && !isMissingTags && (
            <span className="hp-drill-hint">{cfg.description}</span>
          )}
        </div>
        {!loading && !error && tracks.length > 0 && (
          <input
            className="hp-drill-search"
            type="text"
            placeholder="Search tracks..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        )}
      </div>

      {/* Missing Tags — identity-match stat block + why band + persistent enrich CTA */}
      {isMissingTags && !loading && !error && tracks.length > 0 && (() => {
        const totalBucketed = cachedCounts
          ? cachedCounts.matches + cachedCounts.worthCheck + cachedCounts.derivatives
          : 0;
        const isCold = cachedCounts !== null && totalBucketed === 0;
        const trackWord = (n: number) => `${n} track${n !== 1 ? "s" : ""}`;
        return (
          <div className="hp-mt-header">
            <div className="hp-mt-stats">
              <span className="hp-mt-stat">
                <span className="hp-mt-stat-num">{tracks.length}</span>
                <span className="hp-mt-stat-label">incomplete</span>
              </span>
              {cachedCounts && cachedCounts.matches > 0 && (
                <span className="hp-mt-stat hp-mt-stat--match">
                  <span className="hp-mt-stat-num">{cachedCounts.matches}</span>
                  <span className="hp-mt-stat-label">likely safe</span>
                </span>
              )}
              {cachedCounts && cachedCounts.worthCheck > 0 && (
                <span className="hp-mt-stat hp-mt-stat--review">
                  <span className="hp-mt-stat-num">{cachedCounts.worthCheck}</span>
                  <span className="hp-mt-stat-label">worth a check</span>
                </span>
              )}
              {cachedCounts && cachedCounts.derivatives > 0 && (
                <span className="hp-mt-stat hp-mt-stat--derivative">
                  <span className="hp-mt-stat-num">{cachedCounts.derivatives}</span>
                  <span className="hp-mt-stat-label">alt versions</span>
                </span>
              )}
            </div>
            {(fieldCounts["bpm"] !== undefined || fieldCounts["key"] !== undefined || fieldCounts["genre"] !== undefined) && (
              <div className="hp-mt-why-card" role="note" aria-label="Why missing metadata matters">
                {fieldCounts["bpm"] !== undefined && (
                  <div className="hp-mt-why-row">
                    <span className="hp-mt-why-icon" aria-hidden="true">◷</span>
                    <span className="hp-mt-why-text"><strong>Missing BPM</strong> — sync-lock and tempo-matching won't work.</span>
                  </div>
                )}
                {fieldCounts["key"] !== undefined && (
                  <div className="hp-mt-why-row">
                    <span className="hp-mt-why-icon" aria-hidden="true">◎</span>
                    <span className="hp-mt-why-text"><strong>Missing Key</strong> — Camelot wheel and harmonic mixing stop working.</span>
                  </div>
                )}
                {fieldCounts["genre"] !== undefined && (
                  <div className="hp-mt-why-row">
                    <span className="hp-mt-why-icon" aria-hidden="true">◈</span>
                    <span className="hp-mt-why-text"><strong>Missing Genre</strong> — smart playlists won't sort correctly.</span>
                  </div>
                )}
              </div>
            )}
            <div className="hp-mt-cta-zone">
              <UpgradeGate feature="automatedMetadataLookup" plan="pro" mode="inline">
                {isCold && (
                  <button
                    className="hp-mt-find-btn"
                    onClick={() => enrichRef.current?.scanTracks(new Set(tracks.map(t => t.filePath)))}
                  >
                    {tracks.length === 1 ? "Find a match for 1 track" : `Find matches for ${trackWord(tracks.length)}`}
                  </button>
                )}
                <BatchEnrichUI
                  ref={enrichRef}
                  tracks={tracks}
                  selectedPaths={selectedPaths}
                  toast={toast}
                  hideIdleHint={isCold}
                  onScanCompleted={() => { refreshCachedCounts(); }}
                  onSearchInStores={onEnrichTrack ? (t) => onEnrichTrack({ title: t.title, artist: t.artist, filePath: t.filePath }) : undefined}
                  onTracksEnriched={(paths) => {
                    const enrichedSet = new Set(paths);
                    setTracks(prev => prev.filter(t => !enrichedSet.has(t.filePath)));
                    setSelectedPaths(prev => { const next = new Set(prev); for (const p of paths) next.delete(p); return next; });
                    for (const p of paths) invoke("clear_health_track_by_path", { filePath: p }).catch(e => { if (import.meta.env.DEV) console.warn("[health] clear_health_track_by_path:", e); });
                    if (drilldownCache[activeView]) delete drilldownCache[activeView];
                    const remaining = tracks.length - paths.length;
                    setBatchComplete({
                      action: "enriched", count: paths.length,
                      breakdown: [{ label: "Missing tags filled", value: `${paths.length} track${paths.length !== 1 ? "s" : ""}`, badge: "tag" }],
                      remaining: remaining > 0 ? remaining : undefined,
                    });
                    onRefreshCounts?.();
                    // cached counts auto-refresh via tracks-change useEffect
                  }}
                />
              </UpgradeGate>
            </div>
          </div>
        );
      })()}

      {/* Trust labels — kept only for surfaces with active safety guidance.
          Missing Files used to render a BetaNote here, but it duplicated
          cfg.description in the consolidated header. */}
      {activeView === "health-metadata" && !loading && !error && tracks.length > 0 && (
        <BetaNote>Conflict resolution writes to both rekordbox and Serato databases. Create a backup first.</BetaNote>
      )}
      {activeView === "health-quality" && !loading && !error && tracks.length > 0 && (() => {
        const total = Math.max(totalTracks, tracks.length);
        const pctHigh = total > 0 ? Math.max(0, Math.min(100, ((total - tracks.length) / total) * 100)) : 0;
        const pctLabel = pctHigh.toFixed(1);
        const handled = Math.max(0, sessionStartCount.current - tracks.length);
        const histogram = buildQualityHistogram(
          bitrateDistribution ?? [],
          total,
          qualityThreshold,
        );
        const histogramTotal = histogram.reduce((n, b) => n + b.count, 0);
        const sliderIndex = stepIndexFromThreshold(qualityThreshold);
        const sliderMax = THRESHOLD_STEPS.length - 1;
        return (
          <div className="hp-quality-header">
            <div className="hp-quality-header-row">
              <div className="hp-quality-stat">
                <span className="hp-quality-stat-num">{tracks.length.toLocaleString()}</span>
                <span className="hp-quality-stat-text">
                  below {qualityThreshold} kbps · {pctLabel}% of your library is high quality
                  {topGenre ? <> · mostly <span className="hp-quality-stat-accent">{topGenre}</span></> : null}
                </span>
              </div>
              {handled > 0 && (
                <span className="hp-quality-handled" title="Tracks you've handled in this session">
                  <span className="hp-quality-handled-check" aria-hidden="true">✓</span>
                  Handled {handled}
                </span>
              )}
            </div>
            <div className="hp-quality-coach-histo" role="group" aria-label="Library quality distribution and threshold">
              <div className="hp-quality-coach-histo-bar" aria-hidden="true">
                {histogram.map(bucket => {
                  const flexBasis = histogramTotal > 0 ? bucket.count / histogramTotal : 0;
                  const isActiveFilter = bucket.filterBitrate !== null && bitrateTierFilter === bucket.filterBitrate;
                  const isDimmed = bitrateTierFilter !== null && !isActiveFilter && bucket.filterBitrate !== null;
                  const isClickable = bucket.filterBitrate !== null && bucket.count > 0;
                  const segClass =
                    "hp-quality-coach-histo-seg" +
                    ` hp-quality-coach-histo-seg--${bucket.severity}` +
                    (bucket.belowThreshold ? "" : " hp-quality-coach-histo-seg--above") +
                    (isActiveFilter ? " hp-quality-coach-histo-seg--active" : "") +
                    (isDimmed ? " hp-quality-coach-histo-seg--dim" : "") +
                    (bucket.count === 0 ? " hp-quality-coach-histo-seg--empty" : "");
                  const tooltip = bucket.key === "high"
                    ? `${bucket.count.toLocaleString()} high-quality track${bucket.count === 1 ? "" : "s"} (above ${qualityThreshold} kbps)`
                    : `${bucket.label} kbps tier — ${bucket.count.toLocaleString()} flagged track${bucket.count === 1 ? "" : "s"}${isClickable ? ". Click to focus." : "."}`;
                  return (
                    <button
                      key={bucket.key}
                      type="button"
                      className={segClass}
                      style={{ flexGrow: Math.max(flexBasis, bucket.count > 0 ? 0.06 : 0.04) }}
                      onClick={() => {
                        if (!isClickable || bucket.filterBitrate === null) return;
                        setBitrateTierFilter(prev => prev === bucket.filterBitrate ? null : bucket.filterBitrate);
                      }}
                      disabled={!isClickable}
                      aria-pressed={isActiveFilter}
                      title={tooltip}
                    >
                      <span className="hp-quality-coach-histo-seg-label">{bucket.label}</span>
                      <span className="hp-quality-coach-histo-seg-count">{bucket.count.toLocaleString()}</span>
                    </button>
                  );
                })}
              </div>
              <div className="hp-quality-coach-slider-row">
                <span className="hp-quality-coach-slider-label">Quality threshold</span>
                <input
                  type="range"
                  className="hp-quality-coach-slider"
                  min={0}
                  max={sliderMax}
                  step={1}
                  value={sliderIndex}
                  onChange={(e) => {
                    const next = thresholdFromStepIndex(Number(e.target.value));
                    if (next !== qualityThreshold) handleThresholdChange(next);
                  }}
                  aria-label="Quality threshold"
                  aria-valuetext={`${qualityThreshold} kbps`}
                  list="hp-quality-threshold-ticks"
                />
                <datalist id="hp-quality-threshold-ticks">
                  {THRESHOLD_STEPS.map(s => <option key={s} value={stepIndexFromThreshold(s)} label={`${s}`} />)}
                </datalist>
                <span className="hp-quality-coach-slider-value" aria-hidden="true">{qualityThreshold} kbps</span>
              </div>
            </div>
            <div className="hp-quality-sub">Ranked by impact — what you play most, at the widest gap from your threshold.</div>
          </div>
        );
      })()}

      {/* Hardware DJ disclaimer — Stale/Unplayed tracks only */}
      {activeView === "health-orphans" && !loading && !error && tracks.length > 0 && (
        <div className="hp-drill-disclaimer">
          Play counts reflect software plays only. Tracks played on CDJs/XDJs via USB export may show zero plays here.
        </div>
      )}

      {/* Missing Files — scan bar + folder chips + results */}
      {activeView === "health-missing-files" && !loading && tracks.length > 0 && (
        <div className="hp-missing-files-header">
          {/* Action row — count is already in the consolidated header above; this
              row carries only the two primary actions (Find on Disk + Remove Dead). */}
          {!scanResult && (
            <div className="hp-mf-actions-row">
              <div className="hp-mf-scan-actions">
                <button className="hp-drill-btn hp-drill-btn-primary hp-mf-scan-btn" disabled={scanning} onClick={async () => {
                  setScanning(true);
                  setScanResult(null);
                  const missingPaths = tracks.map(t => t.filePath);
                  const totalMissing = missingPaths.length;
                  const taskId = activity.addTask(
                    "missing-scan",
                    `Searching disk for ${totalMissing} missing file${totalMissing === 1 ? "" : "s"}`,
                  );
                  try {
                    activity.updateTask(taskId, { progress: 20, detail: "Walking configured drives for track filenames" });
                    const result = await invoke<{ found: [string, string][]; unfound: string[]; files_scanned: number }>("batch_scan_missing_files", {
                      missingPaths,
                    });
                    setScanResult(result);
                    toast.success(`Scan complete`, `Found ${result.found.length} of ${totalMissing} tracks`);
                    activity.updateTask(taskId, {
                      detail: `Found ${result.found.length} of ${totalMissing} — scanned ${result.files_scanned.toLocaleString()} file${result.files_scanned === 1 ? "" : "s"}`,
                    });
                    activity.markCompleted(taskId);
                  } catch (e) {
                    const msg = e instanceof Error ? e.message : String(e);
                    activity.markFailed(taskId, msg);
                    toast.error("Scan failed", msg);
                  } finally {
                    setScanning(false);
                  }
                }}>
                  {scanning ? "Searching…" : "Find on Disk"}
                </button>
                <button className="hp-drill-btn hp-drill-btn-secondary hp-mf-remove-btn" onClick={() => {
                  setPendingBatchAction({ kind: "remove", view: "health-missing-files", count: tracks.length, previews: buildPreviews(new Set(tracks.map(t => t.filePath))) });
                }}>
                  Remove Dead ({tracks.length.toLocaleString()})
                </button>
              </div>
            </div>
          )}

          {/* Scan progress */}
          {scanning && (
            <div className="hp-mf-scanning">
              <ActivityRunningBanner label="Scanning drives for missing files. You can keep working — this will finish in the background." />
              <div className="hp-mf-scanning-bar"><div className="hp-mf-scanning-fill" /></div>
              <span className="hp-mf-scanning-text">Searching your drives for missing tracks…</span>
            </div>
          )}

          {/* Scan results report */}
          {scanResult && !scanning && (
            <div className="hp-mf-report">
              <div className="hp-mf-report-stats">
                {scanResult.found.length > 0 && (
                  <div className="hp-mf-report-found">
                    <span className="hp-mf-report-num hp-mf-report-num--good">{scanResult.found.length}</span>
                    <span>tracks found on disk</span>
                  </div>
                )}
                <div className="hp-mf-report-unfound">
                  <span className="hp-mf-report-num hp-mf-report-num--bad">{scanResult.unfound.length}</span>
                  <span>not found anywhere</span>
                </div>
                <span className="hp-mf-report-scanned">{scanResult.files_scanned.toLocaleString()} files searched</span>
              </div>
              <div className="hp-mf-report-actions">
                {scanResult.found.length > 0 && (
                  <button className="hp-drill-btn hp-drill-btn-primary" onClick={() => {
                    setRelocatePreview({ relocations: scanResult.found, commonPrefix: "", newFolder: "(auto-detected)", shortPrefix: true });
                  }}>
                    Reconnect {scanResult.found.length} Found Tracks
                  </button>
                )}
                {scanResult.unfound.length > 0 && (
                  <button className="hp-drill-btn hp-drill-btn-danger" onClick={() => {
                    setPendingBatchAction({ kind: "remove", view: "health-missing-files", count: scanResult.unfound.length, previews: buildPreviews(new Set(scanResult.unfound)) });
                  }}>
                    Remove {scanResult.unfound.length} Unfound References
                  </button>
                )}
                <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => setScanResult(null)}>
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Folder filter chips — secondary navigation. Sorted by count desc;
              first 5 visible by default to keep the surface scannable, with a
              show-all expander when there are more. The active chip stays
              visible even if it would otherwise be hidden by truncation. */}
          {!scanning && folderGroups.length > 1 && (() => {
            const TOP_N = 5;
            const sorted = [...folderGroups].sort((a, b) => b.track_count - a.track_count);
            const showAll = folderChipsExpanded || sorted.length <= TOP_N;
            const visible = showAll
              ? sorted
              : (() => {
                  const head = sorted.slice(0, TOP_N);
                  if (folderFilter !== "all" && !head.some(g => g.old_prefix === folderFilter)) {
                    const active = sorted.find(g => g.old_prefix === folderFilter);
                    if (active) head.push(active);
                  }
                  return head;
                })();
            const hiddenCount = sorted.length - visible.length;
            return (
              <div className="hp-mf-folder-chips">
                {folderFilter !== "all" && (
                  <button
                    className="hp-mf-folder-chip hp-mf-folder-chip--clear"
                    onClick={() => setFolderFilter("all")}
                  >
                    All folders ×
                  </button>
                )}
                {visible.map(g => (
                  <button
                    key={g.old_prefix}
                    className={`hp-mf-folder-chip${folderFilter === g.old_prefix ? " hp-mf-folder-chip--active" : ""}`}
                    onClick={() => setFolderFilter(folderFilter === g.old_prefix ? "all" : g.old_prefix)}
                    title={g.old_prefix}
                  >
                    {g.old_prefix.replace(/^\/Users\/[^/]+\//, "~/").split("/").slice(-2).join("/")}
                    <span className="hp-mf-chip-count">{g.track_count}</span>
                  </button>
                ))}
                {hiddenCount > 0 && (
                  <button
                    className="hp-mf-folder-chip hp-mf-folder-chip--more"
                    onClick={() => setFolderChipsExpanded(true)}
                  >
                    +{hiddenCount} more
                  </button>
                )}
                {folderChipsExpanded && sorted.length > TOP_N && (
                  <button
                    className="hp-mf-folder-chip hp-mf-folder-chip--more"
                    onClick={() => setFolderChipsExpanded(false)}
                  >
                    Show less
                  </button>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* Filters bar */}
      {!loading && !error && tracks.length > 0 && (
        <div className="hp-drill-filters">
          {/* Source filter chips */}
          {Object.keys(sourceCounts).length > 1 && (
            <div className="hp-drill-chip-group">
              {["all", ...Object.keys(sourceCounts)].map(s => (
                <button
                  key={s}
                  className={`hp-drill-chip ${sourceFilter === s ? "hp-drill-chip--active" : ""}`}
                  onClick={() => setSourceFilter(s)}
                >
                  {s === "all" ? "All" : s === "rekordbox" ? "rekordbox" : s === "serato" ? "Serato" : s}
                  <span className="hp-drill-chip-count">
                    {s === "all" ? tracks.length : sourceCounts[s] || 0}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Sync Conflicts — gap vs mismatch classification (Slice 1) */}
          {activeView === "health-metadata" && (conflictClassCounts.fillable + conflictClassCounts.mismatches) > 0 && (
            <div className="hp-drill-chip-group hp-drill-chip-group--cclass">
              <div className="hp-sc-stats">
                {conflictClassCounts.fillable > 0 && (
                  <span className="hp-sc-stat hp-sc-stat--gap">
                    <span className="hp-sc-stat-num">{conflictClassCounts.fillable}</span>
                    <span className="hp-sc-stat-label">fillable gap{conflictClassCounts.fillable === 1 ? "" : "s"}</span>
                  </span>
                )}
                {conflictClassCounts.mismatches > 0 && (
                  <span className="hp-sc-stat hp-sc-stat--mismatch">
                    <span className="hp-sc-stat-num">{conflictClassCounts.mismatches}</span>
                    <span className="hp-sc-stat-label">judgment call{conflictClassCounts.mismatches === 1 ? "" : "s"}</span>
                  </span>
                )}
              </div>
              {conflictClassCounts.fillable > 0 && (
                <button
                  type="button"
                  className={`hp-drill-chip hp-drill-chip--cclass hp-drill-chip--cclass-gap${conflictClassFilter === "gap-only" ? " hp-drill-chip--active" : ""}`}
                  onClick={() => setConflictClassFilter(prev => prev === "gap-only" ? null : "gap-only")}
                  aria-pressed={conflictClassFilter === "gap-only"}
                  title="One side empty, other filled — fillable without judgment"
                >
                  Fillable
                  <span className="hp-drill-chip-count">{conflictClassCounts.fillable}</span>
                </button>
              )}
              {conflictClassCounts.mismatches > 0 && (
                <button
                  type="button"
                  className={`hp-drill-chip hp-drill-chip--cclass hp-drill-chip--cclass-mismatch${conflictClassFilter === "has-mismatches" ? " hp-drill-chip--active" : ""}`}
                  onClick={() => setConflictClassFilter(prev => prev === "has-mismatches" ? null : "has-mismatches")}
                  aria-pressed={conflictClassFilter === "has-mismatches"}
                  title="Both sides have values that disagree — needs judgment"
                >
                  Mismatches
                  <span className="hp-drill-chip-count">{conflictClassCounts.mismatches}</span>
                </button>
              )}
              {conflictClassFilter !== null && (
                <button className="hp-drill-chip hp-drill-chip--clear" onClick={() => setConflictClassFilter(null)}>
                  Clear
                </button>
              )}
              {/* Sync Conflicts Slice 2 — one-click safe gap-fill action */}
              {conflictClassCounts.fillable > 0 && (() => {
                // Re-derive item count via the helper so the button label reflects
                // exactly what would be written if clicked. Pure call, no IPC.
                const gapOnlyTracks = tracks.filter(t => conflictClassByPath?.get(t.filePath) === "gap-only");
                const items = buildGapFillItems(gapOnlyTracks, syncDetails);
                if (items.length === 0) return null;
                return (
                  <UpgradeGate feature="healthFix" plan="pro" mode="inline">
                    <button
                      type="button"
                      className="hp-sc-fill-gaps"
                      onClick={handleApplySafeGapFills}
                      disabled={applyingGapFill}
                      title="Fill every gap-only conflict by writing the non-empty side to the empty side"
                    >
                      {applyingGapFill
                        ? `Filling ${items.length}…`
                        : `Fill ${items.length} gap${items.length === 1 ? "" : "s"}`}
                    </button>
                  </UpgradeGate>
                );
              })()}
            </div>
          )}

          {/* Confidence tier filter chips (Missing Tags — narrow to one bucket) */}
          {activeView === "health-missing-tags" && cachedCounts && (cachedCounts.matches + cachedCounts.worthCheck + cachedCounts.derivatives) > 0 && (
            <div className="hp-drill-chip-group hp-drill-chip-group--tiers">
              {([
                { tier: "match" as const, label: "Match", count: cachedCounts.matches, variant: "match" },
                { tier: "worth_check" as const, label: "Review", count: cachedCounts.worthCheck, variant: "worth" },
                { tier: "derivative" as const, label: "Version", count: cachedCounts.derivatives, variant: "deriv" },
              ]).map(c => c.count > 0 && (
                <button
                  key={c.tier}
                  className={`hp-drill-chip hp-drill-chip--tier hp-drill-chip--tier-${c.variant}${tierFilter === c.tier ? " hp-drill-chip--active" : ""}`}
                  onClick={() => setTierFilter(prev => prev === c.tier ? null : c.tier)}
                  aria-pressed={tierFilter === c.tier}
                  title={
                    c.tier === "match" ? "High-confidence matches ready to apply"
                    : c.tier === "worth_check" ? "Possible matches worth a review"
                    : "Alternative versions (remix, edit, VIP, etc.) — manual check only"
                  }
                >
                  {c.label}
                  <span className="hp-drill-chip-count">{c.count}</span>
                </button>
              ))}
              {tierFilter !== null && (
                <button className="hp-drill-chip hp-drill-chip--clear" onClick={() => setTierFilter(null)}>
                  Clear
                </button>
              )}
              {cachedCounts.matches > 0 && (() => {
                // Count of match-tier tracks currently in the drill (not filtered-out by other chips)
                const matchCountVisible = tracks.filter(t => enrichmentTiersByPath?.get(t.filePath)?.tier === "match").length;
                if (matchCountVisible === 0) return null;
                return (
                  <UpgradeGate feature="automatedMetadataLookup" plan="pro" mode="inline">
                    <button
                      type="button"
                      className="hp-drill-apply-safe"
                      onClick={handleApplySafeMatches}
                      disabled={applyingSafe}
                      title="Apply every high-confidence match in one pass"
                    >
                      {applyingSafe
                        ? (applyProgress ? `Applying ${applyProgress.current}/${applyProgress.total}…` : "Applying…")
                        : `Apply ${matchCountVisible} safe match${matchCountVisible === 1 ? "" : "es"}`}
                    </button>
                  </UpgradeGate>
                );
              })()}
            </div>
          )}

          {/* Tag field filter pills (missing tags view only) */}
          {activeView === "health-missing-tags" && Object.keys(fieldCounts).length > 0 && (
            <div className="hp-drill-chip-group hp-drill-chip-group--tags">
              {Object.entries(fieldCounts).sort(([,a],[,b]) => b - a).map(([field, count]) => (
                <button
                  key={field}
                  className={`hp-drill-chip hp-drill-chip--tag ${tagFilters.has(field) ? "hp-drill-chip--active" : ""}`}
                  onClick={() => setTagFilters(prev => {
                    const next = new Set(prev);
                    if (next.has(field)) next.delete(field); else next.add(field);
                    return next;
                  })}
                >
                  {field}
                  <span className="hp-drill-chip-count">{count}</span>
                </button>
              ))}
              {tagFilters.size > 0 && (
                <button className="hp-drill-chip hp-drill-chip--clear" onClick={() => setTagFilters(new Set())}>
                  Clear
                </button>
              )}
            </div>
          )}

          {/* Bitrate distribution moved into the Quality Coach header (Slice 5). */}
          {activeView === "health-quality" && bitrateTierFilter !== null && (
            <div className="hp-quality-coach-filter-active" role="status">
              <span className="hp-quality-coach-filter-text">
                Focused on the {bitrateTierFilter} kbps tier
              </span>
              <button
                type="button"
                className="hp-quality-coach-filter-clear"
                onClick={() => setBitrateTierFilter(null)}
              >
                Show all
              </button>
            </div>
          )}

          {/* Top 5 only — focus the priority queue to one night's work (quality view) */}
          {activeView === "health-quality" && priorityByPath && priorityByPath.ranks.size > 5 && (
            <button
              type="button"
              className={`hp-drill-chip hp-drill-chip--top5${top5Only ? " hp-drill-chip--active" : ""}`}
              onClick={() => setTop5Only(v => !v)}
              aria-pressed={top5Only}
              title="Focus on the 5 highest-priority tracks"
            >
              Top 5 only
            </button>
          )}

          {/* Show Flagged toggle (Low Quality + Stale Tracks) */}
          {hasFlaggedToggle && flaggedTracks.length > 0 && (
            <label className="hp-drill-flagged-toggle">
              <input type="checkbox" checked={showFlagged} onChange={e => setShowFlagged(e.target.checked)} />
              <span>Show dismissed ({flaggedTracks.length})</span>
            </label>
          )}
        </div>
      )}

      {loading && (
        <div className="hp-drill-skeleton">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="hp-drill-skeleton-row" style={{ animationDelay: `${i * 0.04}s` }}>
              <div className="hp-drill-skeleton-bar hp-drill-skeleton-title" />
              <div className="hp-drill-skeleton-bar hp-drill-skeleton-artist" />
              <div className="hp-drill-skeleton-bar hp-drill-skeleton-info" />
            </div>
          ))}
          {showSpinner && (
            <div className="hp-drill-skeleton-hint">Analyzing tracks…</div>
          )}
        </div>
      )}

      {error && (
        <div className="hp-drill-error">
          <div className="hp-drill-error-icon">{"\u26A0"}</div>
          <span>Failed to load: {error}</span>
          <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => {
            setLoading(true);
            setError(null);
            const retryPromise = activeView === "health-missing-files"
              ? invoke<{ tracks: HealthTrack[]; folder_groups: { old_prefix: string; track_count: number }[] }>("get_missing_files_with_groups")
                  .then(r => { setFolderGroups(r.folder_groups); return r.tracks; })
              : invoke<HealthTrack[]>(cfg.command);
            retryPromise
              .then(r => { drilldownCache[activeView] = r; setTracks(r); setLoading(false); })
              .catch(e => { setError(String(e)); setLoading(false); });
          }}>
            Retry
          </button>
        </div>
      )}

      {!loading && !error && tracks.length === 0 && (() => {
        // Determine next step in repair order
        const repairOrder: ActiveView[] = ["health-missing-files", "health-metadata", "health-missing-tags", "health-duplicates", "health-quality", "health-orphans"];
        const currentIdx = repairOrder.indexOf(activeView);
        const nextView = currentIdx >= 0 && currentIdx < repairOrder.length - 1 ? repairOrder[currentIdx + 1] : null;
        const nextLabels: Record<string, string> = {
          "health-metadata": "Sync Conflicts", "health-missing-tags": "Missing Tags",
          "health-duplicates": "Duplicates", "health-quality": "Low Quality", "health-orphans": "Stale Tracks"
        };
        return (
          <div className="hp-drill-empty">
            <div className="hp-drill-empty-badge">✓</div>
            <div className="hp-drill-empty-title">{cfg.emptyTitle || "All Clear"}</div>
            <div className="hp-drill-empty-msg">{cfg.emptyMsg}</div>
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button className="hp-drill-btn hp-drill-btn-secondary" onClick={onBack}>
                ← Back to Health
              </button>
              {nextView && onNavigate && (
                <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => onNavigate(nextView)}>
                  Next: {nextLabels[nextView] ?? "Continue"} →
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {!loading && !error && tracks.length > 0 && (
        <div className={`hp-drill-list hp-drill-list--${activeView.replace(/^health-/, "")}`} data-multiselect-scope={hasMultiSelect ? "true" : undefined}>
          {/* Batch action toolbar for multi-select drilldowns */}
          {hasMultiSelect && selectedPaths.size > 0 && (
            <div className="hp-drill-batch-bar">
              <span className="hp-drill-batch-count">
                {selectedInFilteredCount} of {filtered.length} selected
              </span>
              <button
                type="button"
                className="hp-drill-batch-clear"
                onClick={() => setSelectedPaths(new Set())}
                title="Clear selection (⌘A toggles)"
              >
                Clear
              </button>

              {/* Missing Tags actions — Edit Tags + Analyze; Enrich is in the persistent CTA zone above */}
              {isMissingTags && (
                <>
                  <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => {
                    if (onEditTrackTags) onEditTrackTags([...selectedPaths]);
                  }}>
                    Edit Tags ({selectedPaths.size})
                  </button>
                  <button className="hp-drill-btn hp-drill-btn-secondary" disabled={!!analysisProgress} onClick={async () => {
                    // Batch analyze: run BPM + Key detection on all selected tracks
                    const paths = [...selectedPaths];
                    analyzeTaskRef.current = activity.addTask("analyze", `Analyzing ${paths.length} tracks`);
                    setAnalysisProgress({ current: 0, total: paths.length, track: "" });
                    setIsCancellingAnalyze(false);
                    const unlisten = await listen<{ current: number; total: number; track: string }>("batch-analyze-progress", (e) => {
                      setAnalysisProgress({ current: e.payload.current, total: e.payload.total, track: e.payload.track });
                    });
                    try {
                      const result = await invoke<{ analyzed: number; bpmFilled: number; keyFilled: number; errors: number; total: number; cancelled: boolean }>(
                        "batch_analyze_tracks", { filePaths: paths }
                      );
                      if (result.cancelled) {
                        toast.info(
                          "Analysis cancelled",
                          `Analyzed ${result.analyzed} of ${result.total} tracks — stopped at your request.`
                        );
                        if (analyzeTaskRef.current) activity.markCancelled(analyzeTaskRef.current, `Analyzed ${result.analyzed} of ${result.total}`);
                      } else {
                        toast.success(
                          `Analyzed ${result.analyzed} of ${result.total} tracks`,
                          `BPM: ${result.bpmFilled} · Key: ${result.keyFilled}${result.errors > 0 ? ` · ${result.errors} errors` : ""}`
                        );
                        if (analyzeTaskRef.current) activity.markCompleted(analyzeTaskRef.current);
                      }
                      // Refresh drilldown to reflect new tag data (partial results included)
                      delete drilldownCache[activeView];
                      setLoading(true);
                      const fresh = await invoke<HealthTrack[]>(cfg.command);
                      setTracks(fresh);
                      setLoading(false);
                    } catch (e) {
                      toast.error("Batch analysis failed", e instanceof Error ? e.message : String(e));
                      if (analyzeTaskRef.current) activity.markFailed(analyzeTaskRef.current, e instanceof Error ? e.message : String(e));
                    } finally {
                      unlisten();
                      setAnalysisProgress(null);
                      setIsCancellingAnalyze(false);
                    }
                  }}>
                    {analysisProgress
                      ? `Analyzing ${analysisProgress.current}/${analysisProgress.total}`
                      : `Analyze (${selectedPaths.size})`}
                  </button>
                  {analysisProgress && (
                    <button
                      type="button"
                      className="hp-drill-btn hp-drill-btn-secondary hp-drill-btn-cancel-analyze"
                      disabled={isCancellingAnalyze}
                      onClick={() => {
                        // Optimistic UI only — task state stays "running" until Rust returns
                        // with cancelled:true, which flips to markCancelled with honest counts.
                        setIsCancellingAnalyze(true);
                        invoke("cancel_batch_analyze").catch(() => { /* best-effort */ });
                      }}
                      title="Stop the analysis at the next track"
                    >
                      {isCancellingAnalyze ? "Cancelling…" : "Cancel"}
                    </button>
                  )}
                </>
              )}

              {/* Batch repair actions — gated by healthFix entitlement */}
              <UpgradeGate feature="healthFix" plan="pro" mode="inline">
                <>
                  {/* Low Quality actions */}
                  {activeView === "health-quality" && (
                    <>
                      <button
                        className="hp-drill-btn hp-drill-btn-primary"
                        onClick={startWalkthrough}
                        disabled={walkthroughStarting}
                        title="Review each selected track in priority order"
                      >
                        {walkthroughStarting ? "Preparing…" : `Walk through (${selectedPaths.size})`}
                      </button>
                      <button className="hp-drill-btn hp-drill-btn-secondary" onClick={handleBatchFlag}>
                        Dismiss ({selectedPaths.size})
                      </button>
                      <button className="hp-drill-btn hp-drill-btn-danger" onClick={() => setPendingBatchAction({ kind: "remove", view: "health-quality", count: selectedPaths.size, previews: buildPreviews(selectedPaths) })} disabled={batchRemoving}>
                        {batchRemoving ? "Removing…" : `Remove (${selectedPaths.size})`}
                      </button>
                    </>
                  )}

                  {/* Stale Tracks actions */}
                  {activeView === "health-orphans" && (
                    <>
                      <button className="hp-drill-btn hp-drill-btn-primary" onClick={handleBatchFlag}>
                        Dismiss ({selectedPaths.size})
                      </button>
                      <button className="hp-drill-btn hp-drill-btn-danger" onClick={() => setPendingBatchAction({ kind: "remove", view: "health-orphans", count: selectedPaths.size, previews: buildPreviews(selectedPaths) })} disabled={batchRemoving}>
                        {batchRemoving ? "Removing…" : `Remove (${selectedPaths.size})`}
                      </button>
                    </>
                  )}

                  {/* Missing Files actions */}
                  {activeView === "health-missing-files" && (
                    <>
                      <button className="hp-drill-btn hp-drill-btn-primary" onClick={handleBatchRelocate} disabled={batchRelocating} title="Update library references to point to the files' new locations on disk">
                        {batchRelocating ? "Relocating…" : `Relocate (${selectedPaths.size})`}
                      </button>
                      <button className="hp-drill-btn hp-drill-btn-danger" onClick={() => setPendingBatchAction({ kind: "remove", view: "health-missing-files", count: selectedPaths.size, previews: buildPreviews(selectedPaths) })} disabled={batchRemoving}>
                        {batchRemoving ? "Removing…" : `Remove (${selectedPaths.size})`}
                      </button>
                      {relocateUndoCount > 0 && (
                        <button className="hp-drill-btn hp-drill-btn-secondary" disabled={undoingRelocate} onClick={async () => {
                          setUndoingRelocate(true);
                          const undoCount = relocateUndoCount;
                          const taskId = activity.addTask(
                            "relocate",
                            `Undoing last relocate — ${undoCount} path${undoCount === 1 ? "" : "s"}`,
                          );
                          try {
                            activity.updateTask(taskId, { progress: 20, detail: "Reverting DB paths" });
                            const res = await invoke<{ rbReverted: number; srReverted: number; errors: string[] }>("undo_last_relocate");
                            const total = res.rbReverted + res.srReverted;
                            if (res.errors.length > 0) {
                              toast.error("Undo partially failed", res.errors[0]);
                              activity.updateTask(taskId, { detail: `Reverted ${total} path${total === 1 ? "" : "s"}, ${res.errors.length} error${res.errors.length === 1 ? "" : "s"}` });
                              activity.markNeedsReview(
                                taskId,
                                `Review ${res.errors.length} undo failure${res.errors.length === 1 ? "" : "s"}`,
                                "health-missing-files",
                                res.errors.length,
                              );
                            } else {
                              toast.success(`Reverted ${total} path${total !== 1 ? "s" : ""}`);
                            }
                            setRelocateUndoCount(0);
                            // Refresh the drilldown
                            activity.updateTask(taskId, { progress: 70, detail: "Refreshing missing-files list" });
                            setLoading(true);
                            const r = await invoke<{ tracks: HealthTrack[]; folder_groups: { old_prefix: string; track_count: number }[] }>("get_missing_files_with_groups");
                            setTracks(r.tracks);
                            setFolderGroups(r.folder_groups);
                            setLoading(false);
                            if (res.errors.length === 0) {
                              activity.updateTask(taskId, { detail: `Reverted ${total} path${total === 1 ? "" : "s"}` });
                              activity.markCompleted(taskId);
                            }
                          } catch (e) {
                            activity.markFailed(taskId, e instanceof Error ? e.message : String(e));
                            toast.error("Undo failed", e instanceof Error ? e.message : String(e));
                          } finally {
                            setUndoingRelocate(false);
                          }
                        }}>
                          {undoingRelocate ? "Undoing…" : `Undo Last Relocate (${relocateUndoCount})`}
                        </button>
                      )}
                    </>
                  )}

                  {/* Sync Conflicts actions */}
                  {activeView === "health-metadata" && (
                    <>
                      <button className="hp-drill-btn hp-drill-btn-primary" onClick={() => setPendingBatchAction({ kind: "resolve", source: "rekordbox", count: selectedPaths.size, previews: buildPreviews(selectedPaths) })} disabled={batchResolving}>
                        {batchResolving ? "Resolving…" : `Overwrite Serato (${selectedPaths.size})`}
                      </button>
                      <button className="hp-drill-btn hp-drill-btn-resolve-sr" onClick={() => setPendingBatchAction({ kind: "resolve", source: "serato", count: selectedPaths.size, previews: buildPreviews(selectedPaths) })} disabled={batchResolving}>
                        {batchResolving ? "Resolving…" : `Overwrite rekordbox (${selectedPaths.size})`}
                      </button>
                    </>
                  )}
                </>
              </UpgradeGate>

              <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => setSelectedPaths(new Set())}>
                Clear
              </button>
            </div>
          )}

          {/* Analysis progress bar */}
          {analysisProgress && (
            <div className="hp-analysis-progress">
              <div className="hp-analysis-progress-bar">
                <div className="hp-analysis-progress-fill" style={{ width: `${analysisProgress.total > 0 ? (analysisProgress.current / analysisProgress.total) * 100 : 0}%` }} />
              </div>
              <span className="hp-analysis-progress-text">
                Analyzing {analysisProgress.current}/{analysisProgress.total}
                {analysisProgress.track && <span className="hp-analysis-progress-track"> — {analysisProgress.track}</span>}
              </span>
            </div>
          )}

          <div className="hp-drill-list-header">
            {hasMultiSelect && (
              <SelectAllControl
                className="hp-drill-col hp-drill-col-check"
                total={filtered.length}
                selectedCount={selectedInFilteredCount}
                onSelectAll={() => toggleSelectAll(filtered)}
                onClear={() => setSelectedPaths(new Set())}
              />
            )}
            {activeView === "health-quality" && (
              <span className="hp-drill-col hp-drill-rank hp-drill-rank--header">#</span>
            )}
            <span className="hp-drill-col hp-drill-col-title hp-drill-sortable" onClick={() => handleSort("title")}>
              Title {sortCol === "title" ? (sortAsc ? "\u25B4" : "\u25BE") : ""}
            </span>
            <span className="hp-drill-col hp-drill-col-artist hp-drill-sortable" onClick={() => handleSort("artist")}>
              Artist {sortCol === "artist" ? (sortAsc ? "\u25B4" : "\u25BE") : ""}
            </span>
            {activeView === "health-quality" && <span className="hp-drill-col hp-drill-col-info hp-drill-sortable" onClick={() => handleSort("info")}>Bitrate {sortCol === "info" ? (sortAsc ? "\u25B4" : "\u25BE") : ""}</span>}
            {activeView === "health-missing-tags" && <span className="hp-drill-col hp-drill-col-info">Missing fields</span>}
            {activeView === "health-metadata" && <span className="hp-drill-col hp-drill-col-info">Differs</span>}
            {activeView === "health-missing-files" && <span className="hp-drill-col hp-drill-col-info">Expected Path</span>}
            {activeView === "health-orphans" && <span className="hp-drill-col hp-drill-col-info hp-drill-sortable" onClick={() => handleSort("info")}>Added {sortCol === "info" ? (sortAsc ? "\u25B4" : "\u25BE") : ""}</span>}
            <span className="hp-drill-col hp-drill-col-source hp-drill-sortable" onClick={() => handleSort("source")}>
              Source {sortCol === "source" ? (sortAsc ? "\u25B4" : "\u25BE") : ""}
            </span>
          </div>
          <VirtualDrillList filtered={filtered} activeView={activeView} sourceLabel={sourceLabel} onRemoveTrack={canRemove ? handleRemoveTrack : undefined} onEnrichTrack={canEnrich ? handleEnrichTrack : undefined} onRelocateTrack={canRemove ? handleRelocateTrack : undefined} onReplaceTrack={activeView === "health-quality" ? handleReplaceTrack : undefined} onFlagTrack={hasFlaggedToggle ? handleFlagTrack : undefined} onScanForFile={activeView === "health-missing-files" ? handleScanForFile : undefined} flaggedPaths={flaggedPaths} syncDetails={activeView === "health-metadata" ? syncDetails : undefined} onResolveConflict={activeView === "health-metadata" ? handleResolveConflict : undefined} selectedPaths={hasMultiSelect ? selectedPaths : undefined} onToggleSelect={hasMultiSelect ? toggleSelectPath : undefined} onRowContextMenu={handleDrillContextMenu} priorityRankByPath={priorityByPath?.ranks} qualityThreshold={qualityThreshold} enrichmentTiersByPath={activeView === "health-missing-tags" ? enrichmentTiersByPath ?? undefined : undefined} conflictClassByPath={activeView === "health-metadata" ? conflictClassByPath ?? undefined : undefined} scanOutcomeByPath={activeView === "health-missing-files" ? scanOutcomeByPath ?? undefined : undefined} />
        </div>
      )}

      {/* ── Health drilldown right-click context menu ── */}
      {drillCtx && (
        <HealthContextMenu
          track={drillCtx.track}
          x={drillCtx.x}
          y={drillCtx.y}
          activeView={activeView}
          canEnrich={canEnrich}
          canRemove={canRemove}
          flaggedPaths={flaggedPaths}
          onClose={() => setDrillCtx(null)}
          onEditTags={onEditTrackTags}
          onEnrichTrack={canEnrich ? handleEnrichTrack : undefined}
          onRelocateTrack={handleRelocateTrack}
          onFlagTrack={handleFlagTrack}
          onRemoveTrack={canRemove ? (t) => handleRemoveTrack(t) : undefined}
          onRevertEnrichment={activeView === "health-missing-tags" ? async (t) => {
            try {
              const fields = await invoke<string[]>("revert_enrichment", { filePath: t.filePath });
              toast.success(`Reverted ${fields.join(", ")}`, t.title || t.filePath.split("/").pop() || "");
              // Refresh drilldown
              delete drilldownCache[activeView];
              setLoading(true);
              const freshTracks = await invoke<HealthTrack[]>(cfg.command);
              setTracks(freshTracks);
              setLoading(false);
            } catch (e) {
              toast.error("Revert failed", e instanceof Error ? e.message : String(e));
            }
          } : undefined}
        />
      )}

      {/* ── Scan for file results popover ── */}
      {scanResults && (
        <div className="hp-scan-overlay" onClick={() => setScanResults(null)}>
          <div className="hp-scan-popover" style={{ top: Math.min(scanResults.y, window.innerHeight - 200), left: Math.min(scanResults.x, window.innerWidth - 320) }} onClick={e => e.stopPropagation()}>
            <div className="hp-scan-popover-title">
              Found {scanResults.paths.length} match{scanResults.paths.length !== 1 ? "es" : ""}
            </div>
            <div className="hp-scan-popover-list">
              {scanResults.paths.map((p, i) => (
                <button key={i} className="hp-scan-popover-item" title={p} onClick={() => handleScanRelocate(scanResults.track.filePath, p)}>
                  {p.split("/").slice(-3).join("/")}
                </button>
              ))}
            </div>
            <div className="hp-scan-popover-hint">Click a path to relocate the track there</div>
          </div>
        </div>
      )}

      {/* ── Batch relocate preview ── */}
      {relocatePreview && (
        <div className="hp-relocate-overlay" onClick={() => setRelocatePreview(null)}>
          <div className="hp-relocate-preview" onClick={e => e.stopPropagation()}>
            <div className="hp-relocate-preview-title">
              Relocate {relocatePreview.relocations.length} track{relocatePreview.relocations.length !== 1 ? "s" : ""}
            </div>
            <div className="hp-relocate-preview-meta">
              <span>To: <strong>{relocatePreview.newFolder}</strong></span>
              {relocatePreview.commonPrefix && (
                <span>Common prefix: <code>{relocatePreview.commonPrefix}</code></span>
              )}
            </div>
            {relocatePreview.shortPrefix && (
              <div className="hp-relocate-preview-warn">
                ⚠ Short common prefix — paths come from scattered locations. Verify the mapping below is correct.
              </div>
            )}
            <div className="hp-relocate-preview-list">
              {relocatePreview.relocations.slice(0, 50).map(([old, newP], i) => (
                <div key={i} className="hp-relocate-preview-row">
                  <span className="hp-relocate-old" title={old}>{old.split("/").slice(-2).join("/")}</span>
                  <span className="hp-relocate-arrow">→</span>
                  <span className="hp-relocate-new" title={newP}>{newP.split("/").slice(-2).join("/")}</span>
                </div>
              ))}
              {relocatePreview.relocations.length > 50 && (
                <div className="hp-relocate-preview-more">…and {relocatePreview.relocations.length - 50} more</div>
              )}
            </div>
            <div className="hp-relocate-preview-actions">
              <button className="hp-drill-btn hp-drill-btn-primary" onClick={executeRelocate} disabled={batchRelocating}>
                {batchRelocating ? "Relocating…" : "Confirm Relocate"}
              </button>
              <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => setRelocatePreview(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {primerOpen && (
        <div
          className="hp-relocate-overlay"
          onClick={() => {
            setPrimerOpen(false);
            primerResolveRef.current?.(false);
            primerResolveRef.current = null;
          }}
        >
          <div className="hp-relocate-preview" onClick={(e) => e.stopPropagation()}>
            <PermissionPrimer
              onComplete={(granted) => {
                setPrimerOpen(false);
                primerResolveRef.current?.(granted);
                primerResolveRef.current = null;
              }}
            />
          </div>
        </div>
      )}

      {/* Batch completion celebration */}
      {batchComplete && (
        <BatchCompleteModal info={batchComplete} onDismiss={() => setBatchComplete(null)} />
      )}

      {/* Quality Coach — walkthrough step (renders beneath the compare modal when picking) */}
      {walkthrough && walkthrough.index < walkthrough.entries.length && !replaceCandidate && (() => {
        const entry = walkthrough.entries[walkthrough.index];
        if (!entry) return null;
        const rank = priorityByPath?.ranks.get(entry.track.filePath) ?? null;
        const pc = entry.track.playCount ?? 0;
        const gap = Math.max(0, qualityThreshold - (entry.track.bitrate ?? 0));
        const reason = gap > 0
          ? `${pc} play${pc === 1 ? "" : "s"} · ${gap} kbps below your ${qualityThreshold} kbps threshold`
          : `${pc} play${pc === 1 ? "" : "s"}`;
        return (
          <WalkthroughStep
            track={{ title: entry.track.title, artist: entry.track.artist, filePath: entry.track.filePath }}
            probe={entry.probe}
            rank={rank}
            reason={reason}
            stepIndex={walkthrough.index}
            total={walkthrough.entries.length}
            results={walkthrough.results}
            onPickReplacement={walkthroughPickReplacement}
            onSkip={walkthroughSkip}
            onExit={walkthroughExit}
            busy={replaceApplying}
          />
        );
      })()}

      {/* Quality Coach — walkthrough finale */}
      {walkthrough && walkthrough.index >= walkthrough.entries.length && (
        <WalkthroughFinale
          results={walkthrough.results}
          onClose={() => setWalkthrough(null)}
        />
      )}

      {/* Quality Coach — compare-before-replace modal */}
      {replaceCandidate && !replaceApplying && (
        <ReplaceCompareModal
          candidate={replaceCandidate}
          onConfirm={confirmReplaceTrack}
          onCancel={() => setReplaceCandidate(null)}
        />
      )}

      {/* Per-library remove menu */}
      {removeMenu && (
        <div className="hp-remove-menu-backdrop" onClick={() => setRemoveMenu(null)}>
          <div className="hp-remove-menu" style={{ top: removeMenu.y, left: removeMenu.x }} onClick={e => e.stopPropagation()}>
            {removeMenu.confirmTarget ? (
              <>
                <div className="hp-remove-menu-title">Confirm removal</div>
                <div className="hp-remove-menu-warning">
                  This removes the database reference from {removeMenu.confirmTarget === "both" ? "both libraries" : removeMenu.confirmTarget}. The audio file stays on disk.
                </div>
                <button className="hp-remove-menu-item hp-remove-menu-item--danger" onClick={() => executeRemove(removeMenu.track, removeMenu.confirmTarget!, true)}>
                  Remove
                </button>
                <button className="hp-remove-menu-item hp-remove-menu-cancel" onClick={() => setRemoveMenu(null)}>
                  Cancel
                </button>
              </>
            ) : (
              <>
                <div className="hp-remove-menu-title">Remove "{removeMenu.track.title || "track"}"</div>
                {(removeMenu.track.source === "rekordbox" || removeMenu.track.source === "both") && (
                  <button className="hp-remove-menu-item" onClick={() => executeRemove(removeMenu.track, "rekordbox")}>
                    <span className="chip-source" data-source="rekordbox">RB</span> Remove from rekordbox
                  </button>
                )}
                {(removeMenu.track.source === "serato" || removeMenu.track.source === "both") && (
                  <button className="hp-remove-menu-item" onClick={() => executeRemove(removeMenu.track, "serato")}>
                    <span className="chip-source" data-source="serato">SR</span> Remove from Serato
                  </button>
                )}
                {removeMenu.track.source === "both" && (
                  <button className="hp-remove-menu-item hp-remove-menu-item--danger" onClick={() => executeRemove(removeMenu.track, "both")}>
                    Remove from both libraries
                  </button>
                )}
                <button className="hp-remove-menu-item hp-remove-menu-cancel" onClick={() => setRemoveMenu(null)}>
                  Cancel
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Batch action confirmation modal (Remove / Resolve) */}
      {pendingBatchAction && (
        <BatchConfirmModal
          action={pendingBatchAction}
          onConfirm={() => {
            const action = pendingBatchAction;
            setPendingBatchAction(null);
            if (action.kind === "remove") {
              handleBatchRemove("both");
            } else if (action.kind === "resolve") {
              handleBatchResolveConflicts(action.source);
            }
          }}
          onCancel={() => setPendingBatchAction(null)}
        />
      )}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────
export default function HealthPanel({ activeView, onNavigate, counts, scan, onStartScan, onRefreshCounts, totalTracks, onEditTrackTags, onEnrichTrack }: Props) {
  const toast      = useToast();
  const activity     = useTaskCenterAPI();
  const dupTaskRef   = useRef<string | null>(null);
  const cleanTaskRef = useRef<string | null>(null);
  const isDone     = scan.status === "done";
  // Must be declared before any conditional returns — Rules of Hooks
  const welcomeRef = useRef<HTMLDivElement>(null);

  // Clear drilldown cache when scan starts and when it completes
  useEffect(() => {
    if (scan.status === "running" || scan.status === "done") clearDrilldownCache();
  }, [scan.status]);

  // ── Duplicates review state ───────────────────────────────
  const [dupPhase, setDupPhase]               = useState<DupPhase>("idle");
  useEffect(() => {
    setHeroActive("duplicates-done", dupPhase === "done");
    return () => setHeroActive("duplicates-done", false);
  }, [dupPhase]);
  const [dupClusters, setDupClusters]         = useState<DuplicateCluster[]>([]);
  const [dupTotalScanned, setDupTotalScanned] = useState(0);
  const [selCluster, setSelCluster]           = useState(0);
  const [dupActions, setDupActions]           = useState<Record<string, ClusterDecision>>({});
  const [dupApply, setDupApply]               = useState<ApplyResult | null>(null);
  const [dupError, setDupError]               = useState<string | null>(null);

  // ── Cluster multi-select state ───────────────────────────
  // selectedClusters retained as a read-only empty Set after Duplicates Slice 1
  // removed the sidebar selection chrome. Apply paths (applyDupActions /
  // confirmBeforeApplyDup) still branch on selectedClusters.size > 0; with no
  // setter wired, they consistently take the "all clusters" branch — exactly
  // what the new single-stream review intends. The Set stays in shape so a
  // future per-card multi-select can re-introduce a setter without rewiring
  // every apply path.
  const [selectedClusters] = useState<Set<string>>(new Set());

  // ── Confirmation modal state ───────────────────────────
  const [confirmModal, setConfirmModal] = useState<{
    items: BucketItem[];
    onConfirm: (items: BucketItem[]) => void;
  } | null>(null);

  // ── Auto-clean consent state ───────────────────────────
  const [autoCleanConsent, setAutoCleanConsent] = useState<AutoCleanMode | null>(null);

  // ── Bucket state ────────────────────────────────────────
  const [bucket, setBucket]                   = useState<BucketItem[]>([]);
  const [bucketView, setBucketView]           = useState(false);
  const [showAutoClean, setShowAutoClean]     = useState(false);
  const [autoCleanMode, setAutoCleanMode]     = useState<AutoCleanMode>("conservative");

  // bucketSet removed — bucket items no longer surfaced in main review UI

  // ── Restore Previous state ────────────────────────────────
  const LAST_APPLY_KEY = "cadence_last_dup_apply";
  const [lastApply, setLastApply] = useState<LastApplyRecord | null>(() => {
    try {
      const raw = localStorage.getItem(LAST_APPLY_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  });
  const [showRestoreModal, setShowRestoreModal] = useState(false);
  const [restoreTrash, setRestoreTrash]         = useState(false);
  const [restoring, setRestoring]               = useState(false);
  const [restoreResult, setRestoreResult]       = useState<{ ok: boolean; messages: string[] } | null>(null);

  const persistLastApply = useCallback((record: LastApplyRecord) => {
    try {
      localStorage.setItem(LAST_APPLY_KEY, JSON.stringify(record));
      setLastApply(record);
    } catch (e) { if (import.meta.env.DEV) console.error("Failed to persist lastApply:", e); }
  }, []);

  // ── Restore Previous logic ────────────────────────────────
  const doRestore = useCallback(async () => {
    if (!lastApply) return;
    setRestoring(true);
    setRestoreResult(null);
    // Carry the apply's age into the Activity task label so the Task Center
    // reflects the period being undone, not just "previous cleanup".
    const applyAgeMs = Date.now() - new Date(lastApply.lastApplyAt).getTime();
    const relAge = (() => {
      const m = Math.floor(applyAgeMs / 60000);
      if (m < 1) return "just now";
      if (m < 60) return `${m}m ago`;
      if (m < 1440) return `${Math.floor(m / 60)}h ago`;
      if (m < 10080) return `${Math.floor(m / 1440)}d ago`;
      return new Date(lastApply.lastApplyAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    })();
    const taskId = activity.addTask("backup", `Restoring previous duplicate cleanup · ${relAge}`);
    const msgs: string[] = [];
    let ok = true;
    let seratoInvoked = false;
    let seratoRestoredCount = 0;
    let seratoErrorCount = 0;
    let seratoThrowMsg: string | null = null;

    // 1. Serato restore — copy backup files back
    if (lastApply.seratoBackupDir) {
      seratoInvoked = true;
      activity.updateTask(taskId, { progress: 20, detail: "Restoring Serato database from backup" });
      try {
        const r = await invoke<{ restored: string[]; errors: string[] }>(
          "restore_serato_backup", { backupDir: lastApply.seratoBackupDir });
        seratoRestoredCount = r.restored.length;
        seratoErrorCount = r.errors.length;
        if (r.restored.length > 0) msgs.push(`Serato: restored ${r.restored.join(", ")}`);
        if (r.errors.length > 0) { ok = false; msgs.push(...r.errors.map((e: string) => `Serato error: ${e}`)); }
      } catch (e: unknown) {
        ok = false;
        seratoThrowMsg = e instanceof Error ? e.message : String(e);
        msgs.push(`Serato restore failed: ${seratoThrowMsg}`);
      }
    }

    // 2. Rekordbox — show manual restore instructions based on which path was used
    if (lastApply.rekordboxBackupDir) {
      msgs.push("rekordbox: Changes were made directly to your rekordbox database. A database backup was saved before cleanup — restore it manually from the backup path to undo changes.");
    } else if (lastApply.rekordboxExportPath) {
      msgs.push("rekordbox: Cannot auto-restore encrypted database. Re-import your original XML backup in rekordbox to undo changes.");
    }

    // 3. Trash — best-effort message
    if (restoreTrash && lastApply.trashedFiles.length > 0) {
      msgs.push(`${lastApply.trashedFiles.length} file(s) were moved to Trash. Restore them manually from your system Trash — Cadence cannot programmatically restore trashed files.`);
    }

    if (msgs.length === 0) msgs.push("No actions were needed — nothing to restore.");

    setRestoring(false);
    setRestoreResult({ ok, messages: msgs });

    // Aggregate Task Center terminal state.
    // Only the Serato invoke actually feeds a running operation — the rekordbox
    // and trash branches are user-facing instructions, not writes.
    if (seratoThrowMsg !== null) {
      activity.markFailed(taskId, seratoThrowMsg);
    } else if (!seratoInvoked) {
      // No Serato backup to restore — the action completed with manual notes only.
      activity.updateTask(taskId, { detail: "No automatic restore needed — see modal for any manual steps" });
      activity.markCompleted(taskId);
    } else if (seratoRestoredCount > 0 && seratoErrorCount === 0) {
      activity.updateTask(taskId, { detail: `${seratoRestoredCount} Serato file${seratoRestoredCount === 1 ? "" : "s"} restored from local backup` });
      activity.markCompleted(taskId);
    } else if (seratoRestoredCount === 0) {
      const failMsg = seratoErrorCount > 0
        ? `Serato restore failed — ${seratoErrorCount} error${seratoErrorCount === 1 ? "" : "s"}`
        : "No Serato files were restored";
      activity.markFailed(taskId, failMsg);
    } else {
      // Partial success — some restored, some errors
      activity.updateTask(taskId, { detail: `${seratoRestoredCount} restored from local backup, ${seratoErrorCount} error${seratoErrorCount === 1 ? "" : "s"}` });
      activity.markNeedsReview(
        taskId,
        `Review ${seratoErrorCount} Serato restore error${seratoErrorCount === 1 ? "" : "s"}`,
        "health-duplicates",
        seratoErrorCount,
      );
    }
  }, [lastApply, restoreTrash]);

  // Start duplicate detection scan
  const startDupScan = useCallback(async () => {
    setDupPhase("scanning");
    setDupError(null);
    dupTaskRef.current = activity.addTask("dup-scan", "Scanning for duplicates");
    if (import.meta.env.DEV) console.log("[dup-scan] starting invoke...");
    try {
      const r = await invoke<DuplicateResult>("detect_duplicates");
      if (import.meta.env.DEV) console.log("[dup-scan] got result:", r.clusters.length, "clusters,", r.totalScanned, "scanned");
      // Filter out singletons. A cluster with only one track is not a duplicate
      // group by definition; upstream should never emit them, but if it does
      // they render as empty-looking rule lines because there's no second
      // track to compare against. Filter at the data boundary so all downstream
      // consumers (count footer, action bar, map render) see only real groups.
      const validClusters = r.clusters.filter(c => Array.isArray(c.tracks) && c.tracks.length >= 2);
      if (import.meta.env.DEV && validClusters.length !== r.clusters.length) {
        console.warn(`[dup-scan] filtered ${r.clusters.length - validClusters.length} singleton cluster(s) (length < 2)`);
      }
      setDupClusters(validClusters);
      setDupTotalScanned(r.totalScanned);
      // Initialize actions with recommended defaults
      const acts: Record<string, ClusterDecision> = {};
      for (const c of validClusters) {
        const removals: Record<number, RemovalToggles> = {};
        c.tracks.forEach((t, i) => {
          if (i !== c.recommendedKeepIdx) {
            removals[i] = {
              removeFromRb: t.sources.includes("rb"),
              removeFromSr: t.sources.includes("sr"),
              moveToTrash:  false,
            };
          }
        });
        acts[c.id] = { keepIdx: c.recommendedKeepIdx, removals };
      }
      setDupActions(acts);
      setSelCluster(0);
      setDupPhase(r.clusters.length > 0 ? "review" : "done");
      if (dupTaskRef.current) {
        if (validClusters.length > 0) activity.markNeedsReview(dupTaskRef.current, `Review ${validClusters.length} duplicate group${validClusters.length === 1 ? "" : "s"}`, "health-duplicates", validClusters.length);
        else activity.markCompleted(dupTaskRef.current);
      }
    } catch (e: unknown) {
      if (import.meta.env.DEV) console.error("[dup-scan] error:", e);
      if (dupTaskRef.current) activity.markFailed(dupTaskRef.current, e instanceof Error ? e.message : String(e));
      setDupError(e instanceof Error ? e.message : String(e));
      setDupPhase("idle");
    }
  }, []);

  // Auto-start dup scan when navigating from completed overview analysis
  useEffect(() => {
    if (activeView === "health-duplicates" && scan.status === "done" && dupPhase === "idle" && counts.duplicates > 0) {
      startDupScan();
    }
  }, [activeView, scan.status, dupPhase, counts.duplicates, startDupScan]);

  // Change which track is "kept" in a cluster
  const changeKeep = useCallback((clusterId: string, newKeep: number) => {
    setDupActions(prev => {
      const cluster = dupClusters.find(c => c.id === clusterId);
      if (!cluster) return prev;
      const removals: Record<number, RemovalToggles> = {};
      cluster.tracks.forEach((t, i) => {
        if (i !== newKeep) {
          const old = prev[clusterId]?.removals[i];
          removals[i] = old || {
            removeFromRb: t.sources.includes("rb"),
            removeFromSr: t.sources.includes("sr"),
            moveToTrash:  false,
          };
        }
      });
      return { ...prev, [clusterId]: { keepIdx: newKeep, removals } };
    });
  }, [dupClusters]);

  // Toggle a removal flag
  const toggleRemoval = useCallback((clusterId: string, trackIdx: number, field: keyof RemovalToggles) => {
    setDupActions(prev => {
      const c = { ...prev[clusterId] };
      const r = { ...c.removals };
      const t = { ...r[trackIdx] };
      t[field] = !t[field];
      r[trackIdx] = t;
      c.removals = r;
      return { ...prev, [clusterId]: c };
    });
  }, []);

  // ── Bucket helpers ──────────────────────────────────────
  // addToBucket removed — bucket is populated via Auto Clean only now

  const removeFromBucket = useCallback((cid: string, idx: number) => {
    setBucket(prev => prev.filter(b => !(b.clusterId === cid && b.trackIdx === idx)));
  }, []);

  const toggleBucketItem = useCallback((cid: string, idx: number, field: "rekordbox" | "serato" | "trash") => {
    setBucket(prev => prev.map(b => {
      if (b.clusterId !== cid || b.trackIdx !== idx) return b;
      if (field === "trash") return { ...b, trashFile: !b.trashFile };
      return { ...b, removeFrom: { ...b.removeFrom, [field]: !b.removeFrom[field] } };
    }));
  }, []);

  const autoClean = useCallback((mode: AutoCleanMode) => {
    const items: BucketItem[] = [];
    for (const c of dupClusters) {
      const dec = dupActions[c.id];
      if (!dec) continue;
      c.tracks.forEach((t, i) => {
        if (i === dec.keepIdx) return;
        const removeFromRb = t.sources.includes("rb");
        const removeFromSr = t.sources.includes("sr");
        const allRefsRemoved =
          (!t.sources.includes("rb") || removeFromRb) &&
          (!t.sources.includes("sr") || removeFromSr);
        let trashFile = false;
        if (mode === "balanced" && allRefsRemoved) trashFile = true;
        if (mode === "aggressive") trashFile = true;
        items.push({
          clusterId: c.id, trackIdx: i, path: t.file_path,
          sources: [...t.sources],
          removeFrom: { rekordbox: removeFromRb, serato: removeFromSr },
          trashFile,
        });
      });
    }
    setBucket(items);
    setShowAutoClean(false);
    setBucketView(true);
  }, [dupClusters, dupActions]);

  // addSelectedToBucket removed — bucket is populated via Auto Clean only now

  const clearBucket = useCallback(() => {
    setBucket([]);
    setBucketView(false);
  }, []);

  const applyBucket = useCallback(async () => {
    if (bucket.length === 0) return;
    setDupPhase("applying");
    setDupError(null);
    setBucketView(false);
    const srPaths: string[] = [];
    const rbPaths: string[] = [];
    const trashPaths: string[] = [];
    const warnings: string[] = [];
    for (const item of bucket) {
      if (item.removeFrom.serato) srPaths.push(item.path);
      if (item.removeFrom.rekordbox) rbPaths.push(item.path);
      if (item.trashFile) {
        const stillInRb = item.sources.includes("rb") && !item.removeFrom.rekordbox;
        const stillInSr = item.sources.includes("sr") && !item.removeFrom.serato;
        if (stillInRb || stillInSr) {
          const fname = item.path.split("/").pop() || item.path;
          warnings.push(`Skipped trash: "${fname}" — still referenced by ${stillInRb ? "RB" : ""}${stillInRb && stillInSr ? "+" : ""}${stillInSr ? "SR" : ""}`);
        } else {
          trashPaths.push(item.path);
        }
      }
    }
    // Deduplicate paths — same file can appear in multiple bucket items
    const uniqueSr = [...new Set(srPaths)];
    const uniqueRb = [...new Set(rbPaths)];
    const uniqueTrash = [...new Set(trashPaths)];

    // C-14 preservation: build { removed_path → kept_path } so playlist refs
    // are migrated to the kept duplicate instead of being silently dropped.
    // Scoped to bucket's cluster IDs so unrelated decisions don't leak in.
    const bucketScope = new Set(bucket.map(item => item.clusterId));
    const substitutes = buildDupCleanupSubstitutes(dupClusters, dupActions, bucketScope);

    // Register with Activity so the app stays usable and progress is visible.
    cleanTaskRef.current = activity.addTask(
      "dup-clean",
      `Applying duplicate cleanup — ${bucket.length} item${bucket.length === 1 ? "" : "s"}`,
    );
    const cleanTaskId = cleanTaskRef.current;

    const res: ApplyResult = {
      seratoRemoved: 0, rekordboxExportPath: null, rekordboxRemoved: 0,
      filesTrashed: 0, errors: [...warnings], backupPaths: [],
    };
    let srBackupDir: string | null = null;
    let rbBackupDir: string | null = null;
    let cadenceSnap: string | null = null;
    const trashedPaths: string[] = [];
    try {
      if (uniqueSr.length > 0) {
        if (cleanTaskId) activity.updateTask(cleanTaskId, { progress: 10, detail: `Removing ${uniqueSr.length} from Serato` });
        try {
          const sr = await invoke<{ serato_backup_dir: string | null; cadence_snapshot: string | null; serato_db_removed: number; errors: string[] }>(
            "remove_serato_track_refs", { paths: uniqueSr, substitutes });
          res.seratoRemoved = sr.serato_db_removed;
          srBackupDir = sr.serato_backup_dir ?? null;
          if (!cadenceSnap) cadenceSnap = sr.cadence_snapshot ?? null;
          if (sr.serato_backup_dir) res.backupPaths.push(sr.serato_backup_dir);
          res.errors.push(...sr.errors);
        } catch (e: unknown) { res.errors.push(`Serato: ${e instanceof Error ? e.message : String(e)}`); }
      }
      if (uniqueRb.length > 0) {
        if (cleanTaskId) activity.updateTask(cleanTaskId, { progress: 40, detail: `Removing ${uniqueRb.length} from rekordbox` });
        try {
          const rb = await invoke<{ rekordbox_backup_dir: string | null; cadence_snapshot: string | null; rekordbox_removed: number; errors: string[] }>(
            "remove_rekordbox_track_refs", { paths: uniqueRb, substitutes });
          res.rekordboxRemoved = rb.rekordbox_removed;
          rbBackupDir = rb.rekordbox_backup_dir ?? null;
          if (!cadenceSnap) cadenceSnap = rb.cadence_snapshot ?? null;
          if (rb.rekordbox_backup_dir) res.backupPaths.push(rb.rekordbox_backup_dir);
          res.errors.push(...rb.errors);
        } catch (e: unknown) { res.errors.push(`rekordbox: ${e instanceof Error ? e.message : String(e)}`); }
      }
      if (uniqueTrash.length > 0) {
        if (cleanTaskId) activity.updateTask(cleanTaskId, { progress: 70, detail: `Moving ${uniqueTrash.length} file${uniqueTrash.length === 1 ? "" : "s"} to trash` });
        try {
          const tr = await invoke<{ files_trashed: string[]; files_trash_failed: string[]; errors: string[] }>(
            "trash_audio_files", { request: { paths: uniqueTrash, source: "both", also_remove_refs: false } });
          res.filesTrashed = tr.files_trashed.length;
          trashedPaths.push(...tr.files_trashed);
          res.errors.push(...tr.errors);
        } catch (e: unknown) { res.errors.push(`Trash: ${e instanceof Error ? e.message : String(e)}`); }
      }
      setDupApply(res);
      setBucket([]);
      setDupPhase("done");
      onRefreshCounts?.(); // Update sidebar badges after duplicate cleanup
      // Persist last-apply record
      persistLastApply({
        lastApplyAt: new Date().toISOString(),
        cadenceBackupPath: cadenceSnap,
        seratoBackupDir: srBackupDir,
        rekordboxBackupDir: rbBackupDir,
        rekordboxExportPath: null,
        trashedFiles: trashedPaths,
        summary: { seratoRemoved: res.seratoRemoved, rekordboxRemoved: res.rekordboxRemoved, filesTrashed: res.filesTrashed },
      });
      if (cleanTaskId) {
        const fatalErrors = res.errors.filter(e => !e.startsWith("Skipped trash:"));
        const summary = `Removed ${res.seratoRemoved} from Serato, ${res.rekordboxRemoved} from rekordbox, trashed ${res.filesTrashed}`;
        if (fatalErrors.length > 0) {
          activity.markNeedsReview(cleanTaskId, `Review ${fatalErrors.length} cleanup issue${fatalErrors.length === 1 ? "" : "s"}`, "health-duplicates", fatalErrors.length);
          activity.updateTask(cleanTaskId, { detail: summary });
        } else {
          activity.updateTask(cleanTaskId, { detail: summary });
          activity.markCompleted(cleanTaskId);
        }
        cleanTaskRef.current = null;
      }
    } catch (e: unknown) {
      if (cleanTaskId) {
        activity.markFailed(cleanTaskId, e instanceof Error ? e.message : String(e));
        cleanTaskRef.current = null;
      }
      setDupError(e instanceof Error ? e.message : String(e));
      setDupPhase("review");
    }
  }, [bucket, persistLastApply]);

  // Apply duplicate cleanup — scoped to selectedClusters, or current cluster if none selected
  const applyDupActions = useCallback(async (actionsOverride?: typeof dupActions) => {
    const actions = actionsOverride || dupActions;
    setDupPhase("applying");
    setDupError(null);
    const currentCluster = dupClusters[selCluster];
    const srPaths: string[] = [];
    const rbPaths: string[] = [];
    const trashPaths: string[] = [];
    const scopedEntries = selectedClusters.size > 0
      ? Object.entries(actions).filter(([cid]) => selectedClusters.has(cid))
      : currentCluster
        ? Object.entries(actions).filter(([cid]) => cid === currentCluster.id)
        : Object.entries(actions);
    for (const [cid, dec] of scopedEntries) {
      const cluster = dupClusters.find(c => c.id === cid);
      if (!cluster) continue;
      for (const [idx, rem] of Object.entries(dec.removals)) {
        const track = cluster.tracks[parseInt(idx)];
        if (!track) continue;
        if (rem.removeFromSr) srPaths.push(track.file_path);
        if (rem.removeFromRb) rbPaths.push(track.file_path);
        if (rem.moveToTrash)  trashPaths.push(track.file_path);
      }
    }
    // Deduplicate paths — same file can appear in multiple clusters
    const uniqueSr = [...new Set(srPaths)];
    const uniqueRb = [...new Set(rbPaths)];
    const uniqueTrash = [...new Set(trashPaths)];

    // C-14 preservation: build { removed_path → kept_path } scoped to the
    // same clusters whose paths are in this IPC call.
    const scopeIds = new Set(scopedEntries.map(([cid]) => cid));
    const substitutes = buildDupCleanupSubstitutes(dupClusters, actions, scopeIds);

    // Register with Activity so the app stays usable and progress is visible.
    const groupCount = scopedEntries.length;
    cleanTaskRef.current = activity.addTask(
      "dup-clean",
      `Applying duplicate cleanup — ${groupCount} group${groupCount === 1 ? "" : "s"}`,
    );
    const cleanTaskId = cleanTaskRef.current;

    const res: ApplyResult = {
      seratoRemoved: 0, rekordboxExportPath: null, rekordboxRemoved: 0,
      filesTrashed: 0, errors: [], backupPaths: [],
    };
    let srBackupDir2: string | null = null;
    let rbBackupDir2: string | null = null;
    let cadenceSnap2: string | null = null;
    const trashedPaths2: string[] = [];
    try {
      // 1. Serato removal
      if (uniqueSr.length > 0) {
        if (cleanTaskId) activity.updateTask(cleanTaskId, { progress: 10, detail: `Removing ${uniqueSr.length} from Serato` });
        try {
          const sr = await invoke<{
            serato_backup_dir: string | null; cadence_snapshot: string | null;
            serato_db_removed: number; errors: string[];
          }>("remove_serato_track_refs", { paths: uniqueSr, substitutes });
          res.seratoRemoved = sr.serato_db_removed;
          srBackupDir2 = sr.serato_backup_dir ?? null;
          if (!cadenceSnap2) cadenceSnap2 = sr.cadence_snapshot ?? null;
          if (sr.serato_backup_dir) res.backupPaths.push(sr.serato_backup_dir);
          res.errors.push(...sr.errors);
        } catch (e: unknown) { res.errors.push(`Serato: ${e instanceof Error ? e.message : String(e)}`); }
      }
      // 2. Rekordbox direct DB removal
      if (uniqueRb.length > 0) {
        if (cleanTaskId) activity.updateTask(cleanTaskId, { progress: 40, detail: `Removing ${uniqueRb.length} from rekordbox` });
        try {
          const rb = await invoke<{
            rekordbox_backup_dir: string | null; cadence_snapshot: string | null;
            rekordbox_removed: number; errors: string[];
          }>("remove_rekordbox_track_refs", { paths: uniqueRb, substitutes });
          res.rekordboxRemoved = rb.rekordbox_removed;
          rbBackupDir2 = rb.rekordbox_backup_dir ?? null;
          if (!cadenceSnap2) cadenceSnap2 = rb.cadence_snapshot ?? null;
          if (rb.rekordbox_backup_dir) res.backupPaths.push(rb.rekordbox_backup_dir);
          res.errors.push(...rb.errors);
        } catch (e: unknown) { res.errors.push(`rekordbox: ${e instanceof Error ? e.message : String(e)}`); }
      }
      // 3. Trash files
      if (uniqueTrash.length > 0) {
        if (cleanTaskId) activity.updateTask(cleanTaskId, { progress: 70, detail: `Moving ${uniqueTrash.length} file${uniqueTrash.length === 1 ? "" : "s"} to trash` });
        try {
          const tr = await invoke<{
            files_trashed: string[]; files_trash_failed: string[]; errors: string[];
          }>("trash_audio_files", { request: { paths: uniqueTrash, source: "both", also_remove_refs: false } });
          res.filesTrashed = tr.files_trashed.length;
          trashedPaths2.push(...tr.files_trashed);
          res.errors.push(...tr.errors);
        } catch (e: unknown) { res.errors.push(`Trash: ${e instanceof Error ? e.message : String(e)}`); }
      }
      setDupApply(res);
      setDupPhase("done");
      onRefreshCounts?.(); // Update sidebar badges after cleanup
      // Persist last-apply record
      persistLastApply({
        lastApplyAt: new Date().toISOString(),
        cadenceBackupPath: cadenceSnap2,
        seratoBackupDir: srBackupDir2,
        rekordboxBackupDir: rbBackupDir2,
        rekordboxExportPath: null,
        trashedFiles: trashedPaths2,
        summary: { seratoRemoved: res.seratoRemoved, rekordboxRemoved: res.rekordboxRemoved, filesTrashed: res.filesTrashed },
      });
      if (cleanTaskId) {
        const summary = `Removed ${res.seratoRemoved} from Serato, ${res.rekordboxRemoved} from rekordbox, trashed ${res.filesTrashed}`;
        if (res.errors.length > 0) {
          activity.markNeedsReview(cleanTaskId, `Review ${res.errors.length} cleanup issue${res.errors.length === 1 ? "" : "s"}`, "health-duplicates", res.errors.length);
          activity.updateTask(cleanTaskId, { detail: summary });
        } else {
          activity.updateTask(cleanTaskId, { detail: summary });
          activity.markCompleted(cleanTaskId);
        }
        cleanTaskRef.current = null;
      }
    } catch (e: unknown) {
      if (cleanTaskId) {
        activity.markFailed(cleanTaskId, e instanceof Error ? e.message : String(e));
        cleanTaskRef.current = null;
      }
      setDupError(e instanceof Error ? e.message : String(e));
      setDupPhase("review");
    }
  }, [dupActions, dupClusters, selCluster, selectedClusters, persistLastApply]);

  // ── Confirm-then-apply wrappers ─────────────────────────
  const confirmBeforeApplyBucket = useCallback(() => {
    if (bucket.length === 0) return;
    setConfirmModal({
      items: [...bucket],
      onConfirm: (items) => {
        setBucket(items); // update with user's trash toggle changes
        setConfirmModal(null);
        applyBucket();
      },
    });
  }, [bucket, applyBucket]);

  const confirmBeforeApplyDup = useCallback(() => {
    // Build BucketItem-style list — scoped to selected clusters, or current cluster if none selected
    const items: BucketItem[] = [];
    const currentCluster = dupClusters[selCluster];
    const scopedEntries = selectedClusters.size > 0
      ? Object.entries(dupActions).filter(([cid]) => selectedClusters.has(cid))
      : currentCluster
        ? Object.entries(dupActions).filter(([cid]) => cid === currentCluster.id)
        : Object.entries(dupActions);
    for (const [cid, dec] of scopedEntries) {
      const c = dupClusters.find(cl => cl.id === cid);
      if (!c) continue;
      for (const [idx, rem] of Object.entries(dec.removals)) {
        const t = c.tracks[parseInt(idx)];
        if (!t) continue;
        if (!rem.removeFromRb && !rem.removeFromSr && !rem.moveToTrash) continue;
        items.push({
          clusterId: cid, trackIdx: parseInt(idx), path: t.file_path,
          sources: [...t.sources],
          removeFrom: { rekordbox: rem.removeFromRb, serato: rem.removeFromSr },
          trashFile: rem.moveToTrash,
        });
      }
    }
    if (items.length === 0) return;
    setConfirmModal({
      items,
      onConfirm: (confirmedItems) => {
        // Sync trash changes back to dupActions (immutable update)
        const updated = { ...dupActions };
        for (const item of confirmedItems) {
          const dec = updated[item.clusterId];
          if (dec?.removals[item.trackIdx]) {
            const decCopy = { ...dec };
            decCopy.removals = { ...decCopy.removals };
            decCopy.removals[item.trackIdx] = { ...decCopy.removals[item.trackIdx], moveToTrash: item.trashFile };
            updated[item.clusterId] = decCopy;
          }
        }
        setDupActions(updated);
        setConfirmModal(null);
        applyDupActions(updated);
      },
    });
  }, [dupActions, dupClusters, selCluster, selectedClusters, applyDupActions]);

  // Count removals — scoped to selected clusters, or current cluster if none selected
  const dupRemovalCount = useMemo(() => {
    // Stream view: count across all clusters by default. When the user has
    // explicitly checked clusters, narrow to that set. (The old behavior
    // narrowed to selCluster — leftover from the sidebar UI — which made
    // the action bar read "1 duplicate to remove across 2050 groups".)
    const entries = selectedClusters.size > 0
      ? Object.entries(dupActions).filter(([cid]) => selectedClusters.has(cid))
      : Object.entries(dupActions);
    return entries.reduce((sum, [, dec]) => {
      return sum + Object.values(dec.removals).filter(r => r.removeFromRb || r.removeFromSr || r.moveToTrash).length;
    }, 0);
  }, [dupActions, selectedClusters]);

  // ── View transition key — triggers CSS animation on view change ──
  const viewKey = activeView === "health-duplicates" ? "dup"
    : activeView === "health-overview" ? `overview-${scan.status}`
    : activeView;

  // ── Duplicates drilldown ────────────────────────────────────
  if (activeView === "health-duplicates") {
    return (
      <div className="hp-dup-root hp-view-transition" key={viewKey}>
        {/* Hidden SVG defs for spinner gradient */}
        <svg width="0" height="0" style={{ position: "absolute" }}><defs><linearGradient id="dup-grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#E8A93E" /><stop offset="100%" stopColor="#D85C74" /></linearGradient></defs></svg>
        {/* Header bar — back + icon + restore/dev actions. The "Duplicates"
            title is already shown by the top toolbar, and the count anchor
            lives in the stream header below; both were redundant here. */}
        <div className="hp-dup-header">
          <button className="hp-dup-back" onClick={() => onNavigate("health-overview")} title="Back">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </button>
          <span className="hp-drill-icon" style={{ color: "var(--accent-orange)" }}>⧉</span>
          {dupPhase === "scanning" && (
            <span className="hp-dup-header-status">Scanning…</span>
          )}
          <div className="hp-dup-header-spacer" />
          {lastApply && (
            <button
              className="hp-drill-btn hp-drill-btn-secondary hp-restore-btn"
              onClick={() => { setShowRestoreModal(true); setRestoreResult(null); setRestoreTrash(false); }}
            >
              Restore Previous
              <span
                className="hp-restore-ts"
                style={(Date.now() - new Date(lastApply.lastApplyAt).getTime()) > 7 * 86400000 ? { color: "var(--amber)" } : undefined}
              >
                {new Date(lastApply.lastApplyAt).toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
              </span>
            </button>
          )}
          {import.meta.env.DEV && dupPhase === "review" && dupClusters.length > 0 && (
            <button
              className="hp-drill-btn hp-drill-btn-secondary"
              title="Export an XML file that removes flagged duplicates when imported into rekordbox"
              onClick={async () => {
                // Gather all non-keeper paths from all clusters
                const pathsToRemove: string[] = [];
                for (const c of dupClusters) {
                  c.tracks.forEach((t, i) => {
                    if (i !== c.recommendedKeepIdx && t.file_path) pathsToRemove.push(t.file_path);
                  });
                }
                if (pathsToRemove.length === 0) { toast.info("No duplicates to export"); return; }
                // NOTE: rekordbox cleanup XML export is on a stale path.
                // Current rekordbox direction is the direct DB-file workflow
                // (remove_rekordbox_track_refs, used by the main Apply
                // Cleanup flow which IS routed through Activity). This
                // button is intentionally NOT routed through Activity —
                // we do not extend stale paths. The button's eventual
                // removal lives in product work outside this lane.
                try {
                  const res = await invoke<{ export_path: string; tracks_removed: number; errors: string[] }>(
                    "export_rekordbox_cleanup_xml", { request: { paths_to_remove: pathsToRemove } }
                  );
                  toast.success(`Cleanup XML exported — ${res.tracks_removed} tracks`, res.export_path);
                } catch (e) {
                  toast.error("XML export failed", e instanceof Error ? e.message : String(e));
                }
              }}
            >
              Export RB Cleanup XML
            </button>
          )}
        </div>

        {/* Review hint folded into the stream header below, not a standalone row. */}

        {/* Idle — prompt to scan, or blank while auto-start fires from warm cache */}
        {dupPhase === "idle" && (
          scan.status === "done" && counts.duplicates > 0 ? (
            null /* Auto-start effect fires immediately; cached result returns in <50ms */
          ) : (
            <div className="hp-dup-empty">
              <div className="hp-dup-empty-icon">⧉</div>
              <div className="hp-dup-empty-title">Find Duplicate Tracks</div>
              <div className="hp-dup-empty-desc">
                Scan your rekordbox and Serato libraries for identical tracks across different file paths.
              </div>
              {dupError && <div className="hp-dup-error">{dupError}</div>}
              <button className="hp-drill-btn hp-drill-btn-primary" onClick={startDupScan}>
                Scan for Duplicates
              </button>
            </div>
          )
        )}

        {/* Scanning */}
        {dupPhase === "scanning" && (
          <div className="hp-dup-empty">
            <ActivityRunningBanner label="Scanning libraries for duplicates. You can keep working — this will finish on its own." />
            <svg className="hp-dup-spinner" width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="none" strokeWidth="3" stroke="rgba(255,255,255,0.08)" /><circle cx="20" cy="20" r="17" fill="none" strokeWidth="3" stroke="url(#dup-grad)" strokeLinecap="round" strokeDasharray="53 54"><animateTransform attributeName="transform" type="rotate" from="0 20 20" to="360 20 20" dur="0.8s" repeatCount="indefinite" /></circle></svg>
            <div className="hp-dup-empty-title">Scanning Libraries…</div>
            <div className="hp-dup-empty-desc">
              Comparing tracks across rekordbox and Serato by title, artist, BPM, key, and duration.
            </div>
          </div>
        )}

        {/* Applying */}
        {dupPhase === "applying" && (
          <div className="hp-dup-empty">
            <ActivityRunningBanner />
            <svg className="hp-dup-spinner" width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="none" strokeWidth="3" stroke="rgba(255,255,255,0.08)" /><circle cx="20" cy="20" r="17" fill="none" strokeWidth="3" stroke="url(#dup-grad)" strokeLinecap="round" strokeDasharray="53 54"><animateTransform attributeName="transform" type="rotate" from="0 20 20" to="360 20 20" dur="0.8s" repeatCount="indefinite" /></circle></svg>
            <div className="hp-dup-empty-title">Applying Changes…</div>
            <div className="hp-dup-empty-desc">
              Backing up databases, removing references, and cleaning up files.
            </div>
          </div>
        )}

        {/* Auto Clean panel */}
        {showAutoClean && dupPhase === "review" && (
          <div className="hp-auto-panel">
            <div className="hp-auto-panel-head">
              <span className="hp-auto-panel-title">Auto Clean Mode</span>
              <button className="hp-dup-back" onClick={() => setShowAutoClean(false)} title="Close">
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M4 4L12 12M12 4L4 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
              </button>
            </div>
            <div className="hp-auto-modes">
              {([
                { key: "conservative" as const, label: "Conservative", desc: "Remove from library only — files stay on disk. Safest option, nothing is permanently deleted." },
                { key: "balanced" as const, label: "Balanced", desc: "Remove library references and trash files only when all references are gone. Good default." },
                { key: "aggressive" as const, label: "Aggressive", desc: "Trash duplicate files more aggressively. Safety checks still apply — no files outside your library are touched." },
              ]).map(m => (
                <label key={m.key} className={`hp-auto-mode${autoCleanMode === m.key ? " active" : ""}`}>
                  <input type="radio" name="autoCleanMode" checked={autoCleanMode === m.key}
                    onChange={() => setAutoCleanMode(m.key)} />
                  <div>
                    <div className="hp-auto-mode-label">{m.label}</div>
                    <div className="hp-auto-mode-desc">{m.desc}</div>
                  </div>
                </label>
              ))}
            </div>
            <button className="hp-drill-btn hp-drill-btn-primary" onClick={() => setAutoCleanConsent(autoCleanMode)}>
              Stage for Cleanup
            </button>
          </div>
        )}

        {/* Review — single-stream cluster cards (rewritten in Duplicates Slice 1).
            Each cluster is a self-contained card; user picks Keep on a row by
            click. No sidebar, no nav arrows, no per-cluster click-through. */}
        {dupPhase === "review" && dupClusters.length > 0 && !bucketView && (
          <div className="hp-dup-stream">
            <div className="hp-dup-stream-header">
              <span className="hp-dup-stream-count">{dupClusters.length}</span>
              <span className="hp-dup-stream-label">duplicate group{dupClusters.length !== 1 ? "s" : ""}</span>
              <span className="hp-dup-stream-meta">
                {dupTotalScanned.toLocaleString()} scanned · matched on title, artist, BPM
              </span>
              <span className="hp-dup-stream-hint">
                Choose which copy to keep before applying changes.
              </span>
            </div>

            <div className="hp-dup-stream-list">
              {dupClusters.map(cl => {
                const act = dupActions[cl.id];
                // Defense-in-depth: even though singletons are filtered at
                // load time, render still requires a real duplicate group
                // (>=2 tracks) and a populated action. A cluster with one
                // track has no second copy to remove and produces an
                // empty-looking row.
                if (!act || !cl.tracks?.length || cl.tracks.length < 2) return null;
                return (
                  <div key={cl.id} className="hp-dup-card">
                    <div className="hp-dup-card-head">
                      <div className="hp-dup-card-title">{cl.tracks[0]?.title || "(untitled)"}</div>
                      <div className="hp-dup-card-artist">{cl.tracks[0]?.artist || "—"}</div>
                      <div className="hp-dup-card-meta">{cl.tracks.length} copies in this group</div>
                    </div>
                    <div className="hp-dup-card-tracks">
                      {cl.tracks.map((t, i) => {
                        const isKeep = act.keepIdx === i;
                        const rem    = act.removals[i];
                        return (
                          <div
                            key={`${cl.id}:${i}`}
                            className={`hp-dup-candidate${isKeep ? " keep" : " remove"}`}
                            onClick={() => { if (!isKeep) changeKeep(cl.id, i); }}
                            style={{ cursor: isKeep ? "default" : "pointer" }}
                          >
                            <div className="hp-dup-status-col">
                              {isKeep ? (
                                <span className="hp-dup-status-keep">✓ Keep</span>
                              ) : (
                                <span className="hp-dup-status-remove">Remove</span>
                              )}
                            </div>
                            <div className="hp-dup-info">
                              <div className="hp-dup-info-row">
                                <span className="hp-dup-info-bpm">{t.bpm || "—"} BPM</span>
                                <span className="hp-dup-info-key" style={{ color: camelotColor(t.key), background: `${camelotColor(t.key)}15`, borderColor: `${camelotColor(t.key)}25` }}>{t.key || "—"}</span>
                                <span className="hp-dup-info-dur">{t.duration || "—"}</span>
                                {t.bitrate && <span className="hp-dup-info-br">{t.bitrate}k</span>}
                                {t.sources.map(s => (
                                  <span key={s} className="chip-source" data-source={s === "rb" ? "rekordbox" : "serato"}>
                                    {s === "rb" ? "RB" : "SR"}
                                  </span>
                                ))}
                              </div>
                              <div className="hp-dup-info-path" title={t.file_path}>
                                {t.file_path.split("/").slice(-2).join("/")}
                              </div>
                            </div>
                            {!isKeep && rem && (
                              <div className="hp-dup-trash-col" onClick={e => e.stopPropagation()}>
                                <label className="hp-dup-toggle hp-dup-toggle-trash" title="Also delete the file from disk">
                                  <input type="checkbox" checked={rem.moveToTrash}
                                    onChange={() => toggleRemoval(cl.id, i, "moveToTrash")} />
                                  <span className="hp-dup-toggle-label">Trash</span>
                                </label>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hp-dup-actionbar">
              {dupError && <div className="hp-dup-error">{dupError}</div>}
              <div className="hp-dup-actionbar-summary">
                {dupRemovalCount} duplicate{dupRemovalCount !== 1 ? "s" : ""} to remove across {dupClusters.length} group{dupClusters.length !== 1 ? "s" : ""}
              </div>
              <div className="hp-dup-actionbar-btns">
                <button className="hp-drill-btn hp-drill-btn-secondary" onClick={startDupScan}>
                  Re-scan
                </button>
                <UpgradeGate feature="duplicateRemoval" plan="pro">
                  <button
                    className="hp-drill-btn hp-drill-btn-primary"
                    disabled={dupRemovalCount === 0}
                    onClick={confirmBeforeApplyDup}
                  >
                    Clean All ({dupRemovalCount})
                  </button>
                </UpgradeGate>
              </div>
            </div>
          </div>
        )}

        {/* Bucket review */}
        {dupPhase === "review" && dupClusters.length > 0 && bucketView && (
          <div className="hp-bucket-review">
            <div className="hp-bucket-review-head">
              <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => setBucketView(false)}>
                ← Duplicates
              </button>
              <span className="hp-bucket-review-title">Review Bucket</span>
              <span className="hp-bucket-review-count">{bucket.length} item{bucket.length !== 1 ? "s" : ""}</span>
            </div>
            <div className="hp-bucket-review-list">
              {bucket.length === 0 ? (
                <div className="hp-dup-empty" style={{ padding: 40 }}>
                  <div className="hp-dup-empty-title">Bucket is Empty</div>
                  <div className="hp-dup-empty-desc">
                    Add items from the duplicates view or use Auto Clean to fill the bucket.
                  </div>
                </div>
              ) : (
                bucket.map(item => {
                  const bCluster = dupClusters.find(c => c.id === item.clusterId);
                  const bTrack   = bCluster?.tracks[item.trackIdx];
                  return (
                    <div key={`${item.clusterId}:${item.trackIdx}`} className="hp-bucket-item">
                      <div className="hp-bucket-item-info">
                        <div className="hp-bucket-item-title">{bTrack?.title || "Unknown"}</div>
                        <div className="hp-bucket-item-artist">{bTrack?.artist || ""}</div>
                        <div className="hp-bucket-item-path" title={item.path}>
                          {item.path.split("/").slice(-2).join("/")}
                        </div>
                      </div>
                      <div className="hp-bucket-item-toggles">
                        {item.sources.includes("rb") && (
                          <label className="hp-dup-toggle">
                            <input type="checkbox" checked={item.removeFrom.rekordbox}
                              onChange={() => toggleBucketItem(item.clusterId, item.trackIdx, "rekordbox")} />
                            <span className="hp-dup-toggle-label">RB</span>
                          </label>
                        )}
                        {item.sources.includes("sr") && (
                          <label className="hp-dup-toggle">
                            <input type="checkbox" checked={item.removeFrom.serato}
                              onChange={() => toggleBucketItem(item.clusterId, item.trackIdx, "serato")} />
                            <span className="hp-dup-toggle-label">SR</span>
                          </label>
                        )}
                        <label className="hp-dup-toggle hp-dup-toggle-trash">
                          <input type="checkbox" checked={item.trashFile}
                            onChange={() => toggleBucketItem(item.clusterId, item.trackIdx, "trash")} />
                          <span className="hp-dup-toggle-label">Trash</span>
                        </label>
                      </div>
                      <button className="hp-bucket-remove-btn"
                        onClick={() => removeFromBucket(item.clusterId, item.trackIdx)}
                        title="Remove from bucket">✕</button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Bucket bar */}
        {dupPhase === "review" && (bucket.length > 0 || bucketView) && (
          <div className="hp-bucket-bar">
            <div className="hp-bucket-bar-info">
              <span className="hp-bucket-bar-num">{bucket.length}</span>
              {" "}item{bucket.length !== 1 ? "s" : ""} in bucket
            </div>
            <div className="hp-bucket-bar-btns">
              {!bucketView && (
                <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => setBucketView(true)}>
                  Review Bucket
                </button>
              )}
              <button className="hp-drill-btn hp-drill-btn-secondary" onClick={clearBucket}>
                Clear
              </button>
              <UpgradeGate feature="duplicateRemoval" plan="pro">
                <button className="hp-drill-btn hp-drill-btn-primary" disabled={bucket.length === 0} onClick={confirmBeforeApplyBucket}>
                  Apply Bucket
                </button>
              </UpgradeGate>
            </div>
          </div>
        )}

        {/* Done — results (rewritten in Duplicates Slice 1 to Health-Complete bar). */}
        {dupPhase === "done" && (
          <div className="hp-dup-empty">
            {dupApply ? (
              <>
                <div className="hp-done-hero">
                  <div className="hp-done-check">
                    <svg width="44" height="44" viewBox="0 0 44 44" fill="none" aria-hidden="true">
                      <circle cx="22" cy="22" r="20" stroke="rgba(40,200,64,0.25)" strokeWidth="2" />
                      <circle cx="22" cy="22" r="20" stroke="#28c840" strokeWidth="2" strokeDasharray="126" strokeDashoffset="0" strokeLinecap="round" transform="rotate(-90 22 22)" />
                      <path d="M14 22.5L19.5 28L30 17" stroke="#28c840" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </div>
                  <div className="hp-done-title">Cleanup complete</div>
                </div>

                <div className="hp-done-summary">
                  {dupApply.seratoRemoved > 0 && (
                    <div className="hp-done-item">
                      <span className="chip-source" data-source="serato">SR</span>
                      <span className="hp-done-item-text">
                        {dupApply.seratoRemoved} track{dupApply.seratoRemoved !== 1 ? "s" : ""} removed
                      </span>
                      <span className="hp-done-item-note">Applied</span>
                    </div>
                  )}
                  {dupApply.rekordboxRemoved > 0 && (
                    <div className="hp-done-item">
                      <span className="chip-source" data-source="rekordbox">RB</span>
                      <span className="hp-done-item-text">
                        {dupApply.rekordboxRemoved} track{dupApply.rekordboxRemoved !== 1 ? "s" : ""} removed from rekordbox
                      </span>
                    </div>
                  )}
                  {dupApply.filesTrashed > 0 && (
                    <div className="hp-done-item">
                      <span className="hp-done-item-icon" aria-hidden="true">
                        <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                          <path d="M3 5h10M6 5V3.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V5M5 5l.5 8a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1L11 5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </span>
                      <span className="hp-done-item-text">
                        {dupApply.filesTrashed} file{dupApply.filesTrashed !== 1 ? "s" : ""} moved to Trash
                      </span>
                    </div>
                  )}
                </div>

                {dupApply.errors.length > 0 && (
                  <div className="hp-done-errors">
                    {dupApply.errors.slice(0, 3).map((e, i) => <div key={i} className="hp-done-error-line">{e}</div>)}
                  </div>
                )}

                {dupApply.backupPaths.length > 0 && (
                  <div className="hp-done-backup-band">
                    <div className="hp-done-backup-text">
                      <strong>Backup saved.</strong> You can restore the previous state anytime.
                    </div>
                    <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => setShowRestoreModal(true)}>
                      Restore previous
                    </button>
                  </div>
                )}

                <div className="hp-done-actions">
                  <button className="hp-drill-btn hp-drill-btn-secondary" onClick={startDupScan}>
                    Scan again
                  </button>
                  <button className="hp-drill-btn hp-drill-btn-primary" onClick={() => { setDupPhase("idle"); setDupApply(null); setDupClusters([]); }}>
                    Done
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="hp-done-hero">
                  <div className="hp-done-check">
                    <svg width="44" height="44" viewBox="0 0 44 44" fill="none" aria-hidden="true">
                      <circle cx="22" cy="22" r="20" stroke="rgba(40,200,64,0.25)" strokeWidth="2" />
                      <path d="M14 22.5L19.5 28L30 17" stroke="#28c840" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </div>
                  <div className="hp-done-title">No duplicates found</div>
                </div>
                <div className="hp-done-empty-desc">
                  Scanned {dupTotalScanned.toLocaleString()} tracks — your library is clean.
                </div>
                <div className="hp-done-actions">
                  <button className="hp-drill-btn hp-drill-btn-secondary" onClick={startDupScan}>
                    Scan again
                  </button>
                  <button className="hp-drill-btn hp-drill-btn-primary" onClick={() => { setDupPhase("idle"); onNavigate("health-overview"); }}>
                    Back to Overview
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* ── Restore Previous modal ─────────────────────────── */}
        {showRestoreModal && lastApply && (
          <div className="hp-restore-overlay" onClick={() => !restoring && setShowRestoreModal(false)}>
            <div className="hp-restore-dialog" onClick={e => e.stopPropagation()}>
              {!restoreResult ? (
                <>
                  <div className="hp-restore-dialog-title">Restore previous state?</div>
                  <div className="hp-restore-dialog-body">
                    <p>
                      This will attempt to undo the cleanup applied on{" "}
                      <strong
                        style={(Date.now() - new Date(lastApply.lastApplyAt).getTime()) > 7 * 86400000 ? { color: "var(--amber)" } : undefined}
                      >
                        {new Date(lastApply.lastApplyAt).toLocaleString()}
                      </strong>
                      .
                    </p>
                    {lastApply.seratoBackupDir && (
                      <div className="hp-restore-item">
                        <span className="chip-source" data-source="serato">SR</span>
                        Restore Serato database from backup
                      </div>
                    )}
                    {(lastApply.rekordboxBackupDir || lastApply.rekordboxExportPath) && (
                      <div className="hp-restore-item">
                        <span className="chip-source" data-source="rekordbox">RB</span>
                        rekordbox: manual re-import required (encrypted DB)
                      </div>
                    )}
                    {lastApply.trashedFiles.length > 0 && (
                      <label className="hp-restore-trash-toggle">
                        <input type="checkbox" checked={restoreTrash} onChange={() => setRestoreTrash(v => !v)} />
                        <span>Also attempt to restore {lastApply.trashedFiles.length} file{lastApply.trashedFiles.length !== 1 ? "s" : ""} from Trash</span>
                      </label>
                    )}
                    <p className="hp-restore-note">
                      Backups are best-effort. Some changes may not be fully reversible.
                    </p>
                  </div>
                  {restoring && (
                    <ActivityRunningBanner label="Restoring backup. You can keep working — this will finish on its own." />
                  )}
                  <div className="hp-restore-actions">
                    <button className="hp-restore-btn-cancel" onClick={() => setShowRestoreModal(false)} disabled={restoring}>
                      Cancel
                    </button>
                    <button className="hp-restore-btn-confirm" onClick={doRestore} disabled={restoring}>
                      {restoring ? "Restoring…" : "Restore"}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="hp-restore-dialog-title">
                    {restoreResult.ok ? "Restore Complete" : "Restore Completed with Issues"}
                  </div>
                  <div className="hp-restore-dialog-body">
                    {restoreResult.messages.map((m, i) => (
                      <div key={i} className={`hp-restore-msg${m.toLowerCase().includes("error") || m.toLowerCase().includes("failed") ? " hp-restore-msg-err" : ""}`}>
                        {m}
                      </div>
                    ))}
                  </div>
                  <div className="hp-restore-actions">
                    <button className="hp-restore-btn-confirm" onClick={() => setShowRestoreModal(false)}>
                      Done
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Confirmation modal */}
        {confirmModal && (
          <ConfirmCleanupModal
            items={confirmModal.items}
            onConfirm={confirmModal.onConfirm}
            onCancel={() => setConfirmModal(null)}
          />
        )}

        {/* Auto-clean consent dialog */}
        {autoCleanConsent && (
          <AutoCleanConsentModal
            mode={autoCleanConsent}
            clusterCount={dupClusters.length}
            onConfirm={() => {
              autoClean(autoCleanConsent);
              setAutoCleanConsent(null);
            }}
            onCancel={() => setAutoCleanConsent(null)}
          />
        )}

      </div>
    );
  }

  // ── Health drill-down views (quality, missing tags, missing files, orphans, metadata) ──
  if (activeView !== "health-overview" && (activeView as string) !== "health-duplicates") {
    return (
      <div className="hp-view-transition" key={viewKey}>
        <HealthDrilldown
          activeView={activeView}
          onBack={() => onNavigate("health-overview")}
          onNavigate={onNavigate}
          onEditTrackTags={onEditTrackTags}
          onEnrichTrack={onEnrichTrack}
          onRefreshCounts={onRefreshCounts}
          totalTracks={totalTracks}
        />
      </div>
    );
  }

  return (
    <div className="hp-view-transition" key={viewKey} style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>

      {/* ── Idle — vinyl hero welcome screen ── */}
      {scan.status === "idle" && (
        <div className="hp-welcome" ref={welcomeRef}>
          {/* Rich background */}
          <div className="hp-welcome-bg" />

          {/* Vinyl */}
          <TurntableVinyl />

          {/* Text block */}
          <div className="hp-welcome-body">
            <div className="hp-welcome-eyebrow">Your Library</div>
            <h1 className="hp-welcome-title">Ready to Analyze</h1>
            <p className="hp-welcome-subtitle">
              {totalTracks > 0
                ? <><strong>{totalTracks.toLocaleString()}</strong> tracks across your DJ libraries</>
                : "Connect a library to get started"}
            </p>

            {/* What gets checked — 3x2 balanced grid */}
            <div className="hp-welcome-checks">
              {["Missing Files", "Duplicates", "Low Quality", "Missing Tags", "Stale Tracks", "Sync Conflicts"].map(label => (
                <div key={label} className="hp-check-row">
                  <div className="hp-check-dot" />
                  <span>{label}</span>
                </div>
              ))}
            </div>

            <button className="hp-welcome-btn" onClick={onStartScan}>
              Analyze Library
            </button>
          </div>

        </div>
      )}

      {/* ── Scanning ── */}
      {scan.status === "running" && (
        <div className="hp-scan">
          <ScanRing progress={scan.progress} />
          <div className="hp-scan-label">
            <div className="hp-scan-title">Scanning your library</div>
            <div className="hp-scan-phase">{scan.phase}</div>
          </div>
          <div className="hp-scan-hint">
            Feel free to explore — the scan continues in the background.
          </div>
        </div>
      )}

      {/* ── Results — mockup-style layout ── */}
      {isDone && (() => {
        // Weighted score: each category gets equal weight (100/6 pts)
        const catKeys = RESULT_CARDS.map(c => c.key);
        const catWeight = 100 / catKeys.length;
        const totalIssuesRaw = catKeys.reduce((sum, k) => sum + (counts[k] ?? 0), 0);
        // Use totalTracks if available; otherwise derive from scan results
        const effectiveTotal = totalTracks > 0
          ? totalTracks
          : Math.max(...catKeys.map(k => counts[k] ?? 0), 1);
        const healthScore = totalIssuesRaw === 0 ? 100 : Math.round(catKeys.reduce((sum, k) => {
              const affected = counts[k] ?? 0;
              const ratio = Math.min(affected / effectiveTotal, 1);
              return sum + catWeight * (1 - ratio);
            }, 0));
        const totalIssues = catKeys.reduce((sum, k) => sum + (counts[k] ?? 0), 0);
        const issueAreas = RESULT_CARDS.filter(c => (counts[c.key] ?? 0) > 0).length;
        const verdict = healthScore >= 80 ? "Looking Good" : healthScore >= 50 ? "Needs Work" : healthScore > 25 ? "Needs Attention" : "Critical";
        const verdictColor = healthScore >= 80 ? "var(--status-ok)" : healthScore >= 50 ? "#E8A93E" : healthScore > 25 ? "#fb923c" : "#ef4444";
        const summary = totalIssues === 0
          ? "Your library is in perfect shape."
          : `${totalIssues.toLocaleString()} issue${totalIssues !== 1 ? "s" : ""} across ${issueAreas} area${issueAreas !== 1 ? "s" : ""}`;
        return (
          <div className="hp-ov">
            <div className="hp-ov-bg" />
            <div className="hp-ov-well">
              {/* Hero — score + verdict inline */}
              <div className="hp-ov-hero">
                <ScoreRing score={healthScore} />
                <div className="hp-ov-verdict" style={{ color: verdictColor }}>{verdict}</div>
                <div className="hp-ov-sub">{summary}</div>
              </div>

              {totalIssues === 0 ? (
                /* All healthy — celebration state */
                <div className="hp-ov-allclear">
                  <div className="hp-ov-allclear-checks">
                    {RESULT_CARDS.map(card => (
                      <div key={card.view} className="hp-ov-allclear-item">
                        <span className="hp-ov-allclear-check">✓</span>
                        <span>{card.label}</span>
                        <span className="hp-ov-allclear-status">{card.resultFn(0)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {/* Repair queue — ordered by priority */}
                  <div className="hp-ov-queue-header">Recommended repair order</div>
                  <div className="hp-ov-grid">
                    {RESULT_CARDS.map((card, idx) => {
                      const count = counts[card.key] ?? 0;
                      const hasIssues = count > 0;
                      return (
                        <div key={card.view}
                          className={`hp-ov-card${hasIssues ? " hp-ov-card--issue" : " hp-ov-card--clean"}`}
                          onClick={() => onNavigate(card.view)}
                          style={{ "--cc": card.color, "--cc-rgb": hexToRgb(card.color) } as React.CSSProperties}
                        >
                          {hasIssues && <div className="hp-ov-card-step">{idx + 1}</div>}
                          <div className="hp-ov-card-icon">{card.icon}</div>
                          <span className="hp-ov-card-label">{card.label}</span>
                          <div className="hp-ov-card-val">{count.toLocaleString()}</div>
                          <div className="hp-ov-card-desc">{card.resultFn(count)}</div>
                          {hasIssues && (
                            <>
                              <div className="hp-ov-card-reason">{card.reason}</div>
                              <div className="hp-ov-card-action">{card.action} &rarr;</div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
              <button className="hp-ov-rescan" onClick={onStartScan}>Re-scan Library</button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
