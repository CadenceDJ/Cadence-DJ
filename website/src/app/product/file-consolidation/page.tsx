import type { Metadata } from "next";
import Link from "next/link";
import Button from "@/components/Button";
import GlassCard from "@/components/GlassCard";
import Section from "@/components/Section";
import AppScreenshot from "@/components/AppScreenshot";
import { siteConfig } from "@/lib/site-config";

export const metadata: Metadata = {
  title:
    "DJ File Consolidation — Organize Music Files Without Breaking Links",
  description:
    "Consolidate scattered music files into one organized folder. Cadence moves files and updates all rekordbox and Serato paths automatically — zero broken links.",
  alternates: {
    canonical: `${siteConfig.url}/product/file-consolidation`,
  },
};

export default function FileConsolidationPage() {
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
                name: "File Consolidation",
                item: `${siteConfig.url}/product/file-consolidation`,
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
        eyebrow="Product &middot; File Consolidation"
        title="One folder. Zero broken links."
        subtitle="Move scattered music files into a single organized location. Cadence handles the move and updates every path in rekordbox and Serato automatically — so your DJ apps never lose track of a file."
        className="pt-8 pb-2 [&>div]:mb-4"
      />

      {/* ───────────────────────────────────────────────────────
          The Scatter Problem
      ──────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <div className="flex flex-col items-center gap-12 lg:flex-row">
          <div className="flex-1 space-y-4">
            <p className="text-sm font-semibold uppercase tracking-widest text-accent-pink">
              The Problem
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-text-1 sm:text-4xl">
              Your music files are everywhere.
            </h2>
            <p className="max-w-xl text-lg leading-relaxed text-text-2">
              Downloads folder. Desktop. External drive. Old backup folder.
              Over months and years of DJing, tracks end up scattered across
              your system. You import them into rekordbox or Serato from
              wherever they land, and the DJ app stores an absolute path to
              each file.
            </p>
            <p className="max-w-xl text-lg leading-relaxed text-text-2">
              That works until you move a file, rename a folder, or swap
              drives. Then the links break, and your DJ app shows missing
              tracks. Manual relocation is tedious and error-prone — especially
              with hundreds or thousands of files.
            </p>
          </div>

          <div className="w-full flex-1">
            <AppScreenshot
              src="/screenshots/app-missing-files.png"
              alt="Cadence — Missing Files view showing tracks with broken file paths across your library"
              width={2672}
              height={1431}
              className="ring-1 ring-border-default"
            />
          </div>
        </div>
      </section>

      {/* ───────────────────────────────────────────────────────
          How Consolidation Works
      ──────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <div className="flex flex-col items-center gap-12 lg:flex-row-reverse">
          <div className="flex-1 space-y-4">
            <p className="text-sm font-semibold uppercase tracking-widest text-accent-pink">
              The Solution
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-text-1 sm:text-4xl">
              Preview the move. Execute when ready.
            </h2>
            <p className="max-w-xl text-lg leading-relaxed text-text-2">
              Cadence scans your library and identifies every file that lives
              outside your designated music folder. It shows you exactly what
              would move and where — before anything happens. You choose the
              destination folder, review the plan, and confirm.
            </p>
            <p className="max-w-xl text-lg leading-relaxed text-text-2">
              When you execute, Cadence moves the files to the new location
              and updates every reference in your rekordbox database and
              Serato library simultaneously. Playlists, crates, and all
              internal paths stay intact. No manual relocation needed.
            </p>
          </div>

          <div className="w-full flex-1">
            <AppScreenshot
              src="/screenshots/app-consolidator.png"
              alt="Cadence — File Relocator showing consolidation options for rekordbox and Serato libraries"
              width={2312}
              height={1412}
              className="ring-1 ring-border-default"
            />
          </div>
        </div>
      </section>

      {/* ───────────────────────────────────────────────────────
          Safety Features
      ──────────────────────────────────────────────────────── */}
      <Section
        eyebrow="Built Safe"
        title="Every safeguard you&rsquo;d want before moving files."
      >
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: "Dry Run Preview",
              description:
                "See the full plan before any files move. Cadence shows source and destination paths for every file, plus any conflicts it detects.",
            },
            {
              title: "Conflict Detection",
              description:
                "If a file with the same name already exists at the destination, Cadence flags it. You decide whether to skip, rename, or replace.",
            },
            {
              title: "Automatic Backups",
              description:
                "Database state is backed up before consolidation begins. If anything goes wrong, you can roll back to the exact state before the operation.",
            },
            {
              title: "Path Verification",
              description:
                "After moving files, Cadence verifies that every path reference in your DJ apps resolves correctly. Any issues are flagged immediately.",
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
        title="Three steps to a consolidated library."
      >
        <div className="grid gap-8 md:grid-cols-3">
          {[
            {
              step: "1",
              title: "Choose your destination",
              description:
                "Select the folder where you want all your music files to live. Cadence identifies every track that currently sits outside this location.",
            },
            {
              step: "2",
              title: "Preview the plan",
              description:
                "Review the full list of files that will move, their current locations, and their new paths. Resolve any conflicts before proceeding.",
            },
            {
              step: "3",
              title: "Execute and verify",
              description:
                "Cadence moves files, updates all rekordbox and Serato references, and verifies every path. Your library stays fully functional throughout.",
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
              href="/guides/dj-file-consolidation"
              className="block space-y-2"
            >
              <h3 className="text-lg font-semibold text-text-1">
                File Consolidation Guide &rarr;
              </h3>
              <p className="text-sm leading-relaxed text-text-2">
                Learn why consolidation matters and how to plan a clean folder
                structure for your DJ library.
              </p>
            </Link>
          </GlassCard>

          <GlassCard hover>
            <Link
              href="/guides/best-dj-library-folder-structure"
              className="block space-y-2"
            >
              <h3 className="text-lg font-semibold text-text-1">
                Library Folder Structure Guide &rarr;
              </h3>
              <p className="text-sm leading-relaxed text-text-2">
                Best practices for organizing your music files so they stay
                tidy across drives, backups, and DJ apps.
              </p>
            </Link>
          </GlassCard>

          <GlassCard hover>
            <Link href="/product/health" className="block space-y-2">
              <h3 className="text-lg font-semibold text-text-1">
                Library Health Checks &rarr;
              </h3>
              <p className="text-sm leading-relaxed text-text-2">
                After consolidation, run a health check to verify all paths
                resolve and catch any remaining issues.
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
          Stop chasing scattered files.
        </h2>
        <p className="mx-auto mt-4 max-w-lg text-lg text-text-2">
          Join the waitlist and consolidate your library with zero broken links.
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
