# Cadence UI/UX Audit — Apple-Quality Standard

## What Already Feels Strong
- Splash screen animation system (orbs, rings, shimmer, glare, reduced-motion)
- Design token system (3-tier border, 5-tier text, blur/radius/spacing scales)
- Commander palette (clean Spotlight analogy, keyboard nav, SVG icons)
- Library Health scan choreography (smoothed progress, card reveals, vinyl disc)
- Track list virtualization (35+ columns, resize, sort, picker, flex columns)
- Toast/notification system (type differentiation, history drawer, unread badge)

## Top 20 Issues (Priority Order)

1. CRITICAL: Beta Gate uses raw ⚠ emoji — App.tsx:345
2. CRITICAL: ErrorBoundary has zero brand presence — App.tsx:115-153
3. HIGH: Health drilldown title at 50% opacity — HealthPanel.css:396
4. HIGH: Health card values at 35% opacity (clean state) — HealthPanel.css:135-148
5. HIGH: Secondary button uses --border as bg (invisible) — HealthPanel.css:362
6. HIGH: Topbar has no glass material — AppShell.css:422
7. HIGH: Nav active state nearly indistinguishable from hover — AppShell.css:379
8. MEDIUM: CSS zoom for display size (non-standard) — App.tsx:202-205
9. MEDIUM: Library switcher wastes vertical space — AppShell.css:243-284
10. MEDIUM: Unicode symbol icons inconsistent weight/feel — AppShell.tsx:96-101
11. MEDIUM: Toggle on-state at 25% amber (imperceptible) — AccountPanel.css:198
12. MEDIUM: Onboarding uses separate color system — Onboarding.tsx:133-144
13. MEDIUM: PermissionsGate uses emoji instead of DJLogos — PermissionsGate.tsx:133,140
14. LOW: Splash wordmark padding hack — Splash.css:192
15. LOW: Settings paths use monospace breaking rhythm — SettingsPanel.css:128
16. MEDIUM: Notification drawer hardcoded top:44px — Toast.css:115
17. LOW: ScoreRing duplicated (HealthPanel vs LibraryHealth) — HealthPanel.tsx:109-112
18. LOW: BackupsPanel tab active state barely visible — BackupsPanel.css:41
19. LOW: Global loading/empty states unstyled — App.css:192-196
20. LOW: FeedbackPanel uses emoji for category icons — FeedbackPanel.tsx:34-38

## Critical Polish Blockers
1. Beta Gate emoji — every out-of-date user sees this
2. ErrorBoundary raw styles — crash screen has zero craft
3. Drilldown title opacity — most-used Health views barely readable

## Fastest High-Impact Wins (under 10 min each)
- Drilldown title opacity 0.50→0.85 (HealthPanel.css:396)
- Nav active left-border accent (AppShell.css:379)
- Secondary button bg fix (HealthPanel.css:362)
- Toggle on-state opacity 0.25→0.75 (AccountPanel.css:198)
- PermissionsGate emoji→DJLogos (PermissionsGate.tsx:133,140)
- Health card values 0.35→0.55 (HealthPanel.css:139)
- Topbar backdrop-filter blur (AppShell.css:422)

## System Consistency Gaps
- Icon system: 3 approaches (Unicode, emoji, SVG) — should consolidate to SVG
- Button tokens: 4 separate implementations across panels
- Panel header typography: inconsistent sizes and gradient treatment
- Active tab pattern: SettingsPanel animated pill vs BackupsPanel static border
- Light theme: minimally tested, onboarding uses divergent colors

## Recommended Polish Order
1. Critical: ErrorBoundary + Beta Gate (trust)
2. Readability: drilldown title, health cards, nav active (hierarchy)
3. Interaction: secondary buttons, toggles, notification drawer (correctness)
4. Native feel: topbar material, zoom implementation (macOS quality)
5. Consistency: icon system, button consolidation, ScoreRing extraction
6. Refinements: library switcher, onboarding colors, path fonts
