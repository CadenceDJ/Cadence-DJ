# Cadence — Master Status & Audit Summary

> **Supersession note (2026-04-25)** — specific numerics in this document have been re-measured fresh in `plans/audit-2026-04-25-pre-release/00-CURRENT-TRUTH.md` and `02-STRUCTURAL-INVENTORY.md`. Where a number here disagrees with that audit (e.g., `HealthPanel.tsx 2,570` actually 3,880; `841 hardcoded font-sizes` actually 975; `744 hex` actually 851; `67 raw invoke()` actually 160; `DangerConfirmModal · 5 destructive-confirm callers` actually 1), the audit wins. This document remains the primary canon for sprint structure and Release Gate, but consult `plans/audit-2026-04-25-pre-release/` for current verified counts, the 7 unresolved 0.9.7 blockers from A2.3 (no-addTask + unconditional markCompleted), and the 10-item rewrite watchlist for 1.0.

**Version:** 0.9.6 (0.9.7 gated — see Release Gate)  
**Last updated:** 2026-04-23  
**Audit source:** `plans/audit-2026-04-21-beta-readiness/` — 9 files + README, 34 runtime screenshots  
**Repo:** `main` — local commits not pushed. Do NOT push without user confirmation.

---

## What Cadence Is

Cadence is the premium DJ library operating system — a Tauri 2 macOS desktop app (Rust + TypeScript) that reads and manages rekordbox, Serato, and other DJ library state, repairs tag metadata, runs health checks, and integrates with streaming/enrichment providers. The companion website at cadencedj.com hosts marketing, account/auth flows, and beta gating.

**Product promise:** Trust, safety, and clarity before every destructive action. The app should never look hung, never lie about what it did, and always give the DJ a path back.

---

## Sprint Execution Board

| Sprint | Theme | Status | SHA |
|--------|-------|--------|-----|
| **S-0** | Trust-invariant repair | ✅ DONE | `2d2ebb8` |
| **S-1** | Sync wedge polish + blocker clear | ✅ DONE | `906535d` |
| **S-2** | Activity Handoff Visibility | ✅ DONE | `46ace2c` |
| **S-3** | P0 trust-seam closure | ✅ DONE | `9e09961` |
| **S-4** | P1 pre-beta polish (4/4 closeable; 2 BLK) | ✅ DONE (2 BLK) | `b37c041` |
| **S-4.5** | Background-progress gap closure | ✅ DONE | `3a8c3ff` · `2b8ed70` · `63ee212` |
| **A1** | Provider link fix (authClient.ts) | ⚠️ CODE DONE / VALIDATION PARKED | — |
| **A2** | iCloud backup (current lane) | 🔄 IN PLAN | — |
| **S-5a** | Activity UI summary + Cancellation primitive | ⬜ PENDING (pre-release) | — |
| **S-5b** | LibraryCoherenceChip | ⬜ PENDING (post-release) | — |
| **S-6** | UX polish sweep (13 items) | ⬜ PENDING (0.9.8) | — |
| **S-7** | Surface redesigns F-1 → F-7 | ⬜ PENDING (0.9.9+) | — |
| **S-8** | Test / build / CI infrastructure | ⬜ PENDING (1.0 lead-in) | — |

---

## Release Gate Checklist — 0.9.7

- [x] S-2 Activity Handoff Visibility closed
- [x] S-3 P0 trust-seam closure — 6/6 in-scope
- [x] S-4 P1 — 4/4 closeable items; 4.1 + 4.2 BLK
- [x] S-4.5 Background-progress gap closure
- [ ] **A2 — iCloud backup:** new Rust commands + BackupsPanel rewired (current lane)
- [ ] **A1 — Auth link:** `linkProvider()` wired; `AccountPanel.tsx:715` fixed (parked pending runtime validation)
- [ ] **4.2 — Auth retest:** 3-method (email, Apple, Google) on notarized binary — 3 screenshots (BLK: needs signed binary + credentials)
- [ ] **S-5a 5.2** — Activity UI summary header + virtual scroll above 20 tasks
- [ ] **S-5a 5.3** — Cancellation primitive on at least one long-running command
- [ ] `tsc --noEmit` silent
- [ ] `cargo test --lib` pass
- [ ] `npm test` pass
- [ ] `cargo check` no new warnings
- [ ] `npm run build` succeeds
- [ ] 0.9.7 changelog entry in `src/changelog.ts`
- [ ] Version bump 0.9.6 → 0.9.7: `VERSION` · `package.json` · `src-tauri/Cargo.toml` · `src-tauri/tauri.conf.json` · `src/changelog.ts` · `.context/TRUTH.md`
- [ ] Universal build + notarize + staple
- [ ] Upload to Vercel Blob
- [ ] GitHub Release v0.9.7

**Pre-check snapshot at `63ee212`:** tsc silent · cargo test 61/0 · npm test 10/10 · cargo check 13 pre-existing warnings (0 new)

---

## S-0 — Trust-Invariant Repair ✅ `2d2ebb8`

| # | Item | Status |
|---|------|--------|
| 0.1 | 7× `reviewTarget "library"` → `"library-all"` (Review button → blank screen) | ✅ |
| 0.2 | `cross_library_sync_execute` → `tokio::task::spawn_blocking` (blocked async runtime) | ✅ |
| 0.3 | `OrganizePanel.handleOrganize` partial-success → `markNeedsReview` | ✅ |
| 0.4 | `HealthPanel.handleResolveConflict` dispatches through Activity (single-row bypass) | ✅ |
| 0.5 | Rust test `test_batch_relocate_skips_nonexistent_paths` re-greened (was RED) | ✅ |

---

## S-1 — Sync Wedge Polish + Blocker Clear ✅ `906535d`

| # | Item | Status |
|---|------|--------|
| 1.1 | **B-1** UpgradeGate — max users can now Sync (removed `isSignedIn &&` redundancy) | ✅ |
| 1.2 | **B-2** Account panel — paid users see AccountPanel, not Sign-in | ✅ |
| 1.3 | **B-3** Raw FFmpegDemuxer error copy → user-facing message | ✅ |
| 1.4 | `Rekordbox` → `rekordbox` (2 sites: subtitle + scanning sub-label) | ✅ |
| 1.5 | `VIEW_TITLES["export"]` = `"Export to USB"` (topbar casing fix) | ✅ |
| 1.6 | Direction cards reordered: `serato_to_rb` · `bidirectional [Recommended]` · `rb_to_serato` | ✅ |
| 1.7 | "Both Ways" grammar: "Sync missing" → "Add tracks missing from either library" | ✅ |
| 1.8 | `<SourceChip>` component — derives source from tab context (fixes SR-on-every-To-Serato row) | ✅ |
| 1.9 | Footer action order: Cancel left, Primary right (macOS native convention) | ✅ |
| 1.10 | Done-stage labels: "Added to rekordbox", "Added to Serato", "Playlists synced" | ✅ |
| 1.11 | Done-stage playlists count color: arbitrary pink → `var(--text-2)` | ✅ |
| 1.12 | Done-stage CTA: "Done" primary + "Sync Again" ghost | ✅ |
| 1.13 | `BetaNote` removed from SyncPanel (killed 2 of 3 redundant warnings) | ✅ |

---

## S-2 — Activity Handoff Visibility ✅ `46ace2c`

Goal: when a user commits a long-running action, the app immediately signals the work was accepted, moved to Activity, and the user can navigate away.

| # | Layer | Item | Status |
|---|-------|------|--------|
| 2.1 | Modal dismissal | `handleRemoveRefs` — `setRemoveDialog(null)` fires after `addTask`, not after `await invoke` | ✅ |
| 2.2 | Modal dismissal | `executeTrash` — same pattern | ✅ |
| 2.3 | Modal dismissal | `handleRestore` — not applicable (confirmRestore already cleared in onClick) | ⏭ |
| 2.4 | Toast on dispatch | `taskCenterAPI.addTask` fires `toast.info("Running in Activity", label)` on every dispatch | ✅ |
| 2.5 | Banner | `<ActivityRunningBanner>` component created | ✅ |
| 2.6 | Banner | Added above `stage === "moving"` in OrganizePanel | ✅ |
| 2.7 | Banner | Added above `dupPhase === "applying"` in HealthPanel | ✅ |
| 2.8 | Banner | Added above `enrichPhase === "enriching"` in BatchEnrichUI | ✅ |

---

## S-3 — P0 Trust-Seam Closure ✅ `9e09961`

| # | Item | Status |
|---|------|--------|
| 3.1 | `StoresPanel.applyTagEdits` → `publish_tags_to_*` routed through Activity with per-side reporting | ✅ |
| 3.2 | `lib/enrichment.ts` — new `applyEnrichmentActivity`; BatchEnrichUI 3 call sites switched | ✅ |
| 3.3 | `LibraryPanel` statusbar Analyze → Activity task + `batch-analyze-progress` listener | ✅ |
| 3.4 | `batch_resolve_sync_conflicts_inner` — Serato-first; RB writes gated on per-path Serato success; structured counters | ✅ |
| 3.5 | Serato crate writes checked; errors push to `result.errors`; `playlists_synced` honest | ✅ |
| 3.6 | `consolidation_execute` wrapped in `spawn_blocking` (mirrors S-0 pattern) | ✅ |
| 3.7 | **B-4** Missing Tags selection — code-proven wired at HEAD; redesign stays in F-2 (S-7) | ✅ code-close |

---

## S-4 — P1 Pre-Beta Polish ✅ `b37c041` (4/4 closeable; 2 BLK)

| # | Item | Status |
|---|------|--------|
| 4.1 | **Cloud direction** — `cloudBackup.ts:4` R2 vs brain says iCloud | **BLK** → A2 lane (current) |
| 4.2 | **Auth retest** 3-method on notarized binary | **BLK** credentials + Turnstile + Tauri |
| 4.3 | Cold-start full-Vec IPC — `Promise.allSettled` already in `preloadAll`; Splash waits | ✅ code-close |
| 4.4 | XML button hidden behind `import.meta.env.DEV`; `doRestore` copy fixed | ✅ |
| 4.5 | `applyBucket`/`applyDupActions` partial-success → `markNeedsReview` parity confirmed | ✅ code-close |
| 4.6 | `onRefreshCounts()` added to `handleResolveConflict` success path | ✅ |
| 4.7 | `hasMultiSelect` includes `health-missing-tags`; batch-bar correctly wired | ✅ code-close |

---

## S-4.5 — Background-Progress Gap Closure ✅

| SHA | Fix | Status |
|-----|-----|--------|
| `3a8c3ff` | `executeRelocate`: dismiss overlay before await; missing-files scan `ActivityRunningBanner` | ✅ |
| `2b8ed70` | HealthPanel: `ActivityRunningBanner` on dup scan + restore modal | ✅ |
| `63ee212` | SyncPanel: `ActivityRunningBanner` on syncing stage | ✅ |

Additionally — Lane B (this session, code-complete, runtime validation deferred to 0.9.7 testing):

| Item | Status |
|------|--------|
| ExportPanel: `if (exporting) return` duplicate-start gate + `ActivityRunningBanner` | ✅ code shipped |
| BackupsPanel: `ActivityRunningBanner` during backup/restore operations | ✅ code shipped |

---

## A1 — Provider Link Fix ⚠️ Code Done / Runtime Validation Parked

**What was fixed (code-proven):**
- `linkExpectedUserId &&` short-circuit removed from both mismatch guards in `handleDeepLink`
- Initiation abort added in `linkProvider` if `linkExpectedUserId` is undefined at time of link
- `browserSignInActive` now cleared in mismatch guard (defensive fix)
- `[A1-DIAG]` `console.warn` logs instrumented at 3 sites for runtime validation

**What is NOT complete:**
- No clean runtime test confirming wrong-account mismatch is blocked in a real desktop flow
- Dev build does not register `cadence://` handler — deep link flows through polling mechanism (`poll_auth_callback`), not Tauri events in dev mode

**When to close:** remove `[A1-DIAG]` logs after runtime validation confirms the guard holds. Do not mark A1 done until a live wrong-account attempt is intercepted.

---

## A2 — iCloud Backup 🔄 Current Lane

**What the plan says (audit-informed, execution-ready):**

**Rust — `backup.rs`:**
- `fn icloud_backup_root(home: &str) -> Option<std::path::PathBuf>` — returns iCloud Drive path if `com~apple~CloudDocs` exists
- `fn mirror_to_icloud(local_path: &str, home: &str) -> Result<String, String>` — `copy_dir_recursive` to iCloud equivalent; returns iCloud path

**Rust — `lib.rs`:**
- `ManualBackupResult { count: u32, icloud_paths: Vec<String>, icloud_warning: Option<String> }` (serde Serialize)
- `create_manual_backup` returns `Result<ManualBackupResult, String>`; mirrors non-fatally after each local backup

**TypeScript — `BackupsPanel.tsx` (L537, L678) + `AppShell.tsx` (L793):**
- Update `invoke<number>` → `invoke<ManualBackupResult>` at all three sites
- Surface iCloud path in Activity task detail (following Sync Done backup-path pattern — audit 08)
- Surface `icloud_warning` via `toast.info`

**No new tab. No new backup list section. Server not needed.**

**Verification plan (Claude-executed):**
1. `ls ~/Library/Mobile\ Documents/com~apple~CloudDocs/` — confirm iCloud available
2. `cargo test mirror_to_icloud` — unit test Rust kernel with temp dirs
3. `cargo build` — must be clean
4. `tsc --noEmit` — must be clean
5. Grep: zero `invoke<number>` at `create_manual_backup` sites
6. Playwright against dev server — verify Activity detail shows iCloud path; icloud_warning variant shows toast

**Human-only check (genuinely unavoidable):** launch app, click Create Backup, verify Finder shows files at iCloud path. (Tauri WKWebView cannot be driven by computer-use.)

---

## S-5a — Background / Activity / Responsiveness ⬜ Pending (Pre-Release)

| # | Item | Notes |
|---|------|-------|
| 5.2 | Activity UI summary header (N running · N need review · N done) + virtual scroll above 20 tasks | Without this, review items are buried off-screen at scale. Queue integrity, not cosmetic. ~120 LOC. |
| 5.3 | Cancellation primitive — at minimum one abort signal on the highest-risk long-running Rust command (187-track dup cleanup cannot be stopped after dispatch) | Large — requires Rust `AtomicBool` stop-flag + UI wiring. |

---

## S-5b — LibraryCoherenceChip ⬜ Pending (Post-Release)

| # | Item | Notes |
|---|------|-------|
| 5.1 | `LibraryCoherenceChip` in AppShell near Task Center — "Synced Xh ago" neutral / "Synced Nd ago" amber ≥7d — click → Sync panel | `localStorage` key for last-clean-sync timestamp written inside `SyncPanel.handleSync` clean-success branch. Zero Rust. ~80 LOC. |

**Prerequisite:** S-3 closed (ambient signal inherits honesty from complete invariant). ✅

---

## S-6 — UX Polish Sweep ⬜ Pending (0.9.8)

| # | Item | Evidence |
|---|------|----------|
| 6.1 | Typography tokens not adopted — 841 hardcoded font-sizes, 40 sub-12px | 04, 09.D |
| 6.2 | Theme color tokens not adopted — 744 hardcoded hex colors | 04 |
| 6.3 | Sidebar density — 20+ entries flat, 7 Health children not grouped | 04, 09.M |
| 6.4 | `📊` emoji in `InsightsPanel.tsx:42` — breaks SVG icon discipline | 04 |
| 6.5 | 9px "Coming Soon" pill in `Onboarding.tsx:572` — below 12px floor | 04 |
| 6.6 | Backdrop blur on modals — thinner than native macOS (Spotlight, Raycast, QuickTime) | 09.D |
| 6.7 | Primary CTA sizing 163×42 / 140×42 — too small for commit moment (Logic Pro, Xcode, Final Cut ship meatier) | 09.D |
| 6.8 | Row dividers too thin — table structure disappears at real monitor distance | 09.D |
| 6.9 | Title treatment inconsistent — Sync Conflicts amber-gradient vs Low Quality/Missing Tags plain white | 09.D |
| 6.10 | Camelot key color coding absent in Sync preview (live in Library) — same field, two treatments | 09.D |
| 6.11 | Source chip 3 different treatments — gray text `SR/RB` vs colored pills vs Low Quality | 09.D |
| 6.12 | Beta feedback banner persists on Done hero + "Looking Good" + workflow surfaces | 09.C |
| 6.13 | Timestamps — "3d ago" repeated on Backups; no hover precision (DJ pre-gig needs it) | 09.D, 09.M |

---

## S-7 — Surface Redesigns ⬜ Pending (0.9.9+)

### F-1. Low Quality → "Quality Coach"
**Current state:** alphabetical list of 128 kbps tracks, mystery red bar, no priority, no replace action, "Batch upgrade coming in a future release" copy shipping. User verdict: "not it."

**Redesign:**
- Header: proud stat (`97.4% high quality · 38 below threshold · mostly Afro House`) + threshold slider on a tier histogram (Lossless / 320 / 256 / 192 / 128 / below)
- Priority list: `RANK | TRACK | CURRENT → RECOMMENDED | PLAY COUNT | LAST PLAYED | IN PREP? | STORES`
- Priority formula: `play_count × bitrate_gap × (in_prep ? 2x) × (rating ≥4★ ? 1.5x)`
- Per-row: `Find high-quality` → opens Music Stores pre-searched `artist - title`
- Bulk: `Replace N selected from Beatport/Apple Music/Tidal` → wizard with side-by-side waveform preview + cue-preservation badge + size delta
- "Your library vs industry benchmark" + genre breakdown. **Lexicon DJ does not do this.**

### F-2. Missing Tags → "Complete your metadata"
**Current state:** title misleading (every track has title/artist; what's missing is key/genre/bpm), selection dead, Enrich CTA invisible, sparkle icon unexplained. User verdict: "ugly and doesn't work right."

**Redesign:**
- Rename surface to "Complete your metadata"
- Header: `54 tracks incomplete · 47 identity matches available · 7 flagged as derivatives (manual review)`
- Primary CTA: `Enrich 47 tracks` (Activity-routed AcoustID + Beatport + MusicBrainz + Discogs)
- Secondary: `Review 7 derivatives` (capped at 40% confidence — manual apply only)
- Floating action bar on selection: `N selected · Analyze · Find metadata · Clear flag · Edit fields inline`
- Per-row: cover thumb + title/artist + missing chips + best candidate preview + `Review | Apply`
- Confidence bar: green ≥80% auto-apply · amber 40-80% needs review · red ≤40% derivative (manual only)
- **Identity verification rules (brain R1):**
  - AcoustID fingerprint-based, multi-provider cross-check (2+ of Beatport/MusicBrainz/Discogs/AcoustID must agree)
  - Title cleanup: strip numbering prefixes ("01 - "); normalize `(feat. X)`; preserve version markers (remix/edit/VIP/intro/outro/extended/club/radio/instrumental/acapella); Title Case normalize unless artist brand specifies otherwise
  - Derivative detection: if AcoustID flags derivative, cap ALL provider match scores at 0.4 even if provider returned 0.9
- Cue-preservation badge on apply modal — Cadence's differentiator vs Lexicon DJ
- Field-level inline edit + Tab-to-next-row spreadsheet shortcut
- "Why it matters" band: `Missing BPM: can't sync-lock or harmonic-mix · Missing Key: no Camelot wheel · Missing Genre: breaks smart playlists`

### F-3. Feedback → Conversational
**Current state:** two-column layout (TYPE narrow left, enormous textarea right), no visible selection state on TYPE, dwarfing textarea, "Sign in to send feedback" blocking submit, "✦ Earn free usage time" unclear, reads like a Google Form.

**Redesign:**
- Single-column
- TYPE as chip row at top with filled-amber selected state
- Per-TYPE contextual fields: Bug (what were you trying to do + what happened + repro); Feature (problem + description); Design (screen picker + what feels off); Other (single textarea)
- Textarea 200-300px, expands on input
- `Send Feedback` works without re-signin for signed-in users

### F-4. Sync Pick → Unified Direction Picker
**Current state:** two overlapping rows (ecosystem picker + direction cards saying the same thing), three warnings, MAX FEATURE pill for max users, direction order wrong.

**Redesign:**
- One direction picker: `Serato → rekordbox | Both Ways [Recommended] | rekordbox → Serato`
- One close-the-apps warning (not three)
- MAX FEATURE pill removed for passing plan users
- Authentic rekordbox + Serato brand marks

### F-5. Sync Done → Bid-Worthy Polish
**Current state:** mixed labels, arbitrary count colors, "Sync Again" CTA semantically wrong post-completion, no elapsed time, no Reveal in Finder on backup paths, beta banner undercuts hero moment.

**Redesign:**
- `✓ Synced in 4m 12s` elapsed time
- Consistent labels: "Added to rekordbox · Added to Serato · Playlists synced"
- Uniform count colors: white big numbers, brand-correlated small labels
- `Reveal in Finder` per backup path
- `View what changed` drawer
- Primary: `Done` → Library. Secondary: `Sync Again`
- Beta feedback banner dismissed on this screen

### F-6. Account — Split from Signin
**Current state:** always shows signin form even for max-plan paid users (runtime-proven blocker B-2 — closed in S-1, but verify signed-in surface).

**Redesign:**
- If not signed in: clean signin card (current UI is fine as logged-out shell)
- If signed in (plan=max): profile, subscription status, device list, device fingerprint, billing, logout
- Verify S-1 fix holds on real signed-in build

### F-7. Backups → Time Machine-Grade
**Current state:** restore button is GREEN (destructive action in safe color), all rows show identical timestamps (no precision), no LATEST badge, no Reveal in Finder, Clean Up doesn't preview which files will be removed, Cloud icon tiny and unlabeled.

**Redesign:**
- Visual timeline (horizontal scrubber) showing backups over time
- `LATEST` badge on newest entry
- Restore button AMBER with extra confirmation gravity (not green)
- Per-row `Reveal in Finder` + precise timestamp on hover
- Clean Up CTA previews which N backups will be removed before committing

**Recommended redesign order:** F-2 (Missing Tags — primary wedge) → F-4 + F-5 (Sync) → F-1 (Low Quality) → F-7 (Backups) → F-3 (Feedback) → F-6 (Account)

---

## S-8 — Test / Build / CI Infrastructure ⬜ Pending (1.0 Lead-In)

| # | Item | Current State |
|---|------|--------------|
| 8.1 | Test culture — 1 test file × 10 assertions vs 70 source files | <1% meaningful coverage |
| 8.2 | No coverage tool configured (`@vitest/coverage-v8` absent) | "2% → 60%" claim unmeasured |
| 8.3 | `cargo-audit` not installed — `npm run audit:cargo` silently fails | Rust CVE surface unmeasured |
| 8.4 | Vite bundle 814 kB unsplit (gzip 217 kB) — over 500 kB warning | Needs code-splitting |
| 8.5 | 2 bundled `.wav` assets (~1.6 MB + ~1.8 MB) in `dist/assets/` | Should be streamable |
| 8.6 | No ESLint, Prettier, husky, `.github/workflows/` | Zero CI gate |
| 8.7 | E2E scaffold — Playwright for web half + Tauri test harness for deep-link receipt | Auth round-trip unverifiable |
| 8.8 | `#[cfg(cargo-clippy)]` → `#[cfg(clippy)]` cleanup — 12 first-party cfg warnings in `lib.rs` | |
| 8.9 | 57 clippy warnings (30 autofix) | |

---

## Deferred (Explicitly Not This Cycle)

- `export_rekordbox_cleanup_xml` button removal — post-launch per 2026-04-18 decision
- `reviewTarget` precision tightening beyond the `"library"` fix (covered in S-0)
- Community / Practice / Insights / Stores deepening
- Cadence-owned analysis engine (post-launch)
- Traktor / Engine DJ support
- Windows / multi-device sync / cloud library
- Onboarding 9px "Coming Soon" pill (Onboarding.tsx:572)
- Emoji in InsightsPanel (InsightsPanel.tsx:42)
- 815 kB bundle splitting / 3 MB inline .wav extraction
- Typography + theme token adoption sweep
- Sidebar density restructure
- Rust `#[cfg(cargo-clippy)]` → `#[cfg(clippy)]` cleanup
- cargo-audit install + CI pipeline (after beta)

---

## Full Audit Findings

### 1. Sync Surface (01-sync-coherence.md)

**Architecture:** 5-stage SyncPanel (`pick → scanning → preview → syncing → done`). Max-plan gated. Backup-abort-on-fail before any write. Phased progress events (5/15/35/50/75/95%).

**Write path (code-proven):**
- rekordbox: `master.db` opened r/w; `BEGIN/COMMIT` per 100-row chunk; parameterized `INSERT...SELECT WHERE NOT EXISTS`; backup aborts on fail
- Serato: full `database V2` rewrite via `tmp + rename` — filesystem-atomic; backup aborts on fail
- Single-row resolve "both" target: RB transaction only commits AFTER Serato succeeds — best cross-ecosystem atomicity in the codebase

**Known gaps (active):**
- Batch conflict resolve NOT cross-ecosystem atomic — RB commits, then Serato writes per-file after. If Serato partially fails, libraries diverge. (Single-row IS atomic; batch path is not — inconsistency)
- Silent-swallow on Serato crate-file writes during sync (`lib.rs:5638-5647`: `let _ = std::fs::write(...)`) — `playlists_synced` can overstate success
- Conflict detection only checks 5 fields (title, artist, bpm, key, genre) — misses album/comment/label/remixer/year/rating/cue points/hot cues/loops/waveforms/grid/color tags
- "One side blank" treated as non-conflict — misses data-gap case
- Two different path-normalization functions for the same concept (lowercase vs `normalize_path`)
- No ambient coherence signal — zero persistence of "last clean sync timestamp"

**Closed in S-0 through S-3:** spawn_blocking on `cross_library_sync_execute` ✅; Serato crate writes checked ✅; single-row resolve Activity-routed ✅; `batch_resolve_sync_conflicts_inner` Serato-first ✅

---

### 2. Health + Activity Routing (02-health-activity-routing.md)

**Activity routing coverage (23+ handlers):** All major handlers routed with 3-way terminal mapping (`markCompleted` / `markNeedsReview` / `markFailed`). Needs-review loop invariant intact at all 3 layers.

**Closed holes (S-0 through S-3):**
- `reviewTarget "library"` → blank screen: ✅ fixed (7 sites → `"library-all"`)
- `LibraryPanel.tsx:2640` statusbar Analyze fire-and-forget: ✅ Activity-routed
- `OrganizePanel` silent partial-success: ✅ honest `markNeedsReview`
- `StoresPanel.applyTagEdits` bypass: ✅ Activity-routed
- `lib/enrichment.ts applyTagEdits` bypass: ✅ Activity-routed

**Remaining gaps:**
- Activity UI weak above 20 tasks — no summary header, no virtual scroll, running section has no cap (S-5a 5.2)
- Cancellation: zero `CancellationToken` / `AtomicBool` stop-flag in any Rust long-running body (S-5a 5.3)

**Progress honesty by handler:**
- Full granular progress: `analyze_libraries` (6-phase per 200 tracks), `batch_enrich_tracks` (per-track), `batch_analyze_tracks` (per-track), `consolidation_execute` (per 1/50), `cross_library_sync_execute` (6 coarse phase bumps), `export_to_usb` (per-track)
- Spinner-only / 20% start: `restore_*_backup`, `batch_scan_missing_files`, `handleBatchResolveConflicts`, `doRestore`
- No progress events: `remove_*_track_refs`, `trash_audio_files`, `publish_tags_to_*`

---

### 3. Library / Backups / Enrichment (03-library-backups-enrich.md)

**Preview-before-apply patterns:**
- `BatchConfirmModal` + `ConfirmCleanupModal`: typed confirm (`REMOVE` / `DELETE`) at >10 items ✅
- BackupsPanel inline pills for confirmDelete/confirmRestore ✅
- Missing: LibraryPanel `handleRemoveRefs`/`executeTrash` use lighter `lp-dialog` with no typed confirm at >10 ⚠️

**Safety-snapshot primitive:**
- `backup_cadence_snapshot` in `backup.rs:128-153` — 4 call-sites in `lib.rs` (remove_serato, remove_rekordbox, trash_audio_files, file_consolidation)
- Backup-abort-on-fail on Sync/publish/single-resolve ✅

**Restore-trust pattern (code-proven):**
- BackupsPanel + HealthPanel `doRestore`: age display via `relativeTime()`, stale-amber at >7 days (`> 7 * 86400000`), neutral "local backup" source label ✅

**Cloud direction — OPEN canon / A2 lane:**
- UI labels: neutral "Cloud" (never names provider) ✅
- Code reality: `cloudBackup.ts:4` — "Talks to the cadencedj.com backup endpoints" → R2
- `current-plan.md` states: "Backup direction is iCloud-based" → contradicts `cloudBackup.ts`
- **A2 resolves this** — iCloud Drive mirror added as auto-destination; R2 path not removed yet (cloud tab direction unresolved until user re-locks)

**Enrichment trust:**
- Derivative cap ≤0.4 enforced at `acoustid.rs:217-233` ✅
- Per-track confidence badges (high/mid/low) + tooltip ✅
- Auto-accept gate: ≥80% AND no `is_derivative_match` ✅
- Derivative tracks excluded from bulk auto-apply path ✅

---

### 4. Design / Native macOS Quality (04-design-native-quality.md)

**What is earned:**
- Commander (⌘K): Raycast-class — full a11y, kbd hints in footer, grouped results, `prefers-reduced-motion`, SVG icons ✅
- Native macOS: `titleBarStyle: Overlay` + `hiddenTitle` + `transparent` + `shadow` + real menu bar (`lib.rs:5997-6050`) ✅
- `translateZ(0)` compliance: 100% — zero hits on `.nav-item`, `.playlist-item`, `.toolbar` ✅
- Motion discipline: 281 transitions + 76 keyframes, durations cluster at 0.15s/0.2s/0.3s; `prefers-reduced-motion` in 14 files ✅
- Onboarding: real native flow with traffic-light-aware drag zone, 9-step state-driven, auth + plan inline ✅
- Health scanning UI: animated vinyl orb + per-phase cards + overall progress = elite ✅
- Health Complete: ScoreRing + RECOMMENDED REPAIR ORDER 1-6 with per-card reasoning = **bid-worthy, competitors don't do this** ✅

**What is thin / risky (S-6 items):**
- Typography: 841 hardcoded `font-size` values (40 sub-12px sites); token system defined but not consumed
- Theme: 744 hardcoded hex colors; brand colors (#E8A93E 102×, #D85C74 88×, #6656B2 55×) should be tokens
- Sidebar: 20+ entries flat, 7 Health children not grouped
- `📊` emoji in `InsightsPanel.tsx:42` — one non-native tell

---

### 5. Background Work / Responsiveness (05-responsiveness-blocking-risk.md)

**Non-blocking (confirmed safe):**
- `analyze_libraries`: `async fn` + `spawn_blocking` ✅
- `consolidation_execute`: wrapped in S-3 ✅
- `cross_library_sync_execute`: wrapped in S-0 ✅
- `batch_enrich_tracks`: genuine async with `tokio::join!` across 3 providers ✅
- `batch_scan_missing_files`, `detect_duplicates`, `consolidation_preview`: `spawn_blocking` ✅

**Remaining hazards:**
- Bare-await risks in UI: `HealthPanel.tsx:1302` (refresh after batch analyze on 40k libs), `StoresPanel.tsx:332` (full library reload), `AppShell.tsx:565` (list_library_playlists on mount)
- **Cancellation: not supported anywhere in Rust.** Zero `CancellationToken`, `AtomicBool`, or `is_cancelled` check. UI can stop listening; Rust keeps running. (S-5a 5.3)
- `batch_analyze_tracks` serializes all tracks on a single blocking thread (no per-track async)
- Cold start: `App.tsx:278-306` `Promise.allSettled` before Splash hands off — on 40k tracks, time-to-interactive = full parse + whole-Vec IPC serialization

**Legacy dead code (not competing systems):**
- `JobQueuePopover.tsx` + `ScanProgressPill.tsx` — not JSX-rendered anywhere; `TaskCenter` is the live system

---

### 6. Test / Build Health (06-test-build-health.md)

**Current state at last verified check (`63ee212`):**
- `tsc --noEmit`: ✅ clean
- `cargo test --lib`: ✅ 61 pass / 0 fail (was 60/1 — health regression fixed in S-0)
- `npm test`: ✅ 10/10
- `cargo check`: 13 pre-existing warnings (0 new)
- `npm run build`: ✅ (814 kB bundle, over 500 kB threshold)
- `npm audit`: 0 vulnerabilities
- `cargo audit`: not installed (silently fails)

**Gaps:**
- Frontend test coverage: 1 file × 10 assertions vs 70 source files — <1% meaningful
- No ESLint, Prettier, husky, or `.github/workflows/`
- `cargo fmt --check`: 3 diffs in `lib.rs` (lines 5824, 5831, 6437)
- 57 clippy warnings (30 autofix)
- 6 npm packages 1 patch behind (react, vite, vitest, typescript, `@tauri-apps/plugin-deep-link`)

---

### 7. Activity Handoff UX (07-handoff-ux-audit.md)

**The problem:** app does work in background while the UI implies the user must wait. Modal stays open until `await invoke` settles. No "moved to Activity" signal at dispatch. Task Center pulse is subtle — user's gaze is on the modal, not the top-right chrome.

**Three layers of fix (all shipped in S-2 / S-4.5):**
1. **Modal dismissal on dispatch** — `setRemoveDialog(null)` fires after `addTask`, not after `await invoke` settles ✅
2. **"Running in Activity" toast** — `addTask` now fires `toast.info("Running in Activity", label)` on every dispatch ✅
3. **`<ActivityRunningBanner>`** — above inline progress stages in OrganizePanel, HealthPanel, BatchEnrichUI, SyncPanel, ExportPanel, BackupsPanel ✅

**Why this matters:** Cadence's emotional promise is "confidence before a gig." A user staring at a frozen modal during a 187-track cleanup has MORE anxiety than before clicking. Visible handoff converts capability into trust.

---

### 8. Runtime UX — Initial Pass (08-runtime-ux-audit.md)

**Method:** Playwright against `npm run dev` (localhost:1420) + injected 628-line Tauri mock. 20 screenshots. Dark color scheme forced.

**Shipping blockers (all closed in S-1):**
- B-1: Sync CTA inert for max users (pointer-events: none on UpgradeGate wrapper) → ✅ fixed
- B-2: Account panel shows Sign-in for max-plan users → ✅ fixed
- B-3: Raw FFmpegDemuxer error copy in deck → ✅ user-facing message

**Strengths confirmed runtime:**
- Health scanning: animated orb + phase cards + overall progress = elite ✅
- Health Complete: ScoreRing + Recommended Repair Order = bid-worthy ✅
- Sync Done: backup paths surfaced with real dir names + keyboard shortcut teaching moment = Apple-like ✅
- Commander: Raycast-class ✅
- Sync trust callout (green checks pre-commit safety contract) ✅

---

### 9. Deep Runtime UX — Full Pass (09-deep-runtime-ux-audit.md)

**Method:** 34 screenshots across every surface. Seeded from real library filenames and real backup directory names.

**Shipping blockers (S-1 closed all):**
- B-1: Sync CTA inert → ✅
- B-2: Account forces re-signin → ✅
- B-3: FFmpegDemuxer error copy → ✅
- B-4: Missing Tags selection dead → ✅ code-proven wired (was mock artifact)

**Per-surface findings (current state after sprints):**

| Surface | Closed Issues | Remaining (S-6/S-7) |
|---------|--------------|---------------------|
| Sync pick | Direction order ✅ MAX FEATURE pill ✅ 2/3 redundant warnings ✅ | One remaining warning (S-6); F-4 full redesign |
| Sync preview | SourceChip ✅ footer order ✅ rekordbox casing ✅ | Key color-coding (S-6.10); Camelot in sync preview |
| Sync Done | Label grammar ✅ count color ✅ CTA semantics ✅ topbar casing ✅ | Elapsed time, Reveal in Finder, drawer (F-5) |
| Backups | ActivityRunningBanner ✅ | Restore button GREEN (F-7), no LATEST badge, no Reveal in Finder, timestamp precision (6.13) |
| Missing Tags | Selection state code-proven wired ✅ | Full F-2 redesign — CTA invisible, framing wrong |
| Low Quality | — | Full F-1 redesign — no priority, no replace action, shipping copy |
| Account | B-2 fixed ✅ | Verify signed-in surface shows profile/subscription/devices (F-6) |
| Feedback | — | Full F-3 redesign — no TYPE selection visible, textarea enormous |
| USB Export | Topbar casing ✅ | CTA may still be plan-gate dimmed (verify) |
| Commander | — | `<kbd>` pill badges for shortcut display (S-6 polish) |

**Ranked trust risks (current, post-sprint closures):**

| # | Risk | Status |
|---|------|--------|
| 1 | Sync CTA inert for max users | ✅ closed S-1 |
| 2 | Account forces re-signin on max user | ✅ closed S-1 |
| 3 | Missing Tags: dead selection + invisible Enrich CTA | ✅ selection wired (S-3/S-4); F-2 redesign still pending |
| 4 | Low Quality: no priority, no replace action, missing-feature copy | ⬜ F-1 (S-7) |
| 5 | Sync SOURCE column data-wrong on "To Serato" tab | ✅ closed S-1 SourceChip |
| 6 | MAX FEATURE pill for max users | ✅ closed S-1 |
| 7 | Redundant 3× warnings on Sync pick | ✅ 2 closed S-1; 1 remains (S-6) |
| 8 | rekordbox capital R typo on Sync | ✅ closed S-1 |
| 9 | export lowercase topbar | ✅ closed S-1 |
| 10 | Restore button GREEN (destructive action) | ⬜ F-7 (S-7) |
| 11 | Feedback TYPE selection invisible + oversized textarea | ⬜ F-3 (S-7) |
| 12 | Native action ordering reversed on Sync inline footer | ✅ closed S-1 |
| 13 | Direction card order wrong | ✅ closed S-1 |
| 14 | Count mismatches sidebar/drilldown/status | ⚠️ partly closed; stale-cache root cause remains |
| 15 | Title treatment inconsistent across Health drilldowns | ⬜ S-6.9 |
| 16 | Source chip 3 different treatments | ✅ partially closed S-1; S-6.11 for full cleanup |
| 17 | Camelot key colors absent in Sync preview | ⬜ S-6.10 |
| 18 | Sync Done labels grammar | ✅ closed S-1 |
| 19 | Sync Done count colors arbitrary | ✅ partially closed S-1 |
| 20 | Beta feedback banner on hero success states | ⬜ S-6.12 |

**Per-surface "what a real DJ would say" (redesign targets):**
- Missing Tags: "Every track has an artist and title — so what's missing? I selected 3 tracks and nothing happened. Where is the Enrich button?" → F-2
- Low Quality: "What is this red bar with 128? It's just an alphabetical list. 'Batch upgrade coming in a future release' — then why am I on this page?" → F-1
- Backups: "Every backup says '3d ago · 114.8 MB' — are they all the same? Restore is GREEN but it overwrites my library? No LATEST badge. Can I Reveal in Finder?" → F-7
- Feedback: "This textarea is enormous. Which TYPE is selected? I can't tell. This looks like a Google Form, not a premium app." → F-3

---

## What Is Earned (Product Strengths)

1. Activity routing breadth — 23+ handlers with 3-way terminal mapping ✅
2. Needs-review loop invariant — helper layer + 3 consume sites; `hasReviewPath()` defense-in-depth ✅
3. DB-safe rekordbox writes — `BEGIN/COMMIT` per 100-row chunk, parameterized, backup-abort-on-fail ✅
4. Serato atomic write — `tmp + rename`; database never half-written ✅
5. Single-row conflict resolve cross-ecosystem atomicity — RB only commits after Serato succeeds ✅
6. Preview + typed-confirm at >10 items (`REMOVE` / `DELETE` strings) ✅
7. Safety-snapshot primitive with 4 call-sites + backup-abort-on-fail ✅
8. Restore-trust pattern — stale-amber ≥7d, neutral "local backup" source label, on both surfaces ✅
9. Cue-preservation copy scope correct — only relocate/resolve/enrich paths, not remove/cleanup ✅
10. Derivative cap ≤0.4 enforced — `acoustid.rs` + invocations + UI banner + auto-accept exclusion ✅
11. Commander (⌘K) — Raycast-class, full a11y, kbd hints, SVG icons, reduced-motion ✅
12. Native macOS chrome — Overlay titlebar + traffic lights + real native menu bar ✅
13. TypeScript strict ON, `tsc --noEmit` silent ✅
14. `translateZ(0)` compliance — zero violations on nav/playlist/toolbar ✅
15. Motion discipline — tight durations, `prefers-reduced-motion` in 14 files ✅
16. Health Recommended Repair Order — numbered 1-6 with per-card reasoning — **neither rekordbox nor Serato does this; acquisition-worthy** ✅
17. Sync trust callout (green check pre-commit safety contract) + backup paths in Done state ✅

---

## Competitive Gap vs Lexicon DJ

| Feature | Lexicon | rekordbox | Serato | Cadence |
|---------|---------|-----------|--------|---------|
| Bulk metadata rewrite with fingerprint verification | Best-in-class | limited | limited | **Cadence's R1 claim — not reachable in UI runtime yet (F-2)** |
| Waveform zoom | ✓ | ✓ | ✓ | renders but user reports glitchy; no zoom controls visible |
| Hot cue editor with labels + colors | ✓ | ✓ | ✓ | cue rendering exists; no in-deck editor surface |
| Loop editor + saved loops | ✓ | ✓ | ✓ | not surfaced |
| Beatgrid alignment (anchor + scale) | ✓ | ✓ | ✓ | not surfaced |
| BPM halve / double | ✓ | ✓ | ✓ | not surfaced |
| Smart playlists | ✓ | ✓ | ✓ | Cadence has backend + CRUD; discoverability weak |
| Priority-based quality coaching | — | — | — | **Cadence opportunity (F-1)** |
| Recommended repair order | — | — | — | **Cadence differentiator (shipped)** ✅ |

---

## Drift-Control Rules

1. No item moves to DONE without a commit SHA + verification method.
2. No sprint starts without the plan skill output approved.
3. No scope creep mid-sprint. A new finding becomes a new item, not a sprint expansion.
4. BLK items are dated. If BLK >7 days, the blocker is likely the work.
5. Every sprint ends with the gate checklist re-scored.
6. `PICKUP.md` updated every session. `current-plan.md` is the narrative. `SPRINT-BACKLOG.md` is the board. This file is the full-context summary.
