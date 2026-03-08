import type { Metadata } from "next";
import Link from "next/link";
import Button from "@/components/Button";
import GlassCard from "@/components/GlassCard";
import Section from "@/components/Section";
import AppScreenshot from "@/components/AppScreenshot";
import { siteConfig } from "@/lib/site-config";

export const metadata: Metadata = {
  title: "DJ Duplicate Finder — Safe Audio Duplicate Detection",
  description:
    "Find and remove duplicate tracks across your DJ library safely. Cadence detects duplicates, lets you preview before deleting, and backs up everything automatically.",
  alternates: {
    canonical: `${siteConfig.url}/product/duplicates`,
  },
};

export default function DuplicatesPage() {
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
                item: "https://cadencedj.com",
              },
              {
                "@type": "ListItem",
                position: 2,
                name: "Product",
                item: "https://cadencedj.com/product",
              },
              {
                "@type": "ListItem",
                position: 3,
                name: "Duplicate Finder",
                item: "https://cadencedj.com/product/duplicates",
              },
            ],
          }),
        }}
      />

      {/* ───────────────────────────────────────────────────────
          Hero
      ──────────────────────────────────────────────────────── */}
      <Section
        eyebrow="Product &middot; Duplicate Finder"
        title="Find duplicates. Review first. Undo always."
        subtitle="Cadence scans your entire DJ library for duplicate tracks, groups them for review, and lets you decide what to keep — with automatic backups and zero permanent deletions."
        className="pt-16 pb-2 [&>div]:mb-4"
      />

      {/* ───────────────────────────────────────────────────────
          Why Duplicates Matter
      ──────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <div className="flex flex-col items-center gap-12 lg:flex-row">
          <div className="flex-1 space-y-4">
            <p className="gradient-text text-sm font-semibold uppercase tracking-widest">
              The Problem
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-[var(--text-1)] sm:text-4xl">
              Duplicates waste space and slow you down.
            </h2>
            <p className="max-w-xl text-lg leading-relaxed text-[var(--text-2)]">
              Every DJ accumulates duplicate tracks over time. Downloads from
              different sources, re-imports after switching drives, files copied
              to multiple folders — it adds up. A library with hundreds of
              duplicates means longer search times, wasted disk space, and
              confusion about which version has the best metadata or quality.
            </p>
            <p className="max-w-xl text-lg leading-relaxed text-[var(--text-2)]">
              Most file-level dedup tools don&apos;t understand DJ libraries.
              They can&apos;t tell you which copy is referenced in a rekordbox
              playlist or a Serato crate. Cadence can.
            </p>
          </div>

          <div className="w-full flex-1">
            <AppScreenshot
              src="/screenshots/app-duplicates.png"
              alt="Cadence — Duplicate Finder showing duplicate clusters, track comparison with BPM, key, and file path details"
              width={3456}
              height={2234}
              className="ring-1 ring-white/5"
            />
          </div>
        </div>
      </section>

      {/* ───────────────────────────────────────────────────────
          Detection Methods
      ──────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <div className="flex flex-col items-center gap-12 lg:flex-row-reverse">
          <div className="flex-1 space-y-4">
            <p className="gradient-text text-sm font-semibold uppercase tracking-widest">
              Detection Approach
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-[var(--text-1)] sm:text-4xl">
              Multiple detection methods for accurate results.
            </h2>
            <p className="max-w-xl text-lg leading-relaxed text-[var(--text-2)]">
              Cadence uses multiple strategies to identify duplicates across
              your library. It compares filenames, metadata fields (artist,
              title, duration), and file characteristics to group potential
              matches. This layered approach catches duplicates that a
              simple filename check would miss — like the same track saved
              under different names, or re-encoded versions with slightly
              different file sizes.
            </p>
            <p className="max-w-xl text-lg leading-relaxed text-[var(--text-2)]">
              Each group of potential duplicates is presented side by side so
              you can compare quality, file size, format, and which playlists
              or crates reference each copy.
            </p>
          </div>

          <div className="glass-panel flex aspect-video w-full flex-1 items-center justify-center rounded-2xl">
            <p className="text-sm font-medium text-[var(--text-3)]">
              [Screenshot: Side-by-side duplicate comparison]
            </p>
          </div>
        </div>
      </section>

      {/* ───────────────────────────────────────────────────────
          Safety Model
      ──────────────────────────────────────────────────────── */}
      <Section
        eyebrow="Safety First"
        title="Review before you act. Undo after you do."
      >
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: "Preview Everything",
              description:
                "Every duplicate group shows file details, quality info, and playlist membership. No action happens until you explicitly confirm.",
            },
            {
              title: "Trash, Not Delete",
              description:
                "Removed files go to your system Trash. Nothing is permanently deleted. If you change your mind, restore from Trash at any time.",
            },
            {
              title: "Automatic Backups",
              description:
                "Before any modification, Cadence creates a backup of affected database entries and file references so you can roll back completely.",
            },
            {
              title: "Undo Support",
              description:
                "Made a mistake? Undo the last operation or roll back to a previous backup state. Your library integrity is always protected.",
            },
          ].map((feature) => (
            <GlassCard key={feature.title} hover>
              <div className="flex h-full flex-col gap-3">
                <h3 className="text-lg font-semibold text-[var(--text-1)]">
                  {feature.title}
                </h3>
                <p className="mt-auto text-sm leading-relaxed text-[var(--text-2)]">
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
        title="Three steps to a duplicate-free library."
      >
        <div className="grid gap-8 md:grid-cols-3">
          {[
            {
              step: "1",
              title: "Scan your library",
              description:
                "Cadence analyzes every track in your rekordbox or Serato library and groups potential duplicates by filename, metadata, and file characteristics.",
            },
            {
              step: "2",
              title: "Review matches",
              description:
                "Browse duplicate groups in a clear interface. Compare file quality, format, size, and see which playlists or crates reference each copy.",
            },
            {
              step: "3",
              title: "Remove with confidence",
              description:
                "Select which copies to remove. Cadence moves them to Trash, creates a backup, and updates your DJ app references automatically.",
            },
          ].map((item) => (
            <GlassCard key={item.step} gradientBorder>
              <div className="space-y-3 p-2">
                <span className="gradient-text text-4xl font-extrabold">
                  {item.step}
                </span>
                <h3 className="text-lg font-bold text-[var(--text-1)]">
                  {item.title}
                </h3>
                <p className="text-sm leading-relaxed text-[var(--text-2)]">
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
        title="Keep exploring."
      >
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <GlassCard hover>
            <Link
              href="/guides/clean-duplicate-tracks-rekordbox"
              className="block space-y-2"
            >
              <h3 className="text-lg font-semibold text-[var(--text-1)]">
                Clean Duplicates in rekordbox Guide &rarr;
              </h3>
              <p className="text-sm leading-relaxed text-[var(--text-2)]">
                A step-by-step walkthrough for finding and removing duplicate
                tracks from your rekordbox collection.
              </p>
            </Link>
          </GlassCard>

          <GlassCard hover>
            <Link href="/product/rekordbox" className="block space-y-2">
              <h3 className="text-lg font-semibold text-[var(--text-1)]">
                rekordbox Library Manager &rarr;
              </h3>
              <p className="text-sm leading-relaxed text-[var(--text-2)]">
                Manage your entire rekordbox library from Cadence — duplicates,
                health checks, consolidation, and more.
              </p>
            </Link>
          </GlassCard>

          <GlassCard hover>
            <Link href="/product/serato" className="block space-y-2">
              <h3 className="text-lg font-semibold text-[var(--text-1)]">
                Serato Crate Manager &rarr;
              </h3>
              <p className="text-sm leading-relaxed text-[var(--text-2)]">
                Find duplicates across your Serato crates and clean up your
                library with crate-aware deduplication.
              </p>
            </Link>
          </GlassCard>
        </div>
      </Section>

      {/* ───────────────────────────────────────────────────────
          CTA
      ──────────────────────────────────────────────────────── */}
      <section className="px-6 py-32 text-center">
        <h2 className="gradient-text text-4xl font-extrabold tracking-tight sm:text-5xl">
          Stop hoarding duplicates.
        </h2>
        <p className="mx-auto mt-4 max-w-lg text-lg text-[var(--text-2)]">
          Join the waitlist and clean up your library with confidence.
        </p>
        <div className="mt-10">
          <Button href="/waitlist" variant="primary" size="lg">
            Get Early Access
          </Button>
        </div>
      </section>
    </>
  );
}
