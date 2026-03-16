import Link from "next/link";
import type { Metadata } from "next";
import { siteConfig } from "@/lib/site-config";
import Button from "@/components/Button";
import GlassCard from "@/components/GlassCard";
import { faqSchema } from "@/lib/schema";

export const metadata: Metadata = {
  title: "DJ Metadata Cleanup: Tags Every DJ Should Get Right",
  description:
    "Which ID3 tags actually matter for DJs, how to fix them in bulk, and why clean metadata saves time in the booth. A practical guide for rekordbox and Serato users.",
  alternates: {
    canonical: `${siteConfig.url}/guides/dj-metadata-cleanup`,
  },
  openGraph: {
    images: [
      `/api/og?title=${encodeURIComponent("DJ Metadata Cleanup: Tags Every DJ Should Get Right")}&subtitle=${encodeURIComponent("Which ID3 tags actually matter for DJs, how to fix them in bulk, and why clean metadata saves time in the booth.")}&type=guide`,
    ],
  },
};

const faqItems = [
  {
    q: "Does editing ID3 tags affect my cue points?",
    a: "No. ID3 tags and cue points are stored separately. Cue points, hot cues, and beat grids live in your DJ software's database (rekordbox's master.db or Serato's _Serato_ folder). ID3 tags are embedded in the audio file itself. Editing tags like title, artist, or genre will not touch your cue point data.",
  },
  {
    q: "Should I use ID3v1 or ID3v2?",
    a: "Always use ID3v2.3 or ID3v2.4 for DJ software compatibility. ID3v1 is a legacy format with severe limitations — it only supports 30 characters per field and has no support for key, BPM, or album art. Both rekordbox and Serato read ID3v2 natively. ID3v2.3 has the widest compatibility across all DJ software.",
  },
  {
    q: "Will Cadence edit my metadata directly?",
    a: "Cadence surfaces metadata issues and helps you review them. It reads metadata from both the audio files and the DJ software database, cross-referencing the two to find inconsistencies. You stay in control of what gets changed — Cadence identifies the problems, and you decide which fixes to apply.",
  },
  {
    q: "What about tracks from streaming services or record pools?",
    a: "Tracks from record pools and download services often have inconsistent tagging. Artist name formats vary between pools, genre tags may be missing entirely, and key or BPM fields are frequently left blank. Treat record pool downloads as a cleanup priority — batch-edit them as soon as they hit your library.",
  },
];

export default function DjMetadataCleanup() {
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
                  name: "DJ Metadata Cleanup",
                  item: `${siteConfig.url}/guides/dj-metadata-cleanup`,
                },
              ],
            },
            {
              "@context": "https://schema.org",
              "@type": "Article",
              headline:
                "DJ Metadata Cleanup: Tags Every DJ Should Get Right",
              description:
                "Which ID3 tags actually matter for DJs, how to fix them in bulk, and why clean metadata saves time in the booth. A practical guide for rekordbox and Serato users.",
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
          <span className="text-text-2">DJ Metadata Cleanup</span>
        </nav>

        <h1 className="text-4xl font-extrabold tracking-tight text-text-1 sm:text-5xl">
          DJ Metadata Cleanup: Tags Every DJ Should Get Right
        </h1>
        <p className="mt-4 text-lg text-text-2">
          Your DJ software is only as good as the data behind it. Sorting,
          filtering, smart playlists, harmonic mixing — all of it depends on
          clean, consistent metadata in your audio files. This guide covers
          which ID3 tags actually matter for DJs, how to fix them efficiently,
          and how to keep your library metadata clean going forward.
        </p>

        <GlassCard className="mt-8">
          <div className="p-2">
            <h2 className="text-lg font-bold text-text-1">Quick Summary</h2>
            <ul className="mt-3 space-y-2 text-sm text-text-2">
              <li>
                ✦ Title, Artist, Genre, BPM, and Key are the five tags DJ
                software relies on most — get these right first
              </li>
              <li>
                ✦ Inconsistent artist names (feat. vs ft. vs featuring) break
                filtering and search across your library
              </li>
              <li>
                ✦ Free tools like Mp3tag and Kid3 let you batch-edit tags
                across hundreds of files at once
              </li>
              <li>
                ✦ Cadence surfaces tracks with missing or incomplete metadata
                so you can fix problems library-wide
              </li>
            </ul>
          </div>
        </GlassCard>

        {/* Why Metadata Matters */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Why Metadata Matters for DJs
          </h2>
          <p className="text-text-2 leading-relaxed">
            Every time you sort your library by BPM, filter by genre, or search
            for an artist in rekordbox or Serato, you are querying metadata.
            If that metadata is missing, inconsistent, or wrong, the features
            you depend on in the booth stop working reliably. A track with no
            genre tag disappears from genre filters. A track with the wrong BPM
            won&rsquo;t show up when you sort by tempo range. A track with a
            missing key value can&rsquo;t be used for harmonic mixing.
          </p>
          <p className="text-text-2 leading-relaxed">
            Beyond search and sorting, metadata powers smart features in modern
            DJ software. rekordbox&rsquo;s Related Tracks feature uses BPM,
            key, and genre data to suggest compatible tracks. Serato&rsquo;s
            smart crates filter your library based on tag values. If your
            metadata is incomplete, these features return incomplete results —
            or nothing at all.
          </p>
          <p className="text-text-2 leading-relaxed">
            Clean metadata also makes your library portable. When you export
            tracks to a USB stick for a club gig, the metadata travels with the
            files. If your tags are a mess at home, they will be a mess on the
            CDJs too. Investing time in metadata cleanup pays off every time you
            play.
          </p>
        </section>

        {/* Step 1 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 1: Focus on the Tags That Matter
          </h2>
          <p className="text-text-2 leading-relaxed">
            Audio files can contain dozens of ID3 tag fields, but only a handful
            are relevant to DJs. Focus your cleanup effort on these seven tags:
          </p>
          <div className="rounded-lg border border-border-default bg-bg-elevated p-4 text-sm text-text-2">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <strong className="text-text-1">Title</strong> — The track name
                as it appears in your library. Keep it clean and consistent:
                strip extra whitespace, remove file extensions, and standardize
                mix labels (Original Mix, Extended Mix, etc.).
              </div>
              <div>
                <strong className="text-text-1">Artist</strong> — The performer
                or producer. Decide on one format for collaborations and
                features and stick with it across your entire library.
              </div>
              <div>
                <strong className="text-text-1">Album</strong> — Useful for
                grouping EP and compilation tracks. Less critical than other
                fields, but helpful for browsing context.
              </div>
              <div>
                <strong className="text-text-1">Genre</strong> — rekordbox and
                Serato both use this field for filtering. Use broad, consistent
                categories rather than hyper-specific subgenres.
              </div>
              <div>
                <strong className="text-text-1">BPM</strong> — Tempo in beats
                per minute. DJ software analyzes this automatically, but the
                analysis can be wrong — especially for tracks with tempo
                changes, half-time sections, or unusual rhythms.
              </div>
              <div>
                <strong className="text-text-1">Key</strong> — The musical key
                of the track, usually shown in Camelot or Open Key notation.
                Essential for{" "}
                <Link
                  href="/guides/camelot-wheel-explained"
                  className="text-accent-pink hover:underline"
                >
                  harmonic mixing
                </Link>
                . Like BPM, key analysis is automated but imperfect.
              </div>
              <div>
                <strong className="text-text-1">Year</strong> — The release
                year. Helpful for sorting tracks chronologically and building
                era-specific playlists (90s house, 2010s techno, etc.).
              </div>
            </div>
          </div>
          <p className="text-text-2 leading-relaxed">
            Other fields like Comment, Label, Remixer, and Rating can be useful
            for personal organization, but they are secondary. If your Title,
            Artist, Genre, BPM, and Key are clean, your library will function
            well in any DJ software.
          </p>
        </section>

        {/* Step 2 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 2: Fix Common Metadata Problems
          </h2>
          <p className="text-text-2 leading-relaxed">
            Certain metadata issues appear in nearly every DJ library. Knowing
            what to look for makes cleanup faster and more systematic:
          </p>
          <ul className="space-y-3 text-text-2 leading-relaxed list-disc pl-6">
            <li>
              <strong className="text-text-1">Missing genre tags.</strong>{" "}
              Tracks downloaded from Bandcamp, SoundCloud, or shared by other
              DJs frequently have no genre tag at all. This means they
              won&rsquo;t appear in any genre-based filter or smart crate.
              Assign a genre to every track in your library — even a broad one
              like &ldquo;House&rdquo; or &ldquo;Techno&rdquo; is better than
              blank.
            </li>
            <li>
              <strong className="text-text-1">
                Inconsistent artist names.
              </strong>{" "}
              The same collaborating artists tagged as &ldquo;Artist A feat.
              Artist B,&rdquo; &ldquo;Artist A ft. Artist B,&rdquo;
              &ldquo;Artist A featuring Artist B,&rdquo; and &ldquo;Artist A &
              Artist B&rdquo; will appear as four different artists in your
              library. Pick one format and apply it everywhere. Most DJs
              standardize on &ldquo;feat.&rdquo; or use the ampersand format.
            </li>
            <li>
              <strong className="text-text-1">
                Wrong BPM from bad analysis.
              </strong>{" "}
              DJ software BPM analysis sometimes detects half or double the
              actual tempo. A 140 BPM drum &amp; bass track might be analyzed as
              70 BPM. A 86 BPM hip-hop track might register as 172. Check BPM
              values that seem unusually high or low for the genre and correct
              them manually.
            </li>
            <li>
              <strong className="text-text-1">
                Missing or incorrect key data.
              </strong>{" "}
              Key detection is less reliable than BPM detection. If you rely on
              harmonic mixing, cross-reference your software&rsquo;s key
              analysis with a second source like Mixed In Key or Beatport&rsquo;s
              listed key. Tracks with no key data at all should be re-analyzed
              or tagged manually.
            </li>
            <li>
              <strong className="text-text-1">
                Junk data in the title field.
              </strong>{" "}
              Filenames that leak into the title tag — things like
              &ldquo;01_Track_Name_320kbps_PROMO.mp3&rdquo; — clutter your
              library and make searching harder. Strip download-source
              identifiers, bitrate labels, and promotional prefixes from your
              titles.
            </li>
          </ul>
        </section>

        {/* Step 3 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 3: Batch Edit Metadata
          </h2>
          <p className="text-text-2 leading-relaxed">
            Fixing tags one file at a time is tedious. For any cleanup involving
            more than a handful of tracks, use a dedicated tag editor with
            batch editing support. Here are the best options:
          </p>
          <ul className="space-y-3 text-text-2 leading-relaxed list-disc pl-6">
            <li>
              <strong className="text-text-1">Mp3tag (free, Windows).</strong>{" "}
              The gold standard for batch metadata editing. Select hundreds of
              files, edit shared fields in one operation, and use actions to
              automate repetitive changes like case conversion, find-and-replace
              in artist names, or stripping junk from titles. Mp3tag also runs
              on macOS via a native port.
            </li>
            <li>
              <strong className="text-text-1">
                Kid3 (free, cross-platform).
              </strong>{" "}
              An open-source alternative that works on macOS, Windows, and
              Linux. It supports batch editing, tag format conversion (ID3v1 to
              ID3v2), and automatic tag filling from filenames. The interface is
              less polished than Mp3tag, but the functionality is comparable.
            </li>
            <li>
              <strong className="text-text-1">
                rekordbox&rsquo;s built-in tag editor.
              </strong>{" "}
              rekordbox lets you edit some tag fields directly in the
              application. Select multiple tracks, right-click, and choose
              &ldquo;Get Info&rdquo; to edit shared fields. The limitation is
              that rekordbox only writes changes to its own database by
              default — the underlying ID3 tags in the audio file may not be
              updated unless you explicitly export. This means your fixes
              won&rsquo;t follow the files if you move them outside rekordbox.
            </li>
            <li>
              <strong className="text-text-1">
                Serato&rsquo;s tag editor.
              </strong>{" "}
              Serato writes tag changes directly to the audio files, which is
              better for portability. However, its batch editing capabilities
              are more limited. For large-scale cleanup, use an external editor
              and re-import.
            </li>
          </ul>
          <p className="text-text-2 leading-relaxed">
            Whichever tool you use, always edit the ID3 tags in the audio files
            themselves — not just the DJ software&rsquo;s internal database.
            This ensures your metadata stays consistent if you switch software,
            move files, or export to USB.
          </p>
        </section>

        {/* Step 4 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 4: Use Cadence for Library-Wide Cleanup
          </h2>
          <p className="text-text-2 leading-relaxed">
            Manual cleanup with a tag editor works, but it requires you to know
            which tracks have problems in the first place. That is where{" "}
            <Link
              href="/product/health"
              className="text-accent-pink hover:underline"
            >
              Cadence&rsquo;s library health checks
            </Link>{" "}
            come in. Cadence scans your entire rekordbox or Serato library and
            surfaces tracks with missing, incomplete, or inconsistent metadata
            — so you can fix problems you did not even know existed.
          </p>
          <p className="text-text-2 leading-relaxed">
            Cadence cross-references the metadata stored in your audio files
            with the metadata stored in your DJ software&rsquo;s database. This
            catches a common problem: tags that look correct in rekordbox but
            are actually missing from the audio file itself. If you export those
            tracks to a USB or move them to another computer, the metadata
            disappears.
          </p>
          <p className="text-text-2 leading-relaxed">
            The{" "}
            <Link
              href="/product"
              className="text-accent-pink hover:underline"
            >
              Cadence dashboard
            </Link>{" "}
            groups metadata issues by type — missing genres, blank key fields,
            BPM outliers, inconsistent artist formatting — so you can work
            through them systematically rather than hunting through your library
            track by track. Fix the biggest categories first and your library
            quality improves rapidly.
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
                Editing tags only in your DJ software.
              </strong>{" "}
              rekordbox stores metadata changes in its own database, not always
              in the audio file. If you switch software or move files, those
              edits disappear. Always update the actual ID3 tags in the audio
              files.
            </li>
            <li>
              <strong className="text-text-1">
                Over-categorizing genres.
              </strong>{" "}
              Creating 50 micro-genres (&ldquo;Deep Progressive Melodic
              Techno&rdquo;) defeats the purpose of genre tagging. Stick to
              broad categories you will actually filter by in a live setting.
              You can always add detail in the Comment field.
            </li>
            <li>
              <strong className="text-text-1">
                Trusting auto-analyzed BPM and Key blindly.
              </strong>{" "}
              BPM and key analysis algorithms are good but not perfect. Spot
              check tracks with unusual values — a house track at 63 BPM or a
              trance track keyed as 1A should raise a flag for manual review.
            </li>
            <li>
              <strong className="text-text-1">
                Cleaning up once and never again.
              </strong>{" "}
              Metadata cleanup is not a one-time event. Every batch of new
              downloads introduces potential inconsistencies. Build a habit of
              tagging new tracks correctly as they enter your library, rather
              than letting problems accumulate.
            </li>
            <li>
              <strong className="text-text-1">
                Stripping tags by accident.
              </strong>{" "}
              Some audio conversion tools and file managers can strip ID3 tags
              when converting or moving files. Always verify that tags survived
              after any format conversion (WAV to MP3, FLAC to AIFF, etc.).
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
              href="/guides/camelot-wheel-explained"
              className="rounded-lg border border-border-default px-4 py-2 text-sm text-text-2 hover:border-accent-pink hover:text-text-1 transition-colors"
            >
              Camelot Wheel Explained
            </Link>
            <Link
              href="/guides/clean-duplicate-tracks-rekordbox"
              className="rounded-lg border border-border-default px-4 py-2 text-sm text-text-2 hover:border-accent-pink hover:text-text-1 transition-colors"
            >
              Clean Duplicate Tracks in rekordbox
            </Link>
            <Link
              href="/guides/rekordbox-vs-serato-library-management"
              className="rounded-lg border border-border-default px-4 py-2 text-sm text-text-2 hover:border-accent-pink hover:text-text-1 transition-colors"
            >
              rekordbox vs Serato: Library Management
            </Link>
          </div>
        </section>

        {/* CTA */}
        <div className="mt-16 text-center">
          <p className="text-lg font-semibold text-text-1">
            Ready to clean up your library?
          </p>
          <p className="mt-2 text-sm text-text-2">
            Cadence surfaces tracks with missing metadata and helps you fix
            tagging issues across your entire library.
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
