import { features } from "@/lib/site-config";
import Button from "@/components/Button";
import Section from "@/components/Section";
import AppScreenshot from "@/components/AppScreenshot";

/** Map feature slugs to available app screenshots */
const featureScreenshots: Record<
  string,
  { src: string; alt: string; width: number; height: number }
> = {
  consolidation: {
    src: "/screenshots/app-consolidator.png",
    alt: "Cadence — File Consolidation view showing files to consolidate with preview",
    width: 3680,
    height: 2224,
  },
  duplicates: {
    src: "/screenshots/app-duplicates.png",
    alt: "Cadence — Duplicate Finder showing grouped duplicate tracks with review options",
    width: 3456,
    height: 2234,
  },
  health: {
    src: "/screenshots/app-health.png",
    alt: "Cadence — Library Health overview showing health score, issues, and diagnostics",
    width: 3680,
    height: 2224,
  },
  "unified-view": {
    src: "/screenshots/app-tracks.png",
    alt: "Cadence — Unified Library View showing tracks from rekordbox and Serato",
    width: 3680,
    height: 2224,
  },
};

export const metadata = {
  title: "Product — Cadence",
  description:
    "Explore Cadence features: unified DJ library view, safe duplicate finder, file consolidation, health checks, metadata cleanup, and playlist management.",
  alternates: {
    canonical: "https://cadencedj.com/product",
  },
};

export default function ProductPage() {
  return (
    <>
      {/* ───────────────────────────────────────────────────────
          Hero
      ──────────────────────────────────────────────────────── */}
      <Section
        eyebrow="Product"
        title="Built for DJs who demand precision."
        subtitle="Cadence brings your rekordbox and Serato libraries into one native macOS app — so you can find problems, fix them safely, and keep your collection in peak shape."
        className="pt-16 pb-2 [&>div]:mb-4"
      />

      {/* ───────────────────────────────────────────────────────
          Feature Deep-Dives
      ──────────────────────────────────────────────────────── */}
      {features.map((feature, i) => {
        const isOdd = i % 2 === 0; // 0-indexed: first item text-left
        return (
          <section
            key={feature.slug}
            id={feature.slug}
            className="mx-auto max-w-6xl px-6 py-20"
          >
            <div
              className={`flex flex-col items-center gap-12 lg:flex-row ${
                isOdd ? "" : "lg:flex-row-reverse"
              }`}
            >
              {/* Text column */}
              <div className="flex-1 space-y-4">
                <p className="gradient-text text-sm font-semibold uppercase tracking-widest">
                  {feature.tagline}
                </p>
                <h2 className="text-3xl font-bold tracking-tight text-[var(--text-1)] sm:text-4xl">
                  {feature.title}
                </h2>
                <p className="max-w-xl text-lg leading-relaxed text-[var(--text-2)]">
                  {feature.description}
                </p>
              </div>

              {/* Screenshot */}
              <div className="w-full flex-1">
                {featureScreenshots[feature.slug] ? (
                  <AppScreenshot
                    {...featureScreenshots[feature.slug]}
                    className="ring-1 ring-white/5"
                  />
                ) : (
                  <div className="glass-panel flex aspect-video items-center justify-center rounded-2xl">
                    <p className="text-xs text-[var(--text-4)]">
                      Screenshot coming soon
                    </p>
                  </div>
                )}
              </div>
            </div>
          </section>
        );
      })}

      {/* ───────────────────────────────────────────────────────
          Final CTA
      ──────────────────────────────────────────────────────── */}
      <section className="px-6 py-32 text-center">
        <h2 className="gradient-text text-4xl font-extrabold tracking-tight sm:text-5xl">
          See it in action.
        </h2>
        <p className="mx-auto mt-4 max-w-lg text-lg text-[var(--text-2)]">
          Join the waitlist and be the first to try Cadence when it launches.
        </p>
        <div className="mt-10">
          <Button href="/waitlist" variant="primary" size="lg">
            Get Early Access
          </Button>
        </div>
      </section>
    </>
  );
}
