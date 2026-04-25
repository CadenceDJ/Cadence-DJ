# Cadence — Sprint Backlog (Beta → GA)

> **STALE / LOW-TRUST as of 2026-04-25** — do not use as execution truth. The 2026-04-21 audit baseline is preserved in `plans/audit-2026-04-21-beta-readiness/` (still authoritative for that snapshot). The P0/P1/P2 sprint plan below has been superseded by the live sprint board in `plans/CADENCE-MASTER-STATUS.md` and the new 0.9.7 blocker list in `plans/audit-2026-04-25-pre-release/01-RISK-REGISTER.md` + `04-TRUST-FLOW-MAP.md`.
>
> **Authoritative for execution:** `plans/CADENCE-MASTER-STATUS.md` + `plans/audit-2026-04-25-pre-release/` + repo HEAD.
> **Hygiene record:** `plans/guidance-hygiene-2026-04-25/SOURCE-OF-TRUTH-MATRIX.md`.

> Single canonical source derived from the 2026-04-21 beta-readiness audit (9 files, 34 runtime screenshots, 6 subagent reports).
> Every item is code-proven or runtime-proven. No inference, no wishful thinking.
> This file supersedes the flat "what's next" narrative in `current-plan.md` for beta execution.

**Branch:** `main` · ahead of `origin/main` — verify: `git rev-list --count origin/main..HEAD` · **Version:** 0.9.6 (no bump)
**Audit source:** `plans/audit-2026-04-21-beta-readiness/`

---

## Severity Rubric

| Tier | Meaning | Gates |
|------|---------|-------|
| **P0** | Beta blocker — trust failure at flagship moment | Must clear before 0.9.7 tag |
| **P1** | Ship-worthy but landed ugly — pre-beta polish | Should clear before 0.9.7 tag |
| **P2** | 0.9.8+ polish / UX redesign | Post-beta public cycle |
| **P3** | Infrastructure / tooling / tech debt | Post-launch |
| **DEF** | Explicitly deferred post-launch | Tracked, not scheduled |
| **BLK** | Blocked on user / external input | Held with note |

---

## Sprint Map (release sequence)

| Sprint | Theme | State | Target cut |
|--------|-------|-------|------------|
| **S-0** | Trust-invariant repair (`2d2ebb8`) | ✅ DONE | — |
| **S-1** | Sync wedge polish + blocker clear (`906535d`) | ✅ DONE | — |
| **S-2** | Activity Handoff Visibility (`46ace2c`) | ✅ DONE | — |
| **S-3** | P0 trust-seam closure (6/6 in-scope) (`9e09961`) | ✅ DONE | — |
| **S-4** | P1 pre-beta polish (6 items) | ✅ DONE (4/4 closeable; 2 BLK) | 0.9.7 |
| **S-4.5** | Background-progress gap closure (`3a8c3ff` · `2b8ed70` · `63ee212`) | ✅ DONE | 0.9.7 |
| **S-5a** | Background/Activity/responsiveness (pre-release) | ⬜ PENDING | 0.9.7 |
| **S-5b** | LibraryCoherenceChip (post-release) | ⬜ PENDING | 0.9.8 |
| **S-6** | UX polish sweep (13 items) | ⬜ PENDING | 0.9.8 |
| **S-7** | Surface redesigns (7 items, F-1 → F-7) | ⬜ PENDING | 0.9.9+ |
| **S-8** | Test / build / CI infrastructure | ⬜ PENDING | 1.0 lead-in |
| **Release** | Version bump + universal build + notarize + Vercel Blob + GitHub Release | ⬜ PENDING | After S-4 |

---

## S-0 — Trust-invariant repair ✅ DONE (`2d2ebb8`)

| # | Item | Source |
|---|------|--------|
| 0.1 | 7 `reviewTarget "library"` → `"library-all"` (Review-button-blank-screen) | README-TR-1 |
| 0.2 | `cross_library_sync_execute` → `tokio::task::spawn_blocking` (async-runtime block) | README-TR-3 |
| 0.3 | `OrganizePanel.handleOrganize` partial-success → `markNeedsReview` (honesty) | README-TR-4 |
| 0.4 | `HealthPanel.handleResolveConflict` dispatches through Activity (single-row bypass) | README-TR-8, Sync-AR-1 |
| 0.5 | Rust test `test_batch_relocate_skips_nonexistent_paths` (was RED) | README-TR-2 |

**Verification:** `tsc` silent · `cargo test --lib` 61/0 (was 60/1) · `npm test` 10/0 · `cargo check` no new warnings.

---

## S-1 — Sync wedge polish + blocker clear ✅ DONE (`906535d`)

| # | Item | Source |
|---|------|--------|
| 1.1 | **B-1 cleared** `UpgradeGate` — removed `isSignedIn &&` redundancy; max users can now Sync | 08.A.B-1 |
| 1.2 | **B-2 cleared** Account panel — `auth.status !== "signedIn" && plan === "free"`; paid users see AccountPanel | 08.A.B-2 |
| 1.3 | **B-3 cleared** Raw FFmpegDemuxer error copy replaced with user-facing text | 09.A.B-3 |
| 1.4 | `Rekordbox` → `rekordbox` (2 sites, subtitle + scanning sub-label) | 08.B, 09.B |
| 1.5 | `VIEW_TITLES["export"]` = `"Export to USB"` added | 09.D |
| 1.6 | Direction cards reordered: `serato_to_rb` \| `bidirectional` [Recommended] \| `rb_to_serato` | 09.C, F-4 |
| 1.7 | "Both Ways" description grammar: "Sync missing" → "Add tracks missing from either library" | 09.B |
| 1.8 | `SourceChip` component — derives source from tab context (fixes `SR` on every To-Serato row) | 09.D |
| 1.9 | Footer action order corrected: Cancel left, Primary right (macOS native) | 09.C |
| 1.10 | Done-stage labels normalized: "Added to rekordbox", "Added to Serato", "Playlists synced" | 09.B, F-5 |
| 1.11 | Done-stage playlists count color: arbitrary pink → `var(--text-2)` | 09.D |
| 1.12 | Done-stage CTA: "Done" primary + "Sync Again" ghost (correct post-completion semantics) | 09.F-5 |
| 1.13 | `BetaNote` removed from SyncPanel (killed 2 of 3 redundant warnings) | 09.C |

**Verification:** `tsc` silent · `cargo test --lib` 61/0 · `npm test` 10/0.

---

## S-2 — Activity Handoff Visibility ✅ DONE (`46ace2c`)

**Goal:** when a user commits a long-running action, the app must immediately signal that the work was accepted, has moved into Activity, and the user can navigate away.

**Source:** `07-handoff-ux-audit.md`

### Layer 1 — Modal dismissal on dispatch

| # | Item | File | Line | Status |
|---|------|------|------|--------|
| 2.1 | `handleRemoveRefs` — `setRemoveDialog(null)` after `addTask` | `LibraryPanel.tsx` | 2013 | ✅ shipped |
| 2.2 | `executeTrash` — `setRemoveDialog(null); setCrossRefDialog(null)` after `addTask` | `LibraryPanel.tsx` | 2094 | ✅ shipped |
| 2.3 | `handleRestore` — (no change) | `BackupsPanel.tsx` | — | ⏭ not applicable — `confirmRestore` already cleared in onClick; `restoring` is per-row busy flag on the Restore button itself (correct behavior) |

### Layer 2 — Centralized "Running in Activity" toast

| # | Item | File | Status |
|---|------|------|--------|
| 2.4 | `taskCenterAPI.addTask` now fires `toast.info("Running in Activity", label)` on every dispatch | `AppShell.tsx:1066-1072` | ✅ shipped |

### Layer 3 — ActivityRunningBanner

| # | Item | File | Status |
|---|------|------|--------|
| 2.5 | New `ActivityRunningBanner` presentational component | `src/components/ActivityRunningBanner.{tsx,css}` | ✅ shipped |
| 2.6 | Render above `stage === "moving"` inline progress | `OrganizePanel.tsx` | ✅ shipped |
| 2.7 | Render above `dupPhase === "applying"` inline progress | `HealthPanel.tsx` | ✅ shipped |
| 2.8 | Render above `enrichPhase === "enriching"` inline progress | `BatchEnrichUI.tsx` | ✅ shipped |

**Preflight verified:** `removing` guard at `LibraryPanel.tsx:2881/2910/2912/2917` disables overlay-close, Cancel, and primary action while op is in flight — second-dialog-mid-op is impossible. Safe to dismiss the dialog at dispatch.

**Verification:** `tsc` silent · `cargo test --lib` 61/0 · `npm test` 10/0.

---

## S-3 — P0 trust-seam closure ✅ DONE (6/6 in-scope; 3.7 split → S-4)

Named-hole-in-Activity-invariant items closed. Cross-ecosystem atomicity improved (Serato-first gating). Async-runtime blocking removed from `consolidation_execute`. Silent-swallow on crate writes replaced with checked writes + truthful counters.

| # | Severity | Item | Evidence | Status |
|---|----------|------|----------|--------|
| 3.1 | P0 | `StoresPanel.applyTagEdits` → `publish_tags_to_*` routed through Activity with truthful per-side reporting (updated=0 surfaced as side-failure) | `StoresPanel.tsx` | ✅ |
| 3.2 | P0 | `src/lib/enrichment.ts` — new `applyEnrichmentActivity` exposes Activity lifecycle; BatchEnrichUI 3 call sites switched | `enrichment.ts`, `BatchEnrichUI.tsx` | ✅ |
| 3.3 | P0 | `LibraryPanel` statusbar Analyze — Activity task + `batch-analyze-progress` listener + markCompleted/markFailed | `LibraryPanel.tsx:2635-` | ✅ |
| 3.4 | P0 | `batch_resolve_sync_conflicts_inner` — Serato-first; "both"-target RB writes gated on per-path Serato success; structured counters `{ resolved, rb_resolved, serato_resolved, errors }` (additive, backward-compatible) | `health_commands.rs` | ✅ |
| 3.5 | P0 | Serato crate writes checked; errors push to `result.errors`; `playlists_synced` only increments on full append-or-rename success; `.tmp` cleaned up on failure | `lib.rs:5637-` | ✅ |
| 3.6 | P0 | `consolidation_execute` body wrapped in `tokio::task::spawn_blocking` (mirrors S-0 `cross_library_sync_execute` pattern) | `lib.rs:5178-` | ✅ |
| 3.7 | P0 | **B-4** Missing Tags selection state — verified at HEAD: row checkboxes → `hasMultiSelect` → selection count + action bar are already correctly wired. Runtime B-4 observation was a mock-IPC artifact. Redesign "Complete your metadata" stays in F-2 (S-7). | `HealthPanel.tsx:194,1260`, `HealthDrillComponents.tsx:93-143` | ✅ code-proven wired — deferred to S-4 as audit-close item |

**Acceptance met:** every long-running remediation dispatches through Activity; `playlists_synced` matches written crates; no `async fn` does sync `std::fs`/`rusqlite` on flagship commands.

**Verification:** `cargo check` clean (no new warnings); `cargo test --lib` 61/0; `npm test` 10/10; `tsc --noEmit` silent.

---

## S-4 — P1 pre-beta polish ✅ DONE (4/4 closeable; 2 BLK)

| # | Severity | Item | Evidence | Status |
|---|----------|------|----------|--------|
| 4.1 | P1 | **Cloud direction canon decision** — `cloudBackup.ts:4` binds to cadencedj.com/r2, brain says iCloud — user must decide | README-TH-10 | **BLK** until user clarifies |
| 4.2 | P1 | **Auth retest** 3-method (email+pw, Apple, Google) on signed-installed binary | current-plan.md Open | **BLK** on credentials + Turnstile + Tauri |
| 4.3 | P1 | Cold-start full-Vec IPC — `Promise.allSettled` already in `preloadAll`; Splash waits on `onPreload` before showing "Let's Go" | `App.tsx:278-306`, `Splash.tsx:81` | ✅ code-proven audit-close |
| 4.4 | P1 | XML button hidden behind `import.meta.env.DEV` (prod-invisible, code intact); doRestore copy fixed — `rekordboxBackupDir` branch now correctly describes DB backup path, not stale XML flow | `HealthPanel.tsx:1752, 2274` | ✅ |
| 4.5 | P1 | `applyBucket`/`applyDupActions` both correctly push invoke errors into `res.errors` and feed `markNeedsReview` — parity with OrganizePanel confirmed | `HealthPanel.tsx:1980, 2099` | ✅ code-proven audit-close |
| 4.6 | P1 | `onRefreshCounts?.()` added to `handleResolveConflict` success path; added to `useCallback` deps | `HealthPanel.tsx:729, 751` | ✅ |
| 4.7 | P1 | `hasMultiSelect` includes `health-missing-tags` at line 195; batch-bar renders at line 1260 — selection state correctly wired at HEAD | `HealthPanel.tsx:195, 1260` | ✅ code-proven audit-close |

**Acceptance:** all 4 closeable P1 items closed; 4.1 and 4.2 remain BLK with owner.

---

## S-5a — Background/Activity/responsiveness (pre-release)

Background execution integrity, Activity Center queue clarity, and no-hang responsiveness are pre-release product contract — not cosmetic polish. A product that cannot surface queue state at scale or stop a wrong-click 187-track cleanup is not shippable.

| # | Severity | Item | Evidence | Est. |
|---|----------|------|----------|------|
| 5.2 | P1 | Activity UI summary header (N running · N need review · N done) + virtual scroll above 20 tasks — without this, review-needed items are buried off-screen at scale | README-TH-17 | M (~120 LOC) |
| 5.3 | P1 | **Cancellation primitive** — any long-running Rust command; a wrong-click 187-track cleanup currently cannot be stopped after dispatch | README-TH-16, TR-12 | L (Rust + UI wiring) |

**Prerequisite:** S-3 and S-4.5 closed (invariants proven, background dispatch patterns established).

---

## S-5b — LibraryCoherenceChip (post-release)

| # | Severity | Item | Evidence | Est. |
|---|----------|------|----------|------|
| 5.1 | P2 | **AppShell `LibraryCoherenceChip`** — "Synced Xh ago" / "Synced Nd ago" amber ≥7d — writes localStorage inside `SyncPanel.handleSync` clean-success branch | current-plan.md "Next highest-value", Sync-TR-3 | M (~80 LOC) |

**Prerequisite:** S-3 closed (ambient signal inherits honesty from complete invariant).

---

## S-6 — UX polish sweep (13 items — fine-grained design debt)

| # | Severity | Item | Evidence |
|---|----------|------|----------|
| 6.1 | P2 | Typography tokens not adopted — 841 hardcoded font-sizes (40 sub-12px) | README-TH-21, 09.D |
| 6.2 | P2 | Theme color tokens not adopted — 744 hardcoded hex colors | README-TH-21 |
| 6.3 | P2 | Sidebar density — 20+ entries flat, 7 Health children not grouped | README-TH-22, 09.E |
| 6.4 | P2 | 📊 emoji in `InsightsPanel.tsx:42` — breaks SVG icon discipline | 09.D |
| 6.5 | P2 | 9px "Coming Soon" pill in `Onboarding.tsx:572` — below stated 12px floor | README-DQ |
| 6.6 | P2 | Backdrop blur on modals — thinner than native macOS (Spotlight/Raycast/QuickTime) | 09.D |
| 6.7 | P2 | Primary CTA sizing 163×42 / 140×42 — too small for commit moment | 09.D |
| 6.8 | P2 | Row dividers too thin — table structure disappears at real monitor distance | 09.D |
| 6.9 | P2 | Title treatment varies — Sync Conflicts amber-gradient vs Low Quality/Missing Tags plain white | 09.D |
| 6.10 | P2 | Camelot key color coding absent in Sync preview (live in Library) — same field, two treatments | 09.D |
| 6.11 | P2 | Source chip has 3 treatments — gray text `SR/RB` vs colored pills vs Low Quality form | 09.D |
| 6.12 | P2 | Beta feedback banner persists on Done hero + Overview "Looking Good" + workflow surfaces | 09.C |
| 6.13 | P2 | Timestamps — "3d ago" ad nauseam on Backups; no hover precision (DJ pre-gig needs it) | 09.D |

---

## S-7 — Surface redesigns (7 redesigns, F-1 → F-7)

| # | Sev | Surface | Redesign scope | Source |
|---|-----|---------|----------------|--------|
| 7.1 | P2 | **Low Quality → "Quality Coach"** | Priority-first diagnostic: stat header + threshold slider + priority formula (play_count × bitrate_gap × prep_bonus × rating_bonus) + per-row "Find high-quality" linking to Music Stores + bulk replace wizard with cue-preservation badge + competitive "vs industry" | 09.F-1 |
| 7.2 | P2 | **Missing Tags → "Complete your metadata"** | Rename surface; floating action bar on selection; per-row identity-verified candidate preview; AcoustID + 2-of-(Beatport/MusicBrainz/Discogs/AcoustID) multi-provider rule; derivative-cap 0.4 enforcement; title-cleanup rules (strip "01 - ", normalize "(feat. X)", preserve version markers); cue-preservation badge; why-it-matters band | 09.F-2 |
| 7.3 | P2 | **Feedback → conversational** | Single-column; TYPE as chip row with filled-amber selection state; per-TYPE contextual fields (bug: what were you doing / what happened / repro; feature: problem + description; design: screen picker); shrink textarea to 200-300px | 09.F-3 |
| 7.4 | P2 | **Sync pick → unified direction picker** | Collapse ecosystem picker + direction cards into one picker; one close-the-apps warning (not three); MAX FEATURE pill gone for max users; authentic rekordbox + Serato brand marks | 09.F-4 |
| 7.5 | P2 | **Sync Done → bid-worthy polish** | Elapsed time `✓ Synced in 4m 12s`; uniform count colors (white big, colored small labels); Reveal in Finder on backup paths; drawer "View what changed"; beta banner dismissed on this screen | 09.F-5 |
| 7.6 | P2 | **Account — split from signin** | Already partially addressed in S-1 B-2; verify profile/subscription/device-list/billing surface for signed-in paid users | 09.F-6 |
| 7.7 | P2 | **Backups → Time Machine-grade** | Visual timeline scrubber; LATEST badge on newest; Restore button AMBER (not green); per-row Reveal in Finder + timestamp hover; Clean Up clarifies which backups will be removed | 09.F-7 |

**Order recommendation:** F-2 (Missing Tags is primary wedge) → F-4 + F-5 (Sync polish) → F-1 (Low Quality) → F-7 (Backups) → F-3 (Feedback) → F-6 (Account).

---

## S-8 — Test / build / CI infrastructure (P3 — post-beta)

| # | Item | Evidence |
|---|------|----------|
| 8.1 | Test culture absent — 1 test file × 10 assertions vs 70 source files (<1% meaningful) | README-TH-18 |
| 8.2 | No coverage tool configured — architecture debt "2% → 60% coverage" understates reality | README-BV |
| 8.3 | `cargo-audit` not installed — `npm run audit:cargo` silently fails | README-TH-19 |
| 8.4 | Vite bundle 814 kB unsplit (gzip 217 kB) — over 500 kB warning | README-TH-20 |
| 8.5 | 2 bundled `.wav` assets at ~1.6 MB + ~1.8 MB shipped inside `dist/assets/` | README-TH-20 |
| 8.6 | No ESLint, Prettier, husky, `.github/workflows/` | README-TH-18 |
| 8.7 | E2E scaffold — Playwright for web half + Tauri test harness for deep-link receipt (auth round-trip) | current-plan Open |
| 8.8 | Rust `#[cfg(cargo-clippy)]` → `#[cfg(clippy)]` cleanup — 12 first-party cfg warnings | README-TH-CM |
| 8.9 | 57 clippy warnings (30 autofix) | README-BV |

---

## P2 / Long-tail — deeper engine work

| # | Item | Evidence |
|---|------|----------|
| 9.1 | Conflict detection model — only 5 fields (title, artist, bpm, key, genre); misses album/comment/label/remixer/year/rating/cue points/hot cues/loops/waveforms/grid/color tags | Sync-CDM, README-TH-12 |
| 9.2 | Conflict model treats "one side blank" as non-conflict — misses data-gap case | Sync-CDM |
| 9.3 | Two path-normalization functions — `get_sync_conflicts_detailed_inner` lowercase vs `cross_library_sync_preview_inner` `normalize_path` — can disagree | README-TH-13, Sync-CDM |
| 9.4 | `batch_analyze_tracks` as one sync `fn` — serializes all tracks on a single blocking thread | README-TH-23 |
| 9.5 | BatchEnrich apply has no undo primitive | README-TH-25 |
| 9.6 | RB chunk-commit continues on per-row error — "12 added" may mean 11 real + 1 in errors array | Sync-WPV |
| 9.7 | Health-Sync integration disjoint — count stale-cached, drilldown uses fresh data | Sync-HS |
| 9.8 | Sync runs Serato-then-rekordbox serial — no `tokio::try_join!` | README-BR |
| 9.9 | Features vs Lexicon DJ / rekordbox / Serato: waveform zoom glitchy, no in-deck cue editor, no loop editor, no beatgrid anchor+scale, no BPM halve/double surface | 09.G |
| 9.10 | Cadence-owned analysis engine (vs reusing rekordbox/Serato waveforms) | DEF — post-launch |

---

## DEFERRED (explicitly not-this-cycle)

- `export_rekordbox_cleanup_xml` button removal — post-launch per 2026-04-18 decision
- `reviewTarget` precision tightening beyond the `"library"` fix — covered in S-0, further precision is non-blocking
- Community / Practice / Insights / Stores deepening
- Cadence-owned analysis engine
- Traktor / Engine DJ support
- Windows / multi-device sync / cloud library

---

## BLOCKED

| # | Item | Blocker |
|---|------|---------|
| B.1 | iCloud Drive backup implementation (4.1 cloud) | Code work — new Rust commands + BackupsPanel rewiring |
| B.2 | Provider link fix (4.1 auth) | Code work — `linkProvider()` + server `/api/account/link-oauth` |
| B.3 | Auth retest 3-method (4.2) | Requires signed notarized binary + user-supplied test (Tauri: no computer-use) |
| B.4 | Activity UI summary header + virtual scroll (5.2) | Code work |
| B.5 | Cancellation primitive (5.3) | Code work — Rust abort signal wiring |

---

## Release Gate Checklist (0.9.7 beta)

**Cannot cut until:**
- [x] S-2 Activity Handoff Visibility closed
- [x] S-3 P0 trust-seam closure — 6/6 in-scope items closed; 3.7 code-proven wired, audit-close item moved to S-4
- [x] S-4 P1 — 4.3/4.4/4.5/4.6/4.7 closed; 4.1 + 4.2 remain BLK (user-gated)
- [ ] S-4 4.1 Cloud canon: iCloud Drive backup implemented + R2 path removed/gated
- [ ] S-4 4.1 Auth link: `linkProvider()` wired with bearer token; AccountPanel line 715 fixed
- [ ] S-4 4.2 Auth retest: 3-method (email, Apple, Google) on notarized binary — 3 confirmation screenshots
- [ ] S-5a 5.2 Activity UI: summary header + virtual scroll above 20 tasks
- [ ] S-5a 5.3 Cancellation primitive: at minimum one abort signal on highest-risk long-running command
- [ ] `tsc --noEmit` silent
- [ ] `cargo test --lib` pass
- [ ] `npm test` pass
- [ ] `cargo check` no new warnings
- [ ] `npm run build` succeeds
- [ ] Write 0.9.7 changelog entry in `src/changelog.ts` (Tesla/Apple style — features first; covers S-0–S-4 work)
- [ ] Version bump 0.9.6 → 0.9.7: `VERSION` · `package.json` · `src-tauri/Cargo.toml` · `src-tauri/tauri.conf.json` · `src/changelog.ts` · `.context/TRUTH.md` (`Cargo.lock` + `package-lock.json` auto-update)
- [ ] Universal build
- [ ] Notarize + staple
- [ ] Upload to Vercel Blob
- [ ] GitHub Release v0.9.7 with user-facing changelog (Tesla/Apple style — features first)

**Pre-check snapshot (verified at `63ee212`):** tsc silent · cargo test 61/0 · npm test 10/10 · cargo check 13 pre-existing warnings (0 new)

---

## Drift-Control Rules

1. **No item moves to DONE without a commit SHA + verification method.**
2. **No sprint starts without the plan skill output approved.**
3. **No scope creep mid-sprint.** A new finding becomes a new item, not a sprint expansion.
4. **BLK items are dated.** If an item has been BLK >7 days, escalate — the blocker itself is likely the work.
5. **Every sprint ends with the gate checklist re-scored, not a "we did some stuff" summary.**
6. **`PICKUP.md` is updated every session.** `current-plan.md` is the narrative; this file is the board.

---

## Sources (reference)

- `01-sync-coherence.md` — Sync surface truth (write-path verdict per ecosystem, conflict model, activity routing holes)
- `02-health-activity-routing.md` — Health + Activity routing coverage
- `03-library-backups-enrich.md` — LibraryPanel / BackupsPanel / Enrich / restore-undo
- `04-design-native-quality.md` — typography, tokens, native macOS quality
- `05-responsiveness-blocking-risk.md` — non-blocking matrix, async-runtime hazards, cancellation gap
- `06-test-build-health.md` — tsc/cargo/npm verification matrix
- `07-handoff-ux-audit.md` — Activity Handoff Visibility sprint spec
- `08-runtime-ux-audit.md` — first runtime walkthrough (20 shots, B-1 + B-2 original)
- `09-deep-runtime-ux-audit.md` — full A→Z runtime (34 shots, per-surface critique, F-1 → F-7 redesigns)
- `README.md` — synthesis (What Is Strong, What Is Thin/Risky, Trust Risks, Product-Truth Mismatches, Beta Readiness Judgment)
