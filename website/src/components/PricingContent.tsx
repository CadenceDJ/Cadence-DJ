"use client";

import { useState } from "react";
import GlassCard from "@/components/GlassCard";
import Button from "@/components/Button";
import { pricingPlans } from "@/lib/pricing";

type Interval = "monthly" | "annual";

export default function PricingContent() {
  const [interval, setInterval] = useState<Interval>("annual");

  return (
    <section className="mx-auto max-w-6xl px-6 pb-8">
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
      <div className="grid gap-6 md:grid-cols-3 items-stretch">
        {pricingPlans.map((plan) => {
          const price = interval === "annual" ? plan.annual : plan.monthly;
          const period = plan.period[interval];
          const isFree = plan.id === "free";
          const isPaid = !isFree;
          const isPro = plan.id === "pro";
          const isMax = plan.id === "max";

          // Monthly equivalent for annual pricing
          const monthlyEquiv =
            interval === "annual" && isPaid
              ? `$${(parseInt(plan.annual.replace("$", "")) / 12).toFixed(2)}/mo`
              : null;

          const ctaLabel = isFree
            ? "Get Started"
            : "Coming Soon";

          return (
            <div
              key={plan.id}
              className={`h-full ${isPro ? "md:-mt-2 md:mb-2" : ""}`}
            >
              <GlassCard
                hover={!isFree}
                gradientBorder={isPro || isMax}
                className={`flex flex-col justify-between h-full ${
                  isFree ? "opacity-70" : ""
                } ${isPro ? "ring-1 ring-accent-pink/20" : ""}`}
              >
                <div>
                  {/* Header */}
                  <div className="mb-5">
                    <div className="flex items-center gap-2">
                      <h3
                        className={`text-xl font-bold ${
                          isFree
                            ? "text-[var(--text-3)]"
                            : "text-[var(--text-1)]"
                        }`}
                      >
                        {plan.name}
                      </h3>
                      {plan.badge && (
                        <span className="text-[10px] font-semibold uppercase tracking-wide bg-gradient-to-r from-accent-orange to-accent-pink bg-clip-text text-transparent">
                          {plan.badge}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex items-baseline gap-1">
                      <span
                        className={`text-3xl font-extrabold tracking-tight ${
                          isFree
                            ? "text-[var(--text-3)]"
                            : "text-[var(--text-1)]"
                        }`}
                      >
                        {price}
                      </span>
                      <span className="text-sm text-[var(--text-3)]">
                        {period || "\u00A0"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-medium h-4">
                      {monthlyEquiv ? (
                        <span className="text-accent-pink">
                          {monthlyEquiv} billed annually
                        </span>
                      ) : interval === "annual" && !isFree ? (
                        <span className="text-[var(--text-3)]">&nbsp;</span>
                      ) : null}
                    </p>
                  </div>

                  {/* Feature list */}
                  <ul className="space-y-2.5">
                    {plan.features.map((feature) => (
                      <li
                        key={feature}
                        className={`flex items-start gap-2 text-sm ${
                          isFree
                            ? "text-[var(--text-3)]"
                            : "text-[var(--text-2)]"
                        }`}
                      >
                        <span
                          className={`mt-0.5 shrink-0 ${
                            isFree
                              ? "text-[var(--text-3)]"
                              : "text-accent-pink"
                          }`}
                          aria-hidden="true"
                        >
                          &#10003;
                        </span>
                        {feature}
                      </li>
                    ))}
                    <li
                      className={`flex items-start gap-2 text-sm ${
                        isFree
                          ? "text-[var(--text-3)]"
                          : "text-[var(--text-2)]"
                      }`}
                    >
                      <span
                        className={`mt-0.5 shrink-0 ${
                          isFree
                            ? "text-[var(--text-3)]"
                            : "text-accent-pink"
                        }`}
                        aria-hidden="true"
                      >
                        &#10003;
                      </span>
                      {plan.devices}
                    </li>
                  </ul>
                </div>

                {/* CTA */}
                <div className="mt-6">
                  {isPaid ? (
                    <span
                      className="
                        flex w-full items-center justify-center rounded-full
                        border border-[var(--border-glass)] bg-[var(--bg-glass)]
                        px-5 py-2.5 text-sm font-semibold text-[var(--text-3)]
                        cursor-default select-none
                      "
                    >
                      {ctaLabel}
                    </span>
                  ) : (
                    <Button
                      href="/signup"
                      variant="ghost"
                      size="md"
                      className="w-full"
                    >
                      {ctaLabel}
                    </Button>
                  )}
                </div>
              </GlassCard>
            </div>
          );
        })}
      </div>
    </section>
  );
}
