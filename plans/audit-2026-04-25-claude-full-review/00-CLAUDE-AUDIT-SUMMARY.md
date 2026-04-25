# Claude Full Review — Audit Summary

**Date:** 2026-04-25
**Auditor:** Claude (Opus 4.7)
**Repo:** `/Users/nadim/Projects/cadence/dj` · HEAD `9a25487` · branch `main` · 91 commits ahead of `origin/main`
**Working tree:** `M src/panels/OrganizePanel.tsx` (+150/−38), `M src/panels/OrganizePanel.css` (+87/−), `M package-lock.json`, untracked audit artifacts and rules.
**Validation at audit time:** `tsc --noEmit` clean · `vitest` 15 files / **190 tests** passed · `cargo test --lib` **87 / 0 / 3** · `cargo check --lib` 14 warnings (12 objc FFI macro cfg + 1 unused mut + 1 misc) · `npm run build` succeeds with chunk-size warning · `npm audit --audit-level=moderate` 0 vulnerabilities.

This audit complements `plans/audit-2026-04-25-full-a-z/` (Codex) and `plans/audit-2026-04-25-pre-release/` (A0–A2 evidence). Where this audit conflicts with Codex, the difference is called out explicitly with file:line evidence from HEAD. Codex remains supporting evidence; this folder is the new authoritative entry point.

## Verdict

**0.9.7 is closer than `audit-2026-04-25-full-a-z/00-AUDIT-SUMMARY.md` says.** Two of Codex's "Critical" Sync/Library claims are stale at HEAD and rank below the Top 10 in this audit:

| Codex claim | HEAD reality |
|---|---|
| Sync execute sends `file_paths: []` (`SyncPanel.tsx:161`) | **STALE.** HEAD uses `syncExecutionFilePaths(preview, direction)` from `src/lib/syncPreviewIdentity.ts:45` — selected intent is preserved and tested in `tests/syncPreviewIdentity.test.ts`. |
| Library row keys use `key={t.seed ?? i}` (`LibraryPanel.tsx:2624`) | **STALE.** HEAD uses `key={libraryRowKey(t)}` from `src/lib/libraryRowKey.ts:20` — pinned by `tests/libraryRowKey.test.ts`. |
| Sync preview row keys use index | **STALE.** HEAD uses `syncTrackPreviewKey(t, source)` (`SyncPanel.tsx:417`). |
| Organize pagination is source-blind | **STALE.** HEAD passes `source: "rekordbox"`/`"serato"` explicitly in `loadMoreRows` and the both-mode `handleScan` sequence (`OrganizePanel.tsx:535-545, 555-580`). |

**Genuinely-still-blocking for 0.9.7:** A1 + 4.2 (notarized binary) only. Everything else is should-fix or 1.0.

**0.9.7 release-mechanic blockers (true):** 2 — A1 wrong-account intercept, 4.2 three-method auth retest. Both BLK on a notarized RC build (5+ days). `C-13` cleanup is functionally complete; copy debt remains.

**0.9.7 should-fix (high-leverage, low-risk):** 8 — listed in `02-ISSUE-REGISTER.md` items #4–#13. Most prominent: stale "cloud backup" copy in Onboarding/Account/Website, zero-library backup mis-reports success, unbounded `upload_file_to_url` host-whitelist still includes `r2.cloudflarestorage.com`, no diagnostics-bundle export, sub-12px text in HealthPanel header, OrganizePanel uncommitted in working tree (decide ship or stash before RC).

**1.0 blockers (architecture + product depth):** 7 — R-1 HealthPanel split, R-2 LibraryPanel split, R-3 lib.rs decomposition (105 commands across 22 modules; mostly extracted, but `Utilities` cluster of 16 commands still in lib.rs), R-4 cloud canon final decision, R-5 #14 count cache root cause, R-9 selection primitive consolidation, R-10 virtualized-list primitive. Hardcoded debt sweep (R-8 token migration), DangerConfirmModal full migration (1 caller via composition only — `BackupsCleanupModal.tsx:69`; `AccountPanel` still uses inline confirms), Onboarding non-DJ-native polish, native macOS craft pass.

**1.0 perf/QA additions:** code-split panels (current build is one large bundle), root Playwright/E2E config, beta-safe diagnostics export, fixture/seeded library, lazy-load wav assets (1.58 MB + 1.84 MB).

## Most surprising finding (worth Nadim's attention)

`upload_file_to_url` (`src-tauri/src/lib.rs:3660`) is still registered (`generate_handler!` line 6253) and host-whitelisted to `r2.cloudflarestorage.com`. After C-13's frontend cleanup, no desktop UI calls it — but the Rust command is reachable from any future code path. If the C-13 product decision is "iCloud-only + remove R2 client" (Option A), this command should be removed from `generate_handler!` for 0.9.7 to close the surface. If it's "hide cloud until 1.1," gate it behind a feature flag with a clear `// TODO(1.1)` and remove the R2 host. Today it's neither — it's dormant-but-callable.

## Most under-emphasized strength

**Rust write-integrity is solid.** `core/rb_conn.rs:43` `with_transaction` wraps both DB + XML mutations atomically with explicit rollback. `substitute_or_remove_otrk_blocks` (`core/serato.rs:402`) has 5 unit tests. The C-3+C-14 cluster's `substitutes: Option<HashMap<String,String>>` extension is signature-correct on both removal IPCs. The truth contract holds. This deserves to be the headline of the 0.9.7 release notes, not buried.

## Audit artifacts (this folder)

| # | File | Purpose |
|---|---|---|
| 00 | this | summary + verdict |
| 01 | `01-APP-SURFACE-BY-SURFACE-REVIEW.md` | every panel + workflow |
| 02 | `02-ISSUE-REGISTER.md` | ranked findings with classification |
| 03 | `03-WHAT-NADIM-WILL-COMPLAIN-ABOUT.md` | predicted complaints with evidence |
| 04 | `04-UX-UI-DESIGN-RECOMMENDATIONS.md` | premium polish recommendations |
| 05 | `05-CODE-ARCHITECTURE-REVIEW.md` | monoliths · concern maps · split plans |
| 06 | `06-CLEANUP-AND-STALE-FILES.md` | files to keep / archive / delete-at-release |
| 07 | `07-CODEX-STYLE-RUNTIME-TESTING-PROTOCOL.md` | reusable mocked-Tauri runtime harness |
| 08 | `08-FEATURE-UPGRADES-AND-ADDITIONS.md` | ranked product additions |
| 09 | `09-REWRITE-VS-PATCH-PLAN.md` | per-finding decision |
| 10 | `10-ROADMAP-TO-0.9.7.md` | concrete cut-list |
| 11 | `11-ROADMAP-TO-1.0.md` | phases D → I |
| 12 | `12-OPEN-QUESTIONS-FOR-NADIM.md` | blocking decisions |

## Source-of-truth cascade for this audit

1. Repo HEAD (`9a25487`).
2. Tests under `tests/` (15 files, 190 tests — they pin contracts).
3. `plans/CADENCE-CURRENT-EXECUTION.md` (still authoritative for pre-release operating posture).
4. This folder (Claude full review).
5. `plans/audit-2026-04-25-full-a-z/` (Codex; supporting evidence, several stale claims).
6. `plans/audit-2026-04-25-pre-release/` (A0–A2 evidence).

`PICKUP.md`, `.context/*`, `~/.claude/projects/.../memory/session-*.md` are NOT execution truth.
