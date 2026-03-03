import { invoke } from "@tauri-apps/api/core";
import { ActiveView } from "../AppShell";
import { DetectedLibrary } from "../Onboarding";

interface ToolbarProps {
  search:           string;
  onSearchChange:   (v: string) => void;
  activeView:       ActiveView;
  jobCount:         number;
  onJobQueueToggle: () => void;
  onCommanderOpen:  () => void;
  detected:         DetectedLibrary[];
}

const VIEW_LABELS: Record<string, string> = {
  "library-all":          "All Tracks",
  "library-recent":       "Recently Added",
  "library-playlist":     "Playlist",
  "prep-sets":            "Gig Sets",
  "prep-suggestions":     "Suggestions",
  "health-overview":      "Library Health",
  "health-duplicates":    "Duplicates",
  "health-quality":       "Low Quality",
  "health-missing-tags":  "Missing Tags",
  "health-missing-files": "Missing Files",
  "health-orphans":       "Orphaned Tracks",
};

export default function Toolbar({
  search, onSearchChange, activeView, detected,
}: ToolbarProps) {
  const isLibrary = activeView.startsWith("library");
  const rbLib = detected.find(d => d.type === "rekordbox");
  const srLib = detected.find(d => d.type === "serato");

  return (
    <div
      className="toolbar"
      role="toolbar"
      onMouseDown={(e) => {
        // Programmatic window drag — only when clicking non-interactive areas
        const t = e.target as HTMLElement;
        if (t.closest("input,button,select,.toolbar-search,.toolbar-lib-chip,.toolbar-btn")) return;
        if (e.button !== 0) return;
        e.preventDefault();
        invoke("start_window_drag").catch(() => {});
      }}
      onDoubleClick={(e) => {
        const t = e.target as HTMLElement;
        if (t.closest("input,button,select,.toolbar-search,.toolbar-lib-chip,.toolbar-btn")) return;
        invoke("toggle_maximize").catch(() => {});
      }}
    >

      {/* Left — search (library) or plain view title */}
      {isLibrary ? (
        <div className="toolbar-search">
          <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden>
            <circle cx="5.5" cy="5.5" r="4" stroke="currentColor" strokeWidth="1.4"/>
            <path d="M8.5 8.5L12 12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
          </svg>
          <input
            value={search}
            onChange={e => onSearchChange(e.target.value)}
            placeholder="Search tracks, artists, BPM…"
            spellCheck={false}
          />
        </div>
      ) : (
        <div className="toolbar-view-title">
          {VIEW_LABELS[activeView] ?? "Cadence"}
        </div>
      )}

      <div className="toolbar-spacer"/>

      {/* Library count chips — RB + SR */}
      {(rbLib || srLib) && (
        <div className="toolbar-lib-counts">
          {rbLib && (
            <div className="toolbar-lib-chip toolbar-lib-chip-rb">
              <svg className="toolbar-lib-chip-icon" width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden>
                <circle cx="5" cy="5" r="4" stroke="currentColor" strokeWidth="1.3"/>
                <path d="M3.2 3.2 L3.2 6.8 L6.5 5 Z" fill="currentColor"/>
              </svg>
              <span className="toolbar-lib-chip-label">RB</span>
              <span className="toolbar-lib-chip-divider"/>
              <span className="toolbar-lib-chip-count">{rbLib.trackCount.toLocaleString()}</span>
              <div className="toolbar-lib-chip-tooltip">
                rekordbox · {rbLib.trackCount.toLocaleString()} tracks
              </div>
            </div>
          )}
          {srLib && (
            <div className="toolbar-lib-chip toolbar-lib-chip-sr">
              <svg className="toolbar-lib-chip-icon" width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden>
                <circle cx="5" cy="5" r="4" stroke="currentColor" strokeWidth="1.3"/>
                <path d="M3 4.5 Q3 2.5 5 2.5 Q7 2.5 7 4.5 Q7 6 5 6 Q3 6 3 7.5 Q3 8.5 5 8.5 Q7 8.5 7 7.5"
                  stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" fill="none"/>
              </svg>
              <span className="toolbar-lib-chip-label">SR</span>
              <span className="toolbar-lib-chip-divider"/>
              <span className="toolbar-lib-chip-count">{srLib.trackCount.toLocaleString()}</span>
              <div className="toolbar-lib-chip-tooltip">
                Serato DJ · {srLib.trackCount.toLocaleString()} tracks
              </div>
            </div>
          )}
        </div>
      )}

    </div>
  );
}
