/**
 * LibraryColumns — column definitions, column picker, sort arrows, and batch edit modal.
 * Extracted from LibraryPanel.tsx to reduce monolith risk.
 */
import { useState, useRef, useEffect } from "react";

// ── Column definitions ────────────────────────────────────

export interface ColumnDef {
  id: string;
  label: string;
  shortLabel?: string;
  group: string;
  init: number;
  min: number;
  flex?: boolean;
  defaultVisible: boolean;
  sortable: boolean;
  align?: "left" | "center" | "right";
}

export const ALL_COLUMNS: ColumnDef[] = [
  { id: "status",      label: "",              group: "_fixed",   init: 22,  min: 22,  defaultVisible: true,  sortable: false, align: "center" },
  { id: "source",      label: "Src",           group: "Track",    init: 58,  min: 50,  defaultVisible: true,  sortable: true, align: "center" },
  { id: "artwork",     label: "Art",           group: "Track",    init: 36,  min: 36,  defaultVisible: false, sortable: false, align: "center" },
  { id: "title",       label: "Title",         group: "Track",    init: 200, min: 80,  flex: true, defaultVisible: true,  sortable: true },
  { id: "artist",      label: "Artist",        group: "Track",    init: 160, min: 60,  flex: true, defaultVisible: true,  sortable: true },
  { id: "album",       label: "Album",         group: "Track",    init: 140, min: 60,  flex: true, defaultVisible: false, sortable: true },
  { id: "genre",       label: "Genre",         group: "Track",    init: 100, min: 50,  defaultVisible: true,  sortable: true },
  { id: "bpm",         label: "BPM",           group: "DJ",       init: 60,  min: 44,  defaultVisible: true,  sortable: true, align: "right" },
  { id: "key",         label: "Key",           group: "DJ",       init: 52,  min: 40,  defaultVisible: true,  sortable: true, align: "center" },
  { id: "musicalKey",  label: "M. Key",        group: "DJ",       init: 56,  min: 44,  defaultVisible: false, sortable: true, align: "center" },
  { id: "duration",    label: "Time",          group: "Track",    init: 56,  min: 44,  defaultVisible: true,  sortable: true, align: "right" },
  { id: "rating",      label: "Rating",        group: "Track",    init: 76,  min: 56,  defaultVisible: true,  sortable: true, align: "center" },
  { id: "dateAdded",   label: "Date Added",    group: "Track",    init: 90,  min: 68,  defaultVisible: true,  sortable: true },
  { id: "bitrate",     label: "Bitrate",       group: "Audio",    init: 64,  min: 44,  defaultVisible: false, sortable: true, align: "right" },
  { id: "quality",     label: "Format",        group: "Audio",    init: 56,  min: 44,  defaultVisible: false, sortable: true, align: "center" },
  { id: "sampleRate",  label: "Sample Rate",   group: "Audio",    init: 76,  min: 56,  defaultVisible: false, sortable: true, align: "right" },
  { id: "channels",    label: "Ch",            group: "Audio",    init: 36,  min: 28,  defaultVisible: false, sortable: true, align: "center" },
  { id: "loudness",    label: "Loudness",      shortLabel: "LUFS", group: "Audio", init: 64,  min: 48,  defaultVisible: false, sortable: true, align: "right" },
  { id: "match",       label: "Match",         group: "DJ",       init: 52,  min: 40,  defaultVisible: false, sortable: true, align: "center" },
  { id: "energy",      label: "Energy",        group: "DJ",       init: 56,  min: 40,  defaultVisible: false, sortable: true, align: "right" },
  { id: "danceability",label: "Dance",         group: "DJ",       init: 56,  min: 40,  defaultVisible: false, sortable: true, align: "right" },
  { id: "valence",     label: "Mood",          group: "DJ",       init: 56,  min: 40,  defaultVisible: false, sortable: true, align: "right" },
  { id: "cueCount",    label: "Cues",          group: "DJ",       init: 44,  min: 32,  defaultVisible: false, sortable: true, align: "center" },
  { id: "loopCount",   label: "Loops",         group: "DJ",       init: 44,  min: 32,  defaultVisible: false, sortable: true, align: "center" },
  { id: "gridStatus",  label: "Grid",          group: "DJ",       init: 48,  min: 36,  defaultVisible: false, sortable: true, align: "center" },
  { id: "color",       label: "Color",         group: "DJ",       init: 36,  min: 28,  defaultVisible: false, sortable: false, align: "center" },
  { id: "notes",       label: "Notes",         group: "DJ",       init: 120, min: 60,  flex: true, defaultVisible: false, sortable: false },
  { id: "playCount",   label: "Plays",         group: "History",  init: 48,  min: 36,  defaultVisible: false, sortable: true, align: "right" },
  { id: "lastPlayed",  label: "Last Played",   group: "History",  init: 90,  min: 68,  defaultVisible: false, sortable: true },
  { id: "importDate",  label: "Imported",       group: "History", init: 90,  min: 68,  defaultVisible: false, sortable: true },
  { id: "comment",     label: "Comment",       group: "Meta",     init: 140, min: 60,  flex: true, defaultVisible: false, sortable: true },
  { id: "label",       label: "Label",         group: "Meta",     init: 100, min: 50,  defaultVisible: false, sortable: true },
  { id: "remixer",     label: "Remixer",       group: "Meta",     init: 110, min: 50,  defaultVisible: false, sortable: true },
  { id: "year",        label: "Year",          group: "Meta",     init: 48,  min: 36,  defaultVisible: false, sortable: true, align: "center" },
  { id: "grouping",    label: "Grouping",      group: "Meta",     init: 100, min: 50,  defaultVisible: false, sortable: true },
  { id: "composer",    label: "Composer",      group: "Meta",     init: 110, min: 50,  defaultVisible: false, sortable: true },
  { id: "isrc",        label: "ISRC",          group: "Meta",     init: 100, min: 60,  defaultVisible: false, sortable: true },
  { id: "trackNumber", label: "#",             group: "Track",    init: 36,  min: 28,  defaultVisible: false, sortable: true, align: "right" },
  { id: "analyzed",    label: "Analyzed",      group: "DJ",       init: 64,  min: 48,  defaultVisible: false, sortable: true, align: "center" },
  { id: "fileType",    label: "Type",          group: "File",     init: 48,  min: 36,  defaultVisible: false, sortable: true, align: "center" },
  { id: "fileName",    label: "File Name",     group: "File",     init: 180, min: 80,  flex: true, defaultVisible: false, sortable: true },
  { id: "filePath",    label: "Location",      group: "File",     init: 220, min: 80,  flex: true, defaultVisible: false, sortable: true },
  { id: "fileSize",    label: "Size",          group: "File",     init: 56,  min: 40,  defaultVisible: false, sortable: true, align: "right" },
  { id: "dateModified",label: "Modified",      group: "File",     init: 90,  min: 68,  defaultVisible: false, sortable: true },
];

export const COL_GROUPS = ["Track", "DJ", "Audio", "History", "Meta", "File"];
export const FIXED_COLS = new Set(["status"]);
export const DEFAULT_VISIBLE = new Set(ALL_COLUMNS.filter(c => c.defaultVisible).map(c => c.id));
export const COL_MAP = new Map(ALL_COLUMNS.map(c => [c.id, c]));

// ── Sort types ────────────────────────────────────────────

export type SortDir = "asc" | "desc";

// ── ColumnPicker ──────────────────────────────────────────

export function ColumnPicker({ x, y, visible, onToggle, onClose, onReset }: {
  x: number; y: number;
  visible: Set<string>;
  onToggle: (id: string) => void;
  onClose: () => void;
  onReset?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    const tid = setTimeout(() => document.addEventListener("mousedown", h), 10);
    document.addEventListener("keydown", k, true);
    return () => { clearTimeout(tid); document.removeEventListener("mousedown", h); document.removeEventListener("keydown", k, true); };
  }, [onClose]);

  const [pos, setPos] = useState({ top: y, left: x });
  useEffect(() => {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const clampedLeft = Math.min(x, window.innerWidth - rect.width - 8);
    const clampedTop = Math.min(y, window.innerHeight - rect.height - 8);
    setPos({ top: Math.max(8, clampedTop), left: Math.max(8, clampedLeft) });
  }, [x, y]);

  return (
    <div ref={ref} className="lp-col-picker" style={{ position: "fixed", top: pos.top, left: pos.left, zIndex: 200 }}>
      <div className="lp-col-picker-title">Show Columns</div>
      {COL_GROUPS.map(group => {
        const cols = ALL_COLUMNS.filter(c => c.group === group);
        if (!cols.length) return null;
        return (
          <div key={group}>
            <div className="lp-col-picker-group">{group}</div>
            {cols.map(c => (
              <label key={c.id} className="lp-col-picker-item">
                <input type="checkbox" checked={visible.has(c.id)} onChange={() => onToggle(c.id)} />
                <span className="lp-col-picker-check"/>
                <span>{c.label || c.shortLabel || c.id}</span>
              </label>
            ))}
          </div>
        );
      })}
      <div className="lp-col-picker-divider"/>
      <button className="lp-col-picker-reset" onClick={() => {
        ALL_COLUMNS.forEach(c => {
          if (c.defaultVisible && !visible.has(c.id)) onToggle(c.id);
          if (!c.defaultVisible && visible.has(c.id)) onToggle(c.id);
        });
        if (onReset) onReset();
      }}>Reset to Default</button>
    </div>
  );
}

// ── SortArrow ─────────────────────────────────────────────

export function SortArrow({ col, sortKeys }: { col: string; sortKeys: { col: string; dir: SortDir }[] }) {
  const def = COL_MAP.get(col);
  if (!def?.sortable) return null;
  const keyIdx = sortKeys.findIndex(k => k.col === col);
  if (keyIdx < 0) return (
    <svg className="lp-sort-arrow lp-sort-arrow-idle" width="8" height="8" viewBox="0 0 8 8" fill="none">
      <path d="M4 1v6M1.5 3.5L4 1L6.5 3.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" opacity=".35"/>
    </svg>);
  const dir = sortKeys[keyIdx].dir;
  return (
    <span className="lp-sort-indicator">
      {sortKeys.length > 1 && <span className="lp-sort-level">{keyIdx + 1}</span>}
      <svg className="lp-sort-arrow lp-sort-arrow-active" width="8" height="8" viewBox="0 0 8 8" fill="none">
        {dir === "asc"
          ? <path d="M4 7V1M1.5 3.5L4 1L6.5 3.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
          : <path d="M4 1v6M1.5 4.5L4 7L6.5 4.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>}
      </svg>
    </span>);
}

// ── BatchEditModal ────────────────────────────────────────

export type BFieldKey = "title" | "artist" | "album" | "genre" | "bpm" | "key" | "comment" | "label" | "remixer" | "year";
export interface BatchEditEdits {
  title?: string; artist?: string; album?: string;
  genre?: string; bpm?: string; key?: string;
  comment?: string; label?: string; remixer?: string; year?: string;
  rating?: number;
}

export function BatchEditModal({ tracks, initVals, ratingInit, saving, onSave, onClose }: {
  tracks: { title: string; artist: string }[];
  initVals: Record<BFieldKey, { mixed: boolean; value: string }>;
  ratingInit: { mixed: boolean; value: number };
  saving: boolean;
  onSave: (edits: BatchEditEdits) => void;
  onClose: () => void;
}) {
  const fields: BFieldKey[] = ["title", "artist", "album", "genre", "bpm", "key", "label", "remixer", "year", "comment"];
  const fieldLabels: Record<BFieldKey, string> = { title: "Title", artist: "Artist", album: "Album", genre: "Genre", bpm: "BPM", key: "Key", comment: "Comment", label: "Label", remixer: "Remixer", year: "Year" };
  const [values, setValues] = useState<Record<BFieldKey, string>>(() => {
    const v: Record<string, string> = {};
    for (const f of fields) v[f] = initVals[f].value;
    return v as Record<BFieldKey, string>;
  });
  const [dirty, setDirty] = useState<Set<BFieldKey>>(new Set());
  const [rating, setRating] = useState(ratingInit.value);
  const [ratingDirty, setRatingDirty] = useState(false);

  const handleChange = (field: BFieldKey, val: string) => {
    setValues(prev => ({ ...prev, [field]: val }));
    setDirty(prev => new Set(prev).add(field));
  };

  const handleSave = () => {
    const edits: BatchEditEdits = {};
    for (const f of fields) {
      if (dirty.has(f)) (edits as Record<string, string>)[f] = values[f];
    }
    if (ratingDirty) edits.rating = rating;
    if (Object.keys(edits).length === 0) { onClose(); return; }
    onSave(edits);
  };

  const hasChanges = dirty.size > 0 || ratingDirty;

  return (
    <div className="lp-dialog-overlay" onClick={() => !saving && onClose()}>
      <div className="lp-dialog lp-batch-dialog" onClick={e => e.stopPropagation()}>
        <div className="lp-dialog-title">
          Edit Tags — {tracks.length} track{tracks.length !== 1 ? "s" : ""}
        </div>
        <div className="lp-batch-body">
          {fields.map(f => (
            <div key={f} className="lp-batch-field">
              <label className="lp-batch-label">{fieldLabels[f]}</label>
              <div className="lp-batch-input-wrap">
                <input className="lp-batch-input" type="text" value={values[f]}
                  placeholder={initVals[f].mixed ? "Mixed values" : ""}
                  onChange={e => handleChange(f, e.target.value)} />
                {initVals[f].mixed && !dirty.has(f) && (
                  <span className="lp-batch-mixed">mixed</span>
                )}
              </div>
            </div>
          ))}
          <div className="lp-batch-field">
            <label className="lp-batch-label">Rating</label>
            <div className="lp-batch-stars">
              {[1,2,3,4,5].map(i => (
                <button key={i} className={`lp-batch-star ${i <= rating ? "on" : ""}`}
                  onClick={() => { setRating(prev => prev === i ? 0 : i); setRatingDirty(true); }}>
                  ★
                </button>
              ))}
              {ratingInit.mixed && !ratingDirty && (
                <span className="lp-batch-mixed">mixed</span>
              )}
            </div>
          </div>
        </div>
        <div className="lp-dialog-actions">
          <button className="lp-dialog-btn-cancel" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="lp-dialog-btn-confirm" disabled={saving || !hasChanges} onClick={handleSave}>
            {saving ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  );
}
