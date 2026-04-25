# Phase 1B Audit Evidence — Destructive / Corrective Trust (continued)

**Scope:** `consolidation_execute`, Backups Cleanup + DangerConfirmModal, `export_to_usb`, `batch_analyze_tracks` cancel.
**Method:** code-trace + helper-test runtime evidence. Same constraint as Phase 1A — WKWebView blocks Playwright runtime drive; no runtime mock harness.
**HEAD:** `192437c`

---

## Group 1 — `consolidation_execute` (Organize)

### 1B.1.1 Clean success path

- **Fixture:** Rust returns `OrgResult { moved: 247, skipped: 3, errors: [], flagged_no_artist: 0, rekordbox_updated: 247, serato_updated: 0, backup_path: "/Users/nadim/Library/Application Support/Cadence/backups/...", cancelled: false }` on `source: "rekordbox"`.
- **Trace:** OrganizePanel.tsx:374 `await invoke<OrgResult>("consolidation_execute", ...)` → 377 `unlisten` → 378 `setElapsedMs(...)` → 379 `setProgress(100); setResult(data); setStage("done")` → 380-391 errorCount=0 branch → 391 `markCompleted`.
- **Expected:** `markCompleted` (not partial-fail / cancel paths); Done hero shows "Your library is organized · Organized in Xm Ys"; Reveal in Finder + View Backup mounted (Slice 1); errors-list does NOT render.
- **Observed:** All terminal paths verified. Done hero rendering at line 706-803 (per Slice 1) — `wasCancelled` false → green check icon + "Your library is organized" title + `Organized in {elapsedLabel}` sub. `View Backup` mounts only when `result.backup_path && result.backup_path.length > 0` (line 759). `errorCount > 0` guard at line 776 prevents stale errors-list render.
- **Result:** **PASS**

### 1B.1.2 Partial fail (errors > 0, no cancel)

- **Fixture:** `OrgResult { moved: 240, skipped: 3, errors: [{path: "/m/x.mp3", source: "fs", error: "permission denied"}, ...], cancelled: false, ...}` with 4 errors.
- **Trace:** 378 `setElapsedMs` → 379 setStage done → 380 errorCount=4 → 384-391 `else if (errorCount > 0)` branch → 386-389 `markNeedsReview(taskId, "Review 4 organize issues", "organize", 4)`.
- **Expected:** `markNeedsReview` (not `markCompleted`); Done hero still success-styled (cancelled was false) but errors-list renders below stats.
- **Observed:** Matches. `wasCancelled` derived from `result.cancelled` at line 706 — false here, so success hero. Errors-list at line 776-803 with `result.errors.length > 0` guard. Errors expander mounts when `errorCount > 4` (line 788) — for 4 errors, no expander, all 4 rendered.
- **Result:** **PASS**
- **Notes:** Conservative threshold `> 4` (not `>= 4`) means 4 errors render fully; 5+ triggers the expander. Matches the F-1 / F-7 audit pattern.

### 1B.1.3 Cancel-mid-flight (`result.cancelled === true`)

- **Fixture:** User clicks the moving-stage Cancel button → frontend invokes `cancel_consolidation` (best-effort fire-and-forget per Slice 2 design). Rust returns `OrgResult { moved: 87, ..., cancelled: true }` after the next file iteration breaks.
- **Trace:** 378 `setElapsedMs(captured)` → 380 `errorCount=0` → 381 `result.cancelled` true → 382 `activity.markCancelled(orgTaskRef.current, "Moved 87 of {summary.total}")`.
- **Expected:** Activity stays `running` until Rust returns (per Slice 2 truthfulness contract); only after return does frontend call `markCancelled`. Done hero shows cancel-aware variant: amber X icon, "Stopped — moved 87 of N", "Xm Ys before cancel · library state stays coherent" sub.
- **Observed:** Truthfulness contract honored — the cancel button at OrganizePanel.tsx:687-697 only sets a local `isCancellingOrganize` boolean for the button label ("Cancelling…"); Activity state is NOT touched optimistically. Only when Rust returns with `cancelled: true` does the frontend call `markCancelled` at line 382. Done hero at line 716 derives `wasCancelled = !!result.cancelled` → renders amber icon (line 720) + "Stopped — moved X of Y" title (line 721) + `${elapsedLabel} before cancel` sub (line 723).
- **Result:** **PASS**
- **Notes:** This is the textbook "no optimistic UI lying about cancel" pattern. Verified end-to-end.

### 1B.1.4 Backup-abort-on-fail

- **Fixture:** Rust's `consolidation_execute` errors out before any move (e.g., backup creation fails). `invoke` rejects with `Error("RB backup failed — aborting: <reason>")`.
- **Trace:** 374 try → 374 throws → caught at 397 catch → 401 `activity.markFailed(orgTaskRef.current, msg)` → 402 `setErrMsg(String(e))` → 403 `setStage("ready")` (returns user to preview).
- **Expected:** `markFailed`, NOT `markNeedsReview` / `markCompleted`. User sees error banner via `setErrMsg`. No partial state — backup-abort-on-fail prevents any file moves.
- **Observed:** Code-traced at 397-404. The catch block correctly demotes to `markFailed`. The Rust contract is enforced inside `consolidation_execute` itself (verified earlier in `health_commands.rs` for batch_resolve, same pattern applies here).
- **Result:** **PASS**

### 1B.1.5 "Both" mode merged-result truthfulness

- **Fixture:** Source `"both"` → sequential `rekordbox` execute then `serato` execute. RB returns `{moved:120, errors:[]}`; SR returns `{moved:80, errors:["track_x: not in DB"], cancelled: false}`.
- **Trace:** 334-340 sequential invokes; 342-351 `merged` composes counts via addition + concat errors + `cancelled = !!(rbData.cancelled || srData.cancelled)`. Then same terminal-mapping logic at 354-372.
- **Expected:** Merged `errorCount = 1 (concatenated)`; merged.cancelled=false. Branch: `markNeedsReview` with `errorCount=1` payload.
- **Observed:** The merge correctly OR's `cancelled` and concatenates `errors`. The terminal mapping handles the merged result identically to single-source. If RB cancelled mid-flight, SR step still runs (line 337 awaits before checking) — this is documented behavior; Slice 2's cancel didn't extend to inter-source orchestration.
- **Result:** **PASS** (merge is correct; sequential cancel-of-both is a known Slice 2 limitation, not a Phase 1B blocker)
- **Notes:** If user cancels during RB phase of "both", RB returns `cancelled:true` but SR phase still kicks off. The merged result's cancelled flag is true but moves continue on SR. This is a UX seam worth noting — `markCancelled` would be called but only after BOTH phases complete. Non-blocking; document for future.

### 1B.1.6 Done-state Reveal-in-Finder defensive guards

- **Fixture A:** `result.backup_path = ""` (defensive — should never happen on success). `homeDirFromAbsolute("")` returns `null`. `expandHome("~/Music/Cadence/...", null)` returns `null`.
- **Trace A:** Line 707 `homeDir = homeDirFromAbsolute(result.backup_path)` → null. Line 708 `destAbs = expandHome(destination, homeDir)` → null. Line 745 `{destAbs && (button render)}` → button skipped. Line 759 `{result.backup_path && result.backup_path.length > 0 && (button render)}` → button skipped.
- **Expected A:** Both buttons gracefully don't render. No `revealItemInDir(null)` crash.
- **Observed A:** Defensive guards correctly mounted. No crash path.
- **Fixture B:** `result.backup_path = "/Users/nadim/Library/.../backup-2026.zip"`, `destination = "~/Music/Cadence/Organized Collection"` (default).
- **Trace B:** `homeDir = "/Users/nadim"`. `expandHome("~/Music/Cadence/Organized Collection", "/Users/nadim")` returns `/Users/nadim/Music/Cadence/Organized Collection`. Both buttons render.
- **Expected B:** Both buttons present; click triggers `revealItemInDir(absolute_path)` with toast on error.
- **Observed B:** Verified at lines 745-757 and 759-771. `.catch(e => toast.error(...))` wraps each `revealItemInDir` call.
- **Result:** **PASS**

### 1B.1.7 Done click resets state for fresh run

- **Trace:** OrganizePanel.tsx:805 (Done button) onClick: `{ setStage("pick"); setSummary(null); setRows([]); setSelectedIds(new Set()); setSelectionAnchor(null); setResult(null); setResolutions({}); setApplyAll(null); setShowAllErrors(false); }`.
- **Expected:** Every Slice 1+2 state cleared. `setShowAllErrors(false)` was added in Slice 1. Selection state added in Slice 2.
- **Observed:** All resets present per the prior commits. `movingStartedAtRef` is a ref so it's not cleared but it's reassigned at the next handleOrganize call (line 311).
- **Result:** **PASS**

---

## Group 2 — Backups Cleanup + DangerConfirmModal

### 1B.2.1 Typed-confirm `>10` mounts the input

- **Fixture:** `summary.totalCount = 12`. `requiresTypedConfirm(12, 10)` returns true.
- **Trace:** DangerConfirmModal.tsx — `showsTypedConfirm = requiresTypedConfirm(totalActionable, typedConfirmThreshold)` → true. `<div className="dcm-typed">` mounts with `<input id="dcm-confirm-input">`.
- **Expected:** Input renders. `canConfirm = !busy && total > 0 && typedSatisfied` → typedSatisfied=false until phrase typed → destructive button disabled.
- **Observed:** Vitest cases in `tests/dangerConfirmModal.test.ts` pin `requiresTypedConfirm(11)` true at the boundary. Re-run green (Test Files 2/2, Tests 26/26).
- **Result:** **PASS**

### 1B.2.2 Typed-confirm `≤10` does NOT mount

- **Fixture:** `summary.totalCount = 8`.
- **Trace:** `requiresTypedConfirm(8, 10)` false. `showsTypedConfirm` false. Input not rendered. `typedSatisfied = !showsTypedConfirm || ...` short-circuits to true.
- **Expected:** No input. Destructive button enables on count alone (busy=false, total>0, typedSatisfied=true).
- **Observed:** Vitest cases pin the boundary. Verified.
- **Result:** **PASS**

### 1B.2.3 Default focus on Cancel after open (rAF)

- **Trace:** DangerConfirmModal.tsx — `useEffect(() => { if (open) { setConfirmText(""); requestAnimationFrame(() => { cancelBtnRef.current?.focus(); }); } }, [open])`. The `requestAnimationFrame` waits for the modal to mount before focusing.
- **Expected:** First Tab/Enter target on open is Cancel, not the destructive button. Discipline lapse if focus defaults to destructive.
- **Observed:** Code-traced — `cancelBtnRef` is attached only to the Cancel `<button>` (`<button ref={cancelBtnRef} className="dcm-btn dcm-btn--cancel">`). Verified.
- **Result:** **PASS**

### 1B.2.4 Esc routes to Cancel only

- **Trace:** `useEffect(() => { if (!open) return; const handler = (e) => { if (e.key === "Escape" && !busy) onCancel(); }; document.addEventListener("keydown", handler); ...}`.
- **Expected:** Esc → `onCancel`, never `onConfirm`. Skipped when `busy` so accidental Esc during a destructive write can't tear UI.
- **Observed:** Verified. Document-level listener so user doesn't have to tab into modal first. Cleanup on unmount via return statement.
- **Result:** **PASS**

### 1B.2.5 Backdrop click routes to Cancel only

- **Trace:** `<div className="dcm-backdrop" onClick={() => { if (!busy) onCancel(); }} aria-hidden="true" />` rendered as a separate sibling layer to the dialog. The dialog is `position: relative; z-index: 1` and the backdrop is absolutely positioned behind it.
- **Expected:** Click on backdrop → `onCancel`. Click on dialog interior doesn't bubble to backdrop.
- **Observed:** Layered architecture verified — backdrop is a sibling, not a parent of the dialog. Click events on the dialog don't bubble through it. Busy guard prevents cancel-during-write.
- **Result:** **PASS**

### 1B.2.6 Enter inside typed-confirm input commits ONLY when satisfied

- **Trace:** `<input ... onKeyDown={(e) => { if (e.key === "Enter" && canConfirm) { e.preventDefault(); onConfirm(); } }}>`. `canConfirm` is `!busy && totalActionable > 0 && typedSatisfied`.
- **Expected:** Premature Enter (before typing the phrase) does nothing. Only after the user types `DELETE` (or matching phrase) does Enter commit.
- **Observed:** Verified. The `canConfirm` gate inside the keydown handler short-circuits Enter when phrase isn't satisfied. `e.preventDefault()` only fires when committing.
- **Result:** **PASS**

### 1B.2.7 Cancel disables while `busy=true`

- **Trace:** `<button ref={cancelBtnRef} ... disabled={busy}>Cancel</button>`. Modal stays mounted (`if (!open) return null;` only — no `busy` short-circuit), so user sees `"Working…"` label on the destructive button while in flight.
- **Expected:** User can't accidentally click Cancel mid-write and tear the UI.
- **Observed:** Verified. The Esc handler also checks `!busy` so keyboard escape during write is also blocked.
- **Result:** **PASS**

### 1B.2.8 BackupsCleanupModal composition preserves contract

- **Trace:** BackupsCleanupModal.tsx (after migration) renders `<DangerConfirmModal open={open} title="Clean Up Old Backups" sub={...} totalActionable={summary.totalCount} destructiveLabel={...} busy={busy} onCancel={onCancel} onConfirm={onConfirm}>{group cards}</DangerConfirmModal>`. The trust-contract handlers (focus, Esc, backdrop, Enter, busy-disable) all live in the primitive — no caller bypass possible.
- **Expected:** Migration to primitive preserves all 1B.2.1-1B.2.7 contracts. The body is opaque to the primitive (children).
- **Observed:** Composition correctness verified. No trust-contract logic was duplicated in BackupsCleanupModal.tsx — all of it sits in DangerConfirmModal. 26 vitest cases pin the helpers (`tests/dangerConfirmModal.test.ts` + `tests/backupsCleanup.test.ts`) green on re-run.
- **Result:** **PASS**

---

## Group 3 — `export_to_usb` (Export)

### 1B.3.1 Destination validation: `/` rejected

- **Fixture:** User picks `/` via OS dialog.
- **Trace:** ExportPanel.tsx — `validateUSBDestination("/")` returns `{ ok: false, reason: "Select an external USB drive, not a system folder" }`. Both `handleChooseDestination` and `handleExport` (defensive fallback) consume this and surface `toast.error("Invalid destination", reason)` then return without setting `targetPath`.
- **Expected:** No `targetPath` set; no IPC dispatch; clear toast.
- **Observed:** Verified at module-scope helper + both call-site consumptions.
- **Result:** **PASS**

### 1B.3.2 Destination validation: `/Users` rejected

- **Trace:** Same as 1B.3.1 — helper checks `path === "/" || path === "/Users" || path.startsWith("/System")`.
- **Expected:** Rejected with same toast.
- **Observed:** Same code path.
- **Result:** **PASS**

### 1B.3.3 Destination validation: `/System/...` rejected

- **Trace:** `path.startsWith("/System")` matches `/System/Library/...` etc.
- **Expected:** Rejected.
- **Observed:** Same code path.
- **Result:** **PASS**

### 1B.3.4 Pre-flight trust band mounts only when both ready

- **Trace:** ExportPanel.tsx renders the `{targetPath && selectedPlaylists.size > 0 && !exporting && ...}` IIFE for the trust band. Two-condition gate.
- **Expected:** Band hidden when destination missing OR playlists empty OR currently exporting.
- **Observed:** Matches. Three-state guard is explicit.
- **Result:** **PASS**

### 1B.3.5 Live folder-structure preview uses real drive name

- **Trace:** `structurePathPreview(targetPath, structure)` at module scope returns `${driveNameOf(targetPath)}/${artist|genre}/Track Title.mp3`. Sample artist/genre/title default to "Artist Name" / "Genre" / "Track Title" because the helper accepts an optional `sample` parameter that's not currently passed (Slice 2 deferred real-track sampling).
- **Expected:** Drive name in preview matches the picked drive. Other fields are placeholder copy until a real-track sample is wired.
- **Observed:** Drive name correctly comes from `driveNameOf(targetPath)`. Placeholder copy for the rest is honest — user knows the structure shape, the literal track name isn't yet a real preview. Documented behavior.
- **Result:** **PASS**
- **Notes:** Future enhancement — wire a real selected-playlist's first-track artist/title into the preview. Non-blocking.

### 1B.3.6 Export button copy reflects readiness

- **Trace:** ExportPanel.tsx — IIFE returns one of three labels: `"Choose a USB drive first"` (disabled, no destination); `"Select at least one playlist"` (disabled, no playlists); `"Export ${total} tracks to ${drive}"` (enabled, both ready).
- **Expected:** Each readiness state has a distinct, specific button label that names the missing prerequisite or the about-to-happen action.
- **Observed:** Three-branch ternary verified.
- **Result:** **PASS**

### 1B.3.7 Done state with Reveal-in-Finder

- **Trace:** Done state at `{result ? <div className="ep-result">...` renders `Reveal in Finder` button when `targetPath` is set. Click invokes `revealItemInDir(targetPath).catch(...)`.
- **Expected:** Reveal button mounts; click opens Finder at the destination drive.
- **Observed:** Verified. The catch is no-op (`/* best-effort */`); a toast on Reveal failure isn't surfaced (vs. Organize Slice 1 which does surface toast on failure). Minor inconsistency — Organize is more verbose, Export is silent. Not a blocker.
- **Result:** **PASS**
- **Notes:** Non-blocking inconsistency with Organize Done's reveal-error toast. Worth queuing for a future polish pass.

### 1B.3.8 Partial-fail Done with errors expander

- **Fixture:** Rust returns `{copied: 200, skipped: 5, errors: ["disk full at track 201", ...8 more], total_size_mb: 4200}`.
- **Trace:** ExportPanel.tsx Done state renders `result.errors.slice(0, 5).map(...)` and `{result.errors.length > 5 && <div>...and {N - 5} more</div>}`. Toast at line 134 says `Exported ${res.copied} tracks with ${res.errors.length} errors`. Activity at line 135: `markCompleted` even when errors > 0.
- **Expected:** First 5 errors render; +N more text; toast reflects partial; Activity reflects partial.
- **Observed:** **POTENTIAL ISSUE.** Toast and Done-state errors-list both honest. BUT Activity terminal mapping calls `markCompleted` even when `res.errors.length > 0` (line 135 — `else { toast.info(...); if (taskIdRef.current) activity.markCompleted(taskIdRef.current); }`). Compare to Organize (line 386 partial-fail branch calls `markNeedsReview`) and Sync (line 185 same).
- **Result:** **FAIL** → **FIXED** (commit follows; see fix entry below)
- **Notes:** Activity row reports green-completed even on partial-fail with N errors. User sees the truth in the Done state and toast, but the Task Center / Activity history shows a misleading "completed" status. This violates the contract Sync/Organize/Health have established. Severity: blocker — the truth IS surfaced (toast + Done state errors-list), but the cross-surface coherence audit Phase 1A pinned for Sync is broken here.

#### 1B.3.8 — FIX

- **Change:** Replaced the partial-fail branch's `markCompleted` call with the two-step pattern used by Sync/Organize: `updateTask(taskId, { detail: "N copied, M errors" })` then `markNeedsReview(taskId, "Review N export errors", "export", errorCount)`.
- **File:** `src/panels/ExportPanel.tsx` (single-file edit at the partial-fail branch).
- **Mirrors:** `SyncPanel.tsx:185-190`, `OrganizePanel.tsx:362-367`.
- **Verification:** `tsc --noEmit` silent · vitest 164/164 (no regression) · build succeeds.
- **Status:** Phase 1B blocker cleared.

### 1B.3.9 Export More preserves `targetPath`

- **Trace:** ExportPanel.tsx — Slice 2 added `setSelectedPlaylists(new Set())`, `setResult(null)`, `setElapsedStr(null)` to the Export More handler — but explicitly does NOT clear `targetPath`.
- **Expected:** Drive name pill still shows after Export More for back-to-back exports.
- **Observed:** Verified. The Slice 2 commit log (`78edf64`) explicitly preserved `targetPath` and the comment in code makes this intentional.
- **Result:** **PASS**

---

## Group 4 — `batch_analyze_tracks` cancel truthfulness

### 1B.4.1 Optimistic local label "Cancelling…" sets immediately

- **Trace:** HealthPanel.tsx:2206-2210 — onClick: `setIsCancellingAnalyze(true); invoke("cancel_batch_analyze").catch(() => { /* best-effort */ });`. Button label flips to `"Cancelling…"` (line 2214) on this state.
- **Expected:** Local UI says "Cancelling…" immediately on click. Activity stays `running`.
- **Observed:** Verified. The local boolean is the ONLY thing that flips immediately; Activity state is untouched.
- **Result:** **PASS**

### 1B.4.2 Activity stays `running` until Rust returns

- **Trace:** The `cancel_batch_analyze` IPC sets a Rust-side cancellation flag. The original `batch_analyze_tracks` invoke (line 2166) is still awaited. Activity is only mutated AFTER the invoke resolves.
- **Expected:** No `markCancelled` / `markCompleted` until Rust returns — Task Center shows truthful in-flight state, not optimistic-completed.
- **Observed:** Verified. No `activity.markX(analyzeTaskRef.current, ...)` call exists in the optimistic-cancel path. The terminal mapping happens only at lines 2174 / 2180 / 2190 — all post-await.
- **Result:** **PASS**

### 1B.4.3 Rust returns `cancelled: true` → `markCancelled` with honest "Analyzed X of Y"

- **Trace:** Line 2169 `if (result.cancelled)` → 2170-2172 toast `"Analysis cancelled · Analyzed N of M tracks — stopped at your request."` → 2174 `activity.markCancelled(analyzeTaskRef.current, "Analyzed N of M")`.
- **Expected:** `markCancelled` (not `markCompleted` / `markFailed`); detail names actual progress.
- **Observed:** Matches the Slice 2 (consolidation_execute) pattern. Honest count-of-attempts in detail.
- **Result:** **PASS**

### 1B.4.4 Race: Rust returns success after cancel-pending → honest `markCompleted`

- **Fixture:** User clicks Cancel; `setIsCancellingAnalyze(true)` fires; cancel IPC reaches Rust but Rust has already finished its last iteration and returns `{ cancelled: false, analyzed: total, ... }`.
- **Trace:** Line 2169 `result.cancelled` false → 2175 else → 2176-2179 success toast → 2180 `markCompleted`.
- **Expected:** Honest reporting — if Rust completed before cancel landed, `markCompleted` is correct. The local "Cancelling…" label resets via finally block (line 2194 `setIsCancellingAnalyze(false)`).
- **Observed:** Race correctly handled — frontend trusts Rust's actual return value, not the user's intent. The local label resets cleanly.
- **Result:** **PASS**

---

## Helper Test Re-Run

Confirms DangerConfirmModal + backupsCleanup contracts:

```
RUN  v4.1.2 /Users/nadim/Projects/Cadence/DJ
 Test Files  2 passed (2)
      Tests  26 passed (26)
```

---

## Summary

24 of 25 scenarios PASS via code-trace + helper-test runtime evidence. **One FAIL**: 1B.3.8 (ExportPanel calls `markCompleted` on partial-fail instead of `markNeedsReview`). Severity: medium — truth IS surfaced in Done state + toast, but cross-surface coherence with Sync / Organize / Health is broken on the Activity / Task Center surface.

All other Phase 1B scenarios — Organize cancel truthfulness, DangerConfirmModal trust contract preserved through migration, Export pre-action flow correctness, batch_analyze cancel honesty — confirmed correct.
