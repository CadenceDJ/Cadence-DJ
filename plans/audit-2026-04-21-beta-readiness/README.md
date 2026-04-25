# Cadence Beta-Readiness Audit — 2026-04-21

**Scope:** A→Z release-readiness audit of Cadence desktop (Tauri 2, TS+Rust) at HEAD `63bda2e`.
**Mode:** `A_TO_Z_AUDIT`.
**Repo state at audit time:** `main` in sync with `origin/main`; 34 commits shipped as fast-forward on 2026-04-21. Local brain drift uncommitted (PICKUP, plans/*). No code mutation during audit.

This folder contains the synthesis (below) plus the six subagent source reports (`01-` … `06-`) and an addendum `07-handoff-ux-audit.md` produced during the trust-invariant repair sprint (commit `2d2ebb8`).
Audit was produced *before* any version bump, tag, build, notarization, or release.

**Addendum (`07-handoff-ux-audit.md`):** during the repair sprint, a distinct UX question surfaced — when a user commits a long-running remediation action, the initiating UI does not make the Activity handoff visually obvious. Routing is plumbed; the last-mile handoff communication is absent. Recommendation: follow-up sprint ("Activity Handoff Visibility") immediately after this one, before 0.9.7 beta cut. Not folded into the repair commit to avoid broadening.

**Runtime addendum (`08-runtime-ux-audit.md`):** initial runtime walkthrough via Playwright against `npm run dev` + injected Tauri mock. Forced dark color scheme. 20 screenshots across splash, app shell, library, Health (idle/scanning/complete), Sync conflicts drilldown, Commander, Sync (pick/preview/confirm/done), Backups, Low Quality, Missing Tags. Surfaced: Sync CTA inert for max users (release blocker), Account forces re-signin on max (release blocker), 3x-redundant Sync warnings, `Rekordbox` capital-R typo, MAX FEATURE pill placement, reversed native action ordering, source-chip inconsistency, data-wrong SOURCE column on To-Serato tab, dead Missing-Tags selection.

**Deep runtime addendum (`09-deep-runtime-ux-audit.md`):** full A→Z coverage after user correction to cover every surface and axis (typography, color, spacing, alignment, arrangement, flow, feel). 34 screenshots total spanning Duplicates, Missing Files, Stale Tracks, Organize, Music Stores, Prep, Practice, Insights, Community, Settings, Account, Feedback, USB Export, Library deck/waveform. Adds redesign proposals for Low Quality, Missing Tags, Feedback, Sync pick/done, Account, Backups, plus per-screen "what a real DJ would say" critique. Ranks trust risks. Confirms non-beta-shippable verdict pending the Sync wedge polish sprint.

---

## Brain / Operating-System Validation

**Files actually used (authority-ordered):**
- `PICKUP.md`, `plans/current-plan.md`, `plans/CADENCE-OPERATING-STANDARD.md` — live canon read directly
- `.context/TRUTH.md` (stack/architecture)
- `.context/ISSUES.md` (Open issues + Workarounds)
- `.context/DECISIONS.md` (8 entries inc. one OPEN)
- Repo root `CLAUDE.md` (anti-drift rules, Ask-Before, product standard)
- Claude Brain vault: `Cadence Product Rules.md`, `Cadence Desktop.md`
- Subagents consulted `memory/apple-developer.md`, `memory/session-cadence-096-signing.md`, `memory/cadence-infra-keys.md`
- Commit-log facts verified against code, not taken from PICKUP summaries

**Upgraded-OS effect on this audit:**
- Product direction not re-derived from code — the brain owns it (DB-safe rekordbox path, Activity invariant, restore-trust pattern, derivative-cap rule).
- Mode discipline held — stayed in `A_TO_Z_AUDIT` mode end-to-end. No implementation. No broad canon surgery.
- Six-subagent parallelization produced ~1200 tool calls of investigation in ~4.5 min wall time.

**Agreements and conflicts between layers:**

| Source | Claim | Ground truth | Verdict |
|---|---|---|---|
| `.context/ISSUES.md` Workarounds | "Eight `markNeedsReview` callsites pass literal `\"library\"`" | **Seven** (6 in LibraryPanel, 1 in BackupsPanel:356) | ISSUES.md off by one |
| `.context/ISSUES.md` Workarounds | `LibraryPanel.startsWith("library")` renders, nav resolves to "generic library state rather than specific drilldown" | AppShell's `isLibraryView` matches only `"library-all" \| "library-recent" \| "library-playlist"` — bare `"library"` matches none. **Navigation produces a blank `.content` div.** | **Serious canon error — trust failure, not precision gap** |
| Claude Brain `Cadence Desktop.md` | "All 18 [Rust warnings] resolved (12 remaining are upstream objc crate)" | `cargo check` shows 13 warnings; the 12 `unexpected cfg value: cargo-clippy` are in **first-party `lib.rs:3307–6108`** | Canon misattribution |
| Claude Brain `Cadence Desktop.md` | "Complete state renders gray after scan — not yet diagnosed" | No grayscale filter or gray override in `HealthPanel.css`; RESULT_CARDS use `rgba(var(--cc-rgb),…)` tinted accents | Silently resolved or needs live observation |
| Architecture debt item 5 | "2% → 60% coverage" | No coverage tool configured; one test file × 10 assertions vs 70 source files = **unmeasured, likely <1% meaningful** | Debt item understates reality |
| `plans/current-plan.md` "landed" list | All 13 sub-items landed | Verified in code end-to-end | **Accurate** |
| Session brief | "Activity invariant is complete" | OrganizePanel silently drops `data.errors`; `LibraryPanel:2640` statusbar Analyze is fire-and-forget bypass; StoresPanel applyTagEdits bypass | **Invariant has named holes** |

---

## Task-Specific Tool Audit

Six general-purpose subagents in parallel:
1. **Sync surface coherence** → `01-sync-coherence.md`
2. **Health + Activity routing coverage** → `02-health-activity-routing.md`
3. **LibraryPanel / BackupsPanel / Enrich / restore-undo** → `03-library-backups-enrich.md`
4. **Design / native macOS quality** → `04-design-native-quality.md`
5. **Background work / responsiveness / blocking-risk** → `05-responsiveness-blocking-risk.md`
6. **Test coverage + build health** → `06-test-build-health.md`

**Actual command runs** (not grep-inferred): `npx tsc --noEmit` (clean), `npm test` (1 file × 10 pass, 283ms), `cargo check` (0 errors / 13 warnings), `cargo clippy` (57 warnings, 30 autofix), `cargo test --lib` (**60 pass / 1 FAIL**), `npm run build` (pass, 339ms, 814 kB bundle), `npm audit` (0 vulns), `npm outdated` (6 patches behind), `cargo audit` (**not installed**).

**Claude Brain vault read directly**, not via MEMORY.md pointers.

**Stronger paths chosen:** running the full test+build matrix rather than trusting the "landed" list (surfaced the Rust test regression); grepping for module-level `std::fs` inside `async fn` bodies rather than assuming Activity-routed means non-blocking (surfaced the sync async-runtime block); counting every bare `await invoke(` vs Task-Center-wrapped (surfaced LibraryPanel:2640 + StoresPanel hole).

---

## Current Cadence Snapshot

**What the product actually is today (operational, not aspirational):** a Tauri 2 macOS desktop DJ library OS where long-running remediation *mostly* runs through Activity / Task Center with preview-before-apply, safety-snapshot primitives, stale-amber backup age signaling, DB-safe rekordbox writes inside transactions, atomic tmp-then-rename Serato writes, per-track cue-preservation copy on DB-safe destructive paths, a real native macOS menu bar + overlay titlebar + native traffic lights, a premium Raycast-grade command palette, and a Needs-Review loop whose helper layer cannot dead-end.

**What the selling point operationally means right now:** a user picks a direction, hits Scan, sees a three-tab preview (To rekordbox / To Serato / Playlists) with counts + missing-file flags, gets a "Both libraries backed up automatically" confirm modal, then watches a phased progress bar (5/15/35/50/75/95) while Serato `database V2` is rewritten via tmp-rename and rekordbox `master.db` is INSERTed into in 100-row chunks inside a transaction, with a Done stage that surfaces errors and Activity marked `markNeedsReview` if any errors returned.

**What the product also is, less flatteringly:** the primary sync command blocks the Tauri async runtime on I/O-heavy paths; batch conflict-resolve drops cross-ecosystem atomicity that the single-row path enforces; the most-clicked sync-repair action (single-row resolve) bypasses Activity entirely; Needs-Review navigation through bare `"library"` renders a blank canvas; the flagship Health batch-relocate safety test is red; OrganizePanel lies about partial-success; Cloud path picks a side canon hasn't decided; and there is essentially no automated safety net.

---

## What Is Strong Right Now

1. **Activity routing breadth** — 23+ handlers wrapped in tasks with 3-way terminal mapping.
2. **Needs-review loop helper layer** (`useTaskCenter.ts:105-124`) — trims, rejects empty, transitions to failed, DEV console.error. `hasReviewPath()` gates 3 consume sites.
3. **DB-safe rekordbox write integrity** — `master.db` opened read/write, BEGIN/COMMIT per 100-row chunk, parameterized INSERT…SELECT with `WHERE NOT EXISTS`, backup-abort-on-fail before any write (`lib.rs:5673-5740`). `publish_tags_to_rekordbox_inner` is full-rollback-on-first-error (`tag_commands.rs:251`).
4. **Serato atomic write via tmp+rename** (`lib.rs:5591-5594`, `tag_commands.rs:225-230`) — filesystem never half-written.
5. **Cross-ecosystem atomicity on single-row resolve** — `resolve_sync_conflict` "both" path: RB transaction only commits after Serato succeeds (`sync_commands.rs:135-218`).
6. **Preview + typed-confirm at >10 items** in `BatchConfirmModal` + `ConfirmCleanupModal` (REMOVE / DELETE typed confirm strings).
7. **Safety-snapshot primitive** `backup_cadence_snapshot` (`backup.rs:128-153`) with 4 call-sites + backup-abort-on-fail on Sync/publish/single-resolve.
8. **Restore-trust pattern** — BackupsPanel + HealthPanel doRestore: age + stale-amber threshold `7 * 86400000` + neutral "local backup" source label on both, matching OPEN-canon-safe wording.
9. **Cue-preservation copy scope correct** — only `resolve/relocated/resolved/enriched` branches. Not on remove/cleanup/dismissed.
10. **Derivative cap ≤0.4 enforced** — `acoustid.rs:217-233` + invocations + UI banner + auto-accept exclusion.
11. **Commander (⌘K)** — premium macOS-native feel: full a11y, kbd hints in footer, `prefers-reduced-motion` honored, SVG icons not emoji.
12. **Native macOS chrome** — `titleBarStyle: Overlay` + `hiddenTitle: true` + `transparent: true` + `shadow: true` + real menu bar (`lib.rs:5997-6050`).
13. **TypeScript strict ON**, `tsc --noEmit` silent.
14. **translateZ compliance 100%** — zero hits on `.nav-item`, `.playlist-item`, `.toolbar`.
15. **Motion discipline** — 281 transitions + 76 keyframes, durations cluster at 0.15s/0.2s/0.3s; `prefers-reduced-motion` respected in 14 files.
16. **Onboarding** — real native first-launch with traffic-light-aware drag zone + 9-step state-driven flow + auth + plan inline.

---

## What Is Thin / Risky / Not Yet Earned

1. **`cross_library_sync_execute` is `async fn` running synchronous `std::fs::read/write` + `rusqlite` writes on the Tauri async runtime** (`lib.rs:5528-5821`). No `spawn_blocking` wrap. The flagship wedge surface is "routed through Activity but still blocking."
2. **Bare `"library"` as `reviewTarget` at 7 callsites produces a BLANK SCREEN when a user clicks Review** — not a "generic library state."
3. **Rust test `test_batch_relocate_rejects_nonexistent_paths` is RED** (`health_commands.rs:728`). `batch_relocate_tracks_inner` accepts nonexistent destination paths. Health flagship surface safety guard missing.
4. **`LibraryPanel.tsx:2640` statusbar Analyze button calls `invoke("batch_analyze_tracks", ...)` as fire-and-forget**. On large selections this is the exact freeze-the-UI path the invariant exists to prevent.
5. **`OrganizePanel.handleOrganize` silently drops `data.errors > 0` to `markCompleted`** (`OrganizePanel.tsx:348, 356`).
6. **`batch_resolve_sync_conflicts_inner` is not cross-ecosystem atomic** (`health_commands.rs:87-157`). RB commits in a single tx, THEN Serato writes per-file after. If Serato partially fails, libraries diverge.
7. **Silent-swallow on Serato crate-file writes during sync** (`lib.rs:5638-5647`: `let _ = std::fs::write(...)` / `rename(...)`). `result.playlists_synced` overstates success; errors never appear in the Done list.
8. **Single-row conflict resolve bypasses Activity** (`HealthPanel.tsx:712-743`). Most-clicked sync-repair action is toast-only.
9. **StoresPanel.applyTagEdits + `lib/enrichment.ts` applyTagEdits call `publish_tags_to_*` without Activity tasks** — DB writes invisible to Task Center.
10. **Cloud direction still hardcoded to cadencedj.com/r2 while canon is OPEN** — `cloudBackup.ts:4` binding, UI says neutral "Cloud."
11. **`export_rekordbox_cleanup_xml` button visible on Duplicates screen** (`HealthPanel.tsx:2296`) AND `doRestore` rekordbox branch instructs users to "re-import your original XML backup" (`:1745`) — the deprecated flow is still advertised in the restore path.
12. **Conflict-detection model only catches 5 string fields** (title, artist, bpm, key, genre). Misses album / comment / label / remixer / year / rating / cue points / hot cues / loops / waveforms / grid / color tags / ratings. Treats "one side blank" as non-conflict.
13. **Two different path-normalization functions** for the same product concept.
14. **No ambient coherence signal** — zero grep hits for last-sync persistence.
15. **Cold-start blocks on full library IPC** — `App.tsx:278-306` `Promise.allSettled([detect_libraries, list_library_tracks, list_library_playlists])` before Splash hands off. On 40k tracks = time-to-interactive = full parse + whole-Vec IPC serialization.
16. **No cancellation primitive for any long-running Rust command.**
17. **Activity UI is adequate ≤10 tasks, weak ≥20** — no virtualization, no summary header, no running-section cap.
18. **Test culture is absent.** One test file × 10 assertions. No ESLint, Prettier, husky, .github/workflows, coverage tool.
19. **`cargo-audit` not installed** — `npm run audit:cargo` silently fails; Rust CVE surface unmeasured.
20. **Vite bundle 814 kB unsplit** (gzip 217 kB), over Vite's 500 kB warning. Two bundled `.wav` assets at ~1.6 MB + ~1.8 MB shipped inside `dist/assets/`.
21. **Typography + theme tokens defined but not adopted** — 841 hardcoded font-sizes, 744 hardcoded hex colors.
22. **Sidebar density** — 20+ entries with 7 Health children flat.
23. **`batch_analyze_tracks` as one sync `fn`** serializes all tracks on a single blocking thread.
24. **Health "Sync Conflicts" card count is stale-cached.**
25. **BatchEnrich apply has no undo primitive.**

---

## Library Sync Truth

**What "library sync" actually does right now (code-proven):** detects inequalities on 5 string fields between matched rekordbox/Serato tracks (path-lowercased); adds missing-from-one-side tracks in the chosen direction(s); runs `cross_library_sync_preview` first, then `cross_library_sync_execute`; writes rekordbox via chunked INSERT transactions; writes Serato via full tmp-rename rewrite; creates a backup of each before writing; aborts on backup failure; surfaces up to 4 inline errors + 2 safety-snapshot paths in the Done stage; marks the Activity task `markNeedsReview` on any error.

**What works:** bidirectional, backup-aborting, preview-gated, honest about errors in the Done stage, emits phased progress events, captures both DB's snapshots for restore.

**What doesn't:** only 5 fields compared; path normalization ad-hoc with two implementations; `playlists_synced` can overstate because Serato crate-file writes are silently swallowed; the primary command blocks the async runtime; batch resolve is not cross-ecosystem atomic; rekordbox chunk commits continue on per-row errors.

**What is ambiguous:** Done-stage headline says "Your libraries are in sync" after a partial run where errors were routed to needs-review. Honest in Activity, dissonant in the success hero.

**Is the promoted promise "seamless, trustworthy Serato ↔ rekordbox coherence" actually earned? Partially.** The trust primitives are all there for the write path. The coherence model is thin — 5 fields is not a DJ's full metadata surface, and ambient signal is zero.

---

## Design / Flow / Native Quality

**Premium where:** Commander (Raycast-class), native macOS menu + overlay titlebar + traffic lights, motion durations tight + reduce-motion respected, Onboarding feels native, translateZ rule upheld, HealthPanel idle + scanning + ScoreRing coherent, LibraryPanel virtualized table disciplined.

**Patched or thin where:**
- Typography tokens defined but panels use literals (841 hardcoded font-sizes, 40 sub-12px).
- Theme colors hardcoded at 744 sites.
- Sidebar density (20+ entries flat, 7 Health children not grouped).
- 📊 emoji in `InsightsPanel.tsx:42` — one non-native tell.
- "Coming Soon" pill at 9px in `Onboarding.tsx:572` — below stated 12px floor.
- SyncPanel idle state has no "last clean Nd ago" affordance.
- Activity UI has no counts-summary header; >20 running tasks overflow without virtualization.

Runtime-proven — NOT OBSERVED for hierarchy at monitor distance, real contrast on real display, sidebar density feel, traffic-light behavior under window drag. Tauri no-computer-use constraint is the hard floor.

---

## Background Work / Responsiveness Audit

**Non-blocking (code-proven):** `analyze_libraries` (spawn_blocking + 6-phase progress), `detect_duplicates`, `consolidation_preview`, `batch_scan_missing_files`, `batch_enrich_tracks` (genuine async with `tokio::join!`).

**Sync-but-spawn_blocking-thread (Tauri-handled):** `publish_tags_to_*`, `restore_*_backup`, `remove_*_track_refs`, `trash_audio_files`, `batch_analyze_tracks`, `list_library_tracks`, `list_library_playlists`.

**Blocks-the-async-runtime (code-proven hazard):**
- `cross_library_sync_execute` — async fn body does `std::fs::read`, `std::fs::write`, `rusqlite` writes on 40k library without `spawn_blocking`. **Biggest remaining beachball risk.**
- `consolidation_execute` — same pattern.

**UI-side bare-await freeze risks:** `LibraryPanel.tsx:2640` (big), `HealthPanel.tsx:1302` (refresh after batch analyze), `StoresPanel.tsx:332` (full library reload), `AppShell.tsx:565` (list_library_playlists on mount).

**Parallelism:** sync runs Serato-then-rekordbox **serial** (`lib.rs:5558, 5658`). No `tokio::try_join!`.

**Cancellation:** **not supported anywhere in Rust.** UI can stop listening; backend keeps running.

**Duplicate systems:** `JobQueuePopover.tsx` + `ScanProgressPill.tsx` are legacy / not JSX-rendered. TaskCenter is the live system. Dead code, not competing.

---

## Runtime-Proven vs Code-Proven vs Not-Observed

| Claim family | Runtime-proven | Code-proven | Not-observed |
|---|---|---|---|
| Activity routing coverage list | — | ✅ file:line matrix for 23 handlers | — |
| DB-safe rekordbox writes | — | ✅ tx + parameterized SQL | Real behavior under encrypted 40k master.db |
| Serato atomic write | — | ✅ tmp+rename | Real write timing |
| Needs-review helper invariant | — | ✅ useTaskCenter + TaskCenter | — |
| `"library"` Review → blank | — | ✅ AppShell routing gaps | Actual blank render (inferred, strongly) |
| Cross-library sync blocks runtime | — | ✅ async fn + sync fs/sqlite | UI frame-pacing, concurrent command queue |
| Batch resolve NOT cross-atomic | — | ✅ `health_commands.rs:87-157` | Real-library failure mode |
| Silent-swallow on Serato crate writes | — | ✅ `lib.rs:5638-5647` | Real frequency |
| Cold-start time-to-interactive | — | ✅ Promise.allSettled before Splash handoff | Real T2I on 40k |
| Batch-relocate safety regression | ✅ `cargo test` failure | ✅ health_commands.rs:722-730 | — |
| Rust warnings origin | ✅ `cargo check` | ✅ `lib.rs:3307-6108` cfg cargo-clippy | — |
| `export_rekordbox_cleanup_xml` still clickable | — | ✅ HealthPanel.tsx:2296 | — |
| TypeScript clean | ✅ `tsc --noEmit` | — | — |
| vite build 814 kB | ✅ `npm run build` | — | — |
| Premium design feel at monitor distance | — | ✅ motion+token+nativity evidence | **Core visual perception** |
| Commander UX premium | — | ✅ a11y + kbd + SVG | Real feel |
| Gray-complete-state bug | — | No code evidence | **Needs live observation** |
| Health Panel hierarchy under real load | — | Partial | **Live perception** |
| Actual DB state post-sync on real library | — | — | **Real beta-user validation** |

---

## Trust Risks (Prioritized)

1. **Needs-review Review button → blank screen at 7 callsites.**
2. **Rust safety regression on Health batch-relocate** — `batch_relocate_tracks_inner` no longer rejects nonexistent destination paths.
3. **`cross_library_sync_execute` blocks the async runtime** on the flagship wedge surface.
4. **OrganizePanel silent partial-success lie.**
5. **batch_resolve_sync_conflicts not cross-ecosystem atomic.**
6. **Silent Serato crate-write swallows** — `playlists_synced` overstates.
7. **Cloud direction hardcoded while canon is OPEN.**
8. **Single-row conflict resolve Activity bypass** + toast-only feedback.
9. **Cold-start full-Vec IPC** on real 40k libraries.
10. **Essentially zero frontend test coverage** — no safety net.
11. **`export_rekordbox_cleanup_xml` visible + referenced in restore text.**
12. **No cancellation.** A wrong-click 187-track cleanup cannot be stopped.

---

## Product-Truth Mismatches

| Claim | Code reality |
|---|---|
| "Activity invariant complete / every needs-review task is reachable or dismissible" | Dismiss fallback works, but 7 real callsites navigate to a blank screen |
| "reviewTarget `\"library\"` resolves to a generic library state" | Renders nothing at all |
| "Partial-success → needs-review across every long-running remediation" | True except OrganizePanel + single-row conflict resolve + StoresPanel applyTagEdits + enrichment.ts applyTagEdits |
| "All Rust warnings resolved except 12 upstream objc" | 12 first-party cfg warnings in lib.rs; 57 clippy warnings; 1 failing test |
| Architecture debt "2% → 60% coverage" | Unmeasured; single test file; 10 assertions |
| "Backup direction is iCloud-based" | Code binds to cadencedj.com/r2 |
| Release marketing "seamless library sync" | Real sync blocks the runtime, checks 5 fields, silent-swallow on playlists, no ambient signal |
| Implicit "we save you from losing your library" | No undo on batch enrich; no cancellation on any long op; single-row resolve has no Activity record |

---

## Below-The-Line / Explicitly Ignored

- AppShell library-coherence chip (next sprint, not this audit)
- Removing `export_rekordbox_cleanup_xml` button (post-launch per 2026-04-18 decision)
- `reviewTarget` precision tightening beyond the `"library"` fix
- Community / Practice / Insights / Stores deepening
- Cadence-owned analysis engine
- Traktor / Engine DJ
- Windows / multi-device sync / cloud library
- Onboarding 9px "Coming Soon" pill
- Emoji in Insights
- 815 kB bundle splitting / 3 MB inline .wav extraction
- Typography + theme token adoption sweep (post-launch)
- Sidebar density restructure
- Rust `#[cfg(cargo-clippy)]` → `#[cfg(clippy)]` cleanup
- cargo-audit install + CI pipeline (after beta)

---

## Beta Readiness Judgment

**NOT YET — ship-now would be irresponsible.** Release mechanics are validated; product truth is not. Three concrete reasons:

1. **Activity invariant has named holes in code** that contradict the brain's "complete" claim. The Review-button-blank-screen at 7 callsites is the kind of UI failure a DJ tells friends about.
2. **Rust flagship safety test is red.** `batch_relocate_tracks_inner` accepts nonexistent destination paths.
3. **cross_library_sync_execute blocks the async runtime** on the literal product-wedge surface.

Any one is enough to hold the beta. Together they are fatal against the explicit trust-first product promise. Shippable baseline is within one tight sprint, not a broad effort.

---

## Single Highest-Value Next Move

**"Trust-invariant repair sprint" — restore truth to claims already made.** Four bounded edits, zero broadening:

1. **Fix the `"library"` Review-nav blank-screen.**
   - Option A (preferred): add `"library"` to `isLibraryView` in `AppShell.tsx:947` and default it to all-library view.
   - Option B (precision): tighten the 7 callsites to specific `ActiveView` values (`"library-all"` in most cases).
2. **Re-green `test_batch_relocate_rejects_nonexistent_paths`.** Re-introduce the path-existence guard in `batch_relocate_tracks_inner` OR update the test to reflect deliberately-changed behavior.
3. **Wrap `cross_library_sync_execute` body in `spawn_blocking`** (or split the fs/sqlite sections out).
4. **Route `OrganizePanel.handleOrganize` partial-success to `markNeedsReview`** — mirror the SyncPanel pattern (~8 lines).

Total surface: ~4 files, ~40 LOC. No new features, no design work, no broadening.

---

## Optional Second Move (Tightly Coupled)

**Yes — add item 5:** route single-row `HealthPanel.handleResolveConflict` through Activity. Same 3-way pattern (~15 LOC). Tightly coupled because this is the most-clicked sync-repair action and the only remaining Activity-bypass on the primary wedge surface.

**Chip deferred** — correctly. Its preconditions (ambient signal inheriting honesty from the loop) are only true *after* item 1 is fixed.

---

## Release Impact

**0.9.7 should NOT go out as currently on origin/main.** Release mechanics are validated and correct — but the audit surfaces three code-vs-claim gaps that will burn beta-user trust at exactly the trust-first moments Cadence promises to protect. The gap between "34 commits shipped + mechanics validated" and "beta-worthy" is one tight sprint, not another rewrite.

**Exact pre-beta gates:**
1. Trust-invariant repair sprint (items 1–5 above).
2. Re-run `cargo test --lib` and `npx tsc --noEmit` — both must be green.
3. Commit as a single `chore(release): pre-beta trust-invariant repair` (or similar).
4. Version bump 0.9.6 → 0.9.7 (5 must-change source files).
5. Build universal, notarize, staple, upload to Vercel Blob, cut GitHub Release v0.9.7.

The chip lands in the **next** cycle, not this one.
