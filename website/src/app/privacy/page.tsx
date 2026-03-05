import type { Metadata } from "next";
import Section from "@/components/Section";

export const metadata: Metadata = {
  title: "Privacy Policy — Cadence",
  description:
    "How Cadence handles your data. Simple, honest, no surprises.",
};

export default function PrivacyPage() {
  return (
    <Section
      eyebrow="Legal"
      title="Privacy Policy"
      subtitle="Last updated: March 2026"
    >
      <div className="mx-auto max-w-3xl space-y-10 text-base leading-relaxed text-text-2">
        {/* ── Introduction ────────────────────────────── */}
        <p>
          Cadence (&quot;we&quot;, &quot;us&quot;, &quot;our&quot;) is a macOS
          application for DJ library management. We believe in transparency and
          keeping things simple. This policy explains what data we collect, how
          we use it, and your rights.
        </p>

        {/* ── What We Collect ─────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            What We Collect
          </h2>
          <ul className="list-disc space-y-3 pl-6">
            <li>
              <strong className="text-text-1">Email address</strong> — if you
              join our waitlist or sign up for updates. We use this solely to
              contact you about Cadence.
            </li>
            <li>
              <strong className="text-text-1">Anonymous analytics</strong> — we
              collect basic, anonymized usage data (e.g. which features are
              used, app version, macOS version) to improve the product. This
              data cannot identify you personally.
            </li>
          </ul>
        </div>

        {/* ── What We Do NOT Collect ──────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            What We Do Not Collect
          </h2>
          <ul className="list-disc space-y-3 pl-6">
            <li>We do not collect your music files, library databases, or track metadata.</li>
            <li>We do not access your Rekordbox or Serato data outside of your local machine.</li>
            <li>We do not track you across websites or apps.</li>
          </ul>
        </div>

        {/* ── How We Use Your Data ────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            How We Use Your Data
          </h2>
          <ul className="list-disc space-y-3 pl-6">
            <li>To send you product updates, launch announcements, and early access invitations.</li>
            <li>To understand how the app is used so we can fix bugs and improve features.</li>
            <li>We never sell, rent, or share your personal data with third parties for marketing purposes.</li>
          </ul>
        </div>

        {/* ── Data Storage ────────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Data Storage &amp; Security
          </h2>
          <p>
            Your email is stored securely using industry-standard encryption.
            Anonymous analytics data is processed in aggregate and cannot be
            traced back to individual users.
          </p>
        </div>

        {/* ── Your Rights ─────────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Your Rights
          </h2>
          <p>
            You can request deletion of your data at any time. If you want to
            unsubscribe from emails or have your data removed, just reach out
            and we will handle it promptly.
          </p>
        </div>

        {/* ── Changes ─────────────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Changes to This Policy
          </h2>
          <p>
            We may update this policy from time to time. If we make significant
            changes, we will notify you via email or through the app.
          </p>
        </div>

        {/* ── Contact ─────────────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">Contact</h2>
          <p>
            Questions about this policy? Reach out at{" "}
            <a
              href="mailto:hello@cadencedj.com"
              className="text-accent-pink underline underline-offset-4 transition-colors hover:text-text-1"
            >
              hello@cadencedj.com
            </a>
            .
          </p>
        </div>
      </div>
    </Section>
  );
}
