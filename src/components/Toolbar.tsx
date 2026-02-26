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
  search, onSearchChange, activeView, jobCount,
  onJobQueueToggle, onCommanderOpen, detected,
}: ToolbarProps) {
  const isLibrary = activeView.startsWith("library");
  const rbLib = detected.find(d => d.type === "rekordbox");
  const srLib = detected.find(d => d.type === "serato");

  return (
    <div className="toolbar" role="toolbar">

      {/* Left — search or view title */}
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

      {/* Library counts — styled chips */}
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

      {/* ⌘K */}
      <button
        className="toolbar-btn toolbar-cmd-btn"
        onClick={onCommanderOpen}
        title="Command palette (⌘K)"
        aria-label="Command palette"
      >
        <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden>
          <path d="M4.5 1.5C3 1.5 1.5 3 1.5 4.5C1.5 6 3 7.5 4.5 7.5L4.5 4.5L7.5 4.5"
            stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M8.5 11.5C10 11.5 11.5 10 11.5 8.5C11.5 7 10 5.5 8.5 5.5L8.5 8.5L5.5 8.5"
            stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
        <span className="toolbar-cmd-hint">⌘K</span>
      </button>

      {/* Publish */}
      <button className="toolbar-btn" title="Publish to rekordbox">
        <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden>
          <path d="M6.5 1L6.5 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
          <path d="M3.5 4L6.5 1L9.5 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M2 11L11 11" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
        </svg>
        Publish
      </button>

      {/* Job queue */}
      <button
        className="toolbar-btn toolbar-btn-icon"
        onClick={onJobQueueToggle}
        title="Job queue"
        aria-label="Job queue"
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
          <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.4"/>
          <path d="M7 4L7 7L9 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
        {jobCount > 0 && <span className="toolbar-btn-dot"/>}
      </button>

    </div>
  );
}
