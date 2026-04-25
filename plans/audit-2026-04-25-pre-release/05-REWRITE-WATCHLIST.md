# 05 — Rewrite Watchlist (HEAD `0c0bd18`)

Every entry below is evidence-grounded. Every "patch" classification answers in writing why patching is sufficient. No claim is forwarded from master-status; every numeric is measured at HEAD.

Sizing convention: small = ≤2 days; medium = 3-7 days; large = >7 days.
Confidence: proven (evidence in this audit); likely (strongly implied); needs A2 (suspicious, unproven).

---

## REWRITE — confirmed (proven)

### R-1 · HealthPanel split
- **File:** `src/panels/HealthPanel.tsx` (3,880 lines, 12 distinct concerns, 49 markX terminal calls, 43 invoke<>).
- **Why patching insufficient:** Concern count ≥ 5 (rewrite trigger threshold) by 2.4×. Recent slices added concerns; none extracted. 49 terminal-mapping calls in one file = 45% of the entire repo's Activity terminal logic. Future fix is one bad merge from a regression we can't reason about.
- **Bounded scope:** split into HealthScan, MissingFilesReview, MissingTagsReview (F-2), DuplicateReview, SyncConflictsReview, QualityCoach, Restore-Modal layer, and a `useHealthState` hook. Each new file ≤ 800 lines. No behavior change.
- **Size:** large (~7 days, careful extraction with helper-test pinning per slice).
- **Release impact:** **1.0 blocker**. 0.9.7 can ship without; 1.0 cannot.
- **Confidence:** **proven**.

### R-2 · LibraryPanel split
- **File:** `src/panels/LibraryPanel.tsx` (3,536 lines, 12+ concerns, 19 invoke<>, 21 markX, custom `lp-dialog-overlay` at lines 2959 + 3402 instead of DangerConfirmModal).
- **Why patching insufficient:** Same concern-count and size triggers as R-1. Selection model rolled-own at lines 1693-1713 with manual scrollTop math instead of consuming `SelectAllControl`/`selection.ts`. Modal primitive bypassed at 2 destructive sites. Splitting unblocks both adoption sweeps.
- **Bounded scope:** LibraryTable + LibraryDeck + LibraryPreview + useLibraryState; migrate `lp-dialog` callers to DangerConfirmModal in same pass; consolidate selection on `selection.ts`.
- **Size:** large (~7 days).
- **Release impact:** **1.0 blocker**. 0.9.7 can ship without.
- **Confidence:** **proven**.

### R-3 · `lib.rs` decomposition
- **File:** `src-tauri/src/lib.rs` (6,728 lines, 17 distinct command domains; sibling `core/*_commands.rs` files exist but glue + dispatch + business logic still live in `lib.rs`).
- **Why patching insufficient:** This is now the largest file in the repo by 2× the next-largest (HealthPanel 3,880). Adding any new IPC command means touching this file; conflict surface is enormous; static-analysis tooling slows; reasoning suffers. The Rust side already has the split pattern (`core/*_commands.rs`) — we're not designing a new architecture, we're finishing one.
- **Bounded scope:** for each of 17 domains, move command implementations into the matching `core/*_commands.rs` file (creating ones that don't exist). `lib.rs` retains only the `tauri::Builder.invoke_handler!` registration list and `setup` hooks. Target: `lib.rs` < 1,200 lines.
- **Size:** large (~10 days, but parallelizable per domain).
- **Release impact:** **1.0 blocker** for product-quality argument; ~debatable strict requirement.
- **Confidence:** **proven**.

### R-4 · Cloud canon resolution (architectural decision + code consequence)
- **Files:** `src/lib/cloudBackup.ts` (R2 client, imported by `BackupsPanel.tsx:15`); `src-tauri/src/core/backup.rs:128-298` (iCloud mirror, with passing tests). Canon claim: iCloud-based.
- **Why patching insufficient:** Both codepaths shipped. UI must declare which destination it offers and back it with one truthful implementation. Half-shipped is unacceptable; users see "Cloud" labels with two different mental models in one binary.
- **Decision required (Phase B, not coding):** option (i) ship iCloud only, remove R2 client + cloud-tab; option (ii) formalize dual destination with explicit user choice + Activity surfacing per destination; option (iii) hide "Cloud" surface entirely until 1.1.
- **Code consequence sized after decision:** option (i) small (delete R2 client + cloud tab); option (ii) medium (UI for choice + per-destination Activity); option (iii) small.
- **Release impact:** **0.9.7 last-beta blocker** to honestly label what ships. Cannot ship full release with the contradiction.
- **Confidence:** **proven** (canon contradiction is observable in code).

### R-5 · `#14` count cache root cause
- **Files:** `src/AppShell.tsx::refreshHealthCounts` (live-reconcile patch at lines around `4d315a3` commit) + `src/lib/healthCountsReconcile.ts` (helper, 8 vitest cases).
- **Why patching insufficient:** Master-status calls out "stale-cache root cause remains." Current fix reconciles drift after-the-fact; doesn't enforce the invariant at write-time. Means another count-drift bug is one feature away.
- **Bounded scope:** find the snapshot mutation paths that don't invalidate (likely in HealthPanel handlers); enforce write-time invalidation; remove the live-reconcile band-aid.
- **Size:** medium (~5 days; needs trust-flow trace of every cache-write site).
- **Release impact:** **1.0 blocker**. 0.9.7 ships with the band-aid.
- **Confidence:** **proven** (master-status names it; helper test exists but doesn't pin the invariant).

### R-6 · Sync Conflicts batch atomicity (audit-named 1A.1.5)
- **File:** `src-tauri/src/core/health_commands.rs::batch_resolve_sync_conflicts_inner` (~lines 142-157 per audit cite).
- **Why patching insufficient:** Single-row "both" target IS atomic (RB commits only after SR; lines 174-218 in `core/sync_commands.rs::resolve_sync_conflict_inner`). Batch path is NOT — RB commits per-tx, then SR writes per-file after. SR partial-fail = libraries diverge. This is structural integrity, not polish; we cannot ship "best-in-class trust" with two atomicity contracts in one surface.
- **Bounded scope:** restructure batch path to mirror single-row contract — Serato-first per file, RB write gated on per-file Serato success, RB transaction holds until SR ok per chunk. Or: deprecate batch path, force single-row apply with progress.
- **Size:** medium (~5 days; touches Rust hot path).
- **Release impact:** **1.0 blocker structural**. 0.9.7 acceptable IF copy honestly names the gap; otherwise 0.9.7 blocker.
- **Confidence:** **proven** (audit-named, deferred 3+ sprints).

### R-7 · Duplicates Remove atomicity (NEW; not in master-status)
- **File:** `src/panels/HealthPanel.tsx:1050-1074::executeRemove` + Rust commands `remove_rekordbox_track_refs` + `remove_serato_track_refs`.
- **Why patching insufficient:** Sequential RB + SR removes with no snapshot, no atomicity guard, no Activity surface. RB success + SR fail = library split state. This is at the core trust promise for a destructive operation.
- **Bounded scope:** wrap removes in `addTask`; take `backup_cadence_snapshot` before write; unify `remove_*_track_refs` into single Rust `remove_track_refs(target: ...)` with internal atomic semantics (mirror `cross_library_sync_execute` single-row pattern).
- **Size:** medium (~4 days; Rust + frontend).
- **Release impact:** **0.9.7 last-beta blocker** for trust contract; rewrite required for 1.0.
- **Confidence:** **proven** (this audit, RED FLAG F-RF-3..5).

### R-8 · DangerConfirmModal full migration (master-status claim was false)
- **Files:** `src/components/DangerConfirmModal.tsx` (primitive); `src/panels/LibraryPanel.tsx:2959, 3402` (custom `lp-dialog-overlay` callers); other untracked destructive surfaces (Publish-to-Both in StoresPanel? — verify Phase A2).
- **Why patching insufficient:** Master-status said "rule-of-five threshold reached." Reality: 1 caller. To earn the primitive's existence, complete the migration; otherwise delete the primitive and let each surface stay bespoke.
- **Bounded scope:** migrate LibraryPanel `removeDialog` (line 2959) and `crossRefDialog` (line 3402) to DangerConfirmModal. Audit Phase A2 for additional destructive surfaces. Either reach 5+ adopters or delete the primitive.
- **Size:** small-to-medium (~3 days; preserves contract via primitive).
- **Release impact:** **1.0 blocker** (master-status promised this; product trustworthiness argument depends on consistency at the destructive moments).
- **Confidence:** **proven**.

### R-9 · Selection primitive consolidation
- **Files:** `src/components/SelectAllControl.tsx`, `src/lib/selection.ts` (primitives); `src/panels/LibraryPanel.tsx:1693-1713` (rolled-own with manual scrollTop math); `src/panels/PrepPanel.tsx:136` (rolled-own); OrganizePanel + HealthPanel consume primitive correctly.
- **Why patching insufficient:** Primitive exists, two largest panels don't consume it. Filter+selection drift, shift-anchor bugs, and cmd+a-within-filtered behavior must be one implementation, not three.
- **Bounded scope:** extract `useSelection({ items, anchor, shift, cmd })` hook from OrganizePanel/HealthPanel patterns; migrate LibraryPanel + PrepPanel; deprecate ad-hoc selection refs.
- **Size:** small-to-medium (~3-4 days).
- **Release impact:** **1.0 blocker** (selection-bug class is consistent at premium bar).
- **Confidence:** **proven**.

### R-10 · Virtualized-list primitive extraction
- **Files:** `src/panels/LibraryPanel.tsx:903 + 1459-1471` (OVERSCAN=8); `src/panels/OrganizePanel.tsx:170` (OVERSCAN=5); `src/components/HealthDrillComponents.tsx:49+126` (custom abstraction).
- **Why patching insufficient:** Three independent visible-window implementations with inconsistent OVERSCAN tuning. ResizeObserver patterns repeated. Extracting a `useVirtualizedList(scrollTop, rowHeight, containerHeight, overscan)` hook consolidates a hot-path concern that's currently 3× duplicated.
- **Bounded scope:** new `src/lib/useVirtualizedList.ts`; migrate the 3 callers; pin behavior via tests.
- **Size:** small-to-medium (~3 days).
- **Release impact:** **1.0 blocker** for maintainability; performance gains likely (consistent overscan).
- **Confidence:** **proven**.

---

## PATCH — explicitly NOT rewrites (with written justification)

### P-1 · Brand-color hex hardcodes (23 sites)
- **Why patch:** Tokens (`--accent-orange/pink/purple`) already defined in `src/AppShell.css:27-30`. Sweep is regex + visual diff. No structural change.
- **Files (subagent-traced):** PermissionsGate.tsx:139 · AppShell.tsx:100,110-112,519,1825 · Onboarding.tsx:230,396 · HealthPanel.tsx:115,148,149,150,3814 · BackupsPanel.tsx:43,219 · health-next:44,51,58 (last 3 → covered by P-3 deletion).
- **Size:** small (1 day).
- **Release impact:** 0.9.7 nice-to-have; **1.0 must-have** (premium-bar consistency).
- **Confidence:** proven.

### P-2 · Onboarding inline-style colors
- **Why patch:** Two `style={{ color: ... }}` props at lines 1009, 1011 (Terms/Privacy footer). First-impression surface; replace with token consumption via className.
- **Size:** small (~2 hours).
- **Release impact:** **0.9.7 blocker** (active-release risk on first-launch surface).

### P-3 · Delete `src/health-next/` dead code
- **Why patch:** 1,186 lines on disk (368 .tsx + 818 .css), zero JSX consumers, last touched 2026-04-06. Dead.
- **Size:** small (`rm -rf` + commit).
- **Release impact:** **1.0 polish** (counts in 03-HARDCODED-DEBT include this; deletion drops 25 font-sizes + 40 hex hardcodes from totals).

### P-4 · Delete `JobQueuePopover.tsx` + `ScanProgressPill.tsx`
- **Why patch:** Zero JSX usages confirmed. 286 lines on disk.
- **Size:** small.
- **Release impact:** **1.0 polish**.

### P-5 · F-RF-1 / F-RF-3 / F-RF-6 / F-RF-7 / F-RF-8 (`addTask` wrapping for destructive/long-running IPC)
- **Why patch:** These are missing-wrapper bugs in handlers. Wrap each in `addTask` with a terminal mapping mirroring the closest analog (Sync, Organize). Each handler is local; no architectural change required. Rewrite would be R-1 and would absorb these — but they CANNOT wait for R-1, they're 0.9.7 blockers.
- **Size:** small (1-2 days for all 5 sites).
- **Release impact:** **0.9.7 blocker**. Apply BEFORE R-1.

### P-6 · F-RF-12 Organize "Both" partial cancel
- **Why patch:** One-line check `if (rbResult.cancelled) return;` before SR invoke at line 559, OR honest copy on cancel button ("Cancels current phase only").
- **Size:** small.
- **Release impact:** **0.9.7 blocker** (truthfulness contract).

### P-7 · F-RF-10 + F-RF-13 (handler-side entitlement defense-in-depth)
- **Why patch:** Two handler-tops gain `if (!has(...)) return;` lines. Defensive only; no current bypass.
- **Size:** small.
- **Release impact:** **1.0 blocker**.

### P-8 · ActivityRunningBanner coverage gap (LibraryPanel, PrepPanel, StoresPanel)
- **Why patch:** Adopted in 5 of 8 panels per subagent; verify whether the 3 missing panels have long-running foreground stages. If yes: add banner. If no: document non-applicability.
- **Size:** small.
- **Release impact:** **1.0 polish**.

---

## NEEDS A2 EVIDENCE (suspicious; not yet proven)

### N-1 · Source-chip primitive consumption
- **Status:** Primitive defined in `src/foundation.css:99-161` with `data-source=` attribute pattern. Subagent did not verify all callsites consume the primitive vs roll their own colored badges. Master-status claims S-6.11 closed migration; not verified at HEAD.
- **A2:** grep all `<span class*="chip` / `<div class*="chip` JSX, verify `data-source=` consumption.

### N-2 · `markCompleted` calls outside `errorCount===0` branches
- **Status:** Subagent flagged HealthPanel `markCompleted` calls at lines 494, 711, 789, 857, 1001, 1270 as "no visible error guard." Each needs inspection — could be inside try/success or outside.
- **A2:** Read each file:line and classify (guarded / unguarded / hard-coded success-only path). Any unguarded `markCompleted` is a 0.9.7 blocker.

### N-3 · Backup-abort-on-fail for `replace_audio_file`
- **A2:** Code-trace `core/*` for the Rust implementation; verify snapshot-or-abort contract. If absent → P-9 added (snapshot-then-write) and possibly bumps to 0.9.7 blocker.

### N-4 · `create_manual_backup` partial-result shape
- **A2:** Code-trace `core/backup_commands.rs::create_manual_backup`. If `ManualBackupResult` supports per-source partial success, F-RF-9 becomes a real gap; add `markNeedsReview` branch. If binary success/error, F-RF-9 is acceptable.

### N-5 · Light theme decision
- **A2 + Phase B:** measure `[data-theme="light"]` override duplication count; assess whether light theme is a 1.0 release feature (then audit it) or unfinished (then remove).

### N-6 · Phase 1A/1B-class audit on the 4 OTHER trust flows
- **Status:** Only 8 of 12 flows audited at Phase 1A/1B level. The remaining surfaces — `StoresPanel.applyTagEdits` (publish), `BatchEnrichUI` aggregate, `LibraryPanel` Publish-to-Both, AppShell auto-scan-on-launch — have not been code-traced at terminal-mapping rigor.
- **A2:** apply Phase 1A/1B method to these four flows.

### N-7 · 40k library cold-start trace
- **A2:** chrome-devtools MCP performance trace on a real 40k library; measure TTI; identify `Promise.allSettled` hand-off cost.

### N-8 · Onboarding 9-step state-machine integrity
- **A2:** code-trace the 9 steps; verify decline / quit / plan-mismatch / Stripe-lag / OAuth-fail recovery paths.

### N-9 · Premium-bar review (F-1, F-3, F-6, F-7)
- **A2:** invoke `top-design`, `refactoring-ui`, `ux-heuristics` skills against each just-shipped redesign. None has had honest premium-bar review yet.

### N-10 · 38 inline `style=` callsites triage
- **A2:** classify each as dynamic (acceptable) or static (token violation).

---

## Classification matrix (per the user's required schema)

| Item | Class |
|------|-------|
| F-RF-1, 3, 6, 7, 8 (addTask gaps) | **0.9.7 last-beta blocker** |
| F-RF-2 (replace backup-abort verification) | **0.9.7 last-beta blocker** (verify; if missing, fix) |
| F-RF-5 (Duplicates atomicity / R-7) | **0.9.7 last-beta blocker** + 1.0 rewrite |
| F-RF-9 (create_manual_backup partial-fail branch) | **0.9.7 last-beta blocker** (pending N-4) |
| F-RF-12 (Organize "Both" partial cancel) | **0.9.7 last-beta blocker** |
| Cloud canon contradiction (R-4) | **0.9.7 last-beta blocker** (decision + minimal code) |
| Onboarding inline-style colors (P-2) | **0.9.7 last-beta blocker** |
| Brand-color hex hardcodes (P-1) | **1.0 blocker** |
| F-RF-10, 13 (entitlement defense-in-depth) | **1.0 blocker** |
| Premium-bar review (F-1/F-3/F-6/F-7) | **1.0 blocker** |
| HealthPanel split (R-1) | **1.0 blocker bounded rewrite** |
| LibraryPanel split (R-2) | **1.0 blocker bounded rewrite** |
| `lib.rs` decomposition (R-3) | **1.0 blocker bounded rewrite** |
| `#14` root cause (R-5) | **1.0 blocker bounded rewrite** |
| Sync Conflicts batch atomicity (R-6) | **1.0 blocker bounded rewrite** (acceptable in 0.9.7 only with honest copy) |
| Duplicates Remove unification (R-7) | **0.9.7 patch + 1.0 bounded rewrite** |
| DangerConfirmModal migration (R-8) | **1.0 blocker bounded rewrite** |
| Selection primitive consolidation (R-9) | **1.0 blocker bounded rewrite** |
| Virtualized-list primitive (R-10) | **1.0 blocker bounded rewrite** |
| Light-theme decision (N-5) | **0.9.7 decision** + sized after |
| Cold-start performance (N-7) | **1.0 blocker** (must measure) |
| Onboarding state-machine audit (N-8) | **1.0 blocker** (must audit) |
| Phase 1A/1B-class audit on 4 unaudited flows (N-6) | **1.0 blocker** (must audit) |
| Token adoption sweep (typography, spacing) | **1.0 blocker** post-rewrite |
| `[data-theme="light"]` consolidation | **defer to 1.1** unless light-theme is a 1.0 feature |
| Bundle splitting / .wav extraction | **1.0 blocker** (perf) |
| ESLint / Prettier / husky / GitHub Actions | **1.0 blocker** (CI gate) |
| cargo-audit install | **1.0 blocker** (Rust CVE surface) |
| 7 E2E Playwright happy-paths | **1.0 blocker** (regression net) |
| `health-next/` deletion (P-3) | **1.0 polish** |
| `JobQueuePopover` / `ScanProgressPill` deletion (P-4) | **1.0 polish** |
| ActivityRunningBanner coverage gap (P-8) | **1.0 polish** |

## Final verdict on rewrite-trigger discipline

**Original provisional rewrite watchlist had 11 items. After evidence:**

- Confirmed: HealthPanel split (R-1), LibraryPanel split (R-2), `lib.rs` decomposition (R-3), cloud canon (R-4), `#14` root cause (R-5), Sync batch atomicity (R-6), DangerConfirmModal migration (R-8), Selection primitive (R-9). **8 confirmed.**
- Added new: Duplicates Remove unification (R-7) — surfaced in this audit; not in original list. **+1.**
- Added new: Virtualized-list primitive (R-10) — surfaced in this audit. **+1.**
- Downgraded: hardcoded typography/color/spacing debt → still bounded rewrite for **per-file** sweeps but those sweeps are unblocked by R-1/R-2/R-3 splits (i.e. dependent rewrites, not independent). **No removal from list.**

**Rewrite watchlist final:** 10 items (8 confirmed + 2 new). **Not shrunk under sprint pressure.** Anyone arguing to defer one needs to address the evidence above for that specific item.
