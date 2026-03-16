import { siteConfig, features } from "@/lib/site-config";
import Button from "@/components/Button";
import Section from "@/components/Section";
import AppScreenshot from "@/components/AppScreenshot";
import MacBookFrame from "@/components/MacBookFrame";
import ScrollReveal from "@/components/ScrollReveal";

/** Map feature slugs to available app screenshots */
const featureScreenshots: Record<
  string,
  { src: string; alt: string; width: number; height: number }
> = {
  consolidation: {
    src: "/screenshots/app-consolidator.png",
    alt: "Cadence — File Consolidation view showing files to consolidate with preview",
    width: 2312,
    height: 1412,
  },
  duplicates: {
    src: "/screenshots/app-duplicates.png",
    alt: "Cadence — Duplicate Finder showing grouped duplicate tracks with review options",
    width: 2312,
    height: 1412,
  },
  health: {
    src: "/screenshots/app-health.png",
    alt: "Cadence — Library Health overview showing health score, issues, and diagnostics",
    width: 2312,
    height: 1412,
  },
  "unified-view": {
    src: "/screenshots/app-tracks.png",
    alt: "Cadence — Unified Library View showing tracks from rekordbox and Serato",
    width: 2312,
    height: 1412,
  },
  "missing-files": {
    src: "/screenshots/app-missing-files.png",
    alt: "Cadence — Missing File Recovery showing broken links found across your library",
    width: 2672,
    height: 1431,
  },
  metadata: {
    src: "/screenshots/app-missing-tags.png",
    alt: "Cadence — Batch Metadata Editor showing tracks with missing or incomplete tags",
    width: 2312,
    height: 1412,
  },
};

export const metadata = {
  title: "Product — Cadence",
  description:
    "Explore Cadence features: unified DJ library view, safe duplicate finder, file consolidation, health checks, metadata cleanup, and playlist management.",
  alternates: {
    canonical: `${siteConfig.url}/product`,
  },
  openGraph: {
    title: "Product — Cadence",
    description:
      "Explore Cadence features: unified DJ library view, safe duplicate finder, file consolidation, health checks, metadata cleanup, and playlist management.",
    url: `${siteConfig.url}/product`,
  },
};

export default function ProductPage() {
  return (
    <>
      {/* ───────────────────────────────────────────────────────
          Hero
      ──────────────────────────────────────────────────────── */}
      <Section
        as="h1"
        eyebrow="Product"
        title="Built for DJs who demand precision."
        subtitle="Cadence brings your rekordbox and Serato libraries into one native macOS app — so you can find problems, fix them safely, and keep your collection in peak shape."
        className="pt-8 pb-2 [&>div]:mb-4"
      />

      {/* ───────────────────────────────────────────────────────
          Hero Screenshot
      ──────────────────────────────────────────────────────── */}
      <section className="px-6 pb-16">
        <ScrollReveal>
          <MacBookFrame className="mx-auto max-w-5xl">
            <AppScreenshot
              src="/screenshots/app-health.png"
              alt="Cadence — Library Health Overview showing your collection's health score and diagnostics"
              width={2312}
              height={1412}
              priority
              className="ring-1 ring-border-default"
            />
          </MacBookFrame>
        </ScrollReveal>
      </section>

      {/* ───────────────────────────────────────────────────────
          Feature Deep-Dives
      ──────────────────────────────────────────────────────── */}
      {features.map((feature, i) => {
        const isOdd = i % 2 === 0;
        const colors = ["#E8A93E", "#D85C74", "#C47AAC", "#6656B2"];
        const color = colors[i % colors.length];
        return (
          <section
            key={feature.slug}
            id={feature.slug}
            className={`mx-auto max-w-6xl px-6 py-20 ${i % 2 === 0 ? "section-glow-rose" : "section-glow-indigo"}`}
          >
            <div
              className={`flex flex-col items-center gap-12 lg:flex-row ${
                isOdd ? "" : "lg:flex-row-reverse"
              }`}
            >
              {/* Text column */}
              <div className="flex-1 space-y-4">
                <p
                  className="text-sm font-semibold uppercase tracking-widest"
                  style={{ color }}
                >
                  {feature.tagline}
                </p>
                <h2 className="text-3xl font-bold tracking-tight text-text-1 sm:text-4xl">
                  {feature.title}
                </h2>
                <p className="max-w-xl text-lg leading-relaxed text-text-2">
                  {feature.description}
                </p>
              </div>

              {/* Screenshot */}
              <div className="w-full flex-1">
                <AppScreenshot
                    {...featureScreenshots[feature.slug]}
                    className="ring-1 ring-border-default"
                  />
              </div>
            </div>
          </section>
        );
      })}

      {/* ───────────────────────────────────────────────────────
          Final CTA
      ──────────────────────────────────────────────────────── */}
      <section className="relative px-6 py-20 text-center overflow-hidden">
        <div className="cta-glow" aria-hidden="true" />
        <h2 className="relative gradient-text text-4xl font-extrabold tracking-tight sm:text-5xl">
          See it in action.
        </h2>
        <p className="relative mx-auto mt-4 max-w-lg text-lg text-text-2">
          Cadence is in invite-only beta. Request access and start organizing your library.
        </p>
        <div className="relative mt-10">
          <Button href="/signup" variant="primary" size="lg">
            Request Beta Access
          </Button>
        </div>
      </section>
    </>
  );
}
