import { useState, useEffect } from "react";
import { ActiveView } from "../AppShell";

interface Props { topFeatures: string[]; activeView: ActiveView; onDone: ()=>void; scanDone: boolean; }
interface TipDef { id:string; title:string; body:string; anchor:"sidebar-health"|"sidebar-library"|"sidebar-prep"|"toolbar-publish"; arrowDir:"right"|"left"|"top"|"bottom"; }

const FEATURE_TIPS: Record<string,TipDef> = {
  "clean-library":      { id:"clean-library",      title:"Your cleanup cockpit",   body:"Health shows every library issue — duplicates, orphans, missing files — with counts updated live. Amber badges mean attention needed.",      anchor:"sidebar-health",  arrowDir:"right" },
  "audio-quality":      { id:"audio-quality",      title:"Quality gate",           body:"Low Quality flags tracks below 320kbps or with clipping. Objective signal metrics only — nothing subjective, no guessing.",  anchor:"sidebar-health",  arrowDir:"right" },
  "analyze-tracks":     { id:"analyze-tracks",     title:"Analysis on demand",     body:"BPM, key, and beatgrid run only when you ask. Nothing silent, nothing automatic. You control when analysis happens.",                        anchor:"toolbar-publish", arrowDir:"bottom"},
  "build-sets":         { id:"build-sets",         title:"Build better sets",      body:"Prep is your gig cockpit. Seed a playlist, get key-compatible suggestions — all explained, all reversible.",              anchor:"sidebar-prep",    arrowDir:"right" },
  "sync-rekordbox":     { id:"sync-rekordbox",     title:"Publish to rekordbox",   body:"When ready, Publish sends your library to rekordbox via XML. Always a diff preview first — never a surprise.",               anchor:"toolbar-publish", arrowDir:"bottom"},
  "organize-playlists": { id:"organize-playlists", title:"Playlists & crates",     body:"All playlists live in Library. Drag, nest, reorganize — they sync to rekordbox and Serato on the next Publish.",                  anchor:"sidebar-library", arrowDir:"right" },
};
const FALLBACKS: TipDef[] = [
  { id:"f1", title:"Three areas, nothing buried", body:"Library, Prep, and Health are always visible in the sidebar. Every feature in Cadence lives in one of these three places.", anchor:"sidebar-library", arrowDir:"right" },
  { id:"f2", title:"Fix your library first",      body:"Health just finished a full scan. Amber badges show exactly what needs attention — click any badge to jump straight there.",     anchor:"sidebar-health",  arrowDir:"right" },
  { id:"f3", title:"Publish when you're ready",   body:"Nothing leaves Cadence until you hit Publish. You always get a diff preview. Every export is reversible for 30 days.",     anchor:"toolbar-publish", arrowDir:"bottom"},
];

function getPos(anchor: TipDef["anchor"]) {
  switch(anchor) {
    case "sidebar-library":  return { top:130, left:236 };
    case "sidebar-prep":     return { top:260, left:236 };
    case "sidebar-health":   return { top:340, left:236 };
    case "toolbar-publish":  return { top:52,  right:90 };
  }
}
function getSpot(anchor: TipDef["anchor"]): React.CSSProperties {
  switch(anchor) {
    case "sidebar-library":  return { top:112, left:14, width:192, height:30 };
    case "sidebar-prep":     return { top:240, left:14, width:192, height:30 };
    case "sidebar-health":   return { top:290, left:14, width:192, height:120 };
    case "toolbar-publish":  return { top:8,   right:50, width:76, height:28 };
  }
}

export default function TooltipSystem({ topFeatures, onDone, scanDone }: Props) {
  const [visible, setVisible] = useState(false);
  const [step,    setStep]    = useState(0);

  useEffect(() => {
    if (scanDone) { const t = setTimeout(() => setVisible(true), 600); return () => clearTimeout(t); }
  }, [scanDone]);

  const tips: TipDef[] = (() => {
    if (!topFeatures?.length) return FALLBACKS;
    const picked = topFeatures.map(f => FEATURE_TIPS[f]).filter(Boolean).slice(0,3);
    if (!picked.length) return FALLBACKS;
    if (picked.length < 3) { const ex = FALLBACKS.find(f => !picked.find(p=>p.anchor===f.anchor)); if(ex) picked.push(ex); }
    return picked.slice(0,3);
  })();

  const cur = tips[step];
  if (!visible || !cur) return null;

  const pos  = getPos(cur.anchor);
  const spot = getSpot(cur.anchor);
  const isFirst = step === 0;
  const isLast  = step === tips.length - 1;

  return (
    <>
      <div className="tooltip-spotlight" style={spot} aria-hidden/>
      <div className="tooltip-bubble" style={{ top: pos.top, left:(pos as any).left, right:(pos as any).right }}>
        <div className={`tooltip-arrow ${cur.arrowDir}`} aria-hidden/>
        <div className="tooltip-step">Tip {step+1} of {tips.length}</div>
        <div className="tooltip-title">{cur.title}</div>
        <div className="tooltip-body">{cur.body}</div>
        <div className="tooltip-footer">
          <button className="tooltip-skip" onClick={() => { setVisible(false); onDone(); }}>
            Skip all
          </button>
          <div className="tooltip-spacer"/>
          <div className="tooltip-nav">
            <div className="tooltip-dots">
              {tips.map((_,i) => (
                <div
                  key={i}
                  className={`tooltip-dot ${i===step?"on":""}`}
                  onClick={() => setStep(i)}
                  style={{ cursor:"pointer" }}
                  title={`Go to tip ${i+1}`}
                />
              ))}
            </div>
            {/* Back button — only visible after first step */}
            {!isFirst && (
              <button className="tooltip-back" onClick={() => setStep(s => s - 1)}>
                ←
              </button>
            )}
            <button
              className="tooltip-next"
              onClick={() => {
                if (!isLast) { setStep(s => s + 1); }
                else         { setVisible(false); onDone(); }
              }}
            >
              {isLast ? "Done" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
