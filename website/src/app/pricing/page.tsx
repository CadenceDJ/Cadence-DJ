import { siteConfig } from "@/lib/site-config";
import Section from "@/components/Section";
import PricingContent from "@/components/PricingContent";

export const metadata = {
  title: "Pricing — Cadence",
  description:
    "Cadence is in beta — all features free for beta users. See what's included and what's coming with Pro and Max plans.",
  alternates: {
    canonical: `${siteConfig.url}/pricing`,
  },
  openGraph: {
    title: "Pricing — Cadence",
    description:
      "Cadence is in beta — all features free for beta users. See what's included and what's coming with Pro and Max plans.",
    url: `${siteConfig.url}/pricing`,
  },
};

export default function PricingPage() {
  return (
    <>
      {/* ───────────────────────────────────────────────────────
          Hero
      ──────────────────────────────────────────────────────── */}
      <Section
        as="h1"
        eyebrow="Beta"
        title="All features included during beta."
        subtitle="Cadence is in invite-only beta. Beta users get the full experience — no restrictions, no credit card."
        className="pt-8 pb-2 [&>div]:mb-4"
      />

      {/* ───────────────────────────────────────────────────────
          Tier Cards with Toggle
      ──────────────────────────────────────────────────────── */}
      <PricingContent />

      {/* ───────────────────────────────────────────────────────
          Note
      ──────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-2xl px-6 pb-12 text-center space-y-3">
        <p className="text-[13px] leading-relaxed text-text-2">
          During beta, all features are unlocked for invited users. Pro and Max plans will be available when Cadence exits beta.
        </p>
        <p className="text-[13px] leading-relaxed text-text-3">
          All plans include automatic backups with iCloud sync, undo for every action, and a free Cadence account.
        </p>
      </section>
    </>
  );
}
