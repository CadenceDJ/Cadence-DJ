import { useState, useEffect } from "react";
import { selectTooltips, type Tooltip, type TooltipAnchor, type TooltipId } from "../lib/tooltips";

interface Props {
  topFeatures:  string[];
  dismissedIds: TooltipId[];
  onDone:       (dismissed: TooltipId[]) => void;
  scanDone:     boolean;
}

function getPos(anchor: TooltipAnchor) {
  switch(anchor) {
    case "sidebar-library":  return { top:130, left:236 };
    case "sidebar-prep":     return { top:260, left:236 };
    case "sidebar-health":   return { top:340, left:236 };
    case "toolbar-publish":  return { top:52,  right:90 };
  }
}
function getSpot(anchor: TooltipAnchor): React.CSSProperties {
  switch(anchor) {
    case "sidebar-library":  return { top:112, left:14, width:192, height:30 };
    case "sidebar-prep":     return { top:240, left:14, width:192, height:30 };
    case "sidebar-health":   return { top:290, left:14, width:192, height:120 };
    case "toolbar-publish":  return { top:8,   right:50, width:76, height:28 };
  }
}

export default function TooltipSystem({ topFeatures, dismissedIds, onDone, scanDone }: Props) {
  const [visible, setVisible] = useState(false);
  const [step,    setStep]    = useState(0);

  useEffect(() => {
    if (scanDone) { const t = setTimeout(() => setVisible(true), 600); return () => clearTimeout(t); }
  }, [scanDone]);

  const tips: Tooltip[] = selectTooltips(topFeatures, dismissedIds);

  const dismiss = () => {
    const allIds = tips.map(t => t.id);
    onDone([...dismissedIds, ...allIds]);
    setVisible(false);
  };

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
          <button className="tooltip-skip" onClick={dismiss}>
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
            {!isFirst && (
              <button className="tooltip-back" onClick={() => setStep(s => s - 1)}>
                &larr;
              </button>
            )}
            <button
              className="tooltip-next"
              onClick={() => {
                if (!isLast) { setStep(s => s + 1); }
                else         { dismiss(); }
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
