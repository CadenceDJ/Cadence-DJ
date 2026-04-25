# Restart Handoff — 2026-04-25

> **Read this first after restart.** Compact handoff for resuming Cadence 0.9.7 blocker closeout cleanly without stale-memory drift.

## Repo state at handoff

- **HEAD:** `486bca1206e89fef5654f87649c9a0a33f587595` · `chore(plans): scope C-3/C-14 duplicate cleanup preservation cluster`
- **Branch:** `main` · ahead of `origin/main` (do NOT push without user confirmation)
- **Version:** 0.9.6 across all 5 version files
- **Working tree (intentional uncommitted):**
  - `M PICKUP.md` — banner-stamped low-trust marker; handoff-skill territory; do NOT commit
  - `M package-lock.json` — postcss 8.5.8 → 8.5.10 audit-fix bump; awaits separate `chore(deps)` commit
  - `?? .claude/rules/` — system-loaded TS rules; user-controlled config; do NOT touch
  - `?? AGENTS.md` — pre-existing untracked; not session-authored; do NOT touch

## Latest committed truth (recent commits, newest first)

| SHA | Message |
|-----|---------|
| `486bca1` | `chore(plans): scope C-3/C-14 duplicate cleanup preservation cluster` |
| `7c6635b` | `chore(plans): reclassify C-8 after Missing Files cleanup trace — handleBatchRemove already Activity-routed, audit conflated with dup-clean flow` |
| `ae8a673` | `chore(plans): mark C-7 verified — missing-files relocate already Activity-routed at HealthPanel.tsx:572` |
| `e1dc4fa` | `docs(standard): add whole-surface quality standard + audit-evidence skepticism rule` |
| `57d9034` | `chore(plans): mark C-4 verified — missing-files scan already Activity-routed at HealthPanel.tsx:1772` |
| `48c2a48` | `chore(plans): mark C-6 verified — duplicate scan already Activity-routed at HealthPanel.tsx:2772` |
| `de65d58` | `fix(health): C-1 route Quality Coach replace through Activity` |
| `6737ebb` | `chore(types): add "replace" TaskType variant for Quality Coach Activity` |
| `ea3b26f` | `fix(organize): C-12 stop Both mode after RB cancellation` |
| `c4b6db1` | `chore(plans): add C-14 duplicate playlist-reference preservation blocker` |
| `14c0344` | `fix(onboarding): C-11 footer link colors → token` |
| `532a2e4` | `fix(library): C-9 error-aware batch analyze terminal mapping` |
| `300fe29` | `chore(plans): add pre-release audit and context diet artifacts` |
| `7877ec7` | `fix(health): C-10 error-aware BatchEnrichUI terminal mapping` |

## Remaining 0.9.7 blockers (3)

### C-3 + C-14 cluster — Duplicate Cleanup Preservation Cluster
- **Status:** AWAITING USER APPROVAL before implementation.
- **Why bundled:** both touch the same Rust IPC pair (`remove_rekordbox_track_refs`, `remove_serato_track_refs`); patching C-3 alone creates churn when C-14 lands the `substitutes` parameter.
- **C-3 evidence:** single-track `executeRemove` at `HealthPanel.tsx:1056-1079` uses bare `remove_*_track_refs` invokes at `:1065/:1068` with no `addTask`, no terminal mapping (only `toast.error` in catch at `:1076`). Bulk paths `applyBucket:2899` and `applyDupActions:3014` already wrapped under `dup-clean` TaskType.
- **C-14 evidence:** `lib.rs:4811` bare-DELETEs `djmdSongPlaylist` rows with no substitute. Cluster model has kept-path (`HealthPanel.tsx:2797 changeKeep`); IPC signature doesn't accept it. Substitute pattern available at `lib.rs:5978-5987` (`cross_library_sync_execute` `INSERT NOT EXISTS`).
- **Cluster scope:**
  - Rust signature extension: `remove_*_track_refs(paths, substitutes: Option<HashMap<String, String>>, ...)`
  - UPDATE-with-NOT-EXISTS substitute (mirror `lib.rs:5978-5987` pattern)
  - Serato per-crate replace-and-dedup
  - Frontend wire-through at 3 callsites (`executeRemove`, `applyBucket`, `applyDupActions`)
  - Helper test pinning the `buildDupCleanupSubstitutes(clusters, decisions)` invariants
  - Rust tests for substitute logic
  - Existing snapshot/backup-abort behavior preserved (no atomicity rewrite, no R-1 HealthPanel split)
- **Estimated:** ~8-10 working hours.

### C-5 — Backups Cleanup `addTask` + per-item failure surfacing
- **Status:** Needs HEAD verification (audit-evidence skepticism applies).
- **Audit-cited at:** `BackupsPanel.tsx:492-505` (different file from HealthPanel; not in the false-positive cluster verified so far).
- **Likely outcome:** ~30-minute verification turn → either canon correction (REFUTED) or small bounded patch.

### C-13 — Cloud canon resolution
- **Status:** Phase B decision-pending. Cannot proceed without user choice between (i) iCloud-only + remove R2 client, (ii) formalize dual destination with explicit user choice, (iii) hide cloud surface until 1.1.

## Recently cleared / refuted

**Patched (5):** ~~C-9~~ (LibraryPanel V-1 batch_analyze terminal mapping) · ~~C-10~~ (BatchEnrichUI matchCount-only guard) · ~~C-11~~ (Onboarding footer colors → token) · ~~C-12~~ (Organize Both-mode cancel short-circuit) · ~~C-1~~ (Quality Coach Replace addTask wrap)

**Refuted via audit-evidence re-verification (4):** ~~C-6~~ · ~~C-4~~ · ~~C-7~~ · ~~C-8~~ — all already Activity-routed at HEAD; A2-3 cited section-header / IPC lines instead of the addTask line a few lines earlier in the same handler.

**Audit-quality lesson:** A2-3 evidence has a 44% direct-false-positive rate. Re-verify every remaining blocker from HEAD before coding. Do not blindly trust old line citations. Do not add redundant wrappers.

## Recommended first task after restart

**Track B — verify C-5 first.** Reasons:
- C-5 is the only remaining blocker not yet re-verified.
- Bounded ~30-minute verification turn.
- Different file (`BackupsPanel.tsx`) — fresh evidence-quality assessment.
- Once classified, the 0.9.7 picture is clean: C-3/C-14 cluster + C-13 + (possibly C-5 if real).
- Then decide whether to start the C-3/C-14 cluster or resolve C-13.

## Source-of-truth rules

**Read for execution truth (in this order):**
1. `plans/CADENCE-CURRENT-EXECUTION.md` ← always read first
2. `plans/CADENCE-MASTER-STATUS.md` (with 2026-04-25 supersession note)
3. `plans/CADENCE-OPERATING-STANDARD.md` (with new "Whole-Surface Quality Standard" section)
4. `plans/product-north-star.md`
5. `plans/audit-2026-04-25-pre-release/` (00–07 + `evidence/A2-0..A2-4`)
6. `plans/AUDIT-PHASE-1A-EVIDENCE.md` + `AUDIT-PHASE-1B-EVIDENCE.md`
7. Repo HEAD code via `git log` / targeted reads

**Do NOT use as execution truth:**
- `PICKUP.md` (low-trust banner; handoff-skill territory)
- `MEMORY.md` (cross-project; auto-loaded but not Cadence execution)
- `memory/session-*.md`
- `.context/TRUTH.md` / `ISSUES.md` (redirect stubs) / `DECISIONS.md` / `VERIFY.md` (banner-stamped)
- `plans/archive/superseded-2026-04-25/current-plan.md` and `SPRINT-BACKLOG.md` (archived)
- Any other archived / stale guidance

## Stale-file avoidance rules

- Use targeted `rg` / `sed -n` / line-bounded `Read` over giant-file loads.
- HealthPanel.tsx is ~3,898 lines (R-1 rewrite candidate). Don't load it whole; read targeted ranges only.
- LibraryPanel.tsx (3,536), AppShell.tsx (2,419), lib.rs (6,728) — same rule.
- Re-verify audit-cited line numbers from HEAD before patching. The audit may have cited section-header or IPC lines instead of the addTask line a few lines earlier — see the C-4/C-6/C-7/C-8 false-positive pattern.

## Operating standard (compact)

- World-class code, UX, UI, graphics, performance, security, maintainability.
- **No patch stacking** on broken structure.
- **Bounded rewrites** when structure is wrong; **no monolith worsening** unless release-safety strictly requires it.
- **Hardcoded debt is real debt** — every hardcode classified release-blocker / 0.9.7 / 1.0 / bounded-rewrite / token-migration / safe-defer.
- **Long-running work must be Activity/Task Center routed** and background-safe (7-question contract).
- **Every touched area** is judged for: code correctness · architecture · monolith risk · hardcoded debt · UI / UX / flow · graphics / visual fidelity · button formatting · alignment · spacing · typography · copy · interaction · Activity truth · trust / safety · performance · maintainability · patch-vs-rewrite.
- **Disciplined absorption:** fix-bounded-related-issues-now · record-broader-as-follow-up · stop-and-rewrite-if-structure-wrong · no-app-wide-sprawl.
- **Audit-evidence skepticism:** re-verify every cited blocker from HEAD before patching.
- **No mixed commits.** Each commit one concern.
- **Push:** never without user confirmation. **Git identity:** `hello@cadencedj.com` for Cadence.

Full standard at `plans/CADENCE-OPERATING-STANDARD.md` § "Whole-Surface Quality Standard (added 2026-04-25)".

## Carry-forward quality / UX findings (not absorbed yet)

| # | Finding | Suggested follow-up |
|---|---------|---------------------|
| 1 | `CADENCE-OPERATING-STANDARD.md` ~line 165 has stale references to `plans/current-plan.md` (archived), `.context/DECISIONS.md` / `ISSUES.md` / `TRUTH.md` (stubs / banner-stamped), `PICKUP.md` (low-trust banner) | Bounded `chore(standard)` commit to repoint references to current authoritative files |
| 2 | Single-track relocate reviewTarget drift: `handleRelocateTrack:854` and `handleScanRelocate:786` pass live `activeView` to `markNeedsReview` | Capture originating view at `addTask` time and use as `reviewTarget` |
| 3 | `executeRelocate` lacks defensive `finally` block: `setBatchRelocating(false)` outside try/catch | Wrap in `finally` |
| 4 | `handleBatchRemove` reviewTarget drift at `:489` — same pattern as #2 | Same fix |
| 5 | `handleBatchRemove:500` `setBatchRemoving(false)` outside try/catch | Same defensive `finally` as #3 |
| 6 | `executeRemove:1056-1079` two-step confirmTarget flow is legitimate but UX could be reviewed for premium-bar polish | During R-1 split / cluster work |
| 7 | `executeRemove:1075` cosmetic extra space in `toast.error( "Failed to remove track", ...)` | Fix opportunistically when this handler is the C-3 cluster's edit target |
| 8 | C-3/C-14 cluster should extract `buildDupCleanupSubstitutes(clusters, decisions)` helper for testability | Part of cluster work; serves as helper-test target |

## Constraints

- No release mechanics.
- No random product features.
- No broad refactors.
- No mixed commits.
- No pickup/session drafting (don't touch `PICKUP.md`).
- No editing `MEMORY.md`.
- No editing `.context/*`.
- No editing archived plans.
- No giant recap responses.
- No stale-file reads.
- No redundant wrappers (especially in `HealthPanel.tsx`).
- Push only with explicit user authorization.

## Resume prompt for next session

Paste this after restart to resume cleanly:

```
Cadence only.

Read /Users/nadim/Projects/cadence/dj/plans/RESTART-HANDOFF-2026-04-25.md first.
Then read plans/CADENCE-CURRENT-EXECUTION.md.

HEAD is 486bca1.

Recommended first task: Track B — verify C-5 (Backups Cleanup addTask + per-item
failure surfacing at BackupsPanel.tsx:492-505) at HEAD before any coding.

Apply audit-evidence skepticism: 4 of 9 prior addTask blockers (C-4, C-6, C-7,
C-8) were false positives where the audit cited a non-handler line. Re-verify
C-5 at HEAD; classify as REFUTED / canon-correction-only OR real-and-bounded
patch. Single scoped commit either way.

Do NOT touch C-3/C-14 cluster yet — awaiting approval.
Do NOT push.
Do NOT commit PICKUP.md, package-lock.json, .claude/rules/, AGENTS.md.

Use /plan with high effort. Use targeted rg / sed / Read ranges over loading
BackupsPanel.tsx whole.
```
