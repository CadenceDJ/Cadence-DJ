/**
 * HealthModals — confirmation dialogs extracted from HealthPanel.
 * ConfirmCleanupModal, AutoCleanConsentModal, BatchConfirmModal.
 */
import { useState, useCallback } from "react";
import type { BucketItem } from "../lib/duplicates";

// ── Types ─────────────────────────────────────────────────────

type AutoCleanMode = "conservative" | "balanced" | "aggressive";

export type PendingBatchAction =
  | { kind: "remove"; view: string; count: number; previews: { title: string; artist: string; source: string }[] }
  | { kind: "resolve"; source: "rekordbox" | "serato"; count: number; previews: { title: string; artist: string; source: string }[] };

export interface BatchCompleteInfo {
  action: "relocated" | "removed" | "resolved" | "dismissed" | "enriched" | "cleaned";
  count: number;
  warnings?: number;
  detail?: string;
  /** Breakdown rows: e.g. "rekordbox: 42 paths updated", "Serato: 38 paths updated" */
  breakdown?: { label: string; value: string; badge?: "rb" | "sr" | "file" | "tag" | "skip" }[];
  /** Remaining items in this health category after the operation */
  remaining?: number;
}

// ── ConfirmCleanupModal ─────────────────────────────────────

export function ConfirmCleanupModal({ items, onConfirm, onCancel }: {
  items: BucketItem[];
  onConfirm: (items: BucketItem[]) => void;
  onCancel: () => void;
}) {
  const [localItems, setLocalItems] = useState(items);
  const [confirmText, setConfirmText] = useState("");
  const rbCount = localItems.filter(i => i.removeFrom.rekordbox).length;
  const srCount = localItems.filter(i => i.removeFrom.serato).length;
  const trashCount = localItems.filter(i => i.trashFile).length;
  const totalCount = localItems.length;
  const needsTypedConfirm = totalCount > 10;

  const toggleTrashAll = useCallback((checked: boolean) => {
    setLocalItems(prev => prev.map(i => ({ ...i, trashFile: checked })));
  }, []);

  const previewPaths = localItems.slice(0, 5).map(i => {
    const parts = (i.path || "").split("/");
    return parts.length > 2 ? `.../${parts.slice(-2).join("/")}` : i.path || "(unknown)";
  });

  return (
    <div className="hp-modal-backdrop" onClick={onCancel}>
      <div className="hp-modal" onClick={e => e.stopPropagation()}>
        <div className="hp-modal-title">Confirm Cleanup — {totalCount} track{totalCount !== 1 ? "s" : ""}</div>
        <div className="hp-modal-body">
          <div className="hp-modal-summary">
            {rbCount > 0 && <div className="hp-modal-line"><span className="hp-modal-num">{rbCount}</span> tracks removed from rekordbox</div>}
            {srCount > 0 && <div className="hp-modal-line"><span className="hp-modal-num">{srCount}</span> tracks removed from Serato</div>}
            {trashCount > 0 && <div className="hp-modal-line hp-modal-line-trash"><span className="hp-modal-num">{trashCount}</span> files moved to Trash</div>}
          </div>
          <div className="hp-modal-preview">
            {previewPaths.map((p, i) => (
              <div key={i} className="hp-modal-preview-path">{p}</div>
            ))}
            {totalCount > 5 && <div className="hp-modal-preview-more">...and {totalCount - 5} more</div>}
          </div>
          <label className="hp-modal-toggle">
            <input type="checkbox" checked={trashCount > 0} onChange={e => toggleTrashAll(e.target.checked)} />
            <span>Also move {totalCount} file{totalCount !== 1 ? "s" : ""} to Trash</span>
          </label>
          {needsTypedConfirm && (
            <div className="hp-modal-confirm-input">
              <label>Type <strong>DELETE</strong> to confirm cleanup of {totalCount} tracks:</label>
              <input type="text" value={confirmText} onChange={e => setConfirmText(e.target.value)} placeholder="DELETE" autoFocus />
            </div>
          )}
          <div className="hp-modal-hint">
            Backups will be created before any changes. You can restore from the Duplicates screen.
          </div>
        </div>
        <div className="hp-modal-footer">
          <button className="hp-drill-btn hp-drill-btn-secondary" onClick={onCancel}>Cancel</button>
          <button className="hp-drill-btn hp-drill-btn-primary" onClick={() => onConfirm(localItems)} disabled={needsTypedConfirm && confirmText !== "DELETE"}>
            Apply Changes
          </button>
        </div>
      </div>
    </div>
  );
}

// ── ReplaceCompareModal (Quality Coach — trust moment before replace) ─────

export interface AudioProbe {
  bitrateKbps: number;
  durationSec: number;
  sampleRateHz: number;
  channels: number;
  sizeBytes: number;
  format: string;
  isLossless: boolean;
}

export interface ReplaceCandidate {
  trackTitle: string;
  trackArtist: string;
  oldPath: string;
  newPath: string;
  current: AudioProbe | null;
  candidate: AudioProbe | null;
}

function formatDuration(secs: number): string {
  if (!secs || secs <= 0) return "—";
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "—";
  const mb = bytes / (1024 * 1024);
  if (mb < 1) return `${(bytes / 1024).toFixed(0)} KB`;
  if (mb < 100) return `${mb.toFixed(1)} MB`;
  return `${mb.toFixed(0)} MB`;
}

function formatSampleRate(hz: number): string {
  if (!hz || hz <= 0) return "—";
  return `${(hz / 1000).toFixed(1)} kHz`;
}

export function ProbeCard({ label, probe, filenameFallback }: {
  label: string;
  probe: AudioProbe | null;
  filenameFallback: string;
}) {
  if (!probe) {
    return (
      <div className="hp-replace-compare-card hp-replace-compare-card--unknown">
        <div className="hp-replace-compare-label">{label}</div>
        <div className="hp-replace-compare-filename" title={filenameFallback}>{filenameFallback}</div>
        <div className="hp-replace-compare-stats">
          <div className="hp-replace-compare-stat-hero">—</div>
          <div className="hp-replace-compare-stat-hero-unit">could not probe</div>
        </div>
      </div>
    );
  }
  return (
    <div className="hp-replace-compare-card">
      <div className="hp-replace-compare-header">
        <span className="hp-replace-compare-label">{label}</span>
        <span className={`hp-replace-compare-format${probe.isLossless ? " hp-replace-compare-format--lossless" : ""}`}>
          {probe.format.toUpperCase() || "—"}
        </span>
      </div>
      <div className="hp-replace-compare-stats">
        <div className="hp-replace-compare-stat-hero">
          {probe.isLossless ? "LOSSLESS" : (probe.bitrateKbps > 0 ? probe.bitrateKbps.toLocaleString() : "—")}
        </div>
        <div className="hp-replace-compare-stat-hero-unit">{probe.isLossless ? "" : "kbps"}</div>
      </div>
      <div className="hp-replace-compare-substats">
        <span>{formatDuration(probe.durationSec)}</span>
        <span className="hp-replace-compare-divider">·</span>
        <span>{formatSampleRate(probe.sampleRateHz)}</span>
        <span className="hp-replace-compare-divider">·</span>
        <span>{formatSize(probe.sizeBytes)}</span>
      </div>
    </div>
  );
}

export function ReplaceCompareModal({ candidate, onConfirm, onCancel }: {
  candidate: ReplaceCandidate;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { current, candidate: next, newPath, trackTitle, trackArtist } = candidate;
  const newFilename = newPath.split("/").pop() || newPath;

  // Classify the change: losslessUp / losslessDown / up / down / same / unknown
  const isDowngrade = (() => {
    if (!current || !next) return false;
    if (current.isLossless && !next.isLossless) return true;
    if (!current.isLossless && next.isLossless) return false;
    if (current.isLossless && next.isLossless) return false;
    return next.bitrateKbps > 0 && next.bitrateKbps < current.bitrateKbps;
  })();
  const isSame = (() => {
    if (!current || !next) return false;
    if (current.isLossless !== next.isLossless) return false;
    return current.bitrateKbps === next.bitrateKbps;
  })();
  const isUpgrade = !!current && !!next && !isDowngrade && !isSame;

  const deltaLabel = (() => {
    if (!current || !next) return "?";
    if (current.isLossless && !next.isLossless) return `↓ lossless → ${next.format.toUpperCase() || "lossy"}`;
    if (!current.isLossless && next.isLossless) return `↑ → LOSSLESS`;
    const d = next.bitrateKbps - current.bitrateKbps;
    if (d === 0) return "= same bitrate";
    return d > 0 ? `↑ +${d} kbps` : `↓ ${d} kbps`;
  })();
  const deltaVariant = isUpgrade ? "up" : isDowngrade ? "down" : "same";

  const [confirmText, setConfirmText] = useState("");
  const requiresTypedConfirm = isDowngrade || !current || !next;
  const canApply = !requiresTypedConfirm || confirmText === "DOWNGRADE";

  return (
    <div className="hp-modal-backdrop" onClick={onCancel}>
      <div className="hp-modal hp-modal--replace" onClick={e => e.stopPropagation()}>
        <div className="hp-modal-title">Replace audio file</div>
        <div className="hp-modal-body">
          <div className="hp-replace-track">
            <span className="hp-replace-track-title">{trackTitle || "(untitled)"}</span>
            {trackArtist && <span className="hp-replace-track-artist"> · {trackArtist}</span>}
          </div>

          <div className="hp-replace-compare">
            <ProbeCard label="Current" probe={current} filenameFallback={candidate.oldPath.split("/").pop() || ""} />
            <div className={`hp-replace-delta hp-replace-delta--${deltaVariant}`}>
              {deltaLabel}
            </div>
            <ProbeCard label="Replacing with" probe={next} filenameFallback={newFilename} />
          </div>

          {isDowngrade && (
            <div className="hp-modal-warn">
              <div className="hp-modal-warn-title">This replacement is lower quality</div>
              <div className="hp-modal-warn-body">
                You're about to replace a better file with a worse one. This is usually not what you want on the Low Quality surface.
              </div>
            </div>
          )}

          {(!current || !next) && (
            <div className="hp-modal-warn">
              <div className="hp-modal-warn-title">Could not read audio metadata</div>
              <div className="hp-modal-warn-body">
                {!current ? "The current file could not be probed — it may be missing or corrupt. " : ""}
                {!next ? "The replacement file could not be probed — it may be corrupt or in an unsupported format. " : ""}
                Proceed at your own discretion.
              </div>
            </div>
          )}

          {requiresTypedConfirm && (
            <div className="hp-modal-confirm-input">
              <label>Type <strong>DOWNGRADE</strong> to confirm:</label>
              <input type="text" value={confirmText} onChange={e => setConfirmText(e.target.value)} placeholder="DOWNGRADE" autoFocus />
            </div>
          )}

          <div className="hp-modal-hint">
            Both libraries back up automatically. The original file moves to Trash — you can restore it from there.
          </div>
        </div>
        <div className="hp-modal-footer">
          <button className="hp-drill-btn hp-drill-btn-secondary" onClick={onCancel}>Cancel</button>
          <button className="hp-drill-btn hp-drill-btn-primary" onClick={onConfirm} disabled={!canApply}>
            Replace &amp; move original to Trash
          </button>
        </div>
      </div>
    </div>
  );
}

// ── WalkthroughStep + WalkthroughFinale (Quality Coach — guided session) ─

export interface WalkthroughResult {
  path: string;
  outcome: "replaced" | "skipped";
  oldBitrateKbps?: number;
  newBitrateKbps?: number;
  oldLossless?: boolean;
  newLossless?: boolean;
}

interface WalkthroughTrackLite {
  title: string;
  artist: string;
  filePath: string;
}

export function WalkthroughStep({
  track, probe, rank, reason, stepIndex, total, results, onPickReplacement, onSkip, onExit, busy
}: {
  track: WalkthroughTrackLite;
  probe: AudioProbe | null;
  rank: number | null;
  reason: string;
  stepIndex: number;
  total: number;
  results: WalkthroughResult[];
  onPickReplacement: () => void;
  onSkip: () => void;
  onExit: () => void;
  busy?: boolean;
}) {
  const replacedCount = results.filter(r => r.outcome === "replaced").length;
  const skippedCount = results.filter(r => r.outcome === "skipped").length;
  const filename = track.filePath.split("/").pop() || track.filePath;

  return (
    <div className="hp-modal-backdrop" onClick={onExit}>
      <div className="hp-walkthrough" onClick={e => e.stopPropagation()}>
        <div className="hp-walkthrough-header">
          <div className="hp-walkthrough-header-text">
            <div className="hp-walkthrough-title">Walk through your selection</div>
            <div className="hp-walkthrough-progress">
              <span>Step {stepIndex + 1} of {total}</span>
              {(replacedCount > 0 || skippedCount > 0) && <span className="hp-walkthrough-progress-divider">·</span>}
              {replacedCount > 0 && (
                <span className="hp-walkthrough-prog-replaced">✓ {replacedCount} replaced</span>
              )}
              {skippedCount > 0 && (
                <span className="hp-walkthrough-prog-skipped">⊝ {skippedCount} skipped</span>
              )}
            </div>
          </div>
          <button
            type="button"
            className="hp-walkthrough-close"
            onClick={onExit}
            aria-label="Exit walkthrough"
            title="Exit walkthrough"
          >×</button>
        </div>

        <div className="hp-walkthrough-body">
          <div className="hp-walkthrough-track">
            {rank != null && <span className="hp-walkthrough-rank">#{rank}</span>}
            <div className="hp-walkthrough-track-text">
              <div className="hp-walkthrough-track-title">{track.title || filename || "(untitled)"}</div>
              {track.artist && <div className="hp-walkthrough-track-artist">{track.artist}</div>}
            </div>
          </div>
          <div className="hp-walkthrough-reason">{reason}</div>
          <div className="hp-walkthrough-current">
            <ProbeCard label="Current" probe={probe} filenameFallback={filename} />
          </div>
        </div>

        <div className="hp-walkthrough-actions">
          <button
            type="button"
            className="hp-drill-btn hp-drill-btn-primary"
            onClick={onPickReplacement}
            disabled={busy}
          >
            Pick replacement…
          </button>
          <button
            type="button"
            className="hp-drill-btn hp-drill-btn-secondary"
            onClick={onSkip}
            disabled={busy}
          >
            Skip this one
          </button>
        </div>
      </div>
    </div>
  );
}

export function WalkthroughFinale({ results, onClose }: {
  results: WalkthroughResult[];
  onClose: () => void;
}) {
  const replaced = results.filter(r => r.outcome === "replaced");
  const skipped = results.filter(r => r.outcome === "skipped").length;

  let avgDelta = 0;
  if (replaced.length > 0) {
    const sum = replaced.reduce((s, r) => {
      const o = r.oldBitrateKbps ?? 0;
      const n = r.newBitrateKbps ?? 0;
      return s + (n - o);
    }, 0);
    avgDelta = Math.round(sum / replaced.length);
  }
  const losslessUpgrades = replaced.filter(r => !r.oldLossless && r.newLossless).length;
  const losslessKept = replaced.filter(r => r.oldLossless && r.newLossless).length;

  return (
    <div className="hp-modal-backdrop" onClick={onClose}>
      <div className="hp-walkthrough hp-walkthrough--finale" onClick={e => e.stopPropagation()}>
        <div className="hp-walkthrough-title">Done with {results.length} track{results.length !== 1 ? "s" : ""}</div>

        <div className="hp-walkthrough-finale-body">
          {replaced.length > 0 && (
            <div className="hp-walkthrough-finale-row hp-walkthrough-finale-row--replaced">
              <span className="hp-walkthrough-finale-icon">✓</span>
              <div className="hp-walkthrough-finale-text">
                <div className="hp-walkthrough-finale-main">{replaced.length} replaced</div>
                {(avgDelta !== 0 || losslessUpgrades > 0) && (
                  <div className="hp-walkthrough-finale-sub">
                    {avgDelta > 0 && <>Avg delta: +{avgDelta} kbps</>}
                    {avgDelta < 0 && <>Avg delta: {avgDelta} kbps</>}
                    {avgDelta === 0 && losslessUpgrades === 0 && losslessKept > 0 && <>Lossless preserved</>}
                    {losslessUpgrades > 0 && <> · {losslessUpgrades} upgraded to lossless</>}
                  </div>
                )}
              </div>
            </div>
          )}
          {skipped > 0 && (
            <div className="hp-walkthrough-finale-row hp-walkthrough-finale-row--skipped">
              <span className="hp-walkthrough-finale-icon">⊝</span>
              <div className="hp-walkthrough-finale-text">
                <div className="hp-walkthrough-finale-main">{skipped} skipped</div>
              </div>
            </div>
          )}
          {replaced.length === 0 && skipped === 0 && (
            <div className="hp-walkthrough-finale-empty">Nothing handled this time.</div>
          )}
        </div>

        <div className="hp-walkthrough-finale-footer">
          <button type="button" className="hp-drill-btn hp-drill-btn-primary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

// ── AutoCleanConsentModal ───────────────────────────────────

export function AutoCleanConsentModal({ mode, clusterCount, onConfirm, onCancel }: {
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

// ── BatchConfirmModal ───────────────────────────────────────

export function BatchConfirmModal({ action, onConfirm, onCancel }: {
  action: PendingBatchAction;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const [confirmText, setConfirmText] = useState("");
  const needsTypedConfirm = action.kind === "remove" && action.count > 10;
  const previews = action.previews || [];
  const remaining = action.count - previews.length;

  let title = "Confirm Action";
  let description = "";
  let warning = "";
  let confirmLabel = "Confirm";
  let confirmClass = "hp-drill-btn hp-drill-btn-primary";

  if (action.kind === "remove") {
    title = `Remove ${action.count} Track${action.count !== 1 ? "s" : ""}`;
    description = `${action.count} track${action.count !== 1 ? "s" : ""} will be permanently removed from your library databases.`;
    warning = "This removes references from rekordbox and Serato. Files on disk are not affected. This action cannot be undone.";
    confirmLabel = `Remove ${action.count} Track${action.count !== 1 ? "s" : ""}`;
    confirmClass = "hp-drill-btn hp-drill-btn-danger";
  } else if (action.kind === "resolve") {
    const source = action.source === "rekordbox" ? "rekordbox" : "Serato";
    const target = action.source === "rekordbox" ? "Serato" : "rekordbox";
    title = `Overwrite ${target} with ${source}`;
    description = `Cadence will overwrite ${target} metadata for ${action.count} conflict${action.count !== 1 ? "s" : ""} using ${source} values.`;
    warning = `${target} metadata will be updated to match ${source} for each conflicting field.`;
    confirmLabel = `Overwrite ${target} (${action.count})`;
  }

  return (
    <div className="hp-modal-backdrop" onClick={onCancel}>
      <div className="hp-modal" onClick={e => e.stopPropagation()}>
        <div className="hp-modal-title">{title}</div>
        <div className="hp-modal-body">
          <div className="hp-modal-summary">
            <div className="hp-modal-line">{description}</div>
          </div>
          {previews.length > 0 && (
            <div className="hp-modal-preview">
              {previews.map((t, i) => (
                <div key={i} className="hp-modal-preview-track">
                  <span className="hp-modal-preview-title">{t.title || "(untitled)"}</span>
                  <span className="hp-modal-preview-sep">—</span>
                  <span className="hp-modal-preview-artist">{t.artist || "(unknown)"}</span>
                  <span className={`hp-modal-preview-badge ${t.source === "both" ? "hp-badge-both" : t.source === "rekordbox" ? "hp-badge-rb" : "hp-badge-sr"}`}>
                    {t.source === "both" ? "RB + SR" : t.source === "rekordbox" ? "RB" : "SR"}
                  </span>
                </div>
              ))}
              {remaining > 0 && <div className="hp-modal-preview-more">...and {remaining} more</div>}
            </div>
          )}
          <div className="hp-modal-hint">{warning}</div>
          {action.kind === "resolve" && (
            <div className="hp-modal-hint" style={{ marginTop: 8 }}>
              Cue points, memory cues, and beatgrids are not affected — only metadata fields are written.
            </div>
          )}
          {action.kind === "resolve" && (
            <div className="hp-modal-hint" style={{ marginTop: 8 }}>
              A backup of your {action.source === "rekordbox" ? "Serato" : "rekordbox"} database is created automatically before any changes.
            </div>
          )}
          {needsTypedConfirm && (
            <div className="hp-modal-confirm-input">
              <label>Type <strong>REMOVE</strong> to confirm removal of {action.count} tracks:</label>
              <input type="text" value={confirmText} onChange={e => setConfirmText(e.target.value)} placeholder="REMOVE" autoFocus />
            </div>
          )}
        </div>
        <div className="hp-modal-footer">
          <button className="hp-drill-btn hp-drill-btn-secondary" onClick={onCancel}>Cancel</button>
          <button className={confirmClass} onClick={onConfirm} disabled={needsTypedConfirm && confirmText !== "REMOVE"}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── BatchCompleteModal — celebration screen after batch ops ──

const actionMeta: Record<BatchCompleteInfo["action"], { past: string; desc: string }> = {
  relocated: { past: "Tracks Relocated",  desc: "Library references updated to point to new file locations. Cue points, memory cues, and beatgrids preserved." },
  removed:   { past: "Tracks Removed",    desc: "References removed from library databases. Files on disk are untouched." },
  resolved:  { past: "Conflicts Resolved", desc: "Metadata synchronized between rekordbox and Serato. Cue points, memory cues, and beatgrids preserved." },
  dismissed: { past: "Tracks Dismissed",  desc: "Flagged items hidden from the health report." },
  enriched:  { past: "Tags Enriched",     desc: "Missing metadata filled in from matched sources. Cue points, memory cues, and beatgrids preserved." },
  cleaned:   { past: "Cleanup Complete",  desc: "Duplicate references cleaned up. Backups saved." },
};

// Source markers (rb/sr) render via foundation .chip-source primitive.
// Non-source badges keep their bc-badge variants.
const badgeClass: Record<string, string> = {
  file: "hp-bc-badge hp-bc-badge-file",
  tag: "hp-bc-badge hp-bc-badge-tag",
  skip: "hp-bc-badge hp-bc-badge-skip",
};

export function BatchCompleteModal({ info, onDismiss }: {
  info: BatchCompleteInfo;
  onDismiss: () => void;
}) {
  const meta = actionMeta[info.action];
  const hasWarnings = (info.warnings ?? 0) > 0;
  return (
    <div className="hp-modal-backdrop hp-complete-backdrop" onClick={onDismiss}>
      <div className="hp-complete-card" onClick={e => e.stopPropagation()}>
        {/* Hero — animated check ring */}
        <div className="hp-complete-hero">
          <div className="hp-complete-check">
            <svg width="44" height="44" viewBox="0 0 44 44" fill="none">
              <circle cx="22" cy="22" r="20" stroke="rgba(var(--status-ok-rgb), 0.25)" strokeWidth="2" />
              <circle cx="22" cy="22" r="20" stroke="rgba(var(--status-ok-rgb), 0.8)" strokeWidth="2"
                strokeDasharray="126" strokeDashoffset="126" strokeLinecap="round">
                <animate attributeName="stroke-dashoffset" from="126" to="0" dur="0.6s" begin="0.15s" fill="freeze"
                  calcMode="spline" keySplines="0.22 1 0.36 1" />
              </circle>
              <path d="M14 22.5L20 28.5L30 16.5" stroke="rgba(var(--status-ok-rgb), 0.9)" strokeWidth="2.5"
                strokeLinecap="round" strokeLinejoin="round"
                strokeDasharray="30" strokeDashoffset="30">
                <animate attributeName="stroke-dashoffset" from="30" to="0" dur="0.35s" begin="0.55s" fill="freeze"
                  calcMode="spline" keySplines="0.22 1 0.36 1" />
              </path>
            </svg>
          </div>
          <div className="hp-complete-title">{meta.past}</div>
          <div className="hp-complete-sub">{meta.desc}</div>
        </div>

        {/* Stats breakdown */}
        <div className="hp-complete-stats">
          <div className="hp-complete-stat-row hp-complete-stat-primary">
            <span className="hp-complete-stat-num">{info.count.toLocaleString()}</span>
            <span className="hp-complete-stat-label">track{info.count !== 1 ? "s" : ""} processed</span>
          </div>
          {info.breakdown?.map((row, i) => (
            <div key={i} className="hp-complete-stat-row">
              {row.badge === "rb" && <span className="chip-source" data-source="rekordbox">RB</span>}
              {row.badge === "sr" && <span className="chip-source" data-source="serato">SR</span>}
              {row.badge && row.badge !== "rb" && row.badge !== "sr" && (
                <span className={badgeClass[row.badge] || ""}></span>
              )}
              <span className="hp-complete-stat-label">{row.label}</span>
              <span className="hp-complete-stat-val">{row.value}</span>
            </div>
          ))}
          {hasWarnings && (
            <div className="hp-complete-stat-row hp-complete-stat-warn">
              <span className="hp-complete-stat-label">{info.warnings} warning{info.warnings !== 1 ? "s" : ""}</span>
              <span className="hp-complete-stat-val">{info.detail || "See details in notification"}</span>
            </div>
          )}
        </div>

        {/* Remaining count */}
        {info.remaining != null && info.remaining > 0 && (
          <div className="hp-complete-remaining">
            {info.remaining.toLocaleString()} item{info.remaining !== 1 ? "s" : ""} remaining in this category
          </div>
        )}

        {/* Footer */}
        <div className="hp-complete-footer">
          <button className="hp-drill-btn hp-drill-btn-primary hp-complete-btn" onClick={onDismiss} autoFocus>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
