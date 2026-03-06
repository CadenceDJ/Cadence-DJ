import GlassCard from "@/components/GlassCard";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Status — Cadence",
  description: "Cadence system status and service health.",
  alternates: { canonical: "https://cadencedj.com/status" },
};

interface HealthCheck {
  name: string;
  status: "operational" | "degraded" | "down";
  latency?: number;
}

async function getHealth(): Promise<{ checks: HealthCheck[]; timestamp: string }> {
  const checks: HealthCheck[] = [];
  const baseUrl =
    process.env.NEXT_PUBLIC_BASE_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null) ||
    "https://cadencedj.com";

  // Check API
  try {
    const start = Date.now();
    const res = await fetch(`${baseUrl}/api/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    const latency = Date.now() - start;
    checks.push({
      name: "API",
      status: res.ok ? "operational" : "degraded",
      latency,
    });
  } catch {
    checks.push({ name: "API", status: "down" });
  }

  // Check Database
  try {
    const start = Date.now();
    const res = await fetch(`${baseUrl}/api/health/db`, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    const latency = Date.now() - start;
    checks.push({
      name: "Database",
      status: res.ok ? "operational" : "degraded",
      latency,
    });
  } catch {
    checks.push({ name: "Database", status: "down" });
  }

  // Check Auth
  try {
    const start = Date.now();
    const res = await fetch(`${baseUrl}/api/auth/session`, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    const latency = Date.now() - start;
    checks.push({
      name: "Authentication",
      status: res.ok ? "operational" : "degraded",
      latency,
    });
  } catch {
    checks.push({ name: "Authentication", status: "down" });
  }

  return {
    checks,
    timestamp: new Date().toISOString(),
  };
}

const statusColors = {
  operational: "bg-accent-green",
  degraded: "bg-accent-orange",
  down: "bg-accent-red",
};

const statusLabels = {
  operational: "Operational",
  degraded: "Degraded",
  down: "Down",
};

export default async function StatusPage() {
  const { checks, timestamp } = await getHealth();
  const allOperational = checks.every((c) => c.status === "operational");

  return (
    <div className="mx-auto max-w-2xl px-6 pt-16 pb-24">
      <div className="space-y-8">
        <div className="text-center">
          <h1 className="text-3xl font-bold tracking-tight">System Status</h1>
          <p className="mt-2 text-sm text-text-3">
            Last checked: {new Date(timestamp).toLocaleString()}
          </p>
        </div>

        {/* Overall status */}
        <GlassCard className="text-center">
          <div className="flex items-center justify-center gap-3">
            <span
              className={`h-3 w-3 rounded-full ${
                allOperational ? "bg-accent-green" : "bg-accent-orange"
              }`}
            />
            <span className="text-lg font-semibold text-text-1">
              {allOperational
                ? "All Systems Operational"
                : "Some Systems Experiencing Issues"}
            </span>
          </div>
        </GlassCard>

        {/* Individual services */}
        <GlassCard>
          <h2 className="text-lg font-semibold mb-4">Services</h2>
          <div className="divide-y divide-border-glass">
            {checks.map((check) => (
              <div
                key={check.name}
                className="flex items-center justify-between py-3"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${statusColors[check.status]}`}
                  />
                  <span className="text-sm font-medium text-text-1">
                    {check.name}
                  </span>
                </div>
                <div className="flex items-center gap-4">
                  {check.latency != null && (
                    <span className="text-xs text-text-3">
                      {check.latency}ms
                    </span>
                  )}
                  <span
                    className={`text-xs font-medium ${
                      check.status === "operational"
                        ? "text-accent-green"
                        : check.status === "degraded"
                          ? "text-accent-orange"
                          : "text-accent-red"
                    }`}
                  >
                    {statusLabels[check.status]}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </GlassCard>

        <p className="text-center text-xs text-text-3">
          For urgent issues, email{" "}
          <a
            href="mailto:support@cadencedj.com"
            className="text-accent-pink hover:text-accent-orange"
          >
            support@cadencedj.com
          </a>
        </p>
      </div>
    </div>
  );
}
