/**
 * WaveformRenderer — Lexicon-quality waveform with continuous frequency coloring.
 *
 * Single mirrored waveform rendered as filled paths (not individual bars).
 * Color segments blend green→yellow→red based on frequency energy.
 * Retina-aware, 60fps playback via offscreen canvas blit.
 */
import { useRef, useEffect, useState, useCallback } from "react";

// ── Types ──

export interface WaveformData {
  bass: number[]; mid: number[]; high: number[];
  duration_secs: number;
  source?: string;
  sub_bass?: number[];
  bass_narrow?: number[];
  low_mid?: number[];
  high_mid?: number[];
  high_narrow?: number[];
  spectral_centroid?: number[];
  rms_db?: number[];
  v2_slices?: number;
  peak?: number[];
  cache_version?: number;
}

export interface CuePoint {
  hot_cue: number;
  time_ms: number;
  loop_end_ms: number;
  kind: "cue" | "loop";
  color: string;
  label: string;
}

// ── Helpers ──

function prng(seed: number) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) & 0xffffffff; return (s >>> 0) / 4294967296; };
}

const CUE_COLORS = ["#28c840","#00c8ff","#ff2800","#ffa500","#c800ff","#ff00ff","#00ff80","#ffff00"];

/**
 * Cadence brand color blend with squared weights to prevent muddy mixing.
 * Bass → Brand Pink (216, 92, 116)
 * Mid  → Brand Orange (232, 169, 62)
 * High → Brand Cyan (0, 212, 255)
 */
function freqRGB(b: number, m: number, h: number): string {
  const sum = b + m + h + 1e-6;
  const bw = b / sum, mw = m / sum, hw = h / sum;
  // Square weights to sharpen color separation — prevents muddy brown
  const bw2 = bw * bw, mw2 = mw * mw, hw2 = hw * hw;
  const sum2 = bw2 + mw2 + hw2 + 1e-6;
  const bN = bw2 / sum2, mN = mw2 / sum2, hN = hw2 / sum2;
  const r = Math.round(216 * bN + 232 * mN + 0 * hN);
  const g = Math.round(92 * bN + 169 * mN + 212 * hN);
  const bv = Math.round(116 * bN + 62 * mN + 255 * hN);
  return `rgb(${r},${g},${bv})`;
}

function freqRGBA(b: number, m: number, h: number, a: number): string {
  const sum = b + m + h + 1e-6;
  const bw = b / sum, mw = m / sum, hw = h / sum;
  const bw2 = bw * bw, mw2 = mw * mw, hw2 = hw * hw;
  const sum2 = bw2 + mw2 + hw2 + 1e-6;
  const bN = bw2 / sum2, mN = mw2 / sum2, hN = hw2 / sum2;
  const r = Math.round(216 * bN + 232 * mN + 0 * hN);
  const g = Math.round(92 * bN + 169 * mN + 212 * hN);
  const bv = Math.round(116 * bN + 62 * mN + 255 * hN);
  return `rgba(${r},${g},${bv},${a})`;
}

// ═══════════════════════════════════════════════════════════════
//  WaveformBar — Lexicon-style continuous filled wave
// ═══════════════════════════════════════════════════════════════

export function WaveformBar({ seed, data, zoom = 1, zoomCenter = 0.5, playing = false, progressRef }: {
  seed: number;
  data?: WaveformData | null;
  zoom?: number;
  zoomCenter?: number;
  /** When true, uses progressRef for 60fps viewport scrolling instead of zoomCenter prop */
  playing?: boolean;
  /** Ref updated at 60fps during playback — used instead of zoomCenter when playing */
  progressRef?: React.RefObject<number>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [canvasSize, setCanvasSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setCanvasSize({ w: Math.round(width), h: Math.round(height) });
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  const [offscreenCanvas, setOffscreenCanvas] = useState<HTMLCanvasElement | null>(null);
  const lastDataRef = useRef<WaveformData | null>(null);
  const lastDprRef = useRef(0);

  // ── Pre-render full waveform (source-atop compositing) ──
  useEffect(() => {
    if (!data || data.bass.length === 0 || canvasSize.h === 0) return;
    const dpr = window.devicePixelRatio || 1;
    if (lastDataRef.current === data && offscreenCanvas && lastDprRef.current === dpr) return;

    if (import.meta.env.DEV) {
      console.log(`[waveform] rendering: source=${data.source}, points=${data.bass.length}, v2=${data.v2_slices ?? 0}`);
    }

    const numPts = data.bass.length;
    const physH = Math.round(canvasSize.h * dpr);
    const pxPerPt = 2;
    const physW = numPts * pxPerPt;

    const offscreen = document.createElement("canvas");
    offscreen.width = physW;
    offscreen.height = physH;
    const ctx = offscreen.getContext("2d");
    if (!ctx) return;

    // Resolve band data
    const hasV2 = data.v2_slices && data.v2_slices > 0 && data.sub_bass && data.sub_bass.length > 0;
    const bassArr = hasV2
      ? data.sub_bass!.map((v, i) => Math.min(1, v * 0.55 + (data.bass_narrow![i] ?? 0) * 0.45))
      : data.bass;
    const midArr = hasV2
      ? data.low_mid!.map((v, i) => Math.min(1, v * 0.5 + (data.high_mid![i] ?? 0) * 0.5))
      : data.mid;
    const highArr = hasV2 ? data.high_narrow! : data.high;
    const peakArr = data.peak && data.peak.length === numPts ? data.peak : null;

    const midY = physH >> 1;
    const halfH = midY - 1;
    ctx.clearRect(0, 0, physW, physH);

    // ── Compute total amplitude per point ──
    const amps = new Float32Array(numPts);
    for (let i = 0; i < numPts; i++) {
      let amp = Math.min(1, bassArr[i] + midArr[i] * 0.7 + highArr[i] * 0.45);
      if (peakArr) amp = Math.min(1, amp * 0.7 + peakArr[i] * 0.3);
      amps[i] = amp;
    }

    // ═══════════════════════════════════════════════════════════════
    //  PHASE 1: DRAW THE SHAPE ENVELOPE (MASK)
    //  Dual-mode: smooth filled envelope + dense vertical strokes.
    //  At zoom-out the smooth fill dominates. At zoom-in (>4x) the
    //  individual vertical strokes become visible — creating the raw,
    //  scratchy oscilloscope texture of Lexicon/Serato/rekordbox.
    // ═══════════════════════════════════════════════════════════════

    // Layer A: Smooth filled polygon envelope (visible at zoom-out)
    ctx.beginPath();
    ctx.moveTo(0, midY);
    for (let i = 0; i < numPts; i++) {
      ctx.lineTo(i * pxPerPt, midY - (amps[i] * halfH));
    }
    ctx.lineTo((numPts - 1) * pxPerPt, midY);
    ctx.closePath();
    ctx.fillStyle = "#ffffff";
    ctx.fill();

    // Bottom mirror: single continuous path, 40% opacity
    ctx.beginPath();
    ctx.moveTo(0, midY + 1);
    for (let i = 0; i < numPts; i++) {
      ctx.lineTo(i * pxPerPt, midY + 1 + (amps[i] * halfH * 0.85));
    }
    ctx.lineTo((numPts - 1) * pxPerPt, midY + 1);
    ctx.closePath();
    ctx.fillStyle = "rgba(255, 255, 255, 0.4)";
    ctx.fill();

    // ═══════════════════════════════════════════════════════════════
    //  PHASE 2: APPLY THE COLOR MAP (source-atop compositing)
    //  Color strips only stick to non-transparent pixels = the wave mask
    // ═══════════════════════════════════════════════════════════════

    ctx.globalCompositeOperation = "source-atop";

    // Gradient-based frequency coloring — creates a single smooth horizontal gradient
    // with a color stop at every data point. The browser natively interpolates between
    // stops, producing silky smooth color transitions with zero hard edges. Combined
    // with source-atop compositing, it clips to the wave shape perfectly.
    // This is how premium DJ apps achieve smooth waveform coloring from any data resolution.
    const grad = ctx.createLinearGradient(0, 0, physW, 0);
    for (let i = 0; i < numPts; i++) {
      grad.addColorStop(i / (numPts - 1 || 1), freqRGB(bassArr[i], midArr[i], highArr[i]));
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, physW, physH);

    // ═══════════════════════════════════════════════════════════════
    //  PHASE 3: CLEANUP
    // ═══════════════════════════════════════════════════════════════

    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fillRect(0, midY, physW, 1);

    setOffscreenCanvas(offscreen);
    lastDataRef.current = data;
    lastDprRef.current = dpr;
  }, [data, canvasSize.h]);

  // ── Blit helper: draws visible waveform portion to the on-screen canvas ──
  const blitRef = useRef<(center: number) => void>(() => {});
  const lastBlitCenter = useRef(-1);

  // Rebuild blit function when offscreen/canvas/size changes
  useEffect(() => {
    const canvas = canvasRef.current;
    const { w, h } = canvasSize;
    if (!canvas || w === 0 || h === 0) { blitRef.current = () => {}; return; }

    const dpr = window.devicePixelRatio || 1;
    const physW = Math.round(w * dpr);
    const physH = Math.round(h * dpr);
    canvas.width = physW;
    canvas.height = physH;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    const ctx = canvas.getContext("2d");
    if (!ctx) { blitRef.current = () => {}; return; }

    if (offscreenCanvas && data && data.bass.length > 0) {
      const off = offscreenCanvas;
      blitRef.current = (center: number) => {
        const visibleFrac = 1 / zoom;
        const halfVisible = visibleFrac / 2;
        const c = Math.max(halfVisible, Math.min(1 - halfVisible, center));
        const startFrac = c - halfVisible;
        const srcX = Math.round(startFrac * off.width);
        const srcW = Math.max(1, Math.round(visibleFrac * off.width));
        ctx.clearRect(0, 0, physW, physH);
        ctx.imageSmoothingEnabled = true; // Always smooth — prevents pixelated edges on downscale
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(off, srcX, 0, srcW, off.height, 0, 0, physW, physH);
      };
    } else {
      // Placeholder — draw once
      ctx.clearRect(0, 0, physW, physH);
      const midY = Math.round(physH / 2);
      const halfH = midY - 2;
      const rand = prng(seed);
      const numPts = 800;
      const gen = (base: number, ps: number, as2: number) =>
        Array.from({ length: numPts }, (_, i) => {
          const r = rand();
          return Math.min(1, Math.max(0.02, base + r * 0.5 + Math.sin((i / numPts) * Math.PI * (ps + r * 2)) * as2));
        });
      const bass = gen(0.3, 1.5, 0.4);
      const mid = gen(0.2, 3.0, 0.3);
      const high = gen(0.1, 5.0, 0.25);
      for (let i = 0; i < numPts; i++) {
        const x = Math.round((i / numPts) * physW);
        const amp = Math.min(1, bass[i] + mid[i] * 0.65 + high[i] * 0.4);
        const barH = Math.round(amp * halfH);
        if (barH < 1) continue;
        const bw = Math.max(1, Math.ceil(physW / numPts));
        ctx.fillStyle = "rgba(80,100,140,0.4)";
        ctx.fillRect(x, midY - barH, bw, barH);
        ctx.fillStyle = "rgba(80,100,140,0.22)";
        ctx.fillRect(x, midY + 1, bw, Math.round(barH * 0.7));
      }
      ctx.fillStyle = "rgba(255,255,255,0.04)";
      ctx.fillRect(0, midY, physW, 1);
      blitRef.current = () => {};
    }
    // Initial blit with current center
    lastBlitCenter.current = -1;
  }, [data, zoom, seed, canvasSize, offscreenCanvas]);

  // ── Static blit: when not playing, blit on zoomCenter or offscreen change ──
  useEffect(() => {
    if (playing) return; // rAF loop handles it
    blitRef.current(zoomCenter);
    lastBlitCenter.current = zoomCenter;
  }, [zoomCenter, playing, offscreenCanvas, zoom]);

  // ── 60fps blit loop during playback: reads progressRef directly ──
  useEffect(() => {
    if (!playing || !progressRef) return;
    let rafId = 0;
    const tick = () => {
      const center = progressRef.current ?? zoomCenter;
      // Only re-blit if center actually moved (saves GPU when paused at a position)
      if (Math.abs(center - lastBlitCenter.current) > 0.00005) {
        blitRef.current(center);
        lastBlitCenter.current = center;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, progressRef, zoomCenter]);

  // Detect empty/missing waveform data for diagnostic visibility
  const hasData = data && data.bass && data.bass.length > 0;
  if (data && !hasData) {
    console.warn("[WaveformBar] received waveform data with empty band arrays", {
      bassLen: data.bass?.length ?? 0,
      midLen: data.mid?.length ?? 0,
      highLen: data.high?.length ?? 0,
      source: data.source,
      cacheVersion: data.cache_version,
    });
  }

  return (
    <div ref={containerRef} style={{ width: "100%", height: "100%", position: "relative" }}>
      <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, display: "block" }} />
      {data && !hasData && (
        <div style={{
          position: "absolute", inset: 0, display: "flex",
          alignItems: "center", justifyContent: "center",
          color: "rgba(255,255,255,0.25)", fontSize: 11, fontWeight: 500,
          letterSpacing: "0.04em", pointerEvents: "none", userSelect: "none",
        }}>
          No waveform data
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  WaveformOverview — thin energy strip
// ═══════════════════════════════════════════════════════════════

export function WaveformOverview({ data, zoom, position, onClick, playing = false, progressRef }: {
  data: WaveformData;
  zoom: number;
  position: number;
  onClick: (pct: number) => void;
  playing?: boolean;
  progressRef?: React.RefObject<number>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      setSize({ w: Math.round(entry.contentRect.width), h: Math.round(entry.contentRect.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Pre-render energy bars (doesn't change with playback position)
  useEffect(() => {
    const { w, h } = size;
    if (w === 0 || h === 0 || data.bass.length === 0) { offscreenRef.current = null; return; }

    const dpr = window.devicePixelRatio || 1;
    const physW = Math.round(w * dpr);
    const physH = Math.round(h * dpr);

    const off = document.createElement("canvas");
    off.width = physW;
    off.height = physH;
    const ctx = off.getContext("2d");
    if (!ctx) return;

    const n = data.bass.length;
    const midY = physH >> 1;
    const halfH = midY - 1;
    const ptsPerPx = n / physW;

    for (let px = 0; px < physW; px++) {
      const i0 = Math.floor(px * ptsPerPx);
      const i1 = Math.min(n - 1, Math.floor((px + 1) * ptsPerPx));
      let maxAmp = 0, sumB = 0, sumM = 0, sumH = 0, cnt = 0;
      for (let j = i0; j <= i1; j++) {
        const b = data.bass[j], m = data.mid[j] ?? 0, hi = data.high[j] ?? 0;
        const amp = Math.min(1, b + m * 0.65 + hi * 0.4);
        if (amp > maxAmp) maxAmp = amp;
        sumB += b; sumM += m; sumH += hi; cnt++;
      }
      const barH = Math.round(maxAmp * halfH);
      if (barH < 1) continue;
      ctx.fillStyle = freqRGBA(sumB / cnt, sumM / cnt, sumH / cnt, 0.7);
      ctx.fillRect(px, midY - barH, 1, barH);
      ctx.fillStyle = freqRGBA(sumB / cnt, sumM / cnt, sumH / cnt, 0.35);
      ctx.fillRect(px, midY + 1, 1, Math.round(barH * 0.6));
    }
    offscreenRef.current = off;
  }, [data, size]);

  // Draw overlay (playhead + viewport indicator) — called at 60fps during playback
  const drawOverlay = useCallback((pos: number) => {
    const canvas = canvasRef.current;
    const off = offscreenRef.current;
    if (!canvas || !off) return;
    const { w, h } = { w: canvas.width, h: canvas.height };
    if (w === 0) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Blit pre-rendered energy bars
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(off, 0, 0);

    const dpr = window.devicePixelRatio || 1;

    // Playhead
    const ppx = Math.round(pos * w);
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.fillRect(ppx, 0, Math.max(1, dpr), h);

    // Viewport indicator
    const visibleFrac = 1 / zoom;
    const halfVisible = visibleFrac / 2;
    const center = Math.max(halfVisible, Math.min(1 - halfVisible, pos));
    const vpLeft = Math.round((center - halfVisible) * w);
    const vpWidth = Math.round(visibleFrac * w);
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(0, 0, vpLeft, h);
    ctx.fillRect(vpLeft + vpWidth, 0, w - vpLeft - vpWidth, h);
    ctx.strokeStyle = "rgba(255,255,255,0.4)";
    ctx.lineWidth = dpr;
    ctx.strokeRect(vpLeft, 0, vpWidth, h);
  }, [zoom]);

  // Initialize canvas size
  useEffect(() => {
    const canvas = canvasRef.current;
    const { w, h } = size;
    if (!canvas || w === 0 || h === 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
  }, [size]);

  // Static update when not playing
  useEffect(() => {
    if (playing) return;
    drawOverlay(position);
  }, [position, playing, drawOverlay]);

  // 60fps rAF loop during playback
  useEffect(() => {
    if (!playing || !progressRef) return;
    let lastPos = -1;
    let rafId = 0;
    const tick = () => {
      const pos = progressRef.current ?? position;
      if (Math.abs(pos - lastPos) > 0.0001) {
        drawOverlay(pos);
        lastPos = pos;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, progressRef, position, drawOverlay]);

  // Initial draw when offscreen is ready
  useEffect(() => {
    if (offscreenRef.current) drawOverlay(position);
  }, [offscreenRef.current, drawOverlay, position]);

  const handleClick = useCallback((e: React.MouseEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    onClick(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
  }, [onClick]);

  return (
    <div ref={containerRef} className="lp-deck-overview" onClick={handleClick}>
      <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, display: "block" }} />
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  HotCueRow
// ═══════════════════════════════════════════════════════════════

export function HotCueRow({ cues, duration, onSeek }: {
  cues?: CuePoint[];
  duration: number;
  onSeek: (timeSec: number) => void;
}) {
  if (!cues || cues.length === 0 || duration <= 0) return null;
  const hotCues = cues.filter(c => c.hot_cue >= 0).slice(0, 8);
  if (hotCues.length === 0) return null;

  return (
    <div className="wf-hotcue-row">
      {Array.from({ length: 8 }, (_, i) => {
        const cue = hotCues.find(c => c.hot_cue === i);
        if (!cue) return <button key={i} className="wf-hotcue-btn wf-hotcue-empty" disabled>{i + 1}</button>;
        const color = cue.color || CUE_COLORS[i % CUE_COLORS.length];
        return (
          <button key={i} className="wf-hotcue-btn" style={{ borderColor: color, color }}
            title={cue.label || `Hot Cue ${i + 1}`} aria-label={`Hot cue ${i + 1}`}
            onClick={() => onSeek(cue.time_ms / 1000)}>{i + 1}</button>
        );
      })}
    </div>
  );
}
