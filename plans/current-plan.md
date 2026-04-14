# Cadence — Current Plan

**Version:** 0.9.6
**HEAD:** 3ae8f4d
**Last updated:** 2026-04-14

## What this project is

Cadence is the premium DJ library operating system — a Tauri 2 desktop app
(Rust + TypeScript) that reads and manages rekordbox, Serato, and other DJ
library state, repairs tag metadata, runs health checks, and integrates with
streaming/enrichment providers. The companion website at cadencedj.com hosts
the marketing surface, account/auth flows, and beta gating.

## Current goal

Two concurrent beta blockers:
1. Unblock desktop sign-in across email/password, Google, and Apple against
   installed 0.9.6, then cut a hardening-only follow-up build.
2. Route every long-running, user-committed remediation action through the
   top-right Activity (Task Center) so the app stays usable under load and
   never appears hung. See "Beta blockers" below.

## Proven (evidence-backed, do not reopen)

- Desktop app at v0.9.6, HEAD 3ae8f4d, tree clean.
- Website auth state-passthrough fix pushed to origin/main as 08058de.
- GitHub deployment API reports 08058de Production `success` with description
  "Deployment has completed".
- Production route fingerprint matches new code: `POST {}` returns no
  `access-control-*` headers; `OPTIONS` returns Next.js auto-204. Old code
  would have returned CORS headers and a custom 204 respectively.
- Desktop-side hardening committed locally as 2343eab — `handleDeepLink`
  state-mismatch branch in prod now sets a visible `lastError` instead of
  silently returning.
- Brain cleanup pass applied: v0.9.4 plans archived, v0.9.5 pickup snapshotted,
  pre-rewrite docs archived, WHERE.md anchors added in both repos.

## Beta blockers (must fix before beta)

**Non-blocking remediation through Activity (Task Center).**
Requirement: when a user commits a long-running health/remediation action,
the work runs in the top-right Activity flow. The app stays usable, progress
surfaces, and Cadence never looks hung during destructive or semi-destructive
operations on a real DJ library.

Implementation state — **partially supported**:
- Architecture exists: `src/lib/useTaskCenter.ts`, `src/lib/TaskCenterContext.tsx`,
  `src/components/TaskCenter.tsx`. Task types, statuses, progress events,
  localStorage persistence all in place.
- Scans route through Activity today: `health-scan`, `dup-scan`, `analyze`,
  `enrich`, `consolidate`, `sync`, `export`, `backup`.
- Remediation actions do **not** route through Activity today. Confirmed
  bypassing call sites:
  - `HealthPanel.tsx` duplicate cleanup (Apply Cleanup / Auto Clean execution
    around line 1830 / 1909) — inline, no `addTask`.
  - `HealthPanel.tsx:331` `batch_relocate_tracks` (Missing Files bulk
    resolution) — inline.
  - `HealthPanel.tsx:497`, `:560` `relocate_track` (individual relocation) —
    inline.
  - `HealthPanel.tsx:2049` `export_rekordbox_cleanup_xml` — inline.
  - Missing Tags writes — not observed in the addTask caller set; needs
    verification.
- Dead type: `missing-scan` is defined in `useTaskCenter.ts` but has no
  caller anywhere. Either adopt it or remove it during the fix pass.

Scope to ship: add `addTask("dup-clean", ...)` / `addTask("relocate", ...)` /
  `addTask("tag-write", ...)` / `addTask("rb-cleanup-export", ...)` at each
  remediation call site, emit progress from the corresponding Rust commands,
  and extend the `TaskType` union in `useTaskCenter.ts` to cover these.
  Cost is low; architecture carries the weight.

Classification: **Must Fix Before Beta.** Remediation actions touch the user's
real DJ library — the highest-anxiety moments in the app. A frozen UI during
"Apply cleanup for 187 duplicates" is the exact trust failure the product
cannot ship with.

## Open

- Runtime retest of all three sign-in methods against installed 0.9.6 on a
  clean signed-out baseline. One browser screenshot per method is sufficient
  to close the auth issue; the locked runbook lives in this session's turn
  history and can be reconstructed from PICKUP.md + this file alone.
- Ship desktop hardening 2343eab in the next build.
- Add end-to-end auth round-trip smoke test (Playwright for browser half +
  Tauri test harness for deep-link receipt).

## Blocked

- Autonomous execution is the default operating model; artifact collection
  should be done by the system wherever feasible. The precise remaining
  constraint for the three-method retest is credentials: without a working
  Cadence account password, a Google test account, and an Apple ID, the
  Turnstile-gated sign-in forms cannot be completed. Browser-half
  automation and deep-link observation are tool-feasible. User-supplied
  screenshots are a fallback, not the default.

## Below the line (not this workstream)

- Relocating the website repo out of the `Old Versions/` parent folder.
- Renaming `~/Projects/Old Versions/` → `~/Projects/Cadence-Archive/`.
- Archiving the predecessor Tauri repo (`Old Versions/Cadence/`) and the four
  version snapshots (`Cadence-v0.8.1` … `-v0.9.2`).
- Resolving `~/Projects/Cadence-Website-v2/` (design history, not the live
  website).
- Website build-adjacent clutter (`.wrangler/`, `cadence.db`,
  `tsconfig.tsbuildinfo`).

## Next highest-value work

Two parallel tracks, both Must-Fix-Before-Beta:

1. **Auth retest.** Autonomous three-method retest as soon as working
   credentials are available; user-side screenshots are the fallback path.
   Closes immediately on three pass/fail results.
2. **Activity routing for remediation actions.** Add task registration +
   progress events at the four confirmed bypassing call sites in
   `HealthPanel.tsx` (duplicate cleanup, `batch_relocate_tracks`,
   `relocate_track`, `export_rekordbox_cleanup_xml`), extend `TaskType`,
   verify Missing Tags writes, and delete or adopt the dead `missing-scan`
   type.

Auth retest is cheaper and nearer-term (just needs credentials); Activity
routing is deeper (code change across panels + Rust commands) but equally
blocking for beta trust. Start Activity routing implementation as soon as
the auth retest is dispatched.
