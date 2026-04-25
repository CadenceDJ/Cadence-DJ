/**
 * LibraryBulkActionBar — Library Slice 1.
 *
 * Surfaces multi-select bulk actions as a real bar above the row list,
 * parallel to Health drilldown patterns. Replaces the discoverability
 * gap where Analyze was previously buried in the status bar (line ~2635
 * of LibraryPanel.tsx) and Edit Tags / Copy were available only via
 * right-click. Visible only when at least one row is selected; the host
 * controls visibility via the `selectedCount` prop.
 *
 * Pure presentation — all action handlers are passed in by the host so
 * this component carries no state and no IPC.
 */
import "./LibraryBulkActionBar.css";

interface LibraryBulkActionBarProps {
  selectedCount: number;
  /** Disables the Analyze button while a previous batch analyze task is
   *  still running. The host owns this state because the analyze flow
   *  predates this bar and lives in the panel. */
  analyzing: boolean;
  onAnalyze: () => void;
  onEditTags: () => void;
  onCopy: () => void;
  onClear: () => void;
}

export default function LibraryBulkActionBar({
  selectedCount,
  analyzing,
  onAnalyze,
  onEditTags,
  onCopy,
  onClear,
}: LibraryBulkActionBarProps) {
  if (selectedCount <= 0) return null;
  return (
    <div className="lp-bulk-bar" role="toolbar" aria-label="Bulk actions for selected tracks">
      <span className="lp-bulk-count">
        <span className="lp-bulk-count-num">{selectedCount.toLocaleString()}</span>
        <span className="lp-bulk-count-label">selected</span>
      </span>
      <div className="lp-bulk-actions">
        <button
          type="button"
          className="lp-bulk-btn lp-bulk-btn--primary"
          onClick={onAnalyze}
          disabled={analyzing}
          title="Compute BPM, Key, and Energy for selected tracks"
        >
          {analyzing ? "Analyzing…" : `Analyze (${selectedCount.toLocaleString()})`}
        </button>
        <button
          type="button"
          className="lp-bulk-btn"
          onClick={onEditTags}
          title="Edit tag fields across selected tracks"
        >
          Edit Tags ({selectedCount.toLocaleString()})
        </button>
        <button
          type="button"
          className="lp-bulk-btn"
          onClick={onCopy}
          title="Copy 'Artist — Title' for each selected track to the clipboard"
        >
          Copy ({selectedCount.toLocaleString()})
        </button>
      </div>
      <button
        type="button"
        className="lp-bulk-btn lp-bulk-btn--clear"
        onClick={onClear}
        title="Clear selection"
      >
        Clear
      </button>
    </div>
  );
}
