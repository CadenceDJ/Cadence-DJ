import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useTaskCenterAPI } from "../lib/TaskCenterContext";
import { useToast } from "../components/Toast";
import "./OrganizePanel.css";
import BetaNote from "../components/BetaNote";
import { ActivityRunningBanner } from "../components/ActivityRunningBanner";
import UpgradeGate from "../components/UpgradeGate";
import { RekordboxLogo, SeratoLogo } from "../components/DJLogos";
import {
  selectionAfterRowClick,
  pruneSelectionToVisibleIds,
  getApplicableConflictIds,
  headerCheckboxState,
  type ClickModifiers,
  type HeaderCheckboxState,
} from "../lib/organizeSelection";
import {
  buildConflictResolutionMapForSource,
  conflictResolutionForRow,
  organizeRowId,
  type OrganizeRowId,
} from "../lib/organizeIdentity";

// ── Slice 1 helpers — elapsed-time formatting + home-dir expansion. ──
// home-dir derivation mirrors the pattern used in HealthPanel:760-762.

function homeDirFromAbsolute(abs?: string | null): string | null {
  if (!abs) return null;
  const parts = abs.split("/");
  if (parts.length >= 3 && parts[1] === "Users") return `/${parts[1]}/${parts[2]}`;
  return null;
}

function expandHome(path: string, home: string | null): string | null {
  if (!path) return null;
  if (path === "~" && home) return home;
  if (path.startsWith("~/") && home) return `${home}/${path.slice(2)}`;
  if (path.startsWith("/")) return path;
  return null;
}

function formatElapsed(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "0s";
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  if (min < 60) return sec > 0 ? `${min}m ${sec}s` : `${min}m`;
  const hr = Math.floor(min / 60);
  const remMin = min % 60;
  return remMin > 0 ? `${hr}h ${remMin}m` : `${hr}h`;
}

const NORMAL_ROW_HEIGHT = 56;   // px per standard row
const CONFLICT_ROW_HEIGHT = 118; // conflicts need room for trust-critical controls
const OVERSCAN = 10;            // extra rows above/below viewport

// ── Types ──────────────────────────────────────────────────────────────────

type LibrarySource = "rekordbox" | "serato" | "both";
type ConflictResolution = "skip" | "overwrite" | "rename";

interface MoveItem {
  track_id:          number;
  title:             string;
  artist:            string;
  current_path:      string;
  dest_path:         string;
  artist_folder:     string;
  flagged_no_artist: boolean;
  filename:          string;
  current_location:  string;
  has_conflict:      boolean;
  source:            string;
}
interface PreviewSummary {
  total:             number;
  flagged_count:     number;
  conflict_count:    number;
  already_organized: number;
  missing:           number;
  dest_root:         string;
  source:            string;
}
interface PreviewPage {
  rows:   MoveItem[];
  total:  number;
  offset: number;
}
const PAGE_SIZE = 100;
interface OrgResult {
  moved:             number;
  skipped:           number;
  errors:            { path?: string; source?: string; error: string }[];
  flagged_no_artist: number;
  rekordbox_updated: number;
  serato_updated:    number;
  backup_path?:      string;
  cancelled?:        boolean;
}
interface Props {
  onUnknownArtistsFlagged: (count: number) => void;
}

type Filter = "all" | "unknown" | "conflicts" | "desktop" | "downloads" | "other";
type Stage  = "pick" | "loading" | "ready" | "conflicts" | "moving" | "done";

// ── Icons ──────────────────────────────────────────────────────────────────

const ArrowIcon    = () => <svg width="11" height="11" viewBox="0 0 11 11" fill="none"><path d="M1.5 5.5 L9.5 5.5 M6.5 2.5 L9.5 5.5 L6.5 8.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>;
const CheckMark    = () => <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M2 5 L4 7 L8 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>;
const DashMark     = () => <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M2.5 5 L7.5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>;
const WarnIcon     = () => <svg width="11" height="11" viewBox="0 0 11 11" fill="none"><path d="M5.5 1 L10 9.5 L1 9.5 Z" stroke="var(--amber)" strokeWidth="1.1" fill="none" strokeLinejoin="round"/><path d="M5.5 4.5 L5.5 7 M5.5 8 L5.5 8.3" stroke="var(--amber)" strokeWidth="1.2" strokeLinecap="round"/></svg>;
const CheckCircle  = () => <svg width="11" height="11" viewBox="0 0 11 11" fill="none"><circle cx="5.5" cy="5.5" r="4.3" stroke="var(--green)" strokeWidth="1.1"/><path d="M3.2 5.5 L4.7 7 L7.8 4" stroke="var(--green)" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>;
const ConflictIcon = () => <svg width="11" height="11" viewBox="0 0 11 11" fill="none"><circle cx="5.5" cy="5.5" r="4.3" stroke="var(--red,#f44)" strokeWidth="1.1"/><path d="M5.5 3 L5.5 6 M5.5 7.5 L5.5 8" stroke="var(--red,#f44)" strokeWidth="1.3" strokeLinecap="round"/></svg>;

function organizeRowHeight(row: MoveItem): number {
  return row.has_conflict ? CONFLICT_ROW_HEIGHT : NORMAL_ROW_HEIGHT;
}

function sourceDisplayName(source: string): string {
  return source === "serato" ? "Serato" : "rekordbox";
}

function SourceChip({ source }: { source: string }) {
  const normalized = source === "serato" ? "serato" : "rekordbox";
  return (
    <span className={`org-source-chip org-source-chip--${normalized}`}>
      {sourceDisplayName(source)}
    </span>
  );
}

// ── Virtualized table ─────────────────────────────────────────────────────

function VirtualTable({
  rows,
  resolutions,
  setResolution,
  onLoadMore,
  loadingMore,
  selectedIds,
  onRowClick,
  headerState,
  onHeaderClick,
}: {
  rows: MoveItem[];
  resolutions: Record<string, ConflictResolution>;
  setResolution: (row: MoveItem, r: ConflictResolution) => void;
  onLoadMore?: () => void;
  loadingMore?: boolean;
  selectedIds: ReadonlySet<OrganizeRowId>;
  onRowClick: (rowId: OrganizeRowId, modifiers: ClickModifiers) => void;
  headerState: HeaderCheckboxState;
  onHeaderClick: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [containerHeight, setContainerHeight] = useState(400);
  const prevRowCountRef = useRef(rows.length);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setContainerHeight(entry.contentRect.height));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Reset scroll to top when filtered row count changes (filter was applied)
  useEffect(() => {
    if (rows.length !== prevRowCountRef.current) {
      prevRowCountRef.current = rows.length;
      if (containerRef.current) {
        containerRef.current.scrollTop = 0;
        setScrollTop(0);
      }
    }
  }, [rows.length]);

  const onScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    setScrollTop(el.scrollTop);
    // Load more when near bottom
    if (onLoadMore && !loadingMore && el.scrollHeight - el.scrollTop - el.clientHeight < 200) {
      onLoadMore();
    }
  }, [onLoadMore, loadingMore]);

  const { rowOffsets, rowHeights, totalHeight } = useMemo(() => {
    let nextTop = 0;
    const offsets: number[] = [];
    const heights = rows.map(row => {
      offsets.push(nextTop);
      const height = organizeRowHeight(row);
      nextTop += height;
      return height;
    });
    return { rowOffsets: offsets, rowHeights: heights, totalHeight: nextTop };
  }, [rows]);

  const visibleRange = useMemo(() => {
    const viewportTop = Math.max(0, scrollTop);
    const viewportBottom = viewportTop + containerHeight;
    let first = 0;
    while (first < rows.length && rowOffsets[first] + rowHeights[first] < viewportTop) {
      first += 1;
    }
    let last = first;
    while (last < rows.length && rowOffsets[last] < viewportBottom) {
      last += 1;
    }
    return {
      startIdx: Math.max(0, first - OVERSCAN),
      endIdx: Math.min(rows.length, last + OVERSCAN),
    };
  }, [containerHeight, rowHeights, rowOffsets, rows.length, scrollTop]);

  const visibleRows = rows.slice(visibleRange.startIdx, visibleRange.endIdx);

  return (
    <div className="org-table">
      <div className="org-thead">
        <div className="org-th org-th-check" style={{width:32}}>
          <button
            type="button"
            className={`org-check-cell org-check-cell--header org-check-cell--${headerState}`}
            onClick={onHeaderClick}
            aria-label={
              headerState === "all" ? "Clear selection of visible rows"
                : headerState === "some" ? "Select all visible rows"
                : "Select all visible rows"
            }
            aria-checked={headerState === "all"}
            role="checkbox"
          >
            {headerState === "all" && <CheckMark />}
            {headerState === "some" && <DashMark />}
          </button>
        </div>
        <div className="org-th" style={{flex:2}}>Track</div>
        <div className="org-th" style={{flex:1}}>Library / From</div>
        <div className="org-th" style={{width:20}}/>
        <div className="org-th" style={{flex:2}}>New Location</div>
      </div>
      <div className="org-tbody" ref={containerRef} onScroll={onScroll} style={{ overflowY: "auto" }}>
        {rows.length === 0 && <div className="org-empty-filter">No tracks match this filter.</div>}
        {rows.length > 0 && (
          <div style={{ height: totalHeight, position: "relative" }}>
              {visibleRows.map((m, i) => {
                const absoluteIndex = visibleRange.startIdx + i;
                const rowId = organizeRowId(m);
                const isSelected = selectedIds.has(rowId);
                return (
                <div
                  key={rowId}
                  className={`org-row ${m.flagged_no_artist ? "org-row-warn" : ""} ${m.has_conflict ? "org-row-conflict" : ""} ${isSelected ? "org-row-selected" : ""}`}
                  style={{ height: rowHeights[absoluteIndex], top: rowOffsets[absoluteIndex] }}
                  onClick={(e) => {
                    onRowClick(rowId, { shift: e.shiftKey, meta: e.metaKey, ctrl: e.ctrlKey });
                  }}
                  aria-selected={isSelected}
                >
                  <div className="org-td org-td-check" style={{width:32}}>
                    <button
                      type="button"
                      className={`org-check-cell ${isSelected ? "org-check-cell--all" : "org-check-cell--none"}`}
                      onClick={(e) => {
                        // Click on the checkbox is a deliberate select toggle —
                        // forward as cmd-click so it composes with shift-extension
                        // without disturbing the existing range anchor.
                        e.stopPropagation();
                        onRowClick(rowId, { shift: e.shiftKey, meta: true, ctrl: false });
                      }}
                      aria-label={isSelected ? `Deselect row` : `Select row`}
                      aria-checked={isSelected}
                      role="checkbox"
                    >
                      {isSelected && <CheckMark />}
                    </button>
                  </div>
                  <div className="org-td" style={{flex:2}}>
                    <div className="org-track-name">{m.title || m.filename}</div>
                    {m.flagged_no_artist
                      ? <div className="org-track-sub org-track-sub-warn"><WarnIcon /> No artist metadata</div>
                      : <div className="org-track-sub">{m.artist}</div>}
                  </div>
                  <div className="org-td" style={{flex:1}}>
                    <div className="org-source-stack">
                      <SourceChip source={m.source} />
                      <span className="org-loc-badge">{m.current_location}</span>
                    </div>
                  </div>
                  <div className="org-td org-td-arrow" style={{width:20}}>
                    <ArrowIcon />
                  </div>
                  <div className="org-td" style={{flex:2}}>
                    {m.has_conflict ? (
                      <div className="org-conflict-resolve">
                        <div className="org-conflict-dest">
                          <span className="org-dest-folder">{m.artist_folder}/</span>
                          <span className="org-dest-file">{m.filename}</span>
                        </div>
                        <span className="org-conflict-badge"><ConflictIcon /> File exists at this location</span>
                        <div className="org-conflict-btns">
                          {(["rename","overwrite","skip"] as ConflictResolution[]).map(r => (
                            <button
                              key={r}
                              className={`org-conflict-btn ${conflictResolutionForRow(resolutions, m) === r ? "active" : ""}`}
                              onClick={(e) => {
                                // Per-row resolution buttons are a focused control —
                                // they must not also toggle row selection.
                                e.stopPropagation();
                                setResolution(m, r);
                              }}
                            >
                              {r === "rename" ? "Rename" : r === "overwrite" ? "Overwrite" : "Skip"}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <>
                        <span className="org-dest-folder">{m.artist_folder}/</span>
                        <span className="org-dest-file">{m.filename}</span>
                      </>
                    )}
                  </div>
                </div>
                );
              })}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Component ──────────────────────────────────────────────────────────────

export default function OrganizePanel({ onUnknownArtistsFlagged }: Props) {
  const activity = useTaskCenterAPI();
  const toast = useToast();
  const orgTaskRef = useRef<string | null>(null);
  // Slice 1 — elapsed-time tracking from "moving" → "done".
  const movingStartedAtRef = useRef<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [showAllErrors, setShowAllErrors] = useState(false);
  const [stage,       setStage]       = useState<Stage>("pick");
  // S-5a 5.3 Slice 2 — local-only label for the Cancel button. The Task
  // Center stays "running" until Rust returns with cancelled:true.
  const [isCancellingOrganize, setIsCancellingOrganize] = useState(false);
  const [source,      setSource]      = useState<LibrarySource>("rekordbox");
  const sourceLabel = source === "both" ? "both libraries" : source === "rekordbox" ? "rekordbox" : "Serato";
  const sourceDatabaseLabel = source === "both" ? "rekordbox and Serato databases" : `${sourceLabel} database`;
  const sourceScanLabel = source === "both" ? "rekordbox + Serato" : `${sourceLabel} Library`;
  const sourceProcessLabel = source === "both" ? "rekordbox and Serato libraries" : `${sourceLabel} library`;
  const DEFAULT_DEST = "~/Music/Cadence/Organized Collection";
  const [destination, setDestination] = useState<string>(DEFAULT_DEST);
  const isCustomDest = destination !== DEFAULT_DEST;
  type FolderStructure = "artist" | "artist_album" | "genre_artist" | "flat";
  const STRUCTURE_OPTIONS: { id: FolderStructure; label: string; example: string }[] = [
    { id: "artist", label: "Artist", example: "Artist/track.mp3" },
    { id: "artist_album", label: "Artist / Album", example: "Artist/Album/track.mp3" },
    { id: "genre_artist", label: "Genre / Artist", example: "Genre/Artist/track.mp3" },
    { id: "flat", label: "Flat", example: "track.mp3" },
  ];
  const [structure, setStructure] = useState<FolderStructure>("artist");
  const [summary,     setSummary]     = useState<PreviewSummary | null>(null);
  const [rows,        setRows]        = useState<MoveItem[]>([]);
  const [result,      setResult]      = useState<OrgResult | null>(null);
  const [filter,      setFilter]      = useState<Filter>("all");
  const [progress,    setProgress]    = useState(0);
  const [phase,       setPhase]       = useState("");
  const [errMsg,      setErrMsg]      = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  // Per-track conflict resolutions: { trackId: resolution }
  const [resolutions, setResolutions] = useState<Record<string, ConflictResolution>>({});
  // "Apply same to all remaining conflicts"
  const [applyAll,    setApplyAll]    = useState<ConflictResolution | null>(null);

  // ── Slice 2: row selection state. Mirrors the LibraryPanel/Health
  // selection contract — shift-click range against visible filtered
  // ordering, cmd-click toggle, plain click single-select, anchor
  // tracks the last range origin. Both reset on stage reset and on
  // filter narrowing (via the prune-to-visible effect below). ──
  const [selectedIds, setSelectedIds] = useState<Set<OrganizeRowId>>(() => new Set());
  const [selectionAnchor, setSelectionAnchor] = useState<OrganizeRowId | null>(null);

  // Unlisten ref for progress events — cleaned on unmount
  const unlistenRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    return () => { unlistenRef.current?.(); };
  }, []);

  // ── Helpers ──────────────────────────────────────────────────────────────

  function setResolution(row: MoveItem, res: ConflictResolution) {
    setResolutions(prev => ({ ...prev, [organizeRowId(row)]: res }));
  }

  function applyToAll(res: ConflictResolution) {
    // Slice 2 — hidden-state fix. Operate only on visible filtered conflicts;
    // a "Rename all" while filtered to "Downloads" must NOT silently mutate
    // the hidden Desktop / Other conflicts the user can't see.
    const next: Record<string, ConflictResolution> = {};
    filteredRows.filter(m => m.has_conflict).forEach(m => {
      next[organizeRowId(m)] = res;
    });
    setResolutions(prev => ({ ...prev, ...next }));
    setApplyAll(res);
  }

  // Slice 2 — apply a resolution only to rows in the current selection
  // that actually have a conflict AND are currently visible. Non-conflict
  // rows in the selection are silently no-ops (selecting them carries no
  // penalty; bulk-apply just doesn't act on them).
  function applyToSelected(res: ConflictResolution, applicableIds: OrganizeRowId[]) {
    if (applicableIds.length === 0) return;
    setResolutions(prev => {
      const next = { ...prev };
      for (const id of applicableIds) next[id] = res;
      return next;
    });
  }

  const conflictMoves = useMemo(
    () => rows.filter(m => m.has_conflict),
    [rows]
  );

  // Filtered rows declared up here so the selection helpers below can
  // reference it (helpers must be in scope before render reaches them
  // and before the cmd+a / prune effects use it in their dep arrays).
  const filteredRows = useMemo(() => rows.filter(m => {
    if (filter === "unknown")   return m.flagged_no_artist;
    if (filter === "conflicts") return m.has_conflict;
    if (filter === "desktop")   return m.current_location === "Desktop";
    if (filter === "downloads") return m.current_location === "Downloads";
    if (filter === "other")     return !["Desktop","Downloads"].includes(m.current_location);
    return true;
  }), [rows, filter]);

  // ── Slice 2 selection helpers ───────────────────────────────────────
  const handleRowClick = useCallback((rowId: OrganizeRowId, modifiers: ClickModifiers) => {
    setSelectedIds(prevSelected => {
      const visibleOrderedIds = filteredRows.map(r => organizeRowId(r));
      const result = selectionAfterRowClick(
        rowId, visibleOrderedIds, prevSelected, selectionAnchor, modifiers,
      );
      setSelectionAnchor(result.anchor);
      return result.selected;
    });
  }, [filteredRows, selectionAnchor]);

  const handleHeaderCheckboxClick = useCallback(() => {
    const visibleIds = filteredRows.map(r => organizeRowId(r));
    if (visibleIds.length === 0) return;
    setSelectedIds(prev => {
      const allSelected = visibleIds.every(id => prev.has(id));
      if (allSelected) return new Set();
      // Replace selection with all-visible (header acts as "select all visible").
      return new Set(visibleIds);
    });
  }, [filteredRows]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
    setSelectionAnchor(null);
  }, []);

  // Prune selection to visible whenever the filtered set changes — drops
  // any selected ids that are no longer visible. Same Object.is-stable
  // return contract as src/lib/selection.ts so this effect does not loop.
  useEffect(() => {
    const visibleIds = filteredRows.map(r => organizeRowId(r));
    setSelectedIds(prev => pruneSelectionToVisibleIds(prev, visibleIds));
  }, [filteredRows]);

  // cmd+a / ctrl+a — select all visible rows in the active preview surface.
  // Scoped: only mounts when the preview is showing (ready/conflicts), and
  // skips when focus is inside an editable element so it does not hijack
  // typing in the destination chooser, modal inputs, etc.
  useEffect(() => {
    if (stage !== "ready" && stage !== "conflicts") return;
    const handler = (e: KeyboardEvent) => {
      if (e.key !== "a" && e.key !== "A") return;
      if (!(e.metaKey || e.ctrlKey)) return;
      const t = e.target as HTMLElement | null;
      if (t) {
        const tag = t.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || t.isContentEditable) return;
      }
      e.preventDefault();
      const visibleIds = filteredRows.map(r => organizeRowId(r));
      setSelectedIds(new Set(visibleIds));
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [stage, filteredRows]);

  const applicableConflictIds = useMemo(
    () => getApplicableConflictIds(
      selectedIds,
      filteredRows.map(row => ({ id: organizeRowId(row), has_conflict: row.has_conflict })),
    ),
    [selectedIds, filteredRows],
  );

  const headerState = useMemo<HeaderCheckboxState>(() => {
    const visibleSelected = filteredRows.reduce(
      (n, r) => (selectedIds.has(organizeRowId(r)) ? n + 1 : n), 0,
    );
    return headerCheckboxState(visibleSelected, filteredRows.length);
  }, [filteredRows, selectedIds]);
  const unresolvedCount = useMemo(
    () => conflictMoves.filter(m => !conflictResolutionForRow(resolutions, m)).length,
    [conflictMoves, resolutions]
  );
  const allConflictsResolved = (summary?.conflict_count ?? 0) === 0 || unresolvedCount === 0;

  async function loadMoreRows() {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      if (source === "both") {
        const rbLoaded = rows.filter(r => r.source === "rekordbox").length;
        const srLoaded = rows.filter(r => r.source === "serato").length;
        const [rbPage, srPage] = await Promise.all([
          invoke<PreviewPage>("consolidation_preview_page", { source: "rekordbox", offset: rbLoaded, limit: PAGE_SIZE }),
          invoke<PreviewPage>("consolidation_preview_page", { source: "serato", offset: srLoaded, limit: PAGE_SIZE }),
        ]);
        setRows(prev => [...prev, ...rbPage.rows, ...srPage.rows]);
      } else {
        const page = await invoke<PreviewPage>("consolidation_preview_page", { source, offset: rows.length, limit: PAGE_SIZE });
        setRows(prev => [...prev, ...page.rows]);
      }
    } catch { /* ignore */ }
    setLoadingMore(false);
  }

  // ── Scan ─────────────────────────────────────────────────────────────────

  async function handleScan() {
    setStage("loading"); setErrMsg(null); setProgress(0);
    const destParam = isCustomDest ? destination : undefined;
    const structParam = structure !== "artist" ? structure : undefined;
    try {
      if (source === "both") {
        // Sequence: rekordbox then serato, merge summaries
        const rbData = await invoke<PreviewSummary>("consolidation_preview", { source: "rekordbox", destination: destParam, structure: structParam });
        const rbPage = await invoke<PreviewPage>("consolidation_preview_page", { source: "rekordbox", offset: 0, limit: PAGE_SIZE });
        const srData = await invoke<PreviewSummary>("consolidation_preview", { source: "serato", destination: destParam, structure: structParam });
        const srPage = await invoke<PreviewPage>("consolidation_preview_page", { source: "serato", offset: 0, limit: PAGE_SIZE });
        // Merge: combine counts, concat rows
        const merged: PreviewSummary = {
          total: rbData.total + srData.total,
          flagged_count: rbData.flagged_count + srData.flagged_count,
          conflict_count: rbData.conflict_count + srData.conflict_count,
          already_organized: rbData.already_organized + srData.already_organized,
          missing: rbData.missing + srData.missing,
          dest_root: rbData.dest_root,
          source: "both",
        };
        setSummary(merged);
        setRows([...rbPage.rows, ...srPage.rows]);
        setResolutions({});
        setApplyAll(null);
        setStage("ready");
      } else {
        const data = await invoke<PreviewSummary>("consolidation_preview", { source, destination: destParam, structure: structParam });
        setSummary(data);
        setRows([]);
        setResolutions({});
        setApplyAll(null);
        const page = await invoke<PreviewPage>("consolidation_preview_page", { source, offset: 0, limit: PAGE_SIZE });
        setRows(page.rows);
        setStage("ready");
      }
    } catch (e) {
      setErrMsg(String(e));
      setStage("pick");
    }
  }

  // ── Organize confirmation ────────────────────────────────────────────────
  const [showOrgConfirm, setShowOrgConfirm] = useState(false);

  // ── Organize ─────────────────────────────────────────────────────────────

  async function handleOrganize() {
    if (!summary) return;
    movingStartedAtRef.current = Date.now();
    setElapsedMs(0);
    setShowAllErrors(false);
    setStage("moving"); setProgress(0); setPhase(""); setIsCancellingOrganize(false);
    orgTaskRef.current = activity.addTask("consolidate", `Organizing ${summary.total} tracks`);

    // Listen for real progress from backend
    unlistenRef.current?.();
    const unlisten = await listen<{ phase: string; progress: number }>("organize-progress", (event) => {
      setProgress(event.payload.progress);
      setPhase(event.payload.phase);
    });
    unlistenRef.current = unlisten;

    const destParam = isCustomDest ? destination : undefined;
    const structParam = structure !== "artist" ? structure : undefined;
    try {
      if (source === "both") {
        // Sequence: rekordbox first, then serato.
        // Re-scan before each execute so preview freshness is explicit.
        await invoke("consolidation_preview", { source: "rekordbox", destination: destParam, structure: structParam });
        const rbConflictMap = buildConflictResolutionMapForSource(rows, resolutions, "rekordbox");
        const rbData = await invoke<OrgResult>("consolidation_execute", {
          request: { source: "rekordbox", conflict_resolutions: rbConflictMap, destination: destParam, structure: structParam },
        });
        // C-12: short-circuit. If the RB phase returned cancelled, do NOT
        // start the SR phase. Cancel must remain truthful — running SR after
        // a user-confirmed cancel would mutate Serato state the user
        // believes they stopped. Synthesize a zero SR result so the
        // downstream merge + markCancelled mapping stays correct.
        let srData: OrgResult;
        if (rbData.cancelled) {
          srData = {
            moved: 0,
            skipped: 0,
            errors: [],
            flagged_no_artist: 0,
            rekordbox_updated: 0,
            serato_updated: 0,
            cancelled: true,
          };
        } else {
          await invoke("consolidation_preview", { source: "serato", destination: destParam, structure: structParam });
          const srConflictMap = buildConflictResolutionMapForSource(rows, resolutions, "serato");
          srData = await invoke<OrgResult>("consolidation_execute", {
            request: { source: "serato", conflict_resolutions: srConflictMap, destination: destParam, structure: structParam },
          });
        }
        // Merge results — cancelled on either side propagates to the merge.
        const merged: OrgResult = {
          moved: rbData.moved + srData.moved,
          skipped: rbData.skipped + srData.skipped,
          errors: [...rbData.errors, ...srData.errors],
          flagged_no_artist: rbData.flagged_no_artist + srData.flagged_no_artist,
          rekordbox_updated: rbData.rekordbox_updated + srData.rekordbox_updated,
          serato_updated: rbData.serato_updated + srData.serato_updated,
          backup_path: rbData.backup_path || srData.backup_path,
          cancelled: !!(rbData.cancelled || srData.cancelled),
        };
        unlisten(); unlistenRef.current = null;
        setElapsedMs(movingStartedAtRef.current ? Date.now() - movingStartedAtRef.current : 0);
        setProgress(100); setResult(merged); setStage("done");
        if (orgTaskRef.current) {
          const errorCount = merged.errors.length;
          if (merged.cancelled) {
            activity.markCancelled(orgTaskRef.current, `Moved ${merged.moved} of ${summary.total}`);
          } else if (errorCount > 0) {
            activity.updateTask(orgTaskRef.current, {
              detail: `${merged.moved} moved, ${errorCount} error${errorCount === 1 ? "" : "s"}`,
            });
            activity.markNeedsReview(
              orgTaskRef.current,
              `Review ${errorCount} organize issue${errorCount === 1 ? "" : "s"}`,
              "organize",
              errorCount,
            );
          } else {
            activity.markCompleted(orgTaskRef.current);
          }
        }
        if (merged.flagged_no_artist > 0) onUnknownArtistsFlagged(merged.flagged_no_artist);
      } else {
        const conflictMap = buildConflictResolutionMapForSource(rows, resolutions, source);
        const data = await invoke<OrgResult>("consolidation_execute", {
          request: { source, conflict_resolutions: conflictMap, destination: destParam, structure: structParam },
        });
        unlisten(); unlistenRef.current = null;
        setElapsedMs(movingStartedAtRef.current ? Date.now() - movingStartedAtRef.current : 0);
        setProgress(100); setResult(data); setStage("done");
        if (orgTaskRef.current) {
          const errorCount = data.errors.length;
          if (data.cancelled) {
            activity.markCancelled(orgTaskRef.current, `Moved ${data.moved} of ${summary.total}`);
          } else if (errorCount > 0) {
            activity.updateTask(orgTaskRef.current, {
              detail: `${data.moved} moved, ${errorCount} error${errorCount === 1 ? "" : "s"}`,
            });
            activity.markNeedsReview(
              orgTaskRef.current,
              `Review ${errorCount} organize issue${errorCount === 1 ? "" : "s"}`,
              "organize",
              errorCount,
            );
          } else {
            activity.markCompleted(orgTaskRef.current);
          }
        }
        if (data.flagged_no_artist > 0) onUnknownArtistsFlagged(data.flagged_no_artist);
      }
    } catch (e) {
      unlisten();
      unlistenRef.current = null;
      if (orgTaskRef.current) activity.markFailed(orgTaskRef.current, String(e));
      setErrMsg(String(e)); setStage("ready");
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="org-panel">
      <BetaNote>Moves files and updates rekordbox/Serato references. Close DJ software first. Backup created automatically.</BetaNote>

      {/* Header — the panel name is owned by the top toolbar; this row carries
          a quiet subtitle and a destination pill (only when relevant). */}
      <div className="org-header">
        <div className="org-subtitle">Consolidate scattered tracks into one clean library folder</div>
        {(stage === "ready" || stage === "conflicts") && (
          <div className="org-dest-pill" title={destination}>
            <svg width="11" height="11" viewBox="0 0 11 11" fill="none"><path d="M1 3 Q1 1.5 2.5 1.5 L4.5 1.5 L5.5 3 L10 3 Q10.5 3 10.5 3.8 L10.5 8.8 Q10.5 9.5 10 9.5 L1.5 9.5 Q1 9.5 1 8.8 Z" stroke="currentColor" strokeWidth="1.1" fill="none" strokeLinejoin="round"/></svg>
            {destination.replace(/^\/Users\/[^/]+/, "~")}/
          </div>
        )}
      </div>

      {errMsg && <div className="org-error-bar"><WarnIcon /> {errMsg}</div>}

      {/* ── PICK LIBRARY ── */}
      {stage === "pick" && (
        <div className="org-idle">
          <div className="org-idle-visual">
            <div className="org-source-pile">
              <div className="org-pile-card" style={{ transform: "rotate(-6deg) translateY(8px)" }}>Downloads</div>
              <div className="org-pile-card" style={{ transform: "rotate(3deg) translateY(4px)" }}>Desktop</div>
              <div className="org-pile-card" style={{ transform: "rotate(-2deg)" }}>Documents</div>
            </div>
            <div className="org-idle-arrow"><ArrowIcon /></div>
            <div className="org-dest-visual">
              <div className="org-dest-visual-root">Organized Collection/</div>
              <div className="org-dest-visual-artist">Artist Name/</div>
              <div className="org-dest-visual-file">track.mp3</div>
            </div>
          </div>

          <p className="org-idle-desc">
            Choose which library to organize. Files move to<br/>
            <code>~/Music/Cadence/Organized Collection/{"<Artist>"}/filename.mp3</code><br/>
            and the library database updates automatically — no re-linking needed.
          </p>

          {/* Library source picker */}
          <div className="org-source-picker" role="listbox">
            <div
              className={`org-source-card ${source === "rekordbox" ? "active" : ""}`}
              onClick={() => setSource("rekordbox")}
              role="option"
              aria-selected={source === "rekordbox"}
            >
              <RekordboxLogo size={32} />
              <div className="org-source-card-info">
                <div className="org-source-card-name">rekordbox</div>
                <div className="org-source-card-desc">Pioneer DJ library</div>
              </div>
              <div className="org-source-card-check">
                {source === "rekordbox" && <CheckCircle />}
              </div>
            </div>
            <div
              className={`org-source-card ${source === "serato" ? "active" : ""}`}
              onClick={() => setSource("serato")}
              role="option"
              aria-selected={source === "serato"}
            >
              <SeratoLogo size={32} />
              <div className="org-source-card-info">
                <div className="org-source-card-name">Serato</div>
                <div className="org-source-card-desc">Serato DJ library</div>
              </div>
              <div className="org-source-card-check">
                {source === "serato" && <CheckCircle />}
              </div>
            </div>
            <div
              className={`org-source-card ${source === "both" ? "active" : ""}`}
              onClick={() => setSource("both")}
              role="option"
              aria-selected={source === "both"}
            >
              <div className="org-source-both-icons">
                <RekordboxLogo size={20} />
                <span className="org-source-both-plus">+</span>
                <SeratoLogo size={20} />
              </div>
              <div className="org-source-card-info">
                <div className="org-source-card-name">Both</div>
                <div className="org-source-card-desc">Source-labeled rekordbox + Serato</div>
              </div>
              <div className="org-source-card-check">
                {source === "both" && <CheckCircle />}
              </div>
            </div>
          </div>

          <div className="org-checks">
            <div className="org-check"><CheckCircle /><span>Files moved, not copied — originals are removed</span></div>
            <div className="org-check"><CheckCircle /><span>{sourceDatabaseLabel} updated — no re-linking needed</span></div>
            <div className="org-check"><CheckCircle /><span>Preview every move before anything happens</span></div>
            {source === "both" && (
              <div className="org-check"><CheckCircle /><span>Preview rows show whether each move belongs to rekordbox or Serato</span></div>
            )}
            <div className="org-check"><WarnIcon /><span style={{color:"var(--amber)"}}>Missing artist → "Unknown Artist" folder, flagged in Health</span></div>
          </div>

          {/* Destination folder chooser */}
          <div className="org-dest-chooser">
            <div className="org-dest-chooser-label">Destination folder</div>
            <div className="org-dest-chooser-row">
              <div className="org-dest-chooser-path" title={destination}>
                {destination.replace(/^\/Users\/[^/]+/, "~")}
              </div>
              <button className="org-ghost-btn org-dest-chooser-btn" onClick={async () => {
                const folder = await invoke<string | null>("pick_directory");
                if (folder) setDestination(folder.replace(/\/$/, ""));
              }}>
                Change…
              </button>
              {isCustomDest && (
                <button className="org-ghost-btn org-dest-chooser-btn" onClick={() => setDestination(DEFAULT_DEST)}>
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Folder structure picker */}
          <div className="org-structure-chooser">
            <div className="org-dest-chooser-label">Folder structure</div>
            <div className="org-structure-options">
              {STRUCTURE_OPTIONS.map(opt => (
                <button
                  key={opt.id}
                  className={`org-structure-option${structure === opt.id ? " org-structure-option--active" : ""}`}
                  onClick={() => setStructure(opt.id)}
                  title={opt.example}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="org-structure-example">
              {destination.replace(/^\/Users\/[^/]+/, "~")}/{STRUCTURE_OPTIONS.find(o => o.id === structure)?.example}
            </div>
          </div>

          <button className="org-primary-btn" onClick={handleScan}>
            Scan {sourceScanLabel}
          </button>
        </div>
      )}

      {/* ── LOADING ── */}
      {stage === "loading" && (
        <div className="org-center-state">
          <div className="org-spinner" />
          <div className="org-state-label">Scanning your {sourceProcessLabel}…</div>
        </div>
      )}

      {/* ── READY (Preview table) ── */}
      {(stage === "ready" || stage === "conflicts") && summary && (
        <div className="org-ready">
          {/* Stats row */}
          <div className="org-stats-row">
            <div className="org-stat"><span className="org-stat-n">{summary.total.toLocaleString()}</span><span className="org-stat-l">to organize</span></div>
            {summary.flagged_count > 0 && <div className="org-stat org-stat-amber"><span className="org-stat-n">{summary.flagged_count}</span><span className="org-stat-l">no artist</span></div>}
            {summary.conflict_count > 0 && <div className="org-stat org-stat-red"><span className="org-stat-n">{summary.conflict_count}</span><span className="org-stat-l">conflicts</span></div>}
            {summary.already_organized > 0 && <div className="org-stat org-stat-dim"><span className="org-stat-n">{summary.already_organized}</span><span className="org-stat-l">already organized</span></div>}
            {summary.missing > 0 && <div className="org-stat org-stat-dim"><span className="org-stat-n">{summary.missing}</span><span className="org-stat-l">missing</span></div>}
            <div style={{flex:1}}/>
            <button className="org-ghost-btn" onClick={() => { setStage("pick"); setSummary(null); setRows([]); setSelectedIds(new Set()); setSelectionAnchor(null); }}>← Back</button>
            <button className="org-ghost-btn" onClick={handleScan}>Re-scan</button>
          </div>

          {/* Filter chips */}
          <div className="org-chips">
            {([
              { id:"all",       label:`All (${summary.total})` },
              ...(summary.conflict_count > 0 ? [{ id:"conflicts", label:`⚠ Conflicts (${summary.conflict_count})` }] : []),
              { id:"unknown",   label:`Unknown Artist (${summary.flagged_count})` },
              { id:"desktop",   label:"Desktop" },
              { id:"downloads", label:"Downloads" },
              { id:"other",     label:"Other" },
            ] as {id:Filter, label:string}[]).map(f => (
              <button key={f.id} className={`org-chip ${filter===f.id?"active":""}`} onClick={() => setFilter(f.id as Filter)}>
                {f.label}
              </button>
            ))}
          </div>

          {/* Virtualized Table */}
          <VirtualTable
            rows={filteredRows}
            resolutions={resolutions}
            setResolution={setResolution}
            onLoadMore={rows.length < summary.total ? loadMoreRows : undefined}
            loadingMore={loadingMore}
            selectedIds={selectedIds}
            onRowClick={handleRowClick}
            headerState={headerState}
            onHeaderClick={handleHeaderCheckboxClick}
          />

          {/* Slice 2 — Apply to selected. Mounts when the selection
              includes ≥1 conflict-having row in the visible filtered set.
              Acts only on those rows (truthful action count). */}
          {selectedIds.size > 0 && (
            <div className="org-selection-bar" role="toolbar" aria-label="Apply resolution to selected rows">
              <span className="org-selection-count">
                <span className="org-selection-count-num">{selectedIds.size.toLocaleString()}</span>
                <span className="org-selection-count-label">selected</span>
              </span>
              {applicableConflictIds.length > 0 ? (
                <>
                  <span className="org-selection-sep" aria-hidden="true">·</span>
                  <span className="org-selection-applicable">
                    {applicableConflictIds.length} conflict{applicableConflictIds.length === 1 ? "" : "s"} can be resolved
                  </span>
                  <div style={{flex:1}}/>
                  {(["rename","overwrite","skip"] as ConflictResolution[]).map(r => (
                    <button
                      key={r}
                      className="org-conflict-btn"
                      onClick={() => applyToSelected(r, applicableConflictIds)}
                      title={`Set ${r} on the ${applicableConflictIds.length} selected conflict${applicableConflictIds.length === 1 ? "" : "s"}`}
                    >
                      {r === "rename" ? `Rename ${applicableConflictIds.length}`
                        : r === "overwrite" ? `Overwrite ${applicableConflictIds.length}`
                        : `Skip ${applicableConflictIds.length}`}
                    </button>
                  ))}
                </>
              ) : (
                <>
                  <div style={{flex:1}}/>
                  <span className="org-selection-noop">No selected rows have conflicts to resolve</span>
                </>
              )}
              <button className="org-ghost-btn org-selection-clear" onClick={clearSelection}>
                Clear selection
              </button>
            </div>
          )}

          {/* Conflict banner — shown when there are unresolved conflicts.
              Slice 2: action labels reframed as "all visible" so the user
              understands the scope; underlying applyToAll now operates on
              filteredRows (not rows) so the action only touches what the
              user can see. */}
          {summary.conflict_count > 0 && !allConflictsResolved && (
            <div className="org-conflict-banner">
              <ConflictIcon />
              <span>{unresolvedCount} conflict{unresolvedCount !== 1 ? "s" : ""} need a decision</span>
              <div style={{flex:1}}/>
              <span className="org-conflict-apply-label">Apply to all visible:</span>
              {(["rename","overwrite","skip"] as ConflictResolution[]).map(r => (
                <button key={r} className={`org-conflict-btn ${applyAll===r?"active":""}`} onClick={() => applyToAll(r)}>
                  {r === "rename" ? "Rename all" : r === "overwrite" ? "Overwrite all" : "Skip all"}
                </button>
              ))}
            </div>
          )}

          {/* Trust summary + CTA */}
          <div className="org-trust-summary">
            <div className="org-trust-line">
              <CheckCircle /><span>
                {summary.total.toLocaleString()} files will move to <code>~/Music/Cadence/Organized Collection/</code>
              </span>
            </div>
            <div className="org-trust-line">
              <CheckCircle /><span>
                Your {sourceDatabaseLabel} will be updated — no re-linking needed
              </span>
            </div>
            {source === "both" && (
              <div className="org-trust-line">
                <CheckCircle /><span>
                  Each row keeps its rekordbox or Serato source identity through preview and apply
                </span>
              </div>
            )}
            <div className="org-trust-line">
              <CheckCircle /><span>
                A full backup is created before any files move
              </span>
            </div>
            {summary.already_organized > 0 && (
              <div className="org-trust-line org-trust-dim">
                <span style={{ marginLeft: 19 }}>
                  {summary.already_organized.toLocaleString()} file{summary.already_organized !== 1 ? "s" : ""} already in place — will be skipped
                </span>
              </div>
            )}
          </div>
          <div className="org-cta-row">
            <UpgradeGate feature="fileConsolidation" plan="max">
              <button
                className="org-primary-btn"
                onClick={() => setShowOrgConfirm(true)}
                disabled={!allConflictsResolved}
                title={!allConflictsResolved ? `Resolve ${unresolvedCount} conflict${unresolvedCount !== 1 ? "s" : ""} above first` : ""}
              >
                {!allConflictsResolved
                  ? `Resolve ${unresolvedCount} Conflict${unresolvedCount !== 1 ? "s" : ""} First`
                  : `Organize ${summary.total.toLocaleString()} Files`}
              </button>
            </UpgradeGate>
            <button className="org-ghost-btn" onClick={() => { setStage("pick"); setSummary(null); setRows([]); setSelectedIds(new Set()); setSelectionAnchor(null); }}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* ── MOVING ── */}
      {stage === "moving" && (
        <div className="org-center-state">
          <div className="org-progress-wrap">
            <ActivityRunningBanner />
            <div className="org-state-label" style={{marginBottom:16}}>Organizing your {sourceProcessLabel}…</div>
            <div className="org-progress-track">
              <div className="org-progress-fill" style={{transform:`scaleX(${progress / 100})`}}/>
            </div>
            <div className="org-state-sub">{phase || `Moving files and updating ${sourceDatabaseLabel}`}</div>
            <div className="org-cancel-row">
              <button
                type="button"
                className="org-ghost-btn org-cancel-btn"
                disabled={isCancellingOrganize}
                onClick={() => {
                  // Optimistic local label only. Rust is still running until its
                  // current iteration breaks — the Task Center stays "running"
                  // until the invoke returns with cancelled:true.
                  setIsCancellingOrganize(true);
                  invoke("cancel_consolidation").catch(() => { /* best-effort */ });
                }}
                title="Stop at the next file. Files already moved stay moved; library DB stays coherent."
              >
                {isCancellingOrganize ? "Cancelling…" : "Cancel"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── DONE ── */}
      {stage === "done" && result && (() => {
        const wasCancelled = !!result.cancelled;
        const homeDir = homeDirFromAbsolute(result.backup_path);
        const destAbs = expandHome(destination, homeDir);
        const elapsedLabel = formatElapsed(elapsedMs);
        const errorCount = result.errors.length;
        const hasErrors = errorCount > 0;
        const heroTitle = wasCancelled
          ? `Stopped — moved ${result.moved.toLocaleString()} of ${summary?.total.toLocaleString() ?? result.moved.toLocaleString()}`
          : hasErrors
            ? `Organized with ${errorCount.toLocaleString()} issue${errorCount === 1 ? "" : "s"}`
            : "Your library is organized";
        const heroSub = wasCancelled
          ? `${elapsedLabel} before cancel · library state stays coherent`
          : hasErrors
            ? `${result.moved.toLocaleString()} files moved · review issues before trusting this library`
            : `Organized in ${elapsedLabel}`;
        const visibleErrors = showAllErrors ? result.errors : result.errors.slice(0, 4);
        const heroTone = wasCancelled || hasErrors ? "var(--amber)" : "var(--green)";
        const movedTone = wasCancelled || hasErrors ? "var(--amber)" : "var(--green)";

        return (
          <div className="org-center-state">
            <svg width="52" height="52" viewBox="0 0 52 52" fill="none" style={{marginBottom:16}} aria-hidden="true">
              <circle cx="26" cy="26" r="22" stroke={heroTone} strokeWidth="2"/>
              {wasCancelled
                ? <path d="M19 19 L33 33 M33 19 L19 33" stroke="var(--amber)" strokeWidth="2.5" strokeLinecap="round"/>
                : hasErrors
                  ? <path d="M26 15 L26 29 M26 36 L26 36.5" stroke="var(--amber)" strokeWidth="3" strokeLinecap="round"/>
                  : <path d="M16 26 L22 32 L36 19" stroke="var(--green)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
              }
            </svg>
            <div className="org-state-label" style={{fontSize:18, fontWeight:700, marginBottom:4}}>{heroTitle}</div>
            <div className="org-done-elapsed">{heroSub}</div>
            <div className="org-done-stats">
              <div className="org-done-stat"><span style={{color: movedTone}}>{result.moved.toLocaleString()}</span><span>files moved</span></div>
              {result.skipped > 0 && <div className="org-done-stat"><span style={{color:"var(--text-3)"}}>{result.skipped}</span><span>skipped</span></div>}
              {source === "both" ? (
                <>
                  <div className="org-done-stat">
                    <span style={{color: "var(--accent)"}}>{result.rekordbox_updated}</span>
                    <span>RB tracks updated</span>
                  </div>
                  <div className="org-done-stat">
                    <span style={{color: "var(--green)"}}>{result.serato_updated}</span>
                    <span>SR tracks updated</span>
                  </div>
                </>
              ) : (
                <div className="org-done-stat">
                  <span style={{color: source === "rekordbox" ? "var(--accent)" : "var(--green)"}}>
                    {source === "rekordbox" ? result.rekordbox_updated : result.serato_updated}
                  </span>
                  <span>{source === "rekordbox" ? "RB" : "SR"} tracks updated</span>
                </div>
              )}
              {result.flagged_no_artist > 0 && <div className="org-done-stat"><span style={{color:"var(--amber)"}}>{result.flagged_no_artist}</span><span>flagged in Health</span></div>}
            </div>

            {/* Reveal-in-Finder action row — destination is where the moved files live;
                backup is the safety net. Each renders only when its path is recoverable. */}
            <div className="org-done-reveals">
              {destAbs && (
                <button
                  className="org-ghost-btn org-reveal-link"
                  onClick={() => {
                    revealItemInDir(destAbs).catch(e => {
                      toast.error("Couldn't reveal destination", e instanceof Error ? e.message : String(e));
                    });
                  }}
                  title={destAbs}
                >
                  Reveal in Finder
                </button>
              )}
              {result.backup_path && result.backup_path.length > 0 && (
                <button
                  className="org-ghost-btn org-reveal-link"
                  onClick={() => {
                    revealItemInDir(result.backup_path!).catch(e => {
                      toast.error("Couldn't open backup folder", e instanceof Error ? e.message : String(e));
                    });
                  }}
                  title={result.backup_path}
                >
                  View Backup
                </button>
              )}
            </div>

            {errorCount > 0 && (
              <div className="org-errors-list">
                {visibleErrors.map((e,i) => (
                  <div key={i} className="org-error-item"><WarnIcon /> {e.path||e.source}: {e.error}</div>
                ))}
                {errorCount > 4 && !showAllErrors && (
                  <button
                    type="button"
                    className="org-errors-expander"
                    onClick={() => setShowAllErrors(true)}
                  >
                    Show all {errorCount} errors
                  </button>
                )}
                {errorCount > 4 && showAllErrors && (
                  <button
                    type="button"
                    className="org-errors-expander"
                    onClick={() => setShowAllErrors(false)}
                  >
                    Show fewer
                  </button>
                )}
              </div>
            )}

            <div style={{fontSize:13, color:"var(--text-4)", marginTop:16, textAlign:"center"}}>
              {hasErrors
                ? "Review these issues before opening rekordbox or Serato. Use Cmd+Shift+H to run a health check after fixing them."
                : "Verify your library in rekordbox or Serato. Use Cmd+Shift+H to run a health check."}
            </div>
            <button className="org-primary-btn" style={{marginTop:12}}
              onClick={() => { setStage("pick"); setSummary(null); setRows([]); setSelectedIds(new Set()); setSelectionAnchor(null); setResult(null); setResolutions({}); setApplyAll(null); setShowAllErrors(false); }}>
              Done
            </button>
          </div>
        );
      })()}

      {/* Organize confirmation modal */}
      {showOrgConfirm && summary && (
        <div className="org-confirm-backdrop" onClick={() => setShowOrgConfirm(false)}>
          <div className="org-confirm-modal" onClick={e => e.stopPropagation()}>
            <div className="org-confirm-title">Confirm File Move</div>
            <div className="org-confirm-body">
              <div className="org-confirm-line">
                <strong>{summary.total.toLocaleString()}</strong> file{summary.total !== 1 ? "s" : ""} will be moved to:
              </div>
              <code className="org-confirm-dest">{destination.replace(/^\/Users\/[^/]+/, "~")}/</code>
              <div className="org-confirm-detail">
                Files are moved, not copied — originals will no longer be in their current location.
              </div>
              {summary.flagged_count > 0 && (
                <div className="org-confirm-warn">
                  {summary.flagged_count} track{summary.flagged_count !== 1 ? "s" : ""} with no artist will go to "Unknown Artist" folder.
                </div>
              )}
              <div className="org-confirm-hint">
                A full backup is created before any files move. Your {sourceDatabaseLabel} will be updated automatically.
                {source === "both" ? " rekordbox runs first, then Serato; row source identity is preserved." : ""}
              </div>
            </div>
            <div className="org-confirm-footer">
              <button className="org-ghost-btn" onClick={() => setShowOrgConfirm(false)}>Cancel</button>
              <button className="org-primary-btn" onClick={() => { setShowOrgConfirm(false); handleOrganize(); }}>
                Move {summary.total.toLocaleString()} Files
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
