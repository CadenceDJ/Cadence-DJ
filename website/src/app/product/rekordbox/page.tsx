import type { Metadata } from "next";
import Link from "next/link";
import Button from "@/components/Button";
import GlassCard from "@/components/GlassCard";
import Section from "@/components/Section";
import AppScreenshot from "@/components/AppScreenshot";
import { siteConfig } from "@/lib/site-config";

export const metadata: Metadata = {
  title: "rekordbox Library Manager for macOS",
  description:
    "Manage your rekordbox library with Cadence. Find duplicates, fix metadata, consolidate files, and run health checks — all from one native macOS app.",
  alternates: {
    canonical: `${siteConfig.url}/product/rekordbox`,
  },
};

export default function RekordboxPage() {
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
                name: "rekordbox",
                item: `${siteConfig.url}/product/rekordbox`,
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
        eyebrow="Product &middot; rekordbox"
        title="Your rekordbox library, under control."
        subtitle="Cadence reads your rekordbox database directly — no XML exports, no workarounds. Scan for problems, fix them safely, and keep your collection ready for every gig."
        className="pt-8 pb-2 [&>div]:mb-4"
      />

      {/* ───────────────────────────────────────────────────────
          Pain Points & Solution
      ──────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <div className="flex flex-col items-center gap-12 lg:flex-row">
          <div className="flex-1 space-y-4">
            <p className="text-sm font-semibold uppercase tracking-widest text-accent-pink">
              The Problem
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-text-1 sm:text-4xl">
              rekordbox libraries break in quiet ways.
            </h2>
            <p className="max-w-xl text-lg leading-relaxed text-text-2">
              Tracks go missing after drive swaps. Duplicate files pile up
              across folders. Metadata drifts as you re-import and re-analyze.
              rekordbox itself only shows you the surface — it won&apos;t tell
              you about orphaned files, low-quality audio hiding in your
              collection, or broken paths that will surface mid-set.
            </p>
            <p className="max-w-xl text-lg leading-relaxed text-text-2">
              Cadence sits alongside rekordbox and gives you the deeper view
              that the DJ app itself doesn&apos;t provide.
            </p>
          </div>

          <div className="w-full flex-1">
            <AppScreenshot
              src="/screenshots/app-tracks.png"
              alt="Cadence — Unified Library View showing rekordbox tracks"
              width={2312}
              height={1412}
              className="ring-1 ring-border-default"
            />
          </div>
        </div>
      </section>

      {/* ───────────────────────────────────────────────────────
          Direct Database Access
      ──────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <div className="flex flex-col items-center gap-12 lg:flex-row-reverse">
          <div className="flex-1 space-y-4">
            <p className="text-sm font-semibold uppercase tracking-widest text-accent-pink">
              Native Database Access
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-text-1 sm:text-4xl">
              Reads your rekordbox DB directly. No XML required.
            </h2>
            <p className="max-w-xl text-lg leading-relaxed text-text-2">
              Many tools require you to export an XML file from rekordbox,
              manually keep it up to date, and re-import after changes.
              Cadence skips all of that. It reads the rekordbox database
              file directly, giving you an accurate and up-to-date view
              of your library every time you open the app.
            </p>
            <p className="max-w-xl text-lg leading-relaxed text-text-2">
              Playlists, track metadata, file paths, and folder structure
              are all visible immediately — exactly as rekordbox sees them.
            </p>
          </div>

          <div className="w-full flex-1">
            <AppScreenshot
              src="/screenshots/app-health.png"
              alt="Cadence — Library Health overview for rekordbox"
              width={2312}
              height={1412}
              className="ring-1 ring-border-default"
            />
          </div>
        </div>
      </section>

      {/* ───────────────────────────────────────────────────────
          rekordbox-Specific Features
      ──────────────────────────────────────────────────────── */}
      <Section
        eyebrow="Built for rekordbox"
        title="Features that solve real rekordbox problems."
      >
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              title: "Broken Path Detection",
              description:
                "Find tracks where the file has moved or the drive is disconnected. Cadence flags every broken path so you can relocate or remove entries before your next gig.",
            },
            {
              title: "Duplicate Finder",
              description:
                "Identify duplicate tracks by filename, metadata, or both. Review matches side by side, keep the best copy, and send duplicates to Trash with automatic backup.",
            },
            {
              title: "File Consolidation",
              description:
                "Scattered files across drives and downloads folders? Consolidate everything into one structured folder and Cadence updates every path in rekordbox automatically.",
            },
            {
              title: "Health Checks",
              description:
                "Surface missing files, incomplete metadata, low-bitrate audio, and orphaned database entries in a single scan. Fix issues individually or in bulk.",
            },
            {
              title: "Playlist Browser",
              description:
                "Browse your rekordbox playlists in a clean tree view. See track counts, spot empty or oversized playlists, and understand your collection structure at a glance.",
            },
            {
              title: "Metadata Viewer",
              description:
                "View track metadata including Camelot keys with color coding, genres, artists, BPM, and audio quality — all pulled directly from the rekordbox database.",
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
        title="Three steps to a cleaner rekordbox library."
      >
        <div className="grid gap-8 md:grid-cols-3">
          {[
            {
              step: "1",
              title: "Point Cadence at your library",
              description:
                "Select your rekordbox database file. Cadence reads it directly — no export, no XML, no sync delay.",
            },
            {
              step: "2",
              title: "Review what Cadence finds",
              description:
                "Browse duplicates, missing files, metadata issues, and health warnings in a clean interface. Everything is read-only until you decide to act.",
            },
            {
              step: "3",
              title: "Fix with confidence",
              description:
                "Apply changes one at a time or in bulk. Every action is previewed, backed up automatically, and fully reversible. Files go to Trash, never permanently deleted.",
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
            <Link href="/product/duplicates" className="block space-y-2">
              <h3 className="text-lg font-semibold text-text-1">
                Duplicate Finder &rarr;
              </h3>
              <p className="text-sm leading-relaxed text-text-2">
                Deep dive into how Cadence detects and removes duplicate tracks
                safely.
              </p>
            </Link>
          </GlassCard>

          <GlassCard hover>
            <Link
              href="/guides/fix-missing-files-rekordbox"
              className="block space-y-2"
            >
              <h3 className="text-lg font-semibold text-text-1">
                Fix Missing Files Guide &rarr;
              </h3>
              <p className="text-sm leading-relaxed text-text-2">
                Step-by-step instructions for relocating and relinking missing
                tracks in rekordbox.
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
                Best practices for organizing your music files so rekordbox
                always knows where to find them.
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
          Take control of your rekordbox library.
        </h2>
        <p className="mx-auto mt-4 max-w-lg text-lg text-text-2">
          Join the waitlist and be the first to try Cadence when it launches.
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
