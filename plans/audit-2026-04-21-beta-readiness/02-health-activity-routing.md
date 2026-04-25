# Subagent 2 — Health + Activity Routing Coverage

**Focus:** Health flagship surface + Activity/Task Center routing invariant integrity.
**Method:** Code-proven only (Tauri no-computer-use).

---

## 1. Health Panel States Matrix

`ScanState.status: "idle" | "running" | "done"` — `AppShell.tsx:65-68`. Render switch at `HealthPanel.tsx:2762-2897`.

| State | Render | Evidence |
|---|---|---|
| **idle** | `.hp-welcome` hero with `TurntableVinyl`, eyebrow/title/subtitle, 6-label check grid ("Missing Files, Duplicates, Low Quality, Missing Tags, Stale Tracks, Sync Conflicts"), "Analyze Library" button | `HealthPanel.tsx:2766-2800` |
| **running** | `.hp-scan` with `ScanRing`, "Scanning your library" title, `scan.phase` detail, "Feel free to explore" hint | `HealthPanel.tsx:2803-2814` |
| **done (isDone)** | `.hp-ov` with `ScoreRing`, verdict ("Looking Good" / "Needs Work" / "Needs Attention" / "Critical"), 6-card `RESULT_CARDS` grid OR all-clear celebration when `totalIssues===0`; "Re-scan Library" button | `HealthPanel.tsx:2817-2897`; `isDone = scan.status === "done"` at `1634` |

**Gray-complete bug**: NO live code path produces grayscale. `.hp-ov-card--issue` uses `rgba(var(--cc-rgb),...)` tinted accents (`HealthPanel.css:209-230`). `.hp-ov-card--clean` only mutes icon opacity + value color (`233-241`); border still uses `var(--cc-rgb)`. No `filter: grayscale`, no universal gray override on `.hp-ov`/`.hp-ov-well` (`css:10-38`, uses `var(--glass-bg)`+gradient verdict text). **Verdict: not reproducible from code; needs live-observation.**

**Issue modules in live render** (`RESULT_CARDS`, `HealthPanel.tsx:133-140`): Missing Files, **Sync Conflicts** (renamed from "Metadata"), Missing Tags, Duplicates, Low Quality, **Stale Tracks** (renamed from "Orphaned"). 6/6 present.

---

## 2. Activity Routing Coverage

| Handler | file:line | Task? | Terminal pattern | Partial→needs-review? |
|---|---|---|---|---|
| AppShell.handleStartScan | `AppShell.tsx:891` | Y | 3-way | Y (issueAreas>0 → review) |
| HealthPanel.handleBatchRemove | `HealthPanel.tsx:248` | Y | 3-way | Y `warningCount>0` |
| HealthPanel.executeRelocate | `387` | Y | 3-way | Y `warnings>0` |
| HealthPanel.handleBatchResolveConflicts | `476` | Y | 3-way | Y (resolved>0 && errors>0) |
| HealthPanel.handleScanRelocate | `574` | Y | 3-way | Y |
| HealthPanel.handleRelocateTrack | `642` | Y | 3-way | Y |
| HealthPanel batch_scan_missing_files | `1003` | Y | complete/fail | N (scan, no partial notion) |
| HealthPanel batch_analyze_tracks (Missing-Tags drilldown) | `1285` | Y | complete/fail | N |
| HealthPanel undo_last_relocate | `1359` | Y | 3-way | Y |
| HealthPanel.doRestore | `1717` | Y | 3-way | Y (seratoErrorCount>0) |
| HealthPanel.startDupScan | `1791` | Y | 3-way | Y (clusters>0) |
| HealthPanel.applyBucket (dup) | `1947` | Y | 3-way | Y `fatalErrors>0` |
| HealthPanel.applyDupActions | `2064` | Y | 3-way | Y |
| LibraryPanel.handleRemoveRefs | `2010` | Y | 3-way | Y |
| LibraryPanel.executeTrash | `2091` | Y | 3-way | Y |
| LibraryPanel batch_write_tags (modal) | `2955` | Y | 3-way | Y |
| LibraryPanel Publish to Both | `3043` | Y | 3-way | Y |
| LibraryPanel Publish to rekordbox | `3114` | Y | 3-way | Y |
| LibraryPanel Publish to Serato | `3161` | Y | 3-way | Y |
| BackupsPanel.handleRestore | `338` | Y | 3-way | Y `errorCount>0` |
| BackupsPanel.handleUploadToCloud | `416` | Y | complete/fail | N |
| BackupsPanel create_manual_backup | `533`,`671` | Y | complete/fail | N |
| SyncPanel.handleSync | `126` | Y | 3-way | Y `errorCount>0` |
| OrganizePanel.handleOrganize | `306` | Y | complete/fail | **N — `data.errors` ignored, always markCompleted** |
| ExportPanel (USB export) | `67` | Y | complete/fail | N |
| BatchEnrichUI.startBatchEnrich | `97` | Y | 3-way via matchCount | N for actual errors |

**Handlers NOT routed that arguably should be:**
- **`LibraryPanel.tsx:2640` — statusbar "Analyze" button calls `invoke("batch_analyze_tracks", { filePaths: paths })` on N selected tracks with fire-and-forget `.then()`/`.catch()`.** No `addTask` wrapper. On 40k-track libraries this is exactly the freeze-the-UI path the invariant was written for.
- **`HealthPanel.tsx:323` `handleBatchFlag` → `invoke("batch_flag_tracks", { paths, flagValue: true })`.** Bounded to selection; lower severity.
- `OrganizePanel` is routed but `data.errors > 0` is silently dropped to `markCompleted` — **partial-success dishonesty** (`OrganizePanel.tsx:348,356`). Fails the 2026-04-18 invariant spirit.

**current-plan.md "landed" claim cross-check**: All listed items verified present in code. No false positive. OrganizePanel is NOT in the "landed" list — so it isn't falsely claimed, but is the largest remaining hole.

---

## 3. Needs-Review Loop Integrity

`hasReviewPath()` at `TaskCenter.tsx:74-76`, used at three layers:
(a) `handleReview` `TaskCenter.tsx:98` ✔
(b) Quick-nav trigger `113` ✔
(c) Review-card render gate `178` ✔

**Fallback** (`188-199`): renders "Review path unavailable — dismiss to clear." + a Dismiss button.

`markNeedsReview` at `useTaskCenter.ts:105-124`: trims (`109`), empty→transitions to `failed` with `"Review path missing"` (`114-118`), DEV `console.error` (`111`). Type signature: `reviewTarget: string`. ✔

**Invariant: INTACT at all three layers.**

---

## 4. reviewTarget Precision Gap

Grep found exactly **7 bare `"library"` callsites** (not 8 as ISSUES.md claims):
- `LibraryPanel.tsx:2047, 2134, 3009, 3096, 3135, 3182` (6)
- `BackupsPanel.tsx:356` (1)

**ISSUES.md also misdescribes the render behavior.** `ActiveView` union (`AppShell.tsx:51-57`) excludes `"library"`. AppShell routing:
- `isLibraryView = view === "library-all" || view === "library-recent" || view === "library-playlist"` (`947`) — bare `"library"` FAILS.
- `isHealthView = view.startsWith("health-") || view === "library-health"` (`948`) — FAILS.
- All subsequent branches use strict `view === "..."` equality — FAILS.

**Navigating to `"library"` renders nothing — an empty `.content` div.** The two `startsWith` checks in AppShell both use `"library-"` with the hyphen (`195`, `1607`). The one `startsWith("library")` in LibraryPanel (`LibraryPanel.tsx:1711`) is a keyboard-handler guard INSIDE LibraryPanel — never reached because LibraryPanel never mounts for `view === "library"`. **This is a dead-nav, not a "precision gap".** User clicks Review → Activity closes → view becomes `"library"` → blank screen → statusbar hidden (`!isLibraryView` at `1997`). Trust failure.

---

## 5. Activity UI Under Load

`TaskCenter.css:46-56`: panel is `width: 360px; max-height: 460px; overflow-y: auto`. Grouping by status (running/review/failed/completed) is sectioned; completed rows are compressed `.ac-done-row` single-line (`css:206-218`). Badge shows review count only; running shows a dot with pulse animation.

**Counts surfaced**: review count in badge (`TaskCenter.tsx:125`); running count drives dot-only badge (`106-107`). Pending/completed counts NOT surfaced outside the opened panel. Collapse via outside-click + Esc (`82-89`).

**5/10/20+ tasks**: scrolls fine at 460px cap, density is channel-strip tight. **Adequate for 5-10. Weak for 20+** — no virtualization, no summary header (e.g., "3 running · 2 need review · 5 completed"), no filter/search. Running section has no cap — 20 running tasks pushes review section off-screen.

**Long-running (>30s)**: if the handler emits phased `updateTask({progress, detail})`, shows percent + fill (`158-166`). If it only `addTask` + terminal, shows a label only — NO spinner. No dedicated loading animation beyond the amber badge pulse. Running cards without `t.progress != null` show label + optional `t.detail` line only.

---

## 6. Progress Honesty

| Handler | Granular phased progress? |
|---|---|
| handleStartScan | Y — backend `scan-progress` event auto-updates via `useTaskCenter.ts:162-170` |
| applyBucket, applyDupActions (dup-clean) | Y — 10%/40%/70% three-phase: `HealthPanel.tsx:1963/1975/1987`, `2081/2096/2111`; detail `"Removing N from Serato"` |
| handleBatchRemove | Y — 10%/55% (`256/260`) |
| executeRelocate | Detail only, no per-phase progress |
| Publish to Both | Y — 20% at start (`3049`) |
| batch_write_tags modal | Y — 20% (`2960`) |
| BackupsPanel create/restore | Y — 20% start (`340/535/673`) |
| Sync | Y — backend event `sync-progress` (`useTaskCenter.ts:212-220`) |
| Enrich | Y — `batch-enrich-progress` counter (`174-183`) |
| batch-analyze (HealthPanel) | Y — via `batch-analyze-progress` event |
| Organize | Y — `organize-progress` event |
| USB export | Y — `usb-export-progress` |
| undo_last_relocate | Y — 20/70% (`1364/1381`) |
| handleScanRelocate/handleRelocateTrack | **Spinner-only** — no `progress` set |
| handleBatchResolveConflicts | 20% at start only (`481`) |
| doRestore | 20% only (`1728`) |
| batch_scan_missing_files | 20% only (`1008`) |

**Backend phased progress** ("Phase 2 of 3: rekordbox writes (43/187)") as such? — **NO**. What exists is: a single `phase: string` field (e.g. `scan-progress` / `organize-progress`) and numeric count/total for batch events. Not the "Phase 2 of 3" shape.

---

## 7. Stale Surfaces

**`export_rekordbox_cleanup_xml` still present** at `HealthPanel.tsx:2288` inside a button `Export RB Cleanup XML` (`2296`). Not Activity-routed (comment `2279-2285` explicitly documents this).

**Other stale DJ-confusing surfaces**: rekordbox branch of `doRestore` pushes an instruction message (`1745`): *"rekordbox: Cannot auto-restore encrypted database. If you previously exported a cleanup XML, re-import your original XML backup..."* — points users back to the deprecated XML flow on restore. A DJ who cleaned duplicates without ever exporting XML sees this instruction and has no action to take. Not technically wrong, but incongruent with the "DB-safe direct-file" direction.

---

## Verdicts

- **Gray-complete bug**: code does not show grayscale. **Needs live-observation to close.**
- **Activity routing coverage**: **strong** — one real hole (`LibraryPanel.tsx:2640` statusbar Analyze) + one partial-success dishonesty (`OrganizePanel` silently drops `data.errors`).
- **Needs-review loop**: **invariant intact** at all three layers (helper + navigation + render).
- **reviewTarget `"library"`**: **7 callsites, not 8**. **Renders blank, not a library drilldown — ISSUES.md wording is WRONG.** Real trust failure worth closing in a precision micro-sprint.
- **Activity UI under load**: **adequate ≤10, weak ≥20** (no counts header, no cap, no virtualization).
- **Progress honesty**: dup-clean + scan + sync + enrich + organize = pass. Restore/sync-resolve/missing-scan/single-relocate = spinner-ish.
- **Trust risks, ranked**:
  1. `"library"` reviewTarget → blank screen (7 sites) — BLANK CANVAS in user-visible review flow.
  2. `LibraryPanel.tsx:2640` `batch_analyze_tracks` fire-and-forget — the exact "app hung" path the invariant banned.
  3. OrganizePanel silent partial-success — violates the same invariant.
  4. Stale `Export RB Cleanup XML` still visible on Duplicates screen + restore instruction pointing at it.
  5. Gray-complete-state bug — unverified from code.

All claims above are **code-proven** except the gray-state bug (**not-observed**) and any runtime rendering claim (**not-observed**).
