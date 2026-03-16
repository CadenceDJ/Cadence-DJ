import Link from "next/link";
import type { Metadata } from "next";
import { siteConfig } from "@/lib/site-config";
import Button from "@/components/Button";
import GlassCard from "@/components/GlassCard";
import { faqSchema } from "@/lib/schema";

export const metadata: Metadata = {
  title: "Missing Files in rekordbox? Here's How to Fix Them",
  description:
    "Fix missing-file errors in rekordbox with this step-by-step guide. Learn why tracks go missing, how to relocate them, and how to prevent broken paths.",
  alternates: {
    canonical: `${siteConfig.url}/guides/fix-missing-files-rekordbox`,
  },
  openGraph: {
    images: [
      `/api/og?title=${encodeURIComponent("Missing Files in rekordbox? Here's How to Fix Them")}&subtitle=${encodeURIComponent("Fix missing-file errors in rekordbox with this step-by-step guide.")}&type=guide`,
    ],
  },
};

const faqItems = [
  {
    q: "What causes the exclamation mark icon in rekordbox?",
    a: "The exclamation mark means rekordbox stored a file path in its database, but that path no longer points to a valid file. This happens when a file is moved, renamed, deleted, or when the external drive it lived on is disconnected. rekordbox checks the stored path every time you load a track, and if the file isn't there, you get the warning icon.",
  },
  {
    q: "Can I fix missing files in bulk?",
    a: "rekordbox's built-in relocate feature works one file at a time, or one folder at a time if multiple missing tracks share a common new parent folder. For large-scale fixes across hundreds of tracks scattered in different locations, Cadence can batch-detect and batch-fix broken paths in a single operation.",
  },
  {
    q: "Will relocating a file lose my cue points?",
    a: "No. Cue points, beat grids, hot cues, memory cues, and all track analysis data are stored in the rekordbox database — not in the audio file itself. As long as you relocate the track (point rekordbox to the file's new location) rather than re-importing it as a brand-new track, all your metadata is preserved.",
  },
  {
    q: "How do I prevent missing files when switching computers?",
    a: "Use the same folder structure on both machines, ideally by consolidating your entire library onto a portable SSD that you move between computers. Keep folder names and hierarchy identical. Where possible, use relative paths or keep your music on the same mount point. Cadence can also detect and fix path differences when migrating between machines.",
  },
];

export default function FixMissingFilesrekordbox() {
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
                  name: "Fix Missing Files in rekordbox",
                  item: `${siteConfig.url}/guides/fix-missing-files-rekordbox`,
                },
              ],
            },
            {
              "@context": "https://schema.org",
              "@type": "Article",
              headline:
                "Missing Files in rekordbox? Here's How to Fix Them",
              description:
                "Fix missing-file errors in rekordbox with this step-by-step guide. Learn why tracks go missing, how to relocate them, and how to prevent broken paths.",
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
          <span className="text-text-2">Fix Missing Files in rekordbox</span>
        </nav>

        <h1 className="text-4xl font-extrabold tracking-tight text-text-1 sm:text-5xl">
          Missing Files in rekordbox? Here&rsquo;s How to Fix Them
        </h1>
        <p className="mt-4 text-lg text-text-2">
          Few things are more frustrating than opening rekordbox before a gig
          and seeing a wall of exclamation marks where your tracks should be.
          Missing-file errors mean rekordbox can&rsquo;t find the audio files
          it expects, and until you fix them, those tracks won&rsquo;t load
          or play. This guide walks through exactly why it happens, how to
          fix it, and how to make sure it never happens again.
        </p>

        <GlassCard className="mt-8">
          <div className="p-2">
            <h2 className="text-lg font-bold text-text-1">Quick Summary</h2>
            <ul className="mt-3 space-y-2 text-sm text-text-2">
              <li>
                ✦ Missing files occur when rekordbox&rsquo;s stored path no
                longer matches the file&rsquo;s actual location on disk
              </li>
              <li>
                ✦ Use the Relocate feature (right-click a missing track) to
                point rekordbox to the file&rsquo;s new location
              </li>
              <li>
                ✦ Prevent future issues by keeping files in one consistent
                folder and avoiding moves in Finder
              </li>
              <li>
                ✦ Cadence automatically detects broken paths and can batch-fix
                them across your entire library
              </li>
            </ul>
          </div>
        </GlassCard>

        {/* Why Files Go Missing */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Why Files Go Missing in rekordbox
          </h2>
          <p className="text-text-2 leading-relaxed">
            rekordbox stores the absolute file path for every track in your
            collection. When you import{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              /Volumes/Music SSD/House/track.mp3
            </code>
            , that exact string gets saved in the rekordbox database. If
            anything changes about that path — the drive name, a parent folder,
            or the filename itself — rekordbox can no longer locate the file
            and marks it as missing.
          </p>
          <p className="text-text-2 leading-relaxed">
            The most common causes are straightforward. An external drive gets
            disconnected or fails to mount with the same name. You reorganize
            folders in Finder without thinking about rekordbox. On Windows, a
            USB drive gets assigned a different drive letter. Or you upgrade to
            a new computer and the folder hierarchy doesn&rsquo;t match the old
            one. Any of these will silently break the link between
            rekordbox&rsquo;s database and your actual audio files.
          </p>
          <p className="text-text-2 leading-relaxed">
            The key thing to understand is that rekordbox does not track files
            dynamically. It saves a static string at import time and checks
            that string every time you try to load the track. There is no
            built-in &ldquo;watch&rdquo; mechanism that follows files around
            when they move. This is by design — it keeps the database fast —
            but it means you need to be disciplined about where your files
            live.
          </p>
        </section>

        {/* Step 1 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 1: Identify Which Tracks Are Missing
          </h2>
          <p className="text-text-2 leading-relaxed">
            Missing tracks in rekordbox are marked with an orange exclamation
            mark icon next to the track name. If you only have a few, you can
            spot them by scrolling through your collection. For larger
            libraries, use a more systematic approach.
          </p>
          <p className="text-text-2 leading-relaxed">
            First, enable the &ldquo;File Path&rdquo; column in your
            collection view. Right-click any column header and check
            &ldquo;File Path&rdquo; to add it. This shows you the exact
            location rekordbox expects each file to be. Sort by this column
            to group tracks by folder — missing files from the same location
            will cluster together, making it obvious which folder or drive
            is the problem.
          </p>
          <p className="text-text-2 leading-relaxed">
            You can also sort by the status column to push all missing tracks
            to the top of the list. This gives you an immediate count of how
            many files are affected and helps you prioritize. If all the
            broken paths share a common root (like a specific drive name or
            parent folder), you are likely dealing with a single cause rather
            than many scattered issues.
          </p>
          <p className="text-text-2 leading-relaxed">
            For an automated overview,{" "}
            <Link
              href="/product/health"
              className="text-accent-pink hover:underline"
            >
              Cadence&rsquo;s Health Check
            </Link>{" "}
            scans your entire rekordbox database and generates a report of
            every missing file, grouped by the likely cause — disconnected
            drives, moved folders, or deleted files.
          </p>
        </section>

        {/* Step 2 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 2: Use rekordbox&rsquo;s Relocate Feature
          </h2>
          <p className="text-text-2 leading-relaxed">
            Once you know which tracks are missing and where they actually
            are on disk, you can fix the paths using rekordbox&rsquo;s
            built-in Relocate feature. Right-click any track with the
            exclamation mark and select &ldquo;Relocate&rdquo; from the
            context menu.
          </p>
          <p className="text-text-2 leading-relaxed">
            rekordbox will open a file browser. Navigate to the track&rsquo;s
            actual location and select it. rekordbox updates the stored path
            in its database, the exclamation mark disappears, and the track
            becomes playable again. All your cue points, beat grids, and
            analysis data remain intact because that metadata lives in the
            database, not in the audio file.
          </p>
          <p className="text-text-2 leading-relaxed">
            If you moved an entire folder rather than individual files, you
            can speed up the process. Right-click one of the missing tracks
            from that folder and choose Relocate. When you point to the
            file&rsquo;s new parent folder, rekordbox will ask if you want to
            search that folder for other missing files too. Selecting
            &ldquo;Yes&rdquo; triggers a batch relocate that fixes every
            track whose file is found in the new location.
          </p>
          <p className="text-text-2 leading-relaxed">
            Be aware that Relocate matches by filename, not by content. If
            you renamed files during the move, rekordbox won&rsquo;t find
            them automatically. In that case, you need to relocate each
            renamed file individually.
          </p>
        </section>

        {/* Step 3 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 3: Prevent Future Missing Files
          </h2>
          <p className="text-text-2 leading-relaxed">
            Fixing missing files is reactive. The real goal is to prevent them
            from happening in the first place. This comes down to three
            principles: consolidate, don&rsquo;t move, and stay consistent.
          </p>
          <p className="text-text-2 leading-relaxed">
            <strong className="text-text-1">
              Consolidate to one location.
            </strong>{" "}
            Keep all your DJ music in a single root folder — something like{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              ~/Music/DJ Library/
            </code>{" "}
            or a dedicated external SSD. When every file lives under one root,
            you eliminate an entire class of errors caused by referencing
            files across multiple drives and scattered directories. See our{" "}
            <Link
              href="/guides/best-dj-library-folder-structure"
              className="text-accent-pink hover:underline"
            >
              folder structure guide
            </Link>{" "}
            for recommended layouts.
          </p>
          <p className="text-text-2 leading-relaxed">
            <strong className="text-text-1">
              Never move files in Finder directly.
            </strong>{" "}
            Once a track is imported into rekordbox, its path is locked in the
            database. If you need to reorganize, either use a tool that
            updates both the file location and the database path
            simultaneously, or move the files first and then use Relocate in
            rekordbox to update the references. Dragging files around in
            Finder without telling rekordbox is the most common cause of
            broken libraries.
          </p>
          <p className="text-text-2 leading-relaxed">
            <strong className="text-text-1">
              Use a consistent folder structure.
            </strong>{" "}
            Decide on a naming convention and stick with it. Whether you
            organize by genre, date, source, or a flat structure, consistency
            means you always know where files belong. This is especially
            important if you use multiple computers — keeping the same folder
            hierarchy on each machine prevents path mismatches. Cadence&rsquo;s{" "}
            <Link
              href="/product/file-consolidation"
              className="text-accent-pink hover:underline"
            >
              file consolidation tool
            </Link>{" "}
            can enforce a target structure and move files into it while
            updating all database references automatically.
          </p>
        </section>

        {/* Step 4 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 4: Use Cadence for Automated Detection and Fixes
          </h2>
          <p className="text-text-2 leading-relaxed">
            Manual relocate works fine for a handful of tracks, but it
            doesn&rsquo;t scale. If you have hundreds of missing files spread
            across different drives and folders, fixing them one by one in
            rekordbox is painful. Cadence automates the entire process.
          </p>
          <p className="text-text-2 leading-relaxed">
            <Link
              href="/product/health"
              className="text-accent-pink hover:underline"
            >
              Cadence&rsquo;s Health panel
            </Link>{" "}
            scans your{" "}
            <Link
              href="/product/rekordbox"
              className="text-accent-pink hover:underline"
            >
              rekordbox library
            </Link>{" "}
            and flags every track with a broken path. It groups issues by
            cause — a disconnected drive, a renamed folder, or a genuinely
            deleted file — so you can see the big picture at a glance instead
            of hunting through exclamation marks one at a time.
          </p>
          <p className="text-text-2 leading-relaxed">
            For fixable issues, Cadence can batch-relocate tracks
            automatically. If a drive was renamed or a folder was moved, it
            detects the pattern and offers to update all affected paths in a
            single operation. Every change is previewed before it executes,
            and your original database is backed up so you can roll back if
            anything looks wrong.
          </p>
          <p className="text-text-2 leading-relaxed">
            Beyond one-time fixes, Cadence also serves as an ongoing health
            monitor. Run a scan periodically — or let Cadence scan
            automatically when it detects changes — and catch broken paths
            before they surprise you at a gig. Fixing one missing file on a
            Tuesday afternoon is infinitely better than discovering 200
            missing files in the booth on a Saturday night.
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
                Re-importing instead of relocating.
              </strong>{" "}
              If a track goes missing, don&rsquo;t drag it back into
              rekordbox as a new import. That creates a duplicate entry and
              you lose all cue points, hot cues, beat grid adjustments, and
              playlist references from the original. Always use Relocate to
              update the existing entry&rsquo;s path.
            </li>
            <li>
              <strong className="text-text-1">
                Ignoring the problem until gig day.
              </strong>{" "}
              Missing-file errors tend to accumulate silently. You move a
              folder, forget about it, and don&rsquo;t notice until you try
              to load those tracks in a set. Check your library health
              regularly — a quick scan takes seconds and saves hours of
              panic.
            </li>
            <li>
              <strong className="text-text-1">
                Renaming files after import.
              </strong>{" "}
              rekordbox matches files by their exact filename during
              relocation. If you rename a file (even something minor like
              removing a parenthetical), the automatic batch relocate
              won&rsquo;t find it. Keep filenames stable after importing.
            </li>
            <li>
              <strong className="text-text-1">
                Using multiple drives without a clear system.
              </strong>{" "}
              Splitting your library across your internal drive, two USB
              sticks, and a NAS is a recipe for missing files. If you must
              use multiple drives, designate one as the canonical source and
              treat others as backups or exports only.
            </li>
            <li>
              <strong className="text-text-1">
                Not ejecting drives safely.
              </strong>{" "}
              Yanking a USB drive while rekordbox is open can corrupt the
              database or cause it to record an incorrect drive path. Always
              eject drives properly and close rekordbox before disconnecting
              external storage.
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
              href="/guides/dj-file-consolidation"
              className="rounded-lg border border-border-default px-4 py-2 text-sm text-text-2 hover:border-accent-pink hover:text-text-1 transition-colors"
            >
              DJ File Consolidation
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
            Ready to fix your missing files?
          </p>
          <p className="mt-2 text-sm text-text-2">
            Cadence detects broken paths in your rekordbox library and
            batch-fixes them automatically — with full preview and backup.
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
