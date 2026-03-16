import type { Metadata } from "next";
import { siteConfig } from "@/lib/site-config";
import { changelog } from "@/lib/changelog";
import Section from "@/components/Section";

export const metadata: Metadata = {
  title: "Changelog — Cadence",
  description:
    "Track every improvement, feature, and fix in Cadence. See what's new in the latest version.",
  alternates: {
    canonical: `${siteConfig.url}/changelog`,
  },
  openGraph: {
    title: "Changelog — Cadence",
    description:
      "Track every improvement, feature, and fix in Cadence. See what's new in the latest version.",
    url: `${siteConfig.url}/changelog`,
  },
};

function formatDate(iso: string): string {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function ChangelogPage() {
  return (
    <Section
      as="h1"
      eyebrow="Changelog"
      title="What's New"
      subtitle="Track every improvement, feature, and fix."
      className="pt-8 pb-16"
    >
      {/* ── Timeline ─────────────────────────────────── */}
      <div className="relative mx-auto max-w-3xl">
        {/* Vertical timeline line */}
        <div className="absolute left-[7.5rem] top-0 hidden h-full w-px bg-border-default md:block" />

        <div className="flex flex-col gap-10">
          {changelog.map((entry, i) => {
            const isLatest = i === 0;

            return (
              <div
                key={entry.version}
                className="group relative flex flex-col gap-4 md:flex-row md:gap-10"
              >
                {/* ── Left: date + version ──────────────── */}
                <div className="flex shrink-0 items-start gap-3 md:w-[7.5rem] md:flex-col md:items-end md:gap-1.5 md:text-right">
                  <time className="text-sm text-text-3">
                    {formatDate(entry.date)}
                  </time>
                  <div className="flex items-center gap-2 md:flex-row-reverse">
                    <span className="rounded-full bg-bg-elevated px-2.5 py-0.5 text-xs font-semibold text-text-2 ring-1 ring-border-default">
                      v{entry.version}
                    </span>
                    {isLatest && (
                      <span className="rounded-full bg-accent-pink/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-accent-pink">
                        Latest
                      </span>
                    )}
                  </div>
                </div>

                {/* ── Timeline dot (desktop only) ──────── */}
                <div className="absolute left-[7.35rem] top-1 hidden h-2.5 w-2.5 rounded-full border-2 border-border-default bg-bg-elevated md:block" />

                {/* ── Right: card ───────────────────────── */}
                <div className="flex-1 rounded-2xl border border-border-default bg-bg-elevated p-6">
                  <h2 className="mb-4 text-lg font-bold text-text-1">
                    {entry.title}
                  </h2>

                  {/* Highlights */}
                  {entry.highlights.length > 0 && (
                    <ul className="mb-4 flex flex-col gap-2">
                      {entry.highlights.map((item) => (
                        <li
                          key={item}
                          className="flex items-start gap-2.5 text-sm leading-relaxed text-text-2"
                        >
                          <span className="mt-0.5 shrink-0 text-accent-pink">
                            &#10022;
                          </span>
                          {item}
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Improvements */}
                  {entry.improvements && entry.improvements.length > 0 && (
                    <div className="mb-4">
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-widest text-text-3">
                        Improvements
                      </h3>
                      <ul className="flex flex-col gap-2">
                        {entry.improvements.map((item) => (
                          <li
                            key={item}
                            className="flex items-start gap-2.5 text-sm leading-relaxed text-text-2"
                          >
                            <span className="mt-0.5 shrink-0 text-accent-orange">
                              &uarr;
                            </span>
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Fixes */}
                  {entry.fixes && entry.fixes.length > 0 && (
                    <div>
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-widest text-text-3">
                        Fixes
                      </h3>
                      <ul className="flex flex-col gap-2">
                        {entry.fixes.map((item) => (
                          <li
                            key={item}
                            className="flex items-start gap-2.5 text-sm leading-relaxed text-text-2"
                          >
                            <span className="mt-0.5 shrink-0 text-accent-green">
                              &#10003;
                            </span>
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Section>
  );
}
