/**
 * BackupsCleanupModal — F-7 Slice 2 preview-before-commit.
 *
 * Composes DangerConfirmModal (the destructive-confirm primitive) for
 * its trust-contract shell — focus-on-Cancel, Esc-cancel, backdrop-cancel,
 * Enter-only-when-typed-confirm-satisfied, busy-disable-cancel — and
 * supplies the kind-grouped backup list as the body. The shell rules
 * live in DangerConfirmModal.css; this file's CSS keeps only the
 * per-kind grouped list styling.
 */
import { useMemo } from "react";
import DangerConfirmModal from "./DangerConfirmModal";
import { RekordboxLogo, SeratoLogo } from "./DJLogos";
import {
  summarizeCleanupTargets,
  formatBytes,
  formatBackupDate,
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
   *  modal stays mounted, the destructive button shows a busy label,
   *  and Cancel disables to prevent torn state. */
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
  const summary = useMemo(() => summarizeCleanupTargets(targets), [targets]);

  if (!open) return null;

  const sub = (
    <>
      Removing <strong>{summary.totalCount}</strong> old backup
      {summary.totalCount === 1 ? "" : "s"} to free <strong>{formatBytes(summary.totalBytes)}</strong>.
      Keeping the {keepPerKind} most recent per library.
    </>
  );

  return (
    <DangerConfirmModal
      open={open}
      title="Clean Up Old Backups"
      sub={sub}
      totalActionable={summary.totalCount}
      destructiveLabel={`Remove ${summary.totalCount} (${formatBytes(summary.totalBytes)})`}
      busy={busy}
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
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
    </DangerConfirmModal>
  );
}
