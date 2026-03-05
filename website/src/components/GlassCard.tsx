import type { ReactNode } from "react";

/* ═══════════════════════════════════════════════════════
   GlassCard — glass-morphism card container
   Uses .glass-panel base with optional gradient border
   and hover lift effect.
   ═══════════════════════════════════════════════════════ */

type GlassCardProps = {
  children: ReactNode;
  className?: string;
  /** Enable a subtle lift + glow on hover */
  hover?: boolean;
  /** Wrap the card in a gradient-border pseudo-element */
  gradientBorder?: boolean;
};

export default function GlassCard({
  children,
  className = "",
  hover = false,
  gradientBorder = false,
}: GlassCardProps) {
  return (
    <div
      className={`
        glass-panel rounded-2xl p-6
        ${gradientBorder ? "gradient-border" : ""}
        ${
          hover
            ? "transition-all duration-300 hover:-translate-y-1 hover:shadow-lg hover:shadow-accent-pink/5 hover:border-border-glass-strong"
            : ""
        }
        ${className}
      `}
    >
      {children}
    </div>
  );
}
