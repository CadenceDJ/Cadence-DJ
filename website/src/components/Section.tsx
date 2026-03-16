import type { ReactNode } from "react";

type SectionProps = {
  children?: ReactNode;
  className?: string;
  id?: string;
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  as?: "h1" | "h2" | "h3";
};

export default function Section({
  children,
  className = "",
  id,
  eyebrow,
  title,
  subtitle,
  as: Heading = "h2",
}: SectionProps) {
  return (
    <section id={id} className={`mx-auto max-w-6xl px-6 py-20 ${className}`}>
      {(eyebrow || title || subtitle) && (
        <div className="mx-auto mb-14 max-w-2xl text-center">
          {eyebrow && (
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.15em] text-accent-pink">
              {eyebrow}
            </p>
          )}

          {title && (
            <Heading className={`font-bold tracking-tight text-text-1 ${Heading === "h1" ? "text-4xl sm:text-5xl" : "text-3xl sm:text-4xl"}`}>
              {title}
            </Heading>
          )}

          {subtitle && (
            <p className="mt-4 text-[15px] leading-relaxed text-text-2">
              {subtitle}
            </p>
          )}
        </div>
      )}

      {children}
    </section>
  );
}
