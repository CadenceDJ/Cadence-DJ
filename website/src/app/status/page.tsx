import { siteConfig } from "@/lib/site-config";
import { CONTACT_EMAIL } from "@/lib/schema";
import Section from "@/components/Section";
import GlassCard from "@/components/GlassCard";
import LocalTime from "./LocalTime";
import StatusRefresh from "./StatusRefresh";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Status — Cadence",
  description: "Cadence system status and service health.",
  alternates: { canonical: `${siteConfig.url}/status` },
};

interface HealthCheck {
  name: string;
  description: string;
  status: "operational" | "degraded" | "down";
  latency?: number;
}

async function getHealth(): Promise<{ checks: HealthCheck[]; timestamp: string }> {
  const checks: HealthCheck[] = [];
  const baseUrl =
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null) ||
    siteConfig.url;

  // Helper: any response means the service is reachable.
  // 5xx = degraded, network error / timeout = down, everything else = operational.
  function classify(status: number): HealthCheck["status"] {
    if (status >= 500) return "degraded";
    return "operational";
  }

  const endpoints: { name: string; description: string; path: string }[] = [
    { name: "API", description: "Core API and website endpoints", path: "/api/health" },
    { name: "Database", description: "User accounts, licenses, and app data", path: "/api/health/db" },
    { name: "Authentication", description: "Login, signup, and session management", path: "/api/auth/providers" },
    { name: "License Verification", description: "Plan entitlements and device activation", path: "/api/entitlements" },
  ];

  await Promise.all(
    endpoints.map(async (ep) => {
      try {
        const start = Date.now();
        const res = await fetch(`${baseUrl}${ep.path}`, {
          cache: "no-store",
          signal: AbortSignal.timeout(5000),
        });
        const latency = Date.now() - start;
        checks.push({ name: ep.name, description: ep.description, status: classify(res.status), latency });
      } catch {
        checks.push({ name: ep.name, description: ep.description, status: "down" });
      }
    })
  );

  return {
    checks,
    timestamp: new Date().toISOString(),
  };
}

const statusDotClass = {
  operational: "bg-accent-green shadow-[0_0_8px_rgba(40,200,64,0.5)]",
  degraded: "bg-accent-orange shadow-[0_0_8px_rgba(232,169,62,0.5)]",
  down: "bg-accent-red shadow-[0_0_8px_rgba(239,68,68,0.5)]",
};

const statusTextClass = {
  operational: "text-accent-green",
  degraded: "text-accent-orange",
  down: "text-accent-red",
};

const statusLabels = {
  operational: "Operational",
  degraded: "Degraded",
  down: "Down",
};

export default async function StatusPage() {
  const { checks, timestamp } = await getHealth();
  const allOperational = checks.every((c) => c.status === "operational");
  const anyDown = checks.some((c) => c.status === "down");

  const overallStatus = allOperational
    ? "operational"
    : anyDown
      ? "down"
      : "degraded";

  const overallLabel = allOperational
    ? "All Systems Operational"
    : anyDown
      ? "Service Disruption Detected"
      : "Some Systems Experiencing Issues";


  return (
    <>
      <Section
        as="h1"
        eyebrow="System Status"
        title="Cadence Status"
        subtitle="Real-time operational status for all Cadence services."
        className="pt-8 pb-2 [&>div]:mb-4"
      />

      <div className="mx-auto max-w-lg px-6 pb-24">
        <div className="space-y-6">

          {/* ── Status Card ─────────────────────────── */}
          <GlassCard gradientBorder={!allOperational} className="!p-0 overflow-hidden">
            {/* Banner */}
            <div className="flex items-center gap-4 px-6 py-5">
              <span
                className={`h-3.5 w-3.5 shrink-0 rounded-full animate-pulse ${statusDotClass[overallStatus]}`}
              />
              <div className="flex-1">
                <p className="text-lg font-bold text-text-1">
                  {overallLabel}
                </p>
                <LocalTime iso={timestamp} />
              </div>
            </div>

            {/* Services */}
            <div className="border-t border-border-default px-6 py-3">
              <h2 className="text-xs font-semibold uppercase tracking-widest text-text-3">
                Services
              </h2>
            </div>
            {checks.map((check, i) => (
              <div
                key={check.name}
                className={`flex items-center justify-between px-6 py-4 ${
                  i < checks.length - 1 ? "border-b border-border-default/50" : ""
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${statusDotClass[check.status]}`}
                  />
                  <div>
                    <p className="text-sm font-medium text-text-1">
                      {check.name}
                    </p>
                    <p className="text-xs text-text-3 mt-0.5">
                      {check.description}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  {check.latency != null && (
                    <span className="text-xs tabular-nums text-text-3">
                      {check.latency}ms
                    </span>
                  )}
                  <span
                    className={`text-xs font-semibold ${statusTextClass[check.status]}`}
                  >
                    {statusLabels[check.status]}
                  </span>
                </div>
              </div>
            ))}
          </GlassCard>

          <StatusRefresh />

          {/* ── Support Contact ───────────────────────── */}
          <p className="text-center text-sm text-text-3 pt-4">
            Experiencing issues? Contact{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="font-medium text-text-2 underline underline-offset-2 transition-colors hover:text-text-1"
            >
              {CONTACT_EMAIL}
            </a>
          </p>
        </div>
      </div>
    </>
  );
}
