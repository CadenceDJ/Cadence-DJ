import { useState } from "react";
import "./PermissionsGate.css";
import allowSoundUrl from "./assets/allow-access.wav?url";

interface Props {
  onAllow: () => Promise<void>;
  onSkip:  () => void;
}

function playAllowSound(): Promise<void> {
  return new Promise(resolve => {
    try {
      const AudioCtx = window.AudioContext
        || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) { resolve(); return; }
      const ctx = new AudioCtx();
      const play = () => {
        fetch(allowSoundUrl)
          .then(r => r.arrayBuffer())
          .then(buf => ctx.decodeAudioData(buf))
          .then(decoded => {
            const src  = ctx.createBufferSource();
            src.buffer = decoded;
            src.playbackRate.value = 0.82;
            const gain = ctx.createGain();
            gain.gain.value = 0.32;
            src.connect(gain);
            gain.connect(ctx.destination);
            src.onended = () => resolve();
            src.start(ctx.currentTime);
          }).catch(() => resolve());
      };
      ctx.state === "suspended" ? ctx.resume().then(play).catch(() => resolve()) : play();
    } catch { resolve(); }
  });
}

interface Props {
  onAllow: () => Promise<void>;
  onSkip:  () => void;
}

/* Animated "C" logo background — 16 instances, varied depth layers */
const BG_LOGOS = Array.from({ length: 16 }, (_, i) => ({
  id: i,
  x:    (i * 13 + 5)  % 100,
  y:    (i * 19 + 8)  % 100,
  size: 60 + (i % 4) * 40,
  dur:  18 + (i % 6) * 6,
  delay: -(i * 3.1),
  rot:  (i * 22) % 360,
  layer: i % 3, // 0=far, 1=mid, 2=near
}));

export default function PermissionsGate({ onAllow, onSkip }: Props) {
  const [busy,    setBusy]    = useState(false);
  const [exiting, setExiting] = useState(false);

  const handleAllow = async () => {
    if (busy) return;
    setBusy(true);
    // Start exit animation immediately
    setTimeout(() => setExiting(true), 80);
    // Sound fires when Cadence wordmark finishes settling (~1650ms after click)
    setTimeout(() => playAllowSound(), 1050);
    // Transition after card exit animation completes
    setTimeout(async () => {
      await onAllow();
      setBusy(false);
    }, 420);
  };

  return (
    <div className="pgate">
      {/* Animated background orbs */}
      <div className="pgate-bg" aria-hidden>
        <div className="pgate-orb a" />
        <div className="pgate-orb b" />

        {/* Floating Cadence "C" logo collage */}
        <div className="pgate-logo-bg" aria-hidden>
          {BG_LOGOS.map(l => (
            <div
              key={l.id}
              className={`pgate-logo-tile pgate-tile-l${l.layer}`}
              style={{
                left: `${l.x}%`,
                top:  `${l.y}%`,
                width: `${l.size}px`,
                height: `${l.size}px`,
                animationDuration: `${l.dur}s`,
                animationDelay: `${l.delay}s`,
                "--tile-rot": `${l.rot}deg`,
              } as React.CSSProperties}
            >
              <svg viewBox="0 0 64 72" fill="none" xmlns="http://www.w3.org/2000/svg">
                <defs>
                  <linearGradient id={`cg${l.id}`} x1="0" y1="0" x2="64" y2="72" gradientUnits="userSpaceOnUse">
                    <stop offset="0%"   stopColor="#6090ff"/>
                    <stop offset="50%"  stopColor="#a070ff"/>
                    <stop offset="100%" stopColor="#4060d0"/>
                  </linearGradient>
                </defs>
                <text
                  x="2" y="60"
                  fontFamily="-apple-system, 'SF Pro Display', sans-serif"
                  fontSize="68"
                  fontWeight="800"
                  letterSpacing="-3"
                  fill={`url(#cg${l.id})`}
                >C</text>
              </svg>
            </div>
          ))}
        </div>
      </div>

      <div className={`pgate-card${exiting ? " pgate-card-exit" : ""}`}>

        {/* Cadence "C" logo with integrated unlocked lock */}
        <div className="pgate-icon" aria-hidden>
          <svg width="52" height="52" viewBox="0 0 52 52" fill="none" xmlns="http://www.w3.org/2000/svg">
            {/* "C" letterform */}
            <text
              x="2" y="43"
              fontFamily="-apple-system, 'SF Pro Display', sans-serif"
              fontSize="46"
              fontWeight="800"
              letterSpacing="-2"
              fill="url(#cGrad)"
            >C</text>
            {/* Unlocked lock — top-right accent, integrated into the C */}
            <g transform="translate(30, 4)">
              {/* Shackle — open (tilted right) */}
              <path
                d="M4 11 V6 Q4 2 8 2 Q12 2 12 6 V8"
                stroke="rgba(255,255,255,0.90)"
                strokeWidth="2"
                strokeLinecap="round"
                fill="none"
              />
              {/* Lock body */}
              <rect x="1" y="11" width="14" height="10" rx="3"
                fill="rgba(10,132,255,0.55)"
                stroke="rgba(10,132,255,0.85)"
                strokeWidth="1.2"
              />
              {/* Keyhole dot */}
              <circle cx="8" cy="16.5" r="2" fill="rgba(255,255,255,0.92)"/>
            </g>
            <defs>
              <linearGradient id="cGrad" x1="0" y1="0" x2="52" y2="52" gradientUnits="userSpaceOnUse">
                <stop offset="0%"   stopColor="#6090ff"/>
                <stop offset="50%"  stopColor="#a070ff"/>
                <stop offset="100%" stopColor="#4060d0"/>
              </linearGradient>
            </defs>
          </svg>
        </div>

        <h2 className="pgate-title">Allow Cadence to Access<br/>Your DJ Libraries</h2>
        <p className="pgate-body">
          Cadence needs access to read your rekordbox and Serato libraries.
          If you choose to consolidate your files later, Cadence will ask for
          your approval before moving anything.
        </p>

        <div className="pgate-bullets" aria-label="What Cadence accesses">
          <div className="pgate-bullet">
            <span className="pgate-bullet-dot"/>
            <span>Library files are read-only until you approve changes</span>
          </div>
          <div className="pgate-bullet">
            <span className="pgate-bullet-dot"/>
            <span>File organization only happens with your explicit confirmation</span>
          </div>
          <div className="pgate-bullet">
            <span className="pgate-bullet-dot"/>
            <span>No data is ever sent or stored externally</span>
          </div>
        </div>

        <div className="pgate-actions">
          <button
            className="pgate-btn-allow"
            onClick={handleAllow}
            disabled={busy}
            autoFocus
          >
            {busy ? "Searching…" : "Allow Access"}
          </button>
          <button className="pgate-btn-skip" onClick={onSkip} disabled={busy}>
            Not now
          </button>
        </div>

        <p className="pgate-hint">
          Grant access later in System Settings → Privacy &amp; Security
        </p>

      </div>
    </div>
  );
}
