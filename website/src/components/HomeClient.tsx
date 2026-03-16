"use client";

import type React from "react";
import { useRef } from "react";
import { motion, useScroll, useTransform, useReducedMotion } from "framer-motion";
import Image from "next/image";
import Link from "next/link";
import Button from "@/components/Button";
import FAQ from "@/components/FAQ";

/* ─── Animation Variants ─────────────────────────────── */
/* Match CSS --spring: cubic-bezier(0.23, 1, 0.32, 1) */
const ease = [0.23, 1, 0.32, 1] as [number, number, number, number];

const fadeUp = {
  hidden: { opacity: 0, y: 32 },
  visible: (delay: number = 0) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.7, delay, ease },
  }),
};

const staggerContainer = {
  hidden: {},
  visible: {
    transition: { staggerChildren: 0.08, delayChildren: 0.1 },
  },
};

const staggerItem = {
  hidden: { opacity: 0, y: 24 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.5, ease },
  },
};

/* ─── Parallax Screenshot Component ──────────────────── */
function ParallaxScreenshot({
  src,
  alt,
  width,
  height,
  priority = false,
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  priority?: boolean;
}) {
  const prefersReduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });
  const y = useTransform(scrollYProgress, [0, 1], prefersReduced ? [0, 0] : [40, -40]);
  const scale = useTransform(scrollYProgress, [0, 0.3, 0.7, 1], prefersReduced ? [1, 1, 1, 1] : [0.95, 1, 1, 0.98]);

  return (
    <motion.div
      ref={ref}
      style={{ y, scale }}
      className="overflow-hidden rounded-xl border border-border-default shadow-[0_16px_48px_rgba(0,0,0,0.35)]"
    >
      <Image
        src={src}
        alt={alt}
        width={width}
        height={height}
        quality={95}
        priority={priority}
        sizes="(max-width: 768px) 100vw, (max-width: 1200px) 80vw, 1200px"
        className="block w-full"
      />
    </motion.div>
  );
}

/* ─── Brand color cycle for feature icons ─────────── */
const brandColors = ["#E8A93E", "#D85C74", "#C47AAC", "#6656B2"] as const;

/* ─── Feature Icons ──────────────────────────────────── */
const featureIcons: Record<string, React.ReactNode> = {
  layers: (
    <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2 2 7l10 5 10-5-10-5Z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/></svg>
  ),
  copy: (
    <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
  ),
  "folder-sync": (
    <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v1"/><path d="M12 10v4h4"/><path d="m12 14 1.5-1.5c.9-.9 2.2-1.5 3.5-1.5s2.6.6 3.5 1.5c.4.4.8 1 1 1.5"/><path d="M22 22v-4h-4"/><path d="m22 18-1.5 1.5c-.9.9-2.2 1.5-3.5 1.5s-2.6-.6-3.5-1.5c-.4-.4-.8-1-1-1.5"/></svg>
  ),
  "heart-pulse": (
    <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M19.5 12.572l-7.5 7.428-7.5-7.428A5 5 0 0 1 7.5 5c1.56 0 3.05.73 4 1.86V11h1l2-3 2 3h1V6.86A5.49 5.49 0 0 1 21.5 8a5 5 0 0 1-2 4.572Z"/></svg>
  ),
  tag: (
    <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/></svg>
  ),
  "file-search": (
    <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><circle cx="11.5" cy="14.5" r="2.5"/><path d="M13.3 16.3 15 18"/></svg>
  ),
};

/* ─── Showcase Row (Feature + Screenshot) ────────────── */
function ShowcaseSection({
  eyebrow,
  title,
  tagline,
  description,
  linkHref,
  linkLabel,
  imageSrc,
  imageAlt,
  reverse = false,
  accentColor = "#D85C74",
}: {
  eyebrow: string;
  title: string;
  tagline?: string;
  description: string;
  linkHref: string;
  linkLabel: string;
  imageSrc: string;
  imageAlt: string;
  reverse?: boolean;
  accentColor?: string;
}) {
  return (
    <section className="px-6 py-24">
      <div className="mx-auto max-w-6xl">
        <div
          className={`grid grid-cols-1 items-center gap-12 md:grid-cols-2 md:gap-16 ${
            reverse ? "md:[&>:first-child]:order-2 md:[&>:last-child]:order-1" : ""
          }`}
        >
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-80px" }}
          >
            <ParallaxScreenshot
              src={imageSrc}
              alt={imageAlt}
              width={2672}
              height={1522}
            />
          </motion.div>

          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-80px" }}
            variants={staggerContainer}
            className="showcase-panel"
          >
            <motion.p
              variants={staggerItem}
              className="mb-3 text-[11px] font-semibold uppercase tracking-[0.15em]"
              style={{ color: accentColor }}
            >
              {eyebrow}
            </motion.p>
            <motion.h2
              variants={staggerItem}
              className="text-2xl font-bold tracking-tight text-text-1 sm:text-3xl"
            >
              {title}
            </motion.h2>
            {tagline && (
              <motion.p
                variants={staggerItem}
                className="mt-2 text-sm font-semibold"
                style={{ color: accentColor }}
              >
                {tagline}
              </motion.p>
            )}
            <motion.p
              variants={staggerItem}
              className="mt-4 text-[14px] leading-relaxed text-text-2"
            >
              {description}
            </motion.p>
            <motion.div variants={staggerItem} className="mt-6">
              <Link
                href={linkHref}
                className="group inline-flex items-center gap-1.5 text-sm font-semibold transition-colors hover:text-text-1"
                style={{ color: accentColor }}
              >
                {linkLabel}
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 14 14"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="transition-transform group-hover:translate-x-0.5"
                >
                  <path d="M5 2.5 9.5 7 5 11.5" />
                </svg>
              </Link>
            </motion.div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}

/* ─── Main Homepage Component ────────────────────────── */
type Feature = { slug: string; icon: string; title: string; description: string };
type FAQItem = { q: string; a: string };

export default function HomeClient({
  secondaryFeatures,
  faqs,
}: {
  secondaryFeatures: readonly Feature[] | Feature[];
  faqs: readonly FAQItem[] | FAQItem[];
}) {
  const prefersReduced = useReducedMotion();
  const heroRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress: heroScroll } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });
  const heroY = useTransform(heroScroll, [0, 1], prefersReduced ? [0, 0] : [0, 120]);
  const heroOpacity = useTransform(heroScroll, [0, 0.6], prefersReduced ? [1, 1] : [1, 0]);

  return (
    <>
      {/* ─── 1. Hero ─────────────────────────────────── */}
      <section ref={heroRef} className="relative overflow-hidden px-6 pb-16 pt-32 lg:pb-28 lg:pt-44">
        {/* Ambient glow */}
        <div className="hero-glow" aria-hidden="true" />

        <motion.div
          style={{ y: heroY, opacity: heroOpacity }}
          className="relative mx-auto max-w-6xl"
        >
          {/* Copy */}
          <motion.div
            initial="hidden"
            animate="visible"
            variants={staggerContainer}
            className="mx-auto max-w-2xl text-center"
          >
            <motion.p
              variants={fadeUp}
              custom={0}
              className="mb-5 text-[11px] font-semibold uppercase tracking-[0.15em] text-accent-pink"
            >
              Native DJ Library Manager for macOS
            </motion.p>

            <motion.h1
              variants={fadeUp}
              custom={0.1}
              className="text-[2.75rem] font-extrabold leading-[1.08] tracking-[-0.035em] text-text-1 sm:text-5xl lg:text-6xl"
            >
              Your library is
              <br />
              your instrument.
            </motion.h1>

            <motion.p
              variants={fadeUp}
              custom={0.2}
              className="mx-auto mt-6 max-w-lg text-[15px] leading-relaxed text-text-2 sm:text-base"
            >
              Cadence organizes, repairs, and protects your DJ music
              library&nbsp;&mdash; safely. Built native for macOS. Designed for
              rekordbox and Serato workflows.
            </motion.p>

            <motion.div
              variants={fadeUp}
              custom={0.3}
              className="mt-9 flex flex-col gap-3 sm:flex-row sm:justify-center"
            >
              <Button href="/download" variant="primary" size="lg">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" className="-ml-0.5" aria-hidden="true">
                  <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z" />
                </svg>
                Download for macOS
              </Button>
              <Button href="/how-it-works" variant="secondary" size="lg">
                See How It Works
              </Button>
            </motion.div>
          </motion.div>

          {/* Layered screenshot composition */}
          <motion.div
            initial={{ opacity: 0, y: 60 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 0.45, ease }}
            className="relative mx-auto mt-16 max-w-[1060px] lg:mt-20"
          >
            {/* Main screenshot */}
            <div className="hero-screenshot-frame">
              <Image
                src="/screenshots/app-tracks.png"
                alt="Cadence — Unified track browser showing rekordbox and Serato libraries side by side with metadata columns"
                width={2672}
                height={1522}
                quality={95}
                priority
                sizes="(max-width: 768px) 100vw, (max-width: 1200px) 80vw, 1060px"
                className="block w-full"
              />
            </div>

            {/* Floating fragment — health panel (bottom-left) */}
            <motion.div
              initial={{ opacity: 0, y: 40, x: -20 }}
              animate={{ opacity: 1, y: 0, x: 0 }}
              transition={{ duration: 0.8, delay: 0.75, ease }}
              className="hero-fragment hero-fragment-left hidden md:block"
            >
              <Image
                src="/screenshots/app-health.png"
                alt="Library Health score panel"
                width={2672}
                height={1522}
                quality={90}
                sizes="320px"
                className="block w-full"
              />
            </motion.div>

            {/* Floating fragment — consolidator (top-right) */}
            <motion.div
              initial={{ opacity: 0, y: 40, x: 20 }}
              animate={{ opacity: 1, y: 0, x: 0 }}
              transition={{ duration: 0.8, delay: 0.9, ease }}
              className="hero-fragment hero-fragment-right hidden md:block"
            >
              <Image
                src="/screenshots/app-consolidator.png"
                alt="File consolidation preview panel"
                width={2672}
                height={1522}
                quality={90}
                sizes="280px"
                className="block w-full"
              />
            </motion.div>
          </motion.div>
        </motion.div>
      </section>

      {/* ─── 2. Social Proof Strip ────────────────────── */}
      <motion.section
        initial="hidden"
        whileInView="visible"
        viewport={{ once: true, margin: "-40px" }}
        variants={fadeUp}
        custom={0}
        className="border-y border-border-default bg-bg-surface px-6 py-10"
      >
        <div className="mx-auto max-w-5xl">
          <div className="flex flex-wrap items-center justify-center gap-8 sm:gap-12">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-text-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ff9f0a] shadow-[0_0_8px_rgba(255,159,10,0.4)]" />
              rekordbox
            </div>
            <div className="flex items-center gap-2.5 text-sm font-semibold text-text-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[#0a84ff] shadow-[0_0_8px_rgba(10,132,255,0.4)]" />
              Serato DJ
            </div>
            <span className="hidden sm:block h-4 w-px bg-border-default" />
            <div className="flex items-center gap-2.5 text-sm font-semibold text-text-2">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-text-3" aria-hidden="true">
                <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83" fill="currentColor"/>
              </svg>
              macOS Native
            </div>
            <span className="hidden sm:block h-4 w-px bg-border-default" />
            <div className="flex items-center gap-2 text-sm text-text-3">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-accent-green" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Apple-signed &amp; notarized
            </div>
          </div>
        </div>
      </motion.section>

      {/* ─── 3. Feature Showcase — File Consolidation ── */}
      <div className="section-glow-rose">
      <ShowcaseSection
        eyebrow="Flagship Feature"
        title="File Consolidation"
        tagline="One folder. Zero broken links."
        description="Scattered music files across random folders? Cadence moves everything into one organized folder by artist, then rewrites the paths directly inside your rekordbox and Serato databases. Your DJ apps never lose track of a file again."
        linkHref="/product/file-consolidation"
        linkLabel="Learn more"
        imageSrc="/screenshots/app-consolidator.png"
        imageAlt="Cadence File Consolidation — preview which files move before executing"
        accentColor="#E8A93E"
      />

      </div>

      {/* ─── 4. Feature Showcase — Unified View ─────── */}
      <ShowcaseSection
        eyebrow="Complete Overview"
        title="rekordbox + Serato in one window."
        description="Stop juggling apps. Browse your full collection from a single interface — see playlists, crates, metadata, and track counts side by side. Filter, sort, and jump between libraries instantly."
        linkHref="/product"
        linkLabel="Explore all features"
        imageSrc="/screenshots/app-tracks.png"
        imageAlt="Cadence — Unified track browser with metadata columns"
        reverse
        accentColor="#D85C74"
      />

      {/* ─── 5. Feature Showcase — Duplicate Finder ─── */}
      <div className="section-glow-indigo">
      <ShowcaseSection
        eyebrow="Smart Detection"
        title="Safe Duplicate Finder"
        tagline="Find doubles. Review first. Undo always."
        description="Cadence intelligently groups duplicates by match type — exact copies, same name different location, shared across platforms. Review every group, pick what stays, and clean up with confidence. Nothing touches your Trash without your say-so."
        linkHref="/product/duplicates"
        linkLabel="Learn more"
        imageSrc="/screenshots/app-health.png"
        imageAlt="Cadence — Smart duplicate detection grouping tracks by match type"
        accentColor="#6656B2"
      />

      </div>

      <hr className="section-divider" />

      {/* ─── 6. More Features — Grid ─────────────────── */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: "-60px" }}
          variants={staggerContainer}
          className="mx-auto mb-14 max-w-2xl text-center"
        >
          <motion.p
            variants={staggerItem}
            className="mb-3 text-xs font-semibold uppercase tracking-[0.15em]"
            style={{ color: "#C47AAC" }}
          >
            More Tools
          </motion.p>
          <motion.h2
            variants={staggerItem}
            className="text-3xl font-bold tracking-tight text-text-1 sm:text-4xl"
          >
            Everything your library needs
          </motion.h2>
          <motion.p
            variants={staggerItem}
            className="mt-4 text-[15px] leading-relaxed text-text-2"
          >
            Every tool includes preview, backup, and undo.
          </motion.p>
        </motion.div>

        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: "-40px" }}
          variants={{
            hidden: {},
            visible: { transition: { staggerChildren: 0.06, delayChildren: 0.15 } },
          }}
          className="feature-grid"
        >
          {secondaryFeatures.map((f, i) => {
            const color = brandColors[i % brandColors.length];
            return (
              <motion.div key={f.slug} variants={staggerItem}>
                <Link
                  href={`/product#${f.slug}`}
                  className="feature-grid-cell group block h-full"
                >
                  <div
                    className="mb-4 flex h-9 w-9 items-center justify-center rounded-lg transition-colors"
                    style={{
                      backgroundColor: `${color}12`,
                      color,
                    }}
                  >
                    {featureIcons[f.icon] ?? (
                      <span className="text-[10px] font-bold uppercase">
                        {f.icon.slice(0, 2)}
                      </span>
                    )}
                  </div>
                  <h3
                    className="text-sm font-semibold text-text-1 transition-colors"
                    style={{ ["--hover-color" as string]: color }}
                  >
                    {f.title}
                  </h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-text-2">
                    {f.description}
                  </p>
                </Link>
              </motion.div>
            );
          })}
        </motion.div>
      </section>

      <hr className="section-divider" />

      {/* ─── 7. Safety Section ───────────────────────── */}
      <section className="px-6 py-24 section-glow-indigo">
        <div className="mx-auto max-w-6xl">
          {/* Header */}
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-60px" }}
            variants={staggerContainer}
            className="mx-auto mb-14 max-w-2xl text-center"
          >
            <motion.p
              variants={staggerItem}
              className="mb-3 text-xs font-semibold uppercase tracking-[0.15em] text-accent-pink"
            >
              Safety First
            </motion.p>
            <motion.h2
              variants={staggerItem}
              className="text-3xl font-bold tracking-tight text-text-1 sm:text-4xl"
            >
              Every meaningful action is
              <br className="hidden sm:block" />
              previewed and reversible.
            </motion.h2>
          </motion.div>

          {/* Cards */}
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-40px" }}
            variants={{
              hidden: {},
              visible: { transition: { staggerChildren: 0.08, delayChildren: 0.1 } },
            }}
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            {([
              {
                icon: (
                  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                ),
                heading: "Preview Before Acting",
                body: "See exactly what will change before anything moves.",
                color: "#E8A93E",
              },
              {
                icon: (
                  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
                ),
                heading: "Automatic Backups",
                body: "Your library state is preserved before every operation.",
                color: "#D85C74",
              },
              {
                icon: (
                  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                ),
                heading: "Trash, Never Delete",
                body: "Removed files go to trash, not oblivion.",
                color: "#C47AAC",
              },
              {
                icon: (
                  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>
                ),
                heading: "Undo Everything",
                body: "Changed your mind? Roll it back completely.",
                color: "#6656B2",
              },
            ] as const).map(({ icon, heading, body, color }) => (
              <motion.div
                key={heading}
                variants={staggerItem}
                className="safety-card group"
                style={{ borderLeftWidth: 2, borderLeftColor: color }}
              >
                <div
                  className="mb-4 flex h-9 w-9 items-center justify-center rounded-lg transition-colors"
                  style={{ backgroundColor: `${color}15`, color }}
                >
                  {icon}
                </div>
                <h3 className="text-sm font-semibold text-text-1">{heading}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-text-2">{body}</p>
              </motion.div>
            ))}
          </motion.div>

          {/* Closing paragraph */}
          <motion.p
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-40px" }}
            variants={fadeUp}
            custom={0}
            className="mx-auto mt-14 max-w-2xl text-center text-sm leading-relaxed text-text-3"
          >
            We built Cadence for DJs who&apos;ve been burned before. The ones
            who&apos;ve lost cue points to a &ldquo;smart&rdquo; cleanup tool, or
            watched a folder reorganization break 200 playlists. Your years of
            collected music deserve better than crossed fingers and a prayer.
          </motion.p>
        </div>
      </section>

      {/* ─── 8. Stats & Trust ──────────────────────────── */}
      <section className="px-6 py-20 section-glow-rose">
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: "-60px" }}
          variants={staggerContainer}
          className="mx-auto max-w-4xl"
        >
          <div className="stats-bar">
            {([
              { number: "100%", label: "Non-destructive", color: "#E8A93E" },
              { number: "<50MB", label: "Lightweight", color: "#D85C74" },
              { number: "2", label: "DJ Platforms", color: "#C47AAC" },
              { number: "∞", label: "Undo History", color: "#6656B2" },
            ] as const).map((stat) => (
              <motion.div key={stat.label} variants={staggerItem} className="stat-item">
                <p className="stat-number" style={{ color: stat.color }}>{stat.number}</p>
                <p className="stat-label">{stat.label}</p>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </section>

      <hr className="section-divider" />

      {/* ─── 9. FAQ ──────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 py-24">
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: "-60px" }}
          variants={staggerContainer}
          className="mx-auto mb-12 max-w-2xl text-center"
        >
          <motion.p
            variants={staggerItem}
            className="mb-3 text-[11px] font-semibold uppercase tracking-[0.15em] text-accent-pink"
          >
            FAQ
          </motion.p>
          <motion.h2
            variants={staggerItem}
            className="text-3xl font-bold tracking-tight text-text-1 sm:text-4xl"
          >
            Questions? Answered.
          </motion.h2>
        </motion.div>
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: "-40px" }}
          variants={fadeUp}
          custom={0}
          className="faq-container mx-auto max-w-2xl"
        >
          <FAQ items={faqs} />
        </motion.div>
      </section>

      {/* ─── 10. Final CTA ───────────────────────────── */}
      <section className="relative px-6 py-28 text-center overflow-hidden">
        {/* Ambient glow */}
        <div className="cta-glow" aria-hidden="true" />

        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: "-60px" }}
          variants={staggerContainer}
          className="relative"
        >
          <motion.h2
            variants={staggerItem}
            className="gradient-text text-4xl font-extrabold tracking-tight sm:text-5xl"
          >
            Ready to perfect your library?
          </motion.h2>
          <motion.p
            variants={staggerItem}
            className="mx-auto mt-5 max-w-lg text-[15px] leading-relaxed text-text-2"
          >
            Download Cadence for macOS and experience a cleaner, faster,
            safer way to manage your DJ collection.
          </motion.p>
          <motion.div
            variants={staggerItem}
            className="mt-10 flex flex-col items-center gap-4 sm:flex-row sm:justify-center"
          >
            <Button href="/download" variant="primary" size="lg">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" className="-ml-0.5" aria-hidden="true">
                <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z" />
              </svg>
              Download for macOS
            </Button>
            <Button href="/pricing" variant="secondary" size="lg">
              View Pricing
            </Button>
          </motion.div>
          <motion.p
            variants={staggerItem}
            className="mt-4 text-sm text-text-3"
          >
            Currently in beta &middot; All features included &middot; No credit card
          </motion.p>
        </motion.div>
      </section>
    </>
  );
}
