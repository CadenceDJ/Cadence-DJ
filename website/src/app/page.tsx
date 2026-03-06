import { siteConfig, features, faqs } from "@/lib/site-config";
import Button from "@/components/Button";
import GlassCard from "@/components/GlassCard";
import Section from "@/components/Section";
import FAQ from "@/components/FAQ";
import FeatureCard from "@/components/FeatureCard";
import HeroEntrance from "@/components/HeroEntrance";
import AppScreenshot from "@/components/AppScreenshot";
import ScrollReveal from "@/components/ScrollReveal";
import { faqSchema } from "@/lib/schema";

export const metadata = {
  title:
    "Cadence — Your Music Library, Perfected. | DJ Library Management for macOS",
  description: siteConfig.description,
  alternates: {
    canonical: "https://cadencedj.com",
  },
};

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(faqSchema([...faqs])),
        }}
      />

      {/* ───────────────────────────────────────────────────────
          1. Hero
      ──────────────────────────────────────────────────────── */}
      <section className="relative flex min-h-[90vh] flex-col items-center justify-center overflow-hidden px-6 py-32 text-center">
        {/* Decorative background orb — blooms in on load */}
        <div
          aria-hidden="true"
          className="hero-orb pointer-events-none absolute left-1/2 top-1/2 -z-10 h-[600px] w-[600px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-15 blur-[120px]"
          style={{
            background:
              "radial-gradient(circle, #E8A93E, #D85C74, #6656B2)",
          }}
        />

        <HeroEntrance>
          {/* Coming Soon pill */}
          <div className="mb-8 inline-flex items-center gap-3 rounded-full border border-border-glass bg-bg-glass/60 px-1.5 py-1.5 pr-5 backdrop-blur-md">
            <span className="rounded-full bg-gradient-to-r from-accent-orange to-accent-pink px-3 py-1 text-xs font-bold uppercase tracking-wider text-white">
              Coming Soon
            </span>
            <span className="text-sm text-text-2">
              Built by DJs who were tired of the mess
            </span>
          </div>

          <h1 className="text-5xl font-extrabold leading-tight tracking-tight sm:text-6xl lg:text-7xl">
            <span className="block">Your music library,</span>
            <span className="gradient-text block">perfected.</span>
          </h1>

          <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-text-2 sm:text-xl">
            The DJ library manager that actually understands how you work.
            Organize, enrich, and sync your Rekordbox and Serato libraries.
          </p>

          <div className="mt-10 flex flex-col items-center gap-4 sm:flex-row">
            <Button href="/waitlist" variant="primary" size="lg">
              Join the Waitlist
            </Button>
            <Button href="#features" variant="secondary" size="lg">
              See Features
            </Button>
          </div>
        </HeroEntrance>
      </section>

      {/* ───────────────────────────────────────────────────────
          2. Trust Bar
      ──────────────────────────────────────────────────────── */}
      <section className="border-y border-border-glass bg-bg-glass/50 px-6 py-16">
        <ScrollReveal className="mx-auto max-w-4xl text-center">
          <p className="text-lg font-medium text-text-2 sm:text-xl">
            Built for DJs who care about speed and control.
          </p>

          <div className="mt-8 flex flex-col items-center justify-center gap-6 sm:flex-row sm:gap-12">
            {[
              { label: "Rekordbox + Serato" },
              { label: "macOS Native" },
              { label: "Safety First" },
            ].map(({ label }) => (
              <div
                key={label}
                className="flex items-center gap-2 text-sm font-semibold uppercase tracking-widest text-text-3"
              >
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-accent-pink" />
                {label}
              </div>
            ))}
          </div>
        </ScrollReveal>
      </section>

      {/* ───────────────────────────────────────────────────────
          3. Feature Grid
      ──────────────────────────────────────────────────────── */}
      <Section
        id="features"
        eyebrow="Features"
        title="Six tools. Zero risk."
        subtitle="From file consolidation to duplicate cleanup, every action is previewed, backed up, and reversible."
      >
        <ScrollReveal>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((feature) => (
              <FeatureCard
                key={feature.slug}
                icon={feature.icon}
                title={feature.title}
                tagline={feature.tagline}
                description={feature.description}
                slug={feature.slug}
              />
            ))}
          </div>
        </ScrollReveal>
      </Section>

      {/* ───────────────────────────────────────────────────────
          4. Safety Section
      ──────────────────────────────────────────────────────── */}
      <Section
        id="safety"
        eyebrow="Safety First"
        title="Your library. Your rules."
        subtitle="Every destructive action is gated, backed up, and reversible."
      >
        <ScrollReveal>
          <div className="grid gap-6 sm:grid-cols-3">
            {[
              {
                symbol: "\u{1F50D}",
                heading: "Preview Before Acting",
                body: "See exactly what will change before anything is modified. Every bulk action starts with a review screen — no surprises.",
              },
              {
                symbol: "\u{1F4BE}",
                heading: "Automatic Backups",
                body: "Cadence snapshots your library databases before every mutation. Restore with one click if anything feels off.",
              },
              {
                symbol: "\u{1F5D1}\u{FE0F}",
                heading: "Trash, Never Delete",
                body: "Removed files go to your system Trash, not oblivion. You can always recover them from Finder.",
              },
            ].map(({ symbol, heading, body }) => (
              <GlassCard key={heading} hover>
                <div className="flex flex-col gap-4 p-6">
                  <span className="text-3xl" role="img" aria-hidden="true">
                    {symbol}
                  </span>
                  <h3 className="text-lg font-semibold text-text-1">
                    {heading}
                  </h3>
                  <p className="text-sm leading-relaxed text-text-2">{body}</p>
                </div>
              </GlassCard>
            ))}
          </div>
        </ScrollReveal>
      </Section>

      {/* ───────────────────────────────────────────────────────
          5. macOS Native Section
      ──────────────────────────────────────────────────────── */}
      <Section
        id="native"
        eyebrow="Native Experience"
        title="Designed like macOS."
        subtitle="Cadence is a true native app — not an Electron wrapper. Expect instant window management, silky transitions, and a glass UI that feels right at home on your Mac."
      >
        <ScrollReveal>
          <div className="mx-auto max-w-5xl">
            <AppScreenshot
              src="/screenshots/app-health.png"
              alt="Cadence — Library Health Overview showing health score, duplicate count, low quality audio, missing tags, and missing files analysis"
              width={3680}
              height={2224}
              className="ring-1 ring-white/5"
            />
          </div>
        </ScrollReveal>
      </Section>

      {/* ───────────────────────────────────────────────────────
          6. Built by a DJ
      ──────────────────────────────────────────────────────── */}
      <section className="border-y border-border-glass bg-bg-glass/30 px-6 py-24">
        <ScrollReveal className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-widest text-accent-pink">
            The Backstory
          </p>
          <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-text-1 sm:text-4xl">
            Built by a DJ who needed it.
          </h2>
          <p className="mt-6 text-base leading-relaxed text-text-2">
            Too much music scattered across random folders. Unsynced playlists
            between Rekordbox and Serato. Files I never use cluttering everything.
            Existing tools were slow, clunky, and never solved the one thing I
            wanted most — consolidating my entire library into one organized
            folder. So I built Cadence: the tool I wish existed years ago.
          </p>
        </ScrollReveal>
      </section>

      {/* ───────────────────────────────────────────────────────
          7. FAQ Section
      ──────────────────────────────────────────────────────── */}
      <Section
        id="faq"
        title="Questions? Answered."
      >
        <ScrollReveal>
          <FAQ items={faqs} />
        </ScrollReveal>
      </Section>

      {/* ───────────────────────────────────────────────────────
          8. Final CTA
      ──────────────────────────────────────────────────────── */}
      <section className="px-6 py-32 text-center">
        <ScrollReveal>
          <h2 className="gradient-text text-4xl font-extrabold tracking-tight sm:text-5xl">
            Ready to perfect your library?
          </h2>

          <div className="mt-10">
            <Button href="/waitlist" variant="primary" size="lg">
              Join the Waitlist
            </Button>
          </div>

          <p className="mt-5 text-sm text-text-3">
            Free to start. macOS only.
          </p>
        </ScrollReveal>
      </section>
    </>
  );
}
