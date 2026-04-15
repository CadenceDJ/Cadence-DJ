# Cadence — Current Plan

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

- Desktop tree clean on main; auth hardening landed locally and pending a
  binary cut.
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

Implementation state — **landed this lane**:
- `dup-clean`: `applyBucket` + `applyDupActions` in `HealthPanel.tsx` route
  through Activity with phased progress (Serato → rekordbox → trash) and
  completion/needs_review/failed transitions. Uses the current DB-safe
  rekordbox path.
- `relocate`: `executeRelocate` (batch), `handleScanRelocate`, and
  `handleRelocateTrack` route through Activity with outcome summaries.

Implementation state — **not routed, intentionally left alone**:
- `export_rekordbox_cleanup_xml` button — stale path. Not routed. The
  button is left in place at current behavior; removing it is product
  work outside this lane.
- `doRestore` (backup restore) and `undo_last_relocate` — deferred pending
  confirmation that each is on the current (iCloud-era) backup direction.
- `handleBatchRemove`, `batch_resolve_sync_conflicts` — valid remediation
  targets on the current path, deferred as a follow-up pass.
- Single-track fast writes (inline tag edits, single `relocate_track`,
  `replace_audio_file`, `resolve_sync_conflict`) — not long-running, not
  in scope.

Dead type: `missing-scan` is defined in `useTaskCenter.ts` but has no
caller anywhere. Adopt or remove in a follow-up pass.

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

**Active lane: Activity routing for remediation actions.**

- `dup-clean` and `relocate` call sites are routed and committed. Tree is
  clean at the head of this lane; nothing is pushed.
- `handleBatchRemove` and `batch_resolve_sync_conflicts` are the next
  call sites to route — both on the current DB-safe rekordbox path and
  both cleanly aligned with canonical direction.
- `doRestore` and `undo_last_relocate` are deferred until each is
  confirmed to be on the current iCloud-era backup path. If either is on
  the blob-era path, it gets redirected in product work, not routed here.
- `export_rekordbox_cleanup_xml` is left alone as a stale path.

Parallel to this lane: the auth retest is input-blocked (credentials +
Turnstile + Tauri preference on the desktop-side receipt). Not executable
by the session. On receipt of a three-screenshot artifact the auth
workstream closes on sight.
