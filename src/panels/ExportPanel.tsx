/**
 * ExportPanel — USB Export for CDJ playback.
 * Select playlists, pick destination, export with progress.
 */
import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useToast } from "../components/Toast";
import { useTaskCenterAPI } from "../lib/TaskCenterContext";
import { ActivityRunningBanner } from "../components/ActivityRunningBanner";
import "./ExportPanel.css";
import BetaNote from "../components/BetaNote";

interface PlaylistOption {
  id: string;
  name: string;
  source: string;
  trackCount: number;
}

export default function ExportPanel({ playlists }: { playlists: PlaylistOption[] }) {
  const toast = useToast();
  const activity = useTaskCenterAPI();
  const taskIdRef = useRef<string | null>(null);
  const [selectedPlaylists, setSelectedPlaylists] = useState<Set<string>>(new Set());
  const [structure, setStructure] = useState<"artist" | "genre" | "flat">("artist");
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0, track: "" });
  const [result, setResult] = useState<{ copied: number; skipped: number; errors: string[]; total_size_mb: number } | null>(null);

  // Listen for progress events
  useEffect(() => {
    const unlisten = listen<{ current: number; total: number; track: string }>("usb-export-progress", (e) => {
      setProgress(e.payload);
    });
    return () => { unlisten.then(fn => fn()); };
  }, []);

  const togglePlaylist = (id: string) => {
    setSelectedPlaylists(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const totalTracks = playlists
    .filter(p => selectedPlaylists.has(p.id))
    .reduce((sum, p) => sum + p.trackCount, 0);

  const handleExport = async () => {
    if (exporting) return;
    if (selectedPlaylists.size === 0) { toast.error("Select at least one playlist"); return; }

    try {
      const targetPath = await invoke<string | null>("pick_directory");
      if (!targetPath) return;

      // Validate target is an external/mounted volume (not root filesystem)
      const isRoot = targetPath === "/" || targetPath === "/Users" || targetPath.startsWith("/System");
      if (isRoot) {
        toast.error("Invalid destination", "Select an external USB drive, not a system folder");
        return;
      }

      setExporting(true);
      setResult(null);
      setProgress({ current: 0, total: 0, track: "" });
      taskIdRef.current = activity.addTask("export", `Exporting ${selectedPlaylists.size} playlists`);

      // Gather all track paths from selected playlists
      const allPaths: string[] = [];
      for (const pl of playlists) {
        if (!selectedPlaylists.has(pl.id)) continue;
        try {
          const membership = await invoke<string[]>("get_playlist_membership", { source: pl.source, playlistId: pl.id });
          allPaths.push(...membership);
        } catch (e) {
          toast.error(`Failed to load playlist "${pl.name}"`, e instanceof Error ? e.message : String(e));
        }
      }

      // Deduplicate
      const uniquePaths = [...new Set(allPaths)];
      const playlistName = playlists.filter(p => selectedPlaylists.has(p.id)).map(p => p.name).join(" + ");

      const res = await invoke<{ copied: number; skipped: number; errors: string[]; total_size_mb: number }>(
        "export_to_usb", {
          request: {
            target_path: targetPath,
            tracks: uniquePaths,
            structure,
            playlist_name: playlistName,
          }
        }
      );

      setResult(res);
      if (res.errors.length === 0) {
        toast.success(`Exported ${res.copied} tracks (${res.total_size_mb} MB)`, "USB is ready for CDJs");
        if (taskIdRef.current) activity.markCompleted(taskIdRef.current);
      } else {
        toast.info(`Exported ${res.copied} tracks with ${res.errors.length} errors`);
        if (taskIdRef.current) activity.markCompleted(taskIdRef.current);
      }
    } catch (e) {
      toast.error("Export failed", e instanceof Error ? e.message : String(e));
      if (taskIdRef.current) activity.markFailed(taskIdRef.current, e instanceof Error ? e.message : String(e));
    }
    setExporting(false);
  };

  return (
    <div className="ep-root">
      <BetaNote>Creates a rekordbox-compatible USB structure. Your existing USB content is not modified — Cadence only adds to the drive. Always test with your hardware before a live event.</BetaNote>
      <div className="ep-header">
        <h1 className="ep-title">Export to USB</h1>
        <p className="ep-subtitle">Prepare a USB drive for CDJ playback with rekordbox-compatible folder structure.</p>
      </div>

      {result ? (
        <div className="ep-result">
          <div className="ep-result-icon">✓</div>
          <div className="ep-result-title">Export Complete</div>
          <div className="ep-result-stats">
            <span>{result.copied} tracks copied</span>
            <span>{result.total_size_mb} MB</span>
            {result.skipped > 0 && <span>{result.skipped} skipped (already on USB)</span>}
          </div>
          {result.errors.length > 0 && (
            <div className="ep-result-errors">
              {result.errors.slice(0, 5).map((e, i) => <div key={i} className="ep-result-error">{e}</div>)}
              {result.errors.length > 5 && <div className="ep-result-error">...and {result.errors.length - 5} more</div>}
            </div>
          )}
          <div style={{fontSize:13, color:"var(--text-4)", marginTop:12, textAlign:"center"}}>
            Always test exported USBs on your hardware before a live set.
          </div>
          <button className="ep-btn ep-btn-secondary" onClick={() => setResult(null)}>Export More</button>
        </div>
      ) : (
        <div className="ep-form">
          {/* Playlist selection */}
          <div className="ep-section">
            <div className="ep-section-title">Select Playlists</div>
            <div className="ep-playlist-grid">
              {playlists.filter(p => p.trackCount > 0).map(p => (
                <button
                  key={p.id}
                  className={`ep-playlist-card${selectedPlaylists.has(p.id) ? " active" : ""}`}
                  onClick={() => togglePlaylist(p.id)}
                >
                  <span className="ep-playlist-name">{p.name}</span>
                  <span className="ep-playlist-count">{p.trackCount} tracks</span>
                  <span className={`ep-playlist-source ep-src-${p.source === "rekordbox" || p.source === "rb" ? "rb" : p.source === "serato" || p.source === "sr" ? "sr" : "cd"}`}>
                    {p.source === "rekordbox" || p.source === "rb" ? "RB" : p.source === "serato" || p.source === "sr" ? "SR" : "♫"}
                  </span>
                </button>
              ))}
            </div>
            {selectedPlaylists.size > 0 && (
              <div className="ep-selection-info">
                {selectedPlaylists.size} playlists · ~{totalTracks} tracks
                {totalTracks > 0 && <span className="ep-size-estimate"> · ~{totalTracks < 125 ? Math.round(totalTracks * 8) + " MB" : (totalTracks * 8 / 1024).toFixed(1) + " GB"}</span>}
              </div>
            )}
          </div>

          {/* Folder structure */}
          <div className="ep-section">
            <div className="ep-section-title">Folder Structure</div>
            <div className="ep-structure-row">
              {([
                { id: "artist" as const, label: "By Artist", desc: "Artist Name / track.mp3" },
                { id: "genre" as const, label: "By Genre", desc: "Genre / track.mp3" },
                { id: "flat" as const, label: "Flat", desc: "All tracks in one folder" },
              ]).map(s => (
                <button key={s.id} className={`ep-structure-btn${structure === s.id ? " active" : ""}`} onClick={() => setStructure(s.id)}>
                  <span className="ep-structure-name">{s.label}</span>
                  <span className="ep-structure-desc">{s.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Export button */}
          {exporting ? (
            <>
              <ActivityRunningBanner label="Exporting to USB. You can keep working — this will finish in the background." />
              <div className="ep-progress">
                <div className="ep-progress-bar">
                  <div className="ep-progress-fill" style={{ width: `${progress.total > 0 ? (progress.current / progress.total) * 100 : 0}%` }} />
                </div>
                <div className="ep-progress-text">
                  Exporting {progress.current} of {progress.total} · {progress.track}
                </div>
              </div>
            </>
          ) : (
            <button className="ep-btn ep-btn-primary" onClick={handleExport} disabled={selectedPlaylists.size === 0}>
              Export to USB
            </button>
          )}
        </div>
      )}
    </div>
  );
}
