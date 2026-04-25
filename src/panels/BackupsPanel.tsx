import { useState, useEffect, useCallback, useRef } from "react";
import { useTaskCenterAPI } from "../lib/TaskCenterContext";
import { invoke } from "@tauri-apps/api/core";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useToast } from "../components/Toast";
import { RekordboxLogo, SeratoLogo } from "../components/DJLogos";
import {
  getCloudQuota,
  listCloudBackups,
  deleteCloudBackup,
  getDownloadUrl,
  uploadLocalBackup,
  type CloudQuota,
  type CloudBackup,
} from "../lib/cloudBackup";
import { getAccessToken } from "../auth/authClient";
import { ActivityRunningBanner } from "../components/ActivityRunningBanner";
import BackupsCleanupModal from "../components/BackupsCleanupModal";
import BackupsTimeline from "../components/BackupsTimeline";
import {
  formatBytes as formatSize,
  formatBackupDate as formatDate,
} from "../lib/backupsCleanup";
import "./BackupsPanel.css";
import BetaNote from "../components/BetaNote";

const AUTO_CLOUD_KEY = "cadence-auto-cloud-backup";

interface BackupEntry {
  id: string;
  path: string;
  kind: "serato" | "rekordbox" | "snapshot";
  date: string;
  label: string;
  size_bytes: number;
  detail: string | null;
}

type Tab = "local" | "cloud";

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

const CloudIcon = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
    <path d="M3.5 10.5C2.12 10.5 1 9.38 1 8C1 6.78 1.88 5.78 3.04 5.56C3.28 3.54 5 2 7.08 2C8.8 2 10.28 3.12 10.84 4.68C12.08 4.92 13 6.02 13 7.33C13 8.86 11.76 10.1 10.23 10.1" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M5 8.5L7 6.5L9 8.5M7 6.5V12" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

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

// ── Cloud Backup Section ──────────────────────────────────────────

function CloudBackupSection({ autoCloud, onToggleAutoCloud }: { autoCloud: boolean; onToggleAutoCloud: (on: boolean) => void }) {
  const toast = useToast();
  const [quota, setQuota] = useState<CloudQuota | null>(null);
  const [cloudBackups, setCloudBackups] = useState<CloudBackup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [isSignedIn, setIsSignedIn] = useState(false);

  const loadCloud = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setIsSignedIn(false);
        setLoading(false);
        return;
      }
      setIsSignedIn(true);
      const [q, list] = await Promise.all([getCloudQuota(), listCloudBackups()]);
      setQuota(q);
      setCloudBackups(list);
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadCloud(); }, [loadCloud]);

  const handleDelete = async (id: string) => {
    try {
      await deleteCloudBackup(id);
      setCloudBackups(prev => prev.filter(b => b.id !== id));
      setConfirmDelete(null);
      toast.success("Cloud backup deleted", "Storage quota has been updated");
      loadCloud(); // refresh quota
    } catch (e) {
      toast.error("Failed to delete cloud backup", String(e));
    }
  };

  const handleDownload = async (backup: CloudBackup) => {
    setDownloading(backup.id);
    try {
      const url = await getDownloadUrl(backup.id);
      window.open(url, "_blank");
      toast.success("Cloud backup download started", "Check your browser for the downloaded file.");
    } catch (e) {
      toast.error("Download failed", String(e));
    } finally {
      setDownloading(null);
    }
  };

  if (loading) {
    return <div className="bp-loading">Loading cloud backups...</div>;
  }

  if (!isSignedIn) {
    return (
      <div className="bp-empty">
        <div className="bp-empty-icon"><CloudIcon /></div>
        <div className="bp-empty-title">Sign in required</div>
        <div className="bp-empty-desc">
          Sign in to your Cadence account to access cloud backups.
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bp-empty">
        <div className="bp-empty-icon" style={{ color: "rgba(232,169,62,0.5)" }}>⚠</div>
        <div className="bp-empty-title">{error.includes("Plan") ? "Upgrade Required" : "Cloud Backup Unavailable"}</div>
        <div className="bp-empty-desc">
          {error.includes("Plan")
            ? "Cloud backup is available on Max and Friends & Family plans."
            : error}
        </div>
      </div>
    );
  }

  const quotaPct = quota ? Math.min((quota.usedBytes / quota.maxBytes) * 100, 100) : 0;

  return (
    <>
      {/* Cloud quota */}
      {quota && (
        <div className="bp-storage bp-storage--cloud">
          <div className="bp-storage-info">
            <div className="bp-storage-label">
              <CloudIcon /> {formatSize(quota.usedBytes)} of {formatSize(quota.maxBytes)} used
            </div>
            <div className="bp-storage-bar">
              <div className="bp-storage-fill bp-storage-fill--cloud" style={{ transform: `scaleX(${quotaPct / 100})` }} />
            </div>
            <div className="bp-storage-bottom">
              <div className="bp-storage-meta">
                {quota.backupCount} of {quota.maxBackups} backup slots used
              </div>
              <button
                className={`bp-toggle${autoCloud ? " bp-toggle--on" : ""}`}
                onClick={() => onToggleAutoCloud(!autoCloud)}
                role="switch"
                aria-checked={autoCloud}
              >
                <span className="bp-toggle-knob" />
                <span className="bp-toggle-text">Auto-sync</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cloud backups list */}
      {cloudBackups.length === 0 ? (
        <div className="bp-empty">
          <div className="bp-empty-icon"><CloudIcon /></div>
          <div className="bp-empty-title">No cloud backups yet</div>
          <div className="bp-empty-desc">
            Upload a local backup using the <CloudIcon /> button on the Local tab, or enable Auto-sync above.
          </div>
        </div>
      ) : (
        <div className="bp-section">
          <h3 className="bp-section-title">Cloud Backups</h3>
          <div className="bp-list">
            {cloudBackups.map(backup => {
              const kind = backup.sources[0] || "backup";
              const kindColor = KIND_COLORS[kind] || "#6656B2";
              return (
                <div key={backup.id} className="bp-row">
                  <div className="bp-row-icon" style={{ color: kindColor }}>
                    {kind === "rekordbox" ? <RekordboxLogo size={22} /> :
                     kind === "serato" ? <SeratoLogo size={22} /> :
                     <CloudIcon />}
                  </div>
                  <div className="bp-row-info">
                    <div className="bp-row-label">
                      {backup.sources.map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(", ")} Backup
                    </div>
                    <div className="bp-row-meta">
                      {relativeTime(backup.createdAt)} · {formatSize(backup.sizeBytes)} · <span className="bp-cloud-badge">Cloud</span>
                    </div>
                  </div>
                  <div className="bp-row-actions">
                    {confirmDelete === backup.id ? (
                      <>
                        <button className="bp-btn bp-btn--danger" onClick={() => handleDelete(backup.id)}>Confirm</button>
                        <button className="bp-btn" onClick={() => setConfirmDelete(null)}>Cancel</button>
                      </>
                    ) : (
                      <>
                        <button
                          className="bp-btn bp-btn--cloud-dl"
                          disabled={downloading === backup.id}
                          onClick={() => handleDownload(backup)}
                        >
                          {downloading === backup.id ? "…" : "Download"}
                        </button>
                        <button className="bp-btn bp-btn--delete" onClick={() => setConfirmDelete(backup.id)}>
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}

// ── Main Panel ──────────────────────────────────────────────────

export default function BackupsPanel() {
  const toast = useToast();
  const activity = useTaskCenterAPI();
  const backupTaskRef = useRef<string | null>(null);
  const [tab, setTab] = useState<Tab>("local");
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [confirmRestore, setConfirmRestore] = useState<string | null>(null);
  const [logContent, setLogContent] = useState<{ id: string; text: string } | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [uploadStage, setUploadStage] = useState("");
  const [uploadPct, setUploadPct] = useState(0);
  const uploadCancelledRef = useRef(false);
  const [autoCloud, setAutoCloud] = useState(() => localStorage.getItem(AUTO_CLOUD_KEY) === "true");
  const autoUploadedRef = useRef<Set<string>>(new Set());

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

  // Auto-upload newest library backup to cloud when enabled
  useEffect(() => {
    if (!autoCloud || uploading || backups.length === 0) return;
    const dbBackups = backups.filter(b => b.kind !== "snapshot");
    if (dbBackups.length === 0) return;
    // Pick the most recent library backup
    const newest = dbBackups.reduce((a, b) =>
      new Date(b.date).getTime() > new Date(a.date).getTime() ? b : a
    );
    // Skip if already auto-uploaded this session
    if (autoUploadedRef.current.has(newest.id)) return;
    autoUploadedRef.current.add(newest.id);
    // Check if signed in before attempting
    getAccessToken().then(token => {
      if (token) handleUploadToCloud(newest);
    }).catch(e => {
      if (import.meta.env.DEV) console.error("[backups] auto-upload token fetch failed:", e);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCloud, backups, uploading]);

  const toggleAutoCloud = (on: boolean) => {
    setAutoCloud(on);
    localStorage.setItem(AUTO_CLOUD_KEY, on ? "true" : "false");
  };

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

  const cancelUpload = () => {
    uploadCancelledRef.current = true;
    setUploading(null);
    setUploadStage("");
    setUploadPct(0);
    toast.error("Upload cancelled", "Cloud backup was not saved");
  };

  const handleUploadToCloud = async (entry: BackupEntry) => {
    setUploading(entry.id);
    uploadCancelledRef.current = false;
    backupTaskRef.current = activity.addTask("backup", `Uploading ${entry.kind} backup to cloud`);
    setUploadStage("Preparing backup…");
    setUploadPct(5);
    // Let React render the banner before starting heavy work
    await new Promise(r => setTimeout(r, 50));
    try {
      // Step 1: Zip the local backup (5% → 30%)
      setUploadStage("Zipping backup…");
      setUploadPct(10);
      const zipResult = await invoke<{ zipPath: string; sizeBytes: number }>(
        "prepare_cloud_backup",
        { backupPath: entry.path }
      );

      if (uploadCancelledRef.current) return;

      // Step 2: Request presigned URL (30%)
      setUploadStage("Requesting upload URL…");
      setUploadPct(30);

      // Step 3: Upload to cloud (30% → 90%)
      await uploadLocalBackup(
        zipResult.zipPath,
        zipResult.sizeBytes,
        [entry.kind],
        (stage) => {
          setUploadStage(stage);
          if (stage.includes("Uploading")) setUploadPct(40);
          else if (stage.includes("Confirming")) setUploadPct(90);
        },
        entry.date
      );

      if (uploadCancelledRef.current) return;
      setUploadPct(100);
      setUploadStage("Done!");
      toast.success("Backup uploaded to cloud", `${entry.kind} backup synced successfully`);
      if (backupTaskRef.current) activity.markCompleted(backupTaskRef.current);
      setTab("cloud");
    } catch (e) {
      if (!uploadCancelledRef.current) {
        const msg = e instanceof Error ? e.message : String(e);
        toast.error("Cloud upload failed", `${msg} — tap the upload button to retry.`);
        if (backupTaskRef.current) activity.markFailed(backupTaskRef.current, msg);
      } else {
        if (backupTaskRef.current) activity.markFailed(backupTaskRef.current, "Cancelled by user");
      }
    } finally {
      setUploading(null);
      setUploadStage("");
      setUploadPct(0);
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
      <BetaNote>Backups are created automatically before changes. You can also create one anytime.</BetaNote>
      <div className="bp-header">
        <div>
          <h2 className="bp-title">Backups</h2>
          <p className="bp-subtitle">
            {tab === "local"
              ? <>
                  {backups.length > 0
                    ? <>{backups.length} backup{backups.length !== 1 ? "s" : ""} stored. Last: <strong style={{color:"var(--text-2)"}}>{relativeTime(backups[0]?.date)}</strong></>
                    : "No backups yet. Create one before making library changes."
                  }
                </>
              : "Sync your backups to the cloud for safekeeping."}
          </p>
        </div>
        <button className="bp-btn bp-btn--create" disabled={creatingBackup} onClick={async () => {
          setCreatingBackup(true);
          const taskId = activity.addTask("backup", "Creating manual backup");
          try {
            activity.updateTask(taskId, { progress: 20, detail: "Writing library snapshot to local backup folder" });
            const result = await invoke<{ count: number; icloud_paths: string[]; icloud_warning?: string }>("create_manual_backup");
            const { count, icloud_paths, icloud_warning } = result;
            toast.success(`Backup created`, `${count} library backup${count !== 1 ? "s" : ""} saved`);
            let detail = `${count} library backup${count === 1 ? "" : "s"} saved`;
            if (icloud_paths.length > 0) detail += ` · iCloud Drive/Cadence/Backups`;
            activity.updateTask(taskId, { detail });
            activity.markCompleted(taskId);
            if (icloud_warning) toast.info("iCloud backup unavailable", icloud_warning);
            loadBackups();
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
        <div className="bp-tabs">
          <button className={`bp-tab${tab === "local" ? " bp-tab--active" : ""}`} onClick={() => setTab("local")}>
            Local
          </button>
          <button className={`bp-tab${tab === "cloud" ? " bp-tab--active" : ""}`} onClick={() => setTab("cloud")}>
            <CloudIcon /> Cloud
          </button>
        </div>
      </div>

      {/* Upload progress banner */}
      {uploading && (
        <div className="bp-upload-banner">
          <div className="bp-upload-progress-row">
            <span className="bp-upload-stage">{uploadStage}</span>
            <span className="bp-upload-pct">{uploadPct}%</span>
            <button className="bp-btn bp-btn--cancel" onClick={cancelUpload}>Cancel</button>
          </div>
          <div className="bp-upload-bar">
            <div className="bp-upload-bar-fill" style={{ transform: `scaleX(${(uploadPct ?? 0) / 100})` }} />
          </div>
        </div>
      )}

      {/* ── CLOUD TAB ── */}
      {tab === "cloud" && (
        <div className="bp-scroll">
          <CloudBackupSection autoCloud={autoCloud} onToggleAutoCloud={toggleAutoCloud} />
        </div>
      )}

      {/* ── LOCAL TAB ── */}
      {tab === "local" && (
        <>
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
                  Backups are created automatically when you clean up duplicates, remove tracks, or consolidate files.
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
                              <button
                                className="bp-btn bp-btn--cloud-up"
                                disabled={!!uploading}
                                onClick={() => handleUploadToCloud(entry)}
                                title="Upload to cloud"
                              >
                                {uploading === entry.id ? "…" : <CloudIcon />}
                              </button>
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
                                      toast.success("Safety backup created", "Your current library is now backed up.");
                                      let detail = `${count} library backup${count === 1 ? "" : "s"} saved`;
                                      if (icloud_paths.length > 0) detail += ` · iCloud Drive/Cadence/Backups`;
                                      activity.updateTask(taskId, { detail });
                                      activity.markCompleted(taskId);
                                      if (icloud_warning) toast.info("iCloud backup unavailable", icloud_warning);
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
        </>
      )}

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
