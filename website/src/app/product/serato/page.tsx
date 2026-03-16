import type { Metadata } from "next";
import Link from "next/link";
import Button from "@/components/Button";
import GlassCard from "@/components/GlassCard";
import Section from "@/components/Section";
import AppScreenshot from "@/components/AppScreenshot";
import { siteConfig } from "@/lib/site-config";

export const metadata: Metadata = {
  title: "Serato Library & Crate Manager for macOS",
  description:
    "Organize your Serato library and crates with Cadence. Clean up duplicates, fix broken paths, and keep your crates structured — safely on macOS.",
  alternates: {
    canonical: `${siteConfig.url}/product/serato`,
  },
};

export default function SeratoPage() {
  return (
    <>
      {/* ── BreadcrumbList JSON-LD ──────────────────────── */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              {
                "@type": "ListItem",
                position: 1,
                name: "Home",
                item: siteConfig.url,
              },
              {
                "@type": "ListItem",
                position: 2,
                name: "Product",
                item: `${siteConfig.url}/product`,
              },
              {
                "@type": "ListItem",
                position: 3,
                name: "Serato",
                item: `${siteConfig.url}/product/serato`,
              },
            ],
          }),
        }}
      />

      {/* ───────────────────────────────────────────────────────
          Hero
      ──────────────────────────────────────────────────────── */}
      <Section
        as="h1"
        eyebrow="Product &middot; Serato"
        title="Keep your Serato crates clean and organized."
        subtitle="Cadence reads your Serato database directly and gives you tools to find problems, clean up your crates, and fix issues that Serato itself doesn't surface."
        className="pt-8 pb-2 [&>div]:mb-4"
      />

      {/* ───────────────────────────────────────────────────────
          Serato Pain Points
      ──────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <div className="flex flex-col items-center gap-12 lg:flex-row">
          <div className="flex-1 space-y-4">
            <p className="text-sm font-semibold uppercase tracking-widest text-accent-pink">
              Serato&apos;s Blind Spots
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-text-1 sm:text-4xl">
              Crates grow messy. Serato won&apos;t tell you.
            </h2>
            <p className="max-w-xl text-lg leading-relaxed text-text-2">
              Serato DJ Pro stores library data in a local database and
              hidden files alongside your music. Over time, crates accumulate
              duplicate entries, files get moved to new locations, and
              metadata falls out of sync. Serato itself doesn&apos;t offer
              tools to audit or clean this up.
            </p>
            <p className="max-w-xl text-lg leading-relaxed text-text-2">
              Cadence fills that gap. It reads the Serato database directly,
              surfaces issues across your crates and subcrates, and gives you
              a clear path to fix them — without touching your cue points or
              beat grids.
            </p>
          </div>

          <div className="w-full flex-1">
            <AppScreenshot
              src="/screenshots/app-tracks.png"
              alt="Cadence — Unified Library View showing Serato tracks"
              width={2312}
              height={1412}
              className="ring-1 ring-border-default"
            />
          </div>
        </div>
      </section>

      {/* ───────────────────────────────────────────────────────
          Crates vs Playlists
      ──────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <div className="flex flex-col items-center gap-12 lg:flex-row-reverse">
          <div className="flex-1 space-y-4">
            <p className="text-sm font-semibold uppercase tracking-widest text-accent-pink">
              Crate-Aware
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-text-1 sm:text-4xl">
              Understands crates, subcrates, and smart crates.
            </h2>
            <p className="max-w-xl text-lg leading-relaxed text-text-2">
              Serato&apos;s crate system is different from rekordbox playlists.
              A single track can live in multiple crates. Subcrates create a
              hierarchy. Smart crates auto-populate based on rules. Cadence
              understands all of this and shows you exactly where each track
              appears across your crate structure.
            </p>
            <p className="max-w-xl text-lg leading-relaxed text-text-2">
              This means when Cadence flags a duplicate, you can see every
              crate it belongs to — so you make informed decisions about which
              copy to keep and which to remove.
            </p>
          </div>

          <div className="w-full flex-1">
            <AppScreenshot
              src="/screenshots/app-duplicates.png"
              alt="Cadence — Duplicate Finder showing grouped Serato tracks"
              width={2312}
              height={1412}
              className="ring-1 ring-border-default"
            />
          </div>
        </div>
      </section>

      {/* ───────────────────────────────────────────────────────
          Serato-Specific Features
      ──────────────────────────────────────────────────────── */}
      <Section
        eyebrow="Built for Serato"
        title="Tools designed around the Serato workflow."
      >
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              title: "Crate Tree Browser",
              description:
                "Navigate your full crate and subcrate hierarchy in a clean tree view. See track counts per crate and spot empty or bloated entries instantly.",
            },
            {
              title: "Cross-Crate Duplicates",
              description:
                "Find tracks that appear in multiple crates. Review where each copy lives and decide which entries to keep based on your organizational logic.",
            },
            {
              title: "Broken Path Finder",
              description:
                "Detect files that have moved or drives that are disconnected. Cadence flags every broken reference so you can relocate files before your next set.",
            },
            {
              title: "Library Health Checks",
              description:
                "Run a full scan to find missing files, incomplete tags, low-quality audio, and database entries that point to nothing. Fix issues one by one or in batch.",
            },
            {
              title: "Metadata Viewer",
              description:
                "See track metadata including Camelot key notation with color coding, BPM, genre, artist, and audio format — all read from the Serato database.",
            },
            {
              title: "Safe Cleanup",
              description:
                "Every action in Cadence requires explicit confirmation. Files are sent to Trash, never permanently deleted. Automatic backups are created before any modification.",
            },
          ].map((feature) => (
            <GlassCard key={feature.title} hover>
              <div className="flex h-full flex-col gap-3">
                <h3 className="text-lg font-semibold text-text-1">
                  {feature.title}
                </h3>
                <p className="mt-auto text-sm leading-relaxed text-text-2">
                  {feature.description}
                </p>
              </div>
            </GlassCard>
          ))}
        </div>
      </Section>

      {/* ───────────────────────────────────────────────────────
          How It Works
      ──────────────────────────────────────────────────────── */}
      <Section
        eyebrow="How It Works"
        title="Three steps to organized Serato crates."
      >
        <div className="grid gap-8 md:grid-cols-3">
          {[
            {
              step: "1",
              title: "Connect your Serato library",
              description:
                "Point Cadence at your Serato database. It reads the library data directly — no manual export, no third-party sync.",
            },
            {
              step: "2",
              title: "Scan and review",
              description:
                "Cadence scans your crates for duplicates, missing files, and metadata issues. Browse results in a clear interface before taking any action.",
            },
            {
              step: "3",
              title: "Clean up safely",
              description:
                "Remove duplicates, fix paths, and clean metadata with preview and undo for every operation. Cue points and beat grids are never touched.",
            },
          ].map((item) => (
            <GlassCard key={item.step}>
              <div className="space-y-3 p-2">
                <span className="text-4xl font-extrabold text-accent-pink">
                  {item.step}
                </span>
                <h3 className="text-lg font-bold text-text-1">
                  {item.title}
                </h3>
                <p className="text-sm leading-relaxed text-text-2">
                  {item.description}
                </p>
              </div>
            </GlassCard>
          ))}
        </div>
      </Section>

      {/* ───────────────────────────────────────────────────────
          Related Features
      ──────────────────────────────────────────────────────── */}
      <Section
        eyebrow="Related"
        title="Explore more Cadence features."
      >
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <GlassCard hover>
            <Link
              href="/guides/serato-crate-organization"
              className="block space-y-2"
            >
              <h3 className="text-lg font-semibold text-text-1">
                Serato Crate Organization Guide &rarr;
              </h3>
              <p className="text-sm leading-relaxed text-text-2">
                Best practices for structuring your crates and subcrates for
                fast set preparation.
              </p>
            </Link>
          </GlassCard>

          <GlassCard hover>
            <Link href="/product/health" className="block space-y-2">
              <h3 className="text-lg font-semibold text-text-1">
                Library Health Checks &rarr;
              </h3>
              <p className="text-sm leading-relaxed text-text-2">
                Run automated scans to catch missing files, bad metadata, and
                low-quality audio across your entire library.
              </p>
            </Link>
          </GlassCard>

          <GlassCard hover>
            <Link href="/product/rekordbox" className="block space-y-2">
              <h3 className="text-lg font-semibold text-text-1">
                rekordbox Support &rarr;
              </h3>
              <p className="text-sm leading-relaxed text-text-2">
                Use both rekordbox and Serato? Cadence manages both libraries
                from a single native macOS app.
              </p>
            </Link>
          </GlassCard>
        </div>
      </Section>

      {/* ───────────────────────────────────────────────────────
          CTA
      ──────────────────────────────────────────────────────── */}
      <section className="px-6 py-20 text-center">
        <h2 className="text-4xl font-extrabold tracking-tight text-text-1 sm:text-5xl">
          Give your Serato library the attention it deserves.
        </h2>
        <p className="mx-auto mt-4 max-w-lg text-lg text-text-2">
          Join the waitlist and be among the first DJs to try Cadence.
        </p>
        <div className="mt-10">
          <Button href="/waitlist" variant="primary" size="lg">
            Join the Waitlist
          </Button>
        </div>
      </section>
    </>
  );
}
