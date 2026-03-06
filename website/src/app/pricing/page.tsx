import Section from "@/components/Section";
import PricingContent from "@/components/PricingContent";

export const metadata = {
  title: "Pricing — Cadence",
  description:
    "Cadence pricing plans for DJs. Free account to get started. Pro and Max plans for advanced library management.",
  alternates: {
    canonical: "https://cadencedj.com/pricing",
  },
};

export default function PricingPage() {
  return (
    <>
      {/* ───────────────────────────────────────────────────────
          Hero
      ──────────────────────────────────────────────────────── */}
      <Section
        eyebrow="Pricing"
        title="Simple plans for every DJ."
        subtitle="Sign up free. Upgrade when you're ready."
        className="pt-16 pb-2 [&>div]:mb-4"
      />

      {/* ───────────────────────────────────────────────────────
          Tier Cards with Toggle
      ──────────────────────────────────────────────────────── */}
      <PricingContent />

      {/* ───────────────────────────────────────────────────────
          Note
      ──────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-2xl px-6 pb-8 text-center">
        <p className="text-sm leading-relaxed text-[var(--text-3)]">
          All plans require a free account. Includes automatic backups and undo for every action.
        </p>
      </section>
    </>
  );
}
