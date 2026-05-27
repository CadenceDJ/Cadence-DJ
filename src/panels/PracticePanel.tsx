/**
 * PracticePanel — two-track comparison with transition guidance.
 * Load tracks A and B, see compatibility, get mix point suggestions.
 */
import { useState, useMemo, useRef, useCallback, useEffect } from "react";
import { loadAudioBlob } from "../lib/loadAudioBlob";
import { camelotColor, isKeyCompatible, toCamelot, getCompatibleKeys } from "../camelot";
import "./PracticePanel.css";
import BetaNote from "../components/BetaNote";

interface TrackSlot {
  title: string;
  artist: string;
  bpm: string;
  key: string;
  genre: string;
  energy: number | null;
  filePath: string;
}

export default function PracticePanel({ libraryTracks }: { libraryTracks: { title: string; artist: string; bpm: string; key: string; genre: string; energy?: number | null; file_path?: string; filePath?: string }[] }) {
  const [trackA, setTrackA] = useState<TrackSlot | null>(null);
  const [trackB, setTrackB] = useState<TrackSlot | null>(null);
  const [searchA, setSearchA] = useState("");
  const [searchB, setSearchB] = useState("");
  const [pickingSlot, setPickingSlot] = useState<"A" | "B" | null>(null);

  // Search results — show suggestions when search is empty and slot is being picked
  const searchResults = useMemo(() => {
    if (!pickingSlot) return [];
    const q = (pickingSlot === "A" ? searchA : searchB).toLowerCase().trim();
    if (!q) {
      // Show recent/popular tracks as quick suggestions when search is empty
      const otherTrack = pickingSlot === "A" ? trackB : trackA;
      if (otherTrack) {
        // If one track is loaded, suggest compatible tracks
        const compatKeys = new Set(getCompatibleKeys(otherTrack.key));
        const compatible = libraryTracks.filter(t => compatKeys.has(toCamelot(t.key)));
        if (compatible.length > 0) return compatible.slice(0, 8);
      }
      // Otherwise show first 8 tracks with BPM data as suggestions
      return libraryTracks.filter(t => t.bpm && parseFloat(t.bpm) > 0).slice(0, 8);
    }
    return libraryTracks
      .filter(t => `${t.title} ${t.artist}`.toLowerCase().includes(q))
      .slice(0, 12);
  }, [searchA, searchB, pickingSlot, libraryTracks, trackA, trackB]);

  const selectTrack = (t: typeof libraryTracks[0]) => {
    const slot: TrackSlot = {
      title: t.title, artist: t.artist, bpm: t.bpm, key: t.key,
      genre: t.genre, energy: t.energy ?? null,
      filePath: t.file_path || t.filePath || "",
    };
    if (pickingSlot === "A") { setTrackA(slot); setSearchA(""); }
    else { setTrackB(slot); setSearchB(""); }
    setPickingSlot(null);
  };

  // Compatibility analysis
  const analysis = useMemo(() => {
    if (!trackA || !trackB) return null;

    const bpmA = parseFloat(trackA.bpm) || 0;
    const bpmB = parseFloat(trackB.bpm) || 0;

    // Key compatibility
    const keyCompat = trackA.key && trackB.key ? isKeyCompatible(trackA.key, trackB.key) : false;

    // BPM delta
    const bpmDelta = bpmA > 0 && bpmB > 0 ? Math.abs(bpmA - bpmB) : 0;
    const bpmRatio = bpmA > 0 && bpmB > 0 ? Math.min(bpmA, bpmB) / Math.max(bpmA, bpmB) : 0;

    // Overall score
    let score = 0;
    if (keyCompat) score += 40;
    if (bpmRatio > 0) score += Math.round(bpmRatio * 30);
    if (trackA.genre && trackB.genre && trackA.genre.toLowerCase() === trackB.genre.toLowerCase()) score += 15;
    if (trackA.energy != null && trackB.energy != null) {
      score += Math.max(0, 15 - Math.round(Math.abs(trackA.energy - trackB.energy) / 7));
    }

    // Transition suggestion
    let suggestion = "";
    let transType = "";
    if (bpmDelta <= 2 && keyCompat) {
      suggestion = "Perfect blend — smooth harmonic transition";
      transType = "blend";
    } else if (bpmDelta <= 4 && keyCompat) {
      suggestion = "Easy mix — slight tempo adjustment, keys compatible";
      transType = "blend";
    } else if (bpmDelta <= 2 && !keyCompat) {
      suggestion = "BPM matched — use EQ to transition between keys";
      transType = "eq-swap";
    } else if (bpmDelta > 8) {
      suggestion = "Large BPM gap — use a breakdown or cut transition";
      transType = "cut";
    } else {
      suggestion = "Moderate mix — adjust tempo gradually during transition";
      transType = "blend";
    }

    return { keyCompat, bpmDelta, bpmRatio, score, suggestion, transType };
  }, [trackA, trackB]);

  // ── Audio playback ──
  const audioARef = useRef<HTMLAudioElement | null>(null);
  const audioBRef = useRef<HTMLAudioElement | null>(null);
  const [playingA, setPlayingA] = useState(false);
  const [playingB, setPlayingB] = useState(false);
  const [crossfade, setCrossfade] = useState(50); // 0=full A, 100=full B

  // Apply crossfade volumes
  useEffect(() => {
    if (audioARef.current) audioARef.current.volume = Math.max(0, Math.min(1, (100 - crossfade) / 100));
    if (audioBRef.current) audioBRef.current.volume = Math.max(0, Math.min(1, crossfade / 100));
  }, [crossfade]);

  const togglePlayA = useCallback(async () => {
    if (!trackA?.filePath) return;
    if (playingA) {
      audioARef.current?.pause();
      setPlayingA(false);
    } else {
      try {
        if (!audioARef.current) {
          const blobUrl = await loadAudioBlob(trackA.filePath);
          const audio = new Audio(blobUrl);
          audio.volume = (100 - crossfade) / 100;
          audio.onended = () => setPlayingA(false);
          audio.onerror = () => { setPlayingA(false); };
          audioARef.current = audio;
        }
        audioARef.current.play().catch(() => setPlayingA(false));
        setPlayingA(true);
      } catch {
        setPlayingA(false);
      }
    }
  }, [trackA, playingA, crossfade]);

  const togglePlayB = useCallback(async () => {
    if (!trackB?.filePath) return;
    if (playingB) {
      audioBRef.current?.pause();
      setPlayingB(false);
    } else {
      try {
        if (!audioBRef.current) {
          const blobUrl = await loadAudioBlob(trackB.filePath);
          const audio = new Audio(blobUrl);
          audio.volume = crossfade / 100;
          audio.onended = () => setPlayingB(false);
          audio.onerror = () => { setPlayingB(false); };
          audioBRef.current = audio;
        }
        audioBRef.current.play().catch(() => setPlayingB(false));
        setPlayingB(true);
      } catch {
        setPlayingB(false);
      }
    }
  }, [trackB, playingB, crossfade]);

  // Cleanup on track change
  useEffect(() => {
    if (audioARef.current) { audioARef.current.pause(); audioARef.current = null; setPlayingA(false); }
  }, [trackA?.filePath]);
  useEffect(() => {
    if (audioBRef.current) { audioBRef.current.pause(); audioBRef.current = null; setPlayingB(false); }
  }, [trackB?.filePath]);

  return (
    <div className="pr-root">
      <BetaNote>Practice is in preview. Compatibility analysis, key matching, and audio preview are available now; full deck transitions and guided practice flows are coming in a future update.</BetaNote>
      <div className="pr-header">
        {/* Title owned by top toolbar */}
        <p className="pr-subtitle">Compare two tracks and plan your transition.</p>
      </div>

      <div className="pr-decks">
        {/* Deck A */}
        <div className={`pr-deck${trackA ? " pr-deck-loaded" : ""}`}>
          <div className="pr-deck-label">A</div>
          {trackA ? (
            <div className="pr-deck-info">
              <div className="pr-deck-title">{trackA.title}</div>
              <div className="pr-deck-artist">{trackA.artist}</div>
              <div className="pr-deck-meta">
                <span className="pr-deck-bpm">{trackA.bpm} BPM</span>
                <span className="pr-deck-key" style={{ color: camelotColor(trackA.key) }}>{trackA.key}</span>
                {trackA.genre && <span className="pr-deck-genre">{trackA.genre}</span>}
                {trackA.energy != null && <span className="pr-deck-energy">⚡ {trackA.energy}%</span>}
              </div>
              <div className="pr-deck-controls">
                <button className="pr-deck-play" onClick={togglePlayA} title={playingA ? "Pause A" : "Play A"} aria-label={playingA ? "Pause deck A" : "Play deck A"}>
                  {playingA ? "⏸" : "▶"}
                </button>
                <button className="pr-deck-change" onClick={() => { setPickingSlot("A"); setSearchA(""); }}>Change</button>
              </div>
            </div>
          ) : (
            <div className="pr-deck-empty">
              <input
                className="pr-search"
                placeholder="Search for Track A..."
                value={searchA}
                onChange={e => { setSearchA(e.target.value); setPickingSlot("A"); }}
                onFocus={() => setPickingSlot("A")}
              />
            </div>
          )}
        </div>

        {/* Compatibility indicator + Crossfader */}
        <div className="pr-compat">
          {analysis ? (
            <>
              <div className={`pr-compat-score pr-compat-${analysis.score >= 70 ? "great" : analysis.score >= 40 ? "good" : "risky"}`}>
                {analysis.score}
              </div>
              <div className="pr-compat-label">
                {analysis.score >= 70 ? "Great Mix" : analysis.score >= 40 ? "Workable" : "Challenging"}
              </div>
            </>
          ) : (
            <div className="pr-compat-empty">vs</div>
          )}
          {trackA && trackB && (
            <div className="pr-crossfader">
              <span className="pr-cf-label">A</span>
              <input type="range" min={0} max={100} value={crossfade} onChange={e => setCrossfade(parseInt(e.target.value))} className="pr-cf-slider" title="Crossfader" />
              <span className="pr-cf-label">B</span>
            </div>
          )}
        </div>

        {/* Deck B */}
        <div className={`pr-deck${trackB ? " pr-deck-loaded" : ""}`}>
          <div className="pr-deck-label">B</div>
          {trackB ? (
            <div className="pr-deck-info">
              <div className="pr-deck-title">{trackB.title}</div>
              <div className="pr-deck-artist">{trackB.artist}</div>
              <div className="pr-deck-meta">
                <span className="pr-deck-bpm">{trackB.bpm} BPM</span>
                <span className="pr-deck-key" style={{ color: camelotColor(trackB.key) }}>{trackB.key}</span>
                {trackB.genre && <span className="pr-deck-genre">{trackB.genre}</span>}
                {trackB.energy != null && <span className="pr-deck-energy">⚡ {trackB.energy}%</span>}
              </div>
              <div className="pr-deck-controls">
                <button className="pr-deck-play" onClick={togglePlayB} title={playingB ? "Pause B" : "Play B"} aria-label={playingB ? "Pause deck B" : "Play deck B"}>
                  {playingB ? "⏸" : "▶"}
                </button>
                <button className="pr-deck-change" onClick={() => { setPickingSlot("B"); setSearchB(""); }}>Change</button>
              </div>
            </div>
          ) : (
            <div className="pr-deck-empty">
              <input
                className="pr-search"
                placeholder="Search for Track B..."
                value={searchB}
                onChange={e => { setSearchB(e.target.value); setPickingSlot("B"); }}
                onFocus={() => setPickingSlot("B")}
              />
            </div>
          )}
        </div>
      </div>

      {/* Search results dropdown */}
      {pickingSlot && searchResults.length > 0 && (
        <div className="pr-search-results">
          {!(pickingSlot === "A" ? searchA : searchB).trim() && (
            <div className="pr-search-hint">
              {(pickingSlot === "A" ? trackB : trackA) ? "Compatible tracks" : "Pick a track to start"}
            </div>
          )}
          {searchResults.map((t, i) => (
            <button key={i} className="pr-search-item" onClick={() => selectTrack(t)}>
              <span className="pr-search-title">{t.artist} — {t.title}</span>
              <span className="pr-search-meta">
                {t.bpm && t.bpm !== "0" && <span>{t.bpm} BPM</span>}
                {t.key && <span style={{ color: camelotColor(t.key) }}>{t.key}</span>}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Analysis panel */}
      {analysis && trackA && trackB && (
        <div className="pr-analysis">
          <div className="pr-analysis-title">Transition Analysis</div>

          <div className="pr-analysis-grid">
            <div className="pr-analysis-item">
              <span className="pr-analysis-label">Key</span>
              <span className={`pr-analysis-value ${analysis.keyCompat ? "pr-val-good" : "pr-val-warn"}`}>
                {analysis.keyCompat ? "Compatible ✓" : "Incompatible"}
              </span>
              <span className="pr-analysis-detail">
                {trackA.key} → {trackB.key}
              </span>
            </div>

            <div className="pr-analysis-item">
              <span className="pr-analysis-label">BPM</span>
              <span className={`pr-analysis-value ${analysis.bpmDelta <= 4 ? "pr-val-good" : analysis.bpmDelta <= 8 ? "pr-val-warn" : "pr-val-bad"}`}>
                {analysis.bpmDelta === 0 ? "Matched" : `${analysis.bpmDelta > 0 ? "+" : ""}${analysis.bpmDelta.toFixed(1)} BPM`}
              </span>
              <span className="pr-analysis-detail">
                {trackA.bpm} → {trackB.bpm}
              </span>
            </div>

            <div className="pr-analysis-item">
              <span className="pr-analysis-label">Transition</span>
              <span className="pr-analysis-value pr-val-neutral">
                {analysis.transType === "blend" ? "Blend" : analysis.transType === "cut" ? "Cut" : "EQ Swap"}
              </span>
            </div>

            <div className="pr-analysis-item pr-analysis-item-wide">
              <span className="pr-analysis-label">Recommendation</span>
              <span className="pr-analysis-suggestion">{analysis.suggestion}</span>
            </div>
          </div>

          {/* Camelot Wheel — visual harmonic compatibility */}
          {trackA.key && trackB.key && (
            <div className="pr-camelot-section">
              <div className="pr-analysis-title" style={{ marginTop: 16 }}>Harmonic Wheel</div>
              <CamelotMiniWheel keyA={trackA.key} keyB={trackB.key} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Mini Camelot Wheel for harmonic visualization ──
const WHEEL_LABELS: [string, string][] = [
  ["1A","1B"],["2A","2B"],["3A","3B"],["4A","4B"],["5A","5B"],["6A","6B"],
  ["7A","7B"],["8A","8B"],["9A","9B"],["10A","10B"],["11A","11B"],["12A","12B"],
];

function CamelotMiniWheel({ keyA, keyB }: { keyA: string; keyB: string }) {
  const camA = toCamelot(keyA);
  const camB = toCamelot(keyB);
  const compatA = getCompatibleKeys(keyA);
  const isCompat = isKeyCompatible(keyA, keyB);

  const cx = 90, cy = 90;
  const rOuter = 78, rInner = 50, rLabel = 64;

  return (
    <div className="pr-camelot-wheel-wrap">
      <svg width="180" height="180" viewBox="0 0 180 180">
        {WHEEL_LABELS.map(([aKey, bKey], i) => {
          const angle = (i * 30 - 90) * (Math.PI / 180);
          const nextAngle = ((i + 1) * 30 - 90) * (Math.PI / 180);

          // Outer ring = B (major), Inner ring = A (minor)
          const segments = [
            { key: bKey, r1: rOuter, r2: rInner + 2, label: bKey },
            { key: aKey, r1: rInner, r2: 22, label: aKey },
          ];

          return segments.map(seg => {
            const isTrackA = seg.key === camA;
            const isTrackB = seg.key === camB;
            const isCompatible = compatA.has(seg.key);

            // Path for arc segment
            const x1 = cx + seg.r1 * Math.cos(angle);
            const y1 = cy + seg.r1 * Math.sin(angle);
            const x2 = cx + seg.r1 * Math.cos(nextAngle);
            const y2 = cy + seg.r1 * Math.sin(nextAngle);
            const x3 = cx + seg.r2 * Math.cos(nextAngle);
            const y3 = cy + seg.r2 * Math.sin(nextAngle);
            const x4 = cx + seg.r2 * Math.cos(angle);
            const y4 = cy + seg.r2 * Math.sin(angle);

            const d = `M${x1},${y1} A${seg.r1},${seg.r1} 0 0,1 ${x2},${y2} L${x3},${y3} A${seg.r2},${seg.r2} 0 0,0 ${x4},${y4} Z`;

            const color = camelotColor(seg.key);
            let opacity = 0.15;
            let stroke = "none";
            let strokeWidth = 0;
            if (isTrackA || isTrackB) { opacity = 0.9; stroke = "#fff"; strokeWidth = 2; }
            else if (isCompatible) { opacity = 0.45; }

            // Label position
            const midAngle = (angle + nextAngle) / 2;
            const labelR = seg.r1 === rOuter ? rLabel + 10 : rLabel - 24;
            const lx = cx + labelR * Math.cos(midAngle);
            const ly = cy + labelR * Math.sin(midAngle);

            return (
              <g key={seg.key}>
                <path d={d} fill={color} opacity={opacity} stroke={stroke} strokeWidth={strokeWidth} />
                <text x={lx} y={ly} textAnchor="middle" dominantBaseline="central"
                  fill={isTrackA || isTrackB ? "#fff" : "rgba(255,255,255,0.4)"}
                  fontSize={isTrackA || isTrackB ? 9 : 7} fontWeight={isTrackA || isTrackB ? 700 : 400}
                >
                  {seg.key.replace(/([AB])$/, "$1")}
                </text>
              </g>
            );
          });
        })}
        {/* Center label */}
        <text x={cx} y={cy - 4} textAnchor="middle" fill={isCompat ? "var(--status-ok)" : "#f87171"} fontSize={10} fontWeight={700}>
          {isCompat ? "MATCH" : "CLASH"}
        </text>
        <text x={cx} y={cy + 8} textAnchor="middle" fill="rgba(255,255,255,0.35)" fontSize={7}>
          {camA} → {camB}
        </text>
      </svg>
    </div>
  );
}
