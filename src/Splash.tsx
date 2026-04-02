import { useEffect, useState, useCallback, useRef } from "react";
import "./Splash.css";
import splashChimeUrl from "./assets/splash-chime.wav?url";

interface SplashProps {
  onDone: () => void;
  onPreload?: () => Promise<void>;
}

const MIN_SPLASH_MS   = 600;    // minimum time before "ready" state appears
const MAX_SPLASH_MS   = 6000;   // hard cap
const EXIT_DURATION   = 300;

/* Module-level guard — survives React strict-mode double-mount */
let _splashSoundPlayed = false;

function playSplashChime() {
  try {
    const AudioCtx = window.AudioContext
      || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const play = () => {
      fetch(splashChimeUrl)
        .then(r => r.arrayBuffer())
        .then(buf => ctx.decodeAudioData(buf))
        .then(decoded => {
          const src        = ctx.createBufferSource();
          src.buffer       = decoded;
          src.playbackRate.value = 1.0;
          const gain       = ctx.createGain();
          gain.gain.value  = 0.6;
          src.connect(gain);
          gain.connect(ctx.destination);
          src.onended = () => ctx.close().catch(() => {}); // best-effort cleanup
          src.start(ctx.currentTime);
        })
        .catch(() => {}); // best-effort — splash sound is non-essential
    };
    ctx.state === "suspended" ? ctx.resume().then(play).catch(() => {}) : play(); // best-effort
  } catch (_) {} // best-effort — splash sound is non-essential
}

const LOAD_MESSAGES = [
  { text: "Warming up the decks…",             at: 0    },
  { text: "Crate digging at light speed…",     at: 800  },
  { text: "Checking your library taste…",      at: 1500 },
  { text: "Taste check complete. Solid.",      at: 2200 },
];

export default function Splash({ onDone, onPreload }: SplashProps) {
  const [exiting,   setExiting]   = useState(false);
  const [glaring,   setGlaring]   = useState(false);
  const [msgIndex,  setMsgIndex]  = useState(0);
  const [ready,     setReady]     = useState(false);  // data loaded + min time passed

  useEffect(() => {
    let cancelled = false;
    let minTimePassed = false;
    let dataReady     = !onPreload;

    const showReady = () => {
      if (cancelled || !(minTimePassed && dataReady)) return;
      setReady(true);
    };

    // Cycle through loading messages
    const msgTimers = LOAD_MESSAGES.slice(1).map((m, i) =>
      setTimeout(() => { if (!cancelled) setMsgIndex(i + 1); }, m.at)
    );

    // Minimum visual time
    const minTimer = setTimeout(() => { minTimePassed = true; showReady(); }, MIN_SPLASH_MS);

    // Hard cap
    const maxTimer = setTimeout(() => {
      minTimePassed = true; dataReady = true; showReady();
    }, MAX_SPLASH_MS);

    // Preload data
    if (onPreload) {
      onPreload()
        .then(() => { dataReady = true; showReady(); })
        .catch(() => { dataReady = true; showReady(); });
    }

    return () => {
      cancelled = true;
      msgTimers.forEach(clearTimeout);
      clearTimeout(minTimer);
      clearTimeout(maxTimer);
    };
  }, [onPreload]);

  // User clicks "Let's Go" — play chime, glare, exit
  const handleEnter = useCallback(() => {
    if (exiting) return;
    setGlaring(true);
    setTimeout(() => {
      setExiting(true);
      if (!_splashSoundPlayed) { _splashSoundPlayed = true; playSplashChime(); }
    }, 200);
    setTimeout(() => onDone(), 200 + EXIT_DURATION);
  }, [exiting, onDone]);

  const glowRef = useRef<HTMLDivElement>(null);
  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (glowRef.current) {
      glowRef.current.style.transform = `translate(${e.clientX - 300}px, ${e.clientY - 300}px) translateZ(0)`;
    }
  }, []);

  return (
    <div className={`splash${exiting ? " splash-out" : ""}${ready ? " splash-ready" : ""}`} onMouseMove={handleMouseMove}>
      <div className="splash-cursor-glow" ref={glowRef} />
      <div className="splash-orb a" />
      <div className="splash-orb b" />
      {ready && <div className="splash-orb c" />}
      <div className="splash-ring" />
      <div className="splash-ring" />
      <div className="splash-ring" />

      <div className="splash-content">
        <div className="splash-mark">
          <svg width="72" height="72" viewBox="0 0 512 512" fill="none">
            <defs>
              <linearGradient id="bar-shimmer" x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox">
                <stop offset="0%" stopColor="#E8A93E"/>
                <stop offset="33%" stopColor="#D85C74"/>
                <stop offset="66%" stopColor="#C47AAC"/>
                <stop offset="100%" stopColor="#6656B2"/>
              </linearGradient>
              <mask id="bar-mask">
                <rect x="64" y="119" width="75" height="274" rx="37" fill="white"/>
                <rect x="168" y="177" width="75" height="158" rx="37" fill="white"/>
                <rect x="272" y="75" width="75" height="362" rx="37" fill="white"/>
                <rect x="376" y="143" width="75" height="226" rx="37" fill="white"/>
              </mask>
            </defs>
            {/* Animated wave bars — staggered scaleY animation */}
            <rect className="splash-bar splash-bar-1" x="64" y="119" width="75" height="274" rx="37" fill="#E8A93E"/>
            <rect className="splash-bar splash-bar-2" x="168" y="177" width="75" height="158" rx="37" fill="#D85C74"/>
            <rect className="splash-bar splash-bar-3" x="272" y="75" width="75" height="362" rx="37" fill="#C47AAC"/>
            <rect className="splash-bar splash-bar-4" x="376" y="143" width="75" height="226" rx="37" fill="#6656B2"/>
            {/* Animated gradient overlay */}
            <rect className="splash-bar-shimmer" x="0" y="0" width="512" height="512" fill="url(#bar-shimmer)" mask="url(#bar-mask)" opacity="0"/>
          </svg>
        </div>
        <div className="splash-wordmark">Cadence</div>
        <div className="splash-tagline">Your music. Your rules.</div>

        {ready && !exiting && (
          <button className="splash-enter" onClick={handleEnter}>
            Let's Go
          </button>
        )}
      </div>

      {!ready && (
        <>
          <div className="splash-bar-wrap">
            <div className="splash-bar" />
          </div>
          <div className="splash-bar-label" key={msgIndex}>
            {LOAD_MESSAGES[msgIndex].text}
          </div>
        </>
      )}

      {glaring && <div className="splash-glare" />}
    </div>
  );
}
