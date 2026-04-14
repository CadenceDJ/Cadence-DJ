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
- GitHub's Vercel integration reports a Production deployment for 08058de
  with state `success` ("Deployment has completed"). This confirms the
  build and deploy succeeded; it is not a per-request guarantee that every
  user at every edge is already on the new code.
- A single production-route behavioral probe matched the new code at the
  time of the probe (`POST {}` returned no `access-control-*` headers;
  `OPTIONS` returned Next.js auto-204). This is consistent-with, not
  equivalent-to, full end-to-end retest.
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

- Relocating the website repo out of the `Old Versions/` parent folder.
- Renaming `~/Projects/Old Versions/` → `~/Projects/Cadence-Archive/`.
- Archiving the predecessor Tauri repo (`Old Versions/Cadence/`) and the four
  version snapshots (`Cadence-v0.8.1` … `-v0.9.2`).
- Resolving `~/Projects/Cadence-Website-v2/` (design history, not the live
  website).
- Website build-adjacent clutter (`.wrangler/`, `cadence.db`,
  `tsconfig.tsbuildinfo`).

## Next highest-value work

**Single active lane: Activity routing for remediation actions.**

Rationale: both Must-Fix-Before-Beta items are real, but only one is
executable by the session right now.
- Auth retest is input-blocked (credentials + Turnstile + Tauri
  preference on the desktop-side receipt). No amount of session-local
  work produces a closing artifact without external inputs.
- Activity routing is fully executable now. Architecture is already in
  place (`useTaskCenter`, `TaskCenterContext`, `TaskCenter.tsx`). The
  bypassing call sites are confirmed and co-located in `HealthPanel.tsx`
  plus their backing Rust commands. No external dependencies, no
  credentials, no captcha, no OS-level deep-link involvement.

Parking the auth retest does not lose anything: the fix is already shipped
on `08058de` and the desktop hardening is committed as `2343eab`. When a
user-side retest artifact arrives, the auth workstream closes on receipt.
In the meantime, the session's highest-value work is the single lane that
is actually unblocked.
