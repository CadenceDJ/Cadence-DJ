import { siteConfig, howItWorksSteps } from "@/lib/site-config";
import Button from "@/components/Button";
import GlassCard from "@/components/GlassCard";
import Section from "@/components/Section";

export const metadata = {
  title: "How It Works — Cadence",
  description:
    "Learn how Cadence helps you manage your DJ library in 5 simple steps: connect, analyze, review, apply, and maintain.",
  alternates: {
    canonical: `${siteConfig.url}/how-it-works`,
  },
  openGraph: {
    title: "How It Works — Cadence",
    description:
      "Learn how Cadence helps you manage your DJ library in 5 simple steps: connect, analyze, review, apply, and maintain.",
    url: `${siteConfig.url}/how-it-works`,
  },
};

export default function HowItWorksPage() {
  return (
    <>
      {/* ───────────────────────────────────────────────────────
          Hero
      ──────────────────────────────────────────────────────── */}
      <Section
        as="h1"
        eyebrow="How It Works"
        title="Five steps to a cleaner library."
        className="pt-8 pb-2 [&>div]:mb-4"
      />

      {/* ───────────────────────────────────────────────────────
          Steps
      ──────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-3xl px-6 py-16">
        <ol className="relative space-y-6">
          {/* Connecting line */}
          <div className="absolute left-[31px] top-6 bottom-6 w-px bg-gradient-to-b from-[#E8A93E] via-[#D85C74] to-[#6656B2] opacity-20" aria-hidden="true" />

          {howItWorksSteps.map((step, i) => {
            const colors = ["#E8A93E", "#D85C74", "#C47AAC", "#6656B2", "#D85C74"];
            const color = colors[i % colors.length];
            return (
              <li
                key={step.step}
                className="relative flex items-start gap-5 rounded-xl border border-border-default bg-bg-elevated p-6 transition-all duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-border-hover hover:bg-bg-hover"
                style={{ borderLeftWidth: 2, borderLeftColor: color }}
              >
                <span
                  className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-lg font-extrabold"
                  style={{ backgroundColor: `${color}18`, color }}
                >
                  {step.step}
                </span>
                <div>
                  <h3 className="text-[15px] font-bold text-text-1">
                    {step.title}
                  </h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-text-2">
                    {step.description}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      {/* ───────────────────────────────────────────────────────
          Read-Only Callout
      ──────────────────────────────────────────────────────── */}
      <Section className="py-16">
        <GlassCard className="mx-auto max-w-2xl text-center">
          <div className="space-y-4 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-accent-pink">
              Safety Promise
            </p>
            <h3 className="text-2xl font-bold text-text-1">
              Read-only by default.
            </h3>
            <p className="text-text-2 leading-relaxed">
              Cadence never modifies your library unless you explicitly confirm.
              Every change is previewed first, backed up automatically, and fully
              reversible. Files go to Trash — never permanently deleted.
            </p>
          </div>
        </GlassCard>
      </Section>

      {/* ───────────────────────────────────────────────────────
          CTA
      ──────────────────────────────────────────────────────── */}
      <section className="relative px-6 py-24 text-center overflow-hidden">
        <div className="cta-glow" aria-hidden="true" />
        <h2 className="relative gradient-text text-3xl font-extrabold tracking-tight sm:text-4xl">
          Ready to start?
        </h2>
        <p className="relative mx-auto mt-4 max-w-lg text-[15px] text-text-2">
          Cadence is in invite-only beta. Request access and see the difference a clean library makes.
        </p>
        <div className="relative mt-8">
          <Button href="/signup" variant="primary" size="lg">
            Request Beta Access
          </Button>
        </div>
      </section>
    </>
  );
}
