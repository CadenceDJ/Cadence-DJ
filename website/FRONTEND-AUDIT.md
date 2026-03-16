# Cadence Website — Frontend Design Audit

**Date:** 2026-03-16
**Scope:** Full marketing site at `/website/` — all public pages, components, design system

---

## Current State Summary

The site is a **clean dark marketing site** built with Next.js 16 + Tailwind 4 + Framer Motion. It's well-structured, accessible, and functional. The design system is consistent (CSS variables, Plus Jakarta Sans, 4-tier text hierarchy, brand accent colors). But from a **design impact** standpoint, it reads as competent rather than memorable — it looks like a good developer built it, not like a designer obsessed over it.

The site does NOT look bad. But for a product targeting DJs — a culture driven by aesthetics, performance, and taste — the current site undersells the product's personality.

---

## Page-by-Page Assessment

### Homepage (`/`)
**Rating: B+**
- Hero copy is strong ("Your library is your instrument")
- Layered screenshot composition with floating fragments is a good concept
- Parallax on scroll is tasteful and restrained
- Social proof strip is minimal and effective
- **Issues:**
  - Every section follows the same rhythm: pink eyebrow → bold title → gray body → link. Gets monotonous by section 3
  - Feature grid cells are small and text-heavy, no visual punch
  - Safety section cards all look identical — 4 cards in a row with no visual differentiation
  - Full-width screenshot section (section 8) feels like filler — no new information
  - Final CTA gradient text is the only real moment of brand personality on the whole page
  - No social proof beyond "Built for rekordbox / Serato / macOS" — no testimonials, user counts, or trust signals

### Product (`/product`)
**Rating: B-**
- Alternating text+screenshot layout is standard but works
- MacBook frame around hero screenshot is a nice touch
- **Issues:**
  - Every feature section is visually identical — just alternating left/right. No hierarchy between features
  - Screenshots are the only visual variety; the text blocks are all identical in structure
  - No interactive elements, no hover states on the feature sections
  - Final CTA is bare — just text + button, no atmosphere

### How It Works (`/how-it-works`)
**Rating: B-**
- Clean numbered steps with hover states
- Safety promise callout card is well-placed
- **Issues:**
  - Steps are just a vertical list of cards — no visual progression, no connecting line or flow
  - Page feels thin — could be a section on the homepage rather than its own page
  - No screenshots or visuals showing the actual workflow
  - CTA at bottom is completely plain

### Pricing (`/pricing`)
**Rating: B**
- Toggle between monthly/annual is clean with sliding indicator
- Pro plan elevated with ring + vertical offset
- **Issues:**
  - All three cards use ghost-variant CTAs — no visual emphasis on the recommended plan
  - "After beta" placeholder pricing looks unfinished
  - No feature comparison table for detailed comparison
  - Page feels sparse — just cards and small-text notes

### Download (`/download`)
**Rating: B+**
- Beta badge with pulse dot is polished
- Quick start steps with numbered circles are clear
- Gated behind auth with a graceful "You're on the list" fallback
- **Issues:**
  - Three stacked cards (Quick Start, What's New, System Requirements) feel like documentation, not a download page
  - No hero visual — the page is all text
  - Could feel more celebratory for users who got access

### Login / Signup (`/login`, `/signup`)
**Rating: B+**
- Clean centered card with ambient background glow
- OAuth buttons (Apple, Google) are well-styled
- Desktop app flow with success state + avatar is polished
- **Issues:**
  - Auth pages are solid but generic — could be any SaaS product
  - No brand personality in the auth flow

### Waitlist (`/waitlist`)
**Rating: B+**
- Success state with gradient text + colored stars is the most personality on the site
- **Issues:**
  - Form state is very plain — single input + button in a card
  - Could build more anticipation/excitement

### Changelog (`/changelog`)
**Rating: A-**
- Timeline with dots, version badges, and categorized items (highlights/improvements/fixes) is genuinely well-done
- Color-coded icons per category (pink stars, orange arrows, green checks)
- "Latest" badge on most recent entry
- **Issues:**
  - Minor: timeline dot alignment could be tighter

### Guides (`/guides/*`)
**Rating: Not audited** — SEO content pages, design is secondary

### Account / Admin pages
**Rating: Not audited** — internal tooling, separate concern

---

## Design System Assessment

### What's Working
- **Color tokens** are well-organized (bg-base through bg-elevated, text-1 through text-4)
- **Plus Jakarta Sans** is a solid brand font — characterful without being distracting
- **Motion tokens** (spring easing, 3 duration tiers) create consistent feel
- **Reduced motion** support is thorough
- **Accessibility**: skip-to-content, focus rings, ARIA attributes on menus
- **Responsive**: all pages handle mobile well

### What's Flat

1. **Typography lacks range.** Everything is Plus Jakarta Sans at similar weights. No display font for headlines, no variation in type treatment. Headlines are just bold + tight tracking. Compare to sites like Linear, Raycast, or Arc — they use type as a design element, not just information delivery.

2. **Color palette is underused.** The brand has 4 beautiful colors (Amber, Rose, Orchid, Indigo) but the site uses almost exclusively Rose (#D85C74) as `accent-pink`. The gradient appears only in `.gradient-text` on CTA headlines. The amber, orchid, and indigo exist in CSS but barely appear in the UI.

3. **Every surface looks the same.** GlassCard, showcase-panel, safety-card, feature-grid-cell, faq-container — they're all `bg-elevated + border-default + rounded corners`. No variety in surface treatment.

4. **No texture or atmosphere.** The background is flat #09090f everywhere. No subtle gradients, no grain, no depth. The hero-glow and cta-glow are so faint (5-6% opacity) they're barely visible.

5. **Animations are safe.** Fade-up with stagger is the only entrance animation used everywhere. No scroll-triggered reveals, no creative transitions, no micro-interactions beyond basic hover states.

6. **No visual storytelling.** The site tells you what Cadence does but never shows it in motion. No animated UI mockups, no before/after, no workflow visualizations.

7. **Buttons lack hierarchy.** Primary button is flat pink. No gradient button, no glow, no weight to the CTA. The brand gradient is never used on buttons despite being the strongest visual element in the brand kit.

---

## Priority Improvements

### Tier 1 — High Impact, Moderate Effort

| # | Area | What to Do |
|---|------|------------|
| 1 | **Hero section** | Add a subtle animated gradient mesh or brand-colored ambient light behind the hero. Increase glow opacity. Add grain texture overlay to the background. |
| 2 | **CTA buttons** | Use the brand gradient on primary buttons. Add a subtle glow/shadow matching the gradient. This is the single highest-ROI change. |
| 3 | **Section variety** | Break the eyebrow→title→body→link monotony. Use different section layouts: a stats counter bar, a full-bleed screenshot, an asymmetric layout, a floating card cluster. |
| 4 | **Brand colors** | Use all 4 brand colors throughout the site. Feature icons could each use a different brand color. Safety cards could have color-coded left borders. |
| 5 | **Homepage social proof** | Add a testimonial section, user count, or "trusted by X DJs" stat. Even a placeholder helps establish credibility. |

### Tier 2 — Elevated Craft

| # | Area | What to Do |
|---|------|------------|
| 6 | **Typography** | Add a display font for hero headlines (something with more personality). Keep Plus Jakarta Sans for body text. |
| 7 | **Background depth** | Add a very subtle noise/grain texture overlay to the base background. Consider a dark radial gradient on section backgrounds for depth. |
| 8 | **Feature grid** | Redesign feature grid cells with icons that have more visual weight. Consider a bento-grid layout with varying cell sizes. |
| 9 | **Scroll animations** | Add scroll-triggered reveals with more variety: scale-in, slide-from-side, opacity with blur. Use Framer Motion's viewport detection. |
| 10 | **Pricing page** | Add a feature comparison table below the cards. Use gradient border on recommended plan instead of just a ring. |

### Tier 3 — Polish & Delight

| # | Area | What to Do |
|---|------|------------|
| 11 | **Cursor effects** | Subtle gradient glow that follows the cursor on hover over cards |
| 12 | **Nav** | Add a subtle backdrop-blur + slight bg tint on scroll instead of just solid bg-base |
| 13 | **Footer** | Add social media links (Instagram, TikTok, X) — they exist in the brand kit but aren't in the footer |
| 14 | **How It Works** | Add a connecting visual element between steps (animated line, progress indicator). Add screenshots for each step. |
| 15 | **404 page** | If it doesn't exist, create a branded 404 page |
| 16 | **Page transitions** | Add smooth transitions between pages using Framer Motion's AnimatePresence |
| 17 | **Loading states** | Skeleton screens for auth-gated pages instead of blank states |

---

## Competitive Reference

Sites to study for elevation:
- **Linear** — dark theme done right, magnetic cursor effects, scroll-linked animations
- **Raycast** — bento grid, brand color variety, atmospheric backgrounds
- **Arc Browser** — playful typography, unexpected layouts, personality
- **Ableton** — music-industry aesthetic, editorial layouts, type-as-design
- **Native Instruments** — DJ/music industry, dark premium feel

---

## Summary

The Cadence website is **solid and functional** but **visually conservative**. It follows every dark-mode SaaS convention correctly without breaking any rules — and that's the problem. For a product in the DJ/music space, the site should feel like it has taste, rhythm, and confidence. The brand kit has all the ingredients (4 gorgeous colors, a strong gradient, a good font). The site just needs to use them more boldly.

**The single biggest opportunity:** Use the brand gradient on primary CTAs and increase the atmospheric depth of the background. These two changes alone would shift the feel from "clean SaaS" to "premium music tool."
