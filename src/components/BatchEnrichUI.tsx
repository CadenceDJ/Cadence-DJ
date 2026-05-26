/**
 * BatchEnrichUI — self-contained batch enrichment flow.
 * Extracted from HealthPanel to reduce monolith size.
 *
 * State machine: idle → enriching → reviewing → applying → done
 * Handles: progress events, per-field toggles, apply/skip/apply-all, derivative warnings.
 */
import { useState, useCallback, useMemo, useRef, useEffect, forwardRef, useImperativeHandle } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useTaskCenterAPI } from "../lib/TaskCenterContext";
import { ActivityRunningBanner } from "./ActivityRunningBanner";
import {
  analyzeTrack, applyEnrichmentActivity, delay,
  primeLibraryCache, clearLibraryCache, batchEnrichTracks, getLibraryTracks,
  bucketEnrichResults, hasDerivativeFlag,
} from "../lib/enrichment";
import type { AnalysisResult, DiffField } from "../lib/enrichment";

type ReviewFilter = "all" | "derivative";

interface ProviderStatus {
  musicbrainz: boolean;
  beatport: boolean;
  discogs: boolean;
  acoustid: boolean;
}

// ── Types ─────────────────────────────────────────────────────

interface HealthTrack {
  title: string; artist: string; genre: string; bpm: string; key: string;
  bitrate: number | null; filePath: string; source: string;
  missingFields: string[]; playCount?: number | null;
  dateAdded?: string | null; cleanedTitle?: string | null;
}

type EnrichPhase = "idle" | "enriching" | "reviewing" | "applying" | "done";

interface EnrichTrackResult {
  track: HealthTrack;
  analysis: AnalysisResult | null;
  error: string | null;
  fieldFlags: Record<string, boolean>;
  applied: boolean;
  skipped: boolean;
}

interface Props {
  tracks: HealthTrack[];
  selectedPaths: Set<string>;
  toast: { success: (t: string, d?: string) => void; error: (t: string, d?: string) => void; info: (t: string, d?: string) => void };
  onDismiss?: () => void;
  onSearchInStores?: (track: { title: string; artist: string; filePath: string }) => void;
  onTracksEnriched?: (filePaths: string[]) => void;
  /** F-2 Layer 3A — fires once when a scan completes and results reach the reviewing phase. */
  onScanCompleted?: () => void;
  /** F-2 Layer 3A — suppress the "Select tracks below" idle hint when the parent renders its own primary CTA. */
  hideIdleHint?: boolean;
}

/** F-2 Layer 3A — imperative handle allowing the parent to start a scan over an arbitrary path set. */
export interface BatchEnrichHandle {
  scanTracks: (filePaths: Set<string>) => void;
}

// ── Constants ─────────────────────────────────────────────────

const FIELD_LABELS: Record<string, string> = {
  title: "Title", artist: "Artist", album: "Album", genre: "Genre",
  year: "Year", label: "Label", bpm: "BPM", key: "Key",
};

// ── Component ─────────────────────────────────────────────────

const BatchEnrichUI = forwardRef<BatchEnrichHandle, Props>(function BatchEnrichUI(
  { tracks, selectedPaths, toast, onDismiss, onSearchInStores, onTracksEnriched, onScanCompleted, hideIdleHint },
  ref,
) {
  const [enrichPhase, setEnrichPhase] = useState<EnrichPhase>("idle");
  const [enrichResults, setEnrichResults] = useState<EnrichTrackResult[]>([]);
  const [enrichIndex, setEnrichIndex] = useState(0);
  const [enrichTotal, setEnrichTotal] = useState(0);
  const [enrichCurrentTrack, setEnrichCurrentTrack] = useState("");
  const [enrichStatus, setEnrichStatus] = useState("");
  const [enrichCancelling, setEnrichCancelling] = useState(false);
  const enrichCancelRef = useRef(false);
  const enrichUnlistenRef = useRef<(() => void) | null>(null);

  // ── Provider availability ──────────────────────────────────
  const [providers, setProviders] = useState<ProviderStatus | null>(null);
  const [authLimited, setAuthLimited] = useState(false);
  useEffect(() => {
    invoke<ProviderStatus>("get_enrichment_provider_status").then(setProviders).catch(() => {});
  }, []);

  // ── Confirmation gate for batch apply actions ──────────────
  const [confirmAction, setConfirmAction] = useState<{
    type: "apply-all" | "accept-high";
    trackCount: number;
    fieldCount: number;
  } | null>(null);

  // ── Review-phase filter (F-2 Layer 2) ──────────────────────
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>("all");

  // ── Activity Center integration ─────────────────────────────
  const activity = useTaskCenterAPI();
  const taskIdRef = useRef<string | null>(null);

  // ── Start batch enrichment ──────────────────────────────────

  const startBatchEnrich = useCallback(async (overridePaths?: Set<string>) => {
    const activePaths = overridePaths ?? selectedPaths;
    const selectedTracks = tracks.filter(t => activePaths.has(t.filePath));
    if (selectedTracks.length === 0) return;

    taskIdRef.current = activity.addTask("enrich", `Enriching ${selectedTracks.length} tracks`);
    enrichCancelRef.current = false;
    setEnrichCancelling(false);
    setEnrichPhase("enriching");
    setEnrichResults([]);
    setEnrichIndex(0);
    setEnrichTotal(selectedTracks.length);

    await primeLibraryCache();

    try {
      const libraryTracks = await getLibraryTracks();
      const normP = (p: string) => p.replace(/\\/g, "/").toLowerCase();
      const libByPath = new Map(libraryTracks.map(lt => [normP(lt.file_path), lt]));

      const batchInputs = selectedTracks.map(t => {
        const lib = libByPath.get(normP(t.filePath));
        return {
          title: t.cleanedTitle || t.title.trim(),
          artist: t.artist.trim(),
          filePath: t.filePath,
          source: t.source,
          existing: {
            title: t.title || null, artist: t.artist || null,
            bpm: t.bpm || null, key: t.key || null, genre: t.genre || null,
            label: (lib?.label as string) || null, year: (lib?.year as string) || null,
            album: (lib?.album as string) || null, isrc: (lib?.isrc as string) || null,
          },
        };
      });

      setEnrichCurrentTrack(`Batch enriching ${selectedTracks.length} tracks…`);
      setEnrichStatus("");

      const unlisten = await listen<{ current: number; total: number; track_title: string; status: string }>(
        "batch-enrich-progress",
        (event) => {
          setEnrichIndex(event.payload.current);
          setEnrichTotal(event.payload.total);
          setEnrichCurrentTrack(event.payload.track_title);
          setEnrichStatus(event.payload.status);
        },
      );
      enrichUnlistenRef.current = unlisten;

      try {
        const { results: batchResults, error: batchError, cancelled: wasCancelled } = await batchEnrichTracks(batchInputs);

        if (wasCancelled) {
          const processed = batchResults.length;
          if (taskIdRef.current) {
            activity.markCancelled(taskIdRef.current, `Cancelled — ${processed} of ${selectedTracks.length} processed`);
            taskIdRef.current = null;
          }
          setEnrichCancelling(false);
          setEnrichPhase("idle");
          setEnrichResults([]);
          setEnrichIndex(0);
          setEnrichTotal(0);
          setEnrichStatus("");
          return;
        }

        if (!batchError && batchResults.length === selectedTracks.length) {
          // Build initial results from batch
          const results: EnrichTrackResult[] = selectedTracks.map((t, i) => {
            const { analysis, error } = batchResults[i];
            const fieldFlags: Record<string, boolean> = {};
            if (analysis) analysis.diff.forEach(d => { fieldFlags[d.field] = d.apply; });
            if (import.meta.env.DEV && analysis?.best_match) {
              console.log(`[enrich] BATCH: "${t.title}" → "${analysis.best_match.title}" score=${analysis.best_score}% provider=${analysis.best_match.source}`);
            }
            return { track: t, analysis, error, fieldFlags, applied: false, skipped: false };
          });

          // For tracks with no match from batch providers, try per-track website API as fallback
          const noMatchIndices = results
            .map((r, i) => (!r.analysis?.best_match && !r.error) ? i : -1)
            .filter(i => i >= 0);

          if (import.meta.env.DEV && noMatchIndices.length > 0) {
            console.log(`[enrich] ${noMatchIndices.length} tracks had no batch match — trying website API fallback`);
          }

          if (noMatchIndices.length > 0 && noMatchIndices.length < selectedTracks.length) {
            setEnrichStatus("Trying additional providers for unmatched tracks…");
            let authFailed = false;
            for (const idx of noMatchIndices) {
              if (enrichCancelRef.current || authFailed) break;
              const t = selectedTracks[idx];
              const title = t.cleanedTitle || t.title.trim();
              const artist = t.artist.trim();
              if (!title && !artist) continue;
              const { analysis, error } = await analyzeTrack(title, artist, t.filePath);
              if (error === "Sign in to use metadata lookup") { authFailed = true; setAuthLimited(true); break; }
              if (analysis) {
                if (import.meta.env.DEV) {
                  console.log(`[enrich] FALLBACK: "${t.title}" → "${analysis.best_match?.title}" score=${analysis.best_score}% provider=${analysis.best_match?.source}`);
                }
                const fieldFlags: Record<string, boolean> = {};
                analysis.diff.forEach(d => { fieldFlags[d.field] = d.apply; });
                results[idx] = { track: t, analysis, error, fieldFlags, applied: false, skipped: false };
              } else if (import.meta.env.DEV) {
                console.log(`[enrich] FALLBACK: "${t.title}" → no reliable match (filtered or empty)`);
              }
              if (noMatchIndices.indexOf(idx) < noMatchIndices.length - 1) await delay(500);
            }
          }

          setEnrichIndex(selectedTracks.length);
          setEnrichStatus("");
          setEnrichResults(results);
          setEnrichPhase("reviewing");
          const matchCount = results.filter(r => r.analysis?.best_match).length;
          const errorCount = results.filter(r => r.error).length;
          if (taskIdRef.current) {
            if (errorCount > 0 && matchCount === 0) {
              activity.markFailed(taskIdRef.current, `${errorCount} of ${results.length} failed`);
            } else if (matchCount > 0) {
              const detail = errorCount > 0
                ? `Review ${matchCount} matches · ${errorCount} failed`
                : `Review ${matchCount} matches`;
              activity.markNeedsReview(taskIdRef.current, detail, "health-missing-tags", matchCount);
            } else {
              activity.markCompleted(taskIdRef.current);
            }
          }
          onScanCompleted?.();
          return;
        }
      } finally {
        unlisten();
        enrichUnlistenRef.current = null;
      }

      // Fallback: per-track API enrichment
      const results: EnrichTrackResult[] = [];
      for (let i = 0; i < selectedTracks.length; i++) {
        if (enrichCancelRef.current) break;
        const t = selectedTracks[i];
        setEnrichIndex(i + 1);
        setEnrichCurrentTrack(t.cleanedTitle || t.title || t.filePath.split("/").pop() || "Unknown");

        const title = t.cleanedTitle || t.title.trim();
        const artist = t.artist.trim();
        const { analysis, error } = await analyzeTrack(title, artist, t.filePath);

        const fieldFlags: Record<string, boolean> = {};
        if (analysis) analysis.diff.forEach(d => { fieldFlags[d.field] = d.apply; });
        results.push({ track: t, analysis, error, fieldFlags, applied: false, skipped: false });

        if (i < selectedTracks.length - 1) await delay(500);
      }

      setEnrichResults(results);
      setEnrichPhase("reviewing");
      const matchCount = results.filter(r => r.analysis?.best_match).length;
      const errorCount = results.filter(r => r.error).length;
      if (taskIdRef.current) {
        if (errorCount > 0 && matchCount === 0) {
          activity.markFailed(taskIdRef.current, `${errorCount} of ${results.length} failed`);
        } else if (matchCount > 0) {
          const detail = errorCount > 0
            ? `Review ${matchCount} matches · ${errorCount} failed`
            : `Review ${matchCount} matches`;
          activity.markNeedsReview(taskIdRef.current, detail, "health-missing-tags", matchCount);
        } else {
          activity.markCompleted(taskIdRef.current);
        }
      }
      onScanCompleted?.();
    } catch (err) {
      toast.error("Enrichment failed", err instanceof Error ? err.message : String(err));
      if (taskIdRef.current) activity.markFailed(taskIdRef.current, err instanceof Error ? err.message : String(err));
      if (enrichUnlistenRef.current) { enrichUnlistenRef.current(); enrichUnlistenRef.current = null; }
      setEnrichCancelling(false);
      setEnrichPhase("idle");
      setEnrichStatus("");
    } finally {
      clearLibraryCache();
    }
  }, [tracks, selectedPaths, toast, activity, onScanCompleted]);

  // F-2 Layer 3A — imperative scan entry point for the parent. Accepts an
  // arbitrary path set so the parent can drive a full-library scan without
  // touching the controlled selectedPaths used for review rendering.
  useImperativeHandle(ref, () => ({
    scanTracks: (paths: Set<string>) => {
      if (enrichPhase === "idle") startBatchEnrich(paths);
    },
  }), [enrichPhase, startBatchEnrich]);

  // ── Handlers ────────────────────────────────────────────────

  const handleFieldToggle = useCallback((resultIdx: number, field: string, checked: boolean) => {
    setEnrichResults(prev => {
      const next = [...prev];
      next[resultIdx] = { ...next[resultIdx], fieldFlags: { ...next[resultIdx].fieldFlags, [field]: checked } };
      return next;
    });
  }, []);

  const handleApplySingle = useCallback(async (resultIdx: number) => {
    const item = enrichResults[resultIdx];
    if (!item?.analysis?.track_file_path) return;

    const payload: Record<string, string | number> = {};
    item.analysis.diff.forEach(d => {
      if (item.fieldFlags[d.field] && d.suggested !== null) payload[d.field] = d.suggested;
    });
    if (!Object.keys(payload).length) return;

    const trackLabel = item.track.cleanedTitle || item.track.title || item.analysis.track_file_path.split("/").pop() || item.analysis.track_file_path;
    const { error } = await applyEnrichmentActivity(
      item.analysis.track_file_path, payload, item.analysis.track_source, activity, trackLabel,
    );

    setEnrichResults(prev => {
      const next = [...prev];
      next[resultIdx] = { ...next[resultIdx], applied: !error, error: error ?? null };
      return next;
    });

    if (!error) {
      toast.success("Tags updated", item.track.cleanedTitle || item.track.title);
      onTracksEnriched?.([item.track.filePath]);
    }
    else toast.error("Failed to update", error);
  }, [enrichResults, toast, activity]);

  const handleSkipSingle = useCallback((resultIdx: number) => {
    setEnrichResults(prev => {
      const next = [...prev];
      next[resultIdx] = { ...next[resultIdx], skipped: true };
      return next;
    });
  }, []);

  // Gate: count what "Apply All" would touch before confirming
  const requestApplyAll = useCallback(() => {
    let trackCount = 0;
    let fieldCount = 0;
    for (const item of enrichResults) {
      if (item.applied || item.skipped || !item.analysis?.track_file_path) continue;
      const changed = item.analysis.diff.filter(d => d.changed && item.fieldFlags[d.field]);
      if (changed.length > 0) { trackCount++; fieldCount += changed.length; }
    }
    if (trackCount === 0) return;
    setConfirmAction({ type: "apply-all", trackCount, fieldCount });
  }, [enrichResults]);

  const handleApplyAll = useCallback(async () => {
    setConfirmAction(null);
    setEnrichPhase("applying");
    const appliedPaths: string[] = [];
    for (let i = 0; i < enrichResults.length; i++) {
      const item = enrichResults[i];
      if (item.applied || item.skipped || !item.analysis?.track_file_path) continue;
      const hasChanged = item.analysis.diff.some(d => d.changed && item.fieldFlags[d.field]);
      if (!hasChanged) continue;

      const payload: Record<string, string | number> = {};
      item.analysis.diff.forEach(d => {
        if (item.fieldFlags[d.field] && d.suggested !== null) payload[d.field] = d.suggested;
      });
      if (!Object.keys(payload).length) continue;

      const trackLabel = item.track.cleanedTitle || item.track.title || item.analysis.track_file_path.split("/").pop() || item.analysis.track_file_path;
      const { error } = await applyEnrichmentActivity(
        item.analysis.track_file_path, payload, item.analysis.track_source, activity, trackLabel,
      );
      setEnrichResults(prev => {
        const next = [...prev];
        next[i] = { ...next[i], applied: !error, error: error ?? null };
        return next;
      });
      if (!error) appliedPaths.push(item.track.filePath);

      if (i < enrichResults.length - 1) await delay(200);
    }
    if (appliedPaths.length > 0) onTracksEnriched?.(appliedPaths);
    setEnrichPhase("done");
  }, [enrichResults, onTracksEnriched, activity]);

  const handleCancelRequest = useCallback(() => {
    enrichCancelRef.current = true;
    setEnrichCancelling(true);
    if (taskIdRef.current) {
      activity.updateTask(taskIdRef.current, { detail: "Cancelling…" });
    }
    // If cancel_operation fails the backend keeps running — log so the
    // stuck-cancel symptom (Activity says "Cancelling…" forever) has a
    // trail engineers can find instead of a silent no-op.
    invoke("cancel_operation")
      .catch(e => { if (import.meta.env.DEV) console.warn("[enrich] cancel_operation:", e); });
  }, [activity]);

  const handleDismiss = useCallback(() => {
    enrichCancelRef.current = true;
    setEnrichCancelling(false);
    if (enrichUnlistenRef.current) { enrichUnlistenRef.current(); enrichUnlistenRef.current = null; }
    setEnrichPhase("idle");
    setEnrichResults([]);
    setEnrichIndex(0);
    setEnrichTotal(0);
    setEnrichStatus("");
    onDismiss?.();
  }, [onDismiss, activity]);

  const enrichSummary = useMemo(() => {
    const applied = enrichResults.filter(r => r.applied).length;
    const skipped = enrichResults.filter(r => r.skipped).length;
    const noMatch = enrichResults.filter(r => !r.analysis?.best_match && !r.error).length;
    const errored = enrichResults.filter(r => r.error && !r.applied).length;
    return { applied, skipped, noMatch, errored };
  }, [enrichResults]);

  // High-confidence auto-accept: >=80% score, no derivative, not already actioned
  const highConfidenceItems = useMemo(() =>
    enrichResults.filter(r =>
      !r.applied && !r.skipped && r.analysis?.best_match &&
      r.analysis.best_score >= 80 &&
      !r.analysis.diff.some(d => d.is_derivative_match)
    ),
    [enrichResults],
  );

  // Review-phase buckets (F-2 Layer 2) — high / review / derivative counts
  const buckets = useMemo(() => bucketEnrichResults(enrichResults), [enrichResults]);

  // Actionable edit/remix/VIP items — drives the "Review N edits & remixes" button
  const derivativeItems = useMemo(() =>
    enrichResults.filter(r => !r.applied && !r.skipped && hasDerivativeFlag(r)),
    [enrichResults],
  );

  // Filter applied to rendered review cards. Keeps original index so
  // handleFieldToggle / handleApplySingle / handleSkipSingle still target enrichResults correctly.
  const visibleCards = useMemo(() => {
    const entries = enrichResults.map((r, i) => ({ r, i }));
    if (reviewFilter === "derivative") return entries.filter(({ r }) => hasDerivativeFlag(r));
    return entries;
  }, [enrichResults, reviewFilter]);

  // Reset filter whenever a fresh enrichment run populates results.
  useEffect(() => {
    if (enrichPhase === "reviewing" && reviewFilter === "derivative" && derivativeItems.length === 0) {
      setReviewFilter("all");
    }
  }, [enrichPhase, reviewFilter, derivativeItems.length]);

  // Gate: count what "Accept High-Confidence" would touch
  const requestAcceptHighConfidence = useCallback(() => {
    let fieldCount = 0;
    for (const item of highConfidenceItems) {
      const changed = item.analysis?.diff.filter(d => d.changed && item.fieldFlags[d.field]) ?? [];
      fieldCount += changed.length;
    }
    if (highConfidenceItems.length === 0) return;
    setConfirmAction({ type: "accept-high", trackCount: highConfidenceItems.length, fieldCount });
  }, [highConfidenceItems]);

  const handleAcceptHighConfidence = useCallback(async () => {
    if (highConfidenceItems.length === 0) return;
    setConfirmAction(null);
    setEnrichPhase("applying");
    const appliedPaths: string[] = [];
    for (const item of highConfidenceItems) {
      if (!item.analysis?.track_file_path) continue;
      const payload: Record<string, string | number> = {};
      item.analysis.diff.forEach(d => {
        if (item.fieldFlags[d.field] && d.suggested !== null) payload[d.field] = d.suggested;
      });
      if (!Object.keys(payload).length) continue;

      const idx = enrichResults.indexOf(item);
      const trackLabel = item.track.cleanedTitle || item.track.title || item.analysis.track_file_path.split("/").pop() || item.analysis.track_file_path;
      const { error } = await applyEnrichmentActivity(
        item.analysis.track_file_path, payload, item.analysis.track_source, activity, trackLabel,
      );
      setEnrichResults(prev => {
        const next = [...prev];
        if (idx >= 0) next[idx] = { ...next[idx], applied: !error, error: error ?? null };
        return next;
      });
      if (!error) appliedPaths.push(item.track.filePath);

      if (highConfidenceItems.indexOf(item) < highConfidenceItems.length - 1) await delay(200);
    }
    if (appliedPaths.length > 0) onTracksEnriched?.(appliedPaths);
    setEnrichPhase("reviewing"); // Return to reviewing so user can handle remaining low-confidence items
  }, [highConfidenceItems, enrichResults, onTracksEnriched, activity]);

  // ── Public trigger (exposed via the button) ─────────────────

  if (enrichPhase === "idle") {
    const activeCount = providers ? [providers.musicbrainz, providers.beatport, providers.discogs, providers.acoustid].filter(Boolean).length : 0;
    if (selectedPaths.size === 0) {
      // F-2 Layer 3A — parent may render its own cold-state CTA (Find matches).
      // In that case, suppress this secondary hint so the primary action reads clean.
      if (hideIdleHint) return null;
      return (
        <div className="hp-enrich-idle hp-enrich-idle--empty">
          <span className="hp-enrich-idle-hint">Select tracks using the checkboxes below to enrich metadata</span>
          {providers && (
            <div className="hp-enrich-providers">
              <span className={`hp-enrich-prov${providers.musicbrainz ? " active" : ""}`} title="MusicBrainz — always available">MB</span>
              <span className={`hp-enrich-prov${providers.beatport ? " active" : ""}`} title={providers.beatport ? "Beatport — connected" : "Beatport — connect in Stores"}>BP</span>
              <span className={`hp-enrich-prov${providers.discogs ? " active" : ""}`} title={providers.discogs ? "Discogs — connected" : "Discogs — add credentials in Settings"}>DC</span>
              <span className={`hp-enrich-prov${providers.acoustid ? " active" : ""}`} title={providers.acoustid ? "AcoustID — API key configured" : "AcoustID — no API key (fingerprint matching unavailable)"}>AID</span>
              {activeCount <= 1 && <span className="hp-enrich-prov-hint">Connect more providers for better results</span>}
            </div>
          )}
        </div>
      );
    }
    return (
      <div className="hp-enrich-idle">
        <button className="hp-drill-btn hp-drill-btn-enrich" onClick={() => { startBatchEnrich(); }}>
          ✦ Enrich Selected ({selectedPaths.size})
        </button>
        {providers && (
          <div className="hp-enrich-providers">
            <span className={`hp-enrich-prov${providers.musicbrainz ? " active" : ""}`} title="MusicBrainz — always available">MB</span>
            <span className={`hp-enrich-prov${providers.beatport ? " active" : ""}`} title={providers.beatport ? "Beatport — connected" : "Beatport — connect in Stores"}>BP</span>
            <span className={`hp-enrich-prov${providers.discogs ? " active" : ""}`} title={providers.discogs ? "Discogs — connected" : "Discogs — add credentials in Settings"}>DC</span>
            <span className={`hp-enrich-prov${providers.acoustid ? " active" : ""}`} title={providers.acoustid ? "AcoustID — API key configured" : "AcoustID — no API key (fingerprint matching unavailable)"}>AID</span>
            {activeCount <= 1 && <span className="hp-enrich-prov-hint">Connect more providers for better results</span>}
          </div>
        )}
      </div>
    );
  }

  // ── Progress UI ─────────────────────────────────────────────

  if (enrichPhase === "enriching") {
    return (
      <div className="hp-enrich-progress">
        <ActivityRunningBanner />
        <div className="hp-enrich-progress-bar">
          <div className="hp-enrich-progress-fill" style={{ width: `${enrichTotal > 0 ? (enrichIndex / enrichTotal) * 100 : 0}%` }} />
        </div>
        <div className="hp-enrich-progress-text">
          {enrichStatus === "analyzing" ? "Analyzing" : enrichStatus === "matched" ? "Matched" : enrichStatus === "no_match" ? "No match" : enrichStatus === "error" ? "Error" : "Processing"}{" "}
          {enrichIndex} of {enrichTotal}
          <span className="hp-enrich-progress-track">{enrichCurrentTrack}</span>
          {enrichStatus && enrichStatus !== "analyzing" && (
            <span className={`hp-enrich-progress-status hp-enrich-status-${enrichStatus}`}>
              {enrichStatus === "matched" ? "✓" : enrichStatus === "no_match" ? "—" : enrichStatus === "error" ? "✗" : ""}
            </span>
          )}
        </div>
        <button
          className="hp-drill-btn hp-drill-btn-secondary hp-enrich-cancel-btn"
          onClick={enrichCancelling ? undefined : handleCancelRequest}
          disabled={enrichCancelling}
        >
          {enrichCancelling ? "Cancelling…" : "Cancel"}
        </button>
      </div>
    );
  }

  // ── Review / Applying / Done UI ─────────────────────────────

  return (
    <div className="hp-enrich-review">
      <div className="hp-enrich-review-header">
        <span className="hp-enrich-review-title">
          {enrichPhase === "done" ? "Enrichment Complete" : enrichPhase === "applying" ? "Applying changes…" : "Review Suggestions"}
        </span>
        {enrichPhase === "reviewing" && reviewFilter !== "derivative" && highConfidenceItems.length > 0 && (
          <button className="hp-drill-btn hp-drill-btn-primary" onClick={requestAcceptHighConfidence}>
            Accept {highConfidenceItems.length} safe match{highConfidenceItems.length !== 1 ? "es" : ""}
          </button>
        )}
        {enrichPhase === "reviewing" && reviewFilter !== "derivative" && derivativeItems.length > 0 && (
          <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => setReviewFilter("derivative")}>
            Review {derivativeItems.length} {derivativeItems.length === 1 ? "edit or remix" : "edits & remixes"}
          </button>
        )}
        {enrichPhase === "reviewing" && reviewFilter === "derivative" && (
          <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => setReviewFilter("all")}>
            Show All
          </button>
        )}
        {enrichPhase === "reviewing" && reviewFilter !== "derivative" && enrichResults.some(r => r.analysis?.best_match && !r.applied && !r.skipped) && (
          <button className="hp-drill-btn hp-drill-btn-enrich" onClick={requestApplyAll}>
            Apply All Remaining
          </button>
        )}
        <button className="hp-drill-btn hp-drill-btn-secondary" onClick={handleDismiss}>
          {enrichPhase === "done" ? "Dismiss" : "Cancel"}
        </button>
      </div>

      {/* Tri-state buckets — F-2 Layer 2 commit-moment trust surface */}
      {enrichPhase === "reviewing" && (buckets.high + buckets.review + buckets.derivative) > 0 && (
        <div className="hp-enrich-buckets" role="group" aria-label="Filter by match quality">
          <button
            type="button"
            className={`hp-enrich-bucket hp-enrich-bucket--high${reviewFilter === "all" ? " hp-enrich-bucket--active" : ""}`}
            onClick={() => setReviewFilter("all")}
            aria-pressed={reviewFilter === "all"}
            title="Strong match across title, artist, and provider agreement — safe to apply together."
          >
            <span className="hp-enrich-bucket-count">{buckets.high}</span>
            <span className="hp-enrich-bucket-label">likely safe</span>
          </button>
          <button
            type="button"
            className="hp-enrich-bucket hp-enrich-bucket--review"
            onClick={() => setReviewFilter("all")}
            aria-disabled={true}
            title="Less certain match — check each before applying."
          >
            <span className="hp-enrich-bucket-count">{buckets.review}</span>
            <span className="hp-enrich-bucket-label">worth a check</span>
          </button>
          <button
            type="button"
            className={`hp-enrich-bucket hp-enrich-bucket--derivative${reviewFilter === "derivative" ? " hp-enrich-bucket--active" : ""}`}
            onClick={() => {
              if (buckets.derivative === 0) return;
              setReviewFilter(reviewFilter === "derivative" ? "all" : "derivative");
            }}
            aria-pressed={reviewFilter === "derivative"}
            aria-disabled={buckets.derivative === 0}
            title="Looks like an edit, remix, or VIP of another track — apply each one yourself so you don't overwrite the original's title or artist."
          >
            <span className="hp-enrich-bucket-count">{buckets.derivative}</span>
            <span className="hp-enrich-bucket-label">edits &amp; remixes</span>
          </button>
        </div>
      )}

      {/* Manual-only framing when filter is on edits & remixes */}
      {enrichPhase === "reviewing" && reviewFilter === "derivative" && (
        <div className="hp-enrich-filter-banner">
          Looks like edits, remixes, or VIPs of other tracks. Apply each one yourself — a bulk apply here can write the right name onto the wrong version.
        </div>
      )}

      {/* Auth-limited banner — shown when API fallback was blocked */}
      {authLimited && enrichSummary.noMatch > 0 && (enrichPhase === "reviewing" || enrichPhase === "done") && (
        <div className="hp-enrich-auth-hint">
          {enrichSummary.noMatch} track{enrichSummary.noMatch !== 1 ? "s" : ""} had no match.
          Sign in to unlock additional metadata providers.
        </div>
      )}

      {enrichPhase === "done" && (
        <div className="hp-enrich-summary">
          {enrichSummary.applied > 0 && <span className="hp-enrich-summary-stat hp-enrich-stat-applied">Applied {enrichSummary.applied}</span>}
          {enrichSummary.skipped > 0 && <span className="hp-enrich-summary-stat hp-enrich-stat-skipped">Skipped {enrichSummary.skipped}</span>}
          {enrichSummary.noMatch > 0 && <span className="hp-enrich-summary-stat hp-enrich-stat-nomatch">No match {enrichSummary.noMatch}</span>}
          {enrichSummary.errored > 0 && <span className="hp-enrich-summary-stat hp-enrich-stat-error">Errors {enrichSummary.errored}</span>}
        </div>
      )}

      {/* ── Confirmation gate ── */}
      {confirmAction && (
        <div className="hp-enrich-confirm">
          <div className="hp-enrich-confirm-icon">⚠</div>
          <div className="hp-enrich-confirm-title">Confirm tag update</div>
          <div className="hp-enrich-confirm-body">
            This will write to <strong>{confirmAction.trackCount} track{confirmAction.trackCount !== 1 ? "s" : ""}</strong>,
            changing <strong>{confirmAction.fieldCount} field{confirmAction.fieldCount !== 1 ? "s" : ""}</strong> total.
          </div>
          <div className="hp-enrich-confirm-detail">
            Changes are written to file tags, rekordbox, and Serato where applicable. This cannot be undone automatically.
          </div>
          <div className="hp-enrich-preservation">
            <strong>Your cue points, memory cues, and beatgrids</strong> are preserved.
          </div>
          <div className="hp-enrich-confirm-actions">
            <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => setConfirmAction(null)}>
              Go Back
            </button>
            <button className="hp-drill-btn hp-drill-btn-primary hp-enrich-confirm-apply"
              onClick={confirmAction.type === "accept-high" ? handleAcceptHighConfidence : handleApplyAll}>
              Apply to {confirmAction.trackCount} track{confirmAction.trackCount !== 1 ? "s" : ""}
            </button>
          </div>
        </div>
      )}

      <div className="hp-enrich-cards">
        {visibleCards.map(({ r, i: idx }) => {
          const changedFields = r.analysis?.diff.filter(d => d.changed) ?? [];
          const trackName = r.track.cleanedTitle || r.track.title || r.track.filePath.split("/").pop() || "Unknown";
          const isActionable = !r.applied && !r.skipped && changedFields.length > 0;
          const titleWasCleaned = !!r.track.cleanedTitle && !!r.track.title && r.track.cleanedTitle !== r.track.title;
          return (
            <div key={r.track.filePath} className={`hp-enrich-card${r.applied ? " hp-enrich-card-applied" : ""}${r.skipped ? " hp-enrich-card-skipped" : ""}`}>
              <div className="hp-enrich-card-head">
                {r.analysis?.best_match?.artwork_url && (
                  <img className="hp-enrich-card-art" src={r.analysis.best_match.artwork_url} alt="" loading="lazy" />
                )}
                <span className="hp-enrich-card-name" title={trackName}>{trackName}</span>
                {titleWasCleaned && (
                  <span
                    className="hp-enrich-title-diff"
                    title={`Looked up using: ${r.track.cleanedTitle}\nFile title: ${r.track.title}`}
                  >
                    from file: {r.track.title}
                  </span>
                )}
                <span className="hp-enrich-card-artist">{r.track.artist}</span>
                {r.analysis?.best_match && (
                  <span
                    className={`hp-enrich-card-score ${r.analysis.best_score >= 80 ? "high" : r.analysis.best_score >= 65 ? "mid" : "low"}`}
                    title={`Match confidence: ${r.analysis.best_score}%\nBased on title similarity, artist match, and provider agreement.\n${r.analysis.best_score >= 80 ? "High confidence — likely correct." : r.analysis.best_score >= 50 ? "Medium confidence — review before applying." : "Low confidence — may be a different track or version."}`}
                  >
                    {r.analysis.best_score}%
                  </span>
                )}
                {r.applied && <span className="hp-enrich-card-badge hp-enrich-badge-applied">Applied</span>}
                {r.skipped && <span className="hp-enrich-card-badge hp-enrich-badge-skipped">Skipped</span>}
              </div>

              {changedFields.some(d => (d as DiffField).is_derivative_match) && !r.applied && (
                <div className="hp-enrich-card-derivative">
                  ⚠ Looks like an edit, remix, or VIP of another track. Treat this as a hint — apply only if you're sure.
                </div>
              )}

              {r.error && !r.applied && (
                <div className="hp-enrich-card-error">{r.error}</div>
              )}

              {!r.analysis?.best_match && !r.error && (
                <div className="hp-enrich-card-nomatch">
                  No match found
                  <div className="hp-enrich-nomatch-hint">This track may need manual tagging.</div>
                  {onSearchInStores && (
                    <button className="hp-enrich-nomatch-link" onClick={() => onSearchInStores({
                      title: r.track.cleanedTitle || r.track.title,
                      artist: r.track.artist,
                      filePath: r.track.filePath,
                    })}>
                      Search in Music Stores →
                    </button>
                  )}
                </div>
              )}

              {changedFields.length > 0 && (
                <div className="hp-enrich-card-fields">
                  {changedFields.map(d => {
                    const isEmpty = d.current === null || d.current === "" || d.current === "—";
                    const confClass = d.confidence >= 80 ? "high" : d.confidence >= 50 ? "mid" : "low";
                    return (
                      <div key={d.field} className={`hp-enrich-field-row${isEmpty ? " hp-enrich-field-fill" : " hp-enrich-field-replace"}`}>
                        {isActionable && (
                          <label className="hp-enrich-field-check">
                            <input type="checkbox" checked={!!r.fieldFlags[d.field]}
                              onChange={e => handleFieldToggle(idx, d.field, e.target.checked)} />
                          </label>
                        )}
                        <span className="hp-enrich-field-name">{FIELD_LABELS[d.field] || d.field}</span>
                        <span className={`hp-enrich-field-current${!isEmpty ? " hp-enrich-field-overwrite" : ""}`}>
                          {isEmpty ? <em>empty</em> : String(d.current)}
                        </span>
                        <span className="hp-enrich-field-arrow">→</span>
                        <span className={`hp-enrich-field-suggested${isEmpty ? " hp-enrich-field-new" : ""}`}>{String(d.suggested)}</span>
                        <span className={`hp-enrich-field-confidence hp-enrich-conf-${confClass}`}
                          title={`${d.confidence}% — ${d.confidence >= 80 ? "high confidence" : d.confidence >= 50 ? "review recommended" : "low confidence, verify manually"}`}
                        >{d.confidence}%</span>
                      </div>
                    );
                  })}
                </div>
              )}

              {isActionable && enrichPhase === "reviewing" && (
                <div className="hp-enrich-card-actions">
                  <button className="hp-drill-btn hp-drill-btn-primary hp-enrich-card-apply" onClick={() => handleApplySingle(idx)}>
                    Apply
                  </button>
                  <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => handleSkipSingle(idx)}>
                    Skip
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
});

export default BatchEnrichUI;
