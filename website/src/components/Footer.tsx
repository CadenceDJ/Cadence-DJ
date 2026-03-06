import Link from "next/link";
import { siteConfig } from "@/lib/site-config";

const footerColumns = [
  {
    title: "Product",
    links: [
      { label: "Features", href: siteConfig.links.product },
      { label: "How It Works", href: siteConfig.links.howItWorks },
      { label: "Pricing", href: siteConfig.links.pricing },
      { label: "Get Early Access", href: siteConfig.links.waitlist },
    ],
  },
  {
    title: "Resources",
    links: [
      { label: "Guides", href: siteConfig.links.blog },
      { label: "Support", href: siteConfig.links.support },
      { label: "Status", href: siteConfig.links.status },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacy", href: siteConfig.links.privacy },
      { label: "Terms", href: siteConfig.links.terms },
    ],
  },
] as const;

export default function Footer() {
  return (
    <footer className="border-t border-border-glass bg-[var(--bg-surface)]">
      <div className="mx-auto max-w-6xl px-6 py-16">
        {/* ── Top: logo + columns ─────────────────── */}
        <div className="grid gap-12 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
          {/* Brand column */}
          <div className="flex flex-col gap-4">
            <Link href="/" className="inline-flex">
              <span className="gradient-text text-xl font-bold tracking-tight">
                {siteConfig.name}
              </span>
            </Link>
            <p className="max-w-xs text-sm leading-relaxed text-text-2">
              {siteConfig.tagline}
            </p>
            <p className="text-sm leading-relaxed text-text-3">
              Built for DJs who care about their library.
            </p>
          </div>

          {/* Link columns */}
          {footerColumns.map((column) => (
            <div key={column.title}>
              <h3 className="mb-4 text-xs font-semibold uppercase tracking-widest text-text-3">
                {column.title}
              </h3>
              <ul className="flex flex-col gap-3">
                {column.links.map((link) => (
                  <li key={`${column.title}-${link.label}`}>
                    <Link
                      href={link.href}
                      className="
                        text-sm text-text-2
                        transition-colors hover:text-text-1
                      "
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* ── Divider ─────────────────────────────── */}
        <div className="my-10 h-px bg-border-glass" />

        {/* ── Bottom: copyright ────────────────────── */}
        <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
          <p className="text-xs text-text-4">
            &copy; {new Date().getFullYear()} {siteConfig.name}. All rights
            reserved.
          </p>
          <div className="flex items-center gap-6">
            <Link
              href={siteConfig.links.privacy}
              className="text-xs text-text-4 transition-colors hover:text-text-2"
            >
              Privacy
            </Link>
            <Link
              href={siteConfig.links.terms}
              className="text-xs text-text-4 transition-colors hover:text-text-2"
            >
              Terms
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
