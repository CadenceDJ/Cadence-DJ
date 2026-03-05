import Button from "@/components/Button";
import GlassCard from "@/components/GlassCard";
import Section from "@/components/Section";

export const metadata = {
  title: "Pricing — Cadence",
  description:
    "Cadence pricing plans for DJs. Free tier for library browsing and health checks. Pro features coming soon.",
  alternates: {
    canonical: "https://cadencedj.com/pricing",
  },
};

const tiers = [
  {
    name: "Free",
    price: "$0",
    highlight: false,
    cta: { label: "Get Started", href: "/waitlist" },
    features: [
      "Single library support",
      "Library browsing & search",
      "Basic health checks",
      "Playlist & crate viewer",
      "Camelot key colors",
    ],
  },
  {
    name: "Pro",
    price: "Coming soon",
    highlight: true,
    cta: { label: "Join Waitlist", href: "/waitlist" },
    features: [
      "Rekordbox + Serato support",
      "Full health check suite",
      "Safe duplicate finder",
      "File consolidation",
      "Bulk metadata cleanup",
      "Automatic backups",
      "1 active Mac per subscription",
      "Priority support",
    ],
  },
  {
    name: "Team",
    price: "Coming soon",
    highlight: false,
    cta: { label: "Contact Us", href: "/waitlist" },
    features: [
      "Everything in Pro",
      "Multi-user access",
      "Shared library management",
      "Admin controls & roles",
      "Team analytics",
      "Dedicated support",
    ],
  },
] as const;

export default function PricingPage() {
  return (
    <>
      {/* ───────────────────────────────────────────────────────
          Hero
      ──────────────────────────────────────────────────────── */}
      <Section
        eyebrow="Pricing"
        title="Simple plans for every DJ."
        subtitle="Early access pricing coming soon."
        className="pt-32 pb-8"
      />

      {/* ───────────────────────────────────────────────────────
          Tier Cards
      ──────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 py-16">
        <div className="grid gap-8 md:grid-cols-3">
          {tiers.map((tier) => (
            <GlassCard
              key={tier.name}
              hover
              gradientBorder={tier.highlight}
              className="flex flex-col justify-between"
            >
              <div>
                {/* Header */}
                <div className="mb-6">
                  <h3 className="text-xl font-bold text-[var(--text-1)]">
                    {tier.name}
                  </h3>
                  <p
                    className={`mt-2 text-3xl font-extrabold tracking-tight ${
                      tier.name === "Free"
                        ? "gradient-text"
                        : "text-[var(--text-3)]"
                    }`}
                  >
                    {tier.price}
                  </p>
                </div>

                {/* Feature list */}
                <ul className="space-y-3">
                  {tier.features.map((feature) => (
                    <li
                      key={feature}
                      className="flex items-start gap-2 text-sm text-[var(--text-2)]"
                    >
                      <span
                        className="mt-0.5 shrink-0 text-accent-pink"
                        aria-hidden="true"
                      >
                        &#10003;
                      </span>
                      {feature}
                    </li>
                  ))}
                </ul>
              </div>

              {/* CTA */}
              <div className="mt-8">
                <Button
                  href={tier.cta.href}
                  variant={tier.highlight ? "primary" : "secondary"}
                  size="md"
                  className="w-full"
                >
                  {tier.cta.label}
                </Button>
              </div>
            </GlassCard>
          ))}
        </div>
      </section>

      {/* ───────────────────────────────────────────────────────
          Licensing Note
      ──────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-2xl px-6 pb-32 text-center space-y-3">
        <p className="text-sm leading-relaxed text-[var(--text-2)]">
          Pro and Team plans include <strong className="text-[var(--text-1)]">1 active Mac per subscription</strong>.
          You can transfer your activation to a different Mac up to 2 times per year.
        </p>
        <p className="text-sm leading-relaxed text-[var(--text-3)]">
          All plans include automatic backups and undo for every action.
        </p>
      </section>
    </>
  );
}
