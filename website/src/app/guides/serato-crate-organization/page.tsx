import Link from "next/link";
import type { Metadata } from "next";
import { siteConfig } from "@/lib/site-config";
import Button from "@/components/Button";
import GlassCard from "@/components/GlassCard";
import { faqSchema } from "@/lib/schema";

export const metadata: Metadata = {
  title: "Serato Crate Organization: A Workflow That Scales",
  description:
    "Learn how to organize Serato crates for any size collection. Practical workflow tips for DJs who want clean, scalable crate structures.",
  alternates: {
    canonical: `${siteConfig.url}/guides/serato-crate-organization`,
  },
  openGraph: {
    images: [
      `/api/og?title=${encodeURIComponent("Serato Crate Organization: A Workflow That Scales")}&subtitle=${encodeURIComponent("Practical workflow tips for DJs who want clean, scalable crate structures.")}&type=guide`,
    ],
  },
};

const faqItems = [
  {
    q: "What is the difference between crates and smart crates in Serato?",
    a: "Crates are manual collections — you drag tracks into them by hand. Smart crates are rule-based and auto-populate based on metadata criteria (genre, BPM range, key, date added). Smart crates update automatically when new tracks match their rules.",
  },
  {
    q: "Can I nest crates inside other crates in Serato?",
    a: "Yes. Serato supports subcrates, which let you create hierarchical folder-like structures. Drag a crate onto another crate to make it a subcrate. This is the foundation of a scalable organization system.",
  },
  {
    q: "How many tracks should be in a single crate?",
    a: "There is no hard limit, but crates with more than 200-300 tracks become difficult to browse during a live set. If a crate grows beyond that, consider splitting it into subcrates by sub-genre, energy level, or era.",
  },
  {
    q: "Will reorganizing my crates affect my Serato library?",
    a: "Moving tracks between crates does not move the actual files on disk. Crates are just organizational references. Renaming, merging, or restructuring crates is completely safe and non-destructive.",
  },
];

export default function SeratoCrateOrganization() {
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
                  name: "Serato Crate Organization",
                  item: `${siteConfig.url}/guides/serato-crate-organization`,
                },
              ],
            },
            {
              "@context": "https://schema.org",
              "@type": "Article",
              headline:
                "Serato Crate Organization: A Workflow That Scales",
              description:
                "Learn how to organize Serato crates for any size collection. Practical workflow tips for DJs who want clean, scalable crate structures.",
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
          <span className="text-text-2">Serato Crate Organization</span>
        </nav>

        <h1 className="text-4xl font-extrabold tracking-tight text-text-1 sm:text-5xl">
          Serato Crate Organization: A Workflow That Scales
        </h1>
        <p className="mt-4 text-lg text-text-2">
          A well-organized crate structure is the difference between spending 30
          seconds finding the right track and spending 3 minutes scrolling
          through chaos. This guide covers practical crate organization
          strategies for Serato DJ Pro that work whether you have 500 tracks or
          50,000.
        </p>

        <GlassCard className="mt-8">
          <div className="p-2">
            <h2 className="text-lg font-bold text-text-1">Quick Summary</h2>
            <ul className="mt-3 space-y-2 text-sm text-text-2">
              <li>
                ✦ Use a consistent top-level structure: genre, gig type, or
                energy level
              </li>
              <li>
                ✦ Subcrates keep things scalable — avoid flat crate lists with
                dozens of entries
              </li>
              <li>
                ✦ Smart crates handle the sorting; manual crates handle the
                curation
              </li>
              <li>
                ✦ Audit your crates periodically to remove stale or empty ones
              </li>
            </ul>
          </div>
        </GlassCard>

        {/* Why Crate Structure Matters */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Why Crate Structure Matters
          </h2>
          <p className="text-text-2 leading-relaxed">
            Serato&rsquo;s crate system is fundamentally different from
            rekordbox&rsquo;s playlists. Crates are designed to be permanent
            collections — your &ldquo;record bags&rdquo; in software form.
            Unlike playlists, they are not ordered by default, and they are meant
            to be browsed rather than played in sequence. This makes their
            organization more important, not less.
          </p>
          <p className="text-text-2 leading-relaxed">
            A flat list of 40+ crates with names like &ldquo;New
            Tracks,&rdquo; &ldquo;Good Stuff,&rdquo; and &ldquo;Friday
            Gig&rdquo; works for a few months. Then you stop remembering what is
            in each one, and the whole system falls apart. A structured hierarchy
            scales indefinitely.
          </p>
        </section>

        {/* Step 1 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 1: Choose a Top-Level Organization Strategy
          </h2>
          <p className="text-text-2 leading-relaxed">
            Your top-level crates should reflect how you think about music when
            preparing for a set. There are three common approaches, and you
            should pick the one that matches your workflow:
          </p>
          <ul className="space-y-3 text-text-2 leading-relaxed list-disc pl-6">
            <li>
              <strong className="text-text-1">By Genre:</strong> House, Techno,
              Hip-Hop, DnB, etc. Works well for DJs who play within specific
              genres and want quick access to sub-genres.
            </li>
            <li>
              <strong className="text-text-1">By Gig Type:</strong> Club Night,
              Wedding, Corporate, Festival, Warm-Up, Peak Time. Ideal for
              multi-format DJs who need to prepare different sets for different
              events.
            </li>
            <li>
              <strong className="text-text-1">By Energy/Mood:</strong> Chill,
              Build, Peak, Closing. Good for DJs who mix across genres and think
              in terms of energy flow rather than genre boundaries.
            </li>
          </ul>
          <p className="text-text-2 leading-relaxed">
            Whichever approach you choose, keep it consistent. Mixing strategies
            (some crates by genre, some by gig type) creates confusion.
          </p>
        </section>

        {/* Step 2 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 2: Build Subcrate Hierarchies
          </h2>
          <p className="text-text-2 leading-relaxed">
            Subcrates are where the real organization happens. Under each
            top-level crate, create subcrates that narrow the scope. For a
            genre-based system, this might look like:
          </p>
          <div className="rounded-lg border border-border-default bg-bg-elevated p-4 font-mono text-sm text-text-2">
            <p>House/</p>
            <p className="pl-4">Deep House/</p>
            <p className="pl-4">Tech House/</p>
            <p className="pl-4">Afro House/</p>
            <p className="pl-4">Classic House/</p>
            <p>Techno/</p>
            <p className="pl-4">Melodic Techno/</p>
            <p className="pl-4">Hard Techno/</p>
            <p className="pl-4">Minimal/</p>
          </div>
          <p className="text-text-2 leading-relaxed">
            For gig-based organization, subcrates might be by energy level or
            set segment. The key principle is: every crate should contain either
            tracks or subcrates, not a chaotic mix of both with hundreds of
            items.
          </p>
        </section>

        {/* Step 3 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 3: Use Smart Crates for Automated Sorting
          </h2>
          <p className="text-text-2 leading-relaxed">
            Smart crates auto-populate based on metadata rules. They are
            excellent for dynamic collections that stay current without manual
            maintenance. Practical smart crate ideas:
          </p>
          <ul className="space-y-3 text-text-2 leading-relaxed list-disc pl-6">
            <li>
              <strong className="text-text-1">Recently Added (30 days):</strong>{" "}
              Date Added is after [30 days ago]. Keeps your newest acquisitions
              easily accessible.
            </li>
            <li>
              <strong className="text-text-1">High BPM (140+):</strong> BPM is
              greater than 140. Useful for DnB, hard techno, or high-energy
              segments.
            </li>
            <li>
              <strong className="text-text-1">Missing Genre Tag:</strong> Genre
              is empty. Surfaces tracks that need metadata cleanup.
            </li>
            <li>
              <strong className="text-text-1">Key-Matched Sets:</strong>{" "}
              Multiple smart crates filtered by Camelot key ranges for harmonic
              mixing preparation.
            </li>
          </ul>
          <p className="text-text-2 leading-relaxed">
            Smart crates complement manual crates — they handle the sorting
            automatically, so your manual crates can focus on curated, gig-ready
            selections.
          </p>
        </section>

        {/* Step 4 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 4: Audit and Maintain Your Crate Structure
          </h2>
          <p className="text-text-2 leading-relaxed">
            A crate structure only stays useful if you maintain it. Set a
            recurring reminder (monthly or quarterly) to review your crates.
            Delete empty crates. Merge overlapping ones. Move tracks that ended
            up in the wrong place.
          </p>
          <p className="text-text-2 leading-relaxed">
            <Link
              href="/product/health"
              className="text-accent-pink hover:underline"
            >
              Cadence&rsquo;s library health checks
            </Link>{" "}
            can surface empty crates, crates with only 1-2 tracks, and tracks
            that don&rsquo;t appear in any crate at all. This kind of audit is
            tedious to do manually in Serato but straightforward with the right
            tooling.
          </p>
          <p className="text-text-2 leading-relaxed">
            You can also use{" "}
            <Link
              href="/product/serato"
              className="text-accent-pink hover:underline"
            >
              Cadence&rsquo;s Serato integration
            </Link>{" "}
            to browse your entire crate tree, spot structural issues, and keep
            your organization clean as your collection grows.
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
                Too many top-level crates.
              </strong>{" "}
              If you have more than 8-10 crates at the root level, you need
              subcrates. A flat list defeats the purpose of organization.
            </li>
            <li>
              <strong className="text-text-1">
                Using crates as temporary playlists.
              </strong>{" "}
              Crates like &ldquo;Saturday Gig&rdquo; or &ldquo;New
              Downloads&rdquo; become outdated within days. Use a dedicated
              &ldquo;Prep&rdquo; crate for gig preparation and clear it
              afterward.
            </li>
            <li>
              <strong className="text-text-1">
                Ignoring smart crate potential.
              </strong>{" "}
              Many Serato DJs never set up a single smart crate. You are leaving
              free automation on the table.
            </li>
            <li>
              <strong className="text-text-1">
                Never cleaning up.
              </strong>{" "}
              Old, empty, or redundant crates accumulate fast. A quarterly audit
              takes 15 minutes and keeps your library navigable.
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
              href="/guides/best-dj-library-folder-structure"
              className="rounded-lg border border-border-default px-4 py-2 text-sm text-text-2 hover:border-accent-pink hover:text-text-1 transition-colors"
            >
              Best DJ Library Folder Structure
            </Link>
            <Link
              href="/guides/dj-metadata-cleanup"
              className="rounded-lg border border-border-default px-4 py-2 text-sm text-text-2 hover:border-accent-pink hover:text-text-1 transition-colors"
            >
              DJ Metadata Cleanup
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
            Cadence helps you audit crates, find structural issues, and keep
            Serato organized at any scale.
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
