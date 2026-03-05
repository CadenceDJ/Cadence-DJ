import type { ReactNode } from "react";

/* ═══════════════════════════════════════════════════════
   Section — page section wrapper with optional heading block
   Provides consistent max-width, padding, and anchor-link id.
   ═══════════════════════════════════════════════════════ */

type SectionProps = {
  children?: ReactNode;
  className?: string;
  /** HTML id for anchor links (e.g. "features") */
  id?: string;
  /** Small uppercase label above the title */
  eyebrow?: string;
  /** Section heading */
  title?: string;
  /** Supporting text below the title */
  subtitle?: string;
};

export default function Section({
  children,
  className = "",
  id,
  eyebrow,
  title,
  subtitle,
}: SectionProps) {
  return (
    <section id={id} className={`mx-auto max-w-6xl px-6 py-20 ${className}`}>
      {/* ── Optional heading block ───────────────────── */}
      {(eyebrow || title || subtitle) && (
        <div className="mx-auto mb-14 max-w-2xl text-center">
          {eyebrow && (
            <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-accent-pink">
              {eyebrow}
            </p>
          )}

          {title && (
            <h2 className="text-3xl font-bold tracking-tight text-text-1 sm:text-4xl">
              {title}
            </h2>
          )}

          {subtitle && (
            <p className="mt-4 text-lg leading-relaxed text-text-2">
              {subtitle}
            </p>
          )}
        </div>
      )}

      {children}
    </section>
  );
}
