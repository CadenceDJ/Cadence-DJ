import { ActiveView, HealthCounts, ScanState, TopTrack } from "../AppShell";
import { camelotColor } from "../camelot";
import "./HealthPanel.css";
import { useRef, useEffect, useState, useCallback, useMemo } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import type { DuplicateCluster, DuplicateTrack, DuplicateResult, ApplyResult, BucketItem, LastApplyRecord } from "../lib/duplicates";
import TurntableVinyl from "../components/TurntableVinyl";
import UpgradeGate from "../components/UpgradeGate";
import { useToast } from "../components/Toast";
import { analyzeTrack, applyEnrichment, delay, primeLibraryCache, clearLibraryCache, batchEnrichTracks, getLibraryTracks } from "../lib/enrichment";
import type { AnalysisResult, DiffField } from "../lib/enrichment";

/** Convert hex color like "#E8A93E" to "232,169,62" for rgba() usage */
const hexToRgb = (hex: string) => {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `${r},${g},${b}`;
};

/* ── Per-cluster action decisions ──────────────────────────── */
interface RemovalToggles {
  removeFromRb: boolean;
  removeFromSr: boolean;
  moveToTrash:  boolean;
}
interface ClusterDecision {
  keepIdx:  number;
  removals: Record<number, RemovalToggles>;
}
type DupPhase = "idle" | "scanning" | "review" | "applying" | "done";
type AutoCleanMode = "conservative" | "balanced" | "aggressive";

interface Props {
  activeView:  ActiveView;
  onNavigate:  (v: ActiveView) => void;
  counts:      HealthCounts;
  scan:        ScanState;
  onStartScan: () => void;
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
        style={{ fontSize: 10, fontWeight: 600, fontFamily: "var(--font, 'Plus Jakarta Sans', sans-serif)", letterSpacing: "0.06em", textTransform: "uppercase" as const }}>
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
  const color = score >= 80 ? "#4ade80" : score >= 50 ? "#E8A93E" : score > 25 ? "#fb923c" : "#ef4444";
  const fontSize = score === 100 ? 30 : 36;
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={cx} cy={cx} r={r} fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth="3" />
        <circle cx={cx} cy={cx} r={r} fill="none"
          stroke={color} strokeWidth="3" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={offset}
          transform={`rotate(-90 ${cx} ${cx})`}
          style={{ transition: "stroke-dashoffset 1.2s ease", filter: `drop-shadow(0 0 6px ${color}33)` }}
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
        <span style={{ fontSize: 9, fontWeight: 600, color: "rgba(255,255,255,0.25)", textTransform: "uppercase", letterSpacing: "0.1em", marginTop: 4 }}>Score</span>
      </div>
    </div>
  );
}

// ── Confirmation modal ────────────────────────────────────────
function ConfirmCleanupModal({ items, onConfirm, onCancel }: {
  items: BucketItem[];
  onConfirm: (items: BucketItem[]) => void;
  onCancel: () => void;
}) {
  const [localItems, setLocalItems] = useState(items);
  const rbCount = localItems.filter(i => i.removeFrom.rekordbox).length;
  const srCount = localItems.filter(i => i.removeFrom.serato).length;
  const trashCount = localItems.filter(i => i.trashFile).length;

  const toggleTrashAll = useCallback((checked: boolean) => {
    setLocalItems(prev => prev.map(i => ({ ...i, trashFile: checked })));
  }, []);

  return (
    <div className="hp-modal-backdrop" onClick={onCancel}>
      <div className="hp-modal" onClick={e => e.stopPropagation()}>
        <div className="hp-modal-title">Confirm Cleanup</div>
        <div className="hp-modal-body">
          <div className="hp-modal-summary">
            {rbCount > 0 && <div className="hp-modal-line"><span className="hp-modal-num">{rbCount}</span> tracks removed from rekordbox</div>}
            {srCount > 0 && <div className="hp-modal-line"><span className="hp-modal-num">{srCount}</span> tracks removed from Serato</div>}
            {trashCount > 0 && <div className="hp-modal-line hp-modal-line-trash"><span className="hp-modal-num">{trashCount}</span> files moved to Trash</div>}
          </div>
          <label className="hp-modal-toggle">
            <input type="checkbox" checked={trashCount > 0} onChange={e => toggleTrashAll(e.target.checked)} />
            <span>Also move {localItems.length} file{localItems.length !== 1 ? "s" : ""} to Trash</span>
          </label>
          <div className="hp-modal-hint">
            Backups will be created before any changes. You can restore from the Duplicates screen.
          </div>
        </div>
        <div className="hp-modal-footer">
          <button className="hp-drill-btn hp-drill-btn-secondary" onClick={onCancel}>Cancel</button>
          <button className="hp-drill-btn hp-drill-btn-primary" onClick={() => onConfirm(localItems)}>Apply Changes</button>
        </div>
      </div>
    </div>
  );
}

// ── Auto-clean consent dialog ─────────────────────────────────
function AutoCleanConsentModal({ mode, clusterCount, onConfirm, onCancel }: {
  mode: AutoCleanMode;
  clusterCount: number;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const descriptions: Record<AutoCleanMode, string> = {
    conservative: "Remove library references only — files stay on disk",
    balanced: "Remove references + trash files when safe",
    aggressive: "Trash files aggressively — safety checks still apply",
  };
  return (
    <div className="hp-modal-backdrop" onClick={onCancel}>
      <div className="hp-modal" onClick={e => e.stopPropagation()}>
        <div className="hp-modal-title">Stage Auto Clean</div>
        <div className="hp-modal-body">
          <div className="hp-modal-summary">
            <div className="hp-modal-line">
              Auto Clean will stage <span className="hp-modal-num">{clusterCount}</span> duplicate group{clusterCount !== 1 ? "s" : ""} for cleanup.
            </div>
            <div className="hp-modal-mode">
              <strong style={{ textTransform: "capitalize" }}>{mode}</strong>: {descriptions[mode]}
            </div>
          </div>
          <div className="hp-modal-hint">
            This will NOT make changes yet — you'll review the bucket before applying.
          </div>
        </div>
        <div className="hp-modal-footer">
          <button className="hp-drill-btn hp-drill-btn-secondary" onClick={onCancel}>Cancel</button>
          <button className="hp-drill-btn hp-drill-btn-primary" onClick={onConfirm}>Stage Items</button>
        </div>
      </div>
    </div>
  );
}

// ── Results-view health cards — deliberate repair order ──
// Order matters: fix broken paths → resolve truth conflicts → fill identity gaps → clean duplicates → upgrade quality → trim stale
const RESULT_CARDS: { view: ActiveView; label: string; key: keyof HealthCounts; color: string; icon: string; action: string; reason: string; resultFn: (n: number) => string }[] = [
  { view: "health-missing-files", label: "Missing Files",    key: "missingFiles",  color: "#ef4444", icon: "⚠", action: "Locate",   reason: "Fix first — nothing works if files can't be found",                       resultFn: (n) => n > 0 ? "Reconnect broken paths" : "All files found" },
  { view: "health-metadata",      label: "Sync Conflicts",   key: "metadata",      color: "#C47AAC", icon: "⇄", action: "Resolve",  reason: "Resolve before editing — Rekordbox and Serato disagree on these",          resultFn: (n) => n > 0 ? "Align your libraries" : "Libraries in sync" },
  { view: "health-missing-tags",  label: "Missing Tags",     key: "missingTags",   color: "#6656B2", icon: "⊘", action: "Fix Tags", reason: "Complete identity so search, sort, and dedup work correctly",                resultFn: (n) => n > 0 ? "Complete your metadata" : "All tagged" },
  { view: "health-duplicates",    label: "Duplicates",       key: "duplicates",    color: "#E8A93E", icon: "⧉", action: "Clean Up", reason: "Safe to clean once identity is solid — reclaim space",                      resultFn: (n) => n > 0 ? "Free up space" : "No duplicates" },
  { view: "health-quality",       label: "Low Quality",      key: "quality",       color: "#D85C74", icon: "▽", action: "Review",   reason: "Upgrade files once the library is clean",                                   resultFn: (n) => n > 0 ? "Upgrade your sound" : "All tracks pass" },
  { view: "health-orphans",       label: "Stale Tracks",     key: "orphans",       color: "#00d4ff", icon: "⧖", action: "Review",   reason: "Never-played tracks older than 30 days — safe to trim",                     resultFn: (n) => n > 0 ? "Trim the dead weight" : "No stale tracks" },
];

// ── Health track type from Rust backend ──────────────────────
interface HealthTrack {
  title: string;
  artist: string;
  genre: string;
  bpm: string;
  key: string;
  bitrate: number | null;
  filePath: string;
  source: string;
  missingFields: string[];
  playCount?: number | null;
  dateAdded?: string | null;
  cleanedTitle?: string | null;
}

// ── Drilldown cache — persists across navigations within the same session ──
const drilldownCache: Record<string, HealthTrack[]> = {};
function clearDrilldownCache() {
  Object.keys(drilldownCache).forEach(k => delete drilldownCache[k]);
}

// ── Drill-down component for quality/tags/files/orphans/metadata ──
/* ── Virtual-scrolled drilldown list ─────────────────────────── */
const ROW_H = 36; // px per row (13px font + 16px padding + 1px border + ~6px)
const OVERSCAN = 20; // extra rows above/below viewport

function VirtualDrillList({ filtered, activeView, sourceLabel, onRemoveTrack, onEnrichTrack, onRelocateTrack, onFlagTrack, flaggedPaths, syncDetails, onResolveConflict, selectedPaths, onToggleSelect, onRowContextMenu }: {
  filtered: HealthTrack[];
  activeView: string;
  sourceLabel: (s: string) => string;
  onRemoveTrack?: (track: HealthTrack, e?: React.MouseEvent) => void;
  onEnrichTrack?: (track: HealthTrack) => void;
  onRelocateTrack?: (track: HealthTrack) => void;
  onFlagTrack?: (track: HealthTrack) => void;
  flaggedPaths?: Set<string>;
  syncDetails?: Map<string, { file_path: string; conflicts: { field: string; rb_value: string; sr_value: string }[] }>;
  onResolveConflict?: (filePath: string, field: string, useValue: string, target: string) => void;
  selectedPaths?: Set<string>;
  onToggleSelect?: (filePath: string) => void;
  onRowContextMenu?: (track: HealthTrack, e: React.MouseEvent) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewH, setViewH] = useState(800);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setViewH(entry.contentRect.height));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const onScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  const totalH = filtered.length * ROW_H;
  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_H) - OVERSCAN);
  const endIdx = Math.min(filtered.length, Math.ceil((scrollTop + viewH) / ROW_H) + OVERSCAN);
  const offsetY = startIdx * ROW_H;

  return (
    <div className="hp-drill-list-body" ref={containerRef} onScroll={onScroll}>
      <div style={{ height: totalH, position: "relative" }}>
        <div style={{ position: "absolute", top: offsetY, left: 0, right: 0 }}>
          {filtered.slice(startIdx, endIdx).map((t, i) => (
            <div key={`${t.filePath}-${startIdx + i}`} className={`hp-drill-row${selectedPaths?.has(t.filePath) ? " hp-drill-row-selected" : ""}`} style={{ height: ROW_H }}
              onContextMenu={onRowContextMenu ? (e) => { e.preventDefault(); onRowContextMenu(t, e); } : undefined}>
              {onToggleSelect && (
                <span className="hp-drill-col hp-drill-col-check">
                  <input type="checkbox" checked={selectedPaths?.has(t.filePath) ?? false} onChange={() => onToggleSelect(t.filePath)} />
                </span>
              )}
              <span className="hp-drill-col hp-drill-col-title" title={t.filePath}>
                {t.cleanedTitle ? (
                  <><span className="hp-drill-cleaned-title">{t.cleanedTitle}</span><span className="hp-drill-raw-title">{t.title}</span></>
                ) : (
                  t.title || "(untitled)"
                )}
              </span>
              <span className="hp-drill-col hp-drill-col-artist">
                {t.artist || "\u2014"}
              </span>
              {activeView === "health-quality" && (
                <span className={`hp-drill-col hp-drill-col-info ${
                  t.bitrate && t.bitrate <= 128 ? "hp-drill-badge-critical" :
                  t.bitrate && t.bitrate <= 192 ? "hp-drill-badge-warn" :
                  "hp-drill-badge-mild"
                }`}>
                  {t.bitrate ? `${t.bitrate} kbps` : "\u2014"}
                </span>
              )}
              {activeView === "health-missing-tags" && (
                <span className="hp-drill-col hp-drill-col-info">
                  {t.missingFields.map(f => (
                    <span key={f} className="hp-drill-pill">{f}</span>
                  ))}
                </span>
              )}
              {activeView === "health-metadata" && (() => {
                const detail = syncDetails?.get(t.filePath.replace(/\\/g, "/").toLowerCase());
                if (detail) {
                  return (
                    <span className="hp-drill-col hp-drill-col-info hp-sync-conflicts">
                      {detail.conflicts.map(c => {
                        const canResolve = c.field === "title" || c.field === "bpm";
                        return (
                          <span key={c.field} className="hp-sync-field">
                            <span className="hp-sync-label">{c.field}</span>
                            <span className="hp-sync-values">
                              <span className="hp-sync-rb" title={`rekordbox: ${c.rb_value}`}>
                                {canResolve && onResolveConflict ? (
                                  <button className="hp-sync-use-btn" title={`Write "${c.rb_value}" to Serato`}
                                    onClick={(e) => { e.stopPropagation(); onResolveConflict(t.filePath, c.field, c.rb_value, "serato"); }}>
                                    RB: {c.rb_value.slice(0, 20)}
                                  </button>
                                ) : (
                                  <span>RB: {c.rb_value.slice(0, 20)}</span>
                                )}
                              </span>
                              <span className="hp-sync-sr" title={`Serato: ${c.sr_value}`}>
                                {canResolve && onResolveConflict ? (
                                  <button className="hp-sync-use-btn" title={`Write "${c.sr_value}" to rekordbox`}
                                    onClick={(e) => { e.stopPropagation(); onResolveConflict(t.filePath, c.field, c.sr_value, "rekordbox"); }}>
                                    SR: {c.sr_value.slice(0, 20)}
                                  </button>
                                ) : (
                                  <span>SR: {c.sr_value.slice(0, 20)}</span>
                                )}
                              </span>
                            </span>
                          </span>
                        );
                      })}
                    </span>
                  );
                }
                return (
                  <span className="hp-drill-col hp-drill-col-info">
                    {t.missingFields.map(f => (
                      <span key={f} className="hp-drill-pill hp-drill-pill-meta">{f}</span>
                    ))}
                  </span>
                );
              })()}
              {activeView === "health-missing-files" && (
                <span className="hp-drill-col hp-drill-col-info hp-drill-path-info" title={t.filePath}>
                  {t.filePath.split("/").slice(-3).join("/")}
                </span>
              )}
              {activeView === "health-orphans" && (
                <span className="hp-drill-col hp-drill-col-info hp-drill-stale-info">
                  {t.dateAdded ? t.dateAdded.slice(0, 10) : "\u2014"}
                </span>
              )}
              <span className="hp-drill-col hp-drill-col-source">
                <span className={`hp-drill-source hp-drill-source-${t.source === "rekordbox" ? "rb" : t.source === "serato" ? "sr" : t.source}`}>
                  {sourceLabel(t.source)}
                </span>
              </span>
              {onFlagTrack && (
                <button className={`hp-drill-col hp-drill-flag-btn${flaggedPaths?.has(t.filePath) ? " hp-drill-flag-btn--active" : ""}`} title={flaggedPaths?.has(t.filePath) ? "Unflag — remove replacement marker" : "Flag for replacement"} onClick={(e) => { e.stopPropagation(); onFlagTrack(t); }}>
                  ⚑
                </button>
              )}
              {onRelocateTrack && (
                <button className="hp-drill-col hp-drill-enrich-btn" title="Relocate / replace with better file" onClick={(e) => { e.stopPropagation(); onRelocateTrack(t); }}>
                  📂
                </button>
              )}
              {onEnrichTrack && (
                <button className="hp-drill-col hp-drill-enrich-btn" title="Find metadata in stores" onClick={(e) => { e.stopPropagation(); onEnrichTrack(t); }}>
                  ✦
                </button>
              )}
              {onRemoveTrack && (
                <button className="hp-drill-col hp-drill-remove-btn" title="Remove from library" onClick={(e) => { e.stopPropagation(); onRemoveTrack(t, e); }}>
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function HealthDrilldown({ activeView, onBack, onNavigate, onEditTrackTags, onEnrichTrack }: {
  activeView: ActiveView;
  onBack: () => void;
  onNavigate?: (view: ActiveView) => void;
  onEditTrackTags?: (filePaths: string[]) => void;
  onEnrichTrack?: (track: { title: string; artist: string; filePath: string }) => void;
}) {
  const toast = useToast();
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
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [tagFilters, setTagFilters] = useState<Set<string>>(new Set());

  // Multi-select for batch operations (missing-tags, quality, orphans, missing-files)
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const isMissingTags = activeView === "health-missing-tags";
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

  // ── Batch enrichment state machine ──────────────────────────
  type EnrichPhase = "idle" | "enriching" | "reviewing" | "applying" | "done";
  interface EnrichTrackResult {
    track: HealthTrack;
    analysis: AnalysisResult | null;
    error: string | null;
    fieldFlags: Record<string, boolean>;
    applied: boolean;
    skipped: boolean;
  }
  const [enrichPhase, setEnrichPhase] = useState<EnrichPhase>("idle");
  const [enrichResults, setEnrichResults] = useState<EnrichTrackResult[]>([]);
  const [enrichIndex, setEnrichIndex] = useState(0);
  const [enrichTotal, setEnrichTotal] = useState(0);
  const [enrichCurrentTrack, setEnrichCurrentTrack] = useState<string>("");
  const [enrichStatus, setEnrichStatus] = useState<string>("");
  const enrichCancelRef = useRef(false);
  const enrichUnlistenRef = useRef<(() => void) | null>(null);

  const FIELD_LABELS: Record<string, string> = {
    title: "Title", artist: "Artist", album: "Album", genre: "Genre",
    year: "Year", label: "Label", bpm: "BPM", key: "Key",
  };

  const startBatchEnrich = useCallback(async () => {
    const selectedTracks = tracks.filter(t => selectedPaths.has(t.filePath));
    if (selectedTracks.length === 0) return;

    enrichCancelRef.current = false;
    setEnrichPhase("enriching");
    setEnrichResults([]);
    setEnrichIndex(0);
    setEnrichTotal(selectedTracks.length);

    // Prime library cache once before batch
    await primeLibraryCache();

    try {
      // Try backend batch_enrich_tracks first (handles AcoustID for zero-tag tracks)
      // Look up full existing metadata from library cache (HealthTrack only has 5 fields)
      const libraryTracks = await getLibraryTracks();
      const normP = (p: string) => p.replace(/\\/g, "/").toLowerCase();
      const libByPath = new Map(libraryTracks.map(lt => [normP(lt.file_path), lt]));

      const batchInputs = selectedTracks.map(t => {
        const lib = libByPath.get(normP(t.filePath));
        return {
          title: t.cleanedTitle || t.title.trim(),
          artist: t.artist.trim(),
          filePath: t.filePath,
          source: t.source,
          existing: {
            title: t.title || null,
            artist: t.artist || null,
            bpm: t.bpm || null,
            key: t.key || null,
            genre: t.genre || null,
            label: (lib?.label as string) || null,
            year: (lib?.year as string) || null,
            album: (lib?.album as string) || null,
            isrc: (lib?.isrc as string) || null,
          },
        };
      });

      setEnrichCurrentTrack(`Batch enriching ${selectedTracks.length} tracks…`);
      setEnrichStatus("");

      // Subscribe to per-track progress events from backend
      const unlisten = await listen<{ current: number; total: number; track_title: string; status: string }>(
        "batch-enrich-progress",
        (event) => {
          setEnrichIndex(event.payload.current);
          setEnrichTotal(event.payload.total);
          setEnrichCurrentTrack(event.payload.track_title);
          setEnrichStatus(event.payload.status);
        },
      );
      enrichUnlistenRef.current = unlisten;

      try {
        const { results: batchResults, error: batchError } = await batchEnrichTracks(batchInputs);

        if (!batchError && batchResults.length === selectedTracks.length) {
          // Backend batch succeeded — map results to UI shape
          const results: EnrichTrackResult[] = selectedTracks.map((t, i) => {
            const { analysis, error } = batchResults[i];
            const fieldFlags: Record<string, boolean> = {};
            if (analysis) {
              analysis.diff.forEach(d => { fieldFlags[d.field] = d.apply; });
            }
            return { track: t, analysis, error, fieldFlags, applied: false, skipped: false };
          });
          setEnrichIndex(selectedTracks.length);
          setEnrichStatus("");
          setEnrichResults(results);
          setEnrichPhase("reviewing");
          return;
        }
      } finally {
        unlisten();
        enrichUnlistenRef.current = null;
      }

      // Fallback: per-track API enrichment (Tier 1 text search via website API)
      const results: EnrichTrackResult[] = [];
      for (let i = 0; i < selectedTracks.length; i++) {
        if (enrichCancelRef.current) break;
        const t = selectedTracks[i];
        setEnrichIndex(i + 1);
        setEnrichCurrentTrack(t.cleanedTitle || t.title || t.filePath.split("/").pop() || "Unknown");

        const title = t.cleanedTitle || t.title.trim();
        const artist = t.artist.trim();
        const { analysis, error } = await analyzeTrack(title, artist, t.filePath);

        const fieldFlags: Record<string, boolean> = {};
        if (analysis) {
          analysis.diff.forEach(d => { fieldFlags[d.field] = d.apply; });
        }

        results.push({ track: t, analysis, error, fieldFlags, applied: false, skipped: false });

        if (i < selectedTracks.length - 1) await delay(500);
      }

      setEnrichResults(results);
      setEnrichPhase("reviewing");
    } catch (err) {
      // Error recovery: transition to safe state so user isn't stuck in "enriching" forever
      toast.error("Enrichment failed", err instanceof Error ? err.message : String(err));
      if (enrichUnlistenRef.current) { enrichUnlistenRef.current(); enrichUnlistenRef.current = null; }
      setEnrichPhase("idle");
      setEnrichStatus("");
    } finally {
      clearLibraryCache();
    }
  }, [tracks, selectedPaths, toast]);

  const handleEnrichFieldToggle = useCallback((resultIdx: number, field: string, checked: boolean) => {
    setEnrichResults(prev => {
      const next = [...prev];
      next[resultIdx] = { ...next[resultIdx], fieldFlags: { ...next[resultIdx].fieldFlags, [field]: checked } };
      return next;
    });
  }, []);

  const handleEnrichApplySingle = useCallback(async (resultIdx: number) => {
    const item = enrichResults[resultIdx];
    if (!item?.analysis?.track_file_path) return;

    const payload: Record<string, string | number> = {};
    item.analysis.diff.forEach(d => {
      if (item.fieldFlags[d.field] && d.suggested !== null) payload[d.field] = d.suggested;
    });
    if (!Object.keys(payload).length) return;

    const { error } = await applyEnrichment(
      item.analysis.track_file_path,
      payload,
      item.analysis.track_source,
    );

    setEnrichResults(prev => {
      const next = [...prev];
      next[resultIdx] = { ...next[resultIdx], applied: !error, error: error ?? null };
      return next;
    });

    if (!error) {
      toast.success("Tags updated", item.track.cleanedTitle || item.track.title);
    } else {
      toast.error("Failed to update", error);
    }
  }, [enrichResults, toast]);

  const handleEnrichSkipSingle = useCallback((resultIdx: number) => {
    setEnrichResults(prev => {
      const next = [...prev];
      next[resultIdx] = { ...next[resultIdx], skipped: true };
      return next;
    });
  }, []);

  const handleEnrichApplyAll = useCallback(async () => {
    setEnrichPhase("applying");
    for (let i = 0; i < enrichResults.length; i++) {
      const item = enrichResults[i];
      if (item.applied || item.skipped || !item.analysis?.track_file_path) continue;
      const hasChanged = item.analysis.diff.some(d => d.changed && item.fieldFlags[d.field]);
      if (!hasChanged) continue;

      const payload: Record<string, string | number> = {};
      item.analysis.diff.forEach(d => {
        if (item.fieldFlags[d.field] && d.suggested !== null) payload[d.field] = d.suggested;
      });
      if (!Object.keys(payload).length) continue;

      const { error } = await applyEnrichment(
        item.analysis.track_file_path,
        payload,
        item.analysis.track_source,
      );

      setEnrichResults(prev => {
        const next = [...prev];
        next[i] = { ...next[i], applied: !error, error: error ?? null };
        return next;
      });

      if (i < enrichResults.length - 1) await delay(200);
    }
    setEnrichPhase("done");
  }, [enrichResults]);

  const handleEnrichDismiss = useCallback(() => {
    enrichCancelRef.current = true;
    if (enrichUnlistenRef.current) { enrichUnlistenRef.current(); enrichUnlistenRef.current = null; }
    setEnrichPhase("idle");
    setEnrichResults([]);
    setEnrichIndex(0);
    setEnrichTotal(0);
    setEnrichStatus("");
  }, []);

  const enrichSummary = useMemo(() => {
    const applied = enrichResults.filter(r => r.applied).length;
    const skipped = enrichResults.filter(r => r.skipped).length;
    const noMatch = enrichResults.filter(r => !r.analysis?.best_match && !r.error).length;
    const errored = enrichResults.filter(r => r.error && !r.applied).length;
    return { applied, skipped, noMatch, errored };
  }, [enrichResults]);

  // ── Batch actions for multi-select drilldowns ───────────────

  const [batchRemoving, setBatchRemoving] = useState(false);
  const [batchRelocating, setBatchRelocating] = useState(false);

  const handleBatchRemove = useCallback(async (target: "rekordbox" | "serato" | "both") => {
    if (selectedPaths.size === 0) return;
    setBatchRemoving(true);
    const paths = [...selectedPaths];
    try {
      if (target === "rekordbox" || target === "both") {
        await invoke("remove_rekordbox_track_refs", { paths });
      }
      if (target === "serato" || target === "both") {
        await invoke("remove_serato_track_refs", { paths });
      }
      // Remove from UI
      const removedSet = new Set(paths);
      setTracks(prev => prev.filter(t => !removedSet.has(t.filePath)));
      setSelectedPaths(new Set());
      for (const p of paths) {
        invoke("clear_health_track_by_path", { filePath: p }).catch(() => {});
      }
      toast.success(`Removed ${paths.length} track${paths.length !== 1 ? "s" : ""}`);
    } catch (e) {
      toast.error("Batch remove failed", e instanceof Error ? e.message : String(e));
    }
    setBatchRemoving(false);
  }, [selectedPaths, toast]);

  const handleBatchFlag = useCallback(async () => {
    if (selectedPaths.size === 0) return;
    const paths = [...selectedPaths];
    try {
      await invoke("batch_flag_tracks", { paths, flagValue: true });
      setFlaggedPaths(prev => {
        const next = new Set(prev);
        for (const p of paths) next.add(p);
        return next;
      });
      toast.success(`Flagged ${paths.length} track${paths.length !== 1 ? "s" : ""} for replacement`);
    } catch (e) {
      toast.error("Batch flag failed", e instanceof Error ? e.message : String(e));
    }
  }, [selectedPaths, toast]);

  const handleBatchRelocate = useCallback(async () => {
    if (selectedPaths.size === 0) return;
    setBatchRelocating(true);
    try {
      // Pick a new folder
      const newFolder = await invoke<string | null>("pick_directory");
      if (!newFolder) { setBatchRelocating(false); return; }

      // Detect common prefix from selected missing-file paths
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
      // Ensure commonPrefix is a directory (remove trailing partial match)
      if (commonPrefix && !commonPrefix.endsWith("/")) {
        commonPrefix = commonPrefix.substring(0, commonPrefix.lastIndexOf("/") + 1);
      }

      // Build relocations: old_path → newFolder + relative_path
      const relocations: [string, string][] = oldPaths.map(old => {
        const relative = commonPrefix ? old.substring(commonPrefix.length) : old.split("/").pop() || old;
        const newPath = `${newFolder.replace(/\/$/, "")}/${relative}`;
        return [old, newPath];
      });

      const result = await invoke<{ rbUpdated: number; srUpdated: number; errors: string[] }>(
        "batch_relocate_tracks", { relocations }
      );

      // Remove successfully relocated tracks from UI
      const relocated = new Set(oldPaths);
      setTracks(prev => prev.filter(t => !relocated.has(t.filePath)));
      setSelectedPaths(new Set());

      if (result.errors.length > 0) {
        toast.info(`Relocated with ${result.errors.length} warning${result.errors.length !== 1 ? "s" : ""}`, result.errors[0]);
      } else {
        toast.success(`Relocated ${relocations.length} track${relocations.length !== 1 ? "s" : ""}`);
      }
    } catch (e) {
      toast.error("Batch relocate failed", e instanceof Error ? e.message : String(e));
    }
    setBatchRelocating(false);
  }, [selectedPaths, tracks, toast]);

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

  const handleBatchResolveConflicts = useCallback(async (useSource: "rekordbox" | "serato") => {
    if (selectedPaths.size === 0) return;
    setBatchResolving(true);
    try {
      // Build resolution items from syncDetails for all selected tracks
      const items: { file_path: string; field: string; use_value: string; target: string }[] = [];
      const selectedTracks = tracks.filter(t => selectedPaths.has(t.filePath));

      for (const t of selectedTracks) {
        const key = t.filePath.replace(/\\/g, "/").toLowerCase();
        const detail = syncDetails.get(key);
        if (!detail) continue;
        for (const c of detail.conflicts) {
          const useValue = useSource === "rekordbox" ? c.rb_value : c.sr_value;
          // Write the chosen value to the OTHER db
          const target = useSource === "rekordbox" ? "serato" : "rekordbox";
          items.push({ file_path: t.filePath, field: c.field, use_value: useValue, target });
        }
      }

      if (items.length === 0) {
        toast.info("No conflicts found for selected tracks");
        setBatchResolving(false);
        return;
      }

      const result = await invoke<{ resolved: number; errors: string[] }>(
        "batch_resolve_sync_conflicts", { items }
      );

      // Remove resolved tracks from UI
      const resolvedSet = new Set(selectedTracks.map(t => t.filePath));
      setTracks(prev => prev.filter(t => !resolvedSet.has(t.filePath)));
      setSyncDetails(prev => {
        const next = new Map(prev);
        for (const t of selectedTracks) {
          next.delete(t.filePath.replace(/\\/g, "/").toLowerCase());
        }
        return next;
      });
      setSelectedPaths(new Set());

      if (result.errors.length > 0) {
        toast.info(`Resolved ${result.resolved} conflict${result.resolved !== 1 ? "s" : ""} with ${result.errors.length} warning${result.errors.length !== 1 ? "s" : ""}`, result.errors[0]);
      } else {
        toast.success(`Resolved ${result.resolved} conflict${result.resolved !== 1 ? "s" : ""} using ${useSource === "rekordbox" ? "Rekordbox" : "Serato"} values`);
      }
    } catch (e) {
      toast.error("Batch resolve failed", e instanceof Error ? e.message : String(e));
    }
    setBatchResolving(false);
  }, [selectedPaths, tracks, syncDetails, toast]);

  // Flag for replacement (Low Quality only)
  const [flaggedPaths, setFlaggedPaths] = useState<Set<string>>(new Set());
  const handleFlagTrack = useCallback(async (track: HealthTrack) => {
    try {
      const nowFlagged = await invoke<boolean>("toggle_health_track_flag", { filePath: track.filePath });
      setFlaggedPaths(prev => {
        const next = new Set(prev);
        if (nowFlagged) next.add(track.filePath); else next.delete(track.filePath);
        return next;
      });
    } catch {} // best-effort
  }, []);

  // ── Right-click context menu for Health drilldown rows ──────
  const [drillCtx, setDrillCtx] = useState<{ x: number; y: number; track: HealthTrack } | null>(null);
  const [ctxPos, setCtxPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const ctxMenuRef = useRef<HTMLDivElement>(null);

  const handleDrillContextMenu = useCallback((track: HealthTrack, e: React.MouseEvent) => {
    setDrillCtx({ x: e.clientX, y: e.clientY, track });
  }, []);

  // Close context menu on outside click or Escape
  useEffect(() => {
    if (!drillCtx) return;
    const close = () => setDrillCtx(null);
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setDrillCtx(null); };
    document.addEventListener("click", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("click", close); document.removeEventListener("keydown", esc); };
  }, [drillCtx]);

  // Clamp context menu to viewport bounds after render
  useEffect(() => {
    if (!drillCtx) return;
    setCtxPos({ top: drillCtx.y, left: drillCtx.x });
    // Wait one frame for the menu to render, then clamp
    requestAnimationFrame(() => {
      if (!ctxMenuRef.current) return;
      const rect = ctxMenuRef.current.getBoundingClientRect();
      const clampedLeft = Math.min(drillCtx.x, window.innerWidth - rect.width - 8);
      const clampedTop = Math.min(drillCtx.y, window.innerHeight - rect.height - 8);
      setCtxPos({ top: Math.max(8, clampedTop), left: Math.max(8, clampedLeft) });
    });
  }, [drillCtx]);

  // Track removal from drilldown — available for missing-files, quality, orphans
  const canRemove = ["health-missing-files", "health-quality", "health-orphans"].includes(activeView);
  const canEnrich = activeView === "health-missing-tags" || activeView === "health-quality";

  // Relocate handler for missing files
  const handleRelocateTrack = useCallback(async (track: HealthTrack) => {
    try {
      // Open native file picker
      const newPath = await invoke<string | null>("pick_library_file");
      if (!newPath) return; // User cancelled
      const result = await invoke<{ rekordboxUpdated: boolean; seratoUpdated: boolean; errors: string[] }>(
        "relocate_track", { oldPath: track.filePath, newPath }
      );
      if (result.errors.length > 0) {
        toast.info( "Relocated with warnings", result.errors.join(", "));
      } else {
        toast.success( "Track relocated");
      }
      // Remove from local list + durable cache (path is now valid — issue resolved)
      setTracks(prev => prev.filter(t => t.filePath !== track.filePath));
      invoke("clear_health_track_by_path", { filePath: track.filePath }).catch(() => {});
    } catch (e) {
      toast.error( "Failed to relocate", e instanceof Error ? e.message : String(e));
    }
  }, [toast]);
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
    } else {
      // For low quality: navigate to Stores panel for store search
      if (onNavigate) onNavigate("stores" as ActiveView);
    }
  }, [activeView, onNavigate, onEditTrackTags, onEnrichTrack]);

  const handleResolveConflict = useCallback(async (filePath: string, field: string, useValue: string, target: string) => {
    try {
      const result = await invoke<{ ok: boolean; errors: string[] }>(
        "resolve_sync_conflict", { filePath, field, useValue, target }
      );
      if (result.errors.length > 0) {
        toast.info( "Resolved with notes", result.errors.join(", "));
      } else {
        toast.success( "Conflict resolved");
      }
      // Remove the resolved conflict from the detail map
      setSyncDetails(prev => {
        const next = new Map(prev);
        const key = filePath.replace(/\\/g, "/").toLowerCase();
        const detail = next.get(key);
        if (detail) {
          const remaining = detail.conflicts.filter(c => c.field !== field);
          if (remaining.length === 0) {
            next.delete(key);
            // Also remove from the track list
            setTracks(prev => prev.filter(t => t.filePath.replace(/\\/g, "/").toLowerCase() !== key));
          } else {
            next.set(key, { ...detail, conflicts: remaining });
          }
        }
        return next;
      });
    } catch (e) {
      toast.error( "Failed to resolve", e instanceof Error ? e.message : String(e));
    }
  }, [toast]);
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
      if (target === "rekordbox" || target === "both") {
        await invoke("remove_rekordbox_track_refs", { paths: [path] });
      }
      if (target === "serato" || target === "both") {
        await invoke("remove_serato_track_refs", { paths: [path] });
      }
      setTracks(prev => prev.filter(t => t.filePath !== path));
      // Clear from durable analysis cache
      invoke("clear_health_track_by_path", { filePath: path }).catch(() => {});
    } catch (e) {
      toast.error( "Failed to remove track", e instanceof Error ? e.message : String(e));
    }
    setRemoveMenu(null);
  }, [toast]);

  const config: Record<string, { command: string; title: string; icon: string; color: string; emptyTitle?: string; emptyMsg: string; description: string }> = {
    "health-quality":      { command: "get_low_quality_tracks",  title: "Low Quality",              icon: "\u25BD", color: "#D85C74", emptyTitle: "Sound quality is solid", emptyMsg: "Every track in your library meets your quality threshold. Your audience hears what you intended.", description: "Tracks with bitrate below your quality threshold. Lossless formats are excluded." },
    "health-missing-tags": { command: "get_missing_tags_tracks", title: "Missing Tags",                 icon: "\u2298", color: "#6656B2", emptyTitle: "Metadata is complete", emptyMsg: "Every track has title, artist, genre, BPM, and key. Search, sort, and smart playlists will work reliably.", description: "Tracks missing essential metadata fields like artist, title, genre, BPM, or key." },
    "health-missing-files":{ command: "get_missing_files_tracks",title: "Missing Files",            icon: "\u26A0", color: "#ef4444", emptyTitle: "All files accounted for", emptyMsg: "Every track in your library points to a real file on disk. Nothing is broken or missing.", description: "Tracks in your library that point to files no longer on disk." },
    "health-orphans":      { command: "get_stale_tracks",        title: "Stale Tracks",             icon: "\u29D6", color: "#00d4ff", emptyTitle: "No dead weight", emptyMsg: "Every track in your library has been played at least once, or was added recently. Nothing is gathering dust.", description: "Tracks in your library that have never been played." },
    "health-metadata":     { command: "get_metadata_issues",     title: "Sync Conflicts",           icon: "\u21C4", color: "#C47AAC", emptyTitle: "Libraries are in sync", emptyMsg: "Rekordbox and Serato agree on all metadata. You can switch between apps without surprises.", description: "Tracks where rekordbox and Serato have different metadata values." },
  };

  const cfg = config[activeView];

  useEffect(() => {
    if (!cfg) return;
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

    Promise.race([invoke<HealthTrack[]>(cfg.command), timeout])
      .then((result) => {
        if (!cancelled) {
          drilldownCache[activeView] = result;
          setTracks(result);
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

  // Source counts
  const sourceCounts = useMemo(() => {
    const m: Record<string, number> = {};
    tracks.forEach(t => { m[t.source] = (m[t.source] || 0) + 1; });
    return m;
  }, [tracks]);

  // Filter + sort
  const filtered = useMemo(() => {
    let list = tracks;
    // Source filter
    if (sourceFilter !== "all") {
      list = list.filter(t => t.source === sourceFilter);
    }
    // Tag field filter (missing tags view)
    if (tagFilters.size > 0 && activeView === "health-missing-tags") {
      list = list.filter(t => t.missingFields.some(f => tagFilters.has(f)));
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
  }, [tracks, search, sortCol, sortAsc, activeView, sourceFilter, tagFilters]);

  const handleSort = (col: typeof sortCol) => {
    if (sortCol === col) setSortAsc(p => !p);
    else { setSortCol(col); setSortAsc(true); }
  };

  if (!cfg) return null;

  const sourceLabel = (s: string) =>
    s === "rekordbox" ? "RB" : s === "serato" ? "SR" : s === "orphan" ? "File" : s;

  return (
    <div className="hp-drill-view" style={{ "--drill-color": cfg.color, "--drill-color-rgb": hexToRgb(cfg.color) } as React.CSSProperties}>
      <div className="hp-drill-header">
        <button className="hp-drill-back" onClick={onBack}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 3 L5 8 L10 13"/>
          </svg>
        </button>
        <span className="hp-drill-icon" style={{ color: cfg.color }}>{cfg.icon}</span>
        <h2 className="hp-drill-title">{cfg.title}</h2>
        {!loading && !error && tracks.length > 0 && (
          <input
            className="hp-drill-search"
            type="text"
            placeholder="Search tracks..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        )}
        <span className="hp-drill-count">
          {loading ? "" : error ? "" : `${filtered.length}${search ? ` / ${tracks.length}` : ""} track${filtered.length !== 1 ? "s" : ""}`}
        </span>
      </div>

      {/* Description bar */}
      {!loading && !error && tracks.length > 0 && (
        <div className="hp-drill-desc">{cfg.description}</div>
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

          {/* Bitrate distribution (quality view only) */}
          {activeView === "health-quality" && bitrateDistribution && bitrateDistribution.length > 0 && (
            <div className="hp-drill-bitrate-bar">
              {bitrateDistribution.map(({ bitrate, count }) => {
                const pct = (count / tracks.length) * 100;
                const cls = bitrate <= 128 ? "critical" : bitrate <= 192 ? "warn" : "mild";
                return (
                  <div key={bitrate} className={`hp-drill-bitrate-seg hp-drill-bitrate-seg--${cls}`}
                    style={{ flex: pct }}
                  >
                    <span className="hp-drill-bitrate-label">{bitrate}</span>
                    <div className="hp-drill-bitrate-tooltip">
                      {bitrate} kbps — {count.toLocaleString()} track{count !== 1 ? "s" : ""}
                    </div>
                  </div>
                );
              })}
            </div>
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
            invoke<HealthTrack[]>(cfg.command)
              .then(r => { drilldownCache[activeView] = r; setTracks(r); setLoading(false); })
              .catch(e => { setError(String(e)); setLoading(false); });
          }}>
            Retry
          </button>
        </div>
      )}

      {!loading && !error && tracks.length === 0 && (
        <div className="hp-drill-empty">
          <div className="hp-drill-empty-badge">✓</div>
          <div className="hp-drill-empty-title">{cfg.emptyTitle || "All Clear"}</div>
          <div className="hp-drill-empty-msg">{cfg.emptyMsg}</div>
          <button className="hp-drill-btn hp-drill-btn-secondary" onClick={onBack}>
            ← Back to Health
          </button>
        </div>
      )}

      {!loading && !error && tracks.length > 0 && (
        <div className="hp-drill-list">
          {/* Batch action toolbar for multi-select drilldowns */}
          {hasMultiSelect && selectedPaths.size > 0 && (
            <div className="hp-drill-batch-bar">
              <span className="hp-drill-batch-count">{selectedPaths.size} selected</span>

              {/* Missing Tags actions */}
              {isMissingTags && (
                <>
                  <button className="hp-drill-btn hp-drill-btn-primary" onClick={() => {
                    if (onEditTrackTags) onEditTrackTags([...selectedPaths]);
                  }}>
                    Edit Tags ({selectedPaths.size})
                  </button>
                  <button className="hp-drill-btn hp-drill-btn-enrich" onClick={startBatchEnrich} disabled={enrichPhase !== "idle"}>
                    ✦ Enrich Selected ({selectedPaths.size})
                  </button>
                </>
              )}

              {/* Low Quality actions */}
              {activeView === "health-quality" && (
                <>
                  <button className="hp-drill-btn hp-drill-btn-primary" onClick={handleBatchFlag}>
                    Flag Selected ({selectedPaths.size})
                  </button>
                  <button className="hp-drill-btn hp-drill-btn-danger" onClick={() => handleBatchRemove("both")} disabled={batchRemoving}>
                    {batchRemoving ? "Removing…" : `Remove Selected (${selectedPaths.size})`}
                  </button>
                </>
              )}

              {/* Stale Tracks actions */}
              {activeView === "health-orphans" && (
                <>
                  <button className="hp-drill-btn hp-drill-btn-primary" onClick={handleBatchFlag}>
                    Keep ({selectedPaths.size})
                  </button>
                  <button className="hp-drill-btn hp-drill-btn-danger" onClick={() => handleBatchRemove("both")} disabled={batchRemoving}>
                    {batchRemoving ? "Removing…" : `Remove Selected (${selectedPaths.size})`}
                  </button>
                </>
              )}

              {/* Missing Files actions */}
              {activeView === "health-missing-files" && (
                <>
                  <button className="hp-drill-btn hp-drill-btn-primary" onClick={handleBatchRelocate} disabled={batchRelocating}>
                    {batchRelocating ? "Relocating…" : `Relocate Selected (${selectedPaths.size})`}
                  </button>
                  <button className="hp-drill-btn hp-drill-btn-danger" onClick={() => handleBatchRemove("both")} disabled={batchRemoving}>
                    {batchRemoving ? "Removing…" : `Remove Selected (${selectedPaths.size})`}
                  </button>
                </>
              )}

              {/* Sync Conflicts actions */}
              {activeView === "health-metadata" && (
                <>
                  <button className="hp-drill-btn hp-drill-btn-primary" onClick={() => handleBatchResolveConflicts("rekordbox")} disabled={batchResolving}>
                    {batchResolving ? "Resolving…" : `Use Rekordbox (${selectedPaths.size})`}
                  </button>
                  <button className="hp-drill-btn hp-drill-btn-resolve-sr" onClick={() => handleBatchResolveConflicts("serato")} disabled={batchResolving}>
                    {batchResolving ? "Resolving…" : `Use Serato (${selectedPaths.size})`}
                  </button>
                </>
              )}

              <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => setSelectedPaths(new Set())}>
                Clear
              </button>
            </div>
          )}

          {/* ── Batch enrichment inline UI ── */}
          {enrichPhase === "enriching" && (
            <div className="hp-enrich-progress">
              <div className="hp-enrich-progress-bar">
                <div className="hp-enrich-progress-fill" style={{ width: `${enrichTotal > 0 ? (enrichIndex / enrichTotal) * 100 : 0}%` }} />
              </div>
              <div className="hp-enrich-progress-text">
                {enrichStatus === "analyzing" ? "Analyzing" : enrichStatus === "matched" ? "Matched" : enrichStatus === "no_match" ? "No match" : enrichStatus === "error" ? "Error" : "Processing"}{" "}
                {enrichIndex} of {enrichTotal}
                <span className="hp-enrich-progress-track">{enrichCurrentTrack}</span>
                {enrichStatus && enrichStatus !== "analyzing" && (
                  <span className={`hp-enrich-progress-status hp-enrich-status-${enrichStatus}`}>
                    {enrichStatus === "matched" ? "✓" : enrichStatus === "no_match" ? "—" : enrichStatus === "error" ? "✗" : ""}
                  </span>
                )}
              </div>
              <button className="hp-drill-btn hp-drill-btn-secondary hp-enrich-cancel-btn" onClick={handleEnrichDismiss}>
                Cancel
              </button>
            </div>
          )}

          {(enrichPhase === "reviewing" || enrichPhase === "applying" || enrichPhase === "done") && (
            <div className="hp-enrich-review">
              <div className="hp-enrich-review-header">
                <span className="hp-enrich-review-title">
                  {enrichPhase === "done" ? "Enrichment Complete" : enrichPhase === "applying" ? "Applying changes…" : "Review Suggestions"}
                </span>
                {enrichPhase === "reviewing" && enrichResults.some(r => r.analysis?.best_match && !r.applied && !r.skipped) && (
                  <button className="hp-drill-btn hp-drill-btn-enrich" onClick={handleEnrichApplyAll}>
                    Apply All Remaining
                  </button>
                )}
                <button className="hp-drill-btn hp-drill-btn-secondary" onClick={handleEnrichDismiss}>
                  {enrichPhase === "done" ? "Dismiss" : "Cancel"}
                </button>
              </div>

              {enrichPhase === "done" && (
                <div className="hp-enrich-summary">
                  {enrichSummary.applied > 0 && <span className="hp-enrich-summary-stat hp-enrich-stat-applied">Applied {enrichSummary.applied}</span>}
                  {enrichSummary.skipped > 0 && <span className="hp-enrich-summary-stat hp-enrich-stat-skipped">Skipped {enrichSummary.skipped}</span>}
                  {enrichSummary.noMatch > 0 && <span className="hp-enrich-summary-stat hp-enrich-stat-nomatch">No match {enrichSummary.noMatch}</span>}
                  {enrichSummary.errored > 0 && <span className="hp-enrich-summary-stat hp-enrich-stat-error">Errors {enrichSummary.errored}</span>}
                </div>
              )}

              <div className="hp-enrich-cards">
                {enrichResults.map((r, idx) => {
                  const changedFields = r.analysis?.diff.filter(d => d.changed) ?? [];
                  const trackName = r.track.cleanedTitle || r.track.title || r.track.filePath.split("/").pop() || "Unknown";
                  const isActionable = !r.applied && !r.skipped && changedFields.length > 0;
                  return (
                    <div key={r.track.filePath} className={`hp-enrich-card${r.applied ? " hp-enrich-card-applied" : ""}${r.skipped ? " hp-enrich-card-skipped" : ""}`}>
                      <div className="hp-enrich-card-head">
                        <span className="hp-enrich-card-name" title={trackName}>{trackName}</span>
                        <span className="hp-enrich-card-artist">{r.track.artist}</span>
                        {r.analysis?.best_match && (
                          <span className={`hp-enrich-card-score ${r.analysis.best_score >= 80 ? "high" : r.analysis.best_score >= 50 ? "mid" : "low"}`}>
                            {r.analysis.best_score}%
                          </span>
                        )}
                        {r.applied && <span className="hp-enrich-card-badge hp-enrich-badge-applied">Applied</span>}
                        {r.skipped && <span className="hp-enrich-card-badge hp-enrich-badge-skipped">Skipped</span>}
                      </div>

                      {/* Derivative warning — north star: preserve DJ derivative identity */}
                      {changedFields.some(d => (d as DiffField).is_derivative_match) && !r.applied && (
                        <div className="hp-enrich-card-derivative">
                          ⚠ Possible edit/remix/derivative — suggestions are reference only. Review carefully before applying.
                        </div>
                      )}

                      {r.error && !r.applied && (
                        <div className="hp-enrich-card-error">{r.error}</div>
                      )}

                      {!r.analysis?.best_match && !r.error && (
                        <div className="hp-enrich-card-nomatch">No match found</div>
                      )}

                      {changedFields.length > 0 && (
                        <div className="hp-enrich-card-fields">
                          {changedFields.map(d => (
                            <div key={d.field} className="hp-enrich-field-row">
                              {isActionable && (
                                <label className="hp-enrich-field-check">
                                  <input type="checkbox" checked={!!r.fieldFlags[d.field]}
                                    onChange={e => handleEnrichFieldToggle(idx, d.field, e.target.checked)} />
                                </label>
                              )}
                              <span className="hp-enrich-field-name">{FIELD_LABELS[d.field] || d.field}</span>
                              <span className="hp-enrich-field-current">{d.current !== null ? String(d.current) : <em>empty</em>}</span>
                              <span className="hp-enrich-field-arrow">→</span>
                              <span className="hp-enrich-field-suggested">{String(d.suggested)}</span>
                              <span className="hp-enrich-field-confidence">{d.confidence}%</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {isActionable && enrichPhase === "reviewing" && (
                        <div className="hp-enrich-card-actions">
                          <button className="hp-drill-btn hp-drill-btn-primary hp-enrich-card-apply" onClick={() => handleEnrichApplySingle(idx)}>
                            Apply
                          </button>
                          <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => handleEnrichSkipSingle(idx)}>
                            Skip
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="hp-drill-list-header">
            {hasMultiSelect && (
              <span className="hp-drill-col hp-drill-col-check">
                <input type="checkbox"
                  checked={filtered.length > 0 && filtered.every(t => selectedPaths.has(t.filePath))}
                  onChange={() => toggleSelectAll(filtered)}
                />
              </span>
            )}
            <span className="hp-drill-col hp-drill-col-title hp-drill-sortable" onClick={() => handleSort("title")}>
              Title {sortCol === "title" ? (sortAsc ? "\u25B4" : "\u25BE") : ""}
            </span>
            <span className="hp-drill-col hp-drill-col-artist hp-drill-sortable" onClick={() => handleSort("artist")}>
              Artist {sortCol === "artist" ? (sortAsc ? "\u25B4" : "\u25BE") : ""}
            </span>
            {activeView === "health-quality" && <span className="hp-drill-col hp-drill-col-info hp-drill-sortable" onClick={() => handleSort("info")}>Bitrate {sortCol === "info" ? (sortAsc ? "\u25B4" : "\u25BE") : ""}</span>}
            {activeView === "health-missing-tags" && <span className="hp-drill-col hp-drill-col-info">Missing</span>}
            {activeView === "health-metadata" && <span className="hp-drill-col hp-drill-col-info">Differs</span>}
            {activeView === "health-missing-files" && <span className="hp-drill-col hp-drill-col-info">Location</span>}
            {activeView === "health-orphans" && <span className="hp-drill-col hp-drill-col-info hp-drill-sortable" onClick={() => handleSort("info")}>Added {sortCol === "info" ? (sortAsc ? "\u25B4" : "\u25BE") : ""}</span>}
            <span className="hp-drill-col hp-drill-col-source hp-drill-sortable" onClick={() => handleSort("source")}>
              Source {sortCol === "source" ? (sortAsc ? "\u25B4" : "\u25BE") : ""}
            </span>
          </div>
          <VirtualDrillList filtered={filtered} activeView={activeView} sourceLabel={sourceLabel} onRemoveTrack={canRemove ? handleRemoveTrack : undefined} onEnrichTrack={canEnrich ? handleEnrichTrack : undefined} onRelocateTrack={canRemove ? handleRelocateTrack : undefined} onFlagTrack={activeView === "health-quality" ? handleFlagTrack : undefined} flaggedPaths={flaggedPaths} syncDetails={activeView === "health-metadata" ? syncDetails : undefined} onResolveConflict={activeView === "health-metadata" ? handleResolveConflict : undefined} selectedPaths={hasMultiSelect ? selectedPaths : undefined} onToggleSelect={hasMultiSelect ? toggleSelectPath : undefined} onRowContextMenu={handleDrillContextMenu} />
        </div>
      )}

      {/* ── Health drilldown right-click context menu ── */}
      {drillCtx && (
        <div ref={ctxMenuRef} className="hp-ctx-menu" style={{ top: ctxPos.top, left: ctxPos.left }} onClick={e => e.stopPropagation()}>
          <div className="hp-ctx-header">
            {drillCtx.track.cleanedTitle || drillCtx.track.title || "(untitled)"}
            {drillCtx.track.artist && <span className="hp-ctx-artist"> — {drillCtx.track.artist}</span>}
          </div>
          <div className="hp-ctx-divider" />

          {/* Universal actions */}
          <button className="hp-ctx-item" onClick={() => {
            const path = drillCtx.track.filePath;
            if (path) revealItemInDir(path).catch(() => {});
            setDrillCtx(null);
          }}>
            Reveal in Finder
          </button>
          <button className="hp-ctx-item" onClick={() => {
            const t = drillCtx.track;
            const line = `${t.artist || ""} - ${t.title || ""}`.trim().replace(/^- /, "");
            navigator.clipboard.writeText(line).catch(() => {});
            setDrillCtx(null);
          }}>
            Copy Artist — Title
          </button>
          {onEditTrackTags && (
            <button className="hp-ctx-item" onClick={() => {
              onEditTrackTags([drillCtx.track.filePath]);
              setDrillCtx(null);
            }}>
              Edit Tags
            </button>
          )}

          {/* View-specific actions */}
          {canEnrich && onEnrichTrack && (
            <>
              <div className="hp-ctx-divider" />
              <button className="hp-ctx-item" onClick={() => {
                handleEnrichTrack(drillCtx.track);
                setDrillCtx(null);
              }}>
                ✦ Identify in Stores
              </button>
            </>
          )}
          {activeView === "health-missing-files" && (
            <>
              <div className="hp-ctx-divider" />
              <button className="hp-ctx-item" onClick={() => {
                handleRelocateTrack(drillCtx.track);
                setDrillCtx(null);
              }}>
                Relocate File…
              </button>
            </>
          )}
          {(activeView === "health-quality" || activeView === "health-orphans") && (
            <>
              <div className="hp-ctx-divider" />
              <button className="hp-ctx-item" onClick={() => {
                handleFlagTrack(drillCtx.track);
                setDrillCtx(null);
              }}>
                {flaggedPaths.has(drillCtx.track.filePath) ? "Unflag" : activeView === "health-orphans" ? "Keep (dismiss)" : "Flag for Replacement"}
              </button>
            </>
          )}

          {/* Destructive — always last */}
          {canRemove && (
            <>
              <div className="hp-ctx-divider" />
              <button className="hp-ctx-item hp-ctx-danger" onClick={() => {
                handleRemoveTrack(drillCtx.track);
                setDrillCtx(null);
              }}>
                Remove from Library
              </button>
            </>
          )}
        </div>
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
                    <span className="hp-drill-source hp-drill-source-rb">RB</span> Remove from rekordbox
                  </button>
                )}
                {(removeMenu.track.source === "serato" || removeMenu.track.source === "both") && (
                  <button className="hp-remove-menu-item" onClick={() => executeRemove(removeMenu.track, "serato")}>
                    <span className="hp-drill-source hp-drill-source-sr">SR</span> Remove from Serato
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
    </div>
  );
}

// ── Main component ────────────────────────────────────────────
export default function HealthPanel({ activeView, onNavigate, counts, scan, onStartScan, totalTracks, onEditTrackTags, onEnrichTrack }: Props) {
  const isDone     = scan.status === "done";
  // Must be declared before any conditional returns — Rules of Hooks
  const welcomeRef = useRef<HTMLDivElement>(null);

  // Clear drilldown cache when scan starts and when it completes
  useEffect(() => {
    if (scan.status === "running" || scan.status === "done") clearDrilldownCache();
  }, [scan.status]);

  // ── Duplicates review state ───────────────────────────────
  const [dupPhase, setDupPhase]               = useState<DupPhase>("idle");
  const [dupClusters, setDupClusters]         = useState<DuplicateCluster[]>([]);
  const [dupTotalScanned, setDupTotalScanned] = useState(0);
  const [selCluster, setSelCluster]           = useState(0);
  const [dupActions, setDupActions]           = useState<Record<string, ClusterDecision>>({});
  const [dupApply, setDupApply]               = useState<ApplyResult | null>(null);
  const [dupError, setDupError]               = useState<string | null>(null);

  // ── Cluster multi-select state ───────────────────────────
  const [selectedClusters, setSelectedClusters] = useState<Set<string>>(new Set());

  const toggleClusterSel = useCallback((id: string) => {
    setSelectedClusters(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);
  const selectAllClusters = useCallback(() => {
    setSelectedClusters(new Set(dupClusters.map(c => c.id)));
  }, [dupClusters]);
  const selectNoneClusters = useCallback(() => {
    setSelectedClusters(new Set());
  }, []);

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

  const bucketSet = useMemo(() => {
    const s = new Set<string>();
    for (const b of bucket) s.add(`${b.clusterId}:${b.trackIdx}`);
    return s;
  }, [bucket]);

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
    const msgs: string[] = [];
    let ok = true;

    // 1. Serato restore — copy backup files back
    if (lastApply.seratoBackupDir) {
      try {
        const r = await invoke<{ restored: string[]; errors: string[] }>(
          "restore_serato_backup", { backupDir: lastApply.seratoBackupDir });
        if (r.restored.length > 0) msgs.push(`Serato: restored ${r.restored.join(", ")}`);
        if (r.errors.length > 0) { ok = false; msgs.push(...r.errors.map((e: string) => `Serato error: ${e}`)); }
      } catch (e: unknown) { ok = false; msgs.push(`Serato restore failed: ${e instanceof Error ? e.message : String(e)}`); }
    }

    // 2. Rekordbox — DO NOT modify encrypted DB; show instructions
    if (lastApply.rekordboxBackupDir || lastApply.rekordboxExportPath) {
      msgs.push("rekordbox: Cannot auto-restore encrypted database. If you previously exported a cleanup XML, re-import your original XML backup in rekordbox to undo changes.");
    }

    // 3. Trash — best-effort message
    if (restoreTrash && lastApply.trashedFiles.length > 0) {
      msgs.push(`${lastApply.trashedFiles.length} file(s) were moved to Trash. Restore them manually from your system Trash — Cadence cannot programmatically restore trashed files.`);
    }

    if (msgs.length === 0) msgs.push("No actions were needed — nothing to restore.");

    setRestoring(false);
    setRestoreResult({ ok, messages: msgs });
  }, [lastApply, restoreTrash]);

  // Start duplicate detection scan
  const startDupScan = useCallback(async () => {
    setDupPhase("scanning");
    setDupError(null);
    if (import.meta.env.DEV) console.log("[dup-scan] starting invoke...");
    try {
      const r = await invoke<DuplicateResult>("detect_duplicates");
      if (import.meta.env.DEV) console.log("[dup-scan] got result:", r.clusters.length, "clusters,", r.totalScanned, "scanned");
      setDupClusters(r.clusters);
      setDupTotalScanned(r.totalScanned);
      // Initialize actions with recommended defaults
      const acts: Record<string, ClusterDecision> = {};
      for (const c of r.clusters) {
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
    } catch (e: unknown) {
      if (import.meta.env.DEV) console.error("[dup-scan] error:", e);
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
  const addToBucket = useCallback((cid: string, idx: number, track: DuplicateTrack) => {
    setBucket(prev => {
      if (prev.some(b => b.clusterId === cid && b.trackIdx === idx)) return prev;
      const dec = dupActions[cid];
      const rem = dec?.removals[idx];
      return [...prev, {
        clusterId: cid, trackIdx: idx, path: track.file_path,
        sources: [...track.sources],
        removeFrom: {
          rekordbox: rem?.removeFromRb ?? track.sources.includes("rb"),
          serato:    rem?.removeFromSr ?? track.sources.includes("sr"),
        },
        trashFile: rem?.moveToTrash ?? false,
      }];
    });
  }, [dupActions]);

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

  // Bulk add selected clusters to bucket
  const addSelectedToBucket = useCallback(() => {
    const items: BucketItem[] = [];
    for (const c of dupClusters) {
      if (!selectedClusters.has(c.id)) continue;
      const dec = dupActions[c.id];
      if (!dec) continue;
      c.tracks.forEach((t, i) => {
        if (i === dec.keepIdx) return;
        if (bucketSet.has(`${c.id}:${i}`)) return; // already in bucket
        const rem = dec.removals[i];
        items.push({
          clusterId: c.id, trackIdx: i, path: t.file_path,
          sources: [...t.sources],
          removeFrom: {
            rekordbox: rem?.removeFromRb ?? t.sources.includes("rb"),
            serato: rem?.removeFromSr ?? t.sources.includes("sr"),
          },
          trashFile: rem?.moveToTrash ?? false,
        });
      });
    }
    if (items.length > 0) setBucket(prev => [...prev, ...items]);
    setSelectedClusters(new Set());
  }, [dupClusters, dupActions, selectedClusters, bucketSet]);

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
        try {
          const sr = await invoke<{ serato_backup_dir: string | null; cadence_snapshot: string | null; serato_db_removed: number; errors: string[] }>(
            "remove_serato_track_refs", { paths: uniqueSr });
          res.seratoRemoved = sr.serato_db_removed;
          srBackupDir = sr.serato_backup_dir ?? null;
          if (!cadenceSnap) cadenceSnap = sr.cadence_snapshot ?? null;
          if (sr.serato_backup_dir) res.backupPaths.push(sr.serato_backup_dir);
          res.errors.push(...sr.errors);
        } catch (e: unknown) { res.errors.push(`Serato: ${e instanceof Error ? e.message : String(e)}`); }
      }
      if (uniqueRb.length > 0) {
        try {
          const rb = await invoke<{ rekordbox_backup_dir: string | null; cadence_snapshot: string | null; rekordbox_removed: number; errors: string[] }>(
            "remove_rekordbox_track_refs", { paths: uniqueRb });
          res.rekordboxRemoved = rb.rekordbox_removed;
          rbBackupDir = rb.rekordbox_backup_dir ?? null;
          if (!cadenceSnap) cadenceSnap = rb.cadence_snapshot ?? null;
          if (rb.rekordbox_backup_dir) res.backupPaths.push(rb.rekordbox_backup_dir);
          res.errors.push(...rb.errors);
        } catch (e: unknown) { res.errors.push(`rekordbox: ${e instanceof Error ? e.message : String(e)}`); }
      }
      if (uniqueTrash.length > 0) {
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
    } catch (e: unknown) {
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
        try {
          const sr = await invoke<{
            serato_backup_dir: string | null; cadence_snapshot: string | null;
            serato_db_removed: number; errors: string[];
          }>("remove_serato_track_refs", { paths: uniqueSr });
          res.seratoRemoved = sr.serato_db_removed;
          srBackupDir2 = sr.serato_backup_dir ?? null;
          if (!cadenceSnap2) cadenceSnap2 = sr.cadence_snapshot ?? null;
          if (sr.serato_backup_dir) res.backupPaths.push(sr.serato_backup_dir);
          res.errors.push(...sr.errors);
        } catch (e: unknown) { res.errors.push(`Serato: ${e instanceof Error ? e.message : String(e)}`); }
      }
      // 2. Rekordbox direct DB removal
      if (uniqueRb.length > 0) {
        try {
          const rb = await invoke<{
            rekordbox_backup_dir: string | null; cadence_snapshot: string | null;
            rekordbox_removed: number; errors: string[];
          }>("remove_rekordbox_track_refs", { paths: uniqueRb });
          res.rekordboxRemoved = rb.rekordbox_removed;
          rbBackupDir2 = rb.rekordbox_backup_dir ?? null;
          if (!cadenceSnap2) cadenceSnap2 = rb.cadence_snapshot ?? null;
          if (rb.rekordbox_backup_dir) res.backupPaths.push(rb.rekordbox_backup_dir);
          res.errors.push(...rb.errors);
        } catch (e: unknown) { res.errors.push(`rekordbox: ${e instanceof Error ? e.message : String(e)}`); }
      }
      // 3. Trash files
      if (uniqueTrash.length > 0) {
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
    } catch (e: unknown) {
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
    const currentCluster = dupClusters[selCluster];
    const entries = selectedClusters.size > 0
      ? Object.entries(dupActions).filter(([cid]) => selectedClusters.has(cid))
      : currentCluster
        ? Object.entries(dupActions).filter(([cid]) => cid === currentCluster.id)
        : Object.entries(dupActions);
    return entries.reduce((sum, [, dec]) => {
      return sum + Object.values(dec.removals).filter(r => r.removeFromRb || r.removeFromSr || r.moveToTrash).length;
    }, 0);
  }, [dupActions, dupClusters, selCluster, selectedClusters]);

  // ── View transition key — triggers CSS animation on view change ──
  const viewKey = activeView === "health-duplicates" ? "dup"
    : activeView === "health-overview" ? `overview-${scan.status}`
    : activeView;

  // ── Duplicates drilldown ────────────────────────────────────
  if (activeView === "health-duplicates") {
    const cluster = dupClusters[selCluster];
    const action  = cluster ? dupActions[cluster.id] : undefined;

    return (
      <div className="hp-dup-root hp-view-transition" key={viewKey}>
        {/* Hidden SVG defs for spinner gradient */}
        <svg width="0" height="0" style={{ position: "absolute" }}><defs><linearGradient id="dup-grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#E8A93E" /><stop offset="100%" stopColor="#D85C74" /></linearGradient></defs></svg>
        {/* Header bar */}
        <div className="hp-dup-header">
          <button className="hp-dup-back" onClick={() => onNavigate("health-overview")} title="Back">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </button>
          <span className="hp-drill-icon" style={{ color: "#E8A93E" }}>⧉</span>
          <div className="hp-dup-header-title">Duplicates</div>
          <div className="hp-dup-header-meta">
            {dupPhase === "review" && `${dupClusters.length} clusters · ${dupTotalScanned.toLocaleString()} scanned`}
            {dupPhase === "scanning" && "Scanning…"}
          </div>
          {dupPhase === "review" && dupClusters.length > 0 && (
            <button
              className={`hp-drill-btn hp-drill-btn-secondary hp-auto-btn${showAutoClean ? " active" : ""}`}
              onClick={() => setShowAutoClean(s => !s)}
            >
              Auto Clean…
            </button>
          )}
          {lastApply && (
            <button
              className="hp-drill-btn hp-drill-btn-secondary hp-restore-btn"
              onClick={() => { setShowRestoreModal(true); setRestoreResult(null); setRestoreTrash(false); }}
            >
              Restore Previous
              <span className="hp-restore-ts">
                {new Date(lastApply.lastApplyAt).toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
              </span>
            </button>
          )}
        </div>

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
                { key: "conservative" as const, label: "Conservative", desc: "Remove from library only — never trash files" },
                { key: "balanced" as const, label: "Balanced", desc: "Remove + trash when safe (all refs removed)" },
                { key: "aggressive" as const, label: "Aggressive", desc: "Trash more aggressively — safety checks still apply" },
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

        {/* Review — cluster list + detail */}
        {dupPhase === "review" && dupClusters.length > 0 && !bucketView && (
          <div className="hp-dup-body">
            {/* Cluster sidebar */}
            <div className="hp-dup-sidebar">
              <div className="hp-dup-sidebar-head">
                <span className="hp-dup-sidebar-count">{dupClusters.length}</span> clusters
                <div className="hp-dup-sidebar-sel">
                  <button className="hp-sel-btn" onClick={selectAllClusters}>All</button>
                  <button className="hp-sel-btn" onClick={selectNoneClusters}>None</button>
                </div>
              </div>
              {/* Bulk action bar */}
              {selectedClusters.size > 0 && (
                <div className="hp-dup-bulk-bar">
                  <span className="hp-dup-bulk-count">{selectedClusters.size} selected</span>
                  <button className="hp-drill-btn hp-drill-btn-primary hp-drill-btn-sm" onClick={addSelectedToBucket}>
                    + Add to Bucket
                  </button>
                  <button className="hp-drill-btn hp-drill-btn-secondary hp-drill-btn-sm" onClick={selectNoneClusters}>
                    Clear
                  </button>
                </div>
              )}
              <div className="hp-dup-sidebar-list">
                {dupClusters.map((c, i) => (
                  <div
                    key={c.id}
                    className={`hp-dup-cluster-item${i === selCluster ? " active" : ""}${selectedClusters.has(c.id) ? " selected" : ""}`}
                    onClick={() => setSelCluster(i)}
                  >
                    <input
                      type="checkbox"
                      className="hp-dup-cluster-check"
                      checked={selectedClusters.has(c.id)}
                      onChange={() => toggleClusterSel(c.id)}
                      onClick={e => e.stopPropagation()}
                    />
                    <div className="hp-dup-cluster-text">
                      <div className="hp-dup-cluster-name">{c.tracks[0]?.title || "Unknown"}</div>
                      <div className="hp-dup-cluster-meta">
                        {c.tracks[0]?.artist || "Unknown"} · {c.tracks.length} copies
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Detail panel */}
            <div className="hp-dup-detail">
              {cluster && action && (
                <>
                  <div className="hp-dup-detail-head">
                    <div className="hp-dup-detail-title">{cluster.tracks[0]?.title}</div>
                    <div className="hp-dup-detail-artist">{cluster.tracks[0]?.artist}</div>
                  </div>
                  <div className="hp-dup-candidates">
                    {cluster.tracks.map((t, i) => {
                      const isKeep = action.keepIdx === i;
                      const rem    = action.removals[i];
                      const inBucket = !isKeep && bucketSet.has(`${cluster.id}:${i}`);
                      return (
                        <div key={`${cluster.id}:${i}`} className={`hp-dup-candidate${isKeep ? " keep" : ""}${inBucket ? " bucketed" : ""}`}>
                          {/* Keep radio */}
                          <div className="hp-dup-keep-col">
                            <label className="hp-dup-radio" title="Keep this copy">
                              <input
                                type="radio"
                                name={`keep-${cluster.id}`}
                                checked={isKeep}
                                onChange={() => changeKeep(cluster.id, i)}
                              />
                              <span className="hp-dup-radio-mark" />
                              <span className="hp-dup-keep-label">{isKeep ? "Keep" : ""}</span>
                            </label>
                          </div>

                          {/* Track info */}
                          <div className="hp-dup-info">
                            <div className="hp-dup-info-row">
                              <span className="hp-dup-info-bpm">{t.bpm || "—"} BPM</span>
                              <span className="hp-dup-info-key" style={{ color: camelotColor(t.key), background: `${camelotColor(t.key)}15`, borderColor: `${camelotColor(t.key)}25` }}>{t.key || "—"}</span>
                              <span className="hp-dup-info-dur">{t.duration || "—"}</span>
                              {t.bitrate && <span className="hp-dup-info-br">{t.bitrate}k</span>}
                            </div>
                            <div className="hp-dup-info-path" title={t.file_path}>
                              {t.file_path.split("/").slice(-2).join("/")}
                            </div>
                            <div className="hp-dup-badges">
                              {t.sources.map(s => (
                                <span key={s} className={`hp-dup-badge hp-dup-badge-${s}`}>
                                  {s === "rb" ? "RB" : "SR"}
                                </span>
                              ))}
                            </div>
                          </div>

                          {/* Removal toggles — only for non-kept tracks */}
                          {!isKeep && rem && (
                            <div className="hp-dup-remove-col">
                              {t.sources.includes("rb") && (
                                <label className="hp-dup-toggle">
                                  <input type="checkbox" checked={rem.removeFromRb}
                                    onChange={() => toggleRemoval(cluster.id, i, "removeFromRb")} />
                                  <span className="hp-dup-toggle-label">Remove from RB</span>
                                </label>
                              )}
                              {t.sources.includes("sr") && (
                                <label className="hp-dup-toggle">
                                  <input type="checkbox" checked={rem.removeFromSr}
                                    onChange={() => toggleRemoval(cluster.id, i, "removeFromSr")} />
                                  <span className="hp-dup-toggle-label">Remove from SR</span>
                                </label>
                              )}
                              <label className="hp-dup-toggle hp-dup-toggle-trash">
                                <input type="checkbox" checked={rem.moveToTrash}
                                  onChange={() => toggleRemoval(cluster.id, i, "moveToTrash")} />
                                <span className="hp-dup-toggle-label">Trash file</span>
                              </label>
                              <button
                                className={`hp-bucket-add-btn${inBucket ? " active" : ""}`}
                                onClick={() => inBucket
                                  ? removeFromBucket(cluster.id, i)
                                  : addToBucket(cluster.id, i, t)}
                              >
                                {inBucket ? "− Bucket" : "+ Bucket"}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {/* Bottom action bar */}
              <div className="hp-dup-actionbar">
                {dupError && <div className="hp-dup-error">{dupError}</div>}
                <div className="hp-dup-actionbar-summary">
                  {dupRemovalCount} track{dupRemovalCount !== 1 ? "s" : ""} will be affected
                  {selectedClusters.size > 0 && ` (${selectedClusters.size} group${selectedClusters.size !== 1 ? "s" : ""} selected)`}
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
                        Apply Cleanup
                      </button>
                  </UpgradeGate>
                </div>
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

        {/* Done — results */}
        {dupPhase === "done" && (
          <div className="hp-dup-empty">
            {dupApply ? (
              <>
                <div className="hp-done-hero">
                  <div className="hp-done-check">
                    <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
                      <circle cx="16" cy="16" r="15" stroke="#28c840" strokeWidth="2" opacity="0.3"/>
                      <path d="M10 16.5L14 20.5L22 12.5" stroke="#28c840" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </div>
                  <div className="hp-done-title">Cleanup Complete</div>
                </div>

                <div className="hp-done-summary">
                  {dupApply.seratoRemoved > 0 && (
                    <div className="hp-done-item">
                      <span className="hp-dup-badge hp-dup-badge-sr">SR</span>
                      <span className="hp-done-item-text">
                        {dupApply.seratoRemoved} track{dupApply.seratoRemoved !== 1 ? "s" : ""} removed
                      </span>
                      <span className="hp-done-item-note">Applied</span>
                    </div>
                  )}
                  {dupApply.rekordboxRemoved > 0 && (
                    <div className="hp-done-item">
                      <span className="hp-dup-badge hp-dup-badge-rb">RB</span>
                      <span className="hp-done-item-text">
                        {dupApply.rekordboxRemoved} track{dupApply.rekordboxRemoved !== 1 ? "s" : ""} removed from rekordbox
                      </span>
                    </div>
                  )}
                  {dupApply.filesTrashed > 0 && (
                    <div className="hp-done-item">
                      <span className="hp-done-item-icon">&#x1F5D1;</span>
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
                  <div className="hp-done-backup">Backup saved — restore anytime from this screen</div>
                )}

                <div className="hp-drill-actions">
                  <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => { setDupPhase("idle"); setDupApply(null); setDupClusters([]); }}>
                    Done
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="hp-dup-done-icon">✓</div>
                <div className="hp-dup-empty-title">No Duplicates Found</div>
                <div className="hp-dup-empty-desc">
                  Scanned {dupTotalScanned.toLocaleString()} tracks — your library is clean!
                </div>
                <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => { setDupPhase("idle"); onNavigate("health-overview"); }}>
                  Back to Overview
                </button>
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
                      <strong>{new Date(lastApply.lastApplyAt).toLocaleString()}</strong>.
                    </p>
                    {lastApply.seratoBackupDir && (
                      <div className="hp-restore-item">
                        <span className="hp-dup-badge hp-dup-badge-sr">SR</span>
                        Restore Serato database from backup
                      </div>
                    )}
                    {(lastApply.rekordboxBackupDir || lastApply.rekordboxExportPath) && (
                      <div className="hp-restore-item">
                        <span className="hp-dup-badge hp-dup-badge-rb">RB</span>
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
        const verdictColor = healthScore >= 80 ? "#4ade80" : healthScore >= 50 ? "#E8A93E" : healthScore > 25 ? "#fb923c" : "#ef4444";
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
                <div className="hp-ov-verdict" style={{ color: verdictColor, background: "none", WebkitBackgroundClip: "unset", WebkitTextFillColor: "unset" }}>{verdict}</div>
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
