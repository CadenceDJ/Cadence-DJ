import type { Metadata } from "next";
import Section from "@/components/Section";

export const metadata: Metadata = {
  title: "Terms of Service — Cadence",
  description:
    "Terms of Service for Cadence, the macOS DJ library management app.",
};

export default function TermsPage() {
  return (
    <Section
      eyebrow="Legal"
      title="Terms of Service"
      subtitle="Last updated: March 2026"
    >
      <div className="mx-auto max-w-3xl space-y-10 text-base leading-relaxed text-text-2">
        {/* ── Introduction ────────────────────────────── */}
        <p>
          These Terms of Service (&quot;Terms&quot;) govern your use of the
          Cadence application and website (collectively, the
          &quot;Service&quot;). By using Cadence, you agree to these Terms.
        </p>

        {/* ── License ─────────────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            License to Use
          </h2>
          <p>
            We grant you a limited, non-exclusive, non-transferable, revocable
            license to use the Cadence application for personal or professional
            DJ library management on macOS. You may not redistribute, reverse
            engineer, or sublicense the software.
          </p>
        </div>

        {/* ── Your Content ────────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Your Content &amp; Data
          </h2>
          <p>
            Cadence operates on your local files and library databases. You
            retain full ownership of your music files, metadata, and library
            data. We do not claim any rights over your content.
          </p>
        </div>

        {/* ── No Warranty ─────────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            No Warranty
          </h2>
          <p>
            The Service is provided &quot;as is&quot; and &quot;as
            available&quot; without warranties of any kind, either express or
            implied. We do not warrant that the Service will be uninterrupted,
            error-free, or free of harmful components. While Cadence includes
            safety features such as automatic backups and Trash-based deletion,
            you are responsible for maintaining your own backups.
          </p>
        </div>

        {/* ── Limitation of Liability ─────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Limitation of Liability
          </h2>
          <p>
            To the maximum extent permitted by applicable law, Cadence and its
            creators shall not be liable for any indirect, incidental, special,
            consequential, or punitive damages, including but not limited to
            loss of data, loss of revenue, or damage to your DJ library,
            arising out of or related to your use of the Service.
          </p>
        </div>

        {/* ── Acceptable Use ──────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Acceptable Use
          </h2>
          <p>
            You agree not to misuse the Service. This includes attempting to
            reverse engineer the application, circumvent licensing restrictions,
            or use the Service for any unlawful purpose.
          </p>
        </div>

        {/* ── Changes to Terms ────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Changes to These Terms
          </h2>
          <p>
            We reserve the right to modify these Terms at any time. If we make
            material changes, we will provide notice through the app or via
            email. Your continued use of the Service after changes take effect
            constitutes acceptance of the updated Terms.
          </p>
        </div>

        {/* ── Termination ─────────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Termination
          </h2>
          <p>
            We may suspend or terminate your access to the Service at any time,
            with or without cause. Upon termination, your license to use the
            application ends, but your local files and data remain yours.
          </p>
        </div>

        {/* ── Contact ─────────────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">Contact</h2>
          <p>
            Questions about these Terms? Reach out at{" "}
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
