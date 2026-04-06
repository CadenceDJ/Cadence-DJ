# Architecture Proposals for Cadence

These proposals emerged from the full-spectrum excellence audit. Each requires approval before implementation. None are blocking the beta, but all would significantly improve long-term velocity and quality.

---

## Proposal 1: Typed Tauri API Layer

**What:** Create `src/api/tauri.ts` — a single typed module wrapping all 35 Tauri invoke commands with TypeScript interfaces for parameters and return types.

**Why the current approach is limiting:**
- 67 raw `invoke()` calls scattered across 20 files
- Zero compile-time safety on command names or parameters
- Typos caught only at runtime → DJ sees cryptic errors
- Each callsite implements its own error handling
- Impossible to audit the full API surface at a glance
- Breaking Rust-side changes cascade silently

**What this improves:**
- Type-safe calls with IDE autocomplete
- Centralized error handling (catch → toast pattern)
- Single file to audit for Rust↔JS contract
- Foundation for API versioning
- Makes testing dramatically easier (mock TauriAPI)

**Effort:** ~200 lines new code + gradual migration of 67 callsites
**Risk:** Low — purely additive, migrate incrementally
**When:** Post-beta sprint 1

---

## Proposal 2: Extract Monolith Components

**What:** Split the 3 largest components into focused sub-components:

| Current | Lines | Split Into |
|---------|-------|-----------|
| LibraryPanel.tsx | 3,263 | LibraryTable, LibraryDeck, LibraryPreview, useLibraryState |
| HealthPanel.tsx | 2,570 | HealthScan, DuplicateReview, HealthMetrics, useHealthState |
| AppShell.tsx | 2,141 | AppNavigation, AppShellState, panel routing stays in shell |

**Why:** Files over 1000 lines are hard to navigate, slow to load in IDE, and merge conflicts are frequent. The 3 monoliths contain unrelated concerns mixed together.

**Effort:** 3-5 days of careful extraction
**Risk:** Medium — must preserve all existing behavior. Tests would catch regressions but coverage is low.
**When:** Post-beta sprint 1-2

---

## Proposal 3: Shared Component Library

**What:** Extract 5 patterns re-implemented across 7+ files:

1. `VirtualTable` — scrollable list with overscan, height tracking, ResizeObserver
2. `Modal` — overlay + content + close + escape handling
3. `FilterChips` — toggleable chip row with active state
4. `ProgressRing` — SVG circular progress with score color tiers
5. `lib/formatters.ts` — formatSize, formatDate, relativeTime

**Why:** 7 files re-implement virtual table logic. 5+ files re-implement modals. Code duplication means fixing a bug requires updating multiple files.

**Effort:** 2-3 days
**Risk:** Low — extract, don't rewrite
**When:** Post-beta sprint 1

---

## Proposal 4: CSS Token System

**What:** Move hardcoded color values, shadow scales, and spacing into centralized CSS custom properties. Eliminate 715 `[data-theme="light"]` override duplications.

**Why:** Same color (#E8A93E) defined ~15 times in different files. Updating brand color requires 20+ file changes. Light theme is brittle — every component needs parallel selectors.

**Effort:** 2-3 days
**Risk:** Medium — widespread changes, needs careful visual verification
**When:** Post-beta sprint 2

---

## Proposal 5: Test Infrastructure

**What:** Add vitest for frontend unit/component tests + Playwright for E2E.

**Current coverage:** ~2% (135 LOC of frontend tests, 61 Rust unit tests)

**Target:** 60% on critical paths:
- 20 unit tests for lib utilities (1-2 days)
- 15 component tests for shared patterns (2-3 days)
- 5 E2E tests for critical user flows (2-3 days)

**Why:** No safety net for regressions. Every change is tested manually or not at all.

**Effort:** 5-8 days total
**Risk:** Low — additive
**When:** Post-beta, ongoing

---

## Recommended Sequence

```
Sprint 1 (post-beta feedback):
1. Typed Tauri API layer (foundation)
2. Shared component extraction (VirtualTable, Modal, FilterChips)

Sprint 2:
3. Monolith extraction (LibraryPanel, HealthPanel, AppShell)
4. CSS token system

Ongoing:
5. Test coverage (progressive, not big-bang)
```
