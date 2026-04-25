# 01 — Risk Register (HEAD `0c0bd18`)

Top-ranked risks by severity × likelihood × surface, evidence-grounded. Cross-referenced to Trust-Flow Map (`04-`), Structural Inventory (`02-`), Hardcoded Debt (`03-`), and Rewrite Watchlist (`05-`).

---

## Tier 1 — Release-blocking trust / data integrity

### T1-1 · Duplicates Remove: no atomicity, no snapshot, no Activity (F-RF-3..5, R-7)
- **Severity:** Critical. RB success + SR fail = library split state. Core destructive moment with no path back.
- **Evidence:** `src/panels/HealthPanel.tsx:1050-1074` — sequential `remove_rekordbox_track_refs` + `remove_serato_track_refs` invokes with no `addTask`, no snapshot, no atomicity guard.
- **Class:** **0.9.7 blocker** (patch addTask + snapshot wrap) AND **1.0 bounded rewrite** (unify into atomic Rust call).

### T1-1b · Duplicates Remove: playlist references DELETED, not substituted (NEW 2026-04-25 · C-14)
- **Severity:** Critical — DJ-trust violation. A curated playlist (set list, harmonic-mix sequence, energy arc) loses its entry when its reference track is removed as a duplicate, even though the kept duplicate is still in the library and the cluster model already knows the kept track. The DJ gets back a corrupted setlist with silent gaps.
- **Evidence:** `src-tauri/src/lib.rs:4811` — bare `DELETE FROM djmdSongPlaylist WHERE ContentID IN (...)` with no substitute step. `remove_rekordbox_track_refs_inner(paths: Vec<String>)` (lib.rs:4741) and `remove_serato_track_refs_inner` (lib.rs:3760) accept no `substitute_with_path` parameter. Cluster model HAS the kept-path: `HealthPanel.tsx:2797` `changeKeep` callback. The data flow exists; the IPC signature is the gap. Substitution PATTERN already in repo: `lib.rs:5978-5987` shows `INSERT INTO djmdSongPlaylist ... WHERE NOT EXISTS` from `cross_library_sync_execute` — directly applicable.
- **Class:** **0.9.7 blocker (C-14)**. Bounded ~4-6 hours: Rust IPC signature extension (`substitute_with_path: Option<String>`) + UPDATE-with-NOT-EXISTS-guard substitute logic in both `remove_*_track_refs_inner` + frontend wire-through in `executeRemove` / `applyDupActions` / `applyBucket` + helper-test pinning the no-double-insert invariant. Schedule BEFORE or alongside C-3 to avoid wrapper-rewire.

### T1-2 · Quality Coach Replace: no Activity, backup-abort unverified (F-RF-1..2)
- **Severity:** Critical. Destructive file replacement; user sees zero Activity row. Snapshot path unverified.
- **Evidence:** `HealthPanel.tsx:914-963::confirmReplaceTrack` invokes `replace_audio_file` at line 925 without `addTask`. Rust contract unverified.
- **Class:** **0.9.7 blocker.**

### T1-3 · Sync Conflicts batch cross-ecosystem partial atomicity (1A.1.5, R-6)
- **Severity:** Critical-structural. Audit-deferred 3+ sprints. Inside the highest-trust flow.
- **Evidence:** Single-row "both" target IS atomic (`core/sync_commands.rs:174-218`). Batch path NOT — RB commits per-tx, then SR writes per-file after. SR partial-fail = libraries diverge.
- **Class:** **1.0 bounded rewrite** (acceptable in 0.9.7 only with honest copy naming the limitation).

### T1-4 · Backups Cleanup: silent multi-delete, no Activity (F-RF-7..8)
- **Severity:** High. Multi-delete with per-item failures silently caught.
- **Evidence:** `BackupsPanel.tsx:492-505::handleCleanup` loops `invoke("delete_backup")` at line 497 with no `addTask`; line 499 try/catch swallow.
- **Class:** **0.9.7 blocker.**

### T1-5 · Missing Files scan: no Activity (F-RF-6)
- **Severity:** Medium-high. Long-running scan with no Activity surface — violates master-status's own contract for long-running operations.
- **Evidence:** `HealthPanel.tsx:1075-1190::handleScanForFile` invokes `scan_missing_files_advanced` at line 1135 with no `addTask`.
- **Class:** **0.9.7 blocker.**

### T1-6 · Organize "Both" partial cancel (1B.1.5, F-RF-12)
- **Severity:** High. Cancel button doesn't actually cancel — RB cancel returns true but SR phase still kicks off.
- **Evidence:** `OrganizePanel.tsx:330-372` — sequential RB then SR; no check on rbResult.cancelled before SR invoke at line 559.
- **Class:** **0.9.7 blocker** (truthfulness — fix or honest copy).

### T1-7 · `create_manual_backup` partial-fail branch (F-RF-9)
- **Severity:** Medium-pending. Depends on Rust contract shape.
- **Evidence:** `BackupsPanel.tsx:524-545` only has `markCompleted` / `markFailed` paths; if Rust returns partial success (e.g., RB OK + SR fail, or iCloud mirror fail), no `markNeedsReview` branch.
- **Class:** **0.9.7 blocker pending N-4** (verify Rust signature; fix if applicable).

---

## Tier 2 — Release-blocking false / misleading state

### T2-1 · Cloud canon contradiction (R-4)
- **Severity:** High. Code header in `src/lib/cloudBackup.ts` documents R2; canon claims iCloud; both shipped.
- **Evidence:** `BackupsPanel.tsx:15` imports R2 client; `src-tauri/src/core/backup.rs:128-298` ships full iCloud implementation with passing tests; UI labels say "Cloud" without disambiguation.
- **Class:** **0.9.7 blocker.** Decision (Phase B) + minimal code consequence.

### T2-2 · Master-status numeric drift (multiple)
- **Severity:** Process risk. Stakeholder-facing canon document has known-stale numbers.
- **Evidence:** HealthPanel +51%, font-size +16%, hex +14%, sub-12px +55%, raw invoke<> +139%, DangerConfirmModal claim FALSE.
- **Class:** **Process** — does not block release but should be reconciled before any external review.

### T2-3 · `markCompleted` calls outside error-guards (N-2)
- **Severity:** Pending. Subagent flagged 6 sites in HealthPanel needing visual inspection.
- **Evidence:** `HealthPanel.tsx` lines 494, 711, 789, 857, 1001, 1270 — `markCompleted` calls without visible error-guard branches in subagent grep.
- **Class:** **0.9.7 blocker pending A2 verification.** Any unguarded site is a Tier 1 trust contract violation.

---

## Tier 3 — Release-blocking journey / flow failure

### T3-1 · A1 + 4.2 BLK on notarized binary, 5+ days
- **Severity:** Process risk. Drift rule: BLK >7 days = the blocker is the work. 2 days from threshold.
- **Evidence:** Master-status; deep-link handler only registers on signed builds; dev mode polls.
- **Class:** **0.9.7 blocker.** Either cut signed beta build today, or add Tauri integration-test harness for deep-link receipt (S-8 8.7).

### T3-2 · 40k library cold-start untraced (N-7)
- **Severity:** High potential. Targets DJs with deep collections; no measurement.
- **Evidence:** `App.tsx:278-306` `Promise.allSettled` of full Vec IPC before Splash hands off.
- **Class:** **1.0 blocker.** Phase A2 measurement.

### T3-3 · Onboarding 9-step state-machine integrity untested at HEAD (N-8)
- **Severity:** High. First-impression surface; recovery paths (decline / quit / plan-mismatch / Stripe-lag) never re-traced since v0.9.4.
- **Class:** **1.0 blocker.** Phase A2 audit.

### T3-4 · Phase 1A/1B-class audit gap on 4 trust flows (N-6)
- **Severity:** High. False sense of completeness. Stores publish, BatchEnrichUI aggregate, Library Publish-to-Both, AppShell auto-scan never code-traced at terminal-mapping rigor.
- **Class:** **1.0 blocker.** Phase A2.

---

## Tier 4 — Release-blocking architecture / structural

### T4-1 · HealthPanel concern density (R-1)
- **Severity:** Critical. 3,880 lines, 12 concerns, 49 markX calls — 45% of repo's Activity terminal logic in one file.
- **Class:** **1.0 bounded rewrite blocker.** Without this, future fix is one bad merge from regression.

### T4-2 · LibraryPanel concern density (R-2)
- **Severity:** Critical. 3,536 lines, 12+ concerns, custom modals bypassing primitive.
- **Class:** **1.0 bounded rewrite blocker.**

### T4-3 · `lib.rs` 17-domain monolith (R-3)
- **Severity:** High. 6,728 lines; sibling `core/*_commands.rs` files exist but glue/dispatch/business inconsistently distributed.
- **Class:** **1.0 bounded rewrite blocker.**

### T4-4 · `#14` count cache root cause band-aided (R-5)
- **Severity:** Medium. Live-reconcile patch deployed; root invariant unfixed.
- **Class:** **1.0 bounded rewrite blocker.**

### T4-5 · DangerConfirmModal claim was false; 1 of 5 callers migrated (R-8)
- **Severity:** Medium. Master-status promised the rule-of-five; reality is 1.
- **Class:** **1.0 bounded rewrite blocker** (or delete the primitive).

### T4-6 · Selection primitive incomplete adoption (R-9)
- **Severity:** Medium. LibraryPanel + PrepPanel roll own.
- **Class:** **1.0 bounded rewrite blocker.**

### T4-7 · Virtualized-list 3× duplication (R-10)
- **Severity:** Medium. LibraryPanel OVERSCAN=8, OrganizePanel OVERSCAN=5, HealthDrillComponents custom — inconsistent.
- **Class:** **1.0 bounded rewrite blocker.**

---

## Tier 5 — Release-blocking premium-bar / UI / coherence

### T5-1 · Hardcoded debt grew during product sweep
- **Severity:** Process risk + premium-bar gap. Tokens defined but not consumed.
- **Evidence:** font-size 841 → 975 (+16%); hex 744 → 851 (+14%); sub-12px 40 → 62 (+55%).
- **Class:** **1.0 blocker** (post-R1/R2/R3 sweep).

### T5-2 · 23 brand-color hex hardcodes despite tokens (P-1)
- **Severity:** Medium. Premium-bar consistency.
- **Class:** **1.0 blocker patch** (regex sweep).

### T5-3 · Onboarding inline-style colors (P-2)
- **Severity:** Medium-high. First-impression surface; visible token bypass.
- **Evidence:** `Onboarding.tsx:1009, 1011`.
- **Class:** **0.9.7 blocker patch.**

### T5-4 · Premium-bar review on F-1 / F-3 / F-6 / F-7 not performed (N-9)
- **Severity:** High. Code-shipped ≠ premium-complete.
- **Class:** **1.0 blocker.** Phase A2 with `top-design`, `refactoring-ui`, `ux-heuristics` skills.

### T5-5 · Light theme half-shipped (N-5)
- **Severity:** Decision-pending. `[data-theme="light"]` overrides exist; light theme is parallel codepath untested.
- **Class:** **0.9.7 decision** + sized after.

### T5-6 · Sub-12px sites grew despite S-6.5 closure
- **Severity:** Medium. 40 → 62 sites (+55%) — recent F-1/F-3/F-7 sprints shipped new sub-floor sites.
- **Class:** **1.0 blocker** (post-decision; per-site triage required).

---

## Tier 6 — Release-blocking destructive workflow weakness

### T6-1 · DangerConfirmModal not adopted at Library destructive surfaces (R-8)
- **Severity:** Medium. Two destructive callsites (LibraryPanel:2959, 3402) use bespoke `lp-dialog`.
- **Class:** **1.0 blocker.**

### T6-2 · Entitlement defense-in-depth gap (F-RF-10, F-RF-13, P-7)
- **Severity:** Medium. Two handlers rely solely on UpgradeGate / mismatch guard.
- **Class:** **1.0 blocker patch.**

---

## Tier 7 — Process / non-product risk

### T7-1 · Test coverage <1% meaningful; no E2E
- **Severity:** High process risk. 11 helper-test files (164 assertions) for 14 panel files + 6,728-line Rust monolith.
- **Class:** **1.0 blocker** for at-minimum 7 E2E happy-paths.

### T7-2 · No CI gate
- **Class:** **1.0 blocker** for `.github/workflows/`, ESLint, Prettier, husky, cargo-audit.

### T7-3 · 814 kB unsplit bundle + 3 MB inline .wav assets
- **Class:** **1.0 blocker** (cold-start + perf argument).

### T7-4 · Sprint hypnosis — slice-honesty masking cumulative drift
- **Severity:** Medium-high meta-risk. 21-commit sessions are exceptional but cumulative state under-assessed in master-status.
- **Class:** **Process discipline** — Phase B decision freeze must explicitly resist shrinking the rewrite list.

---

## Top 10 ranked (synthesis)

1. **T1-1** Duplicates Remove atomicity (0.9.7 + 1.0 rewrite)
2. **T1-3** Sync Conflicts batch atomicity (1.0 rewrite; 0.9.7 with honest copy)
3. **T1-2** Quality Coach Replace no Activity + backup-abort verification (0.9.7)
4. **T2-1** Cloud canon contradiction (0.9.7 decision)
5. **T1-4** Backups Cleanup silent multi-delete (0.9.7)
6. **T4-1** HealthPanel split (1.0 rewrite)
7. **T4-2** LibraryPanel split (1.0 rewrite)
8. **T1-6** Organize "Both" partial cancel (0.9.7)
9. **T2-3** `markCompleted` outside error-guards (0.9.7 pending A2)
10. **T1-5** Missing Files scan no Activity (0.9.7)
