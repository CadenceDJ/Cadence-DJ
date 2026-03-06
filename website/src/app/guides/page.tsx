import type { Metadata } from "next";
import Link from "next/link";
import Section from "@/components/Section";
import GlassCard from "@/components/GlassCard";

export const metadata: Metadata = {
  title: "DJ Library Guides — Cadence",
  description:
    "Practical guides for Rekordbox, Serato, and DJ library management. Tips on duplicates, metadata cleanup, harmonic mixing, file consolidation, and more.",
  alternates: {
    canonical: "https://cadencedj.com/guides",
  },
};

const guides = [
  {
    slug: "clean-duplicate-tracks-rekordbox",
    title: "How to Find and Remove Duplicate Tracks in Rekordbox",
    description:
      "Step-by-step walkthrough for identifying and safely removing duplicate files from your Rekordbox collection.",
  },
  {
    slug: "serato-crate-organization",
    title: "Organizing Serato Crates: A Complete Guide",
    description:
      "Best practices for structuring your Serato crates, smart crates, and subcrates for fast set preparation.",
  },
  {
    slug: "camelot-wheel-explained",
    title: "Understanding Camelot Key Notation for Harmonic Mixing",
    description:
      "Learn the Camelot wheel, key compatibility rules, and how to use key data for smoother mixes.",
  },
  {
    slug: "dj-file-consolidation",
    title: "DJ File Consolidation: Why Your Library Needs It",
    description:
      "What file consolidation means, when to do it, and how to avoid broken links across DJ software.",
  },
  {
    slug: "fix-missing-files-rekordbox",
    title: "Missing Files in Rekordbox? Here's How to Fix Them",
    description:
      "Common causes of missing-file errors and practical methods to relocate and relink your tracks.",
  },
  {
    slug: "best-dj-library-folder-structure",
    title: "Best DJ Library Folder Structure for Rekordbox and Serato",
    description:
      "Organize your DJ music files with the right folder structure. Practical templates for macOS.",
  },
  {
    slug: "dj-metadata-cleanup",
    title: "Metadata Cleanup: Tags Every DJ Should Get Right",
    description:
      "Which ID3 tags actually matter, how to batch-edit them, and why clean metadata saves you time in the booth.",
  },
  {
    slug: "rekordbox-vs-serato-library-management",
    title: "Rekordbox vs Serato: Managing Libraries Across Both",
    description:
      "Strategies for DJs who use both platforms. Keep playlists, metadata, and files in sync without the headache.",
  },
] as const;

export default function GuidesPage() {
  return (
    <Section eyebrow="Guides">
      <div className="mx-auto -mt-8 mb-14 max-w-2xl text-center">
        <h1 className="text-3xl font-bold tracking-tight text-text-1 sm:text-4xl">
          Tips for a cleaner DJ library.
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-text-2">
          Practical guides for Rekordbox, Serato, and DJ library management.
        </p>
      </div>
      {/* ── Video Tutorials (coming soon) ──────── */}
      <div className="mb-16">
        <h2 className="mb-2 text-lg font-bold text-text-1">Video Tutorials</h2>
        <p className="mb-6 text-sm text-text-2">
          Walk-throughs, tips, and deep dives — coming to YouTube soon.
        </p>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {["Getting Started with Cadence", "Finding & Removing Duplicates", "Library Health Checks Explained"].map(
            (title) => (
              <GlassCard key={title} className="flex flex-col items-center justify-center py-12 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-border-glass-strong bg-bg-glass">
                  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-text-3">
                    <polygon points="5 3 19 12 5 21 5 3" />
                  </svg>
                </div>
                <p className="text-sm font-medium text-text-2">{title}</p>
                <span className="mt-2 inline-flex items-center rounded-full border border-accent-purple/20 bg-accent-purple/10 px-3 py-1 text-xs font-medium text-accent-purple">
                  Coming soon
                </span>
              </GlassCard>
            )
          )}
        </div>
      </div>

      {/* ── Written Guides ────────────────────── */}
      <h2 className="mb-6 text-lg font-bold text-text-1">Written Guides</h2>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {guides.map((guide) => (
          <Link key={guide.slug} href={`/guides/${guide.slug}`}>
            <GlassCard hover className="h-full">
              <div className="flex h-full flex-col gap-4">
                <h3 className="text-lg font-semibold leading-snug text-text-1">
                  {guide.title}
                </h3>

                <p className="mt-auto text-sm leading-relaxed text-text-2">
                  {guide.description}
                </p>
              </div>
            </GlassCard>
          </Link>
        ))}
      </div>
    </Section>
  );
}
