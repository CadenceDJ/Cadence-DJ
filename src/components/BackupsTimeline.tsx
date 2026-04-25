/**
 * BackupsTimeline — F-7 Slice 3 visualization.
 *
 * Horizontal time-axis chronicle of every local backup, colored by kind.
 * Hover a marker for the precise date / size / kind tooltip. Click a
 * marker to scroll the matching backup card into view in the list below.
 *
 * Bounded by design: this is a visualization with click-to-focus, not a
 * filtering scrubber. No date-range selection, no list filter.
 */
import { useMemo, useState } from "react";
import {
  buildTimelineMarkers,
  formatDateRangeLabel,
  type TimelineInput,
  type BackupKind,
} from "../lib/backupsTimeline";
import { formatBytes, formatBackupDate } from "../lib/backupsCleanup";
import "./BackupsTimeline.css";

interface BackupsTimelineProps {
  backups: ReadonlyArray<TimelineInput>;
  /** DOM-id prefix used by the host panel for each backup card.
   *  Click → `document.getElementById(`${cardIdPrefix}${markerId}`)`. */
  cardIdPrefix: string;
}

const KIND_LABEL: Record<BackupKind, string> = {
  rekordbox: "rekordbox",
  serato: "Serato",
  snapshot: "Snapshot",
};

const LANE_PX = 14; // vertical spacing between stacked lanes
const BASE_TRACK_PX = 28; // height of the timeline track itself

export default function BackupsTimeline({ backups, cardIdPrefix }: BackupsTimelineProps) {
  const layout = useMemo(() => buildTimelineMarkers(backups), [backups]);
  const [hoverId, setHoverId] = useState<string | null>(null);

  if (layout.markers.length === 0) return null;

  const trackHeight = BASE_TRACK_PX + layout.maxLane * LANE_PX;
  const rangeLabel = formatDateRangeLabel(layout.earliest, layout.latest);

  const focusCard = (markerId: string) => {
    const el = document.getElementById(`${cardIdPrefix}${markerId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("bp-card-focused");
    window.setTimeout(() => el.classList.remove("bp-card-focused"), 1400);
  };

  return (
    <div className="bt-root" role="group" aria-label="Backup timeline">
      <div className="bt-header">
        <span className="bt-title">{layout.markers.length} backup{layout.markers.length === 1 ? "" : "s"} over time</span>
        <span className="bt-range">{rangeLabel}</span>
      </div>
      <div
        className="bt-track"
        style={{ height: `${trackHeight}px` }}
      >
        <div className="bt-axis" aria-hidden="true" />
        {layout.markers.map(m => {
          const bottomPx = 4 + m.lane * LANE_PX;
          return (
            <button
              key={m.id}
              type="button"
              className={`bt-marker bt-marker--${m.kind}${hoverId === m.id ? " bt-marker--hover" : ""}`}
              style={{ left: `${m.x * 100}%`, bottom: `${bottomPx}px` }}
              onMouseEnter={() => setHoverId(m.id)}
              onMouseLeave={() => setHoverId(prev => (prev === m.id ? null : prev))}
              onFocus={() => setHoverId(m.id)}
              onBlur={() => setHoverId(prev => (prev === m.id ? null : prev))}
              onClick={() => focusCard(m.id)}
              aria-label={`${KIND_LABEL[m.kind]} backup, ${formatBackupDate(m.date)}, ${formatBytes(m.size_bytes)}`}
            />
          );
        })}
        {hoverId && (() => {
          const m = layout.markers.find(x => x.id === hoverId);
          if (!m) return null;
          return (
            <div
              className="bt-tooltip"
              style={{ left: `${m.x * 100}%` }}
              role="tooltip"
            >
              <div className={`bt-tooltip-kind bt-tooltip-kind--${m.kind}`}>{KIND_LABEL[m.kind]}</div>
              <div className="bt-tooltip-date">{formatBackupDate(m.date)}</div>
              <div className="bt-tooltip-size">{formatBytes(m.size_bytes)}</div>
            </div>
          );
        })()}
      </div>
      <div className="bt-axis-labels" aria-hidden="true">
        <span>{layout.markers[0] ? formatBackupDate(layout.earliest) : ""}</span>
        <span>{layout.markers.length > 1 ? formatBackupDate(layout.latest) : ""}</span>
      </div>
    </div>
  );
}
