import Link from "next/link";

/* ═══════════════════════════════════════════════════════
   FeatureCard — feature grid card
   Glass card with icon, title, accent tagline,
   description, and link to /product#slug.
   ═══════════════════════════════════════════════════════ */

/** Inline SVG icons keyed by name from site-config features */
const icons: Record<string, React.ReactNode> = {
  layers: (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2 2 7l10 5 10-5-10-5Z" />
      <path d="m2 17 10 5 10-5" />
      <path d="m2 12 10 5 10-5" />
    </svg>
  ),
  copy: (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  ),
  "folder-sync": (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v1" />
      <path d="M12 10v4h4" />
      <path d="m12 14 1.5-1.5c.9-.9 2.2-1.5 3.5-1.5s2.6.6 3.5 1.5c.4.4.8 1 1 1.5" />
      <path d="M22 22v-4h-4" />
      <path d="m22 18-1.5 1.5c-.9.9-2.2 1.5-3.5 1.5s-2.6-.6-3.5-1.5c-.4-.4-.8-1-1-1.5" />
    </svg>
  ),
  "heart-pulse": (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19.5 12.572l-7.5 7.428-7.5-7.428A5 5 0 0 1 7.5 5c1.56 0 3.05.73 4 1.86V11h1l2-3 2 3h1V6.86A5.49 5.49 0 0 1 21.5 8a5 5 0 0 1-2 4.572Z" />
    </svg>
  ),
  tag: (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z" />
      <circle cx="7.5" cy="7.5" r=".5" fill="currentColor" />
    </svg>
  ),
  "file-search": (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <circle cx="11.5" cy="14.5" r="2.5" />
      <path d="M13.3 16.3 15 18" />
    </svg>
  ),
};

type FeatureCardProps = {
  icon: string;
  title: string;
  tagline: string;
  description: string;
  slug: string;
  className?: string;
};

export default function FeatureCard({
  icon,
  title,
  tagline,
  description,
  slug,
  className = "",
}: FeatureCardProps) {
  return (
    <Link
      href={`/product#${slug}`}
      className={`
        group glass-panel gradient-border
        flex flex-col gap-4 rounded-2xl p-6
        transition-all duration-500 ease-[cubic-bezier(0.23,1,0.32,1)]
        hover:-translate-y-1.5 hover:scale-[1.02]
        hover:shadow-xl hover:shadow-accent-pink/8
        hover:border-border-glass-strong
        active:scale-[0.98] active:duration-100
        ${className}
      `}
    >
      {/* ── Icon ───────────────────────────────────── */}
      <div
        className="
          flex h-10 w-10 items-center justify-center
          rounded-xl bg-bg-glass text-accent-pink
          transition-colors group-hover:bg-bg-glass-hover
        "
      >
        {icons[icon] ?? (
          <span className="text-xs font-bold uppercase text-text-3">
            {icon.slice(0, 2)}
          </span>
        )}
      </div>

      {/* ── Title ──────────────────────────────────── */}
      <h3 className="text-lg font-semibold text-text-1">{title}</h3>

      {/* ── Tagline ────────────────────────────────── */}
      <p className="text-sm font-medium text-accent-pink">{tagline}</p>

      {/* ── Description ────────────────────────────── */}
      <p className="text-sm leading-relaxed text-text-2">{description}</p>

      {/* ── Arrow hint ─────────────────────────────── */}
      <span
        className="
          mt-auto inline-flex items-center gap-1
          text-xs font-medium text-text-3
          transition-colors group-hover:text-accent-pink
        "
        aria-hidden="true"
      >
        Learn more
        <svg
          width="14"
          height="14"
          viewBox="0 0 14 14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="transition-transform group-hover:translate-x-0.5"
        >
          <path d="M5 2.5 9.5 7 5 11.5" />
        </svg>
      </span>
    </Link>
  );
}
