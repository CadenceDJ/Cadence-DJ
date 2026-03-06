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
            ? "transition-all duration-500 ease-[cubic-bezier(0.23,1,0.32,1)] hover:-translate-y-1.5 hover:scale-[1.02] hover:shadow-xl hover:shadow-accent-pink/8 hover:border-border-glass-strong active:scale-[0.98] active:duration-100"
            : ""
        }
        ${className}
      `}
    >
      {children}
    </div>
  );
}
