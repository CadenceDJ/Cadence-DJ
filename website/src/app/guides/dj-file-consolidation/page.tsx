import Link from "next/link";
import type { Metadata } from "next";
import { siteConfig } from "@/lib/site-config";
import Button from "@/components/Button";
import GlassCard from "@/components/GlassCard";
import { faqSchema } from "@/lib/schema";

export const metadata: Metadata = {
  title:
    "DJ File Consolidation: How to Move Your Music Without Losing Paths",
  description:
    "Learn how to consolidate scattered music files into one folder without breaking rekordbox or Serato links. A safe, step-by-step approach.",
  alternates: {
    canonical: `${siteConfig.url}/guides/dj-file-consolidation`,
  },
  openGraph: {
    images: [
      `/api/og?title=${encodeURIComponent("DJ File Consolidation: How to Move Your Music Without Losing Paths")}&subtitle=${encodeURIComponent("Learn how to consolidate scattered music files into one folder without breaking rekordbox or Serato links.")}&type=guide`,
    ],
  },
};

const faqItems = [
  {
    q: "What does file consolidation actually mean for DJs?",
    a: "File consolidation means gathering all the audio files your DJ software references into a single, organized folder structure. Instead of tracks scattered across Downloads, Desktop, multiple drives, and random folders, everything lives in one canonical location.",
  },
  {
    q: "Will consolidating files break my rekordbox playlists?",
    a: "If you simply move files in Finder without updating rekordbox, yes — playlists will show missing files. The safe approach is to either use rekordbox's built-in relocate feature after moving files, or use a tool like Cadence that updates paths automatically during the move.",
  },
  {
    q: "Can I consolidate files across multiple external drives?",
    a: "Yes, but you need to decide on a single target location. If your primary drive has enough space, consolidate there. If not, choose one external drive as your canonical music drive and consolidate everything onto it.",
  },
  {
    q: "How much disk space do I need for consolidation?",
    a: "You need enough free space on the target drive to hold all your music files. Check your current library size in rekordbox (Preferences > Advanced > Database) or by summing up the sizes of all referenced folders. Add 10-15% headroom for future growth.",
  },
];

export default function DjFileConsolidation() {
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
                  name: "DJ File Consolidation",
                  item: `${siteConfig.url}/guides/dj-file-consolidation`,
                },
              ],
            },
            {
              "@context": "https://schema.org",
              "@type": "Article",
              headline:
                "DJ File Consolidation: How to Move Your Music Without Losing Paths",
              description:
                "Learn how to consolidate scattered music files into one folder without breaking rekordbox or Serato links. A safe, step-by-step approach.",
              author: { "@type": "Organization", name: "Cadence" },
              publisher: { "@type": "Organization", name: "Cadence" },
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
          <span className="text-text-2">DJ File Consolidation</span>
        </nav>

        <h1 className="text-4xl font-extrabold tracking-tight text-text-1 sm:text-5xl">
          DJ File Consolidation: How to Move Your Music Without Losing Paths
        </h1>
        <p className="mt-4 text-lg text-text-2">
          If your music files are scattered across multiple folders, drives, and
          download directories, consolidation is the single most impactful thing
          you can do for your DJ workflow. This guide covers how to do it
          safely — without breaking rekordbox or Serato links.
        </p>

        <GlassCard className="mt-8">
          <div className="p-2">
            <h2 className="text-lg font-bold text-text-1">Quick Summary</h2>
            <ul className="mt-3 space-y-2 text-sm text-text-2">
              <li>
                ✦ File consolidation gathers scattered audio files into one
                organized location
              </li>
              <li>
                ✦ Moving files in Finder without updating your DJ software
                causes &ldquo;missing file&rdquo; errors
              </li>
              <li>
                ✦ Back up everything before you start — database and audio files
              </li>
              <li>
                ✦ Cadence can consolidate files while automatically updating
                paths in rekordbox and Serato
              </li>
            </ul>
          </div>
        </GlassCard>

        {/* Why Consolidation Matters */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Why Scattered Files Are a Problem
          </h2>
          <p className="text-text-2 leading-relaxed">
            Every track in your rekordbox or Serato library is stored as an
            absolute file path. When you import a track from{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              ~/Downloads/new-track.mp3
            </code>
            , that exact path gets saved in your library database. Move the file
            to a different folder, and the path breaks. Your DJ software
            can&rsquo;t find the track anymore.
          </p>
          <p className="text-text-2 leading-relaxed">
            Over months of downloading from Beatport, Bandcamp, record pools,
            and Dropbox links, tracks accumulate everywhere. Your Downloads
            folder, your Desktop, an old external drive, a subfolder you created
            once and forgot about. Each scattered file is a potential broken link
            waiting to happen — especially when you upgrade your computer, reformat
            a drive, or switch to a new folder structure.
          </p>
        </section>

        {/* Step 1 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 1: Audit Where Your Files Actually Live
          </h2>
          <p className="text-text-2 leading-relaxed">
            Before moving anything, you need to understand the current state. In
            rekordbox, enable the &ldquo;File Path&rdquo; column in your
            collection view (right-click any column header to toggle it). Sort by
            file path to see every unique folder your library references.
          </p>
          <p className="text-text-2 leading-relaxed">
            In Serato, check the Files panel to see the physical folder locations
            your library draws from. You are likely to find tracks in 5-10+
            different directories. The goal of consolidation is to reduce this to
            one root folder.
          </p>
          <p className="text-text-2 leading-relaxed">
            Make a list of every unique parent folder. This tells you exactly
            how scattered your library is and how much work consolidation will
            involve.
          </p>
        </section>

        {/* Step 2 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 2: Choose a Target Folder Structure
          </h2>
          <p className="text-text-2 leading-relaxed">
            Pick a single root directory for all your music. A common choice on
            macOS is{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              ~/Music/DJ Library/
            </code>{" "}
            or a dedicated external SSD. Inside this root, create subfolders by
            genre, year, or whatever structure matches your workflow. See our{" "}
            <Link
              href="/guides/best-dj-library-folder-structure"
              className="text-accent-pink hover:underline"
            >
              folder structure guide
            </Link>{" "}
            for detailed templates.
          </p>
          <p className="text-text-2 leading-relaxed">
            The folder structure you choose matters less than the consistency of
            having one. Even a flat{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              ~/Music/DJ Library/
            </code>{" "}
            with all tracks in one directory is better than files scattered
            across 15 different locations.
          </p>
        </section>

        {/* Step 3 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 3: Move Files and Update Paths
          </h2>
          <p className="text-text-2 leading-relaxed">
            This is where most DJs make mistakes. You cannot simply drag files
            to a new location in Finder — that breaks every reference in your DJ
            software. There are two safe approaches:
          </p>
          <p className="text-text-2 leading-relaxed">
            <strong className="text-text-1">Manual approach:</strong> Copy
            (don&rsquo;t move) files to the new location first. Then use
            rekordbox&rsquo;s &ldquo;Relocate&rdquo; feature (right-click a
            missing track &gt; Relocate) to point each track to its new path.
            For Serato, re-add the new folder location in the Files panel. This
            works but is tedious for large libraries.
          </p>
          <p className="text-text-2 leading-relaxed">
            <strong className="text-text-1">Automated approach:</strong>{" "}
            <Link
              href="/product/file-consolidation"
              className="text-accent-pink hover:underline"
            >
              Cadence&rsquo;s file consolidation tool
            </Link>{" "}
            handles both steps simultaneously. It moves the physical files to
            your target structure and updates the paths in your{" "}
            <Link
              href="/product/rekordbox"
              className="text-accent-pink hover:underline"
            >
              rekordbox
            </Link>{" "}
            or Serato database in one operation. Every move is previewed before
            execution, and automatic backups ensure you can roll back if needed.
          </p>
        </section>

        {/* Step 4 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 4: Verify and Clean Up
          </h2>
          <p className="text-text-2 leading-relaxed">
            After consolidation, open your DJ software and check for missing
            files. In rekordbox, missing tracks show an exclamation mark icon. In
            Serato, they appear grayed out with a &ldquo;file not found&rdquo;
            indicator.
          </p>
          <p className="text-text-2 leading-relaxed">
            If everything consolidated correctly, you should have zero missing
            files. Once confirmed, you can delete the old copies from their
            scattered locations. Move them to Trash rather than permanently
            deleting — give yourself a week of safety margin before emptying it.
          </p>
          <p className="text-text-2 leading-relaxed">
            Finally, verify a few playlists and crates to make sure track
            references are intact. Play a few tracks to confirm they load and
            play correctly with cue points and beat grids preserved.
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
                Moving files before updating paths.
              </strong>{" "}
              This is the number one cause of broken libraries. Always update
              your DJ software&rsquo;s database when you move files — either
              manually via relocate, or automatically via a tool like Cadence.
            </li>
            <li>
              <strong className="text-text-1">
                Not backing up first.
              </strong>{" "}
              Consolidation involves moving potentially thousands of files and
              modifying your library database. A backup of both your audio files
              and your DJ software database is essential.
            </li>
            <li>
              <strong className="text-text-1">
                Using &ldquo;move&rdquo; instead of &ldquo;copy then
                verify.&rdquo;
              </strong>{" "}
              If you move files and something goes wrong mid-process, you could
              end up with files in neither location. Copy first, verify
              everything works, then delete the originals.
            </li>
            <li>
              <strong className="text-text-1">
                Consolidating to a slow drive.
              </strong>{" "}
              If you DJ with a laptop, consolidate to your internal SSD or a
              fast external SSD. Consolidating to a spinning hard drive will make
              track loading slower in your DJ software.
            </li>
          </ul>
        </section>

        {/* FAQ */}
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
              href="/guides/fix-missing-files-rekordbox"
              className="rounded-lg border border-border-default px-4 py-2 text-sm text-text-2 hover:border-accent-pink hover:text-text-1 transition-colors"
            >
              Fix Missing Files in rekordbox
            </Link>
            <Link
              href="/guides/best-dj-library-folder-structure"
              className="rounded-lg border border-border-default px-4 py-2 text-sm text-text-2 hover:border-accent-pink hover:text-text-1 transition-colors"
            >
              Best DJ Library Folder Structure
            </Link>
            <Link
              href="/guides/clean-duplicate-tracks-rekordbox"
              className="rounded-lg border border-border-default px-4 py-2 text-sm text-text-2 hover:border-accent-pink hover:text-text-1 transition-colors"
            >
              Clean Duplicate Tracks in rekordbox
            </Link>
          </div>
        </section>

        {/* CTA */}
        <div className="mt-16 text-center">
          <p className="text-lg font-semibold text-text-1">
            Ready to consolidate your library?
          </p>
          <p className="mt-2 text-sm text-text-2">
            Cadence moves your files and updates paths in rekordbox and Serato
            automatically — with full preview and automatic backups.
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
