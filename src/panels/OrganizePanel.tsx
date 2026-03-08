import { useState, useMemo, useRef, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import "./OrganizePanel.css";
import UpgradeGate from "../components/UpgradeGate";

// ── Types ──────────────────────────────────────────────────────────────────

type LibrarySource = "rekordbox" | "serato";
type ConflictResolution = "skip" | "overwrite" | "rename";

interface MoveItem {
  track_id:          number;
  title:             string;
  artist:            string;
  current_path:      string;
  dest_path:         string;
  artist_folder:     string;
  flagged_no_artist: boolean;
  filename:          string;
  current_location:  string;
  has_conflict:      boolean;
  source:            string;
}
interface Preview {
  moves:             MoveItem[];
  total:             number;
  flagged_count:     number;
  conflict_count:    number;
  already_organized: number;
  missing:           number;
  dest_root:         string;
  source:            string;
}
interface OrgResult {
  moved:             number;
  skipped:           number;
  errors:            { path?: string; source?: string; error: string }[];
  flagged_no_artist: number;
  rekordbox_updated: number;
  serato_updated:    number;
  backup_path?:      string;
  xml_export_path?:  string;
}
interface Props {
  onUnknownArtistsFlagged: (count: number) => void;
}

type Filter = "all" | "unknown" | "conflicts" | "desktop" | "downloads" | "other";
type Stage  = "pick" | "loading" | "ready" | "conflicts" | "moving" | "done";

// ── Icons ──────────────────────────────────────────────────────────────────

const ArrowIcon    = () => <svg width="11" height="11" viewBox="0 0 11 11" fill="none"><path d="M1.5 5.5 L9.5 5.5 M6.5 2.5 L9.5 5.5 L6.5 8.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>;
const WarnIcon     = () => <svg width="11" height="11" viewBox="0 0 11 11" fill="none"><path d="M5.5 1 L10 9.5 L1 9.5 Z" stroke="var(--amber)" strokeWidth="1.1" fill="none" strokeLinejoin="round"/><path d="M5.5 4.5 L5.5 7 M5.5 8 L5.5 8.3" stroke="var(--amber)" strokeWidth="1.2" strokeLinecap="round"/></svg>;
const CheckCircle  = () => <svg width="11" height="11" viewBox="0 0 11 11" fill="none"><circle cx="5.5" cy="5.5" r="4.3" stroke="var(--green)" strokeWidth="1.1"/><path d="M3.2 5.5 L4.7 7 L7.8 4" stroke="var(--green)" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>;
const ConflictIcon = () => <svg width="11" height="11" viewBox="0 0 11 11" fill="none"><circle cx="5.5" cy="5.5" r="4.3" stroke="var(--red,#f44)" strokeWidth="1.1"/><path d="M5.5 3 L5.5 6 M5.5 7.5 L5.5 8" stroke="var(--red,#f44)" strokeWidth="1.3" strokeLinecap="round"/></svg>;

// ── Library source cards ───────────────────────────────────────────────────

function RekordboxLogo() {
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
      <rect width="32" height="32" rx="8" fill="#E8052A"/>
      <circle cx="16" cy="16" r="8" stroke="white" strokeWidth="2" fill="none"/>
      <circle cx="16" cy="16" r="2.5" fill="white"/>
    </svg>
  );
}

function SeratoLogo() {
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
      <rect width="32" height="32" rx="8" fill="#1A1A2E"/>
      <path d="M8 20 Q12 12 16 16 Q20 20 24 12" stroke="#00C9FF" strokeWidth="2.5" strokeLinecap="round" fill="none"/>
    </svg>
  );
}

// ── Component ──────────────────────────────────────────────────────────────

export default function OrganizePanel({ onUnknownArtistsFlagged }: Props) {
  const [stage,       setStage]       = useState<Stage>("pick");
  const [source,      setSource]      = useState<LibrarySource>("rekordbox");
  const [preview,     setPreview]     = useState<Preview | null>(null);
  const [result,      setResult]      = useState<OrgResult | null>(null);
  const [filter,      setFilter]      = useState<Filter>("all");
  const [progress,    setProgress]    = useState(0);
  const [errMsg,      setErrMsg]      = useState<string | null>(null);

  // Per-track conflict resolutions: { trackId: resolution }
  const [resolutions, setResolutions] = useState<Record<string, ConflictResolution>>({});
  // "Apply same to all remaining conflicts"
  const [applyAll,    setApplyAll]    = useState<ConflictResolution | null>(null);

  // Timer ref for progress interval — cleared on unmount to prevent leaks
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, []);

  // ── Helpers ──────────────────────────────────────────────────────────────

  function setResolution(trackId: number, res: ConflictResolution) {
    setResolutions(prev => ({ ...prev, [String(trackId)]: res }));
  }

  function applyToAll(res: ConflictResolution) {
    const next: Record<string, ConflictResolution> = {};
    (preview?.moves ?? []).filter(m => m.has_conflict).forEach(m => {
      next[String(m.track_id)] = res;
    });
    setResolutions(prev => ({ ...prev, ...next }));
    setApplyAll(res);
  }

  const conflictMoves = useMemo(
    () => (preview?.moves ?? []).filter(m => m.has_conflict),
    [preview?.moves]
  );
  const unresolvedCount = useMemo(
    () => conflictMoves.filter(m => !resolutions[String(m.track_id)]).length,
    [conflictMoves, resolutions]
  );
  const allConflictsResolved = conflictMoves.length === 0 || unresolvedCount === 0;

  // ── Scan ─────────────────────────────────────────────────────────────────

  async function handleScan() {
    setStage("loading"); setErrMsg(null); setProgress(0);
    try {
      const data = await invoke<Preview>("consolidation_preview", { source });
      setPreview(data);
      setResolutions({});
      setApplyAll(null);
      setStage("ready");
    } catch (e) {
      setErrMsg(String(e));
      setStage("pick");
    }
  }

  // ── Organize ─────────────────────────────────────────────────────────────

  async function handleOrganize() {
    if (!preview) return;
    setStage("moving"); setProgress(0);
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => setProgress(p => Math.min(p + Math.random() * 3 + 1, 95)), 350);

    // Build conflict_resolutions: use per-track or fallback to "rename"
    const conflictMap: Record<string, string> = {};
    conflictMoves.forEach(m => {
      conflictMap[String(m.track_id)] = resolutions[String(m.track_id)] ?? "rename";
    });

    try {
      const data = await invoke<OrgResult>("consolidation_execute", {
        request: { source, conflict_resolutions: conflictMap },
      });
      if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
      setProgress(100); setResult(data); setStage("done");
      if (data.flagged_no_artist > 0) onUnknownArtistsFlagged(data.flagged_no_artist);
    } catch (e) {
      if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
      setErrMsg(String(e)); setStage("ready");
    }
  }

  // ── Table rows based on filter ────────────────────────────────────────────

  const rows = useMemo(() => (preview?.moves ?? []).filter(m => {
    if (filter === "unknown")   return m.flagged_no_artist;
    if (filter === "conflicts") return m.has_conflict;
    if (filter === "desktop")   return m.current_location === "Desktop";
    if (filter === "downloads") return m.current_location === "Downloads";
    if (filter === "other")     return !["Desktop","Downloads"].includes(m.current_location);
    return true;
  }), [preview?.moves, filter]);

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="org-panel">

      {/* Header */}
      <div className="org-header">
        <div>
          <div className="org-title"><span style={{ marginRight: 8 }}>⇄</span>File Relocator</div>
          <div className="org-subtitle">Consolidate scattered tracks into one clean library folder</div>
        </div>
        {(stage === "ready" || stage === "conflicts") && (
          <div className="org-dest-pill">
            <svg width="11" height="11" viewBox="0 0 11 11" fill="none"><path d="M1 3 Q1 1.5 2.5 1.5 L4.5 1.5 L5.5 3 L10 3 Q10.5 3 10.5 3.8 L10.5 8.8 Q10.5 9.5 10 9.5 L1.5 9.5 Q1 9.5 1 8.8 Z" stroke="currentColor" strokeWidth="1.1" fill="none" strokeLinejoin="round"/></svg>
            ~/Music/Cadence/Organized Collection/
          </div>
        )}
      </div>

      {errMsg && <div className="org-error-bar"><WarnIcon /> {errMsg}</div>}

      {/* ── PICK LIBRARY ── */}
      {stage === "pick" && (
        <div className="org-idle">
          <div className="org-idle-visual">
            <div className="org-source-pile">
              <div className="org-pile-card" style={{ transform: "rotate(-6deg) translateY(8px)" }}>Downloads</div>
              <div className="org-pile-card" style={{ transform: "rotate(3deg) translateY(4px)" }}>Desktop</div>
              <div className="org-pile-card" style={{ transform: "rotate(-2deg)" }}>Documents</div>
            </div>
            <div className="org-idle-arrow"><ArrowIcon /></div>
            <div className="org-dest-visual">
              <div className="org-dest-visual-root">Organized Collection/</div>
              <div className="org-dest-visual-artist">Artist Name/</div>
              <div className="org-dest-visual-file">track.mp3</div>
            </div>
          </div>

          <p className="org-idle-desc">
            Choose which library to organize. Files move to<br/>
            <code>~/Music/Cadence/Organized Collection/{"<Artist>"}/filename.mp3</code><br/>
            and the library database updates automatically — no re-linking needed.
          </p>

          {/* Library source picker */}
          <div className="org-source-picker" role="listbox">
            <div
              className={`org-source-card ${source === "rekordbox" ? "active" : ""}`}
              onClick={() => setSource("rekordbox")}
              role="option"
              aria-selected={source === "rekordbox"}
            >
              <RekordboxLogo />
              <div className="org-source-card-info">
                <div className="org-source-card-name">rekordbox</div>
                <div className="org-source-card-desc">Pioneer DJ library</div>
              </div>
              <div className="org-source-card-check">
                {source === "rekordbox" && <CheckCircle />}
              </div>
            </div>
            <div
              className={`org-source-card ${source === "serato" ? "active" : ""}`}
              onClick={() => setSource("serato")}
              role="option"
              aria-selected={source === "serato"}
            >
              <SeratoLogo />
              <div className="org-source-card-info">
                <div className="org-source-card-name">Serato</div>
                <div className="org-source-card-desc">Serato DJ library</div>
              </div>
              <div className="org-source-card-check">
                {source === "serato" && <CheckCircle />}
              </div>
            </div>
          </div>

          <div className="org-checks">
            <div className="org-check"><CheckCircle /><span>Files moved, not copied — originals are removed</span></div>
            <div className="org-check"><CheckCircle /><span>Library database updated — no re-linking in {source === "rekordbox" ? "rekordbox" : "Serato"}</span></div>
            <div className="org-check"><CheckCircle /><span>Preview every move before anything happens</span></div>
            <div className="org-check"><WarnIcon /><span style={{color:"var(--amber)"}}>Missing artist → "Unknown Artist" folder, flagged in Health</span></div>
          </div>

          <button className="org-primary-btn" onClick={handleScan}>
            Scan {source === "rekordbox" ? "rekordbox" : "Serato"} Library
          </button>
        </div>
      )}

      {/* ── LOADING ── */}
      {stage === "loading" && (
        <div className="org-center-state">
          <div className="org-spinner" />
          <div className="org-state-label">Scanning your {source === "rekordbox" ? "rekordbox" : "Serato"} library…</div>
        </div>
      )}

      {/* ── READY (Preview table) ── */}
      {(stage === "ready" || stage === "conflicts") && preview && (
        <div className="org-ready">
          {/* Stats row */}
          <div className="org-stats-row">
            <div className="org-stat"><span className="org-stat-n">{preview.total.toLocaleString()}</span><span className="org-stat-l">to organize</span></div>
            {preview.flagged_count > 0 && <div className="org-stat org-stat-amber"><span className="org-stat-n">{preview.flagged_count}</span><span className="org-stat-l">no artist</span></div>}
            {preview.conflict_count > 0 && <div className="org-stat org-stat-red"><span className="org-stat-n">{preview.conflict_count}</span><span className="org-stat-l">conflicts</span></div>}
            {preview.already_organized > 0 && <div className="org-stat org-stat-dim"><span className="org-stat-n">{preview.already_organized}</span><span className="org-stat-l">already organized</span></div>}
            {preview.missing > 0 && <div className="org-stat org-stat-dim"><span className="org-stat-n">{preview.missing}</span><span className="org-stat-l">missing</span></div>}
            <div style={{flex:1}}/>
            <button className="org-ghost-btn" onClick={() => { setStage("pick"); setPreview(null); }}>← Back</button>
            <button className="org-ghost-btn" onClick={handleScan}>Re-scan</button>
          </div>

          {/* Filter chips */}
          <div className="org-chips">
            {([
              { id:"all",       label:`All (${preview.total})` },
              ...(preview.conflict_count > 0 ? [{ id:"conflicts", label:`⚠ Conflicts (${preview.conflict_count})` }] : []),
              { id:"unknown",   label:`Unknown Artist (${preview.flagged_count})` },
              { id:"desktop",   label:"Desktop" },
              { id:"downloads", label:"Downloads" },
              { id:"other",     label:"Other" },
            ] as {id:Filter, label:string}[]).map(f => (
              <button key={f.id} className={`org-chip ${filter===f.id?"active":""}`} onClick={() => setFilter(f.id as Filter)}>
                {f.label}
              </button>
            ))}
          </div>

          {/* Table */}
          <div className="org-table">
            <div className="org-thead">
              <div className="org-th" style={{flex:2}}>Track</div>
              <div className="org-th" style={{flex:1}}>From</div>
              <div className="org-th" style={{width:20}}/>
              <div className="org-th" style={{flex:2}}>New Location</div>
            </div>
            <div className="org-tbody">
              {rows.length === 0 && <div className="org-empty-filter">No tracks match this filter.</div>}
              {rows.map(m => (
                <div key={m.track_id} className={`org-row ${m.flagged_no_artist ? "org-row-warn" : ""} ${m.has_conflict ? "org-row-conflict" : ""}`}>
                  <div className="org-td" style={{flex:2}}>
                    <div className="org-track-name">{m.title || m.filename}</div>
                    {m.flagged_no_artist
                      ? <div className="org-track-sub org-track-sub-warn"><WarnIcon /> No artist metadata</div>
                      : <div className="org-track-sub">{m.artist}</div>}
                  </div>
                  <div className="org-td" style={{flex:1}}>
                    <span className="org-loc-badge">{m.current_location}</span>
                  </div>
                  <div className="org-td org-td-arrow" style={{width:20}}>
                    <ArrowIcon />
                  </div>
                  <div className="org-td" style={{flex:2}}>
                    {m.has_conflict ? (
                      <div className="org-conflict-resolve">
                        <span className="org-conflict-badge"><ConflictIcon /> File exists</span>
                        <div className="org-conflict-btns">
                          {(["rename","overwrite","skip"] as ConflictResolution[]).map(r => (
                            <button
                              key={r}
                              className={`org-conflict-btn ${resolutions[String(m.track_id)] === r ? "active" : ""}`}
                              onClick={() => setResolution(m.track_id, r)}
                            >
                              {r === "rename" ? "Rename" : r === "overwrite" ? "Overwrite" : "Skip"}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <>
                        <span className="org-dest-folder">{m.artist_folder}/</span>
                        <span className="org-dest-file">{m.filename}</span>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Conflict banner — shown when there are unresolved conflicts */}
          {preview.conflict_count > 0 && !allConflictsResolved && (
            <div className="org-conflict-banner">
              <ConflictIcon />
              <span>{unresolvedCount} conflict{unresolvedCount !== 1 ? "s" : ""} need a decision</span>
              <div style={{flex:1}}/>
              <span className="org-conflict-apply-label">Apply to all:</span>
              {(["rename","overwrite","skip"] as ConflictResolution[]).map(r => (
                <button key={r} className={`org-conflict-btn ${applyAll===r?"active":""}`} onClick={() => applyToAll(r)}>
                  {r === "rename" ? "Rename all" : r === "overwrite" ? "Overwrite all" : "Skip all"}
                </button>
              ))}
            </div>
          )}

          {/* CTA */}
          <div className="org-cta-row">
            <UpgradeGate feature="fileConsolidation" plan="max">
              <button
                className="org-primary-btn"
                onClick={handleOrganize}
                disabled={!allConflictsResolved}
                title={!allConflictsResolved ? `Resolve ${unresolvedCount} conflict${unresolvedCount !== 1 ? "s" : ""} above first` : ""}
              >
                {!allConflictsResolved
                  ? `Resolve ${unresolvedCount} Conflict${unresolvedCount !== 1 ? "s" : ""} First`
                  : `Organize ${preview.total.toLocaleString()} Files`}
              </button>
            </UpgradeGate>
            <button className="org-ghost-btn" onClick={() => { setStage("pick"); setPreview(null); }}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* ── MOVING ── */}
      {stage === "moving" && (
        <div className="org-center-state">
          <div className="org-progress-wrap">
            <div className="org-state-label" style={{marginBottom:16}}>Organizing your {source === "rekordbox" ? "rekordbox" : "Serato"} library…</div>
            <div className="org-progress-track">
              <div className="org-progress-fill" style={{width:`${progress}%`}}/>
            </div>
            <div className="org-state-sub">Moving files and updating {source === "rekordbox" ? "rekordbox" : "Serato"} database</div>
          </div>
        </div>
      )}

      {/* ── DONE ── */}
      {stage === "done" && result && (
        <div className="org-center-state">
          <svg width="52" height="52" viewBox="0 0 52 52" fill="none" style={{marginBottom:16}}>
            <circle cx="26" cy="26" r="22" stroke="var(--green)" strokeWidth="2"/>
            <path d="M16 26 L22 32 L36 19" stroke="var(--green)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          <div className="org-state-label" style={{fontSize:18, fontWeight:700, marginBottom:4}}>Done</div>
          <div className="org-done-stats">
            <div className="org-done-stat"><span style={{color:"var(--green)"}}>{result.moved.toLocaleString()}</span><span>files moved</span></div>
            {result.skipped > 0 && <div className="org-done-stat"><span style={{color:"var(--text-3)"}}>{result.skipped}</span><span>skipped</span></div>}
            <div className="org-done-stat">
              <span style={{color: source === "rekordbox" ? "var(--blue)" : "var(--green)"}}>
                {source === "rekordbox" ? result.rekordbox_updated : result.serato_updated}
              </span>
              <span>{source === "rekordbox" ? "RB" : "SR"} tracks updated</span>
            </div>
            {result.flagged_no_artist > 0 && <div className="org-done-stat"><span style={{color:"var(--amber)"}}>{result.flagged_no_artist}</span><span>flagged in Health</span></div>}
          </div>
          {result.errors.length > 0 && (
            <div className="org-errors-list">
              {result.errors.slice(0,4).map((e,i) => (
                <div key={i} className="org-error-item"><WarnIcon /> {e.path||e.source}: {e.error}</div>
              ))}
            </div>
          )}
          <button className="org-primary-btn" style={{marginTop:28}}
            onClick={() => { setStage("pick"); setPreview(null); setResult(null); setResolutions({}); setApplyAll(null); }}>
            Done
          </button>
        </div>
      )}
    </div>
  );
}
