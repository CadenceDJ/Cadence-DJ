/**
 * LibraryCoherenceChip — S-5b ambient sync-coherence signal.
 *
 * Renders a compact chip near the Task Center showing how long ago the
 * user's libraries were last cleanly synced. Click navigates to the
 * Sync panel. State source is localStorage (key `cadence_last_clean_sync_at`,
 * written from SyncPanel's clean-success branch).
 *
 * Refresh strategy:
 *   - On mount: read once.
 *   - Every 60 seconds: re-derive label from the stored timestamp so a
 *     chip showing "Synced 2h ago" rolls forward as time passes without
 *     requiring user action. Pure derivation against the cached
 *     timestamp — no IPC, no fetch.
 *   - storage event: cross-window updates propagate immediately (free
 *     defense-in-depth even though Tauri runs single-window today).
 */
import { useCallback, useEffect, useState } from "react";
import {
  formatSyncAge,
  readStoredSyncTimestamp,
  LAST_CLEAN_SYNC_KEY,
  type SyncCoherenceState,
} from "../lib/syncCoherence";
import "./LibraryCoherenceChip.css";

interface LibraryCoherenceChipProps {
  onClick: () => void;
}

const REFRESH_INTERVAL_MS = 60 * 1000;

function deriveCurrent(): SyncCoherenceState {
  const ts = typeof window === "undefined"
    ? null
    : readStoredSyncTimestamp(window.localStorage);
  return formatSyncAge(ts, Date.now());
}

export default function LibraryCoherenceChip({ onClick }: LibraryCoherenceChipProps) {
  const [state, setState] = useState<SyncCoherenceState>(() => deriveCurrent());

  const refresh = useCallback(() => {
    setState(deriveCurrent());
  }, []);

  // Per-minute label rollover (e.g. "Synced 2h ago" → "Synced 3h ago"
  // without needing user action). Pure derivation — no IPC.
  useEffect(() => {
    const id = window.setInterval(refresh, REFRESH_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [refresh]);

  // Cross-window storage updates. Tauri runs single-window today, but
  // this is free defense-in-depth and ensures correctness if the
  // SyncPanel writeback fires while the chip is mounted in a different
  // hidden tab / preview context.
  useEffect(() => {
    const handler = (e: StorageEvent) => {
      if (e.key === LAST_CLEAN_SYNC_KEY || e.key === null) {
        refresh();
      }
    };
    window.addEventListener("storage", handler);
    return () => window.removeEventListener("storage", handler);
  }, [refresh]);

  // Same-window writeback awareness. SyncPanel's writeback runs in the
  // same window, so listen for our own custom event too. SyncPanel
  // dispatches `cadence:sync-clean` after writing the timestamp.
  useEffect(() => {
    const handler = () => refresh();
    window.addEventListener("cadence:sync-clean", handler);
    return () => window.removeEventListener("cadence:sync-clean", handler);
  }, [refresh]);

  const tooltip = state.urgency === "never"
    ? "Click to open the Sync panel"
    : state.urgency === "stale"
      ? "Libraries haven't been synced in a week — click to open Sync"
      : "Click to open Sync";

  return (
    <button
      type="button"
      className={`lcc-chip lcc-chip--${state.urgency}`}
      onClick={onClick}
      title={tooltip}
      aria-label={`${state.label} · open sync panel`}
    >
      <span className="lcc-icon" aria-hidden="true">
        <svg width="11" height="11" viewBox="0 0 11 11" fill="none">
          <path d="M2 4 L2 3 a1 1 0 0 1 1 -1 L8 2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" fill="none" />
          <path d="M6.5 0.5 L8 2 L6.5 3.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <path d="M9 7 L9 8 a1 1 0 0 1 -1 1 L3 9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" fill="none" />
          <path d="M4.5 10.5 L3 9 L4.5 7.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </svg>
      </span>
      <span className="lcc-label">{state.label}</span>
    </button>
  );
}
