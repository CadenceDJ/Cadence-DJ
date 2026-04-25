# Subagent 4 — Design + Native macOS Quality

**Focus:** Apple-native macOS feel. Typography, spacing, motion, glass/blur, panel depth, Commander, Onboarding, native chrome, clutter.
**Method:** Code-proven + CSS-proven. Runtime perception NOT observed (Tauri no-computer-use).

---

## AppShell coherence verdict: **COHERENT** (with one structural weakness)

Evidence:
- `src/AppShell.tsx:1` — 2,299 lines. Single file owns sidebar, topbar, main routing, keyboard shortcuts, tracks/playlists, shortcut overlay. Single orchestrator is intentional, not patched.
- `src/AppShell.css` — **1,448 lines**. Disciplined for a shell.
- Sidebar structure is clearly grouped: Library switcher → Library group → Health group → Perform group (Set Builder / Practice / USB Export) → Sync (top-level) → Community → bottom-pinned Account / Backups / Feedback / Settings / Sign Out (`AppShell.tsx:1137–1544`).
- **Weakness**: the sidebar carries **13 surfaces**: Library, Recently Added, Stores, Library Health, Overview, Missing Files, Duplicates, Low Quality, Missing Tags, Stale Tracks, Sync Conflicts, Organize Files, Set Builder, Practice, USB Export, Sync, Community, Account, Backups, Feedback, Settings. Health sub-nav has 7 children flat. A DJ seeing 20+ entries at rest will flinch — this is the "everything is primary" trap.

Runtime-proven: **not observed** (cannot render). Code-proven: confirmed by nav array scan.

---

## Typography verdict: **DISCIPLINED with residual drift**

Evidence:
- Token system exists — `AppShell.css:70–80` defines `--text-xs` through `--text-5xl`, line-heights, `--font-mono`. **Floor explicitly documented at 12px**.
- **841 hardcoded `font-size` values still present.** Token vars (`--text-*`) are defined but barely consumed — only 4 hits for `--font-mono`, zero for `--fs-` / `--text-lg` at call sites.
- Distribution: 13px (327), 12px (319), 14px (41), 11px (29), 10px (7), **9px (3), 8px (1)**. Sub-12px = **40 occurrences** across `InsightsPanel.tsx:128` (`fontSize: 9` for Camelot labels), `Onboarding.tsx:572` (9px "Coming Soon" pill), `health-next/LibraryHealth.css`, `LibraryPanel.css`, etc.
- Tokens are nominally defined but disconnected from the codebase.

Hierarchy is consistent: panel titles land at 18–22px across `HealthPanel.css:273 (19px)`, `InsightsPanel` (hero 28–40px), `LibraryHealth.css:400 (28px)`, `BackupsPanel.css` (same pattern). Body is overwhelmingly 13px. That consistency is real, but via repetition, not via tokens.

Code-proven.

---

## Spacing + theme duplication

- Spacing scale exists: `AppShell.css:87–93` (`--space-xs` through `--space-3xl`), adopted inconsistently in panels (`AccountPanel.css:50`, `SyncPanel.css:33–272`, etc.). Most `padding: Xpx Ypx` remain literal.
- Radius tokens `--radius-sm/md/lg` adopted in ~30 places; still many literal `border-radius: 8px / 12px`.
- **Theme duplication: 744 hex colors in src/**. Top offenders are brand colors (#E8A93E 102×, #D85C74 88×, #6656B2 55×) — these should be `var(--accent-*)` and aren't. The `#07070d` base appears only 9 times (good), but rgba black variants (`rgba(0,0,0,0.06)` 144×, `rgba(0,0,0,0.04)` 99×, `rgba(0,0,0,0.08)` 88×) suggest ad-hoc shadow/separator work rather than a `--divider-*` token pass.

Code-proven.

---

## translateZ compliance: **FULL COMPLIANCE**

All 8 occurrences:
- `src/App.css:66–67` — documentation comment explicitly naming the rule
- `src/App.css:75–76` — scoped to animation classes only (`[class*="vinyl"]`, `[class*="spin"]`, `[class*="ring"]`, `[class*="progress"]`, `[class*="bar-fill"]`, `.screen-transition`)
- `src/App.css:89` — `#root` containing block (architectural, not nav/playlist)
- `src/Splash.css:49, 110, 368` — splash orbs + rings (animation only)
- `src/Splash.tsx:109` — splash glow tracking mouse (animation only)

`.nav-item`, `.playlist-item`, `.toolbar` — **zero hits**. No violations. This hard rule is fully upheld.

Code-proven.

---

## Motion verdict: **INTENTIONAL, NOT GIMMICKY**

- 281 `transition:` rules; 76 `@keyframes`. Volume is real, but durations cluster at `0.15s (173×)`, `0.2s (51×)`, `0.3s (30×)` — tight and purposeful.
- `prefers-reduced-motion` respected in **14 files** including `AppShell.css`, `Commander.tsx:149` (`window.matchMedia("(prefers-reduced-motion: reduce)").matches` and the `cmd-overlay.no-motion` class that suppresses animation), `Splash.css`, `TaskCenter.css`, `Onboarding`-adjacent.
- No evidence of long/complex entrance choreography outside Splash, which is the one place it belongs.

Code-proven. Runtime-proven: not observed.

---

## Panel depth matrix

| Panel | LOC (tsx) | Visual | Functional | Verdict |
|---|---|---|---|---|
| LibraryPanel | 3,459 | Rich | Deep | **Earned** (primary surface) |
| HealthPanel | 2,900 | Rich | Deep | **Earned** |
| StoresPanel | 1,242 | Rich | Deep | **Earned** |
| AccountPanel | 995 | Rich | Deep | **Earned** |
| BackupsPanel | 759 | Rich | Deep | **Earned** |
| OrganizePanel | 714 | Rich | Deep (virtualized preview, conflict resolver) | **Earned** |
| SyncPanel | 588 | Rich | Deep | **Earned** |
| CommunityPanel | 511 | Present | Real — profile CRUD, `/social/sets` CRUD, discover feed, publish with play history (`CommunityPanel.tsx:170–198`). BUT requires backend + auth; feeds may be empty in practice | **Earned on paper, thin-until-populated** |
| PracticePanel | 425 | Present | Real — BPM/key analysis, cross-fade, transition scoring (`PracticePanel.tsx:60–104`) | **Earned** |
| PrepPanel | 340 | Present | Real — invokes `build_dj_set`, recomputes transitions on drag/remove | **Earned** |
| FeedbackPanel | 290 | Present | Form with categories | **Earned** |
| InsightsPanel | 221 | Rich (charts, histograms, Camelot segments) | Real — invokes `compute_dj_analytics`; shows genre / BPM / key / quality / completeness / sources / decades | **Earned** |
| ExportPanel | 203 | Present | USB export with disk selection | **Earned** |

`CommunityPanel` hides `<BetaNote>` but also uses `📊` emoji (`InsightsPanel.tsx:42`) and a `<div className="ip-empty-icon">📊</div>` — that emoji is the one non-native-feeling tell in Insights. Inconsistent with the SVG-discipline the rest of the app holds.

Code-proven.

---

## Commander verdict: **macOS-NATIVE FEEL**

Evidence `Commander.tsx:142–537`, `Commander.css:18`:
- Overlay + centered panel pattern (Raycast/Linear shape).
- Full a11y: `role="dialog"`, `aria-modal="true"`, `role="combobox"`, `aria-haspopup="listbox"`, `role="option"`, `aria-selected`, `aria-controls="cmd-list"` (`Commander.tsx:417–475`).
- Grouped results by category, keyboard nav (↑↓/Enter/Esc/Tab with focus trap).
- **Footer shows kbd hints**: `<kbd>↑↓</kbd> navigate`, `<kbd>↵</kbd> run`, `<kbd>esc</kbd> close` (`Commander.tsx:529–533`).
- `prefers-reduced-motion` honored (`Commander.tsx:149`, `cmd-overlay.no-motion`).
- Icons are hand-drawn SVGs at 14px viewBox, not emoji.

This is the single best-polished surface in the app. Code-proven.

---

## Onboarding / first-launch verdict: **NATIVE-FEELING**

Evidence `Onboarding.tsx:1–130, 285`:
- Uses `titleBarStyle: Overlay` from tauri.conf + a custom titlebar drag zone (`Onboarding.tsx:121–131, 285`). Native traffic lights visible.
- 9-step guided flow with feature-picker cards, detection, theme/density/key-format preferences. State is local — no web-modal feel.
- Bound to real detection (`onRequestPermissions`, `localDetected`).
- Has `auth` + `plan` integration inline so first-run and sign-in are one continuous surface.
- One thin spot: "Coming Soon" pill at 9px `Onboarding.tsx:572` — font too small and below the stated 12px floor.

Code-proven. Runtime-proven: not observed.

---

## macOS-nativity specifics

| Dim | State | Evidence |
|---|---|---|
| Titlebar | Overlay + hidden title + transparent + shadow | `tauri.conf.json:22–27` (`titleBarStyle: Overlay`, `hiddenTitle: true`, `transparent: true`, `shadow: true`, `decorations: true`). macOS-standard traffic-light positions preserved. |
| Menu bar | Real native menu | `lib.rs:5997–6050` — Cadence / Edit / View / Window / Help with About, Services, Hide, Hide Others, Show All, Quit; Undo/Redo/Cut/Copy/Paste/SelectAll; Fullscreen; Minimize/Maximize/Close; Help (F1). This is a proper macOS menu, not Tauri default. |
| Traffic lights | Standard positions (Overlay mode respects them) | Confirmed via titleBarStyle |
| Dark mode | **Forces dark** (with user override via settings) | Theme is controlled by `prefs.theme` `"dark"|"light"|"auto"`. `"auto"` respects `prefers-color-scheme` (`Onboarding.tsx:113–119`). Light theme present `AppShell.css:120–130`. Good — follows system when asked. |
| `macOSPrivateApi: true` | Enabled | `tauri.conf.json:13` |

Runtime-proven for menu items: **not observed** (can't screenshot). Code-proven.

---

## Cluttered surfaces

- Zero `TODO`/`FIXME`/`WIP`/`DRAFT`/`lorem`/`TBD` in user-visible copy (`src/` scan).
- Only **2 "Coming Soon" tells**: `InsightsPanel.tsx:56` "More detailed visualizations coming soon" inside `<BetaNote>` (acceptable, explicitly a beta surface); `Onboarding.tsx:572` dashed-border pill on coming-soon features (honest, labelled).
- `📊` emoji in `InsightsPanel.tsx:42` — one inconsistency in an otherwise SVG-pure icon system.
- No dev-mode chrome leaking. `import.meta.env.DEV` gates all `console.warn/error`.

Code-proven.

---

## Single biggest design trust risk right now

**Tokenized system exists on paper but is not adopted in the panels** — 841 hardcoded `font-size` values and 744 hardcoded hex colors mean any future global visual change (contrast refresh, re-branding, density shift) requires a 1,500-site edit. The app will drift the moment a designer touches it.

---

## Claim provenance

| Claim | Source |
|---|---|
| Panel counts, LOC | code-proven |
| translateZ compliance | code-proven (grep exhaustive) |
| Typography tokens / distribution | code-proven |
| Theme duplications | code-proven (744 hex, 625+ brand re-uses) |
| Motion discipline | code-proven (duration histogram + reduced-motion files) |
| Commander UX | code-proven |
| Menu bar / titlebar | code-proven (tauri.conf + lib.rs) |
| Dark-mode system follow | code-proven (matchMedia + `"auto"` theme) |
| Panel functional depth | code-proven (backend invoke calls + CRUD flows) |
| Cluttered surfaces / placeholder audit | code-proven |
| Hierarchy "scans at monitor distance" | **not observed** (requires render) |
| Contrast at runtime on real display | **not observed** |
| Sidebar actual density feel | **not observed** |
| Traffic-light behavior under window drag | **not observed** |
| First-run end-to-end feel | **not observed** |
