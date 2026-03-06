import type { Metadata } from "next";
import Link from "next/link";
import Button from "@/components/Button";
import GlassCard from "@/components/GlassCard";
import Section from "@/components/Section";
import { siteConfig } from "@/lib/site-config";

export const metadata: Metadata = {
  title:
    "DJ Library Health Checks — Find Problems Before They Find You",
  description:
    "Run automated health checks on your DJ library. Cadence surfaces missing files, bad metadata, low-quality audio, and orphaned entries so you can fix them safely.",
  alternates: {
    canonical: `${siteConfig.url}/product/health`,
  },
};

export default function HealthPage() {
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
                name: "Health Checks",
                item: "https://cadencedj.com/product/health",
              },
            ],
          }),
        }}
      />

      {/* ───────────────────────────────────────────────────────
          Hero
      ──────────────────────────────────────────────────────── */}
      <Section
        eyebrow="Product &middot; Health Checks"
        title="Find problems before they find you."
        subtitle="Cadence scans your DJ library for missing files, broken metadata, low-quality audio, and orphaned database entries — so you can fix issues on your schedule, not during a set."
        className="pt-16 pb-2 [&>div]:mb-4"
      />

      {/* ───────────────────────────────────────────────────────
          Why Health Checks Matter
      ──────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <div className="flex flex-col items-center gap-12 lg:flex-row">
          <div className="flex-1 space-y-4">
            <p className="gradient-text text-sm font-semibold uppercase tracking-widest">
              Prevention Over Panic
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-[var(--text-1)] sm:text-4xl">
              Libraries degrade silently. Health checks catch it early.
            </h2>
            <p className="max-w-xl text-lg leading-relaxed text-[var(--text-2)]">
              A healthy-looking library can hide dozens of problems. Tracks
              that point to files on a disconnected drive. Metadata fields
              left blank after a batch import. Audio files encoded at 128
              kbps mixed in with your lossless collection. Database entries
              that reference files you deleted months ago.
            </p>
            <p className="max-w-xl text-lg leading-relaxed text-[var(--text-2)]">
              None of these show up in Rekordbox or Serato until they cause a
              problem — usually at the worst possible time. Cadence&apos;s
              health checks surface these issues proactively so you can resolve
              them when it&apos;s convenient, not urgent.
            </p>
          </div>

          <div className="glass-panel flex aspect-video w-full flex-1 items-center justify-center rounded-2xl">
            <p className="text-sm font-medium text-[var(--text-3)]">
              [Screenshot: Health check results dashboard]
            </p>
          </div>
        </div>
      </section>

      {/* ───────────────────────────────────────────────────────
          What Gets Checked
      ──────────────────────────────────────────────────────── */}
      <Section
        eyebrow="Comprehensive Scans"
        title="What Cadence checks in your library."
      >
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: "Missing Files",
              description:
                "Tracks in your DJ app database that point to files that no longer exist at the stored path. Common after drive swaps or folder reorganization.",
            },
            {
              title: "Incomplete Metadata",
              description:
                "Tracks missing key fields like artist, title, genre, or BPM. Clean metadata means faster searches and better set preparation.",
            },
            {
              title: "Low-Quality Audio",
              description:
                "Audio files with low bitrates or unexpected formats mixed into your collection. Know exactly which tracks fall below your quality threshold.",
            },
            {
              title: "Orphaned Entries",
              description:
                "Database records that point to nothing — files deleted outside the DJ app, or leftover references from old imports. Safe to clean up.",
            },
          ].map((check) => (
            <GlassCard key={check.title} hover>
              <div className="flex h-full flex-col gap-3">
                <h3 className="text-lg font-semibold text-[var(--text-1)]">
                  {check.title}
                </h3>
                <p className="mt-auto text-sm leading-relaxed text-[var(--text-2)]">
                  {check.description}
                </p>
              </div>
            </GlassCard>
          ))}
        </div>
      </Section>

      {/* ───────────────────────────────────────────────────────
          Fixing Issues
      ──────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <div className="flex flex-col items-center gap-12 lg:flex-row-reverse">
          <div className="flex-1 space-y-4">
            <p className="gradient-text text-sm font-semibold uppercase tracking-widest">
              Fix One or Fix All
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-[var(--text-1)] sm:text-4xl">
              Individual fixes or bulk operations — your choice.
            </h2>
            <p className="max-w-xl text-lg leading-relaxed text-[var(--text-2)]">
              Health check results are grouped by category and severity. You can
              address issues one at a time — relocating a single missing file,
              filling in metadata for a specific track — or select an entire
              category for batch processing.
            </p>
            <p className="max-w-xl text-lg leading-relaxed text-[var(--text-2)]">
              Every fix action gets a preview before execution. Bulk operations
              show exactly what will change across your library. Automatic
              backups are created before any modification, and every action can
              be undone.
            </p>
          </div>

          <div className="glass-panel flex aspect-video w-full flex-1 items-center justify-center rounded-2xl">
            <p className="text-sm font-medium text-[var(--text-3)]">
              [Screenshot: Bulk fix interface]
            </p>
          </div>
        </div>
      </section>

      {/* ───────────────────────────────────────────────────────
          How It Works
      ──────────────────────────────────────────────────────── */}
      <Section
        eyebrow="How It Works"
        title="Three steps to a healthier library."
      >
        <div className="grid gap-8 md:grid-cols-3">
          {[
            {
              step: "1",
              title: "Run a health scan",
              description:
                "Select your Rekordbox or Serato library and start a scan. Cadence checks every track, every path, and every metadata field.",
            },
            {
              step: "2",
              title: "Review the report",
              description:
                "Browse issues grouped by type: missing files, metadata gaps, low-quality audio, orphaned entries. Each issue shows full context so you can make informed decisions.",
            },
            {
              step: "3",
              title: "Fix safely",
              description:
                "Address issues individually or in bulk. Every fix is previewed, backed up, and reversible. Run periodic checks to keep your library in shape as it grows.",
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
              href="/guides/fix-missing-files-rekordbox"
              className="block space-y-2"
            >
              <h3 className="text-lg font-semibold text-[var(--text-1)]">
                Fix Missing Files in Rekordbox &rarr;
              </h3>
              <p className="text-sm leading-relaxed text-[var(--text-2)]">
                A practical guide to diagnosing and fixing missing-file errors
                in Rekordbox — with or without Cadence.
              </p>
            </Link>
          </GlassCard>

          <GlassCard hover>
            <Link href="/product/duplicates" className="block space-y-2">
              <h3 className="text-lg font-semibold text-[var(--text-1)]">
                Duplicate Finder &rarr;
              </h3>
              <p className="text-sm leading-relaxed text-[var(--text-2)]">
                Health checks flag duplicates — the Duplicate Finder lets you
                review and resolve them with a dedicated workflow.
              </p>
            </Link>
          </GlassCard>

          <GlassCard hover>
            <Link href="/product/file-consolidation" className="block space-y-2">
              <h3 className="text-lg font-semibold text-[var(--text-1)]">
                File Consolidation &rarr;
              </h3>
              <p className="text-sm leading-relaxed text-[var(--text-2)]">
                Missing files often stem from scattered folders. Consolidation
                puts everything in one place and keeps paths updated.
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
          Know the state of your library.
        </h2>
        <p className="mx-auto mt-4 max-w-lg text-lg text-[var(--text-2)]">
          Join the waitlist and run your first health check when Cadence
          launches.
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
