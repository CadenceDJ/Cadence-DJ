import type { Metadata } from "next";
import { siteConfig } from "@/lib/site-config";
import { Suspense } from "react";
import Section from "@/components/Section";
import GuideSearch from "./GuideSearch";

export const metadata: Metadata = {
  title: "DJ Library Guides — Cadence",
  description:
    "Practical guides for rekordbox, Serato, and DJ library management. Tips on duplicates, metadata cleanup, harmonic mixing, file consolidation, and more.",
  alternates: {
    canonical: `${siteConfig.url}/guides`,
  },
  openGraph: {
    images: [
      `/api/og?title=${encodeURIComponent("DJ Library Guides")}&subtitle=${encodeURIComponent("Practical guides for rekordbox, Serato, and DJ library management.")}&type=page`,
    ],
  },
};

const guides = [
  {
    slug: "clean-duplicate-tracks-rekordbox",
    title: "How to Find and Remove Duplicate Tracks in rekordbox",
    description:
      "Step-by-step walkthrough for identifying and safely removing duplicate files from your rekordbox collection.",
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
    title: "Missing Files in rekordbox? Here's How to Fix Them",
    description:
      "Common causes of missing-file errors and practical methods to relocate and relink your tracks.",
  },
  {
    slug: "best-dj-library-folder-structure",
    title: "Best DJ Library Folder Structure for rekordbox and Serato",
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
    title: "rekordbox vs Serato: Managing Libraries Across Both",
    description:
      "Strategies for DJs who use both platforms. Keep playlists, metadata, and files in sync without the headache.",
  },
  {
    slug: "backup-dj-library",
    title: "How to Back Up Your DJ Library the Right Way",
    description:
      "A practical backup strategy for your music files, databases, and settings — so a drive failure never ruins a gig.",
  },
] as const;

export default function GuidesPage() {
  return (
    <Section
      as="h1"
      eyebrow="Guides"
      title="Tips for a cleaner DJ library."
      subtitle="Practical guides for rekordbox, Serato, and DJ library management."
      className="pt-8 pb-16"
    >
      <Suspense>
        <GuideSearch guides={[...guides]} />
      </Suspense>
    </Section>
  );
}
