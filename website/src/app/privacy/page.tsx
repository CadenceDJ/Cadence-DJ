import type { Metadata } from "next";
import { siteConfig } from "@/lib/site-config";
import { CONTACT_EMAIL } from "@/lib/schema";
import Section from "@/components/Section";

export const metadata: Metadata = {
  title: "Privacy Policy — Cadence",
  description:
    "How Cadence handles your data. Simple, honest, no surprises.",
  alternates: { canonical: `${siteConfig.url}/privacy` },
};

export default function PrivacyPage() {
  return (
    <Section
      as="h1"
      eyebrow="Legal"
      title="Privacy Policy"
      subtitle="Last updated: March 2026"
    >
      <div className="mx-auto max-w-3xl space-y-10 text-base leading-relaxed text-text-2">
        {/* ── Introduction ────────────────────────────── */}
        <p>
          Cadence (&quot;we,&quot; &quot;us,&quot; &quot;our&quot;) is a macOS
          application for DJ library management. We believe in transparency
          and keeping things simple. This Privacy Policy explains what data we
          collect, how we use it, how we protect it, and your rights regarding
          your personal information. By using the Cadence application, website,
          or any related services (collectively, the &quot;Service&quot;), you
          consent to the practices described in this policy.
        </p>

        {/* ── What We Collect ─────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            What We Collect
          </h2>
          <ul className="list-disc space-y-3 pl-6">
            <li>
              <strong className="text-text-1">Account information</strong> —
              when you create an account, we collect your email address,
              display name (optional), phone number (optional), and hashed
              password. If you sign in with Google, we receive your name,
              email address, and profile picture from Google.
            </li>
            <li>
              <strong className="text-text-1">Waitlist information</strong> —
              if you join our waitlist, we collect your email address solely to
              contact you about Cadence launch updates.
            </li>
            <li>
              <strong className="text-text-1">Subscription &amp; billing data</strong> —
              if you subscribe to a paid plan, payment processing is handled by
              Stripe. We do not store your full credit card number. We receive
              only a transaction reference, plan type, and billing status from
              Stripe.
            </li>
            <li>
              <strong className="text-text-1">Device activation data</strong> —
              we collect a machine identifier (hardware UUID) to enforce
              per-plan device limits. This identifier cannot be used to track
              your personal activity.
            </li>
            <li>
              <strong className="text-text-1">Anonymous analytics</strong> — we
              collect basic, anonymized usage data (e.g., which features are
              used, app version, macOS version, crash reports) to improve the
              product. This data cannot identify you personally.
            </li>
            <li>
              <strong className="text-text-1">
                Log data &amp; security information
              </strong>{" "}
              — when you interact with our website, we may collect IP
              addresses, browser type, referring pages, and access timestamps
              for security, fraud prevention, and abuse detection purposes.
            </li>
          </ul>
        </div>

        {/* ── What We Do NOT Collect ──────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            What We Do Not Collect
          </h2>
          <ul className="list-disc space-y-3 pl-6">
            <li>
              We do not collect, access, upload, or transmit your music files,
              library databases, playlists, crates, or track metadata. Cadence
              operates entirely on your local machine.
            </li>
            <li>
              We do not access your rekordbox or Serato data outside of your
              local machine.
            </li>
            <li>We do not track you across websites or apps.</li>
            <li>
              We do not sell, rent, or trade your personal data to any third
              party for any purpose.
            </li>
          </ul>
        </div>

        {/* ── How We Use Your Data ────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            How We Use Your Data
          </h2>
          <ul className="list-disc space-y-3 pl-6">
            <li>
              To provide, maintain, and improve the Service, including account
              management, subscription handling, and device activation.
            </li>
            <li>
              To send you product updates, launch announcements, early access
              invitations, and transactional emails (receipts, password resets).
            </li>
            <li>
              To send you marketing communications if you have opted in. You
              can unsubscribe at any time via the link in any marketing email.
            </li>
            <li>
              To understand how the app is used so we can fix bugs, improve
              features, and prioritize development.
            </li>
            <li>
              To detect, prevent, and address fraud, abuse, security incidents,
              and technical issues.
            </li>
            <li>
              To comply with legal obligations, enforce our Terms of Service,
              and protect our rights and the rights of our users.
            </li>
          </ul>
        </div>

        {/* ── Third-Party Service Providers ───────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Third-Party Service Providers
          </h2>
          <p className="mb-4">
            We use trusted third-party services to operate the Service. These
            providers only have access to the minimum data necessary to perform
            their functions and are bound by their own privacy policies:
          </p>
          <ul className="list-disc space-y-3 pl-6">
            <li>
              <strong className="text-text-1">Vercel</strong> — website
              hosting and serverless functions
            </li>
            <li>
              <strong className="text-text-1">Cloudflare</strong> — DNS,
              security (Turnstile CAPTCHA), and content delivery
            </li>
            <li>
              <strong className="text-text-1">Stripe</strong> — payment
              processing (we never see or store your full card details)
            </li>
            <li>
              <strong className="text-text-1">Turso</strong> — database
              hosting for account and subscription data
            </li>
            <li>
              <strong className="text-text-1">Resend</strong> — transactional
              and marketing email delivery
            </li>
            <li>
              <strong className="text-text-1">Google</strong> — OAuth
              authentication (only if you choose to sign in with Google)
            </li>
          </ul>
          <p className="mt-4">
            We do not share your personal information with any other third
            parties except as required by law.
          </p>
        </div>

        {/* ── Cookies & Tracking ──────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Cookies &amp; Tracking Technologies
          </h2>
          <p>
            We use essential cookies required for the Service to function
            (authentication session tokens). We do not use advertising cookies
            or third-party tracking pixels. Anonymous analytics data is
            collected without cookies where possible. Cloudflare may set
            security-related cookies to protect against bots and abuse.
          </p>
        </div>

        {/* ── Data Storage ────────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Data Storage &amp; Security
          </h2>
          <p>
            Your data is stored securely using industry-standard encryption
            in transit (TLS/HTTPS) and at rest. Passwords are hashed using
            bcrypt and are never stored in plain text. We implement appropriate
            technical and organizational measures to protect your personal data
            against unauthorized access, alteration, disclosure, or
            destruction. However, no method of transmission over the internet
            or electronic storage is 100% secure, and we cannot guarantee
            absolute security.
          </p>
        </div>

        {/* ── Data Retention ──────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Data Retention
          </h2>
          <p>
            We retain your account data for as long as your account is active
            or as needed to provide the Service. If you delete your account, we
            will delete your personal data within 30 days, except where we are
            required to retain it for legal, tax, or compliance purposes (up to
            7 years for financial records). Anonymous, aggregated analytics data
            that cannot identify you may be retained indefinitely. Waitlist
            email addresses are retained until the list is no longer needed or
            you request removal.
          </p>
        </div>

        {/* ── Your Rights ─────────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Your Rights
          </h2>
          <p className="mb-4">
            Depending on your jurisdiction, you may have the following rights
            regarding your personal data:
          </p>
          <ul className="list-disc space-y-3 pl-6">
            <li>
              <strong className="text-text-1">Access</strong> — request a copy
              of the personal data we hold about you.
            </li>
            <li>
              <strong className="text-text-1">Correction</strong> — request
              correction of inaccurate personal data.
            </li>
            <li>
              <strong className="text-text-1">Deletion</strong> — request
              deletion of your personal data, subject to legal retention
              requirements.
            </li>
            <li>
              <strong className="text-text-1">Portability</strong> — request
              your data in a structured, machine-readable format.
            </li>
            <li>
              <strong className="text-text-1">Opt out</strong> — unsubscribe
              from marketing emails at any time via the unsubscribe link in
              any email.
            </li>
            <li>
              <strong className="text-text-1">Withdraw consent</strong> —
              where processing is based on consent, you may withdraw consent at
              any time.
            </li>
          </ul>
          <p className="mt-4">
            To exercise any of these rights, contact us at{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="text-accent-pink underline underline-offset-4 transition-colors hover:text-text-1"
            >
              {CONTACT_EMAIL}
            </a>
            . We will respond within 30 days.
          </p>
        </div>

        {/* ── California Residents ────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            California Residents (CCPA)
          </h2>
          <p>
            If you are a California resident, you have the right to: (a)
            request disclosure of the categories and specific pieces of
            personal information we have collected about you; (b) request
            deletion of your personal information; (c) opt out of the sale of
            your personal information — though we do not sell personal
            information. We will not discriminate against you for exercising any
            of your CCPA rights.
          </p>
        </div>

        {/* ── EU/EEA Residents ────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            EU/EEA Residents (GDPR)
          </h2>
          <p>
            If you are located in the European Economic Area, we process your
            personal data on the legal bases of: (a) contract performance
            (providing the Service); (b) legitimate interests (improving the
            Service, security); and (c) consent (marketing emails). Your data
            may be transferred to and processed in the United States, where our
            service providers are located. We ensure appropriate safeguards are
            in place for such transfers. You have the right to lodge a
            complaint with your local data protection authority if you believe
            your data has been processed unlawfully.
          </p>
        </div>

        {/* ── Children's Privacy ──────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Children&apos;s Privacy
          </h2>
          <p>
            The Service is not directed to children under 16 years of age. We
            do not knowingly collect personal information from children under
            16. If we become aware that we have collected personal data from a
            child under 16, we will take steps to delete that information
            promptly. If you are a parent or guardian and believe your child has
            provided us with personal information, please contact us.
          </p>
        </div>

        {/* ── Data Breach Notification ────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Data Breach Notification
          </h2>
          <p>
            In the event of a data breach that affects your personal
            information, we will notify affected users and relevant authorities
            as required by applicable law, typically within 72 hours of
            becoming aware of the breach.
          </p>
        </div>

        {/* ── Changes ─────────────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Changes to This Policy
          </h2>
          <p>
            We may update this policy from time to time. If we make significant
            changes, we will notify you via email, through the app, or by
            posting the updated policy on our website with a revised &quot;Last
            updated&quot; date. Your continued use of the Service after changes
            take effect constitutes acceptance of the updated policy.
          </p>
        </div>

        {/* ── Contact ─────────────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">Contact</h2>
          <p>
            Questions about this policy? Reach out at{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="text-accent-pink underline underline-offset-4 transition-colors hover:text-text-1"
            >
              {CONTACT_EMAIL}
            </a>
            .
          </p>
        </div>
      </div>
    </Section>
  );
}
