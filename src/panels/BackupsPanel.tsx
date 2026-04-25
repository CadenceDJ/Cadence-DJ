import { useState, useEffect, useCallback } from "react";
import { useTaskCenterAPI } from "../lib/TaskCenterContext";
import { invoke } from "@tauri-apps/api/core";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useToast } from "../components/Toast";
import { RekordboxLogo, SeratoLogo } from "../components/DJLogos";
import { ActivityRunningBanner } from "../components/ActivityRunningBanner";
import BackupsCleanupModal from "../components/BackupsCleanupModal";
import BackupsTimeline from "../components/BackupsTimeline";
import {
  formatBytes as formatSize,
  formatBackupDate as formatDate,
} from "../lib/backupsCleanup";
import "./BackupsPanel.css";
import BetaNote from "../components/BetaNote";

interface BackupEntry {
  id: string;
  path: string;
  kind: "serato" | "rekordbox" | "snapshot";
  date: string;
  label: string;
  size_bytes: number;
  detail: string | null;
}

const KIND_COLORS: Record<string, string> = {
  serato: "#00d4ff",
  rekordbox: "#E8A93E",
  snapshot: "#C47AAC",
};

function KindIcon({ kind }: { kind: string }) {
  if (kind === "rekordbox") return <RekordboxLogo size={22} />;
  if (kind === "serato") return <SeratoLogo size={22} />;
  return <span className="bp-snapshot-icon">◇</span>;
}

// formatSize / formatDate are imported from src/lib/backupsCleanup as aliases
// of formatBytes / formatBackupDate so call sites stay verbatim. relativeTime
// stays panel-local; it composes the shared formatter for the >7d fallback.

function relativeTime(iso: string): string {
  try {
    const d = new Date(iso);
    const now = Date.now();
    const diff = now - d.getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    if (days < 7) return `${days}d ago`;
    return formatDate(iso);
  } catch {
    return iso;
  }
}

function backupCompletionDetail(count: number, icloudPaths: string[]): string {
  const backupLabel = `${count} local library backup${count === 1 ? "" : "s"} saved`;
  return icloudPaths.length > 0
    ? `${backupLabel} · Mirrored to iCloud Drive`
    : backupLabel;
}

// ── Main Panel ──────────────────────────────────────────────────

export default function BackupsPanel() {
  const toast = useToast();
  const activity = useTaskCenterAPI();
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [confirmRestore, setConfirmRestore] = useState<string | null>(null);
  const [logContent, setLogContent] = useState<{ id: string; text: string } | null>(null);

  const loadBackups = useCallback(async () => {
    setLoading(true);
    try {
      const list = await invoke<BackupEntry[]>("list_backups");
      setBackups(list);
    } catch {
      toast.error("Failed to load backups");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { loadBackups(); }, [loadBackups]);

  const handleRestore = async (entry: BackupEntry) => {
    setRestoring(entry.id);
    const targetLabel = entry.kind === "serato" ? "Serato" : "rekordbox";
    const age = relativeTime(entry.date);
    const taskId = activity.addTask("backup", `Restoring ${targetLabel} from local backup · ${age}`);
    try {
      activity.updateTask(taskId, { progress: 20, detail: `Restoring ${targetLabel} database files from local backup` });
      const cmd = entry.kind === "serato" ? "restore_serato_backup" : "restore_rekordbox_backup";
      const result = await invoke<{ restored: string[]; errors: string[] }>(cmd, { backupDir: entry.path });
      const restoredCount = result.restored.length;
      const errorCount = result.errors.length;
      if (restoredCount > 0 && errorCount === 0) {
        const src = entry.kind === "rekordbox" ? "rekordbox" : "Serato";
        toast.success(`Restored from ${src} backup`, `${restoredCount} file${restoredCount !== 1 ? "s" : ""} restored successfully`);
        activity.updateTask(taskId, { detail: `${restoredCount} file${restoredCount === 1 ? "" : "s"} restored to ${targetLabel} from local backup` });
        activity.markCompleted(taskId);
      } else if (restoredCount > 0 && errorCount > 0) {
        toast.error("Restore completed with errors", result.errors.join(", "));
        activity.updateTask(taskId, { detail: `${restoredCount} restored, ${errorCount} error${errorCount === 1 ? "" : "s"}` });
        activity.markNeedsReview(
          taskId,
          `Review ${errorCount} ${targetLabel} restore error${errorCount === 1 ? "" : "s"}`,
          "library-all",
          errorCount,
        );
      } else {
        // restoredCount === 0 — nothing was restored, with or without per-file errors
        const failMsg = errorCount > 0
          ? result.errors.join("; ")
          : `No files restored from ${targetLabel} backup`;
        toast.error("Restore failed", failMsg);
        activity.markFailed(taskId, failMsg);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      activity.markFailed(taskId, msg);
      toast.error("Restore failed", msg);
    } finally {
      setRestoring(null);
    }
  };

  const handleDelete = async (entry: BackupEntry) => {
    try {
      await invoke("delete_backup", { path: entry.path });
      setBackups(prev => prev.filter(b => b.id !== entry.id));
      setConfirmDelete(null);
      toast.success("Local backup deleted", `${entry.kind} backup removed`);
    } catch (e) {
      toast.error("Failed to delete backup", String(e));
    }
  };

  const handleViewLog = async (entry: BackupEntry) => {
    if (logContent?.id === entry.id) {
      setLogContent(null);
      return;
    }
    try {
      const text = await invoke<string>("get_backup_log", { path: entry.path });
      try {
        const parsed = JSON.parse(text);
        setLogContent({ id: entry.id, text: JSON.stringify(parsed, null, 2) });
      } catch {
        setLogContent({ id: entry.id, text });
      }
    } catch (e) {
      toast.error(`Failed to read log: ${e}`);
    }
  };

  const dbBackups = backups.filter(b => b.kind !== "snapshot");
  const snapshots = backups.filter(b => b.kind === "snapshot");

  // Storage stats
  const totalBytes = backups.reduce((sum, b) => sum + b.size_bytes, 0);
  const STORAGE_CAP = 2 * 1024 * 1024 * 1024; // 2 GB visual cap
  const storagePct = Math.min((totalBytes / STORAGE_CAP) * 100, 100);

  // Cleanup: keep only the 3 most recent per kind, delete the rest
  const KEEP_PER_KIND = 3;
  const getCleanupTargets = () => {
    const grouped: Record<string, BackupEntry[]> = {};
    for (const b of backups) {
      (grouped[b.kind] ??= []).push(b);
    }
    const toDelete: BackupEntry[] = [];
    for (const kind of Object.keys(grouped)) {
      const sorted = grouped[kind].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      toDelete.push(...sorted.slice(KEEP_PER_KIND));
    }
    return toDelete;
  };

  const cleanupTargets = getCleanupTargets();
  const cleanupBytes = cleanupTargets.reduce((sum, b) => sum + b.size_bytes, 0);

  const [cleaning, setCleaning] = useState(false);
  const [cleanupModalOpen, setCleanupModalOpen] = useState(false);

  const handleCleanup = async () => {
    setCleaning(true);
    const total = cleanupTargets.length;
    const taskId = activity.addTask("backup", `Cleaning up ${total} old backup${total !== 1 ? "s" : ""}`);
    let deleted = 0;
    let failed = 0;
    let freedBytes = 0;
    const errors: string[] = [];
    try {
      for (let i = 0; i < cleanupTargets.length; i++) {
        const entry = cleanupTargets[i];
        try {
          await invoke("delete_backup", { path: entry.path });
          deleted++;
          freedBytes += entry.size_bytes;
        } catch (e) {
          failed++;
          const msg = e instanceof Error ? e.message : String(e);
          errors.push(`${entry.kind} ${relativeTime(entry.date)}: ${msg}`);
        }
        activity.updateTask(taskId, {
          progress: Math.round(((i + 1) / total) * 100),
          detail: `${deleted} removed${failed > 0 ? ` · ${failed} failed` : ""}`,
        });
      }
      if (failed === 0) {
        activity.markCompleted(taskId);
        toast.success(
          `Cleaned up ${deleted} old backup${deleted !== 1 ? "s" : ""}`,
          `Freed ${formatSize(freedBytes)} of local storage`,
        );
      } else if (deleted > 0) {
        activity.markNeedsReview(
          taskId,
          `Review ${failed} cleanup error${failed !== 1 ? "s" : ""}`,
          "backups",
          failed,
        );
        toast.error(
          `Cleanup finished with ${failed} error${failed !== 1 ? "s" : ""}`,
          `${deleted} removed · freed ${formatSize(freedBytes)}; ${failed} could not be deleted`,
        );
      } else {
        const failMsg = errors.join("; ") || "No backups could be deleted";
        activity.markFailed(taskId, failMsg);
        toast.error("Cleanup failed", failMsg);
      }
    } finally {
      setCleanupModalOpen(false);
      setCleaning(false);
      loadBackups();
    }
  };

  return (
    <div className="bp-root">
      <BetaNote>Backups are saved locally and mirrored to iCloud Drive when available. Cadence also creates them automatically before changes.</BetaNote>
      <div className="bp-header">
        <div>
          <h2 className="bp-title">Backups</h2>
          <p className="bp-subtitle">
            {backups.length > 0
              ? <>{backups.length} local backup{backups.length !== 1 ? "s" : ""} stored. Last: <strong style={{color:"var(--text-2)"}}>{relativeTime(backups[0]?.date)}</strong>. Mirrored to iCloud Drive when available.</>
              : "No backups yet. Cadence saves local backups before library changes and mirrors them to iCloud Drive when available."
            }
          </p>
        </div>
        <button className="bp-btn bp-btn--create" disabled={creatingBackup} onClick={async () => {
          setCreatingBackup(true);
          const taskId = activity.addTask("backup", "Creating manual backup");
          try {
            activity.updateTask(taskId, { progress: 20, detail: "Writing library snapshot to local backup folder" });
            const result = await invoke<{ count: number; icloud_paths: string[]; icloud_warning?: string }>("create_manual_backup");
            const { count, icloud_paths, icloud_warning } = result;
            if (count === 0) {
              // No supported library detected — do not claim success. Route through
              // needs-review so the next user touchpoint is "connect a library."
              const emptyDetail = "No rekordbox or Serato library found to back up";
              toast.info("Nothing to back up", "Connect a rekordbox or Serato library in Settings to enable backups.");
              activity.updateTask(taskId, { detail: emptyDetail });
              activity.markNeedsReview(taskId, "Connect a library", "settings");
            } else {
              const detail = backupCompletionDetail(count, icloud_paths);
              toast.success("Backup created", detail);
              activity.updateTask(taskId, { detail });
              activity.markCompleted(taskId);
              if (icloud_warning) toast.info("iCloud Drive unavailable", icloud_warning);
              loadBackups();
            }
          } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            activity.markFailed(taskId, msg);
            toast.error("Backup failed", msg);
          } finally {
            setCreatingBackup(false);
          }
        }}>
          {creatingBackup ? "Creating..." : "Create Backup Now"}
        </button>
        {(creatingBackup || !!restoring) && (
          <ActivityRunningBanner label="Backup operation in progress. You can keep working — this will finish on its own." />
        )}
      </div>

      {/* Visual timeline — chronicle of every local backup over time */}
      {!loading && backups.length >= 3 && (
        <BackupsTimeline backups={backups} cardIdPrefix="bp-card-" />
      )}

      {/* Storage summary */}
      {!loading && backups.length > 0 && (
        <div className="bp-storage">
          <div className="bp-storage-info">
            <div className="bp-storage-label">{formatSize(totalBytes)} used</div>
            <div className="bp-storage-bar"><div className="bp-storage-fill" style={{ transform: `scaleX(${storagePct / 100})` }} /></div>
            <div className="bp-storage-meta">
              {cleanupTargets.length > 0
                ? `${cleanupTargets.length} old backup${cleanupTargets.length !== 1 ? "s" : ""} can be removed (${formatSize(cleanupBytes)})`
                : `Keeping ${KEEP_PER_KIND} most recent per library`}
            </div>
          </div>
          {cleanupTargets.length > 0 && (
            <button
              className="bp-btn bp-btn--cleanup"
              onClick={() => setCleanupModalOpen(true)}
              disabled={cleaning}
            >
              Clean Up
            </button>
          )}
        </div>
      )}

      <div className="bp-scroll">
        {loading && (
          <div className="bp-loading">Loading backups...</div>
        )}

        {!loading && backups.length === 0 && (
          <div className="bp-empty">
            <div className="bp-empty-icon">◈</div>
            <div className="bp-empty-title">No backups yet</div>
            <div className="bp-empty-desc">
              Backups are saved locally and mirrored to iCloud Drive when available. Cadence also creates them automatically when you clean up duplicates, remove tracks, or consolidate files.
            </div>
          </div>
        )}

            {!loading && dbBackups.length > 0 && (() => {
              // Latest per kind — max date wins (defensive; does not assume sort order)
              const latestByKind: Record<string, { id: string; date: string }> = {};
              for (const entry of dbBackups) {
                const cur = latestByKind[entry.kind];
                if (!cur || new Date(entry.date) > new Date(cur.date)) {
                  latestByKind[entry.kind] = { id: entry.id, date: entry.date };
                }
              }
              const latestIds = new Set(Object.values(latestByKind).map(v => v.id));
              return (
                <div className="bp-section">
                  <h3 className="bp-section-title">Library Backups</h3>
                  <div className="bp-list">
                    {dbBackups.map(entry => (
                      <div key={entry.id} id={`bp-card-${entry.id}`} className="bp-row">
                        <div className="bp-row-icon" style={{ color: KIND_COLORS[entry.kind] }}>
                          <KindIcon kind={entry.kind} />
                        </div>
                        <div className="bp-row-info">
                          <div className="bp-row-label">
                            {entry.label}
                            {latestIds.has(entry.id) && <span className="bp-latest-badge">Latest</span>}
                          </div>
                          <div className="bp-row-meta" title={relativeTime(entry.date)}>
                            {formatDate(entry.date)} · {formatSize(entry.size_bytes)}
                          </div>
                        </div>
                        <div className="bp-row-actions">
                          {confirmDelete === entry.id ? (
                            <>
                              <button className="bp-btn bp-btn--danger" onClick={() => handleDelete(entry)}>Confirm</button>
                              <button className="bp-btn" onClick={() => setConfirmDelete(null)}>Cancel</button>
                            </>
                          ) : (
                            <>
                              {confirmRestore === entry.id ? (
                                <>
                                  <span
                                    className="bp-confirm-label"
                                    style={(Date.now() - new Date(entry.date).getTime()) > 7 * 86400000 ? { color: "var(--amber)" } : undefined}
                                  >
                                    {formatDate(entry.date)} · Restoring replaces your current {entry.kind} library from this local backup. This cannot be undone.
                                  </span>
                                  <button className="bp-btn" onClick={() => setConfirmRestore(null)}>Cancel</button>
                                  <button className="bp-btn" disabled={creatingBackup} onClick={async () => {
                                    setCreatingBackup(true);
                                    const taskId = activity.addTask("backup", "Creating safety backup before restore");
                                    try {
                                      activity.updateTask(taskId, { progress: 20, detail: "Writing library snapshot to local backup folder" });
                                      const result = await invoke<{ count: number; icloud_paths: string[]; icloud_warning?: string }>("create_manual_backup");
                                      const { count, icloud_paths, icloud_warning } = result;
                                      const detail = backupCompletionDetail(count, icloud_paths);
                                      toast.success("Safety backup created", detail);
                                      activity.updateTask(taskId, { detail });
                                      activity.markCompleted(taskId);
                                      if (icloud_warning) toast.info("iCloud Drive unavailable", icloud_warning);
                                      loadBackups();
                                    } catch (e) {
                                      const msg = e instanceof Error ? e.message : String(e);
                                      activity.markFailed(taskId, msg);
                                      toast.error("Backup failed", msg);
                                    } finally {
                                      setCreatingBackup(false);
                                    }
                                  }}>
                                    {creatingBackup ? "Backing up..." : "Back Up First"}
                                  </button>
                                  <button className="bp-btn bp-btn--restore" disabled={restoring === entry.id || creatingBackup} onClick={() => { setConfirmRestore(null); handleRestore(entry); }}>
                                    {restoring === entry.id ? "Restoring..." : "Restore"}
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    className="bp-btn bp-btn--reveal"
                                    onClick={() => revealItemInDir(entry.path).catch(() => {})}
                                    title="Show in Finder"
                                  >
                                    Reveal
                                  </button>
                                  <button
                                    className="bp-btn bp-btn--restore"
                                    disabled={restoring === entry.id}
                                    onClick={() => setConfirmRestore(entry.id)}
                                  >
                                    {restoring === entry.id ? "Restoring..." : "Restore"}
                                  </button>
                                  <button className="bp-btn bp-btn--delete" onClick={() => setConfirmDelete(entry.id)}>
                                    Delete
                                  </button>
                                </>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {!loading && snapshots.length > 0 && (
              <div className="bp-section">
                <h3 className="bp-section-title">Change Logs</h3>
                <div className="bp-list">
                  {snapshots.map(entry => (
                    <div key={entry.id} className={`bp-row bp-row--snapshot${logContent?.id === entry.id ? " bp-row--expanded" : ""}`}>
                      <div className="bp-row-icon" style={{ color: KIND_COLORS[entry.kind] }}>
                        <KindIcon kind={entry.kind} />
                      </div>
                      <div className="bp-row-info">
                        <div className="bp-row-label">{entry.detail || entry.label}</div>
                        <div className="bp-row-meta" title={relativeTime(entry.date)}>
                          {formatDate(entry.date)} · {formatSize(entry.size_bytes)}
                        </div>
                      </div>
                      <div className="bp-row-actions">
                        <button className="bp-btn" onClick={() => handleViewLog(entry)}>
                          {logContent?.id === entry.id ? "Hide" : "View Log"}
                        </button>
                        {confirmDelete === entry.id ? (
                          <>
                            <button className="bp-btn bp-btn--danger" onClick={() => handleDelete(entry)}>Confirm</button>
                            <button className="bp-btn" onClick={() => setConfirmDelete(null)}>Cancel</button>
                          </>
                        ) : (
                          <button className="bp-btn bp-btn--delete" onClick={() => setConfirmDelete(entry.id)}>
                            Delete
                          </button>
                        )}
                      </div>
                      {logContent?.id === entry.id && (
                        <pre className="bp-log">{logContent.text}</pre>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
      </div>

      <BackupsCleanupModal
        open={cleanupModalOpen}
        targets={cleanupTargets}
        keepPerKind={KEEP_PER_KIND}
        busy={cleaning}
        onCancel={() => { if (!cleaning) setCleanupModalOpen(false); }}
        onConfirm={handleCleanup}
      />
    </div>
  );
}
