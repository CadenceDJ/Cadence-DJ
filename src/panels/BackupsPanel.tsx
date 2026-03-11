import { useState, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useToast } from "../components/Toast";
import { RekordboxLogo, SeratoLogo } from "../components/DJLogos";
import "./BackupsPanel.css";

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

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString("en-US", {
      month: "short", day: "numeric", year: "numeric",
      hour: "numeric", minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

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

export default function BackupsPanel() {
  const toast = useToast();
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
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
    try {
      const cmd = entry.kind === "serato" ? "restore_serato_backup" : "restore_rekordbox_backup";
      const result = await invoke<{ restored: string[]; errors: string[] }>(cmd, { backupDir: entry.path });
      if (result.errors.length > 0) {
        toast.error(`Restore completed with errors: ${result.errors.join(", ")}`);
      } else {
        toast.success(`Restored ${result.restored.length} file${result.restored.length !== 1 ? "s" : ""} from ${entry.kind} backup`);
      }
    } catch (e) {
      toast.error(`Restore failed: ${e}`);
    } finally {
      setRestoring(null);
    }
  };

  const handleDelete = async (entry: BackupEntry) => {
    try {
      await invoke("delete_backup", { path: entry.path });
      setBackups(prev => prev.filter(b => b.id !== entry.id));
      setConfirmDelete(null);
      toast.success("Backup deleted");
    } catch (e) {
      toast.error(`Delete failed: ${e}`);
    }
  };

  const handleViewLog = async (entry: BackupEntry) => {
    if (logContent?.id === entry.id) {
      setLogContent(null);
      return;
    }
    try {
      const text = await invoke<string>("get_backup_log", { path: entry.path });
      // Pretty-print JSON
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
  const [confirmCleanup, setConfirmCleanup] = useState(false);

  const handleCleanup = async () => {
    setCleaning(true);
    let deleted = 0;
    for (const entry of cleanupTargets) {
      try {
        await invoke("delete_backup", { path: entry.path });
        deleted++;
      } catch { /* skip failed */ }
    }
    setConfirmCleanup(false);
    setCleaning(false);
    toast.success(`Cleaned up ${deleted} old backup${deleted !== 1 ? "s" : ""}, freed ${formatSize(cleanupBytes)}`);
    loadBackups();
  };

  return (
    <div className="bp-root">
      <div className="bp-header">
        <h2 className="bp-title">Backups</h2>
        <p className="bp-subtitle">
          Cadence automatically creates backups before any library changes.
          {backups.length > 0 && ` ${backups.length} backup${backups.length !== 1 ? "s" : ""} stored.`}
        </p>
      </div>

      {/* Storage summary */}
      {!loading && backups.length > 0 && (
        <div className="bp-storage">
          <div className="bp-storage-info">
            <div className="bp-storage-label">{formatSize(totalBytes)} used</div>
            <div className="bp-storage-bar"><div className="bp-storage-fill" style={{ width: `${storagePct}%` }} /></div>
            <div className="bp-storage-meta">
              {cleanupTargets.length > 0
                ? `${cleanupTargets.length} old backup${cleanupTargets.length !== 1 ? "s" : ""} can be removed (${formatSize(cleanupBytes)})`
                : `Keeping ${KEEP_PER_KIND} most recent per library`}
            </div>
          </div>
          {cleanupTargets.length > 0 && (
            confirmCleanup ? (
              <div style={{ display: "flex", gap: 6 }}>
                <button className="bp-btn bp-btn--danger" disabled={cleaning} onClick={handleCleanup}>
                  {cleaning ? "Cleaning..." : "Confirm"}
                </button>
                <button className="bp-btn" onClick={() => setConfirmCleanup(false)}>Cancel</button>
              </div>
            ) : (
              <button className="bp-btn bp-btn--cleanup" onClick={() => setConfirmCleanup(true)}>
                Clean Up
              </button>
            )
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
              Backups are created automatically when you clean up duplicates, remove tracks, or consolidate files.
            </div>
          </div>
        )}

        {!loading && dbBackups.length > 0 && (
          <div className="bp-section">
            <h3 className="bp-section-title">Library Backups</h3>
            <div className="bp-list">
              {dbBackups.map(entry => (
                <div key={entry.id} className="bp-row">
                  <div className="bp-row-icon" style={{ color: KIND_COLORS[entry.kind] }}>
                    <KindIcon kind={entry.kind} />
                  </div>
                  <div className="bp-row-info">
                    <div className="bp-row-label">{entry.label}</div>
                    <div className="bp-row-meta">
                      {relativeTime(entry.date)} · {formatSize(entry.size_bytes)}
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
                        <button
                          className="bp-btn bp-btn--restore"
                          disabled={restoring === entry.id}
                          onClick={() => handleRestore(entry)}
                        >
                          {restoring === entry.id ? "Restoring..." : "Restore"}
                        </button>
                        <button className="bp-btn bp-btn--delete" onClick={() => setConfirmDelete(entry.id)}>
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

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
                    <div className="bp-row-meta">
                      {relativeTime(entry.date)} · {formatSize(entry.size_bytes)}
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
    </div>
  );
}
