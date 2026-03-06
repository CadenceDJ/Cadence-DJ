import { useState, useEffect, useCallback } from "react";
import { selectTooltips, type Tooltip, type TooltipId } from "../lib/tooltips";
import "./TooltipSystem.css";

interface Props {
  topFeatures:  string[];
  dismissedIds: TooltipId[];
  onDone:       (dismissed: TooltipId[]) => void;
  scanDone:     boolean;
  onExpandSection?: (sectionName: string) => void;
}

/** Map tooltip anchors to sidebar section names */
const ANCHOR_TO_SECTION: Record<string, string> = {
  "nav-health-overview":      "Health",
  "nav-health-quality":       "Health",
  "nav-health-duplicates":    "Health",
  "nav-health-missing-tags":  "Health",
  "nav-health-missing-files": "Health",
  "nav-health-orphans":       "Health",
  "nav-library-all":          "Library",
  "nav-prep-sets":            "Prep",
  "nav-organize":             "Organize",
  "nav-settings":             "",         // settings is always visible
};

export default function TooltipSystem({ topFeatures, dismissedIds, onDone, scanDone, onExpandSection }: Props) {
  const [visible, setVisible] = useState(false);
  const [step,    setStep]    = useState(0);
  const [rect,    setRect]    = useState<DOMRect | null>(null);

  useEffect(() => {
    if (scanDone) { const t = setTimeout(() => setVisible(true), 600); return () => clearTimeout(t); }
  }, [scanDone]);

  const tips: Tooltip[] = selectTooltips(topFeatures, dismissedIds);
  const cur = tips[step];

  // Measure the anchor element position whenever step changes.
  // If the target is inside a collapsed nav section, expand it first.
  const measure = useCallback(() => {
    if (!cur) return;

    // Expand the section via React state if it's collapsed
    const sectionName = ANCHOR_TO_SECTION[cur.anchor];
    if (sectionName && onExpandSection) {
      onExpandSection(sectionName);
    }

    // Wait for section expand animation, then measure
    const doMeasure = () => {
      const el = document.querySelector(`[data-nav-id="${cur.anchor}"]`);
      if (!el) return;
      const r = el.getBoundingClientRect();
      // If element is hidden (zero size), retry after a beat
      if (r.width === 0 && r.height === 0) {
        setTimeout(doMeasure, 100);
        return;
      }
      setRect(r);
    };

    setTimeout(doMeasure, 300);
  }, [cur, onExpandSection]);

  useEffect(() => {
    if (visible && cur) {
      const t = setTimeout(measure, 50);
      return () => clearTimeout(t);
    }
  }, [visible, step, cur, measure]);

  const dismiss = () => {
    const allIds = tips.map(t => t.id);
    onDone([...dismissedIds, ...allIds]);
    setVisible(false);
  };

  if (!visible || !cur || !rect) return null;

  const isFirst = step === 0;
  const isLast  = step === tips.length - 1;

  // Position bubble to the right of the anchor, clamped to viewport
  const BUBBLE_HEIGHT = 180;
  const BUBBLE_WIDTH = 280;
  const MARGIN = 12;
  let bubbleTop = rect.top + rect.height / 2 - 60;
  const bubbleLeft = rect.right + 16;

  // Clamp to viewport bottom
  if (bubbleTop + BUBBLE_HEIGHT > window.innerHeight - MARGIN) {
    bubbleTop = window.innerHeight - BUBBLE_HEIGHT - MARGIN;
  }
  // Clamp to viewport top
  if (bubbleTop < MARGIN) {
    bubbleTop = MARGIN;
  }

  // If bubble would go off-screen to the right, show it to the left instead
  const showLeft = bubbleLeft + BUBBLE_WIDTH > window.innerWidth - MARGIN;
  const finalLeft = showLeft ? rect.left - BUBBLE_WIDTH - 16 : bubbleLeft;

  return (
    <>
      <div className="tooltip-spotlight" style={{
        position: "fixed",
        top: rect.top - 4,
        left: rect.left - 4,
        width: rect.width + 8,
        height: rect.height + 8,
      }} aria-hidden/>
      <div className="tooltip-bubble" style={{ top: bubbleTop, left: finalLeft }}>
        <div className={`tooltip-arrow ${showLeft ? "right" : "left"}`} aria-hidden/>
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
