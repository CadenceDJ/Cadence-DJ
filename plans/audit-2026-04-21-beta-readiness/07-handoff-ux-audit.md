# Addendum — Handoff UX Audit (2026-04-21)

**Context:** Added mid-way through the trust-invariant repair sprint (commit `2d2ebb8`). The sprint closed the claim-vs-code invariant gaps, but raised a distinct product/UX question: when a user commits a long-running remediation action, does the initiating UI make the Activity handoff visually obvious, or does it leave the user feeling trapped on the initiating screen?

**Method:** Code-proven only (Tauri no-computer-use). Targeted greps on `toast.*`, modal dismissal patterns, and stage-lock patterns across all panels.

---

## Handoff UX Audit

**Where Activity handoff is already clear:**
- Top-right Task Center button (`AppShell.tsx:1758` → `TaskCenter.tsx`) is always visible with review-count badge + running-dot pulse animation (`TaskCenter.css:46-56, 206-218`). Post-hoc proof survives across panel switches.
- SyncPanel Done stage (`SyncPanel.tsx:473-545`) renders a full trust summary: added counts, backup paths, error list — strong end-of-flow confirmation when the user stays.
- Completion toasts fire on most finalizations (`Published to rekordbox`, `Moved to Trash`, `Set saved`, `Generated N cue points` — `LibraryPanel.tsx:2122, 3057-3060, 3123, 3170`). These confirm *completion*, not *handoff*.

**Where handoff is unclear or visually weak (code-proven):**
- **LibraryPanel remove/trash modals** (`LibraryPanel.tsx:2881-2912`, lp-dialog overlay): modal awaits the async handler. `setRemoveDialog(null)` fires at `:2060, :2076, :2146` — AFTER `await invoke(...)` settles. User sits staring at a disabled modal (`disabled={removing}`) for the full operation, with no explicit handoff cue.
- **HealthPanel BatchConfirmModal / ConfirmCleanupModal** (`HealthPanel.tsx:1610, 2722`): same pattern — confirm modal stays open while the op runs.
- **SyncPanel** (`SyncPanel.tsx:126-176`): after `setConfirmingSync(false); handleSync()` runs, stage becomes `"syncing"` → inline progress bar on SyncPanel itself. Technically user can navigate away (AppShell unmounts the panel on view switch), but the UI screams "wait here."
- **OrganizePanel** (`OrganizePanel.tsx:305`): `setStage("moving")` → inline progress → feels locked to the screen.
- **BatchEnrichUI** (`BatchEnrichUI.tsx:194-229`): `"analyzing"` stage same pattern.
- **BackupsPanel restore** (`BackupsPanel.tsx:340-358`): inline spinner pill after `handleRestore` dispatches.
- **No "moved to Activity" toast anywhere.** Grep for `toast.(info|success|promise).*(Activity|running|background|queued|handed)` in `src/panels/*.tsx` → zero hits. Every `toast.info` fires at *completion* ("Analysis complete"), never at *dispatch*.
- **Task Center pulse is subtle.** Amber dot with slow pulse (`TaskCenter.css` badge animation) — the user's gaze is captured by the modal or inline stage, not the top-right chrome. No attention-grabbing animation at dispatch.

---

## Current Risk

Flows that still leave the user visually stuck on the initiating screen, ranked by severity:

1. **LibraryPanel lp-dialog remove / trash / cross-ref** — worst offender; an actual modal blocks the viewport until the op settles.
2. **HealthPanel BatchConfirmModal / ConfirmCleanupModal** — same blocking shape across all Health drilldown actions (remove / resolve / cleanup / dismiss).
3. **BackupsPanel restore confirm pill** — inline busy state with no "feel free to keep working" affordance.
4. **SyncPanel / OrganizePanel / BatchEnrichUI stage-locked flows** — panel visually implies "wait here"; user doesn't realize they can navigate.
5. **Publish to Both / tag-write** — dispatch confirmation immediate but no explicit "it's in Activity now" communication.

Net: the handoff is *technically complete* (tasks route to Activity, partial-success is honest after this sprint's repair) but the **initiating UX does not match the actual backgrounded reality**. The app does the work in the background while pretending on the screen that the user has to wait.

---

## Recommended Correction

**Smallest high-leverage fix. Not in this sprint. Immediate follow-up sprint: "Activity Handoff Visibility."**

Two surgical layers (third optional):

### Layer 1 — close the modal immediately on dispatch

Move `setRemoveDialog(null)` / `setCrossRefDialog(null)` / `setBatchConfirmAction(null)` / `setConfirmDelete(null)` to fire *right after* `activity.addTask(...)`, not after `await invoke` settles. The operation continues via Activity; the modal no longer blocks.

- ~6 call sites, 1 move per site, ~10 LOC total.

### Layer 2 — centralize a "Running in Activity" toast on dispatch

Extend `useTaskCenter.ts` `addTask` to fire `toast.info("Running in Activity", name, { action: "View", onAction: openTaskCenter })` by default (opt-out for very fast ops like single-item flag/tag edits).

- One change in the helper, behavior-wide.
- ~15 LOC.

### Layer 3 (optional, may fold into same sprint)

Shared `<ActivityRunningBanner />` component above inline progress in SyncPanel / OrganizePanel / BatchEnrichUI — subtle calm line: "Continuing in Activity — you can keep using Cadence."

- Single component, ~30 LOC, 3-4 consumers.

### Why this is NOT folded into the current sprint

- Trust-invariant repair (commit `2d2ebb8`) closed code-vs-claim gaps. Handoff visibility is a distinct UX consistency concern.
- Upstream design decisions exist: what does the toast say? how loud? does the dialog dismissal break any "confirm twice" expectation the user has developed on existing builds?
- Partial adoption (some flows get the pattern, some don't) would produce MORE inconsistency than the current uniform absence.

### Why it belongs immediately after

- ~3 files + 6-8 call-site touches. Zero Rust. Zero OPEN-canon dependency.
- Shippable in one session with a reviewer gate.
- Natural companion sprint ahead of 0.9.7 beta cut.

---

## Why It Matters

- **Product**: Cadence's literal emotional promise is "confidence before a gig." A user who clicks Apply on a 187-track cleanup and stares at a frozen modal has MORE anxiety than before clicking. That is the inverse of the promise.
- **Trust**: the app is *actually* running the work in the background. Hiding that truth behind a locked modal makes the app feel less capable than it is. Visible handoff converts capability into trust.
- **Native fluidity**: premium macOS apps (Finder copy, Xcode archive, Time Machine restore, Mail send) all show an immediate "running" signal and let you keep working. Cadence already has the substrate for this (Activity + progress events) — the last-mile communication is missing.
- **Release impact**: the current state is *not* a regression or a lie — partial-success honesty, needs-review loop, and restore-trust pattern all hold after commit `2d2ebb8`. But the hidden-background-work UX is exactly the kind of gap beta users DM about as "felt stuck." Closing it before 0.9.7 would be a meaningful beta-experience upgrade at low cost.

---

## Scope Impact

### Changes now (this sprint, landed in commit `2d2ebb8`)

- reviewTarget `"library"` → `"library-all"` ×7
- Rust `spawn_blocking` wrap on `cross_library_sync_execute`
- OrganizePanel partial-success honest to Activity (`markNeedsReview` with `"organize"` target)
- HealthPanel single-row `handleResolveConflict` now dispatches through Activity
- Rust test updated to reflect v0.9.6 per-file-filtering contract
- Verification: `tsc` clean; `cargo test --lib` 61 pass / 0 fail (was 60/1 FAIL); `cargo check` 13 pre-existing warnings, no new ones.

### Waits for the immediate next sprint ("Activity Handoff Visibility")

- **Layer 1**: modal dismissal on dispatch across 6 call sites
- **Layer 2**: shared "Running in Activity" toast via `addTask` helper
- **Layer 3** (optional, same sprint): inline `<ActivityRunningBanner />` above stage-locked panels

### Still deferred (unchanged from prior planning)

- AppShell coherence chip (sprint after handoff-visibility)
- 0.9.7 version bump + build + notarize + Vercel Blob + GitHub Release (after both UX sprints close)
- All below-the-line items from the A→Z audit (test culture, bundle splitting, typography token adoption, sidebar restructure, etc.)

---

## Provenance

- **Code-proven**: every line-cited claim above.
- **Runtime-proven**: none (Tauri cannot be launched in this environment).
- **Not-observed**: actual user reaction on real libraries; whether Task Center pulse is noticed or missed in practice; whether the stage-locked panels feel stuck or intentional when the user reads the surrounding copy.
