import { howItWorksSteps } from "@/lib/site-config";
import Button from "@/components/Button";
import GlassCard from "@/components/GlassCard";
import Section from "@/components/Section";

export const metadata = {
  title: "How It Works — Cadence",
  description:
    "Learn how Cadence helps you manage your DJ library in 5 simple steps: connect, analyze, review, apply, and maintain.",
  alternates: {
    canonical: "https://cadencedj.com/how-it-works",
  },
};

export default function HowItWorksPage() {
  return (
    <>
      {/* ───────────────────────────────────────────────────────
          Hero
      ──────────────────────────────────────────────────────── */}
      <Section
        eyebrow="How It Works"
        title="Five steps to a cleaner library."
        className="pt-16 pb-2 [&>div]:mb-4"
      />

      {/* ───────────────────────────────────────────────────────
          Steps
      ──────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-3xl px-6 py-16">
        <ol className="space-y-14">
          {howItWorksSteps.map((step) => (
            <li key={step.step} className="text-center">
              {/* Step number */}
              <span className="gradient-text text-5xl font-extrabold leading-none">
                {step.step}
              </span>

              {/* Content */}
              <h3 className="mt-4 text-xl font-bold text-[var(--text-1)]">
                {step.title}
              </h3>
              <p className="mx-auto mt-2 max-w-lg text-[var(--text-2)] leading-relaxed">
                {step.description}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {/* ───────────────────────────────────────────────────────
          Read-Only Callout
      ──────────────────────────────────────────────────────── */}
      <Section className="py-16">
        <GlassCard className="mx-auto max-w-2xl text-center" gradientBorder>
          <div className="space-y-4 p-4">
            <p className="text-xs font-semibold uppercase tracking-widest text-accent-pink">
              Safety Promise
            </p>
            <h3 className="text-2xl font-bold text-[var(--text-1)]">
              Read-only by default.
            </h3>
            <p className="text-[var(--text-2)] leading-relaxed">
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
      <section className="px-6 py-32 text-center">
        <h2 className="gradient-text text-4xl font-extrabold tracking-tight sm:text-5xl">
          Ready to start?
        </h2>
        <p className="mx-auto mt-4 max-w-lg text-lg text-[var(--text-2)]">
          Join the waitlist and be among the first DJs to try Cadence.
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
