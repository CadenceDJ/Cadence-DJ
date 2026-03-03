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

/* Floating bars-logo tiles for background depth */
const BG_LOGOS = Array.from({ length: 16 }, (_, i) => ({
  id: i,
  x:    (i * 13 + 5)  % 100,
  y:    (i * 19 + 8)  % 100,
  size: 60 + (i % 4) * 40,
  dur:  18 + (i % 6) * 6,
  delay: -(i * 3.1),
  rot:  (i * 22) % 360,
  layer: i % 3,
}));

export default function PermissionsGate({ onAllow, onSkip }: Props) {
  const [busy,    setBusy]    = useState(false);

  const handleAllow = async () => {
    if (busy) return;
    setBusy(true);
    playAllowSound();
    await onAllow();
    setBusy(false);
  };

  return (
    <div className="pgate">
      {/* Animated background orbs */}
      <div className="pgate-bg" aria-hidden>
        <div className="pgate-orb a" />
        <div className="pgate-orb b" />

        {/* Floating bars tiles */}
        <div className="pgate-logo-bg" aria-hidden>
          {BG_LOGOS.map(l => (
            <div
              key={l.id}
              className={`pgate-logo-tile pgate-tile-l${l.layer}`}
              style={{
                left: `${l.x}%`, top: `${l.y}%`,
                width: `${l.size}px`, height: `${l.size}px`,
                animationDuration: `${l.dur}s`,
                animationDelay: `${l.delay}s`,
                "--tile-rot": `${l.rot}deg`,
              } as React.CSSProperties}
            >
              {/* Mini bars logo tile */}
              <svg viewBox="0 0 72 72" fill="none">
                <defs>
                  <linearGradient id={`bg${l.id}`} x1="0" y1="0" x2="72" y2="72" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#ff6b35"/>
                    <stop offset="50%" stopColor="#c850b4"/>
                    <stop offset="100%" stopColor="#783cdc"/>
                  </linearGradient>
                </defs>
                <rect x="16" y="24" width="7" height="24" rx="3.5" fill={`url(#bg${l.id})`} opacity=".9"/>
                <rect x="27" y="30" width="7" height="14" rx="3.5" fill={`url(#bg${l.id})`} opacity=".6"/>
                <rect x="38" y="18" width="7" height="32" rx="3.5" fill={`url(#bg${l.id})`}/>
                <rect x="49" y="26" width="7" height="20" rx="3.5" fill={`url(#bg${l.id})`} opacity=".75"/>
              </svg>
            </div>
          ))}
        </div>
      </div>

      <div className="pgate-card">

        {/* Cadence bars logo with unlocked badge */}
        <div className="pgate-icon" aria-hidden>
          <div style={{ position: "relative", width: 64, height: 64 }}>
            <svg width="64" height="64" viewBox="0 0 72 72" fill="none">
              <defs>
                <linearGradient id="pgBars" x1="0" y1="0" x2="72" y2="72" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#ff6b35"/>
                  <stop offset="50%" stopColor="#c850b4"/>
                  <stop offset="100%" stopColor="#783cdc"/>
                </linearGradient>
                <linearGradient id="pgBg" x1="0" y1="0" x2="72" y2="72" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#1a1428"/>
                  <stop offset="100%" stopColor="#0d0a14"/>
                </linearGradient>
              </defs>
              <rect width="72" height="72" rx="16" fill="url(#pgBg)"/>
              <rect x=".5" y=".5" width="71" height="71" rx="15.5" stroke="rgba(255,255,255,0.08)"/>
              <rect x="16" y="24" width="7" height="24" rx="3.5" fill="url(#pgBars)" opacity=".9"/>
              <rect x="27" y="30" width="7" height="14" rx="3.5" fill="url(#pgBars)" opacity=".6"/>
              <rect x="38" y="18" width="7" height="32" rx="3.5" fill="url(#pgBars)"/>
              <rect x="49" y="26" width="7" height="20" rx="3.5" fill="url(#pgBars)" opacity=".75"/>
            </svg>
            <div style={{ position: "absolute", bottom: -3, right: -3, width: 22, height: 22, borderRadius: 7, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", display: "flex", alignItems: "center", justifyContent: "center", backdropFilter: "blur(20px)" }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="2" strokeLinecap="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 019.9-1"/></svg>
            </div>
          </div>
        </div>

        <h2 className="pgate-title">Allow File Access</h2>
        <p className="pgate-body">
          Cadence needs permission to read your Library and Music folders to locate
          rekordbox and Serato database files. Your files are never moved or modified
          without your explicit approval.
        </p>

        {/* What we'll access — glass card with specific paths */}
        <div className="pgate-paths" aria-label="What Cadence accesses">
          <div className="pgate-paths-label">Cadence will look for</div>
          <div className="pgate-path-row">
            <span className="pgate-path-emoji">🎛</span>
            <div className="pgate-path-info">
              <span className="pgate-path-name">rekordbox</span>
              <span className="pgate-path-loc">~/Library/Pioneer/rekordbox/</span>
            </div>
            <span className="pgate-path-pip" style={{ background: "#ff6b35" }} />
          </div>
          <div className="pgate-path-row">
            <span className="pgate-path-emoji">💿</span>
            <div className="pgate-path-info">
              <span className="pgate-path-name">Serato DJ</span>
              <span className="pgate-path-loc">~/Music/_Serato_/</span>
            </div>
            <span className="pgate-path-pip" style={{ background: "#00d4ff" }} />
          </div>
        </div>

        <div className="pgate-actions">
          <div className="pgate-btn-row">
            <button className="pgate-btn-skip" onClick={onSkip} disabled={busy}>
              Skip for Now
            </button>
            <button
              className="pgate-btn-allow"
              onClick={handleAllow}
              disabled={busy}
              autoFocus
            >
              {busy ? "Searching…" : "Allow Access"}
            </button>
          </div>
          <p className="pgate-hint">
            You can allow access later in Cadence → Settings → Library Access
          </p>
        </div>

      </div>
    </div>
  );
}
