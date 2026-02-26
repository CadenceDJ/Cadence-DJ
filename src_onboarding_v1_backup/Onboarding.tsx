import { useState, useEffect, useRef, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import "./Onboarding.css";
import { camelotColor } from "./camelot";

function useDragRegion(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const handler = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement;
      if (target.closest("button, .tile, .opt-card, .opt-pill")) return;
      e.preventDefault();
      invoke("start_window_drag").catch(() => {});
    };
    el.addEventListener("mousedown", handler);
    return () => el.removeEventListener("mousedown", handler);
  }, [ref]);
}

export interface UserPreferences {
  exportFormat: "camelot" | "musical" | "openkey";
  theme: "dark" | "light" | "auto";
  trackDensity: "compact" | "comfortable" | "spacious";
  topFeatures: string[];
}

interface OnboardingProps {
  onComplete: (prefs: UserPreferences) => void;
  trackCount?: number;
  hasRekordbox?: boolean;
}

// ── CUSTOM SVG ICONS ──────────────────────────────────────
// Physically lit, depth-rich — no emoji

function SvgBeatgrid() {
  return (
    <svg viewBox="0 0 120 120" className="tile-icon-svg">
      <defs>
        <radialGradient id="g-beat" cx="38%" cy="28%" r="68%">
          <stop offset="0%" stopColor="#90c8ff"/>
          <stop offset="45%" stopColor="#2878f0"/>
          <stop offset="100%" stopColor="#061a80"/>
        </radialGradient>
        <radialGradient id="g-beat-gloss" cx="38%" cy="18%" r="52%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.72)"/>
          <stop offset="100%" stopColor="rgba(255,255,255,0)"/>
        </radialGradient>
        <filter id="f-beat"><feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="rgba(0,20,120,0.65)"/></filter>
      </defs>
      <rect x="8" y="8" width="104" height="104" rx="28" fill="url(#g-beat)" filter="url(#f-beat)"/>
      <rect x="8" y="8" width="104" height="58" rx="28" fill="url(#g-beat-gloss)" opacity="0.5"/>
      <rect x="8" y="38" width="104" height="28" fill="rgba(255,255,255,0)"/>
      {/* Waveform / beatgrid bars */}
      <g fill="rgba(255,255,255,0.95)" style={{filter:"drop-shadow(0 0 8px rgba(180,220,255,0.8))"}}>
        <rect x="28" y="38" width="6" height="44" rx="3"/>
        <rect x="40" y="28" width="6" height="64" rx="3"/>
        <rect x="52" y="44" width="6" height="32" rx="3"/>
        <rect x="64" y="32" width="6" height="56" rx="3"/>
        <rect x="76" y="42" width="6" height="36" rx="3"/>
        <rect x="88" y="26" width="6" height="68" rx="3"/>
      </g>
      {/* Bottom shadow for depth */}
      <rect x="8" y="94" width="104" height="18" rx="0" fill="rgba(0,10,60,0.32)"/>
      <rect x="8" y="90" width="104" height="22" rx="28" fill="rgba(0,10,60,0.32)"/>
    </svg>
  );
}

function SvgPioneer() {
  return (
    <svg viewBox="0 0 120 120" className="tile-icon-svg">
      <defs>
        <radialGradient id="g-pio" cx="38%" cy="28%" r="68%">
          <stop offset="0%" stopColor="#c090ff"/>
          <stop offset="45%" stopColor="#7030d8"/>
          <stop offset="100%" stopColor="#1e0468"/>
        </radialGradient>
        <radialGradient id="g-disc" cx="32%" cy="28%" r="65%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.28)"/>
          <stop offset="35%" stopColor="rgba(160,80,255,0.18)"/>
          <stop offset="100%" stopColor="rgba(30,0,80,0.90)"/>
        </radialGradient>
        <radialGradient id="g-pio-gloss" cx="38%" cy="18%" r="52%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.68)"/>
          <stop offset="100%" stopColor="rgba(255,255,255,0)"/>
        </radialGradient>
        <filter id="f-pio"><feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="rgba(20,0,90,0.65)"/></filter>
      </defs>
      <rect x="8" y="8" width="104" height="104" rx="28" fill="url(#g-pio)" filter="url(#f-pio)"/>
      <rect x="8" y="8" width="104" height="58" rx="28" fill="url(#g-pio-gloss)" opacity="0.44"/>
      {/* CD concentric rings */}
      <circle cx="60" cy="62" r="34" fill="url(#g-disc)" stroke="rgba(255,255,255,0.18)" strokeWidth="1.2"/>
      <circle cx="60" cy="62" r="24" fill="none" stroke="rgba(255,255,255,0.10)" strokeWidth="1"/>
      <circle cx="60" cy="62" r="14" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1"/>
      <circle cx="60" cy="62" r="5.5" fill="rgba(255,255,255,0.60)"/>
      {/* Reflection arc */}
      <path d="M 42 48 Q 60 36 78 48" stroke="rgba(255,255,255,0.35)" strokeWidth="2.5" fill="none" strokeLinecap="round"/>
      <rect x="8" y="90" width="104" height="22" rx="28" fill="rgba(0,0,50,0.32)"/>
    </svg>
  );
}

function SvgSerato() {
  return (
    <svg viewBox="0 0 120 120" className="tile-icon-svg">
      <defs>
        <radialGradient id="g-ser" cx="38%" cy="28%" r="68%">
          <stop offset="0%" stopColor="#80f8a0"/>
          <stop offset="45%" stopColor="#18c840"/>
          <stop offset="100%" stopColor="#023f0e"/>
        </radialGradient>
        <radialGradient id="g-ser-gloss" cx="38%" cy="18%" r="52%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.68)"/>
          <stop offset="100%" stopColor="rgba(255,255,255,0)"/>
        </radialGradient>
        <filter id="f-ser"><feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="rgba(0,40,10,0.65)"/></filter>
      </defs>
      <rect x="8" y="8" width="104" height="104" rx="28" fill="url(#g-ser)" filter="url(#f-ser)"/>
      <rect x="8" y="8" width="104" height="58" rx="28" fill="url(#g-ser-gloss)" opacity="0.44"/>
      {/* Sync arrows */}
      <g fill="rgba(255,255,255,0.96)" style={{filter:"drop-shadow(0 3px 10px rgba(0,0,0,0.40))"}}>
        <path d="M38 52 Q38 32 60 32 Q76 32 84 44 L78 44 Q70 34 60 34 Q42 34 42 52 Z"/>
        <polygon points="32,46 38,36 44,52"/>
        <path d="M82 68 Q82 88 60 88 Q44 88 36 76 L42 76 Q50 86 60 86 Q78 86 78 68 Z"/>
        <polygon points="88,74 82,84 76,68"/>
      </g>
      <rect x="8" y="90" width="104" height="22" rx="28" fill="rgba(0,28,8,0.32)"/>
    </svg>
  );
}

function SvgKeys() {
  return (
    <svg viewBox="0 0 120 120" className="tile-icon-svg">
      <defs>
        <radialGradient id="g-key" cx="38%" cy="28%" r="68%">
          <stop offset="0%" stopColor="#88e8ff"/>
          <stop offset="45%" stopColor="#00a8e0"/>
          <stop offset="100%" stopColor="#003258"/>
        </radialGradient>
        <radialGradient id="g-key-gloss" cx="38%" cy="18%" r="52%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.68)"/>
          <stop offset="100%" stopColor="rgba(255,255,255,0)"/>
        </radialGradient>
        <filter id="f-key"><feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="rgba(0,20,60,0.65)"/></filter>
      </defs>
      <rect x="8" y="8" width="104" height="104" rx="28" fill="url(#g-key)" filter="url(#f-key)"/>
      <rect x="8" y="8" width="104" height="58" rx="28" fill="url(#g-key-gloss)" opacity="0.44"/>
      {/* Piano white keys */}
      {[18,31,44,57,70,83,96].map((x,i) => (
        <rect key={i} x={x} y="36" width="10" height="48" rx="3"
          fill="rgba(255,255,255,0.92)" style={{filter:"drop-shadow(0 2px 5px rgba(0,0,0,0.30))"}}/>
      ))}
      {/* Piano black keys */}
      {[24,37,63,76,89].map((x,i) => (
        <rect key={i} x={x} y="36" width="8" height="30" rx="2"
          fill="rgba(5,20,60,0.88)"/>
      ))}
      <rect x="8" y="90" width="104" height="22" rx="28" fill="rgba(0,18,48,0.32)"/>
    </svg>
  );
}

function SvgHealth() {
  return (
    <svg viewBox="0 0 120 120" className="tile-icon-svg">
      <defs>
        <radialGradient id="g-hlt" cx="38%" cy="28%" r="68%">
          <stop offset="0%" stopColor="#ffe878"/>
          <stop offset="45%" stopColor="#e8a000"/>
          <stop offset="100%" stopColor="#582800"/>
        </radialGradient>
        <radialGradient id="g-hlt-gloss" cx="38%" cy="18%" r="52%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.68)"/>
          <stop offset="100%" stopColor="rgba(255,255,255,0)"/>
        </radialGradient>
        <filter id="f-hlt"><feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="rgba(60,20,0,0.65)"/></filter>
      </defs>
      <rect x="8" y="8" width="104" height="104" rx="28" fill="url(#g-hlt)" filter="url(#f-hlt)"/>
      <rect x="8" y="8" width="104" height="58" rx="28" fill="url(#g-hlt-gloss)" opacity="0.44"/>
      {/* ECG / heartbeat line */}
      <polyline
        points="14,62 28,62 36,38 46,86 54,50 62,74 70,62 106,62"
        fill="none" stroke="rgba(255,255,255,0.95)" strokeWidth="5.5"
        strokeLinecap="round" strokeLinejoin="round"
        style={{filter:"drop-shadow(0 0 10px rgba(255,255,200,0.70))"}}
      />
      <rect x="8" y="90" width="104" height="22" rx="28" fill="rgba(50,18,0,0.32)"/>
    </svg>
  );
}

function SvgAI() {
  return (
    <svg viewBox="0 0 120 120" className="tile-icon-svg">
      <defs>
        <radialGradient id="g-ai" cx="38%" cy="28%" r="68%">
          <stop offset="0%" stopColor="#ffcc80"/>
          <stop offset="45%" stopColor="#e86800"/>
          <stop offset="100%" stopColor="#4a1000"/>
        </radialGradient>
        <radialGradient id="g-ai-gloss" cx="38%" cy="18%" r="52%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.68)"/>
          <stop offset="100%" stopColor="rgba(255,255,255,0)"/>
        </radialGradient>
        <filter id="f-ai"><feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="rgba(60,10,0,0.65)"/></filter>
      </defs>
      <rect x="8" y="8" width="104" height="104" rx="28" fill="url(#g-ai)" filter="url(#f-ai)"/>
      <rect x="8" y="8" width="104" height="58" rx="28" fill="url(#g-ai-gloss)" opacity="0.44"/>
      {/* Neural net nodes */}
      <g style={{filter:"drop-shadow(0 3px 10px rgba(0,0,0,0.40))"}}>
        <circle cx="60" cy="40" r="10" fill="rgba(255,255,255,0.95)"/>
        <circle cx="34" cy="62" r="8"  fill="rgba(255,255,255,0.90)"/>
        <circle cx="86" cy="62" r="8"  fill="rgba(255,255,255,0.90)"/>
        <circle cx="44" cy="82" r="7"  fill="rgba(255,255,255,0.85)"/>
        <circle cx="76" cy="82" r="7"  fill="rgba(255,255,255,0.85)"/>
      </g>
      <g stroke="rgba(255,255,255,0.45)" strokeWidth="2.5" fill="none">
        <line x1="60" y1="50" x2="34" y2="62"/>
        <line x1="60" y1="50" x2="86" y2="62"/>
        <line x1="34" y1="70" x2="44" y2="82"/>
        <line x1="86" y1="70" x2="76" y2="82"/>
        <line x1="44" y1="82" x2="76" y2="82"/>
        <line x1="34" y1="62" x2="76" y2="82"/>
        <line x1="86" y1="62" x2="44" y2="82"/>
      </g>
      <rect x="8" y="90" width="104" height="22" rx="28" fill="rgba(48,8,0,0.32)"/>
    </svg>
  );
}

function SvgDupes() {
  return (
    <svg viewBox="0 0 120 120" className="tile-icon-svg">
      <defs>
        <radialGradient id="g-dup" cx="38%" cy="28%" r="68%">
          <stop offset="0%" stopColor="#e0a8ff"/>
          <stop offset="45%" stopColor="#a020d8"/>
          <stop offset="100%" stopColor="#300058"/>
        </radialGradient>
        <radialGradient id="g-dup-gloss" cx="38%" cy="18%" r="52%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.68)"/>
          <stop offset="100%" stopColor="rgba(255,255,255,0)"/>
        </radialGradient>
        <filter id="f-dup"><feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="rgba(28,0,70,0.65)"/></filter>
      </defs>
      <rect x="8" y="8" width="104" height="104" rx="28" fill="url(#g-dup)" filter="url(#f-dup)"/>
      <rect x="8" y="8" width="104" height="58" rx="28" fill="url(#g-dup-gloss)" opacity="0.44"/>
      {/* Magnifier */}
      <circle cx="50" cy="52" r="22" fill="rgba(255,255,255,0.14)"
        stroke="rgba(255,255,255,0.92)" strokeWidth="6"
        style={{filter:"drop-shadow(0 2px 10px rgba(255,255,255,0.28))"}}/>
      <line x1="66" y1="68" x2="82" y2="84" stroke="rgba(255,255,255,0.92)" strokeWidth="7" strokeLinecap="round"
        style={{filter:"drop-shadow(0 2px 8px rgba(255,255,255,0.25))"}}/>
      {/* Lens highlight */}
      <circle cx="42" cy="44" r="7" fill="rgba(255,255,255,0.28)"/>
      <rect x="8" y="90" width="104" height="22" rx="28" fill="rgba(20,0,48,0.32)"/>
    </svg>
  );
}

function SvgQuality() {
  return (
    <svg viewBox="0 0 120 120" className="tile-icon-svg">
      <defs>
        <radialGradient id="g-qua" cx="38%" cy="28%" r="68%">
          <stop offset="0%" stopColor="#ff9888"/>
          <stop offset="45%" stopColor="#e01818"/>
          <stop offset="100%" stopColor="#500000"/>
        </radialGradient>
        <radialGradient id="g-qua-gloss" cx="38%" cy="18%" r="52%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.68)"/>
          <stop offset="100%" stopColor="rgba(255,255,255,0)"/>
        </radialGradient>
        <filter id="f-qua"><feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="rgba(60,0,0,0.65)"/></filter>
      </defs>
      <rect x="8" y="8" width="104" height="104" rx="28" fill="url(#g-qua)" filter="url(#f-qua)"/>
      <rect x="8" y="8" width="104" height="58" rx="28" fill="url(#g-qua-gloss)" opacity="0.44"/>
      {/* Star */}
      <path
        d="M60 22 L66 42 L88 42 L70 54 L77 74 L60 62 L43 74 L50 54 L32 42 L54 42 Z"
        fill="rgba(255,255,255,0.96)"
        style={{filter:"drop-shadow(0 4px 16px rgba(255,210,200,0.65))"}}
      />
      <rect x="8" y="90" width="104" height="22" rx="28" fill="rgba(48,0,0,0.32)"/>
    </svg>
  );
}

const ICONS: Record<string, JSX.Element> = {
  beatgrid: <SvgBeatgrid/>,
  pioneer:  <SvgPioneer/>,
  serato:   <SvgSerato/>,
  keys:     <SvgKeys/>,
  health:   <SvgHealth/>,
  gigprep:  <SvgAI/>,
  dupes:    <SvgDupes/>,
  quality:  <SvgQuality/>,
};

const FEATURES = [
  { id:"beatgrid", label:"Beatgrid Editor",          sub:"Your grids stay locked, forever.",
    grad:"linear-gradient(155deg,#2060ff 0%,#0c2eb8 55%,#060e4a 100%)",
    bloom:"rgba(40,110,255,0.60)", glow:"rgba(30,90,255,0.70)" },
  { id:"pioneer",  label:"Pioneer USB Export",       sub:"CDJ-ready. Every time.",
    grad:"linear-gradient(155deg,#8030e8 0%,#4e10a0 55%,#1c0450 100%)",
    bloom:"rgba(130,50,240,0.60)", glow:"rgba(110,35,220,0.70)" },
  { id:"serato",   label:"Serato Sync",              sub:"Bidirectional. Nothing lost.",
    grad:"linear-gradient(155deg,#20c848 0%,#0a8828 55%,#022e0e 100%)",
    bloom:"rgba(20,180,60,0.60)",  glow:"rgba(16,160,50,0.70)" },
  { id:"keys",     label:"Key Detection",            sub:"Camelot, Musical, Open Key.",
    grad:"linear-gradient(155deg,#10b8e8 0%,#0070b0 55%,#002848 100%)",
    bloom:"rgba(0,160,220,0.60)",  glow:"rgba(0,140,200,0.70)" },
  { id:"health",   label:"Library Health",           sub:"90% never played. Fix that.",
    grad:"linear-gradient(155deg,#f0b000 0%,#b06800 55%,#4a1e00 100%)",
    bloom:"rgba(220,148,0,0.60)",  glow:"rgba(200,130,0,0.70)" },
  { id:"gigprep",  label:"AI Assisted Preparation",  sub:"Set planning around your library.",
    grad:"linear-gradient(155deg,#f07000 0%,#b03800 55%,#481000 100%)",
    bloom:"rgba(220,100,0,0.60)",  glow:"rgba(200,88,0,0.70)" },
  { id:"dupes",    label:"Duplicate Detector",       sub:"Audio fingerprint matching.",
    grad:"linear-gradient(155deg,#b030e8 0%,#6e10a8 55%,#280456 100%)",
    bloom:"rgba(160,30,220,0.60)", glow:"rgba(140,24,200,0.70)" },
  { id:"quality",  label:"Audio Quality Control",    sub:"No bad files reach your USB.",
    grad:"linear-gradient(155deg,#e82020 0%,#980808 55%,#3e0000 100%)",
    bloom:"rgba(220,20,20,0.60)",  glow:"rgba(200,16,16,0.70)" },
];

const KEY_EXAMPLES = [
  { camelot:"5A", musical:"Fm",  openkey:"4m" },
  { camelot:"8B", musical:"A",   openkey:"8d" },
  { camelot:"1A", musical:"Abm", openkey:"1m" },
];

const TOTAL_STEPS = 6; // 0:welcome  1:features  2:top3  3:keyformat  4:appearance  5:density

export default function Onboarding({ onComplete, trackCount=0, hasRekordbox=false }: OnboardingProps) {
  const [step, setStep]       = useState(0);
  const [dir,  setDir]        = useState<1|-1>(1);
  const [busy, setBusy]       = useState(false);
  const [top,  setTop]        = useState<string[]>([]);
  const [prefs,setPrefs]      = useState<UserPreferences>({
    exportFormat:"camelot", theme:"auto", trackDensity:"comfortable", topFeatures:[],
  });

  const root = useRef<HTMLDivElement>(null);
  useDragRegion(root);

  const applyTheme = (p: UserPreferences) => {
    const r = p.theme==="auto"
      ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
      : p.theme;
    document.documentElement.setAttribute("data-theme", r);
    document.documentElement.style.setProperty("--row-height",
      p.trackDensity==="compact" ? "28px" : p.trackDensity==="spacious" ? "48px" : "36px");
  };

  const go = useCallback((n: number) => {
    if (busy) return;
    setDir(n > step ? 1 : -1);
    setBusy(true);
    setTimeout(() => { setStep(n); setBusy(false); }, 280);
  }, [step, busy]);

  const toggle = (id: string) =>
    setTop(p => p.includes(id) ? p.filter(f=>f!==id) : p.length<3 ? [...p,id] : p);

  const isLast = step === TOTAL_STEPS - 1;

  return (
    <div className="ob" ref={root}>

      {/* ── AMBIENT LAYER ── */}
      <div className="ob-ambient">
        <div className="orb orb-a"/><div className="orb orb-b"/><div className="orb orb-c"/>
        <div className="ob-grain"/>
      </div>

      {/* ── SLIDE ── */}
      <div className={`ob-slide ${busy?(dir>0?"leaving-l":"leaving-r"):""}`}>

        {/* ════ 0 — PURE WELCOME ════ */}
        {step===0 && (
          <div className="screen-welcome">
            <div className="welcome-mark">
              <div className="signal-lines">
                <div className="sline" style={{width:80,background:"#1a6fff",boxShadow:"0 0 20px #1a6fff,0 0 50px rgba(26,111,255,0.45)"}}/>
                <div className="sline" style={{width:55,background:"#8b3dff",boxShadow:"0 0 20px #8b3dff,0 0 50px rgba(139,61,255,0.45)"}}/>
                <div className="sline" style={{width:34,background:"#00b8f0",boxShadow:"0 0 20px #00b8f0,0 0 50px rgba(0,184,240,0.45)"}}/>
              </div>
              <h1 className="welcome-brand">Cadence</h1>
              <p className="welcome-tag">Everything rekordbox never gave you.</p>
            </div>

            {hasRekordbox && trackCount>0 ? (
              <div className="welcome-stat">
                <div className="wstat-num">{trackCount.toLocaleString()}</div>
                <div className="wstat-label">tracks found in rekordbox</div>
                <div className="wstat-sub">Ready to import when you are.</div>
              </div>
            ) : (
              <div className="welcome-stat welcome-stat-fresh">
                <div className="wstat-label">Start fresh — import anytime</div>
              </div>
            )}
          </div>
        )}

        {/* ════ 1 — FEATURE OVERVIEW (info, not selectable) ════ */}
        {step===1 && (
          <div className="screen-tiles">
            <div className="tiles-header">
              <h2 className="tiles-title">Built for serious DJs.</h2>
              <p className="tiles-sub">Eight tools. One library.</p>
            </div>
            <div className="tile-grid">
              {FEATURES.map((f,i) => (
                <div key={f.id} className="tile" style={{
                  background: f.grad,
                  "--bloom": f.bloom,
                  "--glow": f.glow,
                  animationDelay: `${i*0.055}s`,
                } as any}>
                  <div className="tile-noise"/><div className="tile-sheen"/><div className="tile-fade-b"/>
                  <span className="tile-name">{f.label}</span>
                  <div className="tile-icon-zone"
                    style={{filter:`drop-shadow(0 14px 32px ${f.glow})`}}>
                    {ICONS[f.id]}
                  </div>
                  <p className="tile-desc">{f.sub}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ════ 2 — TOP 3 PICKER ════ */}
        {step===2 && (
          <div className="screen-tiles">
            <div className="tiles-header">
              <h2 className="tiles-title">What matters most?</h2>
              <p className="tiles-sub">Pick up to 3. We'll surface these first.</p>
            </div>
            <div className="tile-grid">
              {FEATURES.map((f,i) => {
                const sel   = top.includes(f.id);
                const maxed = top.length>=3 && !sel;
                return (
                  <div key={f.id}
                    className={`tile tile-pick ${sel?"tile-sel":""} ${maxed?"tile-dim":""}`}
                    style={{
                      background: sel ? f.grad : undefined,
                      "--bloom": f.bloom, "--glow": f.glow,
                      animationDelay: `${i*0.055}s`,
                    } as any}
                    onClick={()=>!maxed&&toggle(f.id)}>
                    <div className="tile-noise"/>
                    {sel&&<><div className="tile-sheen"/><div className="tile-fade-b"/></>}
                    <span className="tile-name">{f.label}</span>
                    <div className="tile-icon-zone"
                      style={{filter:sel?`drop-shadow(0 14px 32px ${f.glow})`:"none",opacity:sel?1:0.65}}>
                      {ICONS[f.id]}
                    </div>
                    <p className="tile-desc">{f.sub}</p>
                    {sel && <div className="tile-badge">✓</div>}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ════ 3 — KEY FORMAT ════ */}
        {step===3 && (
          <div className="screen-center">
            <div className="center-head">
              <h2 className="center-title">Key Format</h2>
              <p className="center-sub">How keys appear in your exports and on CDJs.</p>
            </div>
            <div className="opt-stack">
              {[
                {v:"camelot",l:"Camelot Wheel",    d:"Keys as 8A, 3B — standard on all Pioneer CDJs."},
                {v:"musical",l:"Musical Notation", d:"Keys as Am, F♯ — standard music theory."},
                {v:"openkey",l:"Open Key",         d:"Keys as 1m, 6d — used in Traktor and similar."},
              ].map(o=>(
                <div key={o.v} className={`opt-row ${prefs.exportFormat===o.v?"opt-on":""}`}
                  onClick={()=>setPrefs({...prefs,exportFormat:o.v as any})}>
                  <div className="opt-row-body">
                    <div className="opt-row-label">{o.l}</div>
                    <div className="opt-row-desc">{o.d}</div>
                  </div>
                  <div className="opt-row-keys">
                    {KEY_EXAMPLES.map((k,i)=>(
                      <span key={i} className="opt-key" style={{color:camelotColor(k.camelot)}}>
                        {o.v==="camelot"?k.camelot:o.v==="musical"?k.musical:k.openkey}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ════ 4 — APPEARANCE ════ */}
        {step===4 && (
          <div className="screen-center">
            <div className="center-head">
              <h2 className="center-title">Appearance</h2>
              <p className="center-sub">Follows macOS, or stays fixed.</p>
            </div>
            <div className="opt-trio">
              {[
                {v:"auto", l:"Auto",  e:"🌗", d:"Matches macOS"},
                {v:"dark", l:"Dark",  e:"🌑", d:"Always dark"},
                {v:"light",l:"Light", e:"☀️", d:"Always light"},
              ].map(o=>(
                <div key={o.v} className={`opt-big ${prefs.theme===o.v?"opt-on":""}`}
                  onClick={()=>{const n={...prefs,theme:o.v as any};setPrefs(n);applyTheme(n);}}>
                  <span className="opt-big-e">{o.e}</span>
                  <span className="opt-big-l">{o.l}</span>
                  <span className="opt-big-d">{o.d}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ════ 5 — DENSITY ════ */}
        {step===5 && (
          <div className="screen-center">
            <div className="center-head">
              <h2 className="center-title">Track Density</h2>
              <p className="center-sub">How much you want to see at once.</p>
            </div>
            <div className="opt-trio">
              {[
                {v:"compact",     l:"Compact",     e:"▤", d:"More tracks, less padding"},
                {v:"comfortable", l:"Comfortable", e:"▥", d:"Balanced — recommended"},
                {v:"spacious",    l:"Spacious",    e:"▦", d:"More breathing room"},
              ].map(o=>(
                <div key={o.v} className={`opt-big ${prefs.trackDensity===o.v?"opt-on":""}`}
                  onClick={()=>{const n={...prefs,trackDensity:o.v as any};setPrefs(n);applyTheme(n);}}>
                  <span className="opt-big-e" style={{fontSize:38}}>{o.e}</span>
                  <span className="opt-big-l">{o.l}</span>
                  <span className="opt-big-d">{o.d}</span>
                </div>
              ))}
            </div>
          </div>
        )}

      </div>

      {/* ── CHROME ── */}
      <div className="ob-chrome">
        <div className="ob-dots">
          {Array.from({length:TOTAL_STEPS}).map((_,i)=>(
            <div key={i} className={`dot ${i===step?"dot-on":i<step?"dot-done":""}`}/>
          ))}
        </div>
        <div className="ob-btns">
          {step>0 && <button className="btn-back" onClick={()=>go(step-1)}>Back</button>}
          {step===2 && top.length===0 &&
            <button className="btn-skip" onClick={()=>go(step+1)}>Skip</button>}
          <button className="btn-cta" onClick={()=>isLast?onComplete({...prefs,topFeatures:top}):go(step+1)}>
            {isLast?"Open Cadence":"Continue"}
          </button>
        </div>
      </div>

    </div>
  );
}
