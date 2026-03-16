import type { ReactNode } from "react";

type GlassCardProps = {
  children: ReactNode;
  className?: string;
  hover?: boolean;
  gradientBorder?: boolean;
};

export default function GlassCard({
  children,
  className = "",
  hover = false,
  gradientBorder: _gradientBorder = false,
}: GlassCardProps) {
  return (
    <div
      className={`
        rounded-xl border border-border-default bg-bg-elevated p-6
        ${
          hover
            ? "transition-all duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] hover:-translate-y-0.5 hover:border-border-hover hover:bg-bg-hover hover:shadow-[0_8px_24px_rgba(0,0,0,0.2)] active:scale-[0.98] active:duration-100"
            : ""
        }
        ${className}
      `}
    >
      {children}
    </div>
  );
}
