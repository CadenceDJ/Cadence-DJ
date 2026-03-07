import { useRef, useEffect } from "react";

interface TurntableVinylProps {
  size?: number;
  className?: string;
}

export default function TurntableVinyl({ size = 200, className }: TurntableVinylProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const discRef = useRef<HTMLDivElement>(null);
  const angle = useRef(0);
  const targetAngle = useRef(0);
  const lastCursorAngle = useRef<number | null>(null);
  const hovering = useRef(false);
  const rafId = useRef(0);

  useEffect(() => {
    const wrap = wrapRef.current;
    const disc = discRef.current;
    if (!wrap || !disc) return;

    const animate = () => {
      if (hovering.current) {
        angle.current += (targetAngle.current - angle.current) * 0.12;
      } else {
        angle.current += 0.3;
        targetAngle.current = angle.current;
      }
      disc.style.transform = `rotate(${angle.current}deg)`;
      rafId.current = requestAnimationFrame(animate);
    };

    const onMove = (e: MouseEvent) => {
      const rect = wrap.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const ca = Math.atan2(e.clientY - cy, e.clientX - cx) * (180 / Math.PI);
      if (!hovering.current) { hovering.current = true; lastCursorAngle.current = ca; return; }
      if (lastCursorAngle.current !== null) {
        let d = ca - lastCursorAngle.current;
        if (d > 180) d -= 360; if (d < -180) d += 360;
        targetAngle.current += d;
      }
      lastCursorAngle.current = ca;
    };

    const onLeave = () => { hovering.current = false; lastCursorAngle.current = null; };

    rafId.current = requestAnimationFrame(animate);
    wrap.addEventListener("mousemove", onMove);
    wrap.addEventListener("mouseleave", onLeave);
    return () => {
      wrap.removeEventListener("mousemove", onMove);
      wrap.removeEventListener("mouseleave", onLeave);
      cancelAnimationFrame(rafId.current);
    };
  }, []);

  const discSize = size * 0.9;
  const labelSize = size * 0.26;
  const svgSize = Math.round(size * 0.12);
  const glowInset = -Math.round(size * 0.05);

  return (
    <div
      ref={wrapRef}
      className={className}
      style={{
        position: "relative",
        width: size,
        height: size,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <div
        ref={discRef}
        style={{
          width: discSize,
          height: discSize,
          borderRadius: "50%",
          background:
            "conic-gradient(from 0deg, #1a1a2e 0deg, #0d0d1a 30deg, #1a1a2e 60deg, #0d0d1a 90deg, #1a1a2e 120deg, #0d0d1a 150deg, #1a1a2e 180deg, #0d0d1a 210deg, #1a1a2e 240deg, #0d0d1a 270deg, #1a1a2e 300deg, #0d0d1a 330deg, #1a1a2e 360deg)",
          boxShadow:
            "0 0 40px rgba(216,92,116,0.15), 0 0 80px rgba(102,86,178,0.08), inset 0 0 30px rgba(0,0,0,0.5)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          willChange: "transform",
        }}
      >
        {/* Grooves */}
        {[70, 58, 46].map((s, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              width: s + "%",
              height: s + "%",
              borderRadius: "50%",
              border: "1px solid rgba(255,255,255,0.04)",
            }}
          />
        ))}
        {/* Label */}
        <div
          style={{
            width: labelSize,
            height: labelSize,
            borderRadius: "50%",
            background: "linear-gradient(135deg, #1a1428, #0d0a14)",
            border: "1px solid rgba(255,255,255,0.1)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1,
          }}
        >
          <svg width={svgSize} height={svgSize} viewBox="0 0 20 20" fill="none">
            <rect x="1" y="4" width="3" height="12" rx="1.5" fill="white" opacity="0.90" />
            <rect x="6" y="7" width="3" height="7" rx="1.5" fill="white" opacity="0.55" />
            <rect x="11" y="2" width="3" height="16" rx="1.5" fill="white" opacity="1.00" />
            <rect x="16" y="5" width="3" height="10" rx="1.5" fill="white" opacity="0.70" />
          </svg>
        </div>
      </div>
      {/* Glow */}
      <div
        style={{
          position: "absolute",
          inset: glowInset,
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(216,92,116,0.08) 60%, transparent 70%)",
          pointerEvents: "none",
        }}
      />
    </div>
  );
}
