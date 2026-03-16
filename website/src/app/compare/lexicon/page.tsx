import type { Metadata } from "next";
import Link from "next/link";
import GlassCard from "@/components/GlassCard";
import Button from "@/components/Button";
import Section from "@/components/Section";

export const metadata: Metadata = {
  title: "Cadence vs Lexicon: DJ Library Management Compared",
  description:
    "Compare Cadence and Lexicon for DJ library management. See how they differ in approach, platform support, features, and safety model.",
  alternates: {
    canonical: "https://cadencedj.com/compare/lexicon",
  },
};

const comparisonRows = [
  {
    feature: "Platform",
    cadence: "macOS (native app)",
    lexicon: "Windows + macOS",
  },
  {
    feature: "Library Support",
    cadence: "rekordbox + Serato",
    lexicon: "rekordbox + Serato (incl. 4.0) + Traktor + Engine DJ",
  },
  {
    feature: "Duplicate Detection",
    cadence: "Safe duplicate finder with preview before action",
    lexicon: "Overhauled finder with direct editing, merge, and cue copying",
  },
  {
    feature: "File Consolidation",
    cadence: "Consolidation with automatic path updates",
    lexicon: "Available",
  },
  {
    feature: "BPM & Key Analysis",
    cadence: "Delegates to your DJ app's native analysis",
    lexicon: "Built-in BPM engine + OpenKeyScan AI key detection",
  },
  {
    feature: "Statistics & History",
    cadence: "Library health score + diagnostics",
    lexicon: "Redesigned stats, play history import, track timeline",
  },
  {
    feature: "Safety Model",
    cadence: "Preview → Confirm → Backup on every action, trash-not-delete",
    lexicon: "Sync and backup features",
  },
  {
    feature: "Pricing",
    cadence: "Free tier + Pro ($69/yr) + Max ($119/yr)",
    lexicon: "Subscription-based",
  },
  {
    feature: "Cloud Sync",
    cadence: "No cloud (local-only by design)",
    lexicon: "Cloud sync available",
  },
  {
    feature: "Database Approach",
    cadence: "Reads DJ app databases directly on your Mac",
    lexicon: "Imports and exports to DJ apps",
  },
] as const;

function breadcrumbSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: "https://cadencedj.com",
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Compare",
        item: "https://cadencedj.com/compare",
      },
      {
        "@type": "ListItem",
        position: 3,
        name: "Cadence vs Lexicon",
        item: "https://cadencedj.com/compare/lexicon",
      },
    ],
  };
}

export default function CompareLexiconPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(breadcrumbSchema()),
        }}
      />

      {/* ───────────────────────────────────────────────────────
          Hero
      ──────────────────────────────────────────────────────── */}
      <Section className="pt-16 pb-2 [&>div]:mb-4">
        <div className="mx-auto max-w-3xl text-center">
          <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-accent-pink">
            Comparison
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-text-1 sm:text-4xl lg:text-5xl">
            Cadence vs Lexicon: A Factual Comparison
          </h1>
          <p className="mt-6 text-lg leading-relaxed text-text-2">
            Cadence and Lexicon are both tools designed to help DJs manage their
            music libraries. They take different approaches to the problem.
            Cadence is a native macOS app focused on safety and local control.
            Lexicon is a cross-platform tool with broad DJ software support and
            cloud sync. Here is how they compare across the features that matter
            most to working DJs.
          </p>
        </div>
      </Section>

      {/* ───────────────────────────────────────────────────────
          Comparison Table
      ──────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-5xl px-6 py-16">
        <GlassCard>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border-default">
                  <th className="px-6 py-4 text-xs font-semibold uppercase tracking-widest text-text-3">
                    Feature
                  </th>
                  <th className="px-6 py-4 text-xs font-semibold uppercase tracking-widest text-accent-pink">
                    Cadence
                  </th>
                  <th className="px-6 py-4 text-xs font-semibold uppercase tracking-widest text-text-3">
                    Lexicon
                  </th>
                </tr>
              </thead>
              <tbody>
                {comparisonRows.map((row) => (
                  <tr
                    key={row.feature}
                    className="border-b border-border-default last:border-b-0"
                  >
                    <td className="px-6 py-4 font-medium text-text-1">
                      {row.feature}
                    </td>
                    <td className="px-6 py-4 text-text-2">{row.cadence}</td>
                    <td className="px-6 py-4 text-text-2">{row.lexicon}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>
      </section>

      {/* ───────────────────────────────────────────────────────
          Why DJs Choose Cadence
      ──────────────────────────────────────────────────────── */}
      <Section
        eyebrow="Cadence Strengths"
        title="Why DJs choose Cadence"
      >
        <div className="grid gap-6 sm:grid-cols-2">
          {[
            {
              heading: "Native macOS Performance",
              body: "Cadence is built as a true native macOS app, not an Electron wrapper. It launches instantly, renders with the system GPU, and feels like a natural extension of your Mac.",
            },
            {
              heading: "Safety-First Philosophy",
              body: "Every destructive action is gated behind a preview screen. Cadence creates automatic backups before mutations and sends deleted files to Trash instead of permanently removing them.",
            },
            {
              heading: "Local-Only by Design",
              body: "Your library data never leaves your machine. Cadence reads your DJ app databases directly from disk with no cloud dependency, no account requirement, and no sync latency.",
            },
            {
              heading: "Built by a DJ",
              body: "Cadence was born out of frustration with scattered files, unsynced playlists, and clunky tools that never solved the real problem. Every feature exists because the person who built it needed it first.",
            },
          ].map(({ heading, body }) => (
            <GlassCard key={heading} hover>
              <div className="flex flex-col gap-3 p-2">
                <h3 className="text-lg font-semibold text-text-1">{heading}</h3>
                <p className="text-sm leading-relaxed text-text-2">{body}</p>
              </div>
            </GlassCard>
          ))}
        </div>
      </Section>

      {/* ───────────────────────────────────────────────────────
          When Lexicon Might Be a Better Fit
      ──────────────────────────────────────────────────────── */}
      <Section
        eyebrow="Honest Assessment"
        title="When Lexicon might be a better fit"
      >
        <div className="mx-auto max-w-3xl">
          <GlassCard>
            <ul className="space-y-4 p-2">
              {[
                {
                  heading: "You need Windows support.",
                  body: "Cadence is macOS-only. If your primary machine runs Windows, Lexicon has you covered.",
                },
                {
                  heading: "You use Traktor or Engine DJ.",
                  body: "Cadence currently supports rekordbox and Serato. If you work with Traktor or Engine DJ, Lexicon offers support for those platforms.",
                },
                {
                  heading: "You want built-in BPM/key analysis.",
                  body: "Lexicon includes its own BPM engine and AI-powered key detection via OpenKeyScan. Cadence delegates analysis to your DJ app's native tools.",
                },
                {
                  heading: "You want cloud sync or play history.",
                  body: "Cadence is deliberately local-only. If syncing across machines or tracking play history from your DJ sessions matters to you, Lexicon provides those features.",
                },
              ].map(({ heading, body }) => (
                <li key={heading} className="flex gap-3">
                  <span className="mt-0.5 shrink-0 text-accent-pink" aria-hidden="true">
                    &#8250;
                  </span>
                  <div>
                    <p className="font-medium text-text-1">{heading}</p>
                    <p className="mt-1 text-sm leading-relaxed text-text-2">
                      {body}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </GlassCard>
        </div>
      </Section>

      {/* ───────────────────────────────────────────────────────
          Learn More Links
      ──────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-3xl px-6 py-12">
        <div className="text-center text-sm text-text-2">
          <p>
            Learn more about specific Cadence features:{" "}
            <Link href="/product" className="text-accent-pink hover:underline">
              Product Overview
            </Link>
            {" / "}
            <Link
              href="/product/rekordbox"
              className="text-accent-pink hover:underline"
            >
              rekordbox Support
            </Link>
            {" / "}
            <Link
              href="/product/serato"
              className="text-accent-pink hover:underline"
            >
              Serato Support
            </Link>
          </p>
        </div>
      </section>

      {/* ───────────────────────────────────────────────────────
          CTA
      ──────────────────────────────────────────────────────── */}
      <section className="px-6 py-32 text-center">
        <h2 className="gradient-text text-4xl font-extrabold tracking-tight sm:text-5xl">
          Try Cadence for yourself.
        </h2>
        <p className="mx-auto mt-4 max-w-lg text-lg text-text-2">
          Join the waitlist and see how Cadence handles your library.
        </p>
        <div className="mt-10 flex flex-col items-center gap-4 sm:flex-row sm:justify-center">
          <Button href="/waitlist" variant="primary" size="lg">
            Join the Waitlist
          </Button>
          <Button href="/product" variant="secondary" size="lg">
            Explore Features
          </Button>
        </div>
      </section>
    </>
  );
}
