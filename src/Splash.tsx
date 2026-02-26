import { useEffect, useState, useRef } from "react";
import "./Splash.css";
import transitionSoundUrl from "./assets/transition.wav?url";

interface SplashProps {
  onDone: () => void;
}

const SPLASH_DURATION = 2800;   // 2.8 s — quick load
const SOUND_TRIGGER   = 2800;
const EXIT_DURATION   = 600;

function playTransitionSound() {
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
          const src        = ctx.createBufferSource();
          src.buffer       = decoded;
          src.playbackRate.value = 1.0;
          const gain       = ctx.createGain();
          gain.gain.value  = 0.42;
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

export default function Splash({ onDone }: SplashProps) {
  const [exiting,   setExiting]   = useState(false);
  const [glaring,   setGlaring]   = useState(false);
  const [msgIndex,  setMsgIndex]  = useState(0);
  const soundFired  = useRef(false);

  useEffect(() => {
    const msgTimers = LOAD_MESSAGES.slice(1).map((m, i) =>
      setTimeout(() => setMsgIndex(i + 1), m.at)
    );
    const soundTimer = setTimeout(() => {
      if (!soundFired.current) { soundFired.current = true; playTransitionSound(); }
    }, SOUND_TRIGGER);
    const glareTimer = setTimeout(() => setGlaring(true), SPLASH_DURATION - 200);
    const exitTimer  = setTimeout(() => setExiting(true), SPLASH_DURATION);
    const doneTimer  = setTimeout(() => onDone(), SPLASH_DURATION + EXIT_DURATION);
    return () => {
      msgTimers.forEach(clearTimeout);
      clearTimeout(soundTimer);
      clearTimeout(glareTimer);
      clearTimeout(exitTimer);
      clearTimeout(doneTimer);
    };
  }, [onDone]);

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
            <circle cx="36" cy="36" r="34" stroke="rgba(255,255,255,0.12)" strokeWidth="1.5"/>
            <circle cx="36" cy="36" r="28" stroke="rgba(255,255,255,0.07)" strokeWidth="1"/>
            <circle cx="36" cy="36" r="22" stroke="rgba(255,255,255,0.07)" strokeWidth="1"/>
            <circle cx="36" cy="36" r="16" stroke="rgba(255,255,255,0.07)" strokeWidth="1"/>
            <circle cx="36" cy="36" r="12" fill="url(#labelGrad)"/>
            <circle cx="36" cy="36" r="3"  fill="rgba(12,12,20,0.9)"/>
            <path d="M 18 28 A 18 18 0 0 1 44 20"
              stroke="rgba(255,255,255,0.18)" strokeWidth="1.5"
              strokeLinecap="round" fill="none"/>
            <defs>
              <radialGradient id="labelGrad" cx="40%" cy="35%" r="70%">
                <stop offset="0%"   stopColor="#1e6fff"/>
                <stop offset="100%" stopColor="#0a3fa8"/>
              </radialGradient>
            </defs>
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
