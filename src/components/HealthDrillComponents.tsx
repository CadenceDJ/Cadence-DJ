/**
 * HealthDrillComponents — virtualized list components extracted from HealthPanel.
 * VirtualDrillList: the main health drilldown row renderer (quality, tags, files, etc.)
 * DupClusterList: virtualized duplicate cluster sidebar.
 */
import { useRef, useState, useEffect, useCallback } from "react";
import type { DuplicateCluster } from "../lib/duplicates";

// ── Shared constants ─────────────────────────────────────

const DEFAULT_ROW_H = 36;
const OVERSCAN = 12;

function rowHeightForView(activeView: string): number {
  if (activeView === "health-missing-files") return 38;
  return DEFAULT_ROW_H;
}

function viewClassSuffix(activeView: string): string {
  return activeView.replace(/^health-/, "");
}

// ── HealthTrack type (matches backend shape) ─────────────

export interface HealthTrack {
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

// ── DupClusterList ───────────────────────────────────────

export function DupClusterList({ clusters, selCluster, selectedClusters, onSelectCluster, onToggleClusterSel }: {
  clusters: DuplicateCluster[];
  selCluster: number;
  selectedClusters: Set<string>;
  onSelectCluster: (i: number) => void;
  onToggleClusterSel: (id: string) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [listHeight, setListHeight] = useState(300);
  const ITEM_H = 52;
  const ITEM_OVERSCAN = 8;

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setListHeight(entry.contentRect.height));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const totalH = clusters.length * ITEM_H;
  const startIdx = Math.max(0, Math.floor(scrollTop / ITEM_H) - ITEM_OVERSCAN);
  const visibleCount = Math.ceil(listHeight / ITEM_H) + ITEM_OVERSCAN * 2;
  const endIdx = Math.min(clusters.length, startIdx + visibleCount);
  const visible = clusters.slice(startIdx, endIdx);
  const offsetY = startIdx * ITEM_H;

  return (
    <div className="hp-dup-sidebar-list" ref={listRef} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}>
      <div style={{ height: totalH, position: "relative" }}>
        <div style={{ position: "absolute", top: offsetY, left: 0, right: 0 }}>
          {visible.map((c, vi) => {
            const i = startIdx + vi;
            return (
              <div key={c.id}
                className={`hp-dup-cluster-item${i === selCluster ? " active" : ""}${selectedClusters.has(c.id) ? " selected" : ""}`}
                style={{ height: ITEM_H }}
                onClick={() => onSelectCluster(i)}
                tabIndex={0} role="option" aria-selected={i === selCluster}
                onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelectCluster(i); } }}>
                <input type="checkbox" className="hp-dup-cluster-check"
                  checked={selectedClusters.has(c.id)}
                  onChange={() => onToggleClusterSel(c.id)}
                  onClick={e => e.stopPropagation()} />
                <div className="hp-dup-cluster-text">
                  <div className="hp-dup-cluster-name">{c.tracks[0]?.title || "Unknown"}</div>
                  <div className="hp-dup-cluster-meta">{c.tracks[0]?.artist || "Unknown"} · {c.tracks.length} copies</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ── VirtualDrillList ─────────────────────────────────────

export function VirtualDrillList({ filtered, activeView, sourceLabel, onRemoveTrack, onEnrichTrack, onRelocateTrack, onReplaceTrack, onFlagTrack, onScanForFile, flaggedPaths, syncDetails, onResolveConflict, selectedPaths, onToggleSelect, onRowContextMenu, priorityRankByPath, qualityThreshold, enrichmentTiersByPath, conflictClassByPath, scanOutcomeByPath }: {
  filtered: HealthTrack[];
  activeView: string;
  sourceLabel: (s: string) => string;
  onRemoveTrack?: (track: HealthTrack, e?: React.MouseEvent) => void;
  onEnrichTrack?: (track: HealthTrack) => void;
  onRelocateTrack?: (track: HealthTrack) => void;
  onReplaceTrack?: (track: HealthTrack) => void;
  onFlagTrack?: (track: HealthTrack) => void;
  onScanForFile?: (track: HealthTrack, e: React.MouseEvent) => void;
  flaggedPaths?: Set<string>;
  syncDetails?: Map<string, { file_path: string; conflicts: { field: string; rb_value: string; sr_value: string }[] }>;
  onResolveConflict?: (filePath: string, field: string, useValue: string, target: string) => void;
  selectedPaths?: Set<string>;
  onToggleSelect?: (filePath: string) => void;
  onRowContextMenu?: (track: HealthTrack, e: React.MouseEvent) => void;
  priorityRankByPath?: Map<string, number>;
  qualityThreshold?: number;
  enrichmentTiersByPath?: Map<string, {
    tier: "match" | "worth_check" | "derivative" | "none";
    conf: number | null;
    top?: { field: string; suggested_value: string; confidence: number }[];
  }>;
  conflictClassByPath?: Map<string, "gap-only" | "has-mismatches" | "none">;
  scanOutcomeByPath?: Map<string, { kind: "found"; newPath: string } | { kind: "unfound" }>;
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

  const rowH = rowHeightForView(activeView);
  const viewSuffix = viewClassSuffix(activeView);
  const totalH = filtered.length * rowH;
  const startIdx = Math.max(0, Math.floor(scrollTop / rowH) - OVERSCAN);
  const endIdx = Math.min(filtered.length, Math.ceil((scrollTop + viewH) / rowH) + OVERSCAN);
  const offsetY = startIdx * rowH;

  return (
    <div className={`hp-drill-list-body hp-drill-list-body--${viewSuffix}`} ref={containerRef} onScroll={onScroll}>
      <div style={{ height: totalH, position: "relative" }}>
        <div style={{ position: "absolute", top: offsetY, left: 0, right: 0 }}>
          {filtered.slice(startIdx, endIdx).map((t, i) => (
            <div key={`${t.filePath}-${startIdx + i}`}
              className={`hp-drill-row hp-drill-row--${viewSuffix}${selectedPaths?.has(t.filePath) ? " hp-drill-row-selected" : ""}${flaggedPaths?.has(t.filePath) ? " hp-drill-row-flagged" : ""}`}
              style={{ height: rowH }}
              onContextMenu={onRowContextMenu ? (e) => { e.preventDefault(); onRowContextMenu(t, e); } : undefined}>
              {onToggleSelect && (
                <span className="hp-drill-col hp-drill-col-check">
                  <input type="checkbox" checked={selectedPaths?.has(t.filePath) ?? false} onChange={() => onToggleSelect(t.filePath)} />
                </span>
              )}
              {activeView === "health-quality" && priorityRankByPath && (() => {
                const rank = priorityRankByPath.get(t.filePath);
                const pc = t.playCount ?? 0;
                const br = t.bitrate ?? 0;
                const gap = qualityThreshold ? Math.max(0, qualityThreshold - br) : 0;
                const reason = gap > 0
                  ? `${pc} play${pc === 1 ? "" : "s"} · ${gap} kbps below threshold`
                  : `${pc} play${pc === 1 ? "" : "s"}`;
                return (
                  <span className="hp-drill-col hp-drill-rank" title={reason}>
                    #{rank ?? "—"}
                  </span>
                );
              })()}
              <span className="hp-drill-col hp-drill-col-title" title={t.filePath}>
                {t.cleanedTitle ? (
                  <><span className="hp-drill-cleaned-title">{t.cleanedTitle}</span><span className="hp-drill-raw-title">{t.title}</span></>
                ) : (t.title || "(untitled)")}
              </span>
              <span className="hp-drill-col hp-drill-col-artist">{t.artist || "\u2014"}</span>
              {activeView === "health-quality" && (
                <span className={`hp-drill-col hp-drill-col-info ${
                  t.bitrate && t.bitrate <= 128 ? "hp-drill-badge-critical" :
                  t.bitrate && t.bitrate <= 192 ? "hp-drill-badge-warn" : "hp-drill-badge-mild"
                }`}>{t.bitrate ? `${t.bitrate} kbps` : "\u2014"}</span>
              )}
              {activeView === "health-missing-tags" && (() => {
                const tierInfo = enrichmentTiersByPath?.get(t.filePath);
                const tier = tierInfo?.tier ?? "none";
                const confPct = tierInfo?.conf != null ? Math.round(tierInfo.conf * 100) : null;
                const tierLabel = tier === "match" ? "Match" : tier === "worth_check" ? "Review" : tier === "derivative" ? "Version" : null;
                const headline =
                  tier === "match" ? `${confPct ?? ""}% match — ready to apply`
                  : tier === "worth_check" ? `${confPct ?? ""}% — review before applying`
                  : tier === "derivative" ? `Alternative-version match — manual check only${confPct != null ? ` (${confPct}%)` : ""}`
                  : "No match cached — run Find matches";
                const top = tierInfo?.top ?? [];
                let tierTitle = headline;
                if (top.length > 0) {
                  const lines = top.map(s => {
                    const v = (s.suggested_value || "").slice(0, 80);
                    return `  ${s.field}: ${v}`;
                  });
                  tierTitle = `${headline}\nProposed:\n${lines.join("\n")}`;
                }
                return (
                  <span className="hp-drill-col hp-drill-col-info">
                    {tierLabel && (
                      <span className={`hp-drill-tier hp-drill-tier--${tier}`} title={tierTitle}>
                        <span className="hp-drill-tier-dot" aria-hidden="true" />
                        {tierLabel}
                      </span>
                    )}
                    {t.missingFields.map(f => (
                      <span key={f} className={`hp-drill-pill hp-pill-${f.toLowerCase().replace(/\s+/g, "-")}`}>{f}</span>
                    ))}
                  </span>
                );
              })()}
              {activeView === "health-metadata" && (() => {
                const detail = syncDetails?.get(t.filePath.replace(/\\/g, "/").toLowerCase());
                const cls = conflictClassByPath?.get(t.filePath);
                const classChip = cls === "gap-only" ? (
                  <span className="hp-drill-cclass hp-drill-cclass--gap" title="One side empty, other filled — fillable without judgment">
                    <span className="hp-drill-cclass-dot" aria-hidden="true" />
                    Gap only
                  </span>
                ) : cls === "has-mismatches" ? (
                  <span className="hp-drill-cclass hp-drill-cclass--mismatch" title="At least one conflict has values on both sides that disagree">
                    <span className="hp-drill-cclass-dot" aria-hidden="true" />
                    Mismatch
                  </span>
                ) : null;
                if (detail) {
                  return (
                    <span className="hp-drill-col hp-drill-col-info hp-sync-conflicts">
                      {classChip}
                      {detail.conflicts.map(c => {
                        const canResolve = ["title", "bpm", "artist", "key", "genre"].includes(c.field);
                        const fieldTitle = `${c.field}: rekordbox "${c.rb_value || "(empty)"}" vs Serato "${c.sr_value || "(empty)"}`;
                        return (
                          <span key={c.field} className="hp-sync-field" title={fieldTitle}>
                            <span className="hp-sync-label">{c.field}</span>
                            {canResolve && onResolveConflict ? (
                              <span className="hp-sync-values">
                                <button className="hp-sync-pick hp-sync-pick-rb" title={`Overwrite Serato with: ${c.rb_value || "(empty)"}`}
                                  onClick={(e) => { e.stopPropagation(); onResolveConflict(t.filePath, c.field, c.rb_value, "serato"); }}>
                                  {c.rb_value.slice(0, 18)}
                                </button>
                                <span className="hp-sync-vs">vs</span>
                                <button className="hp-sync-pick hp-sync-pick-sr" title={`Overwrite rekordbox with: ${c.sr_value || "(empty)"}`}
                                  onClick={(e) => { e.stopPropagation(); onResolveConflict(t.filePath, c.field, c.sr_value, "rekordbox"); }}>
                                  {c.sr_value.slice(0, 18)}
                                </button>
                              </span>
                            ) : (
                              <span className="hp-sync-values">
                                <span className="hp-sync-ro">{c.rb_value.slice(0, 18)}</span>
                                <span className="hp-sync-vs">vs</span>
                                <span className="hp-sync-ro">{c.sr_value.slice(0, 18)}</span>
                              </span>
                            )}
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
              {activeView === "health-missing-files" && (() => {
                const parts = t.filePath.split("/");
                const fileName = parts[parts.length - 1] || "";
                const folder = parts[parts.length - 2] || "";
                const outcome = scanOutcomeByPath?.get(t.filePath);
                const scanChip = outcome?.kind === "found" ? (
                  <span className="hp-drill-scan-chip hp-drill-scan-chip--found" title={`Found at: ${outcome.newPath}`}>
                    <span className="hp-drill-scan-chip-dot" aria-hidden="true" />
                    Found
                  </span>
                ) : outcome?.kind === "unfound" ? (
                  <span className="hp-drill-scan-chip hp-drill-scan-chip--unfound" title="Not found in your search roots — remove the reference or scan more drives">
                    <span className="hp-drill-scan-chip-dot" aria-hidden="true" />
                    Not found
                  </span>
                ) : null;
                return (
                  <span className="hp-drill-col hp-drill-col-info hp-drill-path-info" title={t.filePath}>
                    {scanChip}
                    <span className="hp-drill-path-folder">{folder}/</span>{fileName}
                  </span>
                );
              })()}
              {activeView === "health-orphans" && (
                <span className="hp-drill-col hp-drill-col-info hp-drill-stale-info">
                  {t.dateAdded ? t.dateAdded.slice(0, 10) : "\u2014"}
                </span>
              )}
              <span className="hp-drill-col hp-drill-col-source">
                <span className="chip-source" data-source={t.source}>
                  {sourceLabel(t.source)}
                </span>
              </span>
              {onFlagTrack && (
                <button className={`hp-drill-col hp-drill-flag-btn${flaggedPaths?.has(t.filePath) ? " hp-drill-flag-btn--active" : ""}`}
                  title={flaggedPaths?.has(t.filePath) ? "Unflag — remove replacement marker" : "Flag for replacement"}
                  onClick={(e) => { e.stopPropagation(); onFlagTrack(t); }}>⚑</button>
              )}
              {onScanForFile && (
                <button className="hp-drill-col hp-drill-enrich-btn" title="Scan disk for this file"
                  onClick={(e) => { e.stopPropagation(); onScanForFile(t, e); }}>🔍</button>
              )}
              {onRelocateTrack && (
                <button className="hp-drill-col hp-drill-enrich-btn" title="Relocate / replace with better file"
                  onClick={(e) => { e.stopPropagation(); onRelocateTrack(t); }}>📂</button>
              )}
              {onEnrichTrack && (
                <button className="hp-drill-col hp-drill-enrich-btn"
                  title={activeView === "health-quality" ? "Search stores for HQ version" : "Find metadata in stores"}
                  onClick={(e) => { e.stopPropagation(); onEnrichTrack(t); }}>
                  {activeView === "health-quality" ? "↑" : "✦"}
                </button>
              )}
              {activeView === "health-quality" && onReplaceTrack && (
                <button className="hp-drill-col hp-drill-enrich-btn" title="Replace with a higher-quality file from disk"
                  onClick={(e) => { e.stopPropagation(); onReplaceTrack(t); }}>⇄</button>
              )}
              {onRemoveTrack && (
                <button className="hp-drill-col hp-drill-remove-btn" title="Remove from library"
                  onClick={(e) => { e.stopPropagation(); onRemoveTrack(t, e); }}>×</button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
