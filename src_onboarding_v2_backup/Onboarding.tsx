import { useState, useEffect, useRef, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import "./Onboarding.css";
import { camelotColor } from "./camelot";

// ── DRAG + DOUBLE-CLICK MAXIMIZE ─────────────────────────
function useTitleBar(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      if ((e.target as HTMLElement).closest("button, input, .choice, .import-card")) return;
      e.preventDefault();
      invoke("start_window_drag").catch(() => {});
    };

    const onDblClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest("button, input, .choice, .import-card")) return;
      invoke("toggle_maximize").catch(() => {});
    };

    el.addEventListener("mousedown", onMouseDown);
    el.addEventListener("dblclick",  onDblClick);
    return () => {
      el.removeEventListener("mousedown", onMouseDown);
      el.removeEventListener("dblclick",  onDblClick);
    };
  }, [ref]);
}

// ── TYPES ─────────────────────────────────────────────────
export interface UserPreferences {
  exportFormat:  "camelot" | "musical" | "openkey";
  theme:         "dark" | "light" | "auto";
  trackDensity:  "compact" | "comfortable" | "spacious";
  topFeatures:   string[];
  importSource?: "rekordbox" | "serato" | "none";
  importPath?:   string;
}

export interface DetectedLibrary {
  type:       "rekordbox" | "serato";
  path:       string;
  trackCount: number;
}

interface OnboardingProps {
  onComplete: (prefs: UserPreferences) => void;
  detected?:  DetectedLibrary[];
}

// ── KEY EXAMPLES ──────────────────────────────────────────
const KEY_EX = [
  { camelot: "8A",  musical: "Am",  openkey: "8m"  },
  { camelot: "5B",  musical: "A",   openkey: "5d"  },
  { camelot: "11A", musical: "Bm",  openkey: "11m" },
];

// ── PREVIEW TRACKS for density screen ────────────────────
const PREV_TRACKS = [
  { title: "Red Lights",       artist: "Tiësto",        bpm: "128.0", key: "8A"  },
  { title: "Miracle Maker",    artist: "Mark Ronson",   bpm: "122.0", key: "5B"  },
  { title: "New Gold",         artist: "Gorillaz",      bpm: "118.0", key: "11A" },
  { title: "Rhyme Dust",       artist: "MK",            bpm: "126.0", key: "3A"  },
  { title: "Padam Padam",      artist: "Kylie Minogue", bpm: "124.0", key: "6B"  },
  { title: "Actual Life",      artist: "Fred again..",  bpm: "132.0", key: "9B"  },
  { title: "Escapism",         artist: "RAYE",          bpm: "140.0", key: "1A"  },
];

const TOTAL = 6;

export default function Onboarding({ onComplete, detected = [] }: OnboardingProps) {
  const [step,  setStep]  = useState(0);
  const [dir,   setDir]   = useState<1|-1>(1);
  const [out,   setOut]   = useState(false);
  const [prefs, setPrefs] = useState<UserPreferences>({
    exportFormat: "camelot",
    theme:        "auto",
    trackDensity: "comfortable",
    topFeatures:  [],
    importSource: detected.length > 0 ? detected[0].type : "none",
    importPath:   detected.length > 0 ? detected[0].path : undefined,
  });

  const root    = useRef<HTMLDivElement>(null);
  const reduced = typeof window !== "undefined"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useTitleBar(root);

  // ── Apply theme + smooth crossfade ───────────────────
  const applyTheme = useCallback((p: UserPreferences) => {
    const resolved = p.theme === "auto"
      ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
      : p.theme;
    document.documentElement.setAttribute("data-theme", resolved);
    document.documentElement.style.setProperty("--row-height",
      p.trackDensity === "compact" ? "28px"
      : p.trackDensity === "spacious" ? "48px"
      : "36px"
    );
  }, []);

  // Boot + system theme changes
  useEffect(() => {
    applyTheme(prefs);
    if (prefs.theme !== "auto") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const h  = () => applyTheme(prefs);
    mq.addEventListener("change", h);
    return () => mq.removeEventListener("change", h);
  }, [prefs.theme, applyTheme]);

  const go = useCallback((next: number) => {
    if (out) return;
    setDir(next > step ? 1 : -1);
    if (reduced) { setStep(next); return; }
    setOut(true);
    setTimeout(() => { setStep(next); setOut(false); }, 240);
  }, [step, out, reduced]);

  const isLast      = step === TOTAL - 1;
  const noneSelected = !prefs.importPath;

  return (
    <div className="ob" ref={root}>

      {/* Ambient — no animation noise, just depth */}
      <div className="ob-bg" aria-hidden>
        {!reduced && <><div className="ob-orb a"/><div className="ob-orb b"/></>}
        <div className="ob-vignette"/>
      </div>

      {/* ── SLIDE ── */}
      <div className={`ob-slide ${out ? (dir > 0 ? "out-l" : "out-r") : ""}`}>

        {/* ══════════════════════════════════════════════
            0 — IDENTITY
            Clean slate or library found — never errors
            ══════════════════════════════════════════════ */}
        {step === 0 && (
          <div className="screen screen-identity">
            <div className="id-content">
              <p className="id-eyebrow">Welcome to</p>
              <h1 className="id-wordmark">Cadence</h1>

              {detected.length > 0 ? (
                <>
                  <p className="id-sub">Your library is here. Let's make it better.</p>
                  <div className="id-found">
                    {detected.map((d, i) => (
                      <div key={i} className="id-found-row">
                        <span className={`id-source-pip pip-${d.type}`}/>
                        <span className="id-found-count">
                          {d.trackCount.toLocaleString()}
                        </span>
                        <span className="id-found-label">
                          {d.type === "rekordbox" ? "rekordbox" : "Serato DJ"} tracks found
                        </span>
                      </div>
                    ))}
                    <p className="id-found-note">
                      Nothing will be changed. Cadence reads only.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <p className="id-sub">Clean slate. Your rules.</p>
                  <p className="id-empty-note">
                    No rekordbox or Serato library was found in the default location.
                    You can browse for one on the next screen, or build your library from scratch.
                  </p>
                </>
              )}
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════
            1 — IMPORT / CONNECT
            ══════════════════════════════════════════════ */}
        {step === 1 && (
          <div className="screen screen-import">
            <div className="screen-head">
              <h2>Connect your library</h2>
              <p>
                Cadence reads your existing data — your rekordbox and Serato
                installations are never modified or written to.
              </p>
            </div>

            <div className="import-list">

              {/* Auto-detected libraries */}
              {detected.map((d) => {
                const on = prefs.importPath === d.path;
                return (
                  <div
                    key={d.path}
                    className={`import-card ${on ? "import-on" : ""}`}
                    onClick={() => setPrefs(p => ({
                      ...p,
                      importSource: on ? "none" : d.type,
                      importPath:   on ? undefined : d.path,
                    }))}
                    role="radio"
                    aria-checked={on}
                  >
                    <div className={`import-icon-wrap icon-${d.type}`}>
                      {d.type === "rekordbox" ? (
                        <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                          <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="2"/>
                          <circle cx="10" cy="10" r="3" fill="currentColor"/>
                          <circle cx="10" cy="10" r="1" fill="var(--bg-card)"/>
                        </svg>
                      ) : (
                        <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                          <path d="M5 10 Q5 5 10 5 Q13 5 15 8 L13 8 Q11.5 6.5 10 6.5 Q7 6.5 7 10 Z" fill="currentColor"/>
                          <polygon points="3,7.5 5,3.5 7,9.5" fill="currentColor"/>
                          <path d="M15 10 Q15 15 10 15 Q7 15 5 12 L7 12 Q8.5 13.5 10 13.5 Q13 13.5 13 10 Z" fill="currentColor"/>
                          <polygon points="17,12.5 15,16.5 13,10.5" fill="currentColor"/>
                        </svg>
                      )}
                    </div>

                    <div className="import-body">
                      <div className="import-row-title">
                        <span className="import-source-name">
                          {d.type === "rekordbox" ? "rekordbox" : "Serato DJ"}
                        </span>
                        <span className="import-auto-tag">Auto-detected</span>
                        {on && <span className="import-badge">✓ Selected</span>}
                      </div>
                      <div className="import-path-line">{d.path}</div>
                      <div className="import-meta-line">
                        {d.trackCount.toLocaleString()} tracks · Playlists & metadata preserved
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Browse manually */}
              <div
                className="import-card import-card-browse"
                onClick={() => {/* wire to Tauri file dialog */}}
                role="button"
              >
                <div className="import-icon-wrap icon-browse">
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                    <rect x="2" y="2" width="16" height="16" rx="4"
                      stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 2"/>
                    <path d="M10 6v8M6 10h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                  </svg>
                </div>
                <div className="import-body">
                  <div className="import-row-title">
                    <span className="import-source-name">Browse for library file…</span>
                  </div>
                  <div className="import-meta-line">
                    Locate a rekordbox XML or Serato library manually
                  </div>
                </div>
              </div>

              {/* Start fresh */}
              <div
                className={`import-card import-card-fresh ${noneSelected ? "import-on import-fresh-on" : ""}`}
                onClick={() => setPrefs(p => ({ ...p, importSource: "none", importPath: undefined }))}
                role="radio"
                aria-checked={noneSelected}
              >
                <div className="import-icon-wrap icon-fresh">
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                    <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.5"/>
                    <path d="M7 10h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                  </svg>
                </div>
                <div className="import-body">
                  <div className="import-row-title">
                    <span className="import-source-name">Start fresh</span>
                    {noneSelected && <span className="import-badge import-badge-fresh">✓ Selected</span>}
                  </div>
                  <div className="import-meta-line">
                    Add tracks manually · You can import a library at any time
                  </div>
                </div>
              </div>
            </div>

            <p className="import-legal">
              Cadence never writes to rekordbox or Serato.
              Your original library remains untouched.
            </p>
          </div>
        )}

        {/* ══════════════════════════════════════════════
            2 — KEY FORMAT
            ══════════════════════════════════════════════ */}
        {step === 2 && (
          <div className="screen screen-choice">
            <div className="screen-head">
              <h2>Key format</h2>
              <p>How keys appear in the track list, exports, and on your CDJs.</p>
            </div>
            <div className="choices">
              {[
                { v: "camelot", l: "Camelot Wheel",    d: "8A · 3B — standard on Pioneer CDJs, understood by most DJs." },
                { v: "musical", l: "Musical Notation", d: "Am · F♯ — traditional music theory notation." },
                { v: "openkey", l: "Open Key",         d: "8m · 3d — Traktor's native format, numerical." },
              ].map(o => (
                <div
                  key={o.v}
                  className={`choice ${prefs.exportFormat === o.v ? "choice-on" : ""}`}
                  onClick={() => setPrefs(p => ({ ...p, exportFormat: o.v as any }))}
                  role="radio" aria-checked={prefs.exportFormat === o.v}
                >
                  <div className="choice-body">
                    <div className="choice-label">{o.l}</div>
                    <div className="choice-desc">{o.d}</div>
                  </div>
                  <div className="choice-keys">
                    {KEY_EX.map((k, i) => (
                      <span key={i} className="key-chip"
                        style={{ color: camelotColor(k.camelot) }}>
                        {o.v === "camelot" ? k.camelot : o.v === "musical" ? k.musical : k.openkey}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════
            3 — APPEARANCE
            Live mini-preview of each theme
            ══════════════════════════════════════════════ */}
        {step === 3 && (
          <div className="screen screen-choice">
            <div className="screen-head">
              <h2>Appearance</h2>
              <p>
                Auto follows macOS and transitions smoothly whenever your system setting changes.
              </p>
            </div>
            <div className="choices choices-row">
              {([
                { v: "auto",  l: "Auto",  d: "Follows macOS" },
                { v: "dark",  l: "Dark",  d: "Always dark"   },
                { v: "light", l: "Light", d: "Always light"  },
              ] as { v: UserPreferences["theme"]; l: string; d: string }[]).map(o => {
                const on = prefs.theme === o.v;
                const previewDark = o.v === "dark"
                  || (o.v === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
                return (
                  <div
                    key={o.v}
                    className={`choice choice-tall ${on ? "choice-on" : ""}`}
                    onClick={() => { const n = { ...prefs, theme: o.v }; setPrefs(n); applyTheme(n); }}
                    role="radio" aria-checked={on}
                  >
                    {/* Mini app preview */}
                    <div className={`theme-preview ${previewDark ? "tp-dark" : "tp-light"}`}>
                      <div className="tp-toolbar">
                        <div className="tp-traffic">
                          <span/><span/><span/>
                        </div>
                        <div className="tp-search"/>
                      </div>
                      <div className="tp-body">
                        <div className="tp-sidebar">
                          {[80,60,72,55,68].map((w,i)=>(
                            <div key={i} className="tp-sidebar-row">
                              <div className="tp-sidebar-bar" style={{width:`${w}%`, opacity: 1 - i*0.18}}/>
                            </div>
                          ))}
                        </div>
                        <div className="tp-tracks">
                          {[0,1,2,3].map(i=>(
                            <div key={i} className="tp-track-row" style={{opacity:1-i*0.22}}>
                              <div className="tp-td tp-td-title"/>
                              <div className="tp-td tp-td-bpm"/>
                              <div className="tp-td tp-td-key"/>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="choice-label">{o.l}</div>
                    <div className="choice-desc">{o.d}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════
            4 — DENSITY
            Live preview rows that match the selection
            ══════════════════════════════════════════════ */}
        {step === 4 && (
          <div className="screen screen-choice">
            <div className="screen-head">
              <h2>Track density</h2>
              <p>How many tracks you want visible at once. Adjustable later in preferences.</p>
            </div>
            <div className="choices choices-row">
              {([
                { v: "compact",     l: "Compact",     d: "More tracks, tighter rows",    h: 28 },
                { v: "comfortable", l: "Comfortable", d: "Balanced — recommended",        h: 36 },
                { v: "spacious",    l: "Spacious",    d: "Easier to scan, more padding",  h: 48 },
              ] as { v: UserPreferences["trackDensity"]; l: string; d: string; h: number }[]).map(o => {
                const on = prefs.trackDensity === o.v;
                // How many rows fit in the fixed preview height (148px)
                const count = Math.floor(148 / o.h);
                return (
                  <div
                    key={o.v}
                    className={`choice choice-tall ${on ? "choice-on" : ""}`}
                    onClick={() => { const n = { ...prefs, trackDensity: o.v }; setPrefs(n); applyTheme(n); }}
                    role="radio" aria-checked={on}
                  >
                    {/* Live row preview */}
                    <div className="density-preview">
                      {PREV_TRACKS.slice(0, count).map((t, i) => (
                        <div
                          key={i}
                          className="dp-row"
                          style={{ height: o.h, opacity: 1 - i * (0.75 / count) }}
                        >
                          <div className="dp-dot"/>
                          <div className="dp-title">{t.title}</div>
                          <div className="dp-artist">{t.artist}</div>
                          <div className="dp-bpm">{t.bpm}</div>
                          <div className="dp-key" style={{ color: camelotColor(t.key) }}>{t.key}</div>
                        </div>
                      ))}
                    </div>
                    <div className="choice-label">{o.l}</div>
                    <div className="choice-desc">{o.d}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════
            5 — READY
            ══════════════════════════════════════════════ */}
        {step === 5 && (
          <div className="screen screen-ready">
            <div className="ready-icon">
              <svg width="52" height="52" viewBox="0 0 52 52" fill="none">
                <circle cx="26" cy="26" r="22" stroke="var(--blue)" strokeWidth="2"/>
                <path d="M16 26 L22 32 L36 18"
                  stroke="var(--blue)" strokeWidth="2.5"
                  strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
            <h2 className="ready-title">You're all set.</h2>
            <p className="ready-sub">Here's what happens when you open Cadence:</p>

            <div className="ready-list">
              {prefs.importPath && (
                <div className="ready-item">
                  <div className="ri-dot ri-dot-blue"/>
                  <div className="ri-text">
                    <strong>
                      {prefs.importSource === "rekordbox" ? "rekordbox" : "Serato DJ"} library imported
                    </strong>
                    <span>
                      {" — "}
                      {detected.find(d => d.path === prefs.importPath)?.trackCount.toLocaleString()}
                      {" tracks, playlists and metadata preserved"}
                    </span>
                  </div>
                </div>
              )}
              <div className="ready-item">
                <div className="ri-dot ri-dot-blue"/>
                <div className="ri-text">
                  <strong>
                    Keys shown as {
                      prefs.exportFormat === "camelot" ? "Camelot" :
                      prefs.exportFormat === "musical"  ? "Musical notation" :
                      "Open Key"
                    }
                  </strong>
                  <span> — across the track list and all exports</span>
                </div>
              </div>
              <div className="ready-item">
                <div className="ri-dot"/>
                <div className="ri-text">
                  <strong>Analysis runs on demand only</strong>
                  <span> — BPM, key, beatgrid, and quality when you ask for it</span>
                </div>
              </div>
              <div className="ready-item">
                <div className="ri-dot"/>
                <div className="ri-text">
                  <strong>Nothing modified automatically</strong>
                  <span> — every change is explicit, reversible, and confirmed by you</span>
                </div>
              </div>
            </div>
          </div>
        )}

      </div>

      {/* ── CHROME ── */}
      <div className="ob-chrome">
        <div className="ob-dots" role="tablist">
          {Array.from({ length: TOTAL }).map((_, i) => (
            <div key={i}
              className={`ob-dot ${i === step ? "dot-on" : i < step ? "dot-done" : ""}`}
              role="tab" aria-selected={i === step}/>
          ))}
        </div>
        <div className="ob-btns">
          {step > 0 && (
            <button className="btn-back" onClick={() => go(step - 1)}>Back</button>
          )}
          {step === 1 && (
            <button className="btn-skip" onClick={() => go(step + 1)}>Skip for now</button>
          )}
          <button
            className="btn-cta"
            onClick={() => isLast ? onComplete(prefs) : go(step + 1)}
            autoFocus
          >
            {isLast
              ? "Open Cadence"
              : step === 1 && prefs.importPath
                ? "Import & Continue"
                : "Continue"}
          </button>
        </div>
      </div>

    </div>
  );
}
