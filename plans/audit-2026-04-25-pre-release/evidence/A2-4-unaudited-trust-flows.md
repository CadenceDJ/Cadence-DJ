# A2-4 — Phase 1A/1B-Rigor Trust-Flow Audit on 4 Unaudited Flows (HEAD `0c0bd18`)

Method: Explore subagent code-traced 4 unaudited flows at HEAD with citations. Specific drift questions answered: R-6 closure (`publish_tags_to_serato_inner` per-file atomic + error-honest?) and A2-2 N-7/N-8 closure (BatchEnrichUI matchCount-only guard correctness).

---

## Flow 1 — Stores publish (`StoresPanel.applyTagEdits`)

| Field | Finding |
|-------|---------|
| Frontend handler | `src/panels/StoresPanel.tsx:428-535` |
| Preview/confirm gate | NONE — single-track flow; user clicks "Apply Selected" → immediate write + publish. Acceptable design (single-track, low risk; tags are file-source-of-truth). |
| IPC dispatch | publish_tags_to_serato + publish_tags_to_rekordbox via `applyEnrichmentActivity` pattern |
| addTask | YES (per A2-3 PASS verdict re-confirmed) |
| Terminal mapping | partial-fail → markFailed; both-succeed → markCompleted (correct) |
| Cancel path | absent (single-track, fast) |
| Backup-abort-on-fail (Rust) | ✓ `tag_commands.rs:214-215` (Serato backup-before-write); `:251-252` (RB transaction with rollback) |
| Cross-ecosystem atomicity | Sequential, NOT atomic — acceptable design (file tags are source-of-truth; per-side atomicity sufficient) |
| Free-plan defense | Rust enforces Pro plan; frontend gate may be present |
| **Verdict** | **PASS** |

**R-6 closure relevance:** `publish_tags_to_serato_inner` uses tmp-file-write strategy (atomic per-file rename) AND backup-before-write. Combined with A2-1's finding that `batch_resolve_sync_conflicts_inner` is Serato-first with per-path gating to RB, **both layers of the prior 1A.1.5 atomicity concern appear closed at HEAD.** R-6 likely downgrades from "1.0 bounded rewrite" to "monitor / verify in Phase B"; final verification would require quoting the actual `publish_tags_to_serato_inner` body line-by-line (not done in this pass; flagged for Phase B input or A2 closeout).

---

## Flow 2 — BatchEnrichUI aggregate (`handleStartScan` + `handleApply`)

| Field | Finding |
|-------|---------|
| Frontend handler | `src/components/BatchEnrichUI.tsx` (790 lines); critical lines 231-234 + 265-268 |
| Preview/confirm gate | Yes — scan results displayed before apply step |
| IPC dispatch | `batch_enrich_tracks` (Rust) + `applyEnrichmentActivity` per-track loop |
| addTask | YES |
| Terminal mapping | **BROKEN** — guarded only by `matchCount > 0`; if all tracks fail (network down, API errors, no provider matches), `matchCount === 0` triggers `markCompleted` instead of `markFailed` / `markNeedsReview` |
| **Critical bug** | Lines 231-234 and 265-268: `if (matchCount > 0) markNeedsReview(...) else markCompleted(...)`. **All-fail scenario falsely reports COMPLETE.** |
| Cancel path | absent |
| Backup-abort-on-fail (Rust) | n/a (enrichment is additive — proposes suggestions, doesn't write until apply step) |
| Cross-ecosystem atomicity | n/a |
| Free-plan defense | **GAP**: `batch_enrich_tracks` (`lib.rs:2978`) lacks `require_plan(&entitlements, "pro")?` check. Frontend gate may prevent in practice but no defense-in-depth. |
| **Verdict** | **FAIL — Tier-2 false-state** |

**A2-2 N-7/N-8 closure:** SUSPICION CONFIRMED. The matchCount-only guard at lines 231-234 and 265-268 is a real Tier-2 false-state bug. **0.9.7 blocker.**

**Patch path:** wrap in error-aware terminal mapping. If `failed_count > 0 && matchCount === 0`, route to `markFailed`. If `failed_count > 0 && matchCount > 0`, route to `markNeedsReview`. Mirror SyncPanel:185-194 pattern. **~1 hour.**

**Defense-in-depth gap (separate, lower priority):** add `require_plan` to `batch_enrich_tracks` Rust command. Patch class.

---

## Flow 3 — LibraryPanel Publish-to-Both (`7421ca3` aggregate task)

| Field | Finding |
|-------|---------|
| Frontend handler | `src/panels/LibraryPanel.tsx:3120-3129` (Publish-to-Both invocation; `Promise.allSettled([RB, SR])`) |
| Preview/confirm gate | dialog shown before publish |
| IPC dispatch | `publish_tags_to_rekordbox` + `publish_tags_to_serato` in parallel |
| addTask | YES — single aggregate task labeled "rekordbox + Serato" (the `7421ca3` pattern intact) |
| Terminal mapping | both-reject → markFailed; both-succeed-no-errors → markCompleted; any partial → markNeedsReview (correct; discriminated-union pattern from `dd84f79`) |
| Cancel path | absent (both invokes fast; user can close dialog) |
| Backup-abort-on-fail (Rust) | ✓ per-side (RB transaction rollback; Serato tmp-write) |
| Cross-ecosystem atomicity | sequential per-side atomic; cross-side acceptable (file tags are source-of-truth) |
| Free-plan defense | Rust enforces Pro on both sides |
| **Verdict** | **PASS** |

**A2-3 F-7 closure:** `batch_write_tags` callsite was the BatchEditModal handler (commit `cfb6537` — Activity-routed). The "Library Batch Edit" UNKNOWN flag in A2-3 resolved: it IS Activity-covered. **No new 0.9.7 blocker from F-7.**

**Single-aggregate-task pattern:** preserved at HEAD. One Activity row for the combined operation, not separate rows.

---

## Flow 4 — AppShell auto-scan-on-launch (`b6d9641` Slice 1A)

| Field | Finding |
|-------|---------|
| Frontend handler | `src/AppShell.tsx:1033-1042` (trigger), `:962-1014` (impl); calls `handleStartScan()` |
| Preview/confirm gate | NONE — silent auto-fire (acceptable for read-only background analysis) |
| IPC dispatch | `:985` `await invoke<HealthCounts>("analyze_libraries")` |
| addTask | YES `:967` `taskCenter.addTask("health-scan", "Library health scan")` |
| Terminal mapping | `:996-1001` — `total > 0 → markNeedsReview` with issue-area count; `total === 0 → markCompleted`; catch `:1003-1008 → markFailed`. Correct. |
| Cancel path | absent (read-only scan; no destructive consequence) |
| Backup-abort-on-fail | n/a (read-only) |
| Cross-ecosystem atomicity | n/a |
| Free-plan defense | ✓ both layers — Rust `lib.rs:837` `require_plan(&entitlements, "pro")?`; frontend `:1038` `if (plan === "free") return;` |
| Stale predicate | localStorage timestamp + Rust-side file mtime comparison via `is_analysis_fresh` |
| Cold-start UI freeze risk on 40k library | **NO** — async invoke runs on Tauri's blocking thread pool (lib.rs:838 `tauri::async_runtime::spawn_blocking`). Progress events stream via `listen("scan-progress", ...)` (`:971-973`). UI stays responsive. |
| Cold-start signaling | `:966` `setScanState({ status: "running", progress: 1, ... })` updates sidebar + LibraryCoherenceChip; `:967` adds Activity row; `:988-989` 800ms 100% pause for visual feedback |
| **Verdict** | **PASS** |

**A2-3 verdict re-confirmed at terminal-state level.** No 0.9.7 blocker from this flow. **Cold-start performance signal is positive** — the scan does NOT block UI under realistic library size; the user sees an Activity row + sidebar pulse + LibraryCoherenceChip immediately on launch. (Note: this does NOT settle the broader cold-start question — `App.tsx:278-306` `Promise.allSettled` of full-Vec IPC pre-Splash is a separate concern; A2.7 will measure that explicitly.)

---

## Summary

| Flow | Verdict | New 0.9.7 blocker? |
|------|---------|---------------------|
| Stores publish | PASS | No |
| BatchEnrichUI aggregate | **FAIL — T2 false-state** | **YES — confirmed bug at lines 231-234 + 265-268** |
| LibraryPanel Publish-to-Both | PASS | No (closes A2-3 F-7 UNKNOWN) |
| AppShell auto-scan-on-launch | PASS | No |

## Drift findings closed

1. **A2-2 N-7/N-8 (BatchEnrichUI matchCount-only guard):** SUSPICION → CONFIRMED bug. New 0.9.7 blocker.
2. **A2-3 F-7 (Library Batch Edit UNKNOWN location):** RESOLVED — `batch_write_tags` is Activity-routed via the BatchEditModal handler from commit `cfb6537`. Not a 0.9.7 blocker.
3. **R-6 (Sync Conflicts batch atomicity):** A2-4 supports A2-1 finding. Per-side atomicity in `publish_tags_to_serato_inner` (tmp-write + backup-abort) appears intact. Combined with `batch_resolve_sync_conflicts_inner` Serato-first + per-path-gate, **R-6 likely downgrades** from 1.0 bounded rewrite to "monitor / verify in Phase B." Final verification would require quoting `publish_tags_to_serato_inner` body line-by-line; flagged for Phase B input.

## Non-blocking findings

- `batch_enrich_tracks` Rust lacks `require_plan` check (`lib.rs:2978`). Defense-in-depth patch; 1.0.
- Stores publish has no preview/confirm gate before write — acceptable design for single-track flow (file tags are source-of-truth).
- LibraryPanel Publish-to-Both has no cancel UI — acceptable (parallel invokes are fast).

## Effect on watchlist

- **R-6 (Sync Conflicts batch atomicity):** likely downgrades; needs final 5-line quote of `publish_tags_to_serato_inner` for Phase B confirmation.
- **R-7, R-8, R-9, R-10:** unchanged (still confirmed bounded rewrites for 1.0).
- **R-1, R-2, R-3:** unchanged (HealthPanel, LibraryPanel, lib.rs splits still 1.0 bounded rewrites).
- **R-4 (cloud canon):** unchanged (Phase B decision required).
- **R-5 (#14 count cache root cause):** unchanged.

## Confirmed Phase C 0.9.7 blocker patch list (now 8 items)

From A2.0–A2.4 evidence:

1. **Patch C-1:** Quality Coach Replace addTask wrap (HealthPanel.tsx:912)
2. **Patch C-2:** ~~replace_audio_file backup-abort verify~~ — REFUTED by A2-1 (Rust contract honored)
3. **Patch C-3:** Duplicates Remove addTask + snapshot wrap (HealthPanel.tsx:1050-1074)
4. **Patch C-4:** Missing Files scan addTask (HealthPanel.tsx:1758)
5. **Patch C-5:** Backups Cleanup addTask + per-item failure surfacing (BackupsPanel.tsx:492)
6. **Patch C-6:** Duplicate scan addTask (HealthPanel.tsx:2755) — A2-3 NEW
7. **Patch C-7:** Missing Files relocate addTask (HealthPanel.tsx:576) — A2-3 NEW
8. **Patch C-8:** Missing Files trash refs addTask (HealthPanel.tsx:2927/2939/2951) — A2-3 NEW
9. **Patch C-9:** LibraryPanel V-1 — `batch_analyze_tracks` errCount-aware terminal mapping (LibraryPanel.tsx:2042) — A2-2 confirmed
10. **Patch C-10:** BatchEnrichUI matchCount-only guard fix (BatchEnrichUI.tsx:231-234, 265-268) — A2-4 confirmed
11. **Patch C-11:** Onboarding inline-style colors → tokens (Onboarding.tsx:1009, 1011)
12. **Patch C-12:** Organize "Both" partial cancel — short-circuit before SR or honest copy (OrganizePanel.tsx:330-372)
13. **Patch C-13:** Cloud canon resolution per Phase B decision

Total Phase C effort: ~1.5-2 days for the 12 patch items + Phase B decision-dependent C-13.

Note: master-status's original C-2 ("`replace_audio_file` backup-abort verification") is REFUTED — Rust IS honoring the contract. Reduces Phase C by ~0.5 day.
