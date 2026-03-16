import type { Metadata } from "next";
import { siteConfig } from "@/lib/site-config";
import { CONTACT_EMAIL } from "@/lib/schema";
import Section from "@/components/Section";

export const metadata: Metadata = {
  title: "Terms of Service — Cadence",
  description:
    "Terms of Service for Cadence, the macOS DJ library management app.",
  alternates: { canonical: `${siteConfig.url}/terms` },
};

export default function TermsPage() {
  return (
    <Section
      as="h1"
      eyebrow="Legal"
      title="Terms of Service"
      subtitle="Last updated: March 2026"
    >
      <div className="mx-auto max-w-3xl space-y-10 text-base leading-relaxed text-text-2">
        {/* ── Introduction ────────────────────────────── */}
        <p>
          These Terms of Service (&quot;Terms&quot;) constitute a legally
          binding agreement between you (&quot;User,&quot; &quot;you,&quot; or
          &quot;your&quot;) and Cadence (&quot;Company,&quot; &quot;we,&quot;
          &quot;us,&quot; or &quot;our&quot;) governing your access to and use
          of the Cadence application, website, and all related services
          (collectively, the &quot;Service&quot;). By accessing or using the
          Service in any manner, you acknowledge that you have read, understood,
          and agree to be bound by these Terms. If you do not agree, you must
          not use the Service.
        </p>

        {/* ── Eligibility ────────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Eligibility
          </h2>
          <p>
            You must be at least 16 years of age to use the Service. By using
            the Service, you represent and warrant that you meet this
            requirement and have the legal capacity to enter into these Terms.
            If you are using the Service on behalf of an organization, you
            represent that you have the authority to bind that organization to
            these Terms.
          </p>
        </div>

        {/* ── Account & Security ─────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Account &amp; Security
          </h2>
          <p>
            You are responsible for maintaining the confidentiality of your
            account credentials and for all activities that occur under your
            account. You must notify us immediately of any unauthorized use of
            your account. We reserve the right to suspend or terminate accounts
            that we reasonably believe have been compromised or are being
            misused. We are not liable for any loss or damage arising from your
            failure to safeguard your account credentials.
          </p>
        </div>

        {/* ── License ─────────────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            License to Use
          </h2>
          <p>
            Subject to your compliance with these Terms and payment of
            applicable fees, we grant you a limited, non-exclusive,
            non-transferable, non-sublicensable, revocable license to install
            and use the Cadence application on the number of devices permitted
            by your subscription plan, solely for personal or professional DJ
            library management on macOS. This license does not include the right
            to: (a) copy, modify, adapt, or create derivative works of the
            Service; (b) reverse engineer, decompile, disassemble, or otherwise
            attempt to derive the source code of the Service; (c) rent, lease,
            lend, sell, sublicense, or distribute the Service to any third
            party; (d) remove, alter, or obscure any proprietary notices,
            labels, or marks on the Service; or (e) use the Service for any
            purpose other than as expressly permitted herein.
          </p>
        </div>

        {/* ── Intellectual Property ──────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Intellectual Property
          </h2>
          <p>
            The Service and all of its contents, features, functionality, and
            underlying technology — including but not limited to all software,
            code, algorithms, databases, user interface designs, graphics,
            logos, trademarks, trade names, trade secrets, documentation, and
            text — are and shall remain the exclusive property of Cadence and
            its licensors. These are protected by copyright, trademark, patent,
            trade secret, and other intellectual property laws. Nothing in these
            Terms grants you any right, title, or interest in the Service
            except for the limited license expressly granted above. All rights
            not expressly granted are reserved by Cadence.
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
            data. We do not claim any rights over your content. You are solely
            responsible for ensuring that you have the legal right to possess,
            use, and manage any music files and associated metadata in your
            library. Cadence is not responsible for verifying the legality or
            licensing status of your content.
          </p>
        </div>

        {/* ── Subscriptions & Payments ───────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Subscriptions &amp; Payments
          </h2>
          <p>
            Certain features of the Service require a paid subscription. By
            subscribing, you agree to pay all applicable fees as described at
            the time of purchase. Subscriptions renew automatically at the end
            of each billing period unless you cancel before the renewal date.
            All fees are non-refundable except as expressly stated herein or as
            required by applicable law. We reserve the right to change our
            pricing at any time, with at least 30 days&apos; notice before the
            change takes effect on your next billing cycle. Device activation
            limits are enforced per plan; exceeding your plan&apos;s device
            limit may result in restricted access until activations are
            adjusted.
          </p>
        </div>

        {/* ── Acceptable Use ──────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Acceptable Use
          </h2>
          <p className="mb-4">
            You agree not to misuse the Service. Without limitation, you shall
            not:
          </p>
          <ul className="list-disc space-y-2 pl-6">
            <li>
              Reverse engineer, decompile, disassemble, or attempt to derive
              the source code of the Service
            </li>
            <li>
              Circumvent, disable, or interfere with any licensing,
              authentication, or security-related features
            </li>
            <li>
              Use the Service to infringe upon any third party&apos;s
              intellectual property rights
            </li>
            <li>
              Access or attempt to access the Service through automated means
              (bots, scrapers, crawlers) without express written permission
            </li>
            <li>
              Share, distribute, or make available your account credentials to
              any third party
            </li>
            <li>
              Use the Service for any unlawful purpose or in violation of any
              applicable laws or regulations
            </li>
            <li>
              Attempt to probe, scan, or test the vulnerability of the Service
              or breach any security measures
            </li>
            <li>
              Reproduce, duplicate, copy, sell, resell, or exploit any portion
              of the Service without express written permission
            </li>
          </ul>
        </div>

        {/* ── Third-Party Services ───────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Third-Party Services &amp; Compatibility
          </h2>
          <p>
            Cadence integrates with third-party DJ software including but not
            limited to rekordbox (Pioneer DJ) and Serato DJ. These are
            independent products owned by their respective companies. Cadence is
            not affiliated with, endorsed by, or sponsored by Pioneer DJ,
            Serato, or any other third-party software vendor. We do not
            guarantee compatibility with any specific version of third-party
            software, and we are not responsible for any changes made by
            third-party vendors that may affect the functionality of the
            Service. Your use of third-party software is governed by their
            respective terms and conditions.
          </p>
        </div>

        {/* ── No Warranty ─────────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Disclaimer of Warranties
          </h2>
          <p>
            THE SERVICE IS PROVIDED &quot;AS IS&quot; AND &quot;AS
            AVAILABLE&quot; WITHOUT WARRANTIES OF ANY KIND, EITHER EXPRESS OR
            IMPLIED, INCLUDING BUT NOT LIMITED TO IMPLIED WARRANTIES OF
            MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE,
            NON-INFRINGEMENT, AND TITLE. WE DO NOT WARRANT THAT THE SERVICE
            WILL BE UNINTERRUPTED, ERROR-FREE, SECURE, OR FREE OF VIRUSES OR
            OTHER HARMFUL COMPONENTS. WE DO NOT WARRANT THAT ANY DEFECTS WILL
            BE CORRECTED, OR THAT THE SERVICE WILL MEET YOUR REQUIREMENTS.
            While Cadence includes safety features such as automatic backups and
            Trash-based deletion, you are solely responsible for maintaining
            your own independent backups of your music files and library data.
            USE OF THE SERVICE IS AT YOUR OWN RISK.
          </p>
        </div>

        {/* ── Limitation of Liability ─────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Limitation of Liability
          </h2>
          <p>
            TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, IN NO EVENT
            SHALL CADENCE, ITS CREATORS, OFFICERS, DIRECTORS, EMPLOYEES,
            AGENTS, OR AFFILIATES BE LIABLE FOR ANY INDIRECT, INCIDENTAL,
            SPECIAL, CONSEQUENTIAL, EXEMPLARY, OR PUNITIVE DAMAGES, INCLUDING
            BUT NOT LIMITED TO: LOSS OF DATA, LOSS OF REVENUE, LOSS OF PROFITS,
            LOSS OF BUSINESS, DAMAGE TO YOUR DJ LIBRARY OR MUSIC FILES,
            CORRUPTION OF DATA, COST OF PROCUREMENT OF SUBSTITUTE SERVICES, OR
            ANY OTHER INTANGIBLE LOSSES ARISING OUT OF OR RELATED TO YOUR USE
            OF OR INABILITY TO USE THE SERVICE, EVEN IF WE HAVE BEEN ADVISED OF
            THE POSSIBILITY OF SUCH DAMAGES. OUR TOTAL AGGREGATE LIABILITY FOR
            ALL CLAIMS ARISING FROM OR RELATED TO THE SERVICE SHALL NOT EXCEED
            THE AMOUNT YOU HAVE PAID US IN THE TWELVE (12) MONTHS PRECEDING THE
            CLAIM, OR ONE HUNDRED U.S. DOLLARS ($100), WHICHEVER IS GREATER.
          </p>
        </div>

        {/* ── Indemnification ─────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Indemnification
          </h2>
          <p>
            You agree to indemnify, defend, and hold harmless Cadence and its
            creators, officers, directors, employees, agents, and affiliates
            from and against any and all claims, damages, obligations, losses,
            liabilities, costs, and expenses (including reasonable
            attorneys&apos; fees) arising from: (a) your use of the Service;
            (b) your violation of these Terms; (c) your violation of any
            third-party rights, including intellectual property rights; (d) any
            content you manage, modify, or process through the Service; or (e)
            any claim that your use of the Service caused damage to a third
            party.
          </p>
        </div>

        {/* ── Dispute Resolution ──────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Dispute Resolution &amp; Arbitration
          </h2>
          <p className="mb-4">
            Any dispute, controversy, or claim arising out of or relating to
            these Terms or the Service shall first be attempted to be resolved
            through good-faith informal negotiation. If the dispute cannot be
            resolved within thirty (30) days of written notice, it shall be
            finally resolved by binding arbitration administered in accordance
            with the rules of the American Arbitration Association.
          </p>
          <p className="font-semibold text-text-1">
            CLASS ACTION WAIVER: YOU AGREE THAT ANY DISPUTE RESOLUTION
            PROCEEDINGS WILL BE CONDUCTED ONLY ON AN INDIVIDUAL BASIS AND NOT IN
            A CLASS, CONSOLIDATED, OR REPRESENTATIVE ACTION. YOU WAIVE YOUR
            RIGHT TO PARTICIPATE IN A CLASS ACTION LAWSUIT OR CLASS-WIDE
            ARBITRATION.
          </p>
        </div>

        {/* ── Governing Law ──────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Governing Law
          </h2>
          <p>
            These Terms shall be governed by and construed in accordance with
            the laws of the United States, without regard to conflict of law
            principles. Any legal proceedings not subject to arbitration shall
            be brought exclusively in the federal or state courts located in the
            United States, and you consent to the personal jurisdiction of such
            courts.
          </p>
        </div>

        {/* ── Termination ─────────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Termination
          </h2>
          <p>
            We may suspend or terminate your access to the Service at any time,
            with or without cause, and with or without notice. Grounds for
            termination include but are not limited to violation of these Terms,
            fraudulent or abusive behavior, failure to pay applicable fees, or
            extended periods of inactivity. Upon termination: (a) your license
            to use the Service immediately ceases; (b) you must cease all use
            of the application and delete all copies; (c) your local files and
            data remain yours; (d) any outstanding payment obligations survive
            termination. The sections regarding Intellectual Property,
            Disclaimer of Warranties, Limitation of Liability, Indemnification,
            Dispute Resolution, and Governing Law shall survive termination of
            these Terms.
          </p>
        </div>

        {/* ── Beta & Early Access ────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Beta &amp; Early Access
          </h2>
          <p>
            From time to time, we may offer beta or early access versions of
            the Service. These versions are provided &quot;as is&quot; with no
            guarantees of stability, completeness, or continued availability.
            Beta features may be modified, suspended, or removed at any time
            without notice. By participating in any beta or early access
            program, you acknowledge and accept these additional risks.
          </p>
        </div>

        {/* ── Force Majeure ──────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Force Majeure
          </h2>
          <p>
            We shall not be liable for any failure or delay in performing our
            obligations under these Terms where such failure or delay results
            from circumstances beyond our reasonable control, including but not
            limited to acts of God, natural disasters, pandemics, war,
            terrorism, government actions, power failures, internet or
            telecommunications failures, or third-party service outages.
          </p>
        </div>

        {/* ── Changes to Terms ────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Changes to These Terms
          </h2>
          <p>
            We reserve the right to modify these Terms at any time at our sole
            discretion. If we make material changes, we will provide notice
            through the app, via email, or by posting the updated Terms on our
            website. Your continued use of the Service after changes take effect
            constitutes acceptance of the updated Terms. If you do not agree to
            the updated Terms, you must stop using the Service.
          </p>
        </div>

        {/* ── Severability ───────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">
            Severability &amp; Entire Agreement
          </h2>
          <p>
            If any provision of these Terms is held to be invalid, illegal, or
            unenforceable, the remaining provisions shall continue in full force
            and effect. Our failure to enforce any right or provision of these
            Terms shall not constitute a waiver of such right or provision.
            These Terms, together with our Privacy Policy and any subscription
            agreement, constitute the entire agreement between you and Cadence
            regarding the Service and supersede all prior agreements and
            understandings.
          </p>
        </div>

        {/* ── Contact ─────────────────────────────────── */}
        <div>
          <h2 className="mb-4 text-xl font-semibold text-text-1">Contact</h2>
          <p>
            Questions about these Terms? Reach out at{" "}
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
