"use client";

import { useRef, useEffect, useState, type ReactNode } from "react";

/* ═══════════════════════════════════════════════════════
   ScrollReveal — fades children up into view when
   they enter the viewport.
   Uses IntersectionObserver, zero JS animation cost
   after the class is toggled (all CSS).
   ═══════════════════════════════════════════════════════ */

type Props = {
  children: ReactNode;
  className?: string;
  /** How far from viewport edge to trigger (0–1) */
  threshold?: number;
};

export default function ScrollReveal({
  children,
  className = "",
  threshold = 0.15,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    // Respect prefers-reduced-motion
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) {
      setVisible(true);
      return;
    }

    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          io.disconnect();
        }
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);

  return (
    <div
      ref={ref}
      className={`scroll-reveal ${visible ? "is-visible" : ""} ${className}`}
    >
      {children}
    </div>
  );
}
