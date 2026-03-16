import Link from "next/link";
import type { Metadata } from "next";
import { siteConfig } from "@/lib/site-config";
import Button from "@/components/Button";
import GlassCard from "@/components/GlassCard";
import { faqSchema } from "@/lib/schema";

export const metadata: Metadata = {
  title:
    "How to Clean Up Duplicate Tracks in rekordbox (Without Breaking Your Library)",
  description:
    "Step-by-step guide to finding and safely removing duplicate tracks in rekordbox. Learn the safe way to deduplicate your DJ library on macOS.",
  alternates: {
    canonical: `${siteConfig.url}/guides/clean-duplicate-tracks-rekordbox`,
  },
  openGraph: {
    images: [
      `/api/og?title=${encodeURIComponent("How to Clean Up Duplicate Tracks in rekordbox (Without Breaking Your Library)")}&subtitle=${encodeURIComponent("Step-by-step guide to finding and safely removing duplicate tracks in rekordbox.")}&type=guide`,
    ],
  },
};

const faqItems = [
  {
    q: "Will removing duplicates delete my cue points or hot cues?",
    a: "If you remove a duplicate file but keep the original, your cue points on the original remain untouched. The risk comes from deleting the wrong copy — the one your playlists actually reference. Always verify which copy is linked to your playlists before removing anything.",
  },
  {
    q: "How do I know which duplicate to keep?",
    a: "Keep the copy that lives in your main library folder structure, has the most complete metadata, and is referenced by your active playlists. If one copy has cue points and the other doesn't, keep the one with cue points.",
  },
  {
    q: "Can I undo a duplicate removal in rekordbox?",
    a: "rekordbox itself doesn't have an undo for file deletion. If you deleted the file from disk, check your system Trash. If you only removed it from the rekordbox collection (right-click > Remove from Collection), the file still exists on disk and can be re-imported.",
  },
  {
    q: "Does Cadence handle duplicates across rekordbox and Serato?",
    a: "Yes. Cadence scans both rekordbox and Serato libraries simultaneously, so it can detect duplicates that exist across platforms — something neither app can do on its own.",
  },
];

export default function CleanDuplicateTracksrekordbox() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify([
            {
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
                  name: "Guides",
                  item: `${siteConfig.url}/guides`,
                },
                {
                  "@type": "ListItem",
                  position: 3,
                  name: "Clean Duplicate Tracks in rekordbox",
                  item: `${siteConfig.url}/guides/clean-duplicate-tracks-rekordbox`,
                },
              ],
            },
            {
              "@context": "https://schema.org",
              "@type": "Article",
              headline:
                "How to Clean Up Duplicate Tracks in rekordbox (Without Breaking Your Library)",
              description:
                "Step-by-step guide to finding and safely removing duplicate tracks in rekordbox. Learn the safe way to deduplicate your DJ library on macOS.",
              author: {
                "@type": "Organization",
                name: "Cadence",
              },
              publisher: {
                "@type": "Organization",
                name: "Cadence",
              },
              datePublished: "2026-03-04",
              dateModified: "2026-03-04",
            },
            faqSchema(faqItems),
          ]),
        }}
      />

      <article className="mx-auto max-w-3xl px-6 pt-8 pb-20">
        <nav className="mb-8 text-sm text-text-3">
          <Link href="/" className="hover:text-text-2">
            Home
          </Link>
          <span className="mx-2">/</span>
          <Link href="/guides" className="hover:text-text-2">
            Guides
          </Link>
          <span className="mx-2">/</span>
          <span className="text-text-2">Clean Duplicate Tracks in rekordbox</span>
        </nav>

        <h1 className="text-4xl font-extrabold tracking-tight text-text-1 sm:text-5xl">
          How to Clean Up Duplicate Tracks in rekordbox (Without Breaking Your
          Library)
        </h1>
        <p className="mt-4 text-lg text-text-2">
          Duplicate tracks are one of the most common problems in any DJ
          library. They waste disk space, clutter your playlists, and make
          browsing slower than it should be. This guide walks through exactly how
          to find and safely remove duplicates in rekordbox on macOS.
        </p>

        <GlassCard className="mt-8">
          <div className="p-2">
            <h2 className="text-lg font-bold text-text-1">Quick Summary</h2>
            <ul className="mt-3 space-y-2 text-sm text-text-2">
              <li>
                ✦ Duplicates usually come from re-importing tracks, moving
                files, or downloading the same track twice
              </li>
              <li>
                ✦ rekordbox has no built-in deduplication tool — you need to
                search manually or use external software
              </li>
              <li>
                ✦ Always back up your rekordbox database before bulk-removing
                tracks
              </li>
              <li>
                ✦ Cadence automates duplicate detection by comparing audio
                fingerprints, not just filenames
              </li>
            </ul>
          </div>
        </GlassCard>

        {/* Why Duplicates Happen */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Why Duplicates Appear in rekordbox
          </h2>
          <p className="text-text-2 leading-relaxed">
            rekordbox doesn&rsquo;t prevent you from importing the same audio
            file twice. If you drag a folder into your collection and that folder
            contains files that already exist elsewhere in your library, rekordbox
            treats them as separate entries. Over time, this creates bloat.
          </p>
          <p className="text-text-2 leading-relaxed">
            The most common causes are: importing the same folder more than once,
            copying tracks to a new location without removing the old import,
            downloading a track from multiple sources (Beatport, Bandcamp, a
            record pool), and receiving the same track in different record pool
            deliveries with slightly different filenames.
          </p>
          <p className="text-text-2 leading-relaxed">
            There are also &ldquo;soft duplicates&rdquo; — the same song but in
            different formats (MP3 vs. FLAC), bitrates (128 vs. 320), or edits
            (radio edit vs. extended mix). These require judgment calls, not
            automated deletion.
          </p>
        </section>

        {/* Step 1 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 1: Back Up Your rekordbox Database
          </h2>
          <p className="text-text-2 leading-relaxed">
            Before touching anything, back up your rekordbox library. Navigate to{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              ~/Library/Pioneer/rekordbox
            </code>{" "}
            on macOS. Copy the entire folder to an external drive or a backup
            location. This folder contains your master database, playlists,
            analysis data, and settings. If something goes wrong during cleanup,
            you can restore it.
          </p>
          <p className="text-text-2 leading-relaxed">
            rekordbox 6+ uses an SQLite database (
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              master.db
            </code>
            ), which means a simple file copy is all you need. You can also use
            rekordbox&rsquo;s built-in backup feature via File &gt; Library &gt;
            Backup Library, but the manual copy gives you more control.
          </p>
        </section>

        {/* Step 2 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 2: Identify Duplicates Manually in rekordbox
          </h2>
          <p className="text-text-2 leading-relaxed">
            rekordbox doesn&rsquo;t have a &ldquo;find duplicates&rdquo; button.
            The closest approach is to sort your collection by track title or
            artist, then visually scan for entries that appear more than once.
            This works for small libraries (under 1,000 tracks) but becomes
            impractical as your collection grows.
          </p>
          <p className="text-text-2 leading-relaxed">
            To sort by title, click the &ldquo;Track Title&rdquo; column header
            in your collection view. Look for consecutive entries with the same
            name. Then check the file path column (you may need to enable it via
            right-clicking the column headers) to see if the files live in
            different locations. Identical titles at different file paths are
            almost always duplicates.
          </p>
          <p className="text-text-2 leading-relaxed">
            The limitation of this approach is obvious: it only catches exact
            title matches. If one copy is named{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              Track Name (Original Mix).mp3
            </code>{" "}
            and another is{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              Track_Name_Original_Mix.mp3
            </code>
            , sorting by title won&rsquo;t group them together.
          </p>
        </section>

        {/* Step 3 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 3: Remove Duplicates Safely
          </h2>
          <p className="text-text-2 leading-relaxed">
            Once you&rsquo;ve identified a pair of duplicates, decide which copy
            to keep. Check which one is referenced by your playlists — that is
            the one you want to preserve. Right-click the duplicate and select
            &ldquo;Remove from Collection.&rdquo; This removes the entry from
            rekordbox but leaves the file on disk.
          </p>
          <p className="text-text-2 leading-relaxed">
            If you also want to delete the physical file, move it to your system
            Trash manually. Do not use &ldquo;Move to Trash&rdquo; from within
            rekordbox until you are certain the track is truly a duplicate and
            not referenced anywhere in your playlists or USB exports.
          </p>
          <p className="text-text-2 leading-relaxed">
            Work in small batches. Remove 10-20 duplicates at a time, then verify
            your playlists still look correct. Rushing through hundreds of
            deletions at once is how cue points and playlists get broken.
          </p>
        </section>

        {/* Step 4 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 4: Use Cadence for Automated Detection
          </h2>
          <p className="text-text-2 leading-relaxed">
            Manual deduplication doesn&rsquo;t scale. If your library has 5,000+
            tracks, you need a tool that can compare files programmatically.{" "}
            <Link
              href="/product/duplicates"
              className="text-accent-pink hover:underline"
            >
              Cadence&rsquo;s duplicate finder
            </Link>{" "}
            scans your entire rekordbox library and groups potential duplicates
            by audio content — not just filename. This catches the edge cases
            that manual sorting misses.
          </p>
          <p className="text-text-2 leading-relaxed">
            Cadence lets you review every group before taking action. You see the
            file paths, metadata, and which playlists reference each copy. When
            you choose to remove a duplicate, the file goes to your system Trash
            (never permanently deleted), and the rekordbox database entry is
            cleaned up automatically.
          </p>
          <p className="text-text-2 leading-relaxed">
            For DJs who use both{" "}
            <Link
              href="/product/rekordbox"
              className="text-accent-pink hover:underline"
            >
              rekordbox
            </Link>{" "}
            and Serato, Cadence can also find duplicates that span across both
            libraries — copies of the same track imported into both applications
            from different locations on your drive.
          </p>
        </section>

        {/* Common Mistakes */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Common Mistakes to Avoid
          </h2>
          <ul className="space-y-3 text-text-2 leading-relaxed">
            <li>
              <strong className="text-text-1">
                Deleting without checking playlists.
              </strong>{" "}
              If the copy you delete is the one referenced by your playlists,
              those playlists will show missing files. Always verify playlist
              references first.
            </li>
            <li>
              <strong className="text-text-1">
                Using filename-only matching.
              </strong>{" "}
              Two files with identical names can be completely different tracks
              (remixes, re-releases). Always verify before deleting.
            </li>
            <li>
              <strong className="text-text-1">
                Skipping the backup step.
              </strong>{" "}
              This is non-negotiable. Your rekordbox database contains years of
              cue points, beat grids, and analysis data. One bad batch deletion
              can cost hours of rework.
            </li>
            <li>
              <strong className="text-text-1">
                Deleting different versions of the same track.
              </strong>{" "}
              An extended mix and a radio edit are not duplicates — they serve
              different purposes in a set. Review each pair individually.
            </li>
          </ul>
        </section>

        {/* FAQ Section */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Frequently Asked Questions
          </h2>
          {faqItems.map((item) => (
            <div key={item.q} className="space-y-2">
              <h3 className="text-lg font-semibold text-text-1">{item.q}</h3>
              <p className="text-text-2 leading-relaxed">{item.a}</p>
            </div>
          ))}
        </section>

        {/* Related Guides */}
        <section className="mt-12">
          <h2 className="text-xl font-bold text-text-1 mb-4">
            Related Guides
          </h2>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/guides/best-dj-library-folder-structure"
              className="rounded-lg border border-border-default px-4 py-2 text-sm text-text-2 hover:border-accent-pink hover:text-text-1 transition-colors"
            >
              Best DJ Library Folder Structure
            </Link>
            <Link
              href="/guides/fix-missing-files-rekordbox"
              className="rounded-lg border border-border-default px-4 py-2 text-sm text-text-2 hover:border-accent-pink hover:text-text-1 transition-colors"
            >
              Fix Missing Files in rekordbox
            </Link>
            <Link
              href="/guides/dj-metadata-cleanup"
              className="rounded-lg border border-border-default px-4 py-2 text-sm text-text-2 hover:border-accent-pink hover:text-text-1 transition-colors"
            >
              DJ Metadata Cleanup
            </Link>
          </div>
        </section>

        {/* CTA */}
        <div className="mt-16 text-center">
          <p className="text-lg font-semibold text-text-1">
            Ready to clean up your library?
          </p>
          <p className="mt-2 text-sm text-text-2">
            Cadence finds duplicates across rekordbox and Serato — safely, with
            full preview and automatic backups.
          </p>
          <div className="mt-4">
            <Button href="/waitlist" variant="primary" size="lg">
              Join the Waitlist
            </Button>
          </div>
        </div>
      </article>
    </>
  );
}
