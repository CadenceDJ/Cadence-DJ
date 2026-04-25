/**
 * PrepPanel — AI Set Builder.
 * Generates DJ sets with optimal track ordering based on key, BPM, energy, and genre.
 */
import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { invoke } from "@tauri-apps/api/core";
import { loadAudioBlob } from "../lib/loadAudioBlob";
import { useToast } from "../components/Toast";
import { camelotColor, isKeyCompatible } from "../camelot";
import {
  selectionAfterRowClick,
  pruneSelectionToVisibleKeys,
  headerCheckboxState,
  type ClickModifiers,
  type HeaderCheckboxState,
} from "../lib/prepSelection";
import "./PrepPanel.css";
import BetaNote from "../components/BetaNote";

// Slice 1 — pure transition recomputation. Extracted from the inline
// remove + reorder paths so single-track and bulk removal share the
// same recompute logic.
function recomputeTransitions<T extends {
  bpm: string; key: string; genre: string; energy: number | null;
  position: number; transition: {
    key_change: string; bpm_delta: number; energy_delta: number; compatibility: number;
  };
}>(tracks: readonly T[]): T[] {
  return tracks.map((t, i) => {
    if (i === 0) {
      return {
        ...t,
        position: 0,
        transition: { key_change: "—", bpm_delta: 0, energy_delta: 0, compatibility: 100 },
      };
    }
    const prev = tracks[i - 1]!;
    const bpmA = parseFloat(prev.bpm) || 0;
    const bpmB = parseFloat(t.bpm) || 0;
    const bpmDelta = Math.round((bpmB - bpmA) * 10) / 10;
    const keyCompat = isKeyCompatible(prev.key, t.key);
    const energyDelta = (t.energy ?? 0) - (prev.energy ?? 0);
    const compatibility = (keyCompat ? 40 : 0)
      + (bpmA > 0 && bpmB > 0 ? Math.round((Math.min(bpmA, bpmB) / Math.max(bpmA, bpmB)) * 30) : 0)
      + (prev.genre === t.genre ? 15 : 0);
    const keyChange = keyCompat ? `${prev.key} → ${t.key}` : `${prev.key} ✗ ${t.key}`;
    return {
      ...t,
      position: i,
      transition: { key_change: keyChange, bpm_delta: bpmDelta, energy_delta: energyDelta, compatibility },
    };
  });
}

// Slice 1 — checkbox icons. SVG so the affordance reads at any pixel
// density (not relying on font glyphs).
const CheckMark = () => <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M2 5 L4 7 L8 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>;
const DashMark  = () => <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M2.5 5 L7.5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>;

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

  // Drag reorder + drop indicator
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);
  // Slice 1 — wasDragging guard: a dragged-then-dropped row also fires
  // a click on mouse-up. Without this guard the click would re-enter the
  // selection handler and corrupt the user's state right after a reorder.
  const wasDraggingRef = useRef(false);

  // Slice 1 — selection model on the result list (file_path-keyed).
  // Reset every time the result identity changes (rebuild → fresh state).
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(() => new Set());
  const [selectionAnchor, setSelectionAnchor] = useState<string | null>(null);

  const handleDragStart = useCallback((idx: number) => {
    setDragIdx(idx);
    wasDraggingRef.current = true;
  }, []);

  const handleDrop = useCallback((targetIdx: number) => {
    setDropTargetIdx(null);
    if (dragIdx === null || dragIdx === targetIdx || !result) return;
    const tracks = [...result.tracks];
    const [moved] = tracks.splice(dragIdx, 1);
    tracks.splice(targetIdx, 0, moved!);
    setResult({ ...result, tracks: recomputeTransitions(tracks) });
    setDragIdx(null);
  }, [dragIdx, result]);

  const handleRemoveTrack = useCallback((idx: number) => {
    if (!result || result.tracks.length <= 1) return;
    const tracks = result.tracks.filter((_, i) => i !== idx);
    setResult({ ...result, tracks: recomputeTransitions(tracks) });
  }, [result]);

  // Slice 1 — bulk remove for selected tracks. Guards against removing
  // every track (the surface assumes a non-empty result; rebuild via the
  // builder is the path back to zero).
  const handleRemoveSelected = useCallback(() => {
    if (!result || selectedPaths.size === 0) return;
    if (result.tracks.length - selectedPaths.size < 1) {
      // Would empty the set — refuse and surface a clear hint.
      toast.info("Can't remove all tracks", "Build a new set instead.");
      return;
    }
    const tracks = result.tracks.filter(t => !selectedPaths.has(t.file_path));
    setResult({ ...result, tracks: recomputeTransitions(tracks) });
    setSelectedPaths(new Set());
    setSelectionAnchor(null);
  }, [result, selectedPaths, toast]);

  // Slice 1 — selection handlers.
  const visibleOrderedKeys = useMemo(
    () => result ? result.tracks.map(t => t.file_path) : [],
    [result],
  );

  const handleRowClick = useCallback((filePath: string, modifiers: ClickModifiers) => {
    // Drag-vs-click guard. The dragged-then-dropped row also emits a
    // synthetic click on mouse-up; consuming and clearing the flag here
    // prevents the click from re-entering the selection handler and
    // overwriting the user's selection right after a successful reorder.
    if (wasDraggingRef.current) {
      wasDraggingRef.current = false;
      return;
    }
    setSelectedPaths(prev => {
      const out = selectionAfterRowClick(filePath, visibleOrderedKeys, prev, selectionAnchor, modifiers);
      setSelectionAnchor(out.anchor);
      return out.selected;
    });
  }, [visibleOrderedKeys, selectionAnchor]);

  const handleHeaderCheckboxClick = useCallback(() => {
    if (visibleOrderedKeys.length === 0) return;
    setSelectedPaths(prev => {
      const allSelected = visibleOrderedKeys.every(k => prev.has(k));
      if (allSelected) return new Set();
      return new Set(visibleOrderedKeys);
    });
  }, [visibleOrderedKeys]);

  const clearSelection = useCallback(() => {
    setSelectedPaths(new Set());
    setSelectionAnchor(null);
  }, []);

  // Prune selection on result-track changes (rebuild, single remove,
  // bulk remove, drag reorder all converge here). Same Object.is-stable
  // contract as the rest of the codebase so this effect cannot loop.
  useEffect(() => {
    setSelectedPaths(prev => pruneSelectionToVisibleKeys(prev, visibleOrderedKeys));
  }, [visibleOrderedKeys]);

  // cmd+a / ctrl+a — select all visible result tracks. Mounts only when
  // the result view is up; skips when focus is inside a builder input.
  useEffect(() => {
    if (!result) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key !== "a" && e.key !== "A") return;
      if (!(e.metaKey || e.ctrlKey)) return;
      const t = e.target as HTMLElement | null;
      if (t) {
        const tag = t.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || t.isContentEditable) return;
      }
      e.preventDefault();
      setSelectedPaths(new Set(visibleOrderedKeys));
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [result, visibleOrderedKeys]);

  const headerState = useMemo<HeaderCheckboxState>(() => {
    const visibleSelected = visibleOrderedKeys.reduce(
      (n, k) => (selectedPaths.has(k) ? n + 1 : n), 0,
    );
    return headerCheckboxState(visibleSelected, visibleOrderedKeys.length);
  }, [visibleOrderedKeys, selectedPaths]);

  const handleBuild = async () => {
    setBuilding(true);
    setResult(null);
    setSelectedPaths(new Set());
    setSelectionAnchor(null);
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
      <BetaNote>Early Preview — Set Builder generates sets based on BPM, key, and genre. Energy arc and AI-powered creation coming in a future update.</BetaNote>
      {!result ? (
        <div className="pp-builder">
          {/* Hero */}
          <div className="pp-hero">
            <div className="pp-hero-glow" />
            <div className="pp-hero-icon">✦</div>
            <h1 className="pp-hero-title">AI Set Builder</h1>
            <p className="pp-hero-desc">
              Build a DJ set from your library with harmonic mixing and
              smooth BPM transitions. Energy arc is a preview selector —
              see the label below.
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

          {/* Slice 1 — tracklist header bar with select-all + bulk
              actions. Sits above the list so the selection model is a
              first-class affordance rather than a hidden capability. */}
          <div className="pp-tracklist-header" role="toolbar" aria-label="Set list bulk actions">
            <button
              type="button"
              className={`pp-check-cell pp-check-cell--header pp-check-cell--${headerState}`}
              onClick={handleHeaderCheckboxClick}
              aria-label={
                headerState === "all" ? "Clear selection of all tracks"
                  : "Select all tracks"
              }
              aria-checked={headerState === "all"}
              role="checkbox"
            >
              {headerState === "all" && <CheckMark />}
              {headerState === "some" && <DashMark />}
            </button>
            {selectedPaths.size > 0 ? (
              <>
                <span className="pp-tracklist-count">
                  <span className="pp-tracklist-count-num">{selectedPaths.size}</span>
                  <span className="pp-tracklist-count-label">selected</span>
                </span>
                <div style={{flex:1}}/>
                <button
                  type="button"
                  className="pp-tracklist-action pp-tracklist-action--danger"
                  onClick={handleRemoveSelected}
                  title="Remove selected tracks from the set"
                >
                  Remove {selectedPaths.size}
                </button>
                <button
                  type="button"
                  className="pp-tracklist-action"
                  onClick={clearSelection}
                >
                  Clear
                </button>
              </>
            ) : (
              <span className="pp-tracklist-hint">
                Drag rows to reorder · click to select · ⇧-click for range · ⌘A selects all
              </span>
            )}
          </div>

          {/* Tracklist — drag to reorder, click to select, click preview to audition */}
          <div className="pp-tracklist">
            {result.tracks.map((t, i) => {
              const isSelected = selectedPaths.has(t.file_path);
              const isDropTarget = dropTargetIdx === i && dragIdx !== null && dragIdx !== i;
              return (
                <div
                  key={`${t.file_path}-${i}`}
                  className={
                    `pp-track${dragIdx === i ? " pp-track-dragging" : ""}` +
                    `${previewIdx === i ? " pp-track-previewing" : ""}` +
                    `${isSelected ? " pp-track-selected" : ""}` +
                    `${isDropTarget ? " pp-track-drop-target" : ""}`
                  }
                  draggable
                  onDragStart={() => handleDragStart(i)}
                  onDragOver={e => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (dropTargetIdx !== i) setDropTargetIdx(i);
                  }}
                  onDragLeave={() => {
                    if (dropTargetIdx === i) setDropTargetIdx(null);
                  }}
                  onDrop={() => handleDrop(i)}
                  onDragEnd={() => { setDragIdx(null); setDropTargetIdx(null); }}
                  onClick={(e) => {
                    handleRowClick(t.file_path, { shift: e.shiftKey, meta: e.metaKey, ctrl: e.ctrlKey });
                  }}
                  aria-selected={isSelected}
                >
                  {/* Drop indicator — line above the targeted row when a drag
                      is in progress and would land here. */}
                  {isDropTarget && <div className="pp-track-drop-line" aria-hidden="true" />}
                  <button
                    type="button"
                    className={`pp-check-cell ${isSelected ? "pp-check-cell--all" : "pp-check-cell--none"}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRowClick(t.file_path, { shift: e.shiftKey, meta: true, ctrl: false });
                    }}
                    aria-label={isSelected ? "Deselect track" : "Select track"}
                    aria-checked={isSelected}
                    role="checkbox"
                  >
                    {isSelected && <CheckMark />}
                  </button>
                  <span className="pp-track-num">{i + 1}</span>
                  <button
                    className="pp-track-preview"
                    onClick={(e) => { e.stopPropagation(); playPreview(t.file_path, i); }}
                    title="Preview 10s"
                    aria-label={previewIdx === i ? "Stop preview" : "Play 10 second preview"}
                  >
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
                  <button
                    className="pp-track-remove"
                    onClick={(e) => { e.stopPropagation(); handleRemoveTrack(i); }}
                    title="Remove from set"
                    aria-label="Remove track"
                  >
                    ×
                  </button>
                  <span className="pp-track-drag-handle" title="Drag to reorder">⠿</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
