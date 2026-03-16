import Link from "next/link";
import type { Metadata } from "next";
import Button from "@/components/Button";
import GlassCard from "@/components/GlassCard";
import { faqSchema } from "@/lib/schema";
import { siteConfig } from "@/lib/site-config";

export const metadata: Metadata = {
  title: "How to Back Up Your DJ Library the Right Way",
  description:
    "A practical backup strategy for your music files, databases, and settings — so a drive failure never ruins a gig.",
  alternates: {
    canonical: `${siteConfig.url}/guides/backup-dj-library`,
  },
  openGraph: {
    images: [
      `/api/og?title=${encodeURIComponent("How to Back Up Your DJ Library the Right Way")}&subtitle=${encodeURIComponent("A practical backup strategy for your music files, databases, and settings — so a drive failure never ruins a gig.")}&type=guide`,
    ],
  },
};

const faqItems = [
  {
    q: "How often should I back up my DJ library?",
    a: "At minimum, back up weekly. Beyond that, always create a backup before a gig, after importing a batch of new tracks, after setting cue points or beat grids on multiple tracks, and before any major library operation like file consolidation or deduplication. The more often you back up, the less work you lose if something goes wrong.",
  },
  {
    q: "Does Time Machine back up rekordbox databases?",
    a: "Yes, Time Machine backs up everything on your internal drive by default, including the rekordbox database at ~/Library/Pioneer/rekordbox/. However, Time Machine excludes external drives unless you explicitly add them. If your music files live on an external drive, those files are not covered by Time Machine unless you configure it. Also note that Time Machine hourly snapshots may not capture mid-session changes — a manual backup before a gig is still recommended.",
  },
  {
    q: "Can I back up to a cloud service like iCloud or Dropbox?",
    a: "You can, but with caveats. Cloud sync works well for your DJ software databases since they are relatively small (usually under 1 GB). However, syncing a full music library (50-500+ GB) is slow, expensive, and can cause file conflicts if the sync client modifies files during playback or analysis. Use cloud sync as a secondary backup for databases, not as your primary backup for audio files.",
  },
  {
    q: "What happens if I lose my rekordbox database?",
    a: "If you lose your rekordbox database without a backup, you lose all your cue points, hot cues, memory cues, beat grid adjustments, playlists, playlist folder structure, track ratings, play counts, and analysis data. Your audio files will still exist on disk, but re-importing them means starting from scratch on all the prep work. For a library with thousands of tracks, this can represent hundreds of hours of lost work.",
  },
];

export default function BackupDjLibrary() {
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
                  name: "Back Up Your DJ Library",
                  item: `${siteConfig.url}/guides/backup-dj-library`,
                },
              ],
            },
            {
              "@context": "https://schema.org",
              "@type": "Article",
              headline: "How to Back Up Your DJ Library the Right Way",
              description:
                "A practical backup strategy for your music files, databases, and settings — so a drive failure never ruins a gig.",
              author: { "@type": "Organization", name: "Cadence" },
              publisher: { "@type": "Organization", name: "Cadence" },
              datePublished: "2026-03-09",
              dateModified: "2026-03-09",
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
          <span className="text-text-2">Back Up Your DJ Library</span>
        </nav>

        <h1 className="text-4xl font-extrabold tracking-tight text-text-1 sm:text-5xl">
          How to Back Up Your DJ Library the Right Way
        </h1>
        <p className="mt-4 text-lg text-text-2">
          A dead SSD, a corrupted database, a stolen laptop — any of these can
          wipe out years of cue points, beat grids, and playlists in an instant.
          This guide covers exactly what to back up, where to store it, and how
          to make sure your backups actually work when you need them.
        </p>

        <GlassCard className="mt-8">
          <div className="p-2">
            <h2 className="text-lg font-bold text-text-1">Quick Summary</h2>
            <ul className="mt-3 space-y-2 text-sm text-text-2">
              <li>
                ✦ Your DJ software database is more valuable than the music
                files themselves — cue points and beat grids cannot be
                re-downloaded
              </li>
              <li>
                ✦ Back up both the database files and your audio files to at
                least two separate locations
              </li>
              <li>
                ✦ Always back up before gigs and after major library changes
              </li>
              <li>
                ✦ Cadence creates automatic backups before every action, so
                you always have a restore point
              </li>
            </ul>
          </div>
        </GlassCard>

        {/* Why Backups Matter */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Why Backups Matter More for DJs Than Most People
          </h2>
          <p className="text-text-2 leading-relaxed">
            Most people think of backups as protecting files — photos, documents,
            videos. For DJs, the stakes are different. Your audio files can
            usually be re-downloaded from Beatport, Bandcamp, or your record
            pool. What cannot be replaced is the work you&rsquo;ve done inside
            your DJ software: the cue points you&rsquo;ve set on every track,
            the beat grids you&rsquo;ve manually corrected, the memory cues
            marking key moments, and the playlists and crates you&rsquo;ve
            organized over months or years.
          </p>
          <p className="text-text-2 leading-relaxed">
            All of that data lives in your DJ software&rsquo;s database — a set
            of files on your hard drive that can be corrupted, accidentally
            deleted, or lost with a drive failure. A single corrupted database
            file can erase thousands of hours of library preparation. And unlike
            your music files, there is no store where you can re-download your
            cue points.
          </p>
          <p className="text-text-2 leading-relaxed">
            The goal of a DJ backup strategy is simple: make sure you can
            recover both your music files and your database to a known-good
            state at any point in time.
          </p>
        </section>

        {/* What to Back Up */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            What Exactly You Need to Back Up
          </h2>
          <p className="text-text-2 leading-relaxed">
            A complete DJ backup covers four things: your DJ software database,
            your music files, your settings and preferences, and any USB export
            data. Here is where each one lives on macOS.
          </p>
          <p className="text-text-2 leading-relaxed">
            <strong className="text-text-1">rekordbox database:</strong> The
            primary database lives at{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              ~/Library/Pioneer/rekordbox/
            </code>
            . This folder contains{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              master.db
            </code>{" "}
            (the SQLite database with all your tracks, playlists, cue points,
            and beat grids),{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              master.db-journal
            </code>{" "}
            or{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              master.db-wal
            </code>{" "}
            (write-ahead log files), and the{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              share/
            </code>{" "}
            subfolder containing analysis data and waveforms. Back up this
            entire folder. It is typically 200 MB to 2 GB depending on library
            size.
          </p>
          <p className="text-text-2 leading-relaxed">
            <strong className="text-text-1">Serato database:</strong> Serato
            stores its data at{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              ~/Music/_Serato_/
            </code>
            . This contains your crates, smart crates, history, and the main
            database. Serato also writes{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              .crate
            </code>{" "}
            files and analysis data. Additionally, Serato embeds some metadata
            (cue points, loops, beat grids) directly into each audio file&rsquo;s
            ID3 tags, so backing up your music files partially covers Serato
            data as well.
          </p>
          <p className="text-text-2 leading-relaxed">
            <strong className="text-text-1">Music files:</strong> Your actual
            audio files — MP3, FLAC, WAV, AIFF. These are usually the largest
            part of your backup (50 GB to 500+ GB). Wherever they live on your
            system, make sure they are included. If you use a dedicated music
            folder like{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              ~/Music/DJ Library/
            </code>
            , backing up is straightforward. If your files are scattered, consider{" "}
            <Link
              href="/guides/dj-file-consolidation"
              className="text-accent-pink hover:underline"
            >
              consolidating them first
            </Link>
            .
          </p>
          <p className="text-text-2 leading-relaxed">
            <strong className="text-text-1">Settings and preferences:</strong>{" "}
            rekordbox settings (audio output config, MIDI mappings, display
            preferences) are stored in{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              ~/Library/Pioneer/rekordbox/
            </code>{" "}
            alongside the database. Serato settings live in{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              ~/Library/Application Support/Serato/
            </code>
            . Custom MIDI mappings for Serato are stored in{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              ~/Music/_Serato_/MIDI/
            </code>
            . These files are small but annoying to reconfigure from scratch.
          </p>
        </section>

        {/* Backup Strategies */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Backup Strategies: Pros and Cons
          </h2>
          <p className="text-text-2 leading-relaxed">
            There is no single perfect backup method. The best approach combines
            two or more of the following strategies.
          </p>
          <ul className="space-y-3 text-text-2 leading-relaxed">
            <li>
              <strong className="text-text-1">
                Manual copy to an external drive.
              </strong>{" "}
              The simplest approach: periodically copy your database folder and
              music folder to an external SSD or hard drive. Pros: fast, no
              software needed, you control exactly what gets backed up. Cons:
              you have to remember to do it, and there is no versioning — each
              backup overwrites the last unless you create dated folders. A good
              habit is to create a folder named with the date (e.g.,{" "}
              <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
                2026-03-09_rekordbox_backup
              </code>
              ) so you can keep multiple snapshots.
            </li>
            <li>
              <strong className="text-text-1">Time Machine (macOS).</strong>{" "}
              Time Machine automatically backs up your entire internal drive
              hourly, keeping versions going back weeks or months. Pros: set it
              and forget it, automatic versioning, can restore individual files
              or your entire system. Cons: only covers your internal drive by
              default — if your music lives on an external drive, you need to
              add it manually. Also, Time Machine drives can fill up and start
              pruning old backups, so very old snapshots may not be available.
            </li>
            <li>
              <strong className="text-text-1">
                Cloud sync (iCloud, Dropbox, Google Drive).
              </strong>{" "}
              Syncing your database folder to the cloud provides off-site
              protection — if your apartment floods or your laptop is stolen,
              your backup survives. Pros: automatic, off-site, accessible from
              anywhere. Cons: large music libraries (100+ GB) are expensive and
              slow to sync. Cloud sync can also cause issues if the sync client
              tries to upload database files while rekordbox or Serato has them
              locked. Best used for database files only, not your entire music
              collection.
            </li>
            <li>
              <strong className="text-text-1">
                rekordbox&rsquo;s built-in backup.
              </strong>{" "}
              rekordbox offers File &gt; Library &gt; Backup Library, which
              creates a backup of the database. Pros: integrated into the
              software, easy to use. Cons: it only backs up the database, not
              your music files. It also does not run automatically — you have
              to manually trigger it every time.
            </li>
          </ul>
          <p className="text-text-2 leading-relaxed">
            The recommended setup for most DJs: Time Machine running
            continuously for automatic versioned backups of your database, plus
            a manual copy of your entire music folder to an external drive
            every week or before major gigs. If you want off-site protection,
            add cloud sync for just the database folders.
          </p>
        </section>

        {/* How Often */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            How Often to Back Up
          </h2>
          <p className="text-text-2 leading-relaxed">
            The right backup frequency depends on how much work you can afford
            to lose. If you spend three hours setting cue points on new tracks,
            a backup from last week means those three hours are gone if your
            drive dies today.
          </p>
          <ul className="space-y-3 text-text-2 leading-relaxed">
            <li>
              <strong className="text-text-1">Before every gig.</strong>{" "}
              Non-negotiable. A quick copy of your rekordbox or Serato database
              folder to an external drive takes under a minute. If something
              happens to your laptop at the venue, you can restore onto a
              backup machine.
            </li>
            <li>
              <strong className="text-text-1">
                After importing or prepping a batch of tracks.
              </strong>{" "}
              If you just spent an hour setting cue points and beat grids on 20
              new tracks, back up immediately. That prep work is now the most
              recent thing you would lose.
            </li>
            <li>
              <strong className="text-text-1">
                Before any major library operation.
              </strong>{" "}
              About to consolidate files, clean up duplicates, or restructure
              folders? Back up first. These operations modify your database and
              file system, and if something goes wrong, you want a restore
              point.
            </li>
            <li>
              <strong className="text-text-1">Weekly at minimum.</strong>{" "}
              Even if you have not made any changes, a weekly backup protects
              against hardware failure and ensures your backup is never more
              than seven days old.
            </li>
          </ul>
        </section>

        {/* Verify Backups */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            How to Verify Your Backups Actually Work
          </h2>
          <p className="text-text-2 leading-relaxed">
            A backup you have never tested is not a backup — it is a hope. The
            only way to know your backup works is to actually restore from it.
            You do not need to do this every time, but you should test at least
            once.
          </p>
          <p className="text-text-2 leading-relaxed">
            For rekordbox: quit rekordbox completely. Rename your current
            database folder (e.g.,{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              ~/Library/Pioneer/rekordbox/
            </code>{" "}
            to{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              ~/Library/Pioneer/rekordbox_original/
            </code>
            ). Copy your backup into the original location. Open rekordbox. If
            your playlists, cue points, and track references all appear
            correctly, your backup is valid. Then quit rekordbox, remove the
            test copy, and rename your original folder back.
          </p>
          <p className="text-text-2 leading-relaxed">
            For Serato: the process is similar. Rename{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              ~/Music/_Serato_/
            </code>{" "}
            to{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              ~/Music/_Serato_backup_test/
            </code>
            , copy in your backup, and launch Serato DJ to confirm everything
            loads correctly.
          </p>
          <p className="text-text-2 leading-relaxed">
            Check specifically that: playlists contain the correct tracks,
            cue points and hot cues are present on a few test tracks, beat
            grids are intact, and file paths resolve (no missing file warnings).
            If all four check out, your backup is solid.
          </p>
        </section>

        {/* How Cadence Helps */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            How Cadence Handles Backups Automatically
          </h2>
          <p className="text-text-2 leading-relaxed">
            One of the biggest risks with manual backups is forgetting to do
            them — especially before a risky operation like deduplication or file
            consolidation. Cadence eliminates this risk by creating automatic
            backups of your rekordbox and Serato databases before every action
            it performs.
          </p>
          <p className="text-text-2 leading-relaxed">
            Before Cadence moves a file, removes a duplicate, or modifies any
            database entry, it snapshots the current state of your library. If
            anything goes wrong — or if you simply change your mind — you can
            roll back to the exact state before the operation. This is not a
            full-disk backup; it is a targeted, lightweight snapshot of the data
            that matters most.
          </p>
          <p className="text-text-2 leading-relaxed">
            This does not replace your broader backup strategy (you still need
            external drive backups and Time Machine for hardware failure
            protection), but it provides a safety net for the most common
            scenario: a library operation that did not go as planned.
          </p>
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
              href="/guides/clean-duplicate-tracks-rekordbox"
              className="rounded-lg border border-border-default px-4 py-2 text-sm text-text-2 hover:border-accent-pink hover:text-text-1 transition-colors"
            >
              Clean Duplicate Tracks in rekordbox
            </Link>
            <Link
              href="/guides/best-dj-library-folder-structure"
              className="rounded-lg border border-border-default px-4 py-2 text-sm text-text-2 hover:border-accent-pink hover:text-text-1 transition-colors"
            >
              Best DJ Library Folder Structure
            </Link>
            <Link
              href="/guides/dj-file-consolidation"
              className="rounded-lg border border-border-default px-4 py-2 text-sm text-text-2 hover:border-accent-pink hover:text-text-1 transition-colors"
            >
              DJ File Consolidation
            </Link>
          </div>
        </section>

        {/* CTA */}
        <div className="mt-16 text-center">
          <p className="text-lg font-semibold text-text-1">
            Ready to protect your library?
          </p>
          <p className="mt-2 text-sm text-text-2">
            Cadence creates automatic backups before every operation — so you
            never lose cue points, beat grids, or playlists.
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
