import { useState } from "react";
import "./PermissionsGate.css";
import { RekordboxLogo, SeratoLogo } from "./components/DJLogos";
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
            src.onended = () => { ctx.close().catch(() => {}); resolve(); }; // best-effort cleanup
            src.start(ctx.currentTime);
          }).catch(() => resolve()); // best-effort — sound is non-essential
      };
      ctx.state === "suspended" ? ctx.resume().then(play).catch(() => resolve()) : play(); // best-effort
    } catch { resolve(); } // best-effort — sound is non-essential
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
    try {
      await onAllow();
    } finally {
      setBusy(false);
    }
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
                <rect x="9" y="16.7" width="10.5" height="38.5" rx="5.2" fill="#E8A93E"/>
                <rect x="23.6" y="24.9" width="10.5" height="22.2" rx="5.2" fill="#D85C74"/>
                <rect x="38.2" y="10.5" width="10.5" height="50.9" rx="5.2" fill="#C47AAC"/>
                <rect x="52.9" y="20.1" width="10.5" height="31.8" rx="5.2" fill="#6656B2"/>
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
                <linearGradient id="pgBg" x1="0" y1="0" x2="72" y2="72" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#1a1428"/>
                  <stop offset="100%" stopColor="#0d0a14"/>
                </linearGradient>
              </defs>
              <rect width="72" height="72" rx="16" fill="url(#pgBg)"/>
              <rect x=".5" y=".5" width="71" height="71" rx="15.5" stroke="rgba(255,255,255,0.08)"/>
              <rect x="9" y="16.7" width="10.5" height="38.5" rx="5.2" fill="#E8A93E"/>
              <rect x="23.6" y="24.9" width="10.5" height="22.2" rx="5.2" fill="#D85C74"/>
              <rect x="38.2" y="10.5" width="10.5" height="50.9" rx="5.2" fill="#C47AAC"/>
              <rect x="52.9" y="20.1" width="10.5" height="31.8" rx="5.2" fill="#6656B2"/>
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
            <span className="pgate-path-icon"><RekordboxLogo size={18} /></span>
            <div className="pgate-path-info">
              <span className="pgate-path-name">rekordbox</span>
              <span className="pgate-path-loc">~/Library/Pioneer/rekordbox/</span>
            </div>
            <span className="pgate-path-pip" style={{ background: "#E8A93E" }} />
          </div>
          <div className="pgate-path-row">
            <span className="pgate-path-icon"><SeratoLogo size={18} /></span>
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
