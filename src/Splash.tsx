import { useEffect, useState, useCallback, useRef } from "react";
import "./Splash.css";
import splashChimeUrl from "./assets/splash-chime.wav?url";

interface SplashProps {
  onDone: () => void;
  onPreload?: () => Promise<void>;
}

const MIN_SPLASH_MS   = 6000;   // minimum time before "ready" state appears
const MAX_SPLASH_MS   = 15000;  // hard cap
const EXIT_DURATION   = 600;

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
          src.start(ctx.currentTime);
        })
        .catch(() => {});
    };
    ctx.state === "suspended" ? ctx.resume().then(play).catch(() => {}) : play();
  } catch (_) {}
}

const LOAD_MESSAGES = [
  { text: "Warming up the decks…",                     at: 0    },
  { text: "Crate digging at light speed…",             at: 1500 },
  { text: "Checking your library taste…",              at: 2800 },
  { text: "Taste check complete. Solid.",              at: 3800 },
  { text: "Found that track from that party in 2019.", at: 4800 },
  { text: "Consulting the Camelot Wheel…",             at: 5500 },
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
      glowRef.current.style.left = `${e.clientX}px`;
      glowRef.current.style.top = `${e.clientY}px`;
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
          <svg width="72" height="72" viewBox="0 0 72 72" fill="none">
            <rect x="16" y="24" width="7" height="24" rx="3.5" fill="#E8A93E" opacity=".9"/>
            <rect x="27" y="30" width="7" height="14" rx="3.5" fill="#D85C74" opacity=".6"/>
            <rect x="38" y="18" width="7" height="32" rx="3.5" fill="#C47AAC"/>
            <rect x="49" y="26" width="7" height="20" rx="3.5" fill="#6656B2" opacity=".75"/>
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
