import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/nextauth";
import { getEntitlements } from "@/lib/licensing/seats";
import { siteConfig } from "@/lib/site-config";
import { CONTACT_EMAIL } from "@/lib/schema";
import Section from "@/components/Section";
import DownloadCTA from "@/components/DownloadCTA";

export const metadata = {
  title: "Download Cadence Beta — macOS DJ Library Manager",
  description:
    "Download the Cadence beta for macOS. Organize, analyze, and maintain your rekordbox and Serato libraries.",
  robots: "noindex, nofollow",
  alternates: { canonical: `${siteConfig.url}/download` },
};

const requirements = [
  { label: "Platform", value: "macOS 13 (Ventura) or later" },
  { label: "Chip", value: "Apple Silicon or Intel" },
  { label: "Storage", value: "~150 MB" },
  { label: "Account", value: "Free Cadence account (sign in on first launch)" },
];

export default async function DownloadPage() {
  // Auth check (proxy.ts redirects unauthenticated users, this is a fallback)
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/download");
  }

  // Check entitlements — only users with an active subscription can download
  const entitlements = await getEntitlements(session.user.id);
  const hasAccess = !!entitlements.subscription;

  if (!hasAccess) {
    return (
      <div className="min-h-screen">
        <Section className="!pt-8">
          <div className="mx-auto max-w-xl text-center">
            {/* Beta badge */}
            <span className="mb-6 inline-flex items-center gap-1.5 rounded-full border border-accent-pink/20 bg-accent-pink/5 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-accent-pink">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-accent-pink animate-pulse" />
              Invite-Only Beta
            </span>

            <h1 className="mt-6 text-4xl font-bold tracking-tight text-text-1 sm:text-5xl">
              You&apos;re on the list
            </h1>
            <p className="mt-4 text-lg leading-relaxed text-text-2">
              Cadence is currently in invite-only beta. We&apos;ll send you an
              email with download access when your spot opens up.
            </p>

            <div className="mt-10 rounded-2xl border border-border-default bg-[var(--bg-elevated)] p-6 space-y-2">
              <p className="text-sm text-text-2">
                Already received an invite but can&apos;t see the download?{" "}
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="text-accent-pink hover:underline"
                >
                  Email us
                </a>{" "}
                and we&apos;ll sort it out.
              </p>
              <p className="text-xs text-text-3">
                You&apos;ll receive an email at your registered address when your access is activated.
              </p>
            </div>
          </div>
        </Section>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Section className="!pt-8">
        <div className="mx-auto max-w-xl text-center">
          {/* Beta badge */}
          <span className="mb-6 inline-flex items-center gap-1.5 rounded-full border border-accent-pink/20 bg-accent-pink/5 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-accent-pink">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-accent-pink animate-pulse" />
            Invite-Only Beta
          </span>

          <h1 className="mt-6 text-4xl font-bold tracking-tight text-text-1 sm:text-5xl">
            Download Cadence
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-text-2">
            You&apos;re in. Download the beta and start organizing your DJ library.
          </p>
          <p className="mt-2 text-sm font-medium text-text-3">
            Latest beta: <span className="text-accent-pink">v{siteConfig.appVersion}</span>
          </p>

          {/* Download CTA — auto-detects visitor OS */}
          <DownloadCTA version={siteConfig.appVersion} />

          {/* Quick start */}
          <div className="mt-14 rounded-2xl border border-border-default bg-[var(--bg-elevated)] p-6 text-left">
            <h2 className="mb-4 text-sm font-bold uppercase tracking-wider text-text-3">
              Quick Start
            </h2>
            <ol className="space-y-3 text-sm text-text-2">
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-pink/10 text-xs font-bold text-accent-pink">
                  1
                </span>
                <span>
                  Open the <code className="text-text-1">.dmg</code> and drag
                  Cadence to your Applications folder.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-pink/10 text-xs font-bold text-accent-pink">
                  2
                </span>
                <span>
                  Launch Cadence. It will ask for permission to read your Music
                  and Library folders.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-pink/10 text-xs font-bold text-accent-pink">
                  3
                </span>
                <span>
                  Sign in with your Cadence account. Your rekordbox and Serato
                  libraries are detected automatically.
                </span>
              </li>
            </ol>
          </div>

          {/* What's New */}
          <div className="mt-8 rounded-2xl border border-border-default bg-[var(--bg-elevated)] p-6 text-left">
            <h2 className="mb-4 text-sm font-bold uppercase tracking-wider text-text-3">
              What&apos;s New in v{siteConfig.appVersion}
            </h2>
            <ul className="space-y-2 text-sm text-text-2">
              <li className="flex gap-2">
                <span className="shrink-0 text-accent-pink">&#x2022;</span>
                <span>All features unlocked for beta users — no restrictions</span>
              </li>
              <li className="flex gap-2">
                <span className="shrink-0 text-accent-pink">&#x2022;</span>
                <span>Redesigned onboarding with Apple glass card aesthetic</span>
              </li>
              <li className="flex gap-2">
                <span className="shrink-0 text-accent-pink">&#x2022;</span>
                <span>Profile pictures and verified badges now display correctly</span>
              </li>
              <li className="flex gap-2">
                <span className="shrink-0 text-accent-pink">&#x2022;</span>
                <span>Apple-signed and notarized — opens without Gatekeeper warnings</span>
              </li>
              <li className="flex gap-2">
                <span className="shrink-0 text-accent-pink">&#x2022;</span>
                <span>Security hardening: tighter file access, network policies, and secret management</span>
              </li>
              <li className="flex gap-2">
                <span className="shrink-0 text-accent-pink">&#x2022;</span>
                <span>Improved accessibility and light theme contrast (WCAG AA)</span>
              </li>
            </ul>
            <p className="mt-4 text-xs text-text-3">
              <a href="/changelog" className="text-accent-pink hover:underline">
                View full release history &rarr;
              </a>
            </p>
          </div>

          {/* System requirements */}
          <div className="mt-8 rounded-2xl border border-border-default bg-[var(--bg-elevated)] p-6 text-left">
            <h2 className="mb-4 text-sm font-bold uppercase tracking-wider text-text-3">
              System Requirements
            </h2>
            <dl className="space-y-2">
              {requirements.map((r) => (
                <div key={r.label} className="flex items-baseline gap-3 text-sm">
                  <dt className="w-20 shrink-0 font-medium text-text-3">
                    {r.label}
                  </dt>
                  <dd className="text-text-2">{r.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Support */}
          <div className="mt-10 space-y-1 text-center">
            <p className="text-sm text-text-3">
              Having trouble?{" "}
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="text-accent-pink hover:underline"
              >
                {CONTACT_EMAIL}
              </a>
            </p>
            <p className="text-xs text-text-3">
              Found a bug or have feedback?{" "}
              <a
                href={`mailto:${CONTACT_EMAIL}?subject=Beta Feedback — v${siteConfig.appVersion}`}
                className="text-accent-pink hover:underline"
              >
                Let us know
              </a>
            </p>
          </div>
        </div>
      </Section>
    </div>
  );
}
