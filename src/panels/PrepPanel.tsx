/**
 * PrepPanel — AI Set Builder.
 * Generates DJ sets with optimal track ordering based on key, BPM, energy, and genre.
 */
import { useState, useRef, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { loadAudioBlob } from "../lib/loadAudioBlob";
import { useToast } from "../components/Toast";
import { camelotColor, isKeyCompatible } from "../camelot";
import "./PrepPanel.css";
import BetaNote from "../components/BetaNote";

interface SetTrack {
  file_path: string;
  title: string;
  artist: string;
  bpm: string;
  key: string;
  genre: string;
  energy: number | null;
  position: number;
  transition: {
    key_change: string;
    bpm_delta: number;
    energy_delta: number;
    compatibility: number;
  };
}

interface SetResult {
  tracks: SetTrack[];
  total_duration_mins: number;
  avg_bpm: number;
  key_journey: string[];
}

const ENERGY_ARCS = [
  { id: "buildup", label: "Build Up", desc: "Gradual energy rise — classic opener-to-peak", icon: "↗" },
  { id: "peak", label: "Peak Time", desc: "High energy sustained — main room, prime time", icon: "▲" },
  { id: "wave", label: "Wave", desc: "Rise and fall — dynamic journey with peaks and valleys", icon: "∿" },
  { id: "chill", label: "Warm Down", desc: "Gentle decline — closing set, after-hours", icon: "↘" },
];

export default function PrepPanel() {
  const toast = useToast();

  // Builder state
  const [building, setBuilding] = useState(false);
  const [result, setResult] = useState<SetResult | null>(null);

  // Config
  const [targetMins, setTargetMins] = useState(60);
  const [energyArc, setEnergyArc] = useState("buildup");
  const [genreLock, setGenreLock] = useState("");

  // Preview audio
  const previewRef = useRef<HTMLAudioElement | null>(null);
  const [previewIdx, setPreviewIdx] = useState<number | null>(null);

  const playPreview = useCallback(async (filePath: string, idx: number) => {
    // Stop current preview
    if (previewRef.current) { previewRef.current.pause(); previewRef.current = null; }
    if (previewIdx === idx) { setPreviewIdx(null); return; } // toggle off

    try {
      const blobUrl = await loadAudioBlob(filePath);
      const audio = new Audio(blobUrl);
      audio.addEventListener("loadedmetadata", () => { audio.currentTime = Math.min(30, audio.duration * 0.3); }, { once: true });
      audio.onerror = () => { previewRef.current = null; setPreviewIdx(null); toast.error("Could not play preview"); };
      audio.play().catch(() => { setPreviewIdx(null); toast.error("Could not play preview"); });
      // Stop after 10s preview
      setTimeout(() => { if (previewRef.current === audio) { audio.pause(); previewRef.current = null; setPreviewIdx(null); } }, 10000);
      audio.onended = () => { previewRef.current = null; setPreviewIdx(null); };
      previewRef.current = audio;
      setPreviewIdx(idx);
    } catch { setPreviewIdx(null); }
  }, [previewIdx]);

  // Drag reorder
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const handleDragStart = useCallback((idx: number) => {
    setDragIdx(idx);
  }, []);

  const handleDrop = useCallback((targetIdx: number) => {
    if (dragIdx === null || dragIdx === targetIdx || !result) return;
    const tracks = [...result.tracks];
    const [moved] = tracks.splice(dragIdx, 1);
    tracks.splice(targetIdx, 0, moved);

    // Recompute transitions for reordered tracks
    const reordered = tracks.map((t, i) => {
      if (i === 0) return { ...t, position: 0, transition: { key_change: "—", bpm_delta: 0, energy_delta: 0, compatibility: 100 } };
      const prev = tracks[i - 1];
      const bpmA = parseFloat(prev.bpm) || 0;
      const bpmB = parseFloat(t.bpm) || 0;
      const bpmDelta = Math.round((bpmB - bpmA) * 10) / 10;
      const keyCompat = isKeyCompatible(prev.key, t.key);
      const energyDelta = (t.energy ?? 0) - (prev.energy ?? 0);
      const compatibility = (keyCompat ? 40 : 0) + (bpmA > 0 && bpmB > 0 ? Math.round((Math.min(bpmA, bpmB) / Math.max(bpmA, bpmB)) * 30) : 0) + (prev.genre === t.genre ? 15 : 0);
      const keyChange = keyCompat ? `${prev.key} → ${t.key}` : `${prev.key} ✗ ${t.key}`;
      return { ...t, position: i, transition: { key_change: keyChange, bpm_delta: bpmDelta, energy_delta: energyDelta, compatibility } };
    });

    setResult({ ...result, tracks: reordered });
    setDragIdx(null);
  }, [dragIdx, result]);

  const handleRemoveTrack = useCallback((idx: number) => {
    if (!result || result.tracks.length <= 1) return;
    const tracks = result.tracks.filter((_, i) => i !== idx);
    // Recompute transitions after removal
    const recomputed = tracks.map((t, i) => {
      if (i === 0) return { ...t, position: 0, transition: { key_change: "—", bpm_delta: 0, energy_delta: 0, compatibility: 100 } };
      const prev = tracks[i - 1];
      const bpmA = parseFloat(prev.bpm) || 0;
      const bpmB = parseFloat(t.bpm) || 0;
      const bpmDelta = Math.round((bpmB - bpmA) * 10) / 10;
      const keyCompat = isKeyCompatible(prev.key, t.key);
      const energyDelta = (t.energy ?? 0) - (prev.energy ?? 0);
      const compatibility = (keyCompat ? 40 : 0) + (bpmA > 0 && bpmB > 0 ? Math.round((Math.min(bpmA, bpmB) / Math.max(bpmA, bpmB)) * 30) : 0) + (prev.genre === t.genre ? 15 : 0);
      const keyChange = keyCompat ? `${prev.key} → ${t.key}` : `${prev.key} ✗ ${t.key}`;
      return { ...t, position: i, transition: { key_change: keyChange, bpm_delta: bpmDelta, energy_delta: energyDelta, compatibility } };
    });
    setResult({ ...result, tracks: recomputed });
  }, [result]);

  const handleBuild = async () => {
    setBuilding(true);
    setResult(null);
    try {
      const res = await invoke<SetResult>("build_set", {
        request: {
          seed_path: null,
          target_minutes: targetMins,
          energy_arc: energyArc,
          genre_lock: genreLock || null,
          avg_track_secs: 300,
        },
      });
      setResult(res);
      toast.success(`Set built: ${res.tracks.length} tracks, ~${res.total_duration_mins} min`);
    } catch (e) {
      toast.error("Set builder failed", e instanceof Error ? e.message : String(e));
    }
    setBuilding(false);
  };

  return (
    <div className="pp-root">
      <BetaNote>Early Preview — Set Builder generates sets based on BPM, key, and energy. AI-powered set creation with seed tracks and custom prompts is coming in a future update.</BetaNote>
      {!result ? (
        <div className="pp-builder">
          {/* Hero */}
          <div className="pp-hero">
            <div className="pp-hero-glow" />
            <div className="pp-hero-icon">✦</div>
            <h1 className="pp-hero-title">AI Set Builder</h1>
            <p className="pp-hero-desc">
              Generate a perfectly flowing DJ set from your library.
              Harmonic mixing, smooth BPM transitions, and energy flow — built in seconds.
            </p>
          </div>

          {/* Config */}
          <div className="pp-config">
            {/* Set Length */}
            <div className="pp-config-field">
              <label className="pp-config-label">Set Length</label>
              <div className="pp-length-row">
                <input
                  type="range"
                  min={15}
                  max={180}
                  step={15}
                  value={targetMins}
                  onChange={e => setTargetMins(parseInt(e.target.value))}
                  className="pp-slider"
                />
                <span className="pp-length-value">{targetMins} min</span>
              </div>
            </div>

            {/* Energy Arc — currently used as visual intent indicator;
                energy-weighted scoring coming in a future update */}
            <div className="pp-config-field">
              <label className="pp-config-label">Energy Arc <span style={{fontSize:11,fontWeight:500,color:"var(--text-4)",marginLeft:6}}>preview</span></label>
              <div className="pp-arc-grid">
                {ENERGY_ARCS.map(arc => (
                  <button
                    key={arc.id}
                    className={`pp-arc-card${energyArc === arc.id ? " active" : ""}`}
                    onClick={() => setEnergyArc(arc.id)}
                  >
                    <span className="pp-arc-icon">{arc.icon}</span>
                    <span className="pp-arc-name">{arc.label}</span>
                    <span className="pp-arc-desc">{arc.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Genre Lock */}
            <div className="pp-config-field">
              <label className="pp-config-label">Genre <span className="pp-config-hint">(optional — leave empty for all genres)</span></label>
              <input
                className="pp-input"
                value={genreLock}
                onChange={e => setGenreLock(e.target.value)}
                placeholder="e.g., Tech House"
              />
            </div>

            {/* Build button */}
            <button className="pp-build-btn" onClick={handleBuild} disabled={building}>
              {building ? "Building your set..." : "Build Set"}
            </button>
          </div>
        </div>
      ) : (
        <div className="pp-result">
          {/* Result header */}
          <div className="pp-result-header">
            <button className="pp-back-btn" onClick={() => setResult(null)}>← New Set</button>
            <div className="pp-result-stats">
              <span className="pp-stat">{result.tracks.length} tracks</span>
              <span className="pp-stat-dot">·</span>
              <span className="pp-stat">~{result.total_duration_mins} min</span>
              <span className="pp-stat-dot">·</span>
              <span className="pp-stat">{result.avg_bpm} avg BPM</span>
            </div>
            <div className="pp-result-actions">
              <button className="pp-action-btn" onClick={async () => {
                try {
                  const paths = result.tracks.map(t => t.file_path);
                  const name = `Set ${new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" })} — ${energyArc}`;
                  const pl = await invoke<{ id: string }>("create_cadence_playlist", { name });
                  await invoke("add_tracks_to_cadence_playlist", { playlistId: pl.id, filePaths: paths });
                  toast.success("Set saved as playlist", name);
                } catch (e) {
                  toast.error("Could not save playlist", e instanceof Error ? e.message : String(e));
                }
              }}>
                Save as Playlist
              </button>
              <button className="pp-action-btn" onClick={async () => {
                try {
                  const tracklist = result.tracks.map(t => ({ title: t.title, artist: t.artist, bpm: t.bpm, key: t.key }));
                  const title = `Set — ${new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;
                  await invoke("save_gig", { title, venue: "", location: "", tracklist });
                  toast.success("Saved to gig history");
                } catch (e) {
                  toast.error("Could not save gig", e instanceof Error ? e.message : String(e));
                }
              }}>
                Save to History
              </button>
              <button className="pp-action-btn" onClick={async () => {
                try {
                  const targetPath = await invoke<string | null>("pick_directory");
                  if (!targetPath) return;
                  toast.info("Exporting to USB...");
                  const paths = result.tracks.map(t => t.file_path);
                  const res = await invoke<{ copied: number; skipped: number; errors: string[]; total_size_mb: number }>(
                    "export_to_usb", {
                      request: { target_path: targetPath, tracks: paths, structure: "artist", playlist_name: `Cadence Set` }
                    }
                  );
                  toast.success(
                    `Exported ${res.copied} tracks (${res.total_size_mb} MB)`,
                    res.errors.length > 0 ? `${res.errors.length} errors` : "Ready for CDJs"
                  );
                } catch (e) {
                  toast.error("USB export failed", e instanceof Error ? e.message : String(e));
                }
              }}>
                Export to USB
              </button>
              <button className="pp-action-btn" onClick={handleBuild} disabled={building}>
                {building ? "Rebuilding..." : "Rebuild"}
              </button>
            </div>
          </div>

          {/* Key journey — mini Camelot visualization */}
          <div className="pp-key-journey">
            {result.key_journey.map((k, i) => (
              <span key={i} className="pp-key-dot" style={{ background: camelotColor(k) }} title={k} />
            ))}
          </div>

          {/* Tracklist — drag to reorder, click to preview */}
          <div className="pp-tracklist">
            {result.tracks.map((t, i) => (
              <div
                key={`${t.file_path}-${i}`}
                className={`pp-track${dragIdx === i ? " pp-track-dragging" : ""}${previewIdx === i ? " pp-track-previewing" : ""}`}
                draggable
                onDragStart={() => handleDragStart(i)}
                onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; }}
                onDrop={() => handleDrop(i)}
                onDragEnd={() => setDragIdx(null)}
              >
                <span className="pp-track-num">{i + 1}</span>
                <button className="pp-track-preview" onClick={() => playPreview(t.file_path, i)} title="Preview 10s" aria-label={previewIdx === i ? "Stop preview" : "Play 10 second preview"}>
                  {previewIdx === i ? "■" : "▶"}
                </button>
                <div className="pp-track-info">
                  <div className="pp-track-title">{t.artist} — {t.title}</div>
                  <div className="pp-track-meta">
                    <span className="pp-track-bpm">{t.bpm} BPM</span>
                    <span className="pp-track-key" style={{ color: camelotColor(t.key) }}>{t.key}</span>
                    {t.genre && <span className="pp-track-genre">{t.genre}</span>}
                    {t.energy != null && <span className="pp-track-energy">⚡{t.energy}%</span>}
                  </div>
                </div>
                {i > 0 && (
                  <div className="pp-track-transition">
                    <span className={`pp-trans-badge pp-trans-${t.transition.compatibility >= 70 ? "great" : t.transition.compatibility >= 40 ? "good" : "risky"}`}>
                      {t.transition.key_change}
                    </span>
                    {t.transition.bpm_delta !== 0 && (
                      <span className="pp-trans-bpm">
                        {t.transition.bpm_delta > 0 ? "+" : ""}{t.transition.bpm_delta} BPM
                      </span>
                    )}
                  </div>
                )}
                <button className="pp-track-remove" onClick={() => handleRemoveTrack(i)} title="Remove from set" aria-label="Remove track">×</button>
                <span className="pp-track-drag-handle" title="Drag to reorder">⠿</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
