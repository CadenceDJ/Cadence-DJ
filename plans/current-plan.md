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

Unblock beta sign-in across all three auth methods (email/password, Google
OAuth, Apple OAuth) against the installed 0.9.6 desktop binary, then cut a
hardening-only follow-up build so the class of bug behind this session's fix
cannot silently recur.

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

Autonomous three-method retest as soon as working credentials are available;
user-side screenshots are the fallback path. On receipt of three pass/fail
results the auth issue closes immediately and the next highest-value work
becomes the end-to-end auth round-trip smoke test.
