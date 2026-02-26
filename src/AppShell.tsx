import { useState, useRef, useCallback, useEffect } from "react";
import Commander from "./components/Commander";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import "./AppShell.css";
import Sidebar from "./components/Sidebar";
import Toolbar from "./components/Toolbar";
import JobQueuePopover from "./components/JobQueuePopover";
import TrayPanel from "./components/TrayPanel";
import ScanProgressPill from "./components/ScanProgressPill";
import TooltipSystem from "./components/TooltipSystem";
import HelpPanel from "./components/HelpPanel";
import HealthPanel from "./panels/HealthPanel";
import LibraryPanel from "./panels/LibraryPanel";
import PrepPanel from "./panels/PrepPanel";
import { UserPreferences, DetectedLibrary } from "./Onboarding";

// ── Types ─────────────────────────────────────────────────────
export type ActiveView =
  | "library-all"
  | "library-recent"
  | "library-playlist"
  | "prep-sets"
  | "prep-suggestions"
  | "health-overview"
  | "health-duplicates"
  | "health-quality"
  | "health-missing-tags"
  | "health-missing-files"
  | "health-orphans";

export interface HealthCounts {
  duplicates:    number;
  quality:       number;
  missingTags:   number;
  missingFiles:  number;
  orphans:       number;
}

export interface ScanState {
  status:   "idle" | "running" | "done";
  progress: number;
  phase:    string;
}

export interface Job {
  id:       string;
  name:     string;
  type:     "scan" | "analyze" | "publish" | "consolidate";
  progress: number;
  status:   "running" | "paused" | "done" | "error";
  priority: number;
}

export interface TopTrack {
  title:      string;
  artist:     string;
  bpm:        string;
  key:        string;
  play_count: number;
  file_path:  string;
}

interface AppShellProps {
  prefs:          UserPreferences;
  topFeatures:    string[];
  isFirstRun:     boolean;
  detected:       DetectedLibrary[];
  onFirstRunDone: () => void;
  /** Top tracks from the user's DJ library — real plays (Serato) or recent (rekordbox) */
  topTracks?:     TopTrack[];
}

export default function AppShell({ prefs, topFeatures, isFirstRun, detected, onFirstRunDone, topTracks = [] }: AppShellProps) {
  const [activeView,    setActiveView]    = useState<ActiveView>("health-overview");
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [jobQueueOpen,  setJobQueueOpen]  = useState(false);
  const [commanderOpen, setCommanderOpen] = useState(false);
  const [helpOpen,      setHelpOpen]      = useState(false);
  const [trayOpen,      setTrayOpen]      = useState(false);
  const [search,        setSearch]        = useState("");
  const [tooltipsDone,  setTooltipsDone]  = useState(!isFirstRun);
  const [healthCounts,  setHealthCounts]  = useState<HealthCounts>({
    duplicates: 0, quality: 0, missingTags: 0, missingFiles: 0, orphans: 0,
  });
  const [scan, setScan] = useState<ScanState>({
    status: isFirstRun ? "running" : "idle",
    progress: 0,
    phase: "Scanning library…",
  });
  const [jobs, setJobs] = useState<Job[]>([]);
  const appRef  = useRef<HTMLDivElement>(null);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Title bar drag + double-click maximize
  useEffect(() => {
    const el = appRef.current;
    if (!el) return;
    const onDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const t = e.target as HTMLElement;
      if (t.closest("button,input,select,.sb-item,.job-item,.choice,.import-card,.feature-card")) return;
      if (!t.closest(".sidebar-header,.toolbar")) return;
      e.preventDefault();
      invoke("start_window_drag").catch(() => {});
    };
    const onDbl = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("button,input,select,.sb-item")) return;
      if (!t.closest(".sidebar-header,.toolbar")) return;
      invoke("toggle_maximize").catch(() => {});
    };
    el.addEventListener("mousedown", onDown);
    el.addEventListener("dblclick",  onDbl);
    return () => { el.removeEventListener("mousedown", onDown); el.removeEventListener("dblclick", onDbl); };
  }, []);

  // ⌘K global shortcut
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setCommanderOpen(o => !o);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // Native macOS Help menu → open help panel
  useEffect(() => {
    const unlisten = listen("open-help", () => setHelpOpen(true));
    return () => { unlisten.then(f => f()); };
  }, []);

  // Tray icon click → toggle tray panel
  useEffect(() => {
    const unlisten = listen("tray-panel-toggle", () => setTrayOpen(o => !o));
    return () => { unlisten.then(f => f()); };
  }, []);

  // Play completion sound when any job finishes
  const prevJobsRef = useRef<Job[]>([]);
  useEffect(() => {
    const prev = prevJobsRef.current;
    const justCompleted = jobs.filter(j =>
      j.status === "done" &&
      prev.some(p => p.id === j.id && p.status !== "done")
    );
    if (justCompleted.length > 0) {
      invoke("play_completion_sound").catch(() => {});
    }
    prevJobsRef.current = jobs;
  }, [jobs]);

  // First-run scan simulation
  useEffect(() => {
    if (scan.status !== "running") return;
    const phases = [
      "Reading library files…","Scanning for duplicates…","Checking audio quality…",
      "Analyzing metadata…","Checking missing files…","Finalizing results…",
    ];
    let pct = 0;
    const interval = setInterval(() => {
      pct += Math.random() * 4 + 1.5;
      if (pct >= 100) {
        clearInterval(interval);
        setScan({ status: "done", progress: 100, phase: "Scan complete" });
        setHealthCounts({ duplicates: 23, quality: 47, missingTags: 312, missingFiles: 8, orphans: 156 });
      } else {
        const phaseIdx = Math.floor((pct / 100) * phases.length);
        setScan(s => ({ ...s, progress: pct, phase: phases[Math.min(phaseIdx, phases.length - 1)] }));
      }
    }, 180);
    return () => clearInterval(interval);
  }, []);

  const moveJobUp = useCallback((id: string) => {
    setJobs(prev => {
      const idx = prev.findIndex(j => j.id === id);
      if (idx <= 0) return prev;
      const next = [...prev];
      [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
      return next.map((j, i) => ({ ...j, priority: i }));
    });
  }, []);

  const pauseJob = useCallback((id: string) => {
    setJobs(prev => prev.map(j =>
      j.id === id ? { ...j, status: j.status === "running" ? "paused" : "running" } : j
    ));
  }, []);

  const removeJob = useCallback((id: string) => {
    setJobs(prev => prev.filter(j => j.id !== id));
  }, []);

  const clearAllJobs = useCallback(() => {
    setJobs([]);
    setJobQueueOpen(false);
  }, []);

  return (
    <div
      className={`app ${inspectorOpen ? "inspector-open" : ""}`}
      ref={appRef}
      data-theme={prefs.theme === "auto" ? undefined : prefs.theme}
    >
      <div className="app-bg" aria-hidden>
        {!reduced && <><div className="app-orb a"/><div className="app-orb b"/><div className="app-orb c"/></>}
      </div>

      <Sidebar
        activeView={activeView}
        onNavigate={(view) => { setActiveView(view); setInspectorOpen(false); }}
        healthCounts={healthCounts}
        scanDone={scan.status === "done"}
      />

      <Toolbar
        search={search}
        onSearchChange={setSearch}
        activeView={activeView}
        jobCount={jobs.filter(j => j.status === "running").length}
        onJobQueueToggle={() => setJobQueueOpen(o => !o)}
        onCommanderOpen={() => setCommanderOpen(true)}
        detected={detected}
      />

      <main className="main">
        <div className={`panel ${activeView.startsWith("health")  ? "active" : ""}`}>
          <HealthPanel activeView={activeView} onNavigate={setActiveView} counts={healthCounts} scan={scan} />
        </div>
        <div className={`panel ${activeView.startsWith("library") ? "active" : ""}`}>
          <LibraryPanel activeView={activeView} search={search} onTrackSelect={() => setInspectorOpen(true)} prefs={prefs} topTracks={topTracks} />
        </div>
        <div className={`panel ${activeView.startsWith("prep")    ? "active" : ""}`}>
          <PrepPanel activeView={activeView} />
        </div>
      </main>

      {inspectorOpen && (
        <aside className="inspector">
          <div className="inspector-header">
            <span className="inspector-title">Track Details</span>
            <button className="inspector-close" onClick={() => setInspectorOpen(false)} aria-label="Close inspector">
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <path d="M1 1 L9 9 M9 1 L1 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
              </svg>
            </button>
          </div>
          <div style={{ padding: 16, color: "var(--text-3)", fontSize: 13 }}>
            Inspector panel — coming next session.
          </div>
        </aside>
      )}

      <JobQueuePopover
        open={jobQueueOpen}
        jobs={jobs}
        onClose={() => setJobQueueOpen(false)}
        onMoveUp={moveJobUp}
        onPause={pauseJob}
        onRemoveJob={removeJob}
        onClearAll={clearAllJobs}
      />

      <ScanProgressPill
        scan={scan}
        isOnHealthScreen={activeView.startsWith("health")}
        onClickReady={() => setActiveView("health-overview")}
      />

      {!tooltipsDone && (
        <TooltipSystem
          topFeatures={topFeatures}
          activeView={activeView}
          onDone={() => { setTooltipsDone(true); onFirstRunDone(); }}
          scanDone={scan.status === "done"}
        />
      )}

      <Commander
        open={commanderOpen}
        onClose={() => setCommanderOpen(false)}
        onNavigate={(view) => { setActiveView(view); setInspectorOpen(false); }}
        onStartScan={() => {
          setScan({ status: "running", progress: 0, phase: "Scanning library…" });
          setActiveView("health-overview");
        }}
        onOpenJobQueue={() => setJobQueueOpen(true)}
      />

      <HelpPanel open={helpOpen} onClose={() => setHelpOpen(false)} />

      <TrayPanel
        open={trayOpen}
        onClose={() => setTrayOpen(false)}
        detected={detected}
        healthCounts={healthCounts}
        jobs={jobs}
        scan={scan}
        onOpenApp={() => setActiveView("health-overview")}
      />
    </div>
  );
}
