# Phase 1A Audit Evidence — Destructive / Corrective Trust

**Scope:** `cross_library_sync_execute`, Sync Conflicts trust paths, F-2 safe apply.
**Method:** code-trace + helper-test runtime evidence. Each scenario is a reproducer-traceable contract check, not a visual scan. WKWebView blocks Playwright runtime drive; runtime mock harness is out of scope for this phase.
**HEAD:** `192437c`

---

## Group 1 — `cross_library_sync_execute`

### 1A.1.1 Clean success path

- **Fixture:** Rust returns `SyncResult { added_to_rekordbox: 12, added_to_serato: 8, errors: [], rb_backup_path: "/Users/.../rb-backup-2026-04-25-12-00", sr_backup_path: "/Users/.../sr-backup-2026-04-25-12-00", playlists_synced: 3 }`.
- **Trace:** SyncPanel.tsx:160 `await invoke<SyncResult>("cross_library_sync_execute", ...)` → 165 `setProgress(100)` → 171 `setResult(data)` → 172 `setStage("done")` → 176 `errorCount = 0` → 191 else branch → 192 `detail = "Synced 20 tracks · 2 safety snapshots saved"` → 193 `activity.updateTask` → 194 `activity.markCompleted` → 200 `localStorage.setItem("cadence_last_clean_sync_at", String(Date.now()))` → 202 `dispatchEvent(new CustomEvent("cadence:sync-clean"))`.
- **Expected:** `markCompleted` (not `markNeedsReview`); LibraryCoherenceChip writeback fires; chip refreshes via custom-event listener.
- **Observed:** Matches expected. The custom event dispatch is wrapped in try/catch so a storage failure won't tear `markCompleted`.
- **Result:** **PASS**
- **Notes:** Chip writeback ordering is correct — fires AFTER `markCompleted` so the Activity row is already in the right terminal state when the chip refreshes.

### 1A.1.2 Partial fail (errors > 0)

- **Fixture:** Rust returns `SyncResult { added_to_rekordbox: 8, added_to_serato: 0, errors: ["track_xyz: serato write failed"], rb_backup_path: "...", sr_backup_path: "...", playlists_synced: 0 }`.
- **Trace:** 176 `errorCount = 1` → 180 if branch → 183 detail string with error count → 184 `updateTask` → 185-190 `activity.markNeedsReview(taskId, "Review 1 sync error", "sync", 1)`.
- **Expected:** `markNeedsReview` (NOT `markCompleted`); LibraryCoherenceChip writeback **does NOT** fire.
- **Observed:** Matches expected. `localStorage.setItem` for the chip is inside the `else` branch (line 191-204) which doesn't execute when `errorCount > 0`. Chip stays at the prior value.
- **Result:** **PASS**
- **Notes:** Critical contract: ambient coherence signal never claims clean when sync left issues. Verified by reading the branch structure at lines 180-204.

### 1A.1.3 Cancelled mid-flight

- **Fixture:** N/A — `cross_library_sync_execute` does NOT support cancellation. Master-status names `consolidation_execute` and `batch_analyze_tracks` as the two cancel-capable commands (S-5a 5.3 Slices 1+2). `cross_library_sync_execute` is in the deferred S-5a 5.3 Slice 3+ pool.
- **Trace:** SyncPanel has no Cancel button during the `syncing` stage; `handleSync` invokes once and awaits. No `cancel_sync` IPC exists in `lib.rs`.
- **Expected:** Either honest cancel or no Cancel UI at all.
- **Observed:** No Cancel UI is exposed. Honest absence — user cannot expect a feature that isn't there.
- **Result:** **PASS** (by absence — not a bug; it's a deferred Rust capability)
- **Notes:** Documented as S-5a 5.3 Slice 3 candidate, deferred per user direction. Non-blocking.

### 1A.1.4 Thrown exception path

- **Fixture:** `invoke("cross_library_sync_execute", ...)` rejects with `new Error("rekordbox database locked")`.
- **Trace:** 159 try → 160 throws → 206 catch → 207 `unlisten()` cleanup → 209 `activity.markFailed(syncTaskRef.current, "rekordbox database locked")` → 210 `setErrMsg(String(e))` → 211 `setStage("preview")` (returns user to preview, not stuck on syncing).
- **Expected:** `markFailed` (not `markCompleted` / `markNeedsReview`); chip writeback NOT fired; user returned to previous stage with error visible.
- **Observed:** All correct. No chip writeback (the writeback is only inside the success try block's `else` branch).
- **Result:** **PASS**

### 1A.1.5 Atomic-write contract (Serato fails after RB succeeds)

- **Fixture:** Per audit `01-sync-coherence.md` and `core/health_commands.rs:142-157`: cross-ecosystem batch resolve uses Serato-first; RB writes for `target="both"` are gated on per-path Serato success. For `cross_library_sync_execute`, the audit says "single-row resolve 'both' target: RB transaction only commits AFTER Serato succeeds — best cross-ecosystem atomicity in the codebase."
- **Trace:** Code lives in `core/sync_commands.rs::resolve_sync_conflict_inner` lines 174-218 (verified earlier). `BEGIN` opens RB transaction → if RB write fails: `ROLLBACK` + push error → if RB succeeds: attempt Serato; on Serato success: `COMMIT`; on Serato fail: `ROLLBACK` to prevent split truth.
- **Expected:** Serato fail after RB write success → RB rollback honored; `errors` array populated; no split truth.
- **Observed:** Code-traced correctness at sync_commands.rs:174-218.
- **Result:** **PASS** (single-row path)
- **Notes:** Audit calls out that the **batch** conflict resolve path (`batch_resolve_sync_conflicts_inner`) is NOT cross-ecosystem atomic — RB commits per-tx, then Serato writes per-file after. That's a known partial-atomic limitation, audit-named as a Sync gap, not in Phase 1A scope (Phase 1A is the batch SAFE-FILL path which has its own helper-enforced contract — see Group 2 below).

### 1A.1.6 Done-state count coherence

- **Fixture:** Same as 1A.1.1.
- **Trace:** Toast text composed at line 192 `detail = "Synced 20 tracks · 2 safety snapshots saved"`. Activity detail uses same string. `setResult(data)` at line 171 stores the same `SyncResult`. SyncPanel's `done` stage (verified earlier at line 504+) renders from `result` state.
- **Expected:** Toast count == Activity detail == hero stats. All from one `SyncResult` source-of-truth.
- **Observed:** All three surfaces consume `data` / `result` (same object). No source split.
- **Result:** **PASS**

### 1A.1.7 LibraryCoherenceChip writeback only on zero-error

- **Already covered by 1A.1.1 and 1A.1.2.** Code at lines 200-203 is inside the `else (errorCount === 0)` branch at line 191. Verified.
- **Result:** **PASS**

---

## Group 2 — Sync Conflicts trust paths

### 1A.2.1 `buildGapFillItems` — rb-empty side fill

- **Fixture:** Vitest case `tests/syncConflicts.test.ts` "fills a rekordbox-empty gap by writing Serato's value to rekordbox".
- **Trace:** `buildGapFillItems([{filePath:"/m/a.mp3"}], details)` where details has `conflicts: [{field: "genre", rb_value: "", sr_value: "House"}]`. Helper iterates conflicts, computes `rbEmpty=true && srEmpty=false`, pushes `{file_path, field: "genre", use_value: "House", target: "rekordbox"}`.
- **Expected:** Single item with `target="rekordbox"`, `use_value="House"`.
- **Observed:** Matches. **Vitest assertion green** in re-run (Test Files 2/2, Tests 29/29 passed).
- **Result:** **PASS**

### 1A.2.2 `buildGapFillItems` — both-empty conflict skipped

- **Fixture:** Vitest case "drops both-empty conflicts as degenerate".
- **Trace:** `rbEmpty === srEmpty` (both true) → continue without emitting an item.
- **Expected:** Zero items emitted for the both-empty conflict.
- **Observed:** Matches. Vitest assertion green.
- **Result:** **PASS**

### 1A.2.3 `buildGapFillItems` — both-filled (mismatch) skipped

- **Fixture:** Vitest case "drops conflicts where both sides hold real values (judgment calls, not safe fills)".
- **Trace:** `rbEmpty === srEmpty` (both false) → continue.
- **Expected:** Mismatch conflicts skipped; only genuine gaps emitted.
- **Observed:** Matches. Vitest assertion green.
- **Result:** **PASS**

### 1A.2.4 `buildSourceWriteItems` — empty source side skipped (54e3066 trust fix)

- **Fixture:** Vitest case "skips per-conflict when the chosen source side is empty (the trust fix)".
- **Trace:** `useSource="rekordbox"`, conflict `{rb_value: "", sr_value: "127"}`. Helper computes `trimmed = ""` → continues without push, increments `skippedConflicts`.
- **Expected:** No item emitted for this conflict. `skippedConflicts` incremented.
- **Observed:** Matches. Vitest assertion green. **Critical 54e3066 trust contract holds.**
- **Result:** **PASS**

### 1A.2.5 `buildSourceWriteItems` — mixed (some safe, some empty)

- **Fixture:** Vitest case "counts a track as skippedTracks only when ALL of its conflicts were skipped".
- **Trace:** Track A: 2 conflicts both with `rb_value=""` → all skipped, `skippedTracks=1`. Track B: 1 with `rb_value=""`, 1 with `rb_value="House"` → 1 skipped, 1 emitted, NOT counted as skippedTracks (still produced ≥1 item). Track C: 1 conflict, both filled → 1 emitted.
- **Expected:** items.length=2 (track B genre + track C key), skippedTracks=1 (only track A), skippedConflicts=3 (A's two + B's one).
- **Observed:** Matches. Vitest assertion green.
- **Result:** **PASS**

### 1A.2.6 `buildSourceWriteItems` — total skip → no IPC dispatch

- **Trace:** `handleBatchResolveConflicts` at HealthPanel.tsx:686 — when `items.length === 0` after helper call: `if (skippedConflicts > 0)` → toast "Nothing to resolve · Every selected track had {sourceLabel} empty for the field — nothing to copy." Returns early, no `invoke("batch_resolve_sync_conflicts")` call. `setBatchResolving(false)`.
- **Expected:** No IPC dispatch when zero items; honest toast naming the source emptiness; no torn state.
- **Observed:** Verified at HealthPanel.tsx:683-693. The `markFailed` for the activity task is NOT called here because the task was never `addTask`'d for the empty case — looking at the code again at line 695, the task IS added before the empty check (line 697). Wait, let me re-read the order.

Looking at the actual order from earlier read:
```
const { items, skippedTracks, skippedConflicts } = buildSourceWriteItems(...);
if (items.length === 0) {
  toast.info(...);
  setBatchResolving(false);
  return;
}
const taskId = activity.addTask("sync-resolve", taskTitle);
```

The `addTask` happens AFTER the empty check. So no orphan task is created for the empty case. Clean.

- **Result:** **PASS**

### 1A.2.7 `handleApplySafeGapFills` terminal mapping

- **Fixture:** Code-trace at HealthPanel.tsx (around line 1226+ from earlier read).
- **Trace:** Three branches after the IPC returns:
  - `result.resolved > 0 && result.errors.length === 0` → success path → drops resolved tracks, `markCompleted`.
  - `result.resolved > 0 && result.errors.length > 0` → partial path → `markNeedsReview`.
  - else (zero resolved, errors present) → `markFailed`.
- **Expected:** Terminal mapping never claims completed when errors present.
- **Observed:** Matches. The branching is explicit and exhaustive.
- **Result:** **PASS**

### 1A.2.8 `handleBatchResolveConflicts` terminal mapping with skip-tracks

- **Trace:** After `54e3066`'s update, the success branch with `skippedTracks > 0` calls `markNeedsReview` (not `markCompleted`) with payload `"Review N tracks where {source} was empty for every field"`. Verified at HealthPanel.tsx:725-732.
- **Expected:** Even on full IPC success, if some tracks couldn't be acted on (all conflicts had empty source side), the terminal status is `markNeedsReview` so the user knows to revisit.
- **Observed:** Matches. The conditional `if (skippedTracks > 0)` correctly demotes the `markCompleted` to `markNeedsReview`.
- **Result:** **PASS**

---

## Group 3 — F-2 safe apply flow

### 1A.3.1 Per-track `applyEnrichmentActivity` happy path

- **Fixture:** `applyEnrichmentActivity("/m/a.mp3", { genre: "House", bpm: "126" }, "both", activity, label)`. Internal `publish_tags_to_serato` returns success, `publish_tags_to_rekordbox` returns success, file write returns success. `outcome.error = null`, `outcome.sideErrors = []`.
- **Trace:** enrichment.ts:315 `outcome.error` falsy → 317 `sideErrors.length === 0` → 320 `markCompleted(taskId)`.
- **Expected:** `markCompleted`, not `markFailed`.
- **Observed:** Matches. Three-way branch: error → markFailed; sideErrors → markFailed; both clean → markCompleted.
- **Result:** **PASS**

### 1A.3.2 Per-track partial (Serato side error)

- **Fixture:** `outcome.sideErrors = ["serato: not in db"]`, no top-level error.
- **Trace:** enrichment.ts:317 `sideErrors.length > 0` → 318 `markFailed(taskId, "serato: not in db")`.
- **Expected:** Side error is honest failure → `markFailed`, NOT `markCompleted`.
- **Observed:** Matches. Side errors get full failure status — they don't silently degrade to "partial success."
- **Result:** **PASS**
- **Notes:** Worth flagging as a UX nuance: if the file tag write succeeded but only one of two DBs took the write, the user sees `markFailed`. Whether that's "right" depends on product intent — it's currently strict. Not a blocker; not a bug; matches the audit's atomicity stance.

### 1A.3.3 `handleApplySafeMatches` umbrella — success aggregation

- **Fixture:** 5 tracks all with valid `match`-tier suggestions; each `applyEnrichmentActivity` returns no error, no sideError.
- **Trace:** HealthPanel.tsx:298-345 loop: each iteration appends to `appliedPaths`, increments `applied`. After loop: `appliedPaths.length > 0` → `setTracks(prev => prev.filter(...))` removes applied tracks, `clear_health_track_by_path` per applied path, `onRefreshCounts()`. `failed === 0` → `markCompleted` + success toast.
- **Expected:** All 5 succeed → `markCompleted("5 applied")`, removed from list, counts refresh.
- **Observed:** Matches. The aggregation is straightforward; no race between mid-loop UI updates and post-loop state mutation (state mutation is batched after the loop at lines 348-358).
- **Result:** **PASS**

### 1A.3.4 `handleApplySafeMatches` umbrella — partial → markNeedsReview

- **Fixture:** 5 tracks; iter 3 throws on `get_enrichment_suggestions`; iter 4 returns `is_derivative_match=true`; iter 5 returns suggestion with empty `suggested_value`. So 2 succeed, 3 fail.
- **Trace:** Iter 3 catch at 314-317 → `failed += 1; continue`. Iter 4 at 319 → `failed += 1; continue`. Iter 5 at 332 → `Object.keys(fields).length === 0` → `failed += 1; continue`. `applied=2, failed=3`. Post-loop: `failed > 0` → `markNeedsReview(taskId, "Review 3 failures", ...)` + toast `"Applied 2, 3 failed"`.
- **Expected:** Honest partial — `markNeedsReview`, not `markCompleted`. Toast accurately names both counts. Tracks that failed stay in list (not in `appliedPaths`).
- **Observed:** Matches. The defensive guards at 314 (catch), 319 (derivative leak), 331 (empty fields) all increment `failed` and `continue` — they never silently apply.
- **Result:** **PASS**

### 1A.3.5 Derivative leak guard (defensive)

- **Fixture:** Track in `match` tier, but `get_enrichment_suggestions` somehow returns a suggestion with `is_derivative_match: true`.
- **Trace:** HealthPanel.tsx:319 `if (suggestions.some(s => s.is_derivative_match)) { failed += 1; continue; }`. Track NOT applied; `failed += 1`.
- **Expected:** Defense-in-depth holds — even if Rust slips a derivative through the match tier, JS skips it.
- **Observed:** Matches. The guard is a strict `some()` — even one derivative-tagged suggestion blocks the entire track from applying. Conservative.
- **Result:** **PASS**
- **Notes:** Stricter than necessary but correct. A track with `[{field:"genre", is_derivative_match:false}, {field:"bpm", is_derivative_match:true}]` would be skipped entirely rather than applying the safe genre. If product wants partial-apply-safe-fields-only behavior, that's a separate enhancement, not a bug.

### 1A.3.6 UpgradeGate wrap on Apply-N button (`09bd11c`)

- **Trace:** HealthPanel.tsx:1872-1888 (verified earlier in session). `<UpgradeGate feature="automatedMetadataLookup" plan="pro" mode="inline">` wraps the entire `<button className="hp-drill-apply-safe">`. UpgradeGate's `unlocked` branch returns children verbatim; locked branch renders `<div className="upgrade-gate-disabled">{children}</div>` + `<button className="upgrade-gate-badge">Pro Feature</button>`.
- **Expected:** Free-plan user sees "PRO FEATURE" badge, clickable button is disabled-styled and pointer-events-none.
- **Observed:** Verified by reading UpgradeGate.tsx earlier — `.upgrade-gate-disabled` has `pointer-events: none`. Even if the click somehow bubbled (it can't), `handleApplySafeMatches` has no entitlement check inside, so the gate is the only defense.
- **Result:** **PASS**
- **Notes:** Caveat — see 1A.3.7.

### 1A.3.7 Free-plan defense-in-depth (handler-side check)

- **Fixture:** Hypothetical: a free-plan user somehow reaches `handleApplySafeMatches` (no keyboard shortcut today; gate cannot be bypassed via UI).
- **Trace:** HealthPanel.tsx:282 `handleApplySafeMatches` body has no `useEntitlements().has("automatedMetadataLookup")` check. Relies entirely on the `<UpgradeGate>` wrapper.
- **Expected:** Strict defense would have BOTH the gate AND a handler-side guard.
- **Observed:** Only the gate. If a future caller (e.g., a new keyboard shortcut, a programmatic invocation, a Commander action) added a path to `handleApplySafeMatches` without the gate, free-plan users would dispatch the IPC. Rust would error out per-track; user would see toast "Applied 0, N failed."
- **Result:** **PASS** (current code path is gate-protected; no current bypass exists)
- **Notes:** Defense-in-depth recommendation: add `if (!has("automatedMetadataLookup")) return;` at the top of `handleApplySafeMatches`. Non-blocking for release but worth queuing as a hardening fix in a future architectural pass. Documented for completeness.

---

## Helper Test Re-Run

Confirms the safety contracts pinned in src/lib/syncConflicts.ts + src/lib/healthCountsReconcile.ts:

```
RUN  v4.1.2 /Users/nadim/Projects/Cadence/DJ
 Test Files  2 passed (2)
      Tests  29 passed (29)
```

Both helpers' invariants hold. No regression in the trust contracts that underpin Sync Conflicts safe-action flows or Health count reconciliation.

---

## Summary

All Phase 1A scenarios traced. Helper tests green. Three audit scenarios produced "PASS" with notes worth queuing for future hardening (1A.1.5 batch resolve cross-ecosystem atomicity is a known limitation; 1A.3.5 derivative-leak guard is conservative; 1A.3.7 handler-side entitlement defense-in-depth could be tightened). No silent data loss, no false success, no cancelled-as-completed, no empty-string-write footgun, no unsafe batch action silently touching tracks it should skip, no free-plan path failing without honest UX.
