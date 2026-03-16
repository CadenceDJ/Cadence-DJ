import type { Metadata } from "next";
import { siteConfig } from "@/lib/site-config";
import { CONTACT_EMAIL } from "@/lib/schema";
import Link from "next/link";
import Section from "@/components/Section";
import GlassCard from "@/components/GlassCard";
import FAQ from "@/components/FAQ";
import SupportTicketForm from "@/components/SupportTicketForm";

export const metadata: Metadata = {
  title: "Support",
  description:
    "Get help with Cadence. Find answers, browse guides, or submit a support ticket. We respond within one business day.",
  alternates: { canonical: `${siteConfig.url}/support` },
};

/* ── Quick help topics ──────────────────────────────────── */

const helpTopics = [
  {
    title: "Getting Started",
    description: "Installing Cadence and linking your libraries",
    href: "/how-it-works",
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
      </svg>
    ),
  },
  {
    title: "Duplicate Finder",
    description: "How the safe duplicate tool works",
    href: "/product/duplicates",
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 01-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 011.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 00-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 01-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 00-3.375-3.375h-1.5a1.125 1.125 0 01-1.125-1.125v-1.5a3.375 3.375 0 00-3.375-3.375H9.75" />
      </svg>
    ),
  },
  {
    title: "File Consolidation",
    description: "Moving and relinking your music files",
    href: "/product/file-consolidation",
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 014.5 9.75h15A2.25 2.25 0 0121.75 12v.75m-8.69-6.44l-2.12-2.12a1.5 1.5 0 00-1.061-.44H4.5A2.25 2.25 0 002.25 6v12a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9a2.25 2.25 0 00-2.25-2.25h-5.379a1.5 1.5 0 01-1.06-.44z" />
      </svg>
    ),
  },
  {
    title: "Library Health",
    description: "Understanding health scans and fixes",
    href: "/product/health",
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z" />
      </svg>
    ),
  },
  {
    title: "Billing & Plans",
    description: "Subscriptions, upgrades, and cancellation",
    href: "/pricing",
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 8.25h19.5M2.25 9h19.5m-16.5 5.25h6m-6 2.25h3m-3.75 3h15a2.25 2.25 0 002.25-2.25V6.75A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25v10.5A2.25 2.25 0 004.5 19.5z" />
      </svg>
    ),
  },
  {
    title: "Device Activation",
    description: "Managing your active Mac and transfers",
    href: "/account/devices",
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 17.25v1.007a3 3 0 01-.879 2.122L7.5 21h9l-.621-.621A3 3 0 0115 18.257V17.25m6-12V15a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 15V5.25A2.25 2.25 0 015.25 3h13.5A2.25 2.25 0 0121 5.25z" />
      </svg>
    ),
  },
] as const;

/* ── Support FAQ ────────────────────────────────────────── */

const supportFaqs = [
  {
    q: "How do I download and install Cadence?",
    a: "Cadence is a native macOS app. Once early access opens, you'll receive a download link by email. Open the .dmg, drag Cadence to your Applications folder, and launch it.",
  },
  {
    q: "Which macOS versions are supported?",
    a: "Cadence requires macOS 13 (Ventura) or later. It runs natively on both Apple Silicon and Intel Macs.",
  },
  {
    q: "How do I connect my rekordbox or Serato library?",
    a: "On first launch, Cadence will prompt you to locate your library files. For rekordbox, this is the database in ~/Library/Pioneer. For Serato, it's the '_Serato_' folder inside your music directory.",
  },
  {
    q: "Will Cadence delete or modify my files without asking?",
    a: "Never. Every destructive action — moving files, removing duplicates, changing metadata — requires your explicit confirmation. Files are sent to the Trash, never permanently deleted. Automatic backups are created before any batch operation.",
  },
  {
    q: "My library shows missing files — what should I do?",
    a: "This usually means audio files have been moved, renamed, or are on an external drive that isn't connected. Run a Health Scan, then use the 'Relink' feature to point Cadence (and rekordbox/Serato) to their new locations.",
  },
  {
    q: "Is it safe to remove duplicates?",
    a: "Yes, with Cadence. The duplicate finder shows exact matches side by side so you can review before taking action. You choose which copy to keep, and Cadence sends the other to Trash. It also updates your library references automatically.",
  },
  {
    q: "How does device activation work?",
    a: "Your Cadence license allows activation on one Mac at a time (Pro) or two Macs (Max). Launch the app on your Mac and it will activate automatically when you sign in. You can manage and transfer activations from your Account page.",
  },
  {
    q: "I've reached my device transfer limit. What now?",
    a: `Transfer limits reset on a rolling 365-day window. If you need an emergency transfer — for example, after a hardware failure — contact support at ${CONTACT_EMAIL} and we'll sort it out.`,
  },
  {
    q: "How do I cancel my subscription?",
    a: "Go to your Account page and click 'Manage Billing'. This opens the Stripe billing portal where you can cancel at any time. Your access continues until the end of the current billing period.",
  },
  {
    q: "Can I get a refund?",
    a: `We offer refunds within 7 days of purchase if Cadence doesn't work as described. Contact ${CONTACT_EMAIL} with your order details.`,
  },
  {
    q: "I forgot my password. How do I reset it?",
    a: "Click 'Forgot password?' on the login page and enter your email. You'll receive a reset link within a few minutes. Check your spam folder if it doesn't arrive.",
  },
  {
    q: "Does Cadence touch my cue points or beat grids?",
    a: "No. Cadence focuses on library structure, file management, and metadata. It does not modify cue points, beat grids, loops, or any performance data stored by rekordbox or Serato.",
  },
  {
    q: "Is my data sent to the cloud?",
    a: "No. Cadence reads your library databases locally. Your music files, metadata, and library structure never leave your Mac. The only network traffic is account sign-in and license verification.",
  },
  {
    q: "Does Cadence work on Windows?",
    a: "Not currently. Cadence is macOS-only at launch. Windows support may come in the future based on demand — join the waitlist to register your interest.",
  },
  {
    q: "I still need help. How do I contact you?",
    a: `Use the contact form below to open a support ticket. You can also email ${CONTACT_EMAIL} directly. We aim to respond within one business day.`,
  },
] as const;

/* ── Page ───────────────────────────────────────────────── */

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: supportFaqs.map((faq) => ({
    "@type": "Question",
    name: faq.q,
    acceptedAnswer: {
      "@type": "Answer",
      text: faq.a,
    },
  })),
};

export default function SupportPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      {/* Hero */}
      <Section
        as="h1"
        eyebrow="Support"
        title="How can we help?"
        subtitle="Find answers to common questions, browse topic guides, or send us a message. We usually respond within one business day."
        className="pt-8 pb-2 [&>div]:mb-4"
      />

      {/* Quick Help */}
      <Section
        id="topics"
        eyebrow="Quick Help"
        title="Common Topics"
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {helpTopics.map((topic) => (
            <Link key={topic.title} href={topic.href}>
              <GlassCard hover className="flex h-full items-start gap-4 p-5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-pink/10 text-accent-pink">
                  {topic.icon}
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-text-1">{topic.title}</h3>
                  <p className="mt-1 text-xs text-text-2">{topic.description}</p>
                  <span className="mt-2 inline-block text-xs font-medium text-accent-pink">
                    View guide &rarr;
                  </span>
                </div>
              </GlassCard>
            </Link>
          ))}
        </div>
      </Section>

      {/* Contact Form */}
      <Section
        id="contact"
        eyebrow="Contact Us"
        title="Submit a Support Ticket"
        subtitle="Fill out the form below and we'll get back to you as soon as possible."
      >
        <SupportTicketForm />
      </Section>

      {/* FAQ */}
      <Section
        id="faq"
        eyebrow="FAQ"
        title="Frequently Asked Questions"
      >
        <FAQ items={supportFaqs} />
      </Section>

      {/* Bottom CTA */}
      <section className="px-6 py-20 text-center">
        <p className="text-sm text-text-3">
          Can&apos;t find what you need? Email us directly at{" "}
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="text-accent-pink transition-colors hover:text-accent-orange"
          >
            {CONTACT_EMAIL}
          </a>
        </p>
      </section>
    </>
  );
}
