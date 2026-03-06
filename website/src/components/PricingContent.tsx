"use client";

import { useState } from "react";
import GlassCard from "@/components/GlassCard";
import Button from "@/components/Button";
import CheckoutButton from "@/components/CheckoutButton";
import { pricingPlans } from "@/lib/pricing";

type Interval = "monthly" | "annual";

export default function PricingContent() {
  const [interval, setInterval] = useState<Interval>("annual");

  return (
    <section className="mx-auto max-w-6xl px-6 pb-16">
      {/* Interval Toggle */}
      <div className="flex items-center justify-center mb-6">
        <div className="inline-flex items-center rounded-full border border-[var(--border-glass)] p-1 bg-[var(--bg-glass)]">
          <button
            onClick={() => setInterval("monthly")}
            className={`px-5 py-2 rounded-full text-sm font-medium transition-all ${
              interval === "monthly"
                ? "bg-white/10 text-[var(--text-1)] shadow-sm"
                : "text-[var(--text-3)] hover:text-[var(--text-2)]"
            }`}
          >
            Monthly
          </button>
          <button
            onClick={() => setInterval("annual")}
            className={`px-5 py-2 rounded-full text-sm font-medium transition-all flex items-center gap-1.5 ${
              interval === "annual"
                ? "bg-white/10 text-[var(--text-1)] shadow-sm"
                : "text-[var(--text-3)] hover:text-[var(--text-2)]"
            }`}
          >
            Annual
            <span className="text-[10px] font-semibold text-accent-pink">
              Save up to 29%
            </span>
          </button>
        </div>
      </div>

      {/* Tier Cards */}
      <div className="grid gap-8 md:grid-cols-3">
        {pricingPlans.map((plan) => {
          const price = interval === "annual" ? plan.annual : plan.monthly;
          const period = plan.period[interval];
          const isPaid = plan.id !== "free";
          const isHighlighted = plan.id === "pro";

          return (
            <GlassCard
              key={plan.id}
              hover
              gradientBorder={isHighlighted}
              className="flex flex-col justify-between"
            >
              <div>
                {/* Header */}
                <div className="mb-6">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xl font-bold text-[var(--text-1)]">
                      {plan.name}
                    </h3>
                    {isHighlighted && (
                      <span className="text-[10px] font-semibold uppercase tracking-wide bg-gradient-to-r from-accent-orange to-accent-pink bg-clip-text text-transparent">
                        Popular
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex items-baseline gap-1">
                    <span
                      className={`text-3xl font-extrabold tracking-tight ${
                        isPaid ? "text-[var(--text-1)]" : "gradient-text"
                      }`}
                    >
                      {price}
                    </span>
                    {period && (
                      <span className="text-sm text-[var(--text-3)]">
                        {period}
                      </span>
                    )}
                  </div>
                  {interval === "annual" && plan.savings && (
                    <p className="mt-1 text-xs text-accent-pink font-medium">
                      Save {plan.savings}
                    </p>
                  )}
                </div>

                {/* Feature list */}
                <ul className="space-y-3">
                  {plan.features.map((feature) => (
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
                  {/* Device info */}
                  <li className="flex items-start gap-2 text-sm text-[var(--text-2)]">
                    <span
                      className="mt-0.5 shrink-0 text-accent-pink"
                      aria-hidden="true"
                    >
                      &#10003;
                    </span>
                    {plan.devices}
                  </li>
                </ul>
              </div>

              {/* CTA */}
              <div className="mt-8">
                {isPaid ? (
                  <CheckoutButton
                    plan={plan.id}
                    interval={interval}
                    variant="primary"
                    className="w-full"
                  >
                    Subscribe
                  </CheckoutButton>
                ) : (
                  <Button
                    href="/signup"
                    variant="primary"
                    size="md"
                    className="w-full"
                  >
                    Get Started
                  </Button>
                )}
              </div>
            </GlassCard>
          );
        })}
      </div>
    </section>
  );
}
