# Cadence Beta Master Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Take Cadence from verified Alpha to credible, shippable beta that serious DJs would trust with their real library.

**Architecture:** Tauri 2 + React 19 + Rust backend with 12 core modules, bundled sqlcipher, 22 tests, complete enrichment pipeline. 85 Tauri commands. 21,845-track library verified at 384ms load.

**Tech Stack:** Rust (rusqlite/bundled-sqlcipher, symphonia, lofty, chromaprint), React/TypeScript, Vite 7, Tauri 2

---

## A. Current Verified State (2026-03-25)

| Area | Status |
|---|---|
| Rust build | Passes, zero actionable warnings |
| TypeScript | `tsc --noEmit` passes |
| Tests | 22 passing (fingerprint, acoustid, derivative, enrichment, ANLZ, utils) |
| Runtime | App launches, loads 21,845 tracks + 454 playlists in 384ms |
| Rekordbox access | Bundled sqlcipher for all reads AND writes |
| ANLZ reuse | Verified — waveform, cues, beats, PCO2/PQT2 override |
| Enrichment pipeline | Fingerprint → AcoustID → derivative detection → suggestions → apply → audit |
| Health | Prioritized repair queue with 6 categories |
| Serato writes | Already atomic (tmp+rename) on all write paths |
| Missing Tags | Cleaned-title flow done end-to-end |
| Missing Files | Relocate wired end-to-end |
| Sync Conflicts | Per-field resolve wired end-to-end |
| Duplicates | Review/remove wired end-to-end |
| File Consolidation | Preview → execute → source DB path update |

### What is NOT done
| Gap | Type |
|---|---|
| 5 `alert()` calls in HealthPanel | UX blocker |
| 2 `confirm()` calls (HealthPanel, BackupsPanel) | UX blocker |
| 23 `sanitize_sql_string` callsites (13 not yet parameterized) | Safety debt |
| networkAnalyze6.db deletes have no transaction wrapper | Safety debt |
| Enrichment audit trail logs empty old_value | Data integrity |
| Fingerprint tests hardcode developer paths | Code quality |
| No keyboard track navigation (arrow keys) | DJ expectation gap |
| No panel exit animation | Premium UX gap |
| SyncPanel has no timeout/error recovery | UX reliability |
| No multi-column sort | Competitive gap |
| AppShell.tsx is 1,787 lines (god component) | Maintenance risk |

---

## B. Critical Blockers Before Credible Beta

These must be fixed. A serious DJ encountering any of these would stop trusting the app.

### B1. Replace `alert()` with Toast notifications
- **Why critical:** Browser-native `alert()` is the single most visible quality gap. Destroys macOS-native illusion. Every DJ notices.
- **Where:** `src/panels/HealthPanel.tsx` lines 461, 467, 495, 515, 546
- **Fix:** Route all 5 through existing `useToast()` hook (Toast component is 216 lines, already built)
- **Effort:** Small (30 min)
- **Files:** HealthPanel.tsx only

### B2. Replace `confirm()` with custom confirmation modal
- **Why critical:** Browser-native `confirm()` breaks native macOS feel on destructive actions
- **Where:** HealthPanel.tsx:530, BackupsPanel.tsx:135
- **Fix:** Build a thin `ConfirmModal` component (or inline a confirm-state pattern)
- **Effort:** Small-Medium (1 hour)
- **Files:** HealthPanel.tsx, BackupsPanel.tsx, possibly new component

### B3. Parameterize remaining SQL interpolation in rekordbox writes
- **Why critical:** 13 remaining `sanitize_sql_string` + `format!()` callsites in `publish_tags_to_rekordbox` and `cross_library_sync_execute`. The sanitizer has a keyword-bypass. Parameterized queries eliminate the entire surface.
- **Where:** lib.rs — `publish_tags_to_rekordbox` (~lines 5339-5450), `cross_library_sync_execute` (~lines 6634-6750), `ensure_rb_lookup` (~lines 6195-6224)
- **Fix:** Convert to `rusqlite::params![]` with `?N` placeholders (same pattern proven in `relocate_track`)
- **Effort:** Medium (2-3 hours — FK subquery pattern needs careful conversion)
- **Files:** lib.rs only
- **Risk:** HIGH — these are safety-critical writes to encrypted master.db. Must verify each conversion.

### B4. Wrap networkAnalyze6.db deletes in transaction
- **Why critical:** If interrupted mid-loop, analyze DB and master.db are out of sync
- **Where:** lib.rs `remove_rekordbox_track_refs_inner` (~line 4634-4646)
- **Fix:** Wrap the delete loop in `conn.execute("BEGIN")` / `conn.execute("COMMIT")`
- **Effort:** Small (15 min)
- **Files:** lib.rs only

### B5. SyncPanel timeout / error recovery
- **Why critical:** If `cross_library_sync_preview` stalls, the UI is permanently stuck in "scanning" with no way out except quit
- **Where:** SyncPanel.tsx ~line 87
- **Fix:** Add a 30-second timeout and an error/retry state
- **Effort:** Small (30 min)
- **Files:** SyncPanel.tsx only

---

## C. High-Value Beta Upgrades

These aren't blockers but significantly improve the product for the target audience.

### C1. Keyboard track navigation (arrow keys in library)
- **Why high-value:** Every DJ tool has this. Preparing for a gig means scanning tracks fast. Mouse-only is a deal-breaker for power users.
- **Fix:** Add ArrowUp/ArrowDown/Home/End/PageUp/PageDown handling to LibraryPanel's virtual scroll
- **Effort:** Medium (2 hours)
- **Files:** LibraryPanel.tsx

### C2. Panel exit animation (cross-fade)
- **Why:** Panel enter is a nice 0.22s fade+slide, but exit is instant. Creates perception of jank.
- **Fix:** CSS `animation` on panel unmount (or use a transition wrapper). Could use React's `key` prop with `animation-fill-mode: both` and a slight delay.
- **Effort:** Small (30 min)
- **Files:** AppShell.css

### C3. Fix enrichment audit trail — log actual old_value
- **Why:** DJ looking at audit trail after enrichment sees empty before-value for every change
- **Where:** lib.rs ~line 4552-4557
- **Fix:** Read current tag values from file before writing, pass to `log_applied_enrichment`
- **Effort:** Small-Medium (1 hour)
- **Files:** lib.rs

### C4. Move fingerprint tests to fixture-based
- **Why:** Hardcoded developer paths (`/Users/nadim/Music/...`) are embarrassing in a shared codebase and will fail on CI
- **Where:** core/fingerprint.rs lines 146-184
- **Fix:** Either commit a small test fixture audio file or gate as `#[ignore]` integration tests
- **Effort:** Small (30 min)
- **Files:** core/fingerprint.rs, possibly test fixtures

### C5. Health drilldown skeleton loading
- **Why:** Flash of empty → data when drilling into a health category. Should show skeleton placeholders.
- **Effort:** Medium (1-2 hours)
- **Files:** HealthPanel.tsx, HealthPanel.css

---

## D. Premium UX/Design Upgrades

These materially affect how the product is perceived. A DJ comparing Cadence to Lexicon or rekordbox notices these.

### D1. Sidebar selection indicator animation
- **Why:** Currently instant highlight swap. A smooth sliding indicator between nav items signals craft.
- **Effort:** Small (CSS + minor JS for position tracking)
- **Files:** AppShell.css, AppShell.tsx

### D2. Health card hover micro-interaction
- **Why:** Current hover is subtle opacity change. A gentle scale + glow would make the repair queue feel alive.
- **Effort:** Small (CSS only)
- **Files:** HealthPanel.css

### D3. Empty state design for panels with no data
- **Why:** Premium apps have designed empty states with clear next-action. Some Cadence panels show blank areas.
- **Effort:** Medium (per panel)
- **Files:** Multiple panels

### D4. Consolidation progress — smoother phase transitions
- **Why:** Current phase labels swap instantly. A calm cross-fade between phases signals control.
- **Effort:** Small
- **Files:** OrganizePanel.tsx, OrganizePanel.css

### D5. Replace brand gradient inline styles with CSS variable
- **Why:** `linear-gradient(135deg, #E8A93E, #D85C74, #6656B2)` appears 3x in inline JSX. Should be `var(--gradient-brand)`.
- **Effort:** Small (15 min)
- **Files:** App.tsx, AppShell.css (add variable)

---

## E. Competitive Gaps to Close

These are features competitors have that experienced DJs expect.

### E1. Multi-column sort (primary + secondary)
- **Why:** Rekordbox has this. DJs sort by BPM then key, or by artist then title. Single-column sort is limiting.
- **Effort:** Medium (2 hours)
- **Files:** LibraryPanel.tsx

### E2. Drag-to-reorder tracks within Cadence playlists
- **Why:** Rekordbox and Lexicon have this. Playlist curation requires reordering.
- **Effort:** Medium-High
- **Files:** LibraryPanel.tsx, lib.rs (playlist order persistence)

### E3. Inline waveform thumbnail per track row
- **Why:** Rekordbox shows a mini waveform per row. Visual scanning is faster.
- **Effort:** High (requires waveform data in track list, rendering optimization)
- **Files:** LibraryPanel.tsx, LibraryPanel.css, possibly lib.rs

### E4. BPM tap / halftime-doubletime in deck
- **Why:** Standard DJ tool feature for verifying/adjusting BPM
- **Effort:** Medium
- **Files:** LibraryPanel.tsx (deck section)

---

## F. Post-Beta Roadmap

Not for beta. Track for v1.0+.

| Feature | Why later |
|---|---|
| Real-time library monitoring (auto-detect changes) | Complex file watcher, not R1 |
| Batch enrichment queue (scan all Missing Tags) | Needs rate limiting, background worker |
| Beatport provider integration | External approval dependency |
| Mobile companion / remote | Separate product surface |
| Cloud sync between devices | Architecture decision needed |
| Plugin system | Post-v1 |
| Multi-user / team library sharing | Post-v1 |
| Custom analysis engine (beyond rekordbox ANLZ reuse) | Post-v1 |
| AppShell.tsx decomposition | Maintenance, not user-facing |
| LibraryPanel.tsx decomposition | Same |

---

## G. Recommended Execution Order

### Phase 1: Safety + Credibility (do first, no exceptions)
1. **B1** — Replace alert() with Toast ← START HERE
2. **B2** — Replace confirm() with custom modal
3. **B4** — Transaction wrap networkAnalyze6.db deletes
4. **B5** — SyncPanel timeout/recovery
5. **B3** — Parameterize remaining SQL (biggest effort in Phase 1)

### Phase 2: Premium Perception (immediately after safety)
6. **C2** — Panel exit animation
7. **D2** — Health card hover micro-interaction
8. **D5** — Brand gradient CSS variable
9. **D1** — Sidebar selection indicator animation
10. **C4** — Fixture-based fingerprint tests

### Phase 3: DJ Power Features (closes competitive gaps)
11. **C1** — Keyboard track navigation
12. **E1** — Multi-column sort
13. **C3** — Enrichment audit trail old_value
14. **C5** — Health drilldown skeleton loading

### Phase 4: Competitive Edge (strong beta, not minimum)
15. **E2** — Drag-to-reorder in playlists
16. **D3** — Empty state design
17. **D4** — Consolidation progress polish
18. **E4** — BPM tap in deck

---

## H. Milestone Batches

### Milestone 1: "Credible Beta" (Phase 1)
- **Tasks:** B1, B2, B3, B4, B5
- **Effort:** ~5-6 hours focused work
- **Risk:** B3 (SQL parameterization) is the highest-risk task — FK subqueries need careful conversion
- **Result:** No embarrassing UX gaps. No known safety holes. Ship-ready for trusted testers.

### Milestone 2: "Premium Beta" (Phase 1 + 2)
- **Tasks:** + C2, D1, D2, D5, C4
- **Effort:** ~3 hours additional
- **Risk:** Low — CSS and small component work
- **Result:** Looks and feels like a real product, not a prototype. Screenshots are convincing.

### Milestone 3: "DJ-Ready Beta" (Phase 1 + 2 + 3)
- **Tasks:** + C1, E1, C3, C5
- **Effort:** ~5-6 hours additional
- **Risk:** Medium — keyboard nav and multi-sort touch core LibraryPanel
- **Result:** Power users can work efficiently. Feature set meets DJ expectations.

### Milestone 4: "Competitive Beta" (all phases)
- **Tasks:** + E2, D3, D4, E4
- **Effort:** ~8 hours additional
- **Risk:** E2 (drag reorder) is complex
- **Result:** Clearly ahead of Lexicon in workflow quality. Competitive with rekordbox in library management.

---

## I. The Single Best Next Task

**B1: Replace all `alert()` calls with Toast notifications.**

Why:
- Highest-impact, lowest-risk change in the entire plan
- Toast component already exists (216 lines, `useToast()` hook ready)
- 5 callsites, all in one file (HealthPanel.tsx)
- Takes ~30 minutes
- Eliminates the single most visible "not premium" signal
- Every experienced DJ who opens Health will no longer see a browser alert dialog
- Zero backend changes, zero architecture risk

After B1, continue immediately to B2 (custom confirm modal), then B4 and B5 (small safety fixes), then tackle B3 (the biggest Phase 1 task).
