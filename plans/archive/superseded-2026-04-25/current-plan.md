# Cadence — Current Plan

> **STALE / LOW-TRUST as of 2026-04-25** — do not use as execution truth. The "two beta blockers" framing below was the 2026-04-21 understanding; it has been superseded by `plans/CADENCE-MASTER-STATUS.md` (sprint board) and Phase A2.0–A2.3 audit evidence (7 newly-surfaced 0.9.7 blockers + 10 confirmed rewrite candidates for 1.0).
>
> **Authoritative for execution:** `plans/CADENCE-MASTER-STATUS.md` + `plans/audit-2026-04-25-pre-release/` + repo HEAD.
> **Hygiene record:** `plans/guidance-hygiene-2026-04-25/SOURCE-OF-TRUTH-MATRIX.md`.

## What this project is

Cadence is the premium DJ library operating system — a Tauri 2 desktop app
(Rust + TypeScript) that reads and manages rekordbox, Serato, and other DJ
library state, repairs tag metadata, runs health checks, and integrates with
streaming/enrichment providers. The companion website at cadencedj.com hosts
the marketing surface, account/auth flows, and beta gating.

## Current goal

Two concurrent beta blockers:
1. Unblock desktop sign-in across email/password, Google, and Apple, then
   cut a hardening-only follow-up build.
2. Route every long-running, user-committed remediation action through the
   top-right Activity (Task Center) so the app stays usable under load and
   never appears hung. See "Beta blockers" below.

## Proven (evidence-backed, do not reopen)

- Desktop tree clean on main; auth hardening and 33 other commits shipped
  to `origin/main` on 2026-04-21 as a single fast-forward. Binary cut
  still pending — code on origin is not the same as an installed .dmg.
- Website auth state-passthrough fix is pushed and live on production.
  GitHub's Vercel integration reports the deploy state as `success`
  ("Deployment has completed"). That is build-and-deploy evidence, not a
  per-request guarantee at every edge.
- A single production-route behavioral probe matched the new code at the
  time of the probe (`POST {}` returned no `access-control-*` headers;
  `OPTIONS` returned Next.js auto-204). Consistent-with, not
  equivalent-to, a full end-to-end retest.
- Brain cleanup pass applied: historical handoffs archived, live docs
  consolidated to neutral canonical names, WHERE.md anchors present in
  both repos.

## Beta blockers (must fix before beta)

**Non-blocking remediation through Activity (Task Center).**
Requirement: when a user commits a long-running health/remediation action,
the work runs in the top-right Activity flow. The app stays usable, progress
surfaces, and Cadence never looks hung during destructive or semi-destructive
operations on a real DJ library.

Canonical product direction (applies to every remediation we extend):
- **rekordbox integration is the direct DB-file workflow**, using the
  established decryption-compatible / DB-safe approach and the newer file
  handling that does not break the database. `remove_rekordbox_track_refs`
  is the current path; `export_rekordbox_cleanup_xml` is **stale**.
- **Backup direction is iCloud-based.** Blob/object-storage backup is the
  old path and must not remain in live canon as current direction. Any
  remediation that touches backup/restore must target the iCloud path, not
  the blob path.

Implementation state — **landed**:
- `dup-clean`: `applyBucket` + `applyDupActions` — Activity routed with
  phased Serato → rekordbox → trash progress and three-way terminal
  mapping. Canonical DB-safe rekordbox path.
- Missing Files / relocate family: `executeRelocate` (batch),
  `handleScanRelocate`, `handleRelocateTrack`, Find-on-Disk missing-files
  scan. Three-way mapping present.
- LibraryPanel bulk tag/publish family: `publish_tags_to_rekordbox`,
  `publish_tags_to_serato`, aggregate Publish to Both.
- Backups create/restore family: `create_manual_backup` + BackupsPanel
  `handleRestore` family.
- `undo_last_relocate` (HealthPanel.tsx:1365 — verified already routed
  with full three-way mapping).
- `handleBatchRemove` — RemovalResult envelope now captured; partial
  success maps to `markNeedsReview` (`f949453`).
- `batch_resolve_sync_conflicts` — confirmed already compliant; lane
  closed explicitly, no code change.
- Cue-preservation copy on truthful destructive-modal paths
  (`7ca7c00`) — added only to relocate / resolve / enrich; intentionally
  not added to remove / cleanup / dismissed paths (cues don't survive
  those).
- PrepPanel hero honesty (`185e1b4`) — removed unsupported "perfectly
  flowing / energy flow" claim.
- VERSION uniformity at 0.9.6 (`2cd2d41`) across VERSION, package.json,
  Cargo.toml, tauri.conf.json.
- **Sync wedge surface:** preview-before-apply confirm gate +
  post-commit safety-snapshot evidence (`9f4fc0b`); partial-success
  Activity honesty + done-state error-overflow transparency (`82a4b0f`).
- **BackupsPanel restore trust:** age visibility + stale-amber (>7d) +
  source-labeled Activity "local backup · age" (`3be5fd2`).
- **HealthPanel doRestore trust:** stale-amber on both UI date renderings
  + Activity age context + "from local backup" on truthful completion
  branches only (`c73b77d`).
- **Activity needs-review loop closure (`63bda2e`).** `markNeedsReview`
  trims + rejects empty `reviewTarget`, transitioning the task honestly
  to `failed` instead of creating a stuck needs-review whose Review
  button would silently no-op. `TaskCenter.tsx` gained `hasReviewPath()`
  defense-in-depth at both navigation paths (Review button + quick-nav
  trigger) and the review-card render, which branches to an honest
  disabled + Dismiss fallback when a task somehow arrives without a
  reachable path. Every current emitter across AppShell, BackupsPanel,
  BatchEnrichUI, HealthPanel, SyncPanel, and LibraryPanel passes a typed
  `ActiveView` value or valid string-literal union member. The Activity
  invariant is now complete: every needs-review task is either safely
  reviewable or honestly dismissible.

Implementation state — **not routed, intentionally left alone**:
- `export_rekordbox_cleanup_xml` button — stale path, left in place at
  current behavior. Removal is post-launch product work.
- Single-track fast writes (inline tag edits, single `relocate_track`,
  `replace_audio_file`, `resolve_sync_conflict`) — not long-running, not
  in scope.

Classification: **Must Fix Before Beta.** Remediation actions touch the user's
real DJ library — the highest-anxiety moments in the app. A frozen UI during
"Apply cleanup for 187 duplicates" is the exact trust failure the product
cannot ship with.

## Open

- Runtime retest of all three sign-in methods against the installed binary
  on a clean signed-out baseline. One browser screenshot per method closes
  the auth issue; the locked runbook can be reconstructed from PICKUP.md
  plus this file alone.
- Ship the committed desktop auth hardening in the next binary build.
- Add end-to-end auth round-trip smoke test (Playwright for browser half +
  Tauri test harness for deep-link receipt).

## Blocked

- Autonomous execution is the default operating model, and artifact
  collection should be done by the system wherever feasible — but for the
  three-method retest the real constraints stack up, not collapse to a
  single credential gap:
  1. Credentials — no working Cadence account password, Google test
     account, or Apple ID available to the session.
  2. Turnstile — the sign-in forms are captcha-gated. Browser automation
     can type the form but cannot clear the captcha.
  3. Deep-link receipt — the success path requires a `cadence://auth/callback`
     URL to dispatch to the running desktop app. Observing that end of the
     round trip depends on driving Cadence.app, which is subject to the
     standing Tauri-no-computer-use user preference.
  Practical effect: the auth retest is not cleanly executable by the session
  alone. A user-supplied retest (three browser screenshots) remains the
  shortest path to closure; autonomous collection can help with fragments
  (header fingerprint, deploy-succeeded check) but cannot produce a full
  three-method pass/fail artifact without external inputs.

## Below the line (not this workstream)

- Relocating the website repo out of its current `Old Versions/` parent
  folder, and/or renaming that parent to a non-misleading name.
- Archiving the predecessor Tauri repo and the stale snapshot folders
  alongside it.
- Resolving the standalone `Cadence-Website-v2/` design-history folder.
- Website build-adjacent clutter (`.wrangler/`, `cadence.db`,
  `tsconfig.tsbuildinfo`).

## Next highest-value work

**Defining move: AppShell library-coherence chip — now unblocked.**

Nine trust-tightening commits have landed and shipped to `origin/main` on
2026-04-21 (part of the 34-commit fast-forward that also cleared the full
prior-session Activity-routing arc). The Activity invariant is now complete
both in routing (every long-running remediation dispatches to the Task
Center) and in loop closure (every needs-review task has a reachable path
or an honest dismissible fallback, `63bda2e`). The chip can now sit on a
substrate that cannot silently dead-end, so its ambient signal is honest by
inheritance.

- New `LibraryCoherenceChip` (tiny) in AppShell near Task Center.
  "Synced Xh ago" neutral / "Synced Nd ago" amber (≥7d or never-clean).
  Click → Sync panel.
- Persistence: `localStorage` key for last-clean-sync ISO timestamp,
  written inside `SyncPanel.handleSync`'s existing clean-success branch
  (2–3 lines, scope-adjacent to the Sync lane but not a reopening).
- Tokens reused: `var(--amber)`, 7-day threshold — same as
  `3be5fd2` / `c73b77d`.
- Zero Rust. Zero OPEN-canon dependency.

Parallel to this lane: the auth retest is input-blocked (credentials +
Turnstile + Tauri preference on the desktop-side receipt). Not executable
by the session. On receipt of a three-screenshot artifact the auth
workstream closes on sight.

Later-sprint candidates (not clustered here):
- LibraryPanel bulk tag/publish partial-success audit (discovery).
- `reviewTarget` precision micro-sprint: eight callsites (seven in
  `LibraryPanel`, one at `BackupsPanel.tsx:356`) pass bare `"library"`.
  Not a loop break — `LibraryPanel.startsWith("library")` renders — but
  the navigation lacks drilldown precision. Candidate for tightening to
  specific `ActiveView` targets.
- HealthPanel "Coherence" as a first-class subscore (redesign-shaped;
  needs its own planning pass).
- CloudBackupSection trust language (blocked on OPEN canon).
