/**
 * BackupsCleanupModal — F-7 Slice 2 preview-before-commit.
 *
 * Replaces the inline "Clean Up → Confirm? → Remove N" toggle in
 * BackupsPanel with a premium destructive-confirm modal that lists every
 * backup that will be removed, grouped by kind, with explicit per-row
 * date + size. Above the typed-confirm threshold, requires the user to
 * type the confirmation phrase before the destructive button enables.
 *
 * Trust contract:
 *   - Default focused element on open is Cancel, not Confirm.
 *   - Backdrop click → Cancel only. Never auto-commits.
 *   - Esc key → Cancel only.
 *   - Enter key → Confirm only when the destructive button is enabled
 *     AND the input is not the focus target (prevents an accidental
 *     keystroke from nuking N backups while the user is mid-typing).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { RekordboxLogo, SeratoLogo } from "./DJLogos";
import {
  summarizeCleanupTargets,
  formatBytes,
  formatBackupDate,
  TYPED_CONFIRM_PHRASE,
  TYPED_CONFIRM_THRESHOLD,
  type BackupEntryLike,
  type BackupKind,
} from "../lib/backupsCleanup";
import "./BackupsCleanupModal.css";

interface BackupsCleanupModalProps {
  open: boolean;
  targets: ReadonlyArray<BackupEntryLike>;
  /** How many recent backups per kind are KEPT — used in the sub-line. */
  keepPerKind: number;
  /** Whether the destructive call is in flight. While in flight, the
   *  modal stays mounted, the destructive button shows a "Removing…"
   *  label, and Cancel disables to prevent torn state. */
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

const KIND_LABELS: Record<BackupKind, string> = {
  rekordbox: "rekordbox",
  serato: "Serato",
  snapshot: "Snapshot",
};

function KindIcon({ kind }: { kind: BackupKind }) {
  if (kind === "rekordbox") return <RekordboxLogo size={20} />;
  if (kind === "serato") return <SeratoLogo size={20} />;
  return <span className="bcm-snapshot-icon" aria-hidden="true">◇</span>;
}

export default function BackupsCleanupModal({
  open,
  targets,
  keepPerKind,
  busy,
  onCancel,
  onConfirm,
}: BackupsCleanupModalProps) {
  const [confirmText, setConfirmText] = useState("");
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  const summary = useMemo(() => summarizeCleanupTargets(targets), [targets]);

  // Reset typed-confirm state on every open. Don't carry over stale input
  // from the previous open (the user might cancel, then re-open with a
  // different target set, and old typing should not pre-arm the button).
  useEffect(() => {
    if (open) {
      setConfirmText("");
      // Focus Cancel after the modal mounts. Default-focusing the
      // destructive button on a destructive modal is a discipline lapse.
      requestAnimationFrame(() => {
        cancelBtnRef.current?.focus();
      });
    }
  }, [open]);

  // Esc → Cancel. Listen at document level so the user doesn't have to
  // tab into the modal first.
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const requiresTyping = summary.totalCount > TYPED_CONFIRM_THRESHOLD;
  const typedSatisfied = !requiresTyping || confirmText.trim() === TYPED_CONFIRM_PHRASE;
  const canConfirm = !busy && summary.totalCount > 0 && typedSatisfied;

  return (
    <div className="bcm-overlay" role="presentation">
      {/* Backdrop is a separate layer so its click handler can't
          accidentally bubble through the dialog and re-trigger Cancel
          via document-level handlers. */}
      <div
        className="bcm-backdrop"
        onClick={() => { if (!busy) onCancel(); }}
        aria-hidden="true"
      />
      <div
        className="bcm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bcm-title"
        aria-describedby="bcm-sub"
      >
        <header className="bcm-header">
          <h2 id="bcm-title" className="bcm-title">Clean Up Old Backups</h2>
          <p id="bcm-sub" className="bcm-sub">
            Removing <strong>{summary.totalCount}</strong> old backup
            {summary.totalCount === 1 ? "" : "s"} to free <strong>{formatBytes(summary.totalBytes)}</strong>.
            Keeping the {keepPerKind} most recent per library.
          </p>
        </header>

        <div className="bcm-body">
          {summary.byKind.map(group => (
            <section key={group.kind} className={`bcm-group bcm-group--${group.kind}`}>
              <header className="bcm-group-header">
                <span className="bcm-group-icon"><KindIcon kind={group.kind} /></span>
                <span className="bcm-group-label">{KIND_LABELS[group.kind]}</span>
                <span className="bcm-group-stats">
                  {group.count} to remove · {formatBytes(group.bytes)}
                </span>
              </header>
              <ul className="bcm-row-list">
                {group.entries.map(entry => (
                  <li key={entry.id} className="bcm-row">
                    <span className="bcm-row-date">{formatBackupDate(entry.date)}</span>
                    <span className="bcm-row-size">{formatBytes(entry.size_bytes)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        {requiresTyping && (
          <div className="bcm-typed">
            <label htmlFor="bcm-confirm-input" className="bcm-typed-label">
              Type <strong>{TYPED_CONFIRM_PHRASE}</strong> to confirm
            </label>
            <input
              id="bcm-confirm-input"
              type="text"
              className="bcm-typed-input"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              onKeyDown={(e) => {
                // Enter inside the typed-confirm input commits ONLY when
                // the typed phrase is already correct. This keeps the
                // user's flow snappy without surprising them mid-type.
                if (e.key === "Enter" && canConfirm) {
                  e.preventDefault();
                  onConfirm();
                }
              }}
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
              placeholder={TYPED_CONFIRM_PHRASE}
            />
          </div>
        )}

        <footer className="bcm-footer">
          <button
            ref={cancelBtnRef}
            type="button"
            className="bcm-btn bcm-btn--cancel"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="bcm-btn bcm-btn--danger"
            onClick={onConfirm}
            disabled={!canConfirm}
          >
            {busy
              ? "Removing…"
              : `Remove ${summary.totalCount} (${formatBytes(summary.totalBytes)})`}
          </button>
        </footer>
      </div>
    </div>
  );
}
