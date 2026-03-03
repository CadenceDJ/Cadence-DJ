import { useEffect, useState } from "react";
import "./Splash.css";
import splashChimeUrl from "./assets/splash-chime.wav?url";

interface SplashProps {
  onDone: () => void;
  onPreload?: () => Promise<void>;  // async work that must finish before leaving splash
}

const MIN_SPLASH_MS   = 2800;   // minimum visual time
const MAX_SPLASH_MS   = 15000;  // hard cap — don't wait forever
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

// 18 messages × ~1.5s each ≈ 28s — every message lands, nothing lingers
const LOAD_MESSAGES = [
  { text: "Warming up the decks…",                                    at: 0     },
  { text: "Crate digging at light speed…",                            at: 1600  },
  { text: "Checking if Aphex Twin is in your library…",               at: 3200  },
  { text: "He's not. That's okay.",                                   at: 4900  },
  { text: "Neither is Burial. We checked twice.",                     at: 6400  },
  { text: "Checking for any Kanye albums…",                           at: 7900  },
  { text: "None found. Library quality: excellent.",                  at: 9400  },
  { text: "Compiling your life choices in 128 BPM…",                 at: 11000 },
  { text: "Found it. That track you forgot about.",                   at: 12600 },
  { text: "The one from that party in 2019.",                         at: 14000 },
  { text: "The one that WENT OFF at 3am.",                            at: 15400 },
  { text: "Calculating 127 possible transitions…",                    at: 16800 },
  { text: "Downloading unreleased IDs…",                              at: 18100 },
  { text: "Just kidding.",                                            at: 19400 },
  { text: "Running final quality check on your taste…",              at: 20800 },
  { text: "Taste check complete. Solid.",                             at: 22200 },
  { text: "Consulting the Camelot Wheel one last time…",             at: 23800 },
  { text: "Ready when you are.",                                     at: 25400 },
];

export default function Splash({ onDone, onPreload }: SplashProps) {
  const [exiting,   setExiting]   = useState(false);
  const [glaring,   setGlaring]   = useState(false);
  const [msgIndex,  setMsgIndex]  = useState(0);

  useEffect(() => {
    let cancelled = false;

    // Track two conditions: minimum animation time + data preload
    let minTimePassed = false;
    let dataReady     = !onPreload;  // if no preload fn, data is "ready" immediately

    const doExit = () => {
      if (cancelled || !(minTimePassed && dataReady)) return;
      setGlaring(true);
      setTimeout(() => {
        if (cancelled) return;
        setExiting(true);
        if (!_splashSoundPlayed) { _splashSoundPlayed = true; playSplashChime(); }
      }, 200);
      setTimeout(() => { if (!cancelled) onDone(); }, 200 + EXIT_DURATION);
    };

    // Cycle through fun loading messages
    const msgTimers = LOAD_MESSAGES.slice(1).map((m, i) =>
      setTimeout(() => { if (!cancelled) setMsgIndex(i + 1); }, m.at)
    );

    // Minimum visual time
    const minTimer = setTimeout(() => { minTimePassed = true; doExit(); }, MIN_SPLASH_MS);

    // Hard cap — don't wait longer than MAX_SPLASH_MS no matter what
    const maxTimer = setTimeout(() => {
      minTimePassed = true; dataReady = true; doExit();
    }, MAX_SPLASH_MS);

    // Start preloading data
    if (onPreload) {
      onPreload()
        .then(() => { dataReady = true; doExit(); })
        .catch(() => { dataReady = true; doExit(); });  // proceed even on error
    }

    return () => {
      cancelled = true;
      msgTimers.forEach(clearTimeout);
      clearTimeout(minTimer);
      clearTimeout(maxTimer);
    };
  }, [onDone, onPreload]);

  return (
    <div className={`splash${exiting ? " splash-out" : ""}`}>
      <div className="splash-orb a" />
      <div className="splash-orb b" />
      <div className="splash-ring" />
      <div className="splash-ring" />
      <div className="splash-ring" />

      <div className="splash-content">
        <div className="splash-mark">
          <svg width="72" height="72" viewBox="0 0 72 72" fill="none">
            <defs>
              <linearGradient id="splashBars" x1="0" y1="0" x2="72" y2="72" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#ff6b35"/>
                <stop offset="50%" stopColor="#c850b4"/>
                <stop offset="100%" stopColor="#783cdc"/>
              </linearGradient>
            </defs>
            <rect x="16" y="24" width="7" height="24" rx="3.5" fill="url(#splashBars)" opacity=".9"/>
            <rect x="27" y="30" width="7" height="14" rx="3.5" fill="url(#splashBars)" opacity=".6"/>
            <rect x="38" y="18" width="7" height="32" rx="3.5" fill="url(#splashBars)"/>
            <rect x="49" y="26" width="7" height="20" rx="3.5" fill="url(#splashBars)" opacity=".75"/>
          </svg>
        </div>
        <div className="splash-wordmark">Cadence</div>
        <div className="splash-tagline">Your music. Your rules.</div>
      </div>

      <div className="splash-bar-wrap">
        <div className="splash-bar" />
      </div>
      <div className="splash-bar-label" key={msgIndex}>
        {LOAD_MESSAGES[msgIndex].text}
      </div>

      {glaring && <div className="splash-glare" />}
    </div>
  );
}
