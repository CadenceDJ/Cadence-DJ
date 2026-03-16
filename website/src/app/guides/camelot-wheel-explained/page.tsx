import Link from "next/link";
import type { Metadata } from "next";
import { siteConfig } from "@/lib/site-config";
import Button from "@/components/Button";
import GlassCard from "@/components/GlassCard";
import { faqSchema } from "@/lib/schema";

export const metadata: Metadata = {
  title: "Camelot Wheel Explained for DJs (With Practical Mixing Tips)",
  description:
    "Understand the Camelot wheel system for harmonic mixing. Learn key notation, compatible keys, energy changes, and how to use Camelot in your DJ sets.",
  alternates: {
    canonical: `${siteConfig.url}/guides/camelot-wheel-explained`,
  },
  openGraph: {
    images: [
      `/api/og?title=${encodeURIComponent("Camelot Wheel Explained for DJs (With Practical Mixing Tips)")}&subtitle=${encodeURIComponent("Understand the Camelot wheel system for harmonic mixing. Learn key notation, compatible keys, energy changes, and how to use Camelot in your DJ sets.")}&type=guide`,
    ],
  },
};

const faqItems = [
  {
    q: "What is the difference between Camelot and Open Key notation?",
    a: "Both systems simplify musical keys into alphanumeric codes. Camelot uses numbers 1-12 with A (minor) or B (major), like 8A or 11B. Open Key uses numbers 1-12 with d (minor) or m (major), like 5d or 8m. They represent the same keys but with different numbering. Most DJ software supports both.",
  },
  {
    q: "Do I need to know music theory to use the Camelot wheel?",
    a: "No. The Camelot wheel is specifically designed to replace music theory knowledge with a simple number-matching system. If you can match numbers, you can mix harmonically. Moving to an adjacent number on the wheel always produces a compatible key change.",
  },
  {
    q: "Does rekordbox use Camelot notation?",
    a: "By default, rekordbox displays keys in classical notation (C major, A minor, etc.). You can switch to Camelot or Open Key notation in Preferences > View > Key Display Format. Serato also supports Camelot notation natively.",
  },
  {
    q: "Can mixing in key make my sets sound too monotone?",
    a: "It can, if you never change keys. The Camelot wheel gives you structured options for key changes that sound musical rather than random. Jumping +7 on the wheel creates an energy boost. Switching between A and B (minor to major) at the same number changes mood without clashing.",
  },
];

export default function CamelotWheelExplained() {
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
                  name: "Camelot Wheel Explained",
                  item: `${siteConfig.url}/guides/camelot-wheel-explained`,
                },
              ],
            },
            {
              "@context": "https://schema.org",
              "@type": "Article",
              headline:
                "Camelot Wheel Explained for DJs (With Practical Mixing Tips)",
              description:
                "Understand the Camelot wheel system for harmonic mixing. Learn key notation, compatible keys, energy changes, and how to use Camelot in your DJ sets.",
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
          <span className="text-text-2">Camelot Wheel Explained</span>
        </nav>

        <h1 className="text-4xl font-extrabold tracking-tight text-text-1 sm:text-5xl">
          Camelot Wheel Explained for DJs (With Practical Mixing Tips)
        </h1>
        <p className="mt-4 text-lg text-text-2">
          The Camelot wheel is a circular diagram that maps all 24 musical keys
          into a simple number-letter system. It was designed to make harmonic
          mixing accessible to DJs without requiring formal music theory. This
          guide explains how it works and how to use it in practice.
        </p>

        <GlassCard className="mt-8">
          <div className="p-2">
            <h2 className="text-lg font-bold text-text-1">Quick Summary</h2>
            <ul className="mt-3 space-y-2 text-sm text-text-2">
              <li>
                ✦ The Camelot wheel assigns each musical key a code from 1A to
                12B
              </li>
              <li>
                ✦ Adjacent numbers on the wheel are harmonically compatible — mix
                within +/-1 for smooth transitions
              </li>
              <li>
                ✦ A = minor keys (darker), B = major keys (brighter) — switch
                between them at the same number for mood changes
              </li>
              <li>
                ✦ Key analysis in rekordbox and Serato is automated, but
                accuracy varies — verify key data for important tracks
              </li>
            </ul>
          </div>
        </GlassCard>

        {/* What Is the Camelot Wheel */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            What Is the Camelot Wheel?
          </h2>
          <p className="text-text-2 leading-relaxed">
            The Camelot wheel is a visual representation of all 24 musical keys
            arranged in a circle. It was created by Mark Davis and popularized
            through the Mixed In Key software. Each key is assigned a number
            (1-12) and a letter (A for minor, B for major). The arrangement
            ensures that adjacent positions on the wheel represent keys that
            sound good together.
          </p>
          <p className="text-text-2 leading-relaxed">
            Think of it as a clock face. 12 positions, each with an inner ring
            (minor/A) and an outer ring (major/B). Moving clockwise or
            counterclockwise by one position always gives you a compatible key.
            Moving between the inner and outer ring at the same position
            (switching between minor and major) also works. That is the entire
            system.
          </p>
        </section>

        {/* Step 1 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 1: Understand the Notation
          </h2>
          <p className="text-text-2 leading-relaxed">
            Each Camelot code consists of a number and a letter. For example,{" "}
            <strong className="text-text-1">8A</strong> is A minor, and{" "}
            <strong className="text-text-1">8B</strong> is C major. The number
            tells you the position on the wheel; the letter tells you the mode
            (minor or major).
          </p>
          <p className="text-text-2 leading-relaxed">
            Here are some common key mappings to help you recognize the system:
          </p>
          <div className="rounded-lg border border-border-default bg-bg-elevated p-4 text-sm text-text-2">
            <div className="grid grid-cols-2 gap-2">
              <span>1A = A-flat minor</span>
              <span>1B = B major</span>
              <span>2A = E-flat minor</span>
              <span>2B = F-sharp major</span>
              <span>3A = B-flat minor</span>
              <span>3B = D-flat major</span>
              <span>4A = F minor</span>
              <span>4B = A-flat major</span>
              <span>5A = C minor</span>
              <span>5B = E-flat major</span>
              <span>6A = G minor</span>
              <span>6B = B-flat major</span>
              <span>7A = D minor</span>
              <span>7B = F major</span>
              <span>8A = A minor</span>
              <span>8B = C major</span>
              <span>9A = E minor</span>
              <span>9B = G major</span>
              <span>10A = B minor</span>
              <span>10B = D major</span>
              <span>11A = F-sharp minor</span>
              <span>11B = A major</span>
              <span>12A = D-flat minor</span>
              <span>12B = E major</span>
            </div>
          </div>
          <p className="text-text-2 leading-relaxed">
            You do not need to memorize these mappings. Your DJ software shows
            the Camelot code directly — you just need to know how to use the
            numbers.
          </p>
        </section>

        {/* Step 2 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 2: Learn the Compatible Transitions
          </h2>
          <p className="text-text-2 leading-relaxed">
            There are four basic harmonic transitions you can make from any
            position on the Camelot wheel. Each produces a different musical
            effect:
          </p>
          <ul className="space-y-3 text-text-2 leading-relaxed list-disc pl-6">
            <li>
              <strong className="text-text-1">Same key (e.g., 8A to 8A):</strong>{" "}
              The safest transition. Both tracks are in the same key, so
              melodies and basslines will never clash. Good for extended blends.
            </li>
            <li>
              <strong className="text-text-1">
                Adjacent number (e.g., 8A to 7A or 9A):
              </strong>{" "}
              One step on the wheel. This is the bread-and-butter harmonic
              transition. It introduces subtle tonal movement while keeping
              everything consonant.
            </li>
            <li>
              <strong className="text-text-1">
                Minor/major switch (e.g., 8A to 8B):
              </strong>{" "}
              Same number, different letter. This changes the mood from darker
              (minor) to brighter (major) or vice versa, without any harmonic
              clash.
            </li>
            <li>
              <strong className="text-text-1">
                Energy boost (e.g., 8A to 3A, a jump of +7):
              </strong>{" "}
              A larger leap on the wheel that creates a noticeable shift in
              energy. Use this deliberately to signal a change in your set.
            </li>
          </ul>
        </section>

        {/* Step 3 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 3: Apply Camelot in Your DJ Sets
          </h2>
          <p className="text-text-2 leading-relaxed">
            In practice, harmonic mixing with Camelot comes down to one habit:
            before loading a new track, check its Camelot code against the
            currently playing track. If the codes are the same or differ by one
            number, the transition will sound harmonically clean.
          </p>
          <p className="text-text-2 leading-relaxed">
            Sort your library by key column before a gig to see natural
            groupings of compatible tracks. Many DJs create dedicated playlists
            or crates for specific key ranges — for example, all tracks in 7A,
            8A, and 9A for a melodic techno set where you want smooth, gradual
            key movement.
          </p>
          <p className="text-text-2 leading-relaxed">
            <Link
              href="/product/health"
              className="text-accent-pink hover:underline"
            >
              Cadence&rsquo;s library health checks
            </Link>{" "}
            can identify tracks with missing or inconsistent key data, and its{" "}
            <Link
              href="/product"
              className="text-accent-pink hover:underline"
            >
              key display
            </Link>{" "}
            shows Camelot notation with color coding that matches the wheel, so
            you can spot compatible tracks at a glance.
          </p>
        </section>

        {/* Step 4 */}
        <section className="mt-12 space-y-6">
          <h2 className="text-2xl font-bold text-text-1">
            Step 4: Know When to Break the Rules
          </h2>
          <p className="text-text-2 leading-relaxed">
            Harmonic mixing is a tool, not a law. There are valid reasons to mix
            tracks in incompatible keys: using EQ to isolate drums during a
            transition (removing tonal elements eliminates key clash), quick
            cuts where both tracks never play melodic content simultaneously, or
            deliberate dissonance for creative effect.
          </p>
          <p className="text-text-2 leading-relaxed">
            The Camelot wheel is most useful during long blends where both
            tracks are playing melodic content at the same time. For quick,
            percussive transitions, key compatibility is less important. Build
            your mixing decisions around the musical context, not rigidly
            following the numbers.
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
                Blindly trusting key analysis.
              </strong>{" "}
              Key detection algorithms in rekordbox and Serato are not 100%
              accurate. For tracks you play frequently, verify the key manually
              or cross-reference with a service like Beatport, which lists the
              key in the track metadata.
            </li>
            <li>
              <strong className="text-text-1">
                Staying in the same key all night.
              </strong>{" "}
              Mixing exclusively in one key can make a set feel flat and
              monotonous. Use adjacent keys to create movement. A set that
              travels around the Camelot wheel sounds more dynamic.
            </li>
            <li>
              <strong className="text-text-1">
                Ignoring BPM compatibility.
              </strong>{" "}
              Key compatibility and BPM compatibility are separate concerns. Two
              tracks can be in the same key but have wildly different tempos.
              Always check both before committing to a transition.
            </li>
            <li>
              <strong className="text-text-1">
                Over-complicating it.
              </strong>{" "}
              You only need to remember: same number, or one number up/down. The
              A/B switch is a bonus. Everything else is advanced and optional.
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
              href="/guides/clean-duplicate-tracks-rekordbox"
              className="rounded-lg border border-border-default px-4 py-2 text-sm text-text-2 hover:border-accent-pink hover:text-text-1 transition-colors"
            >
              Clean Duplicate Tracks in rekordbox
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
            Cadence displays Camelot keys with color coding and surfaces tracks
            with missing key data.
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
