import { ActiveView, HealthCounts, ScanState, TopTrack } from "../AppShell";
import "./HealthPanel.css";
import React, { useRef, useEffect, useState, useCallback, useMemo } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { DuplicateCluster, DuplicateTrack, DuplicateResult, ApplyResult, BucketItem, LastApplyRecord } from "../lib/duplicates";

/* ── Per-cluster action decisions ──────────────────────────── */
interface RemovalToggles {
  removeFromRb: boolean;
  removeFromSr: boolean;
  moveToTrash:  boolean;
}
interface ClusterDecision {
  keepIdx:  number;
  removals: Record<number, RemovalToggles>;
}
type DupPhase = "idle" | "scanning" | "review" | "applying" | "done";
type AutoCleanMode = "conservative" | "balanced" | "aggressive";

interface Props {
  activeView:  ActiveView;
  onNavigate:  (v: ActiveView) => void;
  counts:      HealthCounts;
  scan:        ScanState;
  onStartScan: () => void;
  totalTracks: number;
  topTracks:   TopTrack[];
}

// ── Vinyl record hero ─────────────────────────────────────────
function VinylHero({ containerRef }: { containerRef: React.RefObject<HTMLDivElement | null> }) {
  const vinylRef  = useRef<HTMLDivElement>(null);
  const targetX   = useRef(0);
  const targetY   = useRef(0);
  const currentX  = useRef(0);
  const currentY  = useRef(0);
  const rafId     = useRef<number | null>(null);

  useEffect(() => {
    const wrap = containerRef.current;
    if (!wrap) return;

    function animate() {
      currentX.current += (targetX.current - currentX.current) * 0.12;
      currentY.current += (targetY.current - currentY.current) * 0.12;
      if (vinylRef.current) {
        vinylRef.current.style.transform =
          `perspective(600px) rotateX(${currentX.current}deg) rotateY(${currentY.current}deg)`;
      }
      if (
        Math.abs(targetX.current - currentX.current) > 0.01 ||
        Math.abs(targetY.current - currentY.current) > 0.01
      ) {
        rafId.current = requestAnimationFrame(animate);
      } else {
        rafId.current = null;
      }
    }

    const onMove = (e: MouseEvent) => {
      const rect = wrap.getBoundingClientRect();
      const cx = rect.left + rect.width  / 2;
      const cy = rect.top  + rect.height / 2;
      targetX.current = ((e.clientY - cy) / (rect.height / 2)) * -7;
      targetY.current = ((e.clientX - cx) / (rect.width  / 2)) *  7;
      if (!rafId.current) rafId.current = requestAnimationFrame(animate);
    };

    const onLeave = () => {
      targetX.current = 0;
      targetY.current = 0;
      if (!rafId.current) rafId.current = requestAnimationFrame(animate);
    };

    wrap.addEventListener("mousemove", onMove);
    wrap.addEventListener("mouseleave", onLeave);
    return () => {
      wrap.removeEventListener("mousemove", onMove);
      wrap.removeEventListener("mouseleave", onLeave);
      if (rafId.current) cancelAnimationFrame(rafId.current);
    };
  }, [containerRef]);

  return (
    <div className="hp-vinyl-scene">
      {/* Ground glow */}
      <div className="hp-vinyl-glow" />

      {/* Disc */}
      <div className="hp-vinyl-disc" ref={vinylRef}>
        {/* Grooves via repeating radial gradient */}
        <div className="hp-vinyl-grooves" />

        {/* Spinning iridescent layers */}
        <div className="hp-vinyl-spin-layer hp-vinyl-spin-1" />
        <div className="hp-vinyl-spin-layer hp-vinyl-spin-2" />

        {/* Light sheen — static, follows 3D tilt */}
        <div className="hp-vinyl-sheen" />

        {/* Label — stays still */}
        <div className="hp-vinyl-label">
          <svg width="34" height="34" viewBox="0 0 20 20" fill="none" aria-hidden>
            <rect x="1"  y="4"  width="3" height="12" rx="1.5" fill="white" opacity="0.90"/>
            <rect x="6"  y="7"  width="3" height="7"  rx="1.5" fill="white" opacity="0.55"/>
            <rect x="11" y="2"  width="3" height="16" rx="1.5" fill="white" opacity="1.00"/>
            <rect x="16" y="5"  width="3" height="10" rx="1.5" fill="white" opacity="0.70"/>
          </svg>
        </div>
      </div>
    </div>
  );
}

// ── Scan ring SVG ─────────────────────────────────────────────
function ScanRing({ progress }: { progress: number }) {
  const r    = 52;
  const circ = 2 * Math.PI * r;
  const dash = (progress / 100) * circ;
  // Smooth the displayed number using a spring-like animation
  const [displayNum, setDisplayNum] = useState(0);
  const animRef = useRef<number | null>(null);
  const targetRef = useRef(0);
  const currentRef = useRef(0);

  useEffect(() => {
    targetRef.current = progress;
    const tick = () => {
      currentRef.current += (targetRef.current - currentRef.current) * 0.08;
      if (Math.abs(targetRef.current - currentRef.current) < 0.3) {
        currentRef.current = targetRef.current;
      }
      setDisplayNum(Math.round(currentRef.current));
      if (Math.abs(targetRef.current - currentRef.current) > 0.1) {
        animRef.current = requestAnimationFrame(tick);
      } else {
        animRef.current = null;
      }
    };
    if (!animRef.current) animRef.current = requestAnimationFrame(tick);
    return () => { if (animRef.current) cancelAnimationFrame(animRef.current); };
  }, [progress]);

  return (
    <svg width="130" height="130" viewBox="0 0 130 130" fill="none">
      {/* Track ring */}
      <circle cx="65" cy="65" r={r} stroke="rgba(255,255,255,0.06)" strokeWidth="5" fill="none"/>
      {/* Progress ring */}
      <circle cx="65" cy="65" r={r}
        stroke="url(#scanGrad)" strokeWidth="5" fill="none"
        strokeDasharray={`${dash} ${circ - dash}`}
        strokeLinecap="round"
        style={{ transform: "rotate(-90deg)", transformOrigin: "50% 50%", transition: "stroke-dasharray 0.8s cubic-bezier(0.22,1,0.36,1)" }}
      />
      {/* Glow on the leading edge */}
      <circle cx="65" cy="65" r={r}
        stroke="url(#scanGrad)" strokeWidth="5" fill="none"
        strokeDasharray={`${dash} ${circ - dash}`}
        strokeLinecap="round"
        style={{ transform: "rotate(-90deg)", transformOrigin: "50% 50%", transition: "stroke-dasharray 0.8s cubic-bezier(0.22,1,0.36,1)", filter: "blur(4px)", opacity: 0.5 }}
      />
      <defs>
        <linearGradient id="scanGrad" x1="0" y1="0" x2="130" y2="130" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ff6b35"/>
          <stop offset="100%" stopColor="#c850b4"/>
        </linearGradient>
      </defs>
      <text x="65" y="60" textAnchor="middle" fill="rgba(255,255,255,0.95)"
        style={{ fontSize: 26, fontWeight: 800, fontFamily: "'Plus Jakarta Sans', -apple-system, sans-serif", letterSpacing: "-0.03em" }}>
        {displayNum}%
      </text>
      <text x="65" y="78" textAnchor="middle" fill="rgba(255,255,255,0.35)"
        style={{ fontSize: 10, fontWeight: 600, fontFamily: "'Plus Jakarta Sans', -apple-system, sans-serif", letterSpacing: "0.06em", textTransform: "uppercase" as const }}>
        complete
      </text>
    </svg>
  );
}

// ── Health score ring (mockup-style) ──────────────────────────
function ScoreRing({ score = 76 }: { score?: number }) {
  const r = 44, c = 2 * Math.PI * r;
  const offset = c - (score / 100) * c;
  return (
    <div style={{ position: "relative", width: 110, height: 110, flexShrink: 0 }}>
      <svg width="110" height="110" viewBox="0 0 110 110">
        <circle cx="55" cy="55" r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="8" />
        <circle cx="55" cy="55" r={r} fill="none"
          stroke="url(#scoreGrad)" strokeWidth="8" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={offset}
          transform="rotate(-90 55 55)"
          style={{ transition: "stroke-dashoffset 1.2s ease" }}
        />
        <defs>
          <linearGradient id="scoreGrad" x1="0" y1="0" x2="110" y2="110" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ff6b35" />
            <stop offset="100%" stopColor="#783cdc" />
          </linearGradient>
        </defs>
      </svg>
      <div style={{
        position: "absolute", inset: 0,
        display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
      }}>
        <span style={{ fontSize: 28, fontWeight: 800, color: "#fff", letterSpacing: "-0.03em" }}>{score}</span>
        <span style={{ fontSize: 9, fontWeight: 600, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: "0.08em" }}>Score</span>
      </div>
    </div>
  );
}

// ── Simple spinning vinyl for results view ────────────────────
function ResultsVinyl() {
  return (
    <div style={{
      position: "relative", width: 200, height: 200,
      display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
    }}>
      <div style={{
        width: 180, height: 180, borderRadius: "50%",
        background: "conic-gradient(from 0deg, #1a1a2e 0deg, #0d0d1a 30deg, #1a1a2e 60deg, #0d0d1a 90deg, #1a1a2e 120deg, #0d0d1a 150deg, #1a1a2e 180deg, #0d0d1a 210deg, #1a1a2e 240deg, #0d0d1a 270deg, #1a1a2e 300deg, #0d0d1a 330deg, #1a1a2e 360deg)",
        boxShadow: "0 0 40px rgba(200,80,180,0.15), 0 0 80px rgba(120,60,220,0.08), inset 0 0 30px rgba(0,0,0,0.5)",
        animation: "vinylSpin 8s linear infinite",
        display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        {[70, 58, 46].map((s, i) => (
          <div key={i} style={{
            position: "absolute", width: s + "%", height: s + "%",
            borderRadius: "50%", border: "1px solid rgba(255,255,255,0.04)",
          }} />
        ))}
        <div style={{
          width: 52, height: 52, borderRadius: "50%",
          background: "linear-gradient(135deg, #1a1428, #0d0a14)",
          border: "1px solid rgba(255,255,255,0.1)",
          display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1,
        }}>
          <svg width="24" height="24" viewBox="0 0 20 20" fill="none">
            <rect x="1" y="4" width="3" height="12" rx="1.5" fill="white" opacity="0.90"/>
            <rect x="6" y="7" width="3" height="7" rx="1.5" fill="white" opacity="0.55"/>
            <rect x="11" y="2" width="3" height="16" rx="1.5" fill="white" opacity="1.00"/>
            <rect x="16" y="5" width="3" height="10" rx="1.5" fill="white" opacity="0.70"/>
          </svg>
        </div>
      </div>
      <div style={{
        position: "absolute", inset: -10, borderRadius: "50%",
        background: "radial-gradient(circle, rgba(200,80,180,0.08) 60%, transparent 70%)",
        animation: "glowPulse 3s ease-in-out infinite",
      }} />
    </div>
  );
}

// ── Results-view health cards config ──────────────────────────
const RESULT_CARDS: { view: ActiveView; label: string; key: keyof HealthCounts; color: string; icon: string }[] = [
  { view: "health-duplicates",    label: "Duplicates",    key: "duplicates",    color: "#ff6b35", icon: "❏" },
  { view: "health-quality",       label: "Low Quality",   key: "quality",       color: "#c850b4", icon: "▿" },
  { view: "health-missing-tags",  label: "Missing Tags",  key: "missingTags",   color: "#783cdc", icon: "≡" },
  { view: "health-missing-files", label: "Missing Files",  key: "missingFiles",  color: "#ef4444", icon: "⚠" },
  { view: "health-orphans",       label: "Orphaned",      key: "orphans",       color: "#00d4ff", icon: "◌" },
];

// ── Issue card config ─────────────────────────────────────────
const CARDS: {
  view: ActiveView;
  label: string;
  key: keyof HealthCounts;
  color: string;
  desc: string;
  icon: React.ReactNode;
}[] = [
  {
    view:  "health-duplicates",
    label: "Duplicates",
    key:   "duplicates",
    color: "amber",
    desc:  "Identical tracks across libraries",
    icon:  <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><rect x="1" y="4" width="10" height="11" rx="2" stroke="currentColor" strokeWidth="1.5"/><rect x="7" y="2" width="10" height="11" rx="2" stroke="currentColor" strokeWidth="1.5"/></svg>,
  },
  {
    view:  "health-quality",
    label: "Low Quality",
    key:   "quality",
    color: "green",
    desc:  "Below 256kbps or clipping",
    icon:  <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M1 11 L4.5 11 L6 7 L8 14 L10.5 9 L12 11.5 L13 10 L17 10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  },
  {
    view:  "health-missing-tags",
    label: "Missing Tags",
    key:   "missingTags",
    color: "blue",
    desc:  "No artist, title, or genre",
    icon:  <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M2 2 L2 10 L10 17 L16 11 L9 4 Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" fill="none"/><circle cx="5.5" cy="5.5" r="1.2" fill="currentColor"/></svg>,
  },
  {
    view:  "health-missing-files",
    label: "Missing Files",
    key:   "missingFiles",
    color: "red",
    desc:  "Tracks in DB, files gone",
    icon:  <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M4 2 L12 2 L16 6 L16 16 L4 16 Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" fill="none"/><path d="M12 2 L12 6 L16 6" stroke="currentColor" strokeWidth="1.5"/><path d="M7 10 L11 14 M11 10 L7 14" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>,
  },
  {
    view:  "health-orphans",
    label: "Orphaned Tracks",
    key:   "orphans",
    color: "purple",
    desc:  "Files exist, not in any library",
    icon:  <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><circle cx="9" cy="9" r="7" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.5 2"/><path d="M9 5.5 L9 10 M9 12.5 L9 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>,
  },
];

// ── Main component ────────────────────────────────────────────
export default function HealthPanel({ activeView, onNavigate, counts, scan, onStartScan, totalTracks, topTracks }: Props) {
  const isDone     = scan.status === "done";
  const total      = Object.values(counts).reduce((a, b) => a + b, 0);
  // Must be declared before any conditional returns — Rules of Hooks
  const welcomeRef = useRef<HTMLDivElement>(null);

  // ── Duplicates review state ───────────────────────────────
  const [dupPhase, setDupPhase]               = useState<DupPhase>("idle");
  const [dupClusters, setDupClusters]         = useState<DuplicateCluster[]>([]);
  const [dupTotalScanned, setDupTotalScanned] = useState(0);
  const [selCluster, setSelCluster]           = useState(0);
  const [dupActions, setDupActions]           = useState<Record<string, ClusterDecision>>({});
  const [dupApply, setDupApply]               = useState<ApplyResult | null>(null);
  const [dupError, setDupError]               = useState<string | null>(null);

  // ── Bucket state ────────────────────────────────────────
  const [bucket, setBucket]                   = useState<BucketItem[]>([]);
  const [bucketView, setBucketView]           = useState(false);
  const [showAutoClean, setShowAutoClean]     = useState(false);
  const [autoCleanMode, setAutoCleanMode]     = useState<AutoCleanMode>("conservative");

  const bucketSet = useMemo(() => {
    const s = new Set<string>();
    for (const b of bucket) s.add(`${b.clusterId}:${b.trackIdx}`);
    return s;
  }, [bucket]);

  // ── Restore Previous state ────────────────────────────────
  const LAST_APPLY_KEY = "cadence_last_dup_apply";
  const [lastApply, setLastApply] = useState<LastApplyRecord | null>(() => {
    try {
      const raw = localStorage.getItem(LAST_APPLY_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  });
  const [showRestoreModal, setShowRestoreModal] = useState(false);
  const [restoreTrash, setRestoreTrash]         = useState(false);
  const [restoring, setRestoring]               = useState(false);
  const [restoreResult, setRestoreResult]       = useState<{ ok: boolean; messages: string[] } | null>(null);

  const persistLastApply = useCallback((record: LastApplyRecord) => {
    try {
      localStorage.setItem(LAST_APPLY_KEY, JSON.stringify(record));
      setLastApply(record);
    } catch (e) { console.error("Failed to persist lastApply:", e); }
  }, []);

  // ── Restore Previous logic ────────────────────────────────
  const doRestore = useCallback(async () => {
    if (!lastApply) return;
    setRestoring(true);
    setRestoreResult(null);
    const msgs: string[] = [];
    let ok = true;

    // 1. Serato restore — copy backup files back
    if (lastApply.seratoBackupDir) {
      try {
        const r = await invoke<{ restored: string[]; errors: string[] }>(
          "restore_serato_backup", { backupDir: lastApply.seratoBackupDir });
        if (r.restored.length > 0) msgs.push(`Serato: restored ${r.restored.join(", ")}`);
        if (r.errors.length > 0) { ok = false; msgs.push(...r.errors.map((e: string) => `Serato error: ${e}`)); }
      } catch (e: any) { ok = false; msgs.push(`Serato restore failed: ${e?.message || e}`); }
    }

    // 2. Rekordbox — DO NOT modify encrypted DB; show instructions
    if (lastApply.rekordboxBackupDir || lastApply.rekordboxExportPath) {
      msgs.push("Rekordbox: Cannot auto-restore encrypted database. If you previously exported a cleanup XML, re-import your original XML backup in Rekordbox to undo changes.");
    }

    // 3. Trash — best-effort message
    if (restoreTrash && lastApply.trashedFiles.length > 0) {
      msgs.push(`${lastApply.trashedFiles.length} file(s) were moved to Trash. Restore them manually from your system Trash — Cadence cannot programmatically restore trashed files.`);
    }

    if (msgs.length === 0) msgs.push("No actions were needed — nothing to restore.");

    setRestoring(false);
    setRestoreResult({ ok, messages: msgs });
  }, [lastApply, restoreTrash]);

  // Start duplicate detection scan
  const startDupScan = useCallback(async () => {
    setDupPhase("scanning");
    setDupError(null);
    try {
      const r = await invoke<DuplicateResult>("detect_duplicates");
      setDupClusters(r.clusters);
      setDupTotalScanned(r.totalScanned);
      // Initialize actions with recommended defaults
      const acts: Record<string, ClusterDecision> = {};
      for (const c of r.clusters) {
        const removals: Record<number, RemovalToggles> = {};
        c.tracks.forEach((t, i) => {
          if (i !== c.recommendedKeepIdx) {
            removals[i] = {
              removeFromRb: t.sources.includes("rb"),
              removeFromSr: t.sources.includes("sr"),
              moveToTrash:  false,
            };
          }
        });
        acts[c.id] = { keepIdx: c.recommendedKeepIdx, removals };
      }
      setDupActions(acts);
      setSelCluster(0);
      setDupPhase(r.clusters.length > 0 ? "review" : "done");
    } catch (e: any) {
      setDupError(e?.message || String(e));
      setDupPhase("idle");
    }
  }, []);

  // Change which track is "kept" in a cluster
  const changeKeep = useCallback((clusterId: string, newKeep: number) => {
    setDupActions(prev => {
      const cluster = dupClusters.find(c => c.id === clusterId);
      if (!cluster) return prev;
      const removals: Record<number, RemovalToggles> = {};
      cluster.tracks.forEach((t, i) => {
        if (i !== newKeep) {
          const old = prev[clusterId]?.removals[i];
          removals[i] = old || {
            removeFromRb: t.sources.includes("rb"),
            removeFromSr: t.sources.includes("sr"),
            moveToTrash:  false,
          };
        }
      });
      return { ...prev, [clusterId]: { keepIdx: newKeep, removals } };
    });
  }, [dupClusters]);

  // Toggle a removal flag
  const toggleRemoval = useCallback((clusterId: string, trackIdx: number, field: keyof RemovalToggles) => {
    setDupActions(prev => {
      const c = { ...prev[clusterId] };
      const r = { ...c.removals };
      const t = { ...r[trackIdx] };
      t[field] = !t[field];
      r[trackIdx] = t;
      c.removals = r;
      return { ...prev, [clusterId]: c };
    });
  }, []);

  // ── Bucket helpers ──────────────────────────────────────
  const addToBucket = useCallback((cid: string, idx: number, track: DuplicateTrack) => {
    setBucket(prev => {
      if (prev.some(b => b.clusterId === cid && b.trackIdx === idx)) return prev;
      const dec = dupActions[cid];
      const rem = dec?.removals[idx];
      return [...prev, {
        clusterId: cid, trackIdx: idx, path: track.file_path,
        sources: [...track.sources],
        removeFrom: {
          rekordbox: rem?.removeFromRb ?? track.sources.includes("rb"),
          serato:    rem?.removeFromSr ?? track.sources.includes("sr"),
        },
        trashFile: rem?.moveToTrash ?? false,
      }];
    });
  }, [dupActions]);

  const removeFromBucket = useCallback((cid: string, idx: number) => {
    setBucket(prev => prev.filter(b => !(b.clusterId === cid && b.trackIdx === idx)));
  }, []);

  const toggleBucketItem = useCallback((cid: string, idx: number, field: "rekordbox" | "serato" | "trash") => {
    setBucket(prev => prev.map(b => {
      if (b.clusterId !== cid || b.trackIdx !== idx) return b;
      if (field === "trash") return { ...b, trashFile: !b.trashFile };
      return { ...b, removeFrom: { ...b.removeFrom, [field]: !b.removeFrom[field] } };
    }));
  }, []);

  const autoClean = useCallback((mode: AutoCleanMode) => {
    const items: BucketItem[] = [];
    for (const c of dupClusters) {
      const dec = dupActions[c.id];
      if (!dec) continue;
      c.tracks.forEach((t, i) => {
        if (i === dec.keepIdx) return;
        const removeFromRb = t.sources.includes("rb");
        const removeFromSr = t.sources.includes("sr");
        const allRefsRemoved =
          (!t.sources.includes("rb") || removeFromRb) &&
          (!t.sources.includes("sr") || removeFromSr);
        let trashFile = false;
        if (mode === "balanced" && allRefsRemoved) trashFile = true;
        if (mode === "aggressive") trashFile = true;
        items.push({
          clusterId: c.id, trackIdx: i, path: t.file_path,
          sources: [...t.sources],
          removeFrom: { rekordbox: removeFromRb, serato: removeFromSr },
          trashFile,
        });
      });
    }
    setBucket(items);
    setShowAutoClean(false);
    setBucketView(true);
  }, [dupClusters, dupActions]);

  const clearBucket = useCallback(() => {
    setBucket([]);
    setBucketView(false);
  }, []);

  const applyBucket = useCallback(async () => {
    if (bucket.length === 0) return;
    setDupPhase("applying");
    setDupError(null);
    setBucketView(false);
    const srPaths: string[] = [];
    const rbPaths: string[] = [];
    const trashPaths: string[] = [];
    const warnings: string[] = [];
    for (const item of bucket) {
      if (item.removeFrom.serato) srPaths.push(item.path);
      if (item.removeFrom.rekordbox) rbPaths.push(item.path);
      if (item.trashFile) {
        const stillInRb = item.sources.includes("rb") && !item.removeFrom.rekordbox;
        const stillInSr = item.sources.includes("sr") && !item.removeFrom.serato;
        if (stillInRb || stillInSr) {
          const fname = item.path.split("/").pop() || item.path;
          warnings.push(`Skipped trash: "${fname}" — still referenced by ${stillInRb ? "RB" : ""}${stillInRb && stillInSr ? "+" : ""}${stillInSr ? "SR" : ""}`);
        } else {
          trashPaths.push(item.path);
        }
      }
    }
    const res: ApplyResult = {
      seratoRemoved: 0, rekordboxExportPath: null, rekordboxRemoved: 0,
      filesTrashed: 0, errors: [...warnings], backupPaths: [],
    };
    let srBackupDir: string | null = null;
    let rbBackupDir: string | null = null;
    let cadenceSnap: string | null = null;
    const trashedPaths: string[] = [];
    try {
      if (srPaths.length > 0) {
        try {
          const sr = await invoke<{ serato_backup_dir: string | null; cadence_snapshot: string | null; serato_db_removed: number; errors: string[] }>(
            "remove_serato_track_refs", { paths: srPaths });
          res.seratoRemoved = sr.serato_db_removed;
          srBackupDir = sr.serato_backup_dir ?? null;
          if (!cadenceSnap) cadenceSnap = sr.cadence_snapshot ?? null;
          if (sr.serato_backup_dir) res.backupPaths.push(sr.serato_backup_dir);
          res.errors.push(...sr.errors);
        } catch (e: any) { res.errors.push(`Serato: ${e?.message || e}`); }
      }
      if (rbPaths.length > 0) {
        try {
          const rb = await invoke<{ export_path: string; tracks_removed: number; backup_path: string | null; errors: string[] }>(
            "export_rekordbox_cleanup_xml", { request: { paths_to_remove: rbPaths } });
          res.rekordboxExportPath = rb.export_path;
          res.rekordboxRemoved = rb.tracks_removed;
          rbBackupDir = rb.backup_path ?? null;
          if (rb.backup_path) res.backupPaths.push(rb.backup_path);
          res.errors.push(...rb.errors);
        } catch (e: any) { res.errors.push(`Rekordbox: ${e?.message || e}`); }
      }
      if (trashPaths.length > 0) {
        try {
          const tr = await invoke<{ files_trashed: string[]; files_trash_failed: string[]; errors: string[] }>(
            "trash_audio_files", { request: { paths: trashPaths, source: "both", also_remove_refs: false } });
          res.filesTrashed = tr.files_trashed.length;
          trashedPaths.push(...tr.files_trashed);
          res.errors.push(...tr.errors);
        } catch (e: any) { res.errors.push(`Trash: ${e?.message || e}`); }
      }
      setDupApply(res);
      setBucket([]);
      setDupPhase("done");
      // Persist last-apply record
      persistLastApply({
        lastApplyAt: new Date().toISOString(),
        cadenceBackupPath: cadenceSnap,
        seratoBackupDir: srBackupDir,
        rekordboxBackupDir: rbBackupDir,
        rekordboxExportPath: res.rekordboxExportPath,
        trashedFiles: trashedPaths,
        summary: { seratoRemoved: res.seratoRemoved, rekordboxRemoved: res.rekordboxRemoved, filesTrashed: res.filesTrashed },
      });
    } catch (e: any) {
      setDupError(e?.message || String(e));
      setDupPhase("review");
    }
  }, [bucket, persistLastApply]);

  // Apply all duplicate cleanup actions
  const applyDupActions = useCallback(async () => {
    setDupPhase("applying");
    setDupError(null);
    // Collect paths by operation
    const srPaths: string[] = [];
    const rbPaths: string[] = [];
    const trashPaths: string[] = [];
    for (const [cid, dec] of Object.entries(dupActions)) {
      const cluster = dupClusters.find(c => c.id === cid);
      if (!cluster) continue;
      for (const [idx, rem] of Object.entries(dec.removals)) {
        const track = cluster.tracks[parseInt(idx)];
        if (!track) continue;
        if (rem.removeFromSr) srPaths.push(track.file_path);
        if (rem.removeFromRb) rbPaths.push(track.file_path);
        if (rem.moveToTrash)  trashPaths.push(track.file_path);
      }
    }
    const res: ApplyResult = {
      seratoRemoved: 0, rekordboxExportPath: null, rekordboxRemoved: 0,
      filesTrashed: 0, errors: [], backupPaths: [],
    };
    let srBackupDir2: string | null = null;
    let rbBackupDir2: string | null = null;
    let cadenceSnap2: string | null = null;
    const trashedPaths2: string[] = [];
    try {
      // 1. Serato removal
      if (srPaths.length > 0) {
        try {
          const sr = await invoke<{
            serato_backup_dir: string | null; cadence_snapshot: string | null;
            serato_db_removed: number; errors: string[];
          }>("remove_serato_track_refs", { paths: srPaths });
          res.seratoRemoved = sr.serato_db_removed;
          srBackupDir2 = sr.serato_backup_dir ?? null;
          if (!cadenceSnap2) cadenceSnap2 = sr.cadence_snapshot ?? null;
          if (sr.serato_backup_dir) res.backupPaths.push(sr.serato_backup_dir);
          res.errors.push(...sr.errors);
        } catch (e: any) { res.errors.push(`Serato: ${e?.message || e}`); }
      }
      // 2. Rekordbox XML export
      if (rbPaths.length > 0) {
        try {
          const rb = await invoke<{
            export_path: string; tracks_removed: number;
            backup_path: string | null; errors: string[];
          }>("export_rekordbox_cleanup_xml", { request: { paths_to_remove: rbPaths } });
          res.rekordboxExportPath = rb.export_path;
          res.rekordboxRemoved = rb.tracks_removed;
          rbBackupDir2 = rb.backup_path ?? null;
          if (rb.backup_path) res.backupPaths.push(rb.backup_path);
          res.errors.push(...rb.errors);
        } catch (e: any) { res.errors.push(`Rekordbox: ${e?.message || e}`); }
      }
      // 3. Trash files
      if (trashPaths.length > 0) {
        try {
          const tr = await invoke<{
            files_trashed: string[]; files_trash_failed: string[]; errors: string[];
          }>("trash_audio_files", { request: { paths: trashPaths, source: "both", also_remove_refs: false } });
          res.filesTrashed = tr.files_trashed.length;
          trashedPaths2.push(...tr.files_trashed);
          res.errors.push(...tr.errors);
        } catch (e: any) { res.errors.push(`Trash: ${e?.message || e}`); }
      }
      setDupApply(res);
      setDupPhase("done");
      // Persist last-apply record
      persistLastApply({
        lastApplyAt: new Date().toISOString(),
        cadenceBackupPath: cadenceSnap2,
        seratoBackupDir: srBackupDir2,
        rekordboxBackupDir: rbBackupDir2,
        rekordboxExportPath: res.rekordboxExportPath,
        trashedFiles: trashedPaths2,
        summary: { seratoRemoved: res.seratoRemoved, rekordboxRemoved: res.rekordboxRemoved, filesTrashed: res.filesTrashed },
      });
    } catch (e: any) {
      setDupError(e?.message || String(e));
      setDupPhase("review");
    }
  }, [dupActions, dupClusters, persistLastApply]);

  // Count total removals across all clusters
  const dupRemovalCount = Object.values(dupActions).reduce((sum, dec) => {
    return sum + Object.values(dec.removals).filter(r => r.removeFromRb || r.removeFromSr || r.moveToTrash).length;
  }, 0);

  // ── Duplicates drilldown ────────────────────────────────────
  if (activeView === "health-duplicates") {
    const cluster = dupClusters[selCluster];
    const action  = cluster ? dupActions[cluster.id] : undefined;

    return (
      <div className="hp-dup-root">
        {/* Header bar */}
        <div className="hp-dup-header">
          <button className="hp-dup-back" onClick={() => onNavigate("health-overview")} title="Back">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </button>
          <div className="hp-dup-header-title">Duplicates</div>
          <div className="hp-dup-header-meta">
            {dupPhase === "review" && `${dupClusters.length} clusters · ${dupTotalScanned.toLocaleString()} scanned`}
            {dupPhase === "scanning" && "Scanning…"}
          </div>
          {dupPhase === "review" && dupClusters.length > 0 && (
            <button
              className={`hp-drill-btn hp-drill-btn-secondary hp-auto-btn${showAutoClean ? " active" : ""}`}
              onClick={() => setShowAutoClean(s => !s)}
            >
              Auto Clean…
            </button>
          )}
          {lastApply && (
            <button
              className="hp-drill-btn hp-drill-btn-secondary hp-restore-btn"
              onClick={() => { setShowRestoreModal(true); setRestoreResult(null); setRestoreTrash(false); }}
            >
              Restore Previous
              <span className="hp-restore-ts">
                {new Date(lastApply.lastApplyAt).toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
              </span>
            </button>
          )}
        </div>

        {/* Idle — prompt to scan */}
        {dupPhase === "idle" && (
          <div className="hp-dup-empty">
            <div className="hp-dup-empty-icon">❏</div>
            <div className="hp-dup-empty-title">Find Duplicate Tracks</div>
            <div className="hp-dup-empty-desc">
              Scan your Rekordbox and Serato libraries for identical tracks across different file paths.
            </div>
            {dupError && <div className="hp-dup-error">{dupError}</div>}
            <button className="hp-drill-btn hp-drill-btn-primary" onClick={startDupScan}>
              Scan for Duplicates
            </button>
          </div>
        )}

        {/* Scanning */}
        {dupPhase === "scanning" && (
          <div className="hp-dup-empty">
            <div className="hp-dup-spinner" />
            <div className="hp-dup-empty-title">Scanning Libraries…</div>
            <div className="hp-dup-empty-desc">
              Comparing tracks across Rekordbox and Serato by title, artist, BPM, key, and duration.
            </div>
          </div>
        )}

        {/* Applying */}
        {dupPhase === "applying" && (
          <div className="hp-dup-empty">
            <div className="hp-dup-spinner" />
            <div className="hp-dup-empty-title">Applying Changes…</div>
            <div className="hp-dup-empty-desc">
              Backing up databases, removing references, and cleaning up files.
            </div>
          </div>
        )}

        {/* Auto Clean panel */}
        {showAutoClean && dupPhase === "review" && (
          <div className="hp-auto-panel">
            <div className="hp-auto-panel-head">
              <span className="hp-auto-panel-title">Auto Clean Mode</span>
              <button className="hp-dup-back" onClick={() => setShowAutoClean(false)} title="Close">
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M4 4L12 12M12 4L4 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
              </button>
            </div>
            <div className="hp-auto-modes">
              {([
                { key: "conservative" as const, label: "Conservative", desc: "Remove from library only — never trash files" },
                { key: "balanced" as const, label: "Balanced", desc: "Remove + trash when safe (all refs removed)" },
                { key: "aggressive" as const, label: "Aggressive", desc: "Trash more aggressively — safety checks still apply" },
              ]).map(m => (
                <label key={m.key} className={`hp-auto-mode${autoCleanMode === m.key ? " active" : ""}`}>
                  <input type="radio" name="autoCleanMode" checked={autoCleanMode === m.key}
                    onChange={() => setAutoCleanMode(m.key)} />
                  <div>
                    <div className="hp-auto-mode-label">{m.label}</div>
                    <div className="hp-auto-mode-desc">{m.desc}</div>
                  </div>
                </label>
              ))}
            </div>
            <button className="hp-drill-btn hp-drill-btn-primary" onClick={() => autoClean(autoCleanMode)}>
              Fill Bucket
            </button>
          </div>
        )}

        {/* Review — cluster list + detail */}
        {dupPhase === "review" && dupClusters.length > 0 && !bucketView && (
          <div className="hp-dup-body">
            {/* Cluster sidebar */}
            <div className="hp-dup-sidebar">
              <div className="hp-dup-sidebar-head">
                <span className="hp-dup-sidebar-count">{dupClusters.length}</span> clusters
              </div>
              <div className="hp-dup-sidebar-list">
                {dupClusters.map((c, i) => (
                  <div
                    key={c.id}
                    className={`hp-dup-cluster-item${i === selCluster ? " active" : ""}`}
                    onClick={() => setSelCluster(i)}
                  >
                    <div className="hp-dup-cluster-name">{c.tracks[0]?.title || "Unknown"}</div>
                    <div className="hp-dup-cluster-meta">
                      {c.tracks[0]?.artist || "Unknown"} · {c.tracks.length} copies
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Detail panel */}
            <div className="hp-dup-detail">
              {cluster && action && (
                <>
                  <div className="hp-dup-detail-head">
                    <div className="hp-dup-detail-title">{cluster.tracks[0]?.title}</div>
                    <div className="hp-dup-detail-artist">{cluster.tracks[0]?.artist}</div>
                  </div>
                  <div className="hp-dup-candidates">
                    {cluster.tracks.map((t, i) => {
                      const isKeep = action.keepIdx === i;
                      const rem    = action.removals[i];
                      const inBucket = !isKeep && bucketSet.has(`${cluster.id}:${i}`);
                      return (
                        <div key={i} className={`hp-dup-candidate${isKeep ? " keep" : ""}${inBucket ? " bucketed" : ""}`}>
                          {/* Keep radio */}
                          <div className="hp-dup-keep-col">
                            <label className="hp-dup-radio" title="Keep this copy">
                              <input
                                type="radio"
                                name={`keep-${cluster.id}`}
                                checked={isKeep}
                                onChange={() => changeKeep(cluster.id, i)}
                              />
                              <span className="hp-dup-radio-mark" />
                              <span className="hp-dup-keep-label">{isKeep ? "Keep" : ""}</span>
                            </label>
                          </div>

                          {/* Track info */}
                          <div className="hp-dup-info">
                            <div className="hp-dup-info-row">
                              <span className="hp-dup-info-bpm">{t.bpm || "—"} BPM</span>
                              <span className="hp-dup-info-key">{t.key || "—"}</span>
                              <span className="hp-dup-info-dur">{t.duration || "—"}</span>
                              {t.bitrate && <span className="hp-dup-info-br">{t.bitrate}k</span>}
                            </div>
                            <div className="hp-dup-info-path" title={t.file_path}>
                              {t.file_path.split("/").slice(-2).join("/")}
                            </div>
                            <div className="hp-dup-badges">
                              {t.sources.map(s => (
                                <span key={s} className={`hp-dup-badge hp-dup-badge-${s}`}>
                                  {s === "rb" ? "RB" : "SR"}
                                </span>
                              ))}
                            </div>
                          </div>

                          {/* Removal toggles — only for non-kept tracks */}
                          {!isKeep && rem && (
                            <div className="hp-dup-remove-col">
                              {t.sources.includes("rb") && (
                                <label className="hp-dup-toggle">
                                  <input type="checkbox" checked={rem.removeFromRb}
                                    onChange={() => toggleRemoval(cluster.id, i, "removeFromRb")} />
                                  <span className="hp-dup-toggle-label">Remove from RB</span>
                                </label>
                              )}
                              {t.sources.includes("sr") && (
                                <label className="hp-dup-toggle">
                                  <input type="checkbox" checked={rem.removeFromSr}
                                    onChange={() => toggleRemoval(cluster.id, i, "removeFromSr")} />
                                  <span className="hp-dup-toggle-label">Remove from SR</span>
                                </label>
                              )}
                              <label className="hp-dup-toggle hp-dup-toggle-trash">
                                <input type="checkbox" checked={rem.moveToTrash}
                                  onChange={() => toggleRemoval(cluster.id, i, "moveToTrash")} />
                                <span className="hp-dup-toggle-label">Trash file</span>
                              </label>
                              <button
                                className={`hp-bucket-add-btn${inBucket ? " active" : ""}`}
                                onClick={() => inBucket
                                  ? removeFromBucket(cluster.id, i)
                                  : addToBucket(cluster.id, i, t)}
                              >
                                {inBucket ? "− Bucket" : "+ Bucket"}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {/* Bottom action bar */}
              <div className="hp-dup-actionbar">
                {dupError && <div className="hp-dup-error">{dupError}</div>}
                <div className="hp-dup-actionbar-summary">
                  {dupRemovalCount} track{dupRemovalCount !== 1 ? "s" : ""} will be affected
                </div>
                <div className="hp-dup-actionbar-btns">
                  <button className="hp-drill-btn hp-drill-btn-secondary" onClick={startDupScan}>
                    Re-scan
                  </button>
                  <button
                    className="hp-drill-btn hp-drill-btn-primary"
                    disabled={dupRemovalCount === 0}
                    onClick={applyDupActions}
                  >
                    Apply Cleanup
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Bucket review */}
        {dupPhase === "review" && dupClusters.length > 0 && bucketView && (
          <div className="hp-bucket-review">
            <div className="hp-bucket-review-head">
              <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => setBucketView(false)}>
                ← Clusters
              </button>
              <span className="hp-bucket-review-title">Review Bucket</span>
              <span className="hp-bucket-review-count">{bucket.length} item{bucket.length !== 1 ? "s" : ""}</span>
            </div>
            <div className="hp-bucket-review-list">
              {bucket.length === 0 ? (
                <div className="hp-dup-empty" style={{ padding: 40 }}>
                  <div className="hp-dup-empty-title">Bucket is Empty</div>
                  <div className="hp-dup-empty-desc">
                    Add items from the cluster view or use Auto Clean to fill the bucket.
                  </div>
                </div>
              ) : (
                bucket.map(item => {
                  const bCluster = dupClusters.find(c => c.id === item.clusterId);
                  const bTrack   = bCluster?.tracks[item.trackIdx];
                  return (
                    <div key={`${item.clusterId}:${item.trackIdx}`} className="hp-bucket-item">
                      <div className="hp-bucket-item-info">
                        <div className="hp-bucket-item-title">{bTrack?.title || "Unknown"}</div>
                        <div className="hp-bucket-item-artist">{bTrack?.artist || ""}</div>
                        <div className="hp-bucket-item-path" title={item.path}>
                          {item.path.split("/").slice(-2).join("/")}
                        </div>
                      </div>
                      <div className="hp-bucket-item-toggles">
                        {item.sources.includes("rb") && (
                          <label className="hp-dup-toggle">
                            <input type="checkbox" checked={item.removeFrom.rekordbox}
                              onChange={() => toggleBucketItem(item.clusterId, item.trackIdx, "rekordbox")} />
                            <span className="hp-dup-toggle-label">RB</span>
                          </label>
                        )}
                        {item.sources.includes("sr") && (
                          <label className="hp-dup-toggle">
                            <input type="checkbox" checked={item.removeFrom.serato}
                              onChange={() => toggleBucketItem(item.clusterId, item.trackIdx, "serato")} />
                            <span className="hp-dup-toggle-label">SR</span>
                          </label>
                        )}
                        <label className="hp-dup-toggle hp-dup-toggle-trash">
                          <input type="checkbox" checked={item.trashFile}
                            onChange={() => toggleBucketItem(item.clusterId, item.trackIdx, "trash")} />
                          <span className="hp-dup-toggle-label">Trash</span>
                        </label>
                      </div>
                      <button className="hp-bucket-remove-btn"
                        onClick={() => removeFromBucket(item.clusterId, item.trackIdx)}
                        title="Remove from bucket">✕</button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Bucket bar */}
        {dupPhase === "review" && (bucket.length > 0 || bucketView) && (
          <div className="hp-bucket-bar">
            <div className="hp-bucket-bar-info">
              <span className="hp-bucket-bar-num">{bucket.length}</span>
              {" "}item{bucket.length !== 1 ? "s" : ""} in bucket
            </div>
            <div className="hp-bucket-bar-btns">
              {!bucketView && (
                <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => setBucketView(true)}>
                  Review Bucket
                </button>
              )}
              <button className="hp-drill-btn hp-drill-btn-secondary" onClick={clearBucket}>
                Clear
              </button>
              <button className="hp-drill-btn hp-drill-btn-primary" disabled={bucket.length === 0} onClick={applyBucket}>
                Apply Bucket
              </button>
            </div>
          </div>
        )}

        {/* Done — results */}
        {dupPhase === "done" && (
          <div className="hp-dup-empty">
            {dupApply ? (
              <>
                <div className="hp-dup-done-icon">✓</div>
                <div className="hp-dup-empty-title">Cleanup Complete</div>
                <div className="hp-dup-results-grid">
                  {dupApply.seratoRemoved > 0 && (
                    <div className="hp-dup-result-row">
                      <span className="hp-dup-badge hp-dup-badge-sr">SR</span>
                      <span>{dupApply.seratoRemoved} track{dupApply.seratoRemoved !== 1 ? "s" : ""} removed</span>
                    </div>
                  )}
                  {dupApply.rekordboxRemoved > 0 && (
                    <div className="hp-dup-result-row">
                      <span className="hp-dup-badge hp-dup-badge-rb">RB</span>
                      <span>{dupApply.rekordboxRemoved} track{dupApply.rekordboxRemoved !== 1 ? "s" : ""} removed via XML</span>
                    </div>
                  )}
                  {dupApply.rekordboxExportPath && (
                    <div className="hp-dup-result-row hp-dup-result-path">
                      Import this XML in Rekordbox:<br/>
                      <code>{dupApply.rekordboxExportPath}</code>
                    </div>
                  )}
                  {dupApply.filesTrashed > 0 && (
                    <div className="hp-dup-result-row">
                      🗑 {dupApply.filesTrashed} file{dupApply.filesTrashed !== 1 ? "s" : ""} moved to Trash
                    </div>
                  )}
                  {dupApply.backupPaths.length > 0 && (
                    <div className="hp-dup-result-row hp-dup-result-path">
                      Backups: {dupApply.backupPaths.length} saved
                    </div>
                  )}
                  {dupApply.errors.length > 0 && (
                    <div className="hp-dup-result-row hp-dup-result-errors">
                      {dupApply.errors.length} warning{dupApply.errors.length !== 1 ? "s" : ""}:
                      {dupApply.errors.slice(0, 3).map((e, i) => <div key={i} className="hp-dup-error-line">{e}</div>)}
                    </div>
                  )}
                </div>
                <div className="hp-drill-actions">
                  <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => { setDupPhase("idle"); setDupApply(null); setDupClusters([]); }}>
                    Done
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="hp-dup-done-icon">✓</div>
                <div className="hp-dup-empty-title">No Duplicates Found</div>
                <div className="hp-dup-empty-desc">
                  Scanned {dupTotalScanned.toLocaleString()} tracks — your library is clean!
                </div>
                <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => { setDupPhase("idle"); onNavigate("health-overview"); }}>
                  Back to Overview
                </button>
              </>
            )}
          </div>
        )}

        {/* ── Restore Previous modal ─────────────────────────── */}
        {showRestoreModal && lastApply && (
          <div className="hp-restore-overlay" onClick={() => !restoring && setShowRestoreModal(false)}>
            <div className="hp-restore-dialog" onClick={e => e.stopPropagation()}>
              {!restoreResult ? (
                <>
                  <div className="hp-restore-dialog-title">Restore previous state?</div>
                  <div className="hp-restore-dialog-body">
                    <p>
                      This will attempt to undo the cleanup applied on{" "}
                      <strong>{new Date(lastApply.lastApplyAt).toLocaleString()}</strong>.
                    </p>
                    {lastApply.seratoBackupDir && (
                      <div className="hp-restore-item">
                        <span className="hp-dup-badge hp-dup-badge-sr">SR</span>
                        Restore Serato database from backup
                      </div>
                    )}
                    {(lastApply.rekordboxBackupDir || lastApply.rekordboxExportPath) && (
                      <div className="hp-restore-item">
                        <span className="hp-dup-badge hp-dup-badge-rb">RB</span>
                        Rekordbox: manual re-import required (encrypted DB)
                      </div>
                    )}
                    {lastApply.trashedFiles.length > 0 && (
                      <label className="hp-restore-trash-toggle">
                        <input type="checkbox" checked={restoreTrash} onChange={() => setRestoreTrash(v => !v)} />
                        <span>Also attempt to restore {lastApply.trashedFiles.length} file{lastApply.trashedFiles.length !== 1 ? "s" : ""} from Trash</span>
                      </label>
                    )}
                    <p className="hp-restore-note">
                      Backups are best-effort. Some changes may not be fully reversible.
                    </p>
                  </div>
                  <div className="hp-restore-actions">
                    <button className="hp-restore-btn-cancel" onClick={() => setShowRestoreModal(false)} disabled={restoring}>
                      Cancel
                    </button>
                    <button className="hp-restore-btn-confirm" onClick={doRestore} disabled={restoring}>
                      {restoring ? "Restoring…" : "Restore"}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="hp-restore-dialog-title">
                    {restoreResult.ok ? "Restore Complete" : "Restore Completed with Issues"}
                  </div>
                  <div className="hp-restore-dialog-body">
                    {restoreResult.messages.map((m, i) => (
                      <div key={i} className={`hp-restore-msg${m.toLowerCase().includes("error") || m.toLowerCase().includes("failed") ? " hp-restore-msg-err" : ""}`}>
                        {m}
                      </div>
                    ))}
                  </div>
                  <div className="hp-restore-actions">
                    <button className="hp-restore-btn-confirm" onClick={() => setShowRestoreModal(false)}>
                      Done
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Drill-down placeholder for other sub-views
  if (activeView !== "health-overview") {
    const card = CARDS.find(c => c.view === activeView);
    const resultCard = RESULT_CARDS.find(c => c.view === activeView);
    const descriptions: Record<string, string> = {
      "health-quality": `${counts.quality} tracks below 192kbps. Upgrade to lossless or higher bitrate versions.`,
      "health-missing-tags": `${counts.missingTags} tracks missing artist, title, or genre metadata.`,
      "health-missing-files": `${counts.missingFiles} tracks in your library point to files that no longer exist on disk.`,
      "health-orphans": `${counts.orphans} audio files found on disk that aren't in any DJ library database.`,
    };
    return (
      <div className="hp-drilldown">
        <div className="glass-card" style={{ padding: 32, textAlign: "center", maxWidth: 480, width: "100%" }}>
          <div style={{ fontSize: 36, marginBottom: 16, opacity: 0.4 }}>
            {resultCard?.icon || "◎"}
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>
            {card?.label || "Details"}
          </div>
          <div style={{ fontSize: 13, color: "rgba(255,255,255,0.4)", maxWidth: 360, margin: "0 auto 20px", lineHeight: 1.6 }}>
            {descriptions[activeView] || "This panel is ready to be built."}
          </div>
          <div className="hp-drill-actions">
            <button className="hp-drill-btn hp-drill-btn-primary">
              Fix Now
            </button>
            <button className="hp-drill-btn hp-drill-btn-secondary" onClick={() => onNavigate("health-overview")}>
              Back to overview
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>

      {/* ── Idle — vinyl hero welcome screen ── */}
      {scan.status === "idle" && (
        <div className="hp-welcome" ref={welcomeRef}>
          {/* Rich background */}
          <div className="hp-welcome-bg" />

          {/* Vinyl with parallax */}
          <VinylHero containerRef={welcomeRef} />

          {/* Text block */}
          <div className="hp-welcome-body">
            <div className="hp-welcome-eyebrow">Your Library</div>
            <h1 className="hp-welcome-title">Ready to Analyze</h1>
            <p className="hp-welcome-subtitle">
              {totalTracks > 0
                ? <><strong>{totalTracks.toLocaleString()}</strong> tracks across your DJ libraries</>
                : "Connect a library to get started"}
            </p>

            {/* What gets checked */}
            <div className="hp-welcome-checks">
              {["Duplicate tracks", "Low quality audio", "Missing metadata", "Missing files", "Orphaned tracks"].map(label => (
                <div key={label} className="hp-check-row">
                  <div className="hp-check-dot" />
                  <span>{label}</span>
                </div>
              ))}
            </div>

            <button className="hp-welcome-btn" onClick={onStartScan}>
              Analyze Library
            </button>
          </div>

          {/* NadUka brand stamp — bottom right corner */}
          <div className="hp-naduka-stamp">
            <img src="/src/assets/naduka-logo-white.png" alt="NadUka" className="hp-naduka-logo" />
          </div>
        </div>
      )}

      {/* ── Scanning ── */}
      {scan.status === "running" && (
        <div className="hp-scan">
          <ScanRing progress={scan.progress} />
          <div className="hp-scan-label">
            <div className="hp-scan-title">Scanning your library</div>
            <div className="hp-scan-phase">{scan.phase}</div>
          </div>
          <div className="hp-scan-hint">
            Feel free to explore — the scan continues in the background.
          </div>
        </div>
      )}

      {/* ── Results — mockup-style layout ── */}
      {isDone && (() => {
        const healthScore = totalTracks > 0
          ? Math.max(0, Math.round(100 - (total / totalTracks) * 300))
          : 76;
        return (
          <div style={{ flex: 1, overflowY: "auto", padding: 28, position: "relative", zIndex: 1 }}>
            {/* Hero: Vinyl + ScoreRing + text */}
            <div className="glass-card" style={{ marginBottom: 20 }}>
              <div className="health-hero">
                <ResultsVinyl />
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 20, marginBottom: 8 }}>
                    <ScoreRing score={Math.max(20, Math.min(99, healthScore))} />
                    <div>
                      <div className="health-hero-title">Library Health</div>
                      <div className="health-hero-sub">
                        Your library is in {healthScore >= 80 ? "great" : healthScore >= 60 ? "good" : "fair"} shape.
                        {" "}{total.toLocaleString()} items need attention — mostly
                        missing tags and a handful of duplicate files.
                      </div>
                    </div>
                  </div>
                  <button className="health-btn" onClick={onStartScan}>Run Full Analysis</button>
                </div>
              </div>
            </div>

            {/* Health cards grid */}
            <div className="health-grid" style={{ marginBottom: 24 }}>
              {RESULT_CARDS.map(card => (
                <div key={card.view} className="glass-card health-card"
                  onClick={() => onNavigate(card.view)}
                >
                  <div className="health-card-icon" style={{
                    background: `${card.color}14`,
                    border: `1px solid ${card.color}22`,
                    color: card.color,
                  }}>{card.icon}</div>
                  <div className="health-card-val" style={{ color: card.color }}>{counts[card.key]}</div>
                  <div className="health-card-label">{card.label}</div>
                </div>
              ))}
            </div>

            {/* Most Played Tracks */}
            {topTracks.length > 0 && (
              <div className="tracks-section">
                <div className="glass-card" style={{ padding: "18px 0 6px" }}>
                  <div style={{ padding: "0 20px 10px" }}>
                    <span className="section-title">Most Played Tracks</span>
                  </div>
                  <table className="mini-track-table">
                    <thead>
                      <tr>
                        <th style={{ paddingLeft: 20 }}>#</th>
                        <th>Title</th><th>Artist</th><th>BPM</th><th>Key</th>
                      </tr>
                    </thead>
                    <tbody>
                      {topTracks.slice(0, 5).map((t, i) => (
                        <tr key={i}>
                          <td style={{ paddingLeft: 20, color: "rgba(255,255,255,0.25)", fontWeight: 600 }}>{i + 1}</td>
                          <td className="mini-track-title">{t.title}</td>
                          <td>{t.artist}</td>
                          <td style={{ fontVariantNumeric: "tabular-nums" }}>{t.bpm}</td>
                          <td><span style={{
                            padding: "2px 8px", borderRadius: 5, fontSize: 11, fontWeight: 700,
                            background: "rgba(200,80,180,0.1)", color: "rgba(200,80,180,0.8)",
                            border: "1px solid rgba(200,80,180,0.15)",
                          }}>{t.key}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}
