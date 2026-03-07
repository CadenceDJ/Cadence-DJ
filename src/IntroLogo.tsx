import { useEffect, useRef, useState } from "react";
import "./IntroLogo.css";
import transitionSoundUrl from "./assets/transition.wav?url";

interface IntroLogoProps {
  onDone: () => void;
}

const TOTAL_DUR = 3800;
const SOUND_AT  = 2600;
const EXIT_AT   = 3200;

function useStarfield(canvasRef: React.RefObject<HTMLCanvasElement | null>) {
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf: number;
    const startTime = performance.now();
    const STAR_COUNT = 220;
    const stars = Array.from({ length: STAR_COUNT }, () => ({
      x: Math.random(), y: Math.random(),
      r: Math.random() * 1.4 + 0.2,
      speed: Math.random() * 0.00008 + 0.00002,
      opacity: Math.random() * 0.6 + 0.2,
      twinkleOffset: Math.random() * Math.PI * 2,
      twinkleSpeed: Math.random() * 0.8 + 0.3,
    }));
    const resize = () => {
      canvas.width  = window.innerWidth  * devicePixelRatio;
      canvas.height = window.innerHeight * devicePixelRatio;
      canvas.style.width  = window.innerWidth  + "px";
      canvas.style.height = window.innerHeight + "px";
    };
    resize();
    window.addEventListener("resize", resize);
    const draw = (now: number) => {
      const elapsed = (now - startTime) / 1000;
      const W = canvas.width, H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      const fadeIn = Math.min(elapsed / 1.2, 1);
      stars.forEach(s => {
        const tw = 0.5 + 0.5 * Math.sin(elapsed * s.twinkleSpeed + s.twinkleOffset);
        const alpha = s.opacity * tw * fadeIn;
        const y = (s.y + elapsed * s.speed) % 1;
        ctx.beginPath();
        ctx.arc(s.x * W, y * H, s.r * devicePixelRatio, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(200,215,255,${alpha})`;
        ctx.fill();
      });
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
  }, [canvasRef]);
}

function playSound() {
  try {
    const AudioCtx = window.AudioContext
      || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const play = () => {
      fetch(transitionSoundUrl)
        .then(r => r.arrayBuffer())
        .then(buf => ctx.decodeAudioData(buf))
        .then(decoded => {
          const src = ctx.createBufferSource();
          src.buffer = decoded;
          src.playbackRate.value = 0.88;
          const gain = ctx.createGain();
          gain.gain.value = 0.42;
          src.connect(gain);
          gain.connect(ctx.destination);
          src.onended = () => ctx.close().catch(() => {});
          src.start(ctx.currentTime);
        }).catch(() => {});
    };
    ctx.state === "suspended" ? ctx.resume().then(play).catch(() => {}) : play();
  } catch {}
}

export default function IntroLogo({ onDone }: IntroLogoProps) {
  const canvasRef  = useRef<HTMLCanvasElement>(null);
  const soundFired = useRef(false);
  const [phase, setPhase] = useState<"in" | "hold" | "out">("in");

  useStarfield(canvasRef);

  useEffect(() => {
    const t1 = setTimeout(() => setPhase("hold"), 800);
    const t2 = setTimeout(() => {
      if (!soundFired.current) { soundFired.current = true; playSound(); }
    }, SOUND_AT);
    const t3 = setTimeout(() => setPhase("out"), EXIT_AT);
    const t4 = setTimeout(() => onDone(), TOTAL_DUR);
    return () => [t1, t2, t3, t4].forEach(clearTimeout);
  }, [onDone]);

  return (
    <div className={`intro-wrap intro-${phase}`}>
      <canvas ref={canvasRef} className="intro-stars" aria-hidden />
      <div className="intro-bloom" aria-hidden />
      <div className="intro-lockup">
        <div className="intro-wordmark" aria-label="Cadence">
          {"Cadence".split("").map((ch, i) => (
            <span key={i} className="intro-letter" style={{ "--li": i } as React.CSSProperties}>
              {ch}
            </span>
          ))}
        </div>
        <div className="intro-line" aria-hidden />
      </div>
    </div>
  );
}
