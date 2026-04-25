import { useState, useMemo, useRef, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { RekordboxLogo, SeratoLogo } from "../components/DJLogos";
import UpgradeGate from "../components/UpgradeGate";
import { useTaskCenterAPI } from "../lib/TaskCenterContext";
import { ActivityRunningBanner } from "../components/ActivityRunningBanner";
import { setHeroActive } from "../lib/heroState";
import { camelotColor } from "../camelot";
import {
  syncExecutionFilePaths,
  syncPlaylistDiffsForDirection,
  syncPlaylistPreviewKey,
  syncTrackPreviewKey,
} from "../lib/syncPreviewIdentity";
import "./SyncPanel.css";

// ── Types ──────────────────────────────────────────────────────────────────

type Direction = "bidirectional" | "serato_to_rb" | "rb_to_serato";
type Stage = "pick" | "scanning" | "preview" | "syncing" | "done";

interface SyncTrackPreview {
  file_path: string;
  title: string;
  artist: string;
  bpm: string;
  key: string;
  genre: string;
  source: string;
  playlists: string[];
  file_exists: boolean;
}

interface PlaylistSyncPreview {
  source_name: string;
  source_platform: string;
  target_match: string | null;
  track_count: number;
  missing_in_target: number;
}

interface SyncPreview {
  to_add_to_rekordbox: SyncTrackPreview[];
  to_add_to_serato: SyncTrackPreview[];
  already_synced: number;
  playlist_diffs: PlaylistSyncPreview[];
}

interface SyncResult {
  added_to_rekordbox: number;
  added_to_serato: number;
  playlists_synced: number;
  skipped_no_file: number;
  errors: string[];
  rb_backup_path: string | null;
  sr_backup_path: string | null;
}

// ── Source chip ────────────────────────────────────────────────────────────

function SourceChip({ source }: { source: "rekordbox" | "serato" }) {
  return (
    <span className={`sync-source-badge ${source}`}>
      {source === "rekordbox" ? "RB" : "SR"}
    </span>
  );
}

// ── Icons ──────────────────────────────────────────────────────────────────

const SyncIcon = () => (
  <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
    <path d="M2 4.5 Q2 2 5 2 L10 2 M8 0.5 L10.5 2 L8 3.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
    <path d="M11 8.5 Q11 11 8 11 L3 11 M5 12.5 L2.5 11 L5 9.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
  </svg>
);
const WarnIcon = () => (
  <svg width="11" height="11" viewBox="0 0 11 11" fill="none">
    <path d="M5.5 1 L10 9.5 L1 9.5 Z" stroke="var(--amber)" strokeWidth="1.1" fill="none" strokeLinejoin="round"/>
    <path d="M5.5 4.5 L5.5 7 M5.5 8 L5.5 8.3" stroke="var(--amber)" strokeWidth="1.2" strokeLinecap="round"/>
  </svg>
);
const CheckIcon = () => (
  <svg width="11" height="11" viewBox="0 0 11 11" fill="none">
    <circle cx="5.5" cy="5.5" r="4.3" stroke="var(--green, #4ade80)" strokeWidth="1.1"/>
    <path d="M3.2 5.5 L4.7 7 L7.8 4" stroke="var(--green, #4ade80)" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);


// ── Component ──────────────────────────────────────────────────────────────

export default function SyncPanel() {
  const activity = useTaskCenterAPI();
  const syncTaskRef = useRef<string | null>(null);
  const [stage, setStage] = useState<Stage>("pick");
  const [direction, setDirection] = useState<Direction>("bidirectional");
  const [syncPlaylists, setSyncPlaylists] = useState(true);
  const [preview, setPreview] = useState<SyncPreview | null>(null);
  const [result, setResult] = useState<SyncResult | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState("");
  const [tab, setTab] = useState<"to_rb" | "to_sr" | "playlists">("to_rb");
  const [confirmingSync, setConfirmingSync] = useState(false);
  const [elapsedStr, setElapsedStr] = useState<string | null>(null);

  const unlistenRef = useRef<(() => void) | null>(null);
  const syncStartedAt = useRef<number | null>(null);

  // Hero state — Sync Done page is a success moment; suppress global nudges while here.
  useEffect(() => {
    setHeroActive("sync-done", stage === "done");
    return () => setHeroActive("sync-done", false);
  }, [stage]);
  useEffect(() => {
    return () => { unlistenRef.current?.(); };
  }, []);

  // ── Scan ────────────────────────────────────────────────────────────────

  async function handleScan() {
    if (stage === "scanning") return; // prevent concurrent scans
    unlistenRef.current?.(); // clean up any previous listener
    unlistenRef.current = null;
    setStage("scanning"); setErrMsg(null);
    try {
      // Race the scan against a 30-second timeout to prevent stuck UI
      const scanPromise = invoke<SyncPreview>("cross_library_sync_preview");
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Scan timed out — try again or check if both libraries are accessible")), 30000)
      );
      const data = await Promise.race([scanPromise, timeoutPromise]);
      setPreview(data);
      // Auto-select first non-empty tab
      if (data.to_add_to_rekordbox.length > 0) setTab("to_rb");
      else if (data.to_add_to_serato.length > 0) setTab("to_sr");
      else if (data.playlist_diffs.length > 0) setTab("playlists");
      setStage("preview");
    } catch (e: unknown) {
      setErrMsg(e instanceof Error ? e.message : String(e));
      setStage("pick");
    }
  }

  // ── Execute ─────────────────────────────────────────────────────────────

  async function handleSync() {
    if (!preview) return;
    const executionFilePaths = syncExecutionFilePaths(preview, direction);
    syncStartedAt.current = Date.now();
    setElapsedStr(null);
    setStage("syncing"); setProgress(0); setPhase("");
    syncTaskRef.current = activity.addTask("sync", `Syncing ${direction === "bidirectional" ? "both directions" : direction === "serato_to_rb" ? "Serato → rekordbox" : "rekordbox → Serato"}`);

    // Listen for real progress from backend
    unlistenRef.current?.();
    const unlisten = await listen<{ phase: string; progress: number }>("sync-progress", (event) => {
      setProgress(event.payload.progress);
      setPhase(event.payload.phase);
    });
    unlistenRef.current = unlisten;

    try {
      const data = await invoke<SyncResult>("cross_library_sync_execute", {
        request: { direction, sync_playlists: syncPlaylists, file_paths: executionFilePaths },
      });
      unlisten();
      unlistenRef.current = null;
      setProgress(100);
      const elapsedMs = Date.now() - (syncStartedAt.current ?? Date.now());
      const totalSec = Math.round(elapsedMs / 1000);
      const mins = Math.floor(totalSec / 60);
      const secs = totalSec % 60;
      setElapsedStr(mins > 0 ? (secs > 0 ? `${mins}m ${secs}s` : `${mins}m`) : `${totalSec}s`);
      setResult(data);
      setStage("done");
      if (syncTaskRef.current) {
        const backupCount = (data.rb_backup_path ? 1 : 0) + (data.sr_backup_path ? 1 : 0);
        const totalAdded = data.added_to_rekordbox + data.added_to_serato;
        const changes: string[] = [];
        if (totalAdded > 0) changes.push(`${totalAdded} track${totalAdded === 1 ? "" : "s"}`);
        if (data.playlists_synced > 0) changes.push(`${data.playlists_synced} playlist${data.playlists_synced === 1 ? "" : "s"}`);
        const changeSummary = changes.length > 0 ? `Synced ${changes.join(" · ")}` : "No library changes applied";
        const errorCount = data.errors.length;
        const snapshotTail = backupCount > 0
          ? ` · ${backupCount} safety snapshot${backupCount === 1 ? "" : "s"} saved`
          : "";
        if (errorCount > 0) {
          // Partial success: the Done state shows the errors honestly; Activity must
          // match that truth rather than report green "completed".
          const detail = `${changeSummary} · ${errorCount} error${errorCount === 1 ? "" : "s"}${snapshotTail}`;
          activity.updateTask(syncTaskRef.current, { detail });
          activity.markNeedsReview(
            syncTaskRef.current,
            `Review ${errorCount} sync error${errorCount === 1 ? "" : "s"}`,
            "sync",
            errorCount,
          );
        } else {
          const detail = `${changeSummary}${snapshotTail}`;
          activity.updateTask(syncTaskRef.current, { detail });
          activity.markCompleted(syncTaskRef.current);
          // S-5b — clean-success writeback for the LibraryCoherenceChip.
          // Fires only on the zero-error branch so the ambient chip
          // never reflects a sync that left issues behind. Custom event
          // notifies the same-window chip immediately; the storage event
          // handles cross-window updates for free.
          try {
            window.localStorage.setItem("cadence_last_clean_sync_at", String(Date.now()));
            window.dispatchEvent(new CustomEvent("cadence:sync-clean"));
          } catch { /* ignore */ }
        }
      }
    } catch (e: unknown) {
      unlisten();
      unlistenRef.current = null;
      if (syncTaskRef.current) activity.markFailed(syncTaskRef.current, e instanceof Error ? e.message : String(e));
      setErrMsg(String(e));
      setStage("preview");
    }
  }

  // ── Filtered counts ─────────────────────────────────────────────────────

  const toRbCount = preview?.to_add_to_rekordbox.filter(t => t.file_exists).length ?? 0;
  const toSrCount = preview?.to_add_to_serato.filter(t => t.file_exists).length ?? 0;
  const plCount = preview?.playlist_diffs.length ?? 0;
  const directionTrackPaths = useMemo(
    () => preview ? syncExecutionFilePaths(preview, direction) : [],
    [preview, direction],
  );
  const directionTrackCount = directionTrackPaths.length;
  const directionPlaylistDiffs = useMemo(
    () => preview ? syncPlaylistDiffsForDirection(preview, direction) : [],
    [preview, direction],
  );
  const directionPlaylistCount = directionPlaylistDiffs.length;
  const noFileCount = useMemo(() => {
    if (!preview) return 0;
    return preview.to_add_to_rekordbox.filter(t => !t.file_exists).length +
           preview.to_add_to_serato.filter(t => !t.file_exists).length;
  }, [preview]);

  const canSync = directionTrackCount > 0 || (syncPlaylists && directionPlaylistCount > 0);
  const syncCtaLabel = !canSync
    ? "Libraries are already in sync"
    : directionTrackCount > 0 && syncPlaylists && directionPlaylistCount > 0
      ? `Sync ${directionTrackCount} Track${directionTrackCount === 1 ? "" : "s"} + ${directionPlaylistCount} Playlist${directionPlaylistCount === 1 ? "" : "s"}`
      : directionTrackCount > 0
        ? `Sync ${directionTrackCount} Track${directionTrackCount === 1 ? "" : "s"}`
        : `Sync ${directionPlaylistCount} Playlist${directionPlaylistCount === 1 ? "" : "s"}`;

  // ── Track list for current tab ──────────────────────────────────────────

  const visibleTracks = useMemo(() => {
    if (!preview) return [];
    if (tab === "to_rb") return preview.to_add_to_rekordbox.filter(t => t.file_exists);
    if (tab === "to_sr") return preview.to_add_to_serato.filter(t => t.file_exists);
    return [];
  }, [preview, tab]);

  // ── Render ──────────────────────────────────────────────────────────────

  return (
    <div className="sync-panel">
      {/* Header */}
      <div className="sync-header">
        <div>
          <div className="sync-title"><SyncIcon /> Library Sync</div>
          <div className="sync-subtitle">Sync tracks and playlists between rekordbox and Serato</div>
        </div>
      </div>

      {errMsg && <div className="sync-error-bar"><WarnIcon /> {errMsg}</div>}

      {/* ── PICK ── */}
      {stage === "pick" && (
        <div className="sync-idle">
          <div className="sync-visual">
            <div className="sync-lib-badge"><RekordboxLogo /><span>rekordbox</span></div>
            <div className="sync-visual-arrows">
              <SyncIcon />
            </div>
            <div className="sync-lib-badge"><SeratoLogo /><span>Serato</span></div>
          </div>

          {/* Direction picker */}
          <div className="sync-direction-picker">
            {([
              { id: "serato_to_rb" as Direction, label: "Serato → rekordbox", desc: "Add Serato-only tracks to rekordbox", recommended: false },
              { id: "bidirectional" as Direction, label: "Both Ways", desc: "Add tracks missing from either library", recommended: true },
              { id: "rb_to_serato" as Direction, label: "rekordbox → Serato", desc: "Add rekordbox-only tracks to Serato", recommended: false },
            ]).map(d => (
              <button
                key={d.id}
                className={`sync-dir-btn ${direction === d.id ? "active" : ""}`}
                onClick={() => setDirection(d.id)}
              >
                <div className="sync-dir-label">
                  {d.label}
                  {d.recommended && <span className="sync-dir-recommended">Recommended</span>}
                </div>
                <div className="sync-dir-desc">{d.desc}</div>
              </button>
            ))}
          </div>

          {/* Playlist toggle */}
          <label className="sync-checkbox-row">
            <input type="checkbox" checked={syncPlaylists} onChange={e => setSyncPlaylists(e.target.checked)} />
            <span>Also sync playlist / crate memberships</span>
          </label>

          <div className="sync-checks">
            <div className="sync-check"><WarnIcon /><span style={{color:"var(--amber)"}}>Close rekordbox and Serato before syncing</span></div>
          </div>

          <UpgradeGate feature="crossLibrarySync" plan="max">
            <button className="sync-primary-btn" onClick={handleScan}>
              Scan Libraries
            </button>
          </UpgradeGate>
        </div>
      )}

      {/* ── SCANNING ── */}
      {stage === "scanning" && (
        <div className="sync-center-state">
          <div className="sync-spinner" />
          <div className="sync-state-label">Comparing libraries...</div>
          <div className="sync-state-sub">Reading rekordbox and Serato databases</div>
        </div>
      )}

      {/* ── PREVIEW ── */}
      {stage === "preview" && preview && (
        <div className="sync-preview">
          {/* Stats */}
          <div className="sync-stats-row">
            <div className="sync-stat">
              <span className="sync-stat-n">{preview.already_synced.toLocaleString()}</span>
              <span className="sync-stat-l">already synced</span>
            </div>
            {toRbCount > 0 && (
              <div className="sync-stat sync-stat-accent">
                <span className="sync-stat-n">{toRbCount}</span>
                <span className="sync-stat-l">→ rekordbox</span>
              </div>
            )}
            {toSrCount > 0 && (
              <div className="sync-stat sync-stat-accent">
                <span className="sync-stat-n">{toSrCount}</span>
                <span className="sync-stat-l">→ Serato</span>
              </div>
            )}
            {plCount > 0 && (
              <div className="sync-stat">
                <span className="sync-stat-n">{plCount}</span>
                <span className="sync-stat-l">playlist diffs</span>
              </div>
            )}
            {noFileCount > 0 && (
              <div className="sync-stat sync-stat-dim">
                <span className="sync-stat-n">{noFileCount}</span>
                <span className="sync-stat-l">missing files</span>
              </div>
            )}
            <div style={{flex:1}}/>
            <button className="sync-ghost-btn" onClick={() => { setStage("pick"); setPreview(null); }}>← Back</button>
            <button className="sync-ghost-btn" onClick={handleScan}>Re-scan</button>
          </div>

          {/* Tabs */}
          <div className="sync-tabs">
            <button
              className={`sync-tab ${tab === "to_rb" ? "active" : ""}`}
              onClick={() => setTab("to_rb")}
            >
              To rekordbox ({toRbCount})
            </button>
            <button
              className={`sync-tab ${tab === "to_sr" ? "active" : ""}`}
              onClick={() => setTab("to_sr")}
            >
              To Serato ({toSrCount})
            </button>
            <button
              className={`sync-tab ${tab === "playlists" ? "active" : ""}`}
              onClick={() => setTab("playlists")}
            >
              Playlists ({plCount})
            </button>
          </div>

          {/* Track table */}
          {(tab === "to_rb" || tab === "to_sr") && (
            <div className="sync-table">
              <div className="sync-thead">
                <div className="sync-th" style={{flex:2}}>Track</div>
                <div className="sync-th" style={{flex:1}}>BPM</div>
                <div className="sync-th" style={{flex:1}}>Key</div>
                <div className="sync-th" style={{flex:1}}>Source</div>
                <div className="sync-th" style={{flex:2}}>Playlists</div>
              </div>
              <div className="sync-tbody">
                {visibleTracks.length === 0 && (
                  <div className="sync-empty">
                    {tab === "to_rb" ? "No Serato-only tracks found" : "No rekordbox-only tracks found"}
                  </div>
                )}
                {visibleTracks.map((t) => (
                  <div key={syncTrackPreviewKey(t, tab === "to_rb" ? "rekordbox" : "serato")} className="sync-row">
                    <div className="sync-td" style={{flex:2}}>
                      <div className="sync-track-name">{t.title || t.file_path.split("/").pop()}</div>
                      <div className="sync-track-sub">{t.artist}</div>
                    </div>
                    <div className="sync-td sync-td-mono" style={{flex:1}}>{t.bpm}</div>
                    {/* Slice — S-6.10. Camelot key color coding so the
                        DJ keeps the harmonic-mixing visual anchor at
                        the moment they're deciding to commit the sync.
                        Mirrors LibraryPanel.tsx:3258 — empty keys fall
                        through to the helper's default (no special
                        guard needed; helper handles "" trustworthily). */}
                    <div className="sync-td sync-td-mono" style={{flex:1, color: camelotColor(t.key) }}>{t.key}</div>
                    <div className="sync-td" style={{flex:1}}>
                      {/* Derive source from tab — backend sends tracks that go TO the tab's target,
                          meaning they originate FROM the other platform. */}
                      <SourceChip source={tab === "to_rb" ? "serato" : "rekordbox"} />
                    </div>
                    <div className="sync-td sync-td-playlists" style={{flex:2}}>
                      {t.playlists.length > 0 ? t.playlists.join(", ") : "—"}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Playlist diff table */}
          {tab === "playlists" && (
            <div className="sync-table">
              <div className="sync-thead">
                <div className="sync-th" style={{flex:2}}>Playlist / Crate</div>
                <div className="sync-th" style={{flex:1}}>Source</div>
                <div className="sync-th" style={{flex:1}}>Tracks</div>
                <div className="sync-th" style={{flex:2}}>Target Match</div>
                <div className="sync-th" style={{flex:1}}>Missing</div>
              </div>
              <div className="sync-tbody">
                {plCount === 0 && <div className="sync-empty">All playlists are in sync</div>}
                {preview.playlist_diffs.map((d) => (
                  <div key={syncPlaylistPreviewKey(d)} className="sync-row">
                    <div className="sync-td" style={{flex:2}}>
                      <div className="sync-track-name">{d.source_name}</div>
                    </div>
                    <div className="sync-td" style={{flex:1}}>
                      <SourceChip source={d.source_platform as "rekordbox" | "serato"} />
                    </div>
                    <div className="sync-td sync-td-mono" style={{flex:1}}>{d.track_count}</div>
                    <div className="sync-td" style={{flex:2}}>
                      {d.target_match ? (
                        <span className="sync-match-found">{d.target_match}</span>
                      ) : (
                        <span className="sync-match-new">Will create</span>
                      )}
                    </div>
                    <div className="sync-td sync-td-mono" style={{flex:1}}>
                      {d.missing_in_target > 0 ? (
                        <span style={{color:"var(--accent-orange)"}}>{d.missing_in_target}</span>
                      ) : "0"}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Trust summary + CTA */}
          {canSync && (
            <div className="sync-trust-summary">
              {direction !== "rb_to_serato" && toRbCount > 0 && (
                <div className="sync-trust-line">
                  <CheckIcon /><span>{toRbCount} track{toRbCount !== 1 ? "s" : ""} will be added to rekordbox — existing tracks are not modified</span>
                </div>
              )}
              {direction !== "serato_to_rb" && toSrCount > 0 && (
                <div className="sync-trust-line">
                  <CheckIcon /><span>{toSrCount} track{toSrCount !== 1 ? "s" : ""} will be added to Serato — existing tracks are not modified</span>
                </div>
              )}
              {directionPlaylistCount > 0 && syncPlaylists && (
                <div className="sync-trust-line">
                  <CheckIcon /><span>{directionPlaylistCount} playlist{directionPlaylistCount !== 1 ? "s" : ""} will be created or updated</span>
                </div>
              )}
              <div className="sync-trust-line">
                <CheckIcon /><span>Both databases are backed up before any changes</span>
              </div>
            </div>
          )}
          <div className="sync-cta-row">
            <button className="sync-ghost-btn" onClick={() => { setStage("pick"); setPreview(null); }}>
              Cancel
            </button>
            <UpgradeGate feature="crossLibrarySync" plan="max">
              <button
                className="sync-primary-btn"
                onClick={() => setConfirmingSync(true)}
                disabled={!canSync}
              >
                {syncCtaLabel}
              </button>
            </UpgradeGate>
          </div>
        </div>
      )}

      {/* ── SYNCING ── */}
      {stage === "syncing" && (
        <div className="sync-center-state">
          <div className="sync-progress-wrap">
            <ActivityRunningBanner />
            <div className="sync-state-label" style={{marginBottom:16}}>Syncing libraries...</div>
            <div className="sync-progress-track">
              <div className="sync-progress-fill" style={{transform:`scaleX(${progress / 100})`}}/>
            </div>
            <div className="sync-state-sub">{phase || "Backing up, then writing to both databases"}</div>
          </div>
        </div>
      )}

      {/* ── DONE ── */}
      {stage === "done" && result && (
        <div className="sync-center-state">
          {result.errors.length > 0 ? (
            <svg width="52" height="52" viewBox="0 0 52 52" fill="none" style={{marginBottom:16}}>
              <path d="M26 7 L47 43 L5 43 Z" stroke="var(--amber)" strokeWidth="2" fill="none" strokeLinejoin="round"/>
              <path d="M26 19 L26 31 M26 37 L26 37.4" stroke="var(--amber)" strokeWidth="3" strokeLinecap="round"/>
            </svg>
          ) : (
            <svg width="52" height="52" viewBox="0 0 52 52" fill="none" style={{marginBottom:16}}>
              <circle cx="26" cy="26" r="22" stroke="var(--green)" strokeWidth="2"/>
              <path d="M16 26 L22 32 L36 19" stroke="var(--green)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          )}
          <div className="sync-state-label" style={{fontSize:18, fontWeight:700, marginBottom:4}}>
            {result.errors.length > 0 ? "Sync needs review" : "Your libraries are in sync"}
          </div>
          {result.errors.length > 0 && (
            <div className="sync-state-sub" style={{maxWidth:460, textAlign:"center", marginBottom:8}}>
              Some changes may have completed. Review the errors below before syncing again.
            </div>
          )}
          {elapsedStr && (
            <div className="sync-done-elapsed">Synced in {elapsedStr}</div>
          )}
          <div className="sync-done-stats">
            {result.added_to_rekordbox > 0 && (
              <div className="sync-done-stat">
                <span style={{color:"#E8052A"}}>{result.added_to_rekordbox}</span>
                <span>Added to rekordbox</span>
              </div>
            )}
            {result.added_to_serato > 0 && (
              <div className="sync-done-stat">
                <span style={{color:"#00C9FF"}}>{result.added_to_serato}</span>
                <span>Added to Serato</span>
              </div>
            )}
            {result.playlists_synced > 0 && (
              <div className="sync-done-stat">
                <span style={{color:"var(--text-2)"}}>{result.playlists_synced}</span>
                <span>Playlists synced</span>
              </div>
            )}
            {result.skipped_no_file > 0 && (
              <div className="sync-done-stat">
                <span style={{color:"var(--text-3)"}}>{result.skipped_no_file}</span>
                <span>Skipped (missing file)</span>
              </div>
            )}
          </div>
          {(result.rb_backup_path || result.sr_backup_path) && (
            <div className="sync-trust-summary" style={{marginTop:16, maxWidth:480}}>
              <div className="sync-trust-line">
                <CheckIcon />
                <span style={{fontWeight:600}}>Safety snapshot saved — you can restore from Backups if needed.</span>
              </div>
              {result.rb_backup_path && (
                <div className="sync-trust-line sync-backup-row" title={result.rb_backup_path}>
                  <span style={{width:11}} />
                  <span className="sync-backup-path">rekordbox · {result.rb_backup_path.split("/").slice(-2).join("/")}</span>
                  <button className="sync-reveal-btn" onClick={() => revealItemInDir(result.rb_backup_path!).catch(() => {})}>Reveal</button>
                </div>
              )}
              {result.sr_backup_path && (
                <div className="sync-trust-line sync-backup-row" title={result.sr_backup_path}>
                  <span style={{width:11}} />
                  <span className="sync-backup-path">Serato · {result.sr_backup_path.split("/").slice(-2).join("/")}</span>
                  <button className="sync-reveal-btn" onClick={() => revealItemInDir(result.sr_backup_path!).catch(() => {})}>Reveal</button>
                </div>
              )}
            </div>
          )}
          {result.errors.length > 0 && (
            <div className="sync-errors-list">
              {result.errors.slice(0, 4).map((e, i) => (
                <div key={i} className="sync-error-item"><WarnIcon /> {e}</div>
              ))}
              {result.errors.length > 4 && (
                <div className="sync-error-item" style={{opacity:0.7}}>
                  Showing first 4 of {result.errors.length} errors
                </div>
              )}
            </div>
          )}
          <div style={{fontSize:13, color:"var(--text-4)", marginTop:16, textAlign:"center"}}>
            Use Cmd+L to jump to your library, or Cmd+Shift+H to check health.
          </div>
          <div style={{display:"flex", gap:10, marginTop:12, justifyContent:"center"}}>
            <button className="sync-ghost-btn"
              onClick={() => { setStage("pick"); setPreview(null); setResult(null); setElapsedStr(null); }}>
              Sync Again
            </button>
            <button className="sync-primary-btn"
              onClick={() => { setStage("pick"); setPreview(null); setResult(null); setElapsedStr(null); }}>
              Done
            </button>
          </div>
        </div>
      )}

      {/* ── CONFIRM GATE ── */}
      {confirmingSync && preview && (
        <div className="hp-modal-backdrop" onClick={() => setConfirmingSync(false)}>
          <div className="hp-modal" onClick={e => e.stopPropagation()}>
            <div className="hp-modal-title">Ready to sync?</div>
            <div className="hp-modal-body">
              <div className="hp-modal-summary">
                {direction !== "rb_to_serato" && toRbCount > 0 && (
                  <div className="hp-modal-line">
                    <span className="hp-modal-num">{toRbCount}</span> track{toRbCount !== 1 ? "s" : ""} will be added to rekordbox
                  </div>
                )}
                {direction !== "serato_to_rb" && toSrCount > 0 && (
                  <div className="hp-modal-line">
                    <span className="hp-modal-num">{toSrCount}</span> track{toSrCount !== 1 ? "s" : ""} will be added to Serato
                  </div>
                )}
                {syncPlaylists && directionPlaylistCount > 0 && (
                  <div className="hp-modal-line">
                    <span className="hp-modal-num">{directionPlaylistCount}</span> playlist{directionPlaylistCount !== 1 ? "s" : ""} will be created or updated
                  </div>
                )}
              </div>
              <div className="hp-modal-hint">
                Existing tracks are not modified. Both databases are backed up automatically before any changes — you can restore from Backups if needed.
              </div>
            </div>
            <div className="hp-modal-footer">
              <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => setConfirmingSync(false)}>
                Cancel
              </button>
              <button className="hp-drill-btn hp-drill-btn-primary" onClick={() => { setConfirmingSync(false); handleSync(); }}>
                Sync
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
