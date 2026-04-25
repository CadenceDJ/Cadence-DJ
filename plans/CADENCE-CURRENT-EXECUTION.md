# Cadence — Current Execution (read-first)

> **Authoritative as of 2026-04-25.** Compact, fast-load. Branch off here, not from `current-plan.md` (archived) or `PICKUP.md` (low-trust).

## Repo

- **HEAD:** `0c0bd18` (`fix(export): partial-fail Activity terminal mapping (Phase 1B audit blocker)` · 2026-04-25 04:57)
- **Branch:** `main` · 71 local commits ahead of `origin/main` · do NOT push without user confirmation
- **Version:** 0.9.6 across 5 sites — VERSION, package.json, src-tauri/Cargo.toml, src-tauri/tauri.conf.json, src/changelog.ts
- **Working tree:** 2 modified (`PICKUP.md`, `package-lock.json` postcss bump) + several untracked audit artifacts (audit workspaces + AGENTS.md + .claude/rules/)

## Release posture

- **0.9.7 = LAST BETA.** Ships after Phase A2 closure + Phase B decisions + Phase C patches.
- **1.0 = FULL RELEASE.** Ships after Phases D (rewrites) + E (premium polish + token sweep) + F (perf + cold-start) + G (E2E + CI) + H (final audit) + I (release mechanics).
- **Realistic 1.0 calendar:** 6-9 working weeks from 2026-04-25. See `plans/audit-2026-04-25-pre-release/06-AUDIT-EXECUTION-PLAN.md`.

## Current audit phase

- **A0 + A1 complete:** `00-CURRENT-TRUTH.md` · `01-RISK-REGISTER.md` · `02-STRUCTURAL-INVENTORY.md` · `03-HARDCODED-DEBT.md` · `04-TRUST-FLOW-MAP.md` · `05-REWRITE-WATCHLIST.md` · `06-AUDIT-EXECUTION-PLAN.md` · `07-PREMIUM-STANDARDS-ADDENDUM.md`
- **A2.0 – A2.4 complete:** evidence files in `plans/audit-2026-04-25-pre-release/evidence/`
- **A2.5 – A2.12 pending:** source-chip · premium-bar + background-orb · cold-start · onboarding state-machine · hardcoded triage · light-theme decision input · click-path · auth deep-link harness

## Confirmed 0.9.7 blockers (Phase C — 12 items, ~1.5-2 working days)

| # | Patch | File:line | Source |
|---|-------|-----------|--------|
| ~~C-1~~ | ~~Quality Coach Replace `addTask` wrap~~ | ~~`HealthPanel.tsx:912`~~ | **PATCHED 2026-04-25 — `confirmReplaceTrack` Activity-routed via new `"replace"` TaskType; success → `markCompleted`, warnings → `markNeedsReview` with `"health-quality"` reviewTarget, failure → `markFailed`; DJ-clear copy ("Replace low-quality track" / "Checking replacement…" / "Replacement complete…" / "Replacement finished with N warning(s). Review before moving on."). tsc + vitest 164/164.** |
| ~~**C-3 + C-14 cluster**~~ | **PATCHED 2026-04-25 (commit `40af55d`).** Duplicate Cleanup Preservation Cluster shipped: (a) frontend `buildDupCleanupSubstitutes(clusters, decisions, scopeIds?)` helper extracted to `src/lib/duplicates.ts` with 10 unit tests pinning emit / scope / dedup / out-of-range / self-keep invariants; `RemovalToggles`+`ClusterDecision` types lifted out of `HealthPanel.tsx` into the same lib. (b) 6 dup-IPC callsites wired: `executeRemove` (single-track) passes `substitutes: undefined` explicitly; `applyBucket` and `applyDupActions` build a scoped substitutes map and pass it to both Rust IPCs. (c) Rust signatures extended: `remove_rekordbox_track_refs[_inner]` gains `substitutes: Option<HashMap<String,String>>`; `remove_serato_track_refs[_inner]` gains it as a 3rd param; both internal `trash_audio_files` callers updated to pass `None`. (d) Rekordbox preservation: UPDATE-with-NOT-EXISTS migrates `djmdSongPlaylist.ContentID` to kept track (with same-playlist dedup) BEFORE the existing DELETE inside `core::rb_conn::with_transaction` — `djmdCue` and `djmdContent` still bare-DELETE (cues don't merge; content delete is the actual track removal). (e) Serato preservation: new `substitute_or_remove_otrk_blocks` in `core/serato.rs` rewrites `pfil`/`ptrk` path-tag values to kept path, dedups when kept already present in file, falls through to existing `remove_otrk_blocks` when substitutes empty. (f) Tests: 4 in-memory-SQLite tests pin the rb UPDATE-with-NOT-EXISTS pattern (migrate / dedup / mixed-membership / no-substitute fallthrough); 5 Serato tests pin the otrk substitute (rewrite / dedup / removal-only / round-trip-decode / no-op-empty). Snapshot/backup-abort unchanged; no atomicity rewrite; no R-1 monolith split. tsc clean · vitest 174/174 (164 + 10 helper) · cargo test --lib 87/0/3 (78 + 4 SQL + 5 Serato). | `src/lib/duplicates.ts` · `src/panels/HealthPanel.tsx` · `src-tauri/src/lib.rs` · `src-tauri/src/core/serato.rs` · `tests/duplicateCleanupSubstitute.test.ts` | A2.3 (C-3) + A2.1 (C-14) |
| ~~C-4~~ | ~~Missing Files scan `addTask`~~ | ~~`HealthPanel.tsx:1758`~~ | **VERIFIED-NO-FIX-NEEDED 2026-04-25 — already Activity-routed at HEAD: `addTask("missing-scan", "Searching disk for N missing files")` at `HealthPanel.tsx:1772` BEFORE the `batch_scan_missing_files` IPC at `:1778`; `updateTask` at `:1777, :1783-1785`; `markCompleted` at `:1786`; `markFailed` in catch at `:1789`; `<ActivityRunningBanner>` defensive UI signal at `:1809`. A2-3 cited `:1758` was a misread — that line is the visual section-header `<div>`, not the IPC invoke. Only one production-path `batch_scan_missing_files` invoke exists in src/ (confirmed via grep).** |
| ~~C-5~~ | ~~Backups Cleanup `addTask` + per-item failure surfacing~~ | ~~`BackupsPanel.tsx:492-505`~~ | **PATCHED 2026-04-25 — `handleCleanup` Activity-routed via existing `"backup"` TaskType; per-iteration `updateTask` with progress + live `X removed · Y failed` detail; three-branch terminal mapping mirrors `executeRestore` (clean → `markCompleted`, partial → `markNeedsReview` with `"backups"` reviewTarget + `failed` resultCount, all-fail → `markFailed` with aggregated per-item error string); reports actual `freedBytes` summed from successful deletes (replaces misleading planned-total `cleanupBytes` in toast); modal/loading cleanup + `loadBackups()` moved into `finally` for trust under any branch. Commit `131fd18`. tsc + vitest 164/164.** |
| ~~C-6~~ | ~~Duplicate scan auto-trigger `addTask`~~ | ~~`HealthPanel.tsx:2755`~~ | **VERIFIED-NO-FIX-NEEDED 2026-04-25 — already Activity-routed at HEAD: `addTask("dup-scan", "Scanning for duplicates")` at `HealthPanel.tsx:2772`; full terminal mapping at `:2797-2803` (markNeedsReview if clusters > 0, markCompleted if 0, markFailed in catch); auto-trigger useEffect at `:2810-2814` calls `startDupScan` (Activity-routed); all 4 manual button sites (`:3295, 3439, 3610, 3633`) call `onClick={startDupScan}`. A2-3 cited `:2755` was a misread — that line is inside the Serato-restore `markFailed` handler, unrelated to dup-scan.** |
| ~~C-7~~ | ~~Missing Files relocate `addTask`~~ | ~~`HealthPanel.tsx:576`~~ | **VERIFIED-NO-FIX-NEEDED 2026-04-25 — already Activity-routed at HEAD: `addTask("relocate", "Relocating N missing file(s)")` at `HealthPanel.tsx:572` BEFORE the `batch_relocate_tracks` IPC at `:576`; full terminal mapping at `:600-604` (markNeedsReview if warnings, markCompleted clean, markFailed in catch). Adjacent single-track paths also wrapped: `handleScanRelocate` at `:776-789`, `handleRelocateTrack` at `:842-857`. Only one production-path `batch_relocate_tracks` invoke in src/. A2-3 cited `:576` (the IPC line) but missed the addTask 4 lines earlier — same false-positive pattern as C-6 + C-4.** |
| ~~C-8~~ | ~~Missing Files trash refs `addTask`~~ | ~~`HealthPanel.tsx:2927/2939/2951`~~ | **REFUTED 2026-04-25 — audit conflation. Two separate flows were combined under one cite: (a) Missing Files Remove Dead → button at `:1798/1841/2281` → `setPendingBatchAction({ kind: "remove", view: "health-missing-files" })` → `BatchConfirmModal` at `:2586` → `handleBatchRemove("both")` at `:2593` → fully wrapped at `:432-501` with `addTask("bulk-remove", ...)` and honest terminal mapping (`markNeedsReview` if warningCount > 0 from errors+cross_ref+trashFailed at `:484-491`; `markCompleted` clean at `:494`; `markFailed` in catch at `:497`). (b) The cited `:2927+` lines are inside `applyBucket` dup-clean handler — wrapped under TaskType `"dup-clean"` at `:2928-2931` with terminal mapping at `:2991-3000`. `trash_audio_files` is only invoked at `:2971` inside the dup-clean wrap, not in any Missing Files flow. No real gap exists.** |
| ~~C-9~~ | ~~LibraryPanel V-1 — `batch_analyze_tracks` errCount-aware terminal mapping~~ | ~~`LibraryPanel.tsx:2042`~~ | **PATCHED 2026-04-25 — three-branch error-aware mapping (markFailed all-fail; markNeedsReview partial; markCompleted clean) with `"library-all"` reviewTarget; tsc + vitest 164/164 green** |
| ~~C-10~~ | ~~BatchEnrichUI matchCount-only guard fix~~ | ~~`BatchEnrichUI.tsx:231-234, 265-268`~~ | **PATCHED 2026-04-25 — uncommitted; tsc + vitest 164/164 green; awaiting user commit auth** |
| ~~C-11~~ | ~~Onboarding inline-style colors → tokens~~ | ~~`Onboarding.tsx:1009, 1011`~~ | **PATCHED 2026-04-25 — `var(--text-3)` token consumption replaces dark/light RGBA literals; tsc + vitest 164/164. Adjacent `<p>` color hardcode at line 1007 noted as separate scope.** |
| ~~C-12~~ | ~~Organize "Both" partial cancel — short-circuit before SR~~ | ~~`OrganizePanel.tsx:555-580`~~ | **PATCHED 2026-04-25 — `if (rbData.cancelled)` short-circuit synthesizes zero `OrgResult` with `cancelled:true`; SR phase no longer runs after RB-phase cancel; downstream merge + `markCancelled` mapping unchanged. tsc + vitest 164/164.** |
| ~~C-13~~ | ~~Cloud canon resolution per Phase B decision~~ | ~~`BackupsPanel.tsx` + native iCloud mirror path~~ | **PATCHED 2026-04-25 — Option A approved for 0.9.7. Desktop Backups are now local-first with automatic best-effort iCloud Drive mirroring when available; the misleading cadencedj.com/R2 generic Cloud tab, cloud upload button, Auto-sync localStorage path, cloud upload/download/list UI, and `cloudBackup.ts` desktop imports were removed from `BackupsPanel.tsx`. Native backup semantics remain unchanged: local backup failure is fatal; iCloud mirror failure is non-fatal and surfaced as "iCloud Drive unavailable." Website/R2 backend code remains untouched and dormant for desktop 0.9.7.** |
| ~~C-14~~ | ~~Duplicate playlist-reference preservation~~ | ~~`lib.rs:4741-4830` + `lib.rs:3760-3870`~~ | **MERGED INTO C-3+C-14 CLUSTER 2026-04-25** — see C-3 row above. Bundled because both touch the same Rust IPC pair (`remove_rekordbox_track_refs`, `remove_serato_track_refs`); landing them together avoids signature-change churn. AWAITING APPROVAL before implementation. |

REFUTED (no patch needed): `replace_audio_file` backup-abort verification — Rust contract honored at `health_commands.rs:415-418`.

## A1 / 4.2 (BLK on notarized binary, 5+ days)

- **A1:** wrong-account mismatch intercept on real `cadence://` deep-link
- **4.2:** 3-method auth retest (email / Apple / Google) with screenshots
- **Escape valves:** (a) cut signed beta build today; (b) Tauri integration-test harness for deep-link receipt (S-8 8.7)
- **C-13 cloud canon resolved for 0.9.7:** local-first backups with automatic iCloud Drive mirror when available; no Cadence-hosted/R2 desktop backup surface.

## Confirmed 1.0 rewrite watchlist (10 items)

R-1 HealthPanel split · R-2 LibraryPanel split · R-3 lib.rs decomposition · R-4 cloud canon resolution · R-5 #14 count cache root cause · R-6 Sync Conflicts batch atomicity (LIKELY DOWNGRADE per A2-1 + A2-4 evidence; needs final 5-line `publish_tags_to_serato_inner` quote) · R-7 Duplicates Remove unification · R-8 DangerConfirmModal full migration (master-status "5 callers" claim was FALSE; reality is 1 caller) · R-9 Selection primitive consolidation · R-10 Virtualized-list primitive

## Source-of-truth cascade (when sources disagree)

1. Repo HEAD code (truth-by-execution)
2. A2 evidence (`plans/audit-2026-04-25-pre-release/evidence/A2-*.md`)
3. Phase 1A / 1B evidence (`plans/AUDIT-PHASE-1A-EVIDENCE.md`, `1B-EVIDENCE.md`)
4. `plans/CADENCE-MASTER-STATUS.md` (sprint board + Release Gate)
5. `plans/CADENCE-OPERATING-STANDARD.md` (operating discipline)
6. `plans/product-north-star.md` (vision)

## Files NOT to use as execution truth

- `PICKUP.md` — handoff-skill written; banner-stamped; tooling-required
- `.context/TRUTH.md` — redirect stub
- `.context/ISSUES.md` — redirect stub
- `.context/DECISIONS.md` — append-only history; banner-stamped
- `.context/VERIFY.md` — checklist starter; banner-stamped
- `plans/archive/superseded-2026-04-25/current-plan.md` — archived; do not resurrect
- `plans/archive/superseded-2026-04-25/SPRINT-BACKLOG.md` — archived
- `~/.claude/projects/-Users-nadim/memory/session-*.md` — low-trust hint only
- Any global memory file — cross-project; not Cadence execution truth

## Whole-surface quality standard (read before any task)

Every audit / fix / coding task evaluates the WHOLE quality impact of the touched area: code correctness · architecture · hardcoded debt · UI / UX / layout · graphics · alignment · spacing · typography · copy · interaction · Activity truth · trust · performance · maintainability · patch-vs-rewrite judgment.

**Disciplined absorption:** fix-bounded-related-issues-now, record-broader-as-follow-up, stop-and-rewrite-if-structure-wrong, no-app-wide-sprawl. **Audit-evidence skepticism:** re-verify every blocker from HEAD before patching (C-6, C-4 were both false positives).

Full standard: `plans/CADENCE-OPERATING-STANDARD.md` § "Whole-Surface Quality Standard (added 2026-04-25)".

## Active constraints

- **No-monolith rule:** if next change worsens HealthPanel / LibraryPanel / AppShell / lib.rs concern count, stop and propose bounded split first.
- **Hardcoded-as-structural rule:** every hardcode classification in A2.9 must say release-blocker / 0.9.7 / 1.0 / bounded-rewrite / token-migration / safe-defer with rationale. No "sweep later."
- **Activity 7-question contract** binding for all long-running commands (see `07-PREMIUM-STANDARDS-ADDENDUM.md`).
- **Visual fidelity** is part of release argument, not polish. Background-orb retina behavior gets explicit 0.9.7 / 1.0 / defer classification in A2.6.
- **No deletes / no archive moves without manifest** (see `plans/context-diet-2026-04-25/ARCHIVE-DELETE-PLAN.md`).
- **Phase B decision freeze:** cloud canon resolved for 0.9.7; light-theme and A1 escape-valve decisions still need explicit release classification.
- **Push: never without user confirmation.**
- **Git identity for Cadence:** `hello@cadencedj.com`.

## Read-first protocol

1. Read this file (`CADENCE-CURRENT-EXECUTION.md`).
2. If working on audit: read only the relevant `plans/audit-2026-04-25-pre-release/` artifact for the active phase.
3. If working on patch: read only the relevant `evidence/A2-*.md` for the patch's source.
4. Use targeted grep / line-range Reads instead of loading 38 KB master-status.
5. Do NOT read `PICKUP.md`, `.context/*`, session-* memory files for execution truth.
6. For rewrite work: read `05-REWRITE-WATCHLIST.md` first, then specific evidence files.

## Next active step

**Phase C status:** C-1, C-3/C-14, C-4, C-5, C-6, C-7, C-8, C-9, C-10, C-11, C-12, and C-13 are patched/refuted/verified. The remaining pre-release work is not another Phase C patch; it is full A-Z release-candidate validation before any release mechanics.

After Phase C burndown:
- A2.5 source-chip primitive verification (~0.25 day)
- A2.6 premium-bar design review + background-orb (~1.5 days)
- A2.7-A2.12 remaining audit passes
- Phase D structural rewrites (R-1..R-10)

## Where Phase B decisions land

`plans/audit-2026-04-25-pre-release/B-DECISION-FREEZE.md` (to be created when Phase B begins).
