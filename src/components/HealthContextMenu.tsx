/**
 * HealthContextMenu — right-click context menu for Health drilldown rows.
 * Extracted from HealthPanel to reduce monolith size.
 */
import { useState, useEffect, useRef, useCallback } from "react";
import { revealItemInDir } from "@tauri-apps/plugin-opener";

// ── Types ─────────────────────────────────────────────────────

interface HealthTrack {
  title: string; artist: string; genre: string; bpm: string; key: string;
  bitrate: number | null; filePath: string; source: string;
  missingFields: string[]; playCount?: number | null;
  dateAdded?: string | null; cleanedTitle?: string | null;
}

interface Props {
  track: HealthTrack;
  x: number;
  y: number;
  activeView: string;
  canEnrich: boolean;
  canRemove: boolean;
  flaggedPaths: Set<string>;
  onClose: () => void;
  onEditTags?: (filePaths: string[]) => void;
  onEnrichTrack?: (track: HealthTrack) => void;
  onRelocateTrack?: (track: HealthTrack) => void;
  onFlagTrack?: (track: HealthTrack) => void;
  onRemoveTrack?: (track: HealthTrack) => void;
  onRevertEnrichment?: (track: HealthTrack) => void;
}

// ── Component ─────────────────────────────────────────────────

export default function HealthContextMenu({
  track, x, y, activeView, canEnrich, canRemove, flaggedPaths,
  onClose, onEditTags, onEnrichTrack, onRelocateTrack, onFlagTrack, onRemoveTrack, onRevertEnrichment,
}: Props) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: y, left: x });

  // Close on outside click or Escape
  useEffect(() => {
    const close = () => onClose();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("click", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("click", close); document.removeEventListener("keydown", esc); };
  }, [onClose]);

  // Clamp to viewport bounds after render
  useEffect(() => {
    setPos({ top: y, left: x });
    requestAnimationFrame(() => {
      if (!menuRef.current) return;
      const rect = menuRef.current.getBoundingClientRect();
      const clampedLeft = Math.min(x, window.innerWidth - rect.width - 8);
      const clampedTop = Math.min(y, window.innerHeight - rect.height - 8);
      setPos({ top: Math.max(8, clampedTop), left: Math.max(8, clampedLeft) });
    });
  }, [x, y]);

  const act = useCallback((fn: () => void) => { fn(); onClose(); }, [onClose]);

  return (
    <div ref={menuRef} className="hp-ctx-menu" style={{ top: pos.top, left: pos.left }} onClick={e => e.stopPropagation()}>
      <div className="hp-ctx-header">
        {track.cleanedTitle || track.title || "(untitled)"}
        {track.artist && <span className="hp-ctx-artist"> — {track.artist}</span>}
      </div>
      <div className="hp-ctx-divider" />

      {/* Universal actions */}
      <button className="hp-ctx-item" onClick={() => act(() => {
        if (track.filePath) revealItemInDir(track.filePath).catch(() => {});
      })}>
        Reveal in Finder
      </button>
      <button className="hp-ctx-item" onClick={() => act(() => {
        const line = `${track.artist || ""} - ${track.title || ""}`.trim().replace(/^- /, "");
        navigator.clipboard.writeText(line).catch(() => {});
      })}>
        Copy Artist — Title
      </button>
      {onEditTags && (
        <button className="hp-ctx-item" onClick={() => act(() => onEditTags([track.filePath]))}>
          Edit Tags
        </button>
      )}

      {/* View-specific actions */}
      {canEnrich && onEnrichTrack && (
        <>
          <div className="hp-ctx-divider" />
          <button className="hp-ctx-item" onClick={() => act(() => onEnrichTrack(track))}>
            {activeView === "health-quality" ? "↑ Find HQ Version" : "✦ Identify in Stores"}
          </button>
        </>
      )}
      {activeView === "health-missing-files" && onRelocateTrack && (
        <>
          <div className="hp-ctx-divider" />
          <button className="hp-ctx-item" onClick={() => act(() => onRelocateTrack(track))}>
            Relocate File…
          </button>
        </>
      )}
      {(activeView === "health-quality" || activeView === "health-orphans") && onFlagTrack && (
        <>
          <div className="hp-ctx-divider" />
          <button className="hp-ctx-item" onClick={() => act(() => onFlagTrack(track))}>
            {flaggedPaths.has(track.filePath) ? "Unflag" : activeView === "health-orphans" ? "Keep (dismiss)" : "Flag for Replacement"}
          </button>
        </>
      )}

      {/* Revert enrichment — Missing Tags only */}
      {activeView === "health-missing-tags" && onRevertEnrichment && (
        <>
          <div className="hp-ctx-divider" />
          <button className="hp-ctx-item" onClick={() => act(() => onRevertEnrichment(track))}>
            Revert Enrichment
          </button>
        </>
      )}

      {/* Destructive — always last */}
      {canRemove && onRemoveTrack && (
        <>
          <div className="hp-ctx-divider" />
          <button className="hp-ctx-item hp-ctx-danger" onClick={() => act(() => onRemoveTrack(track))}>
            Remove from Library
          </button>
        </>
      )}
    </div>
  );
}
