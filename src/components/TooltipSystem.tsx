import { useState, useEffect, useCallback } from "react";
import { selectTooltips, type Tooltip, type TooltipId } from "../lib/tooltips";
import "./TooltipSystem.css";

interface Props {
  topFeatures:  string[];
  dismissedIds: TooltipId[];
  onDone:       (dismissed: TooltipId[]) => void;
  scanDone:     boolean;
}

export default function TooltipSystem({ topFeatures, dismissedIds, onDone, scanDone }: Props) {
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
    const el = document.querySelector(`[data-nav-id="${cur.anchor}"]`);
    if (!el) return;

    // Expand collapsed parent section if needed
    const section = el.closest(".nav-section-body");
    if (section?.classList.contains("collapsed")) {
      section.classList.remove("collapsed");
      // Wait for CSS transition before measuring
      requestAnimationFrame(() => {
        setTimeout(() => setRect(el.getBoundingClientRect()), 260);
      });
      return;
    }

    setRect(el.getBoundingClientRect());
  }, [cur]);

  useEffect(() => {
    if (visible && cur) {
      // Small delay to let DOM settle after scan completion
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

  // Position bubble to the right of the anchor
  const bubbleTop = rect.top + rect.height / 2 - 60;
  const bubbleLeft = rect.right + 16;

  return (
    <>
      <div className="tooltip-spotlight" style={{
        position: "fixed",
        top: rect.top - 4,
        left: rect.left - 4,
        width: rect.width + 8,
        height: rect.height + 8,
      }} aria-hidden/>
      <div className="tooltip-bubble" style={{ top: bubbleTop, left: bubbleLeft }}>
        <div className="tooltip-arrow left" aria-hidden/>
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
