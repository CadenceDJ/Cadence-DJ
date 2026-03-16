import Link from "next/link";
import type { Metadata } from "next";
import { siteConfig } from "@/lib/site-config";
import Button from "@/components/Button";
import GlassCard from "@/components/GlassCard";
import { faqSchema } from "@/lib/schema";

export const metadata: Metadata = {
  title: "Best DJ Library Folder Structure for rekordbox and Serato",
  description:
    "Organize your DJ music files with the right folder structure. Practical templates for rekordbox and Serato users on macOS.",
  alternates: {
    canonical: `${siteConfig.url}/guides/best-dj-library-folder-structure`,
  },
  openGraph: {
    images: [
      `/api/og?title=${encodeURIComponent("Best DJ Library Folder Structure for rekordbox and Serato")}&subtitle=${encodeURIComponent("Organize your DJ music files with the right folder structure. Practical templates for macOS.")}&type=guide`,
    ],
  },
};

const faqItems = [
  {
    q: "Should I organize by genre or by date?",
    a: "Both work well, and the right choice depends on how you think about music. Genre-based structures are more common for DJs who play specific styles and want fast access to sub-genres during a set. Date-based structures work better for DJs who think chronologically and want to quickly find recent acquisitions or tracks from a particular era.",
  },
  {
    q: "Can I use the same folder structure for rekordbox and Serato?",
    a: "Yes. Both rekordbox and Serato reference the same underlying audio files on disk. Organize your files once in a clean folder structure, then import that structure into both applications. Each program maintains its own database of metadata, cue points, and playlists, but they all point to the same physical files.",
  },
  {
    q: "What about tracks on external drives?",
    a: "Treat the root of your external drive as your DJ Library root and use the same sub-folder structure you would on your internal drive. For example, /Volumes/DJ SSD/DJ Library/House/Deep House/. The key is consistency — the structure should mirror what you use on any other drive so your workflow stays the same regardless of where the files live.",
  },
  {
    q: "How do I migrate from a messy structure to an organized one?",
    a: "Start by auditing where your files currently live, then create your target folder structure and move files into it. The critical step is updating your DJ software's database after moving files so paths don't break. Cadence's file consolidation tool handles both the move and the path updates in one operation, with full preview and automatic backups.",
  },
];

export default function BestDjLibraryFolderStructure() {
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
                  name: "Best DJ Library Folder Structure",
                  item: `${siteConfig.url}/guides/best-dj-library-folder-structure`,
                },
              ],
            },
            {
              "@context": "https://schema.org",
              "@type": "Article",
              headline:
                "Best DJ Library Folder Structure for rekordbox and Serato",
              description:
                "Organize your DJ music files with the right folder structure. Practical templates for rekordbox and Serato users on macOS.",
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
          <span className="text-text-2">Best DJ Library Folder Structure</span>
        </nav>

        <h1 className="text-4xl font-extrabold tracking-tight text-text-1 sm:text-5xl">
          Best DJ Library Folder Structure for rekordbox and Serato
        </h1>
        <p className="mt-4 text-lg text-text-2">
          Your folder structure is the foundation everything else sits on top
          of. Playlists, crates, metadata, cue points — all of it depends on
          your DJ software being able to find the actual audio files on disk. A
          good folder structure prevents broken links, makes backups
          predictable, and keeps your library manageable as it grows from
          hundreds of tracks to tens of thousands.
        </p>

        <GlassCard className="mt-8">
          <div className="p-2">
            <h2 className="text-lg font-bold text-text-1">Quick Summary</h2>
            <ul className="mt-3 space-y-2 text-sm text-text-2">
              <li>
                ✦ Pick one canonical root folder for all DJ music — never
                scatter files across random directories
              </li>
              <li>
                ✦ Choose a sub-folder strategy (genre, date, or source) and
                stick with it consistently
              </li>
              <li>
                ✦ Always download new tracks to a staging folder first, then
                sort them into your structure
              </li>
              <li>
                ✦ Point rekordbox and Serato at the root folder and import from
                there — both can share the same files
              </li>
            </ul>
          </div>
        </GlassCard>

        {/* Why Folder Structure Matters */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Why Folder Structure Matters for DJs
          </h2>
          <p className="text-text-2 leading-relaxed">
            DJ software stores absolute file paths in its database. When you
            import a track from{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              ~/Downloads/track.mp3
            </code>
            , rekordbox or Serato records that exact path. Move the file to a
            different folder without telling the software, and the link breaks.
            The track shows up as missing, and you lose access to all the
            metadata, cue points, and beat grids you set on it.
          </p>
          <p className="text-text-2 leading-relaxed">
            This is why folder structure is not just about tidiness — it is
            about reliability. A well-planned structure means you never
            accidentally move files because everything already has a permanent
            home. It also means backups are simple: you back up one root folder
            and you have everything.
          </p>
          <p className="text-text-2 leading-relaxed">
            Without a structure, files accumulate in Downloads, Desktop, random
            subfolders, and multiple external drives. Over months of buying from
            Beatport, downloading from record pools, and receiving promos, your
            library becomes a minefield of scattered files. One drive
            reformat or laptop migration later, and you are spending hours
            relocating missing tracks instead of DJing.
          </p>
        </section>

        {/* Step 1 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 1: Choose a Root Location
          </h2>
          <p className="text-text-2 leading-relaxed">
            Every DJ library needs one canonical root folder. This is the single
            directory where all your music files live. Two common options on
            macOS:
          </p>
          <div className="rounded-lg border border-border-default bg-bg-elevated p-4 font-mono text-sm text-text-2">
            <p>~/Music/DJ Library/</p>
          </div>
          <p className="text-text-2 leading-relaxed">
            This works if your internal SSD has enough space. It is backed up by
            Time Machine by default and travels with your user account.
          </p>
          <div className="rounded-lg border border-border-default bg-bg-elevated p-4 font-mono text-sm text-text-2">
            <p>/Volumes/DJ SSD/DJ Library/</p>
          </div>
          <p className="text-text-2 leading-relaxed">
            A dedicated external SSD is the better choice if your collection
            exceeds 100 GB or if you DJ on multiple machines. Use a fast USB-C
            or Thunderbolt SSD — never a spinning hard drive for live
            performance.
          </p>
          <p className="text-text-2 leading-relaxed">
            Whichever you choose, commit to it. The entire point is having one
            canonical location that your DJ software always points to. Splitting
            files between your internal drive and an external drive defeats the
            purpose — pick one and consolidate everything there.
          </p>
        </section>

        {/* Step 2 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 2: Decide on a Sub-Folder Strategy
          </h2>
          <p className="text-text-2 leading-relaxed">
            Inside your root folder, you need a consistent strategy for
            organizing files into sub-folders. There are four common approaches,
            each with trade-offs. Pick the one that matches how you think about
            your music.
          </p>

          <h3 className="text-xl font-semibold text-text-1">By Genre</h3>
          <p className="text-text-2 leading-relaxed">
            The most popular approach. Each top-level folder is a genre, with
            sub-genres nested inside. This mirrors how most DJs think when
            preparing for a set.
          </p>
          <div className="rounded-lg border border-border-default bg-bg-elevated p-4 font-mono text-sm text-text-2">
            <p>DJ Library/</p>
            <p className="pl-4">House/</p>
            <p className="pl-8">Deep House/</p>
            <p className="pl-8">Tech House/</p>
            <p className="pl-8">Afro House/</p>
            <p className="pl-4">Techno/</p>
            <p className="pl-8">Melodic Techno/</p>
            <p className="pl-8">Hard Techno/</p>
            <p className="pl-8">Minimal/</p>
            <p className="pl-4">DnB/</p>
            <p className="pl-8">Liquid/</p>
            <p className="pl-8">Jump Up/</p>
            <p className="pl-4">Hip-Hop/</p>
            <p className="pl-4">Classics/</p>
          </div>

          <h3 className="text-xl font-semibold text-text-1">By Date</h3>
          <p className="text-text-2 leading-relaxed">
            Organize by year and month of acquisition. Works well for DJs who
            buy music regularly and want to find tracks from a specific period.
          </p>
          <div className="rounded-lg border border-border-default bg-bg-elevated p-4 font-mono text-sm text-text-2">
            <p>DJ Library/</p>
            <p className="pl-4">2024/</p>
            <p className="pl-8">01-Jan/</p>
            <p className="pl-8">02-Feb/</p>
            <p className="pl-8">03-Mar/</p>
            <p className="pl-4">2025/</p>
            <p className="pl-8">01-Jan/</p>
            <p className="pl-8">02-Feb/</p>
            <p className="pl-4">2026/</p>
            <p className="pl-8">01-Jan/</p>
            <p className="pl-8">02-Feb/</p>
            <p className="pl-8">03-Mar/</p>
          </div>

          <h3 className="text-xl font-semibold text-text-1">By Source</h3>
          <p className="text-text-2 leading-relaxed">
            Sort by where you acquired the music. Useful if you buy from
            multiple platforms and want to track licensing or re-download
            rights.
          </p>
          <div className="rounded-lg border border-border-default bg-bg-elevated p-4 font-mono text-sm text-text-2">
            <p>DJ Library/</p>
            <p className="pl-4">Beatport/</p>
            <p className="pl-4">Bandcamp/</p>
            <p className="pl-4">DJ City/</p>
            <p className="pl-4">BPM Supreme/</p>
            <p className="pl-4">Promos/</p>
          </div>

          <h3 className="text-xl font-semibold text-text-1">Flat Structure</h3>
          <p className="text-text-2 leading-relaxed">
            All files in a single folder, no sub-directories at all. This sounds
            chaotic, but it actually works for some DJs — especially those who
            rely entirely on their DJ software&rsquo;s internal organization
            (playlists, crates, tags) and never browse files in Finder.
          </p>
          <div className="rounded-lg border border-border-default bg-bg-elevated p-4 font-mono text-sm text-text-2">
            <p>DJ Library/</p>
            <p className="pl-4">track-001.mp3</p>
            <p className="pl-4">track-002.aiff</p>
            <p className="pl-4">track-003.wav</p>
            <p className="pl-4">... (all files here)</p>
          </div>
          <p className="text-text-2 leading-relaxed">
            The flat approach is the simplest to maintain and eliminates all
            folder-related decisions. The downside is that Finder becomes useless
            for browsing, and file counts in a single directory can slow down
            certain operations at very large scales (20,000+ files).
          </p>
        </section>

        {/* Step 3 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 3: Set Rules for New Downloads
          </h2>
          <p className="text-text-2 leading-relaxed">
            A folder structure is only as good as the discipline you apply to
            it. The biggest threat to an organized library is new downloads going
            directly into your DJ software from wherever they land — usually
            ~/Downloads. Within weeks, you are back to having files scattered
            across random locations.
          </p>
          <p className="text-text-2 leading-relaxed">
            The solution is a staging folder workflow. Create a dedicated
            folder for incoming music:
          </p>
          <div className="rounded-lg border border-border-default bg-bg-elevated p-4 font-mono text-sm text-text-2">
            <p>DJ Library/</p>
            <p className="pl-4">_Inbox/</p>
            <p className="pl-4">House/</p>
            <p className="pl-4">Techno/</p>
            <p className="pl-4">...</p>
          </div>
          <p className="text-text-2 leading-relaxed">
            Every new download goes into{" "}
            <code className="rounded bg-bg-elevated px-2 py-0.5 text-sm text-text-1">
              _Inbox/
            </code>{" "}
            first (the underscore prefix keeps it sorted to the top in Finder).
            You preview and tag the track, then move it to its permanent
            sub-folder. Only after it is in its final location do you import it
            into rekordbox or Serato.
          </p>
          <p className="text-text-2 leading-relaxed">
            This two-step process ensures that every track in your DJ software
            has a stable, permanent path from day one. No more importing from
            Downloads and hoping you remember to move it later.
          </p>
        </section>

        {/* Step 4 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 4: Integrate with Your DJ Software
          </h2>
          <p className="text-text-2 leading-relaxed">
            Once your folder structure is set up, configure your DJ software to
            work with it. The goal is to always import tracks from their
            permanent location inside your DJ Library root — never from
            Downloads or temporary folders.
          </p>
          <p className="text-text-2 leading-relaxed">
            <strong className="text-text-1">In rekordbox:</strong> Add your DJ
            Library root folder to the collection by dragging it into the tree
            view or using File &gt; Import Folder. rekordbox will scan the
            entire folder structure and import all audio files. When you add new
            tracks, always add them to the proper sub-folder first, then
            drag them into{" "}
            <Link
              href="/product/rekordbox"
              className="text-accent-pink hover:underline"
            >
              rekordbox
            </Link>
            . This ensures the stored file path matches the permanent location.
          </p>
          <p className="text-text-2 leading-relaxed">
            <strong className="text-text-1">In Serato:</strong> Open the Files
            panel and add your DJ Library root as a watched folder. Serato will
            display the folder tree and let you browse by sub-folder. Drag
            tracks from the Files panel into crates to organize them within{" "}
            <Link
              href="/product/serato"
              className="text-accent-pink hover:underline"
            >
              Serato
            </Link>
            . The file path is locked in at the time of import, so the
            folder structure and the Serato library stay in sync.
          </p>
          <p className="text-text-2 leading-relaxed">
            If you already have files imported from scattered locations, you do
            not need to start over.{" "}
            <Link
              href="/product/file-consolidation"
              className="text-accent-pink hover:underline"
            >
              Cadence&rsquo;s file consolidation tool
            </Link>{" "}
            can move existing files into your new structure and update all paths
            in rekordbox and Serato automatically. Every move is previewed
            before execution, and backups are created so you can roll back if
            needed.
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
                Importing directly from Downloads.
              </strong>{" "}
              This is the most common cause of missing files. The track gets
              imported from ~/Downloads, then you clean up Downloads a month
              later and the file disappears. Always move the file to its
              permanent location before importing.
            </li>
            <li>
              <strong className="text-text-1">
                Splitting files across multiple drives without a plan.
              </strong>{" "}
              Having some tracks on your internal SSD and others on an external
              drive creates confusion. If you must use an external drive, commit
              to keeping all DJ music there — not half and half.
            </li>
            <li>
              <strong className="text-text-1">
                Over-nesting sub-folders.
              </strong>{" "}
              Three levels of depth is usually the maximum you need (e.g.,
              DJ Library / House / Deep House). Going deeper creates more work
              when sorting new tracks and rarely adds browsing value.
            </li>
            <li>
              <strong className="text-text-1">
                Changing your structure after importing.
              </strong>{" "}
              Renaming or moving folders after tracks have been imported into
              rekordbox or Serato breaks every path in the affected folders.
              If you need to restructure, use a tool that updates the database
              paths simultaneously.
            </li>
            <li>
              <strong className="text-text-1">
                No backup of the library folder.
              </strong>{" "}
              Your DJ Library folder contains irreplaceable work — not just
              audio files, but the entire organizational structure you built.
              Back it up regularly to a separate drive or cloud storage.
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
            Ready to organize your library?
          </p>
          <p className="mt-2 text-sm text-text-2">
            Cadence consolidates scattered files, fixes broken paths, and keeps
            your folder structure clean in rekordbox and Serato.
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
