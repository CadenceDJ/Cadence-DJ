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
  const isSerato = action.kind === "resolve" && action.source === "serato";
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
    title = `Use ${source} Values`;
    description = `${action.count} conflict${action.count !== 1 ? "s" : ""} will be resolved by overwriting metadata with ${source} values.`;
    warning = action.source === "rekordbox"
      ? "Serato metadata will be updated to match rekordbox for each conflicting field."
      : "rekordbox metadata will be updated to match Serato for each conflicting field.";
    confirmLabel = `Use ${source} (${action.count})`;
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
          {isSerato && (
            <div className="hp-modal-hint" style={{ marginTop: 8 }}>
              A backup of your Serato database is created automatically before any changes.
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
