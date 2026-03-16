"use client";

import { useState } from "react";
import GlassCard from "@/components/GlassCard";
import Button from "@/components/Button";
import { pricingPlans } from "@/lib/pricing";

type Interval = "monthly" | "annual";

export default function PricingContent() {
  const [interval, setInterval] = useState<Interval>("annual");

  return (
    <section className="mx-auto max-w-6xl px-6 pt-4 pb-8">
      {/* Interval Toggle */}
      <div className="flex items-center justify-center mb-6">
        <div className="relative inline-flex items-center rounded-xl border border-border-default p-1 bg-bg-elevated">
          {/* Sliding indicator */}
          <span
            className="absolute top-1 bottom-1 rounded-lg bg-bg-hover transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]"
            style={{
              width: "calc(50% - 2px)",
              left: "4px",
              transform: interval === "annual" ? "translateX(100%)" : "translateX(0)",
            }}
          />
          <button
            onClick={() => setInterval("monthly")}
            className={`relative z-10 px-5 py-2 rounded-lg text-sm font-medium transition-colors duration-200 ${
              interval === "monthly"
                ? "text-text-1"
                : "text-text-3 hover:text-text-2"
            }`}
          >
            Monthly
          </button>
          <button
            onClick={() => setInterval("annual")}
            className={`relative z-10 px-5 py-2 rounded-lg text-sm font-medium transition-colors duration-200 flex items-center gap-1.5 ${
              interval === "annual"
                ? "text-text-1"
                : "text-text-3 hover:text-text-2"
            }`}
          >
            Annual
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

          const monthlyEquiv =
            interval === "annual" && isPaid && plan.annual
              ? `$${(parseInt(plan.annual.replace("$", "")) / 12).toFixed(2)}/mo`
              : null;

          const ctaLabel = isFree ? "Request Beta Access" : "Join Waitlist";

          return (
            <div
              key={plan.id}
              className={`h-full ${isPro ? "md:-mt-2 md:mb-2" : ""}`}
            >
              <GlassCard
                hover
                className={`flex flex-col justify-between h-full ${
                  isPro ? "gradient-border" : ""
                }`}
              >
                <div>
                  <div className="mb-5">
                    <div className="flex items-center gap-2">
                      <h3 className="text-xl font-bold text-text-1">
                        {plan.name}
                      </h3>
                      {plan.badge && (
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-accent-pink">
                          {plan.badge}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex items-baseline gap-1">
                      {isPaid && !price ? (
                        <span className="text-lg font-semibold tracking-tight text-text-3">
                          After beta
                        </span>
                      ) : (
                        <>
                          <span className={`text-3xl font-extrabold tracking-tight ${isFree ? "text-accent-pink" : "text-text-1"}`}>
                            {price}
                          </span>
                          <span className="text-sm text-text-3">
                            {period || "\u00A0"}
                          </span>
                        </>
                      )}
                    </div>
                    <p className="mt-1 text-xs font-medium h-4">
                      {monthlyEquiv ? (
                        <span className="text-accent-pink">
                          {monthlyEquiv} billed annually
                        </span>
                      ) : interval === "annual" && !isFree ? (
                        <span className="text-text-3">&nbsp;</span>
                      ) : null}
                    </p>
                  </div>

                  <ul className="space-y-2.5">
                    {plan.features.map((feature) => (
                      <li
                        key={feature}
                        className="flex items-start gap-2 text-sm text-text-2"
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
                    <li className="flex items-start gap-2 text-sm text-text-2">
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

                <div className="mt-6">
                  {isFree ? (
                    <Button
                      href="/signup"
                      variant="secondary"
                      size="md"
                      className="w-full"
                    >
                      {ctaLabel}
                    </Button>
                  ) : isPro ? (
                    <Button
                      href="/waitlist"
                      variant="primary"
                      size="md"
                      className="w-full"
                    >
                      {ctaLabel}
                    </Button>
                  ) : (
                    <Button
                      href="/waitlist"
                      variant="secondary"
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
