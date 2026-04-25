# Cadence Full A-Z Release-Candidate Audit

Date: 2026-04-25
Repo: `/Users/nadim/Projects/Cadence/DJ`
HEAD: `6f34f5c fix(backups): C-13 make iCloud mirror the 0.9.7 backup canon`

## Scope

This audit covers the desktop Cadence app, native Rust/Tauri layer, desktop-adjacent website/account/cloud surfaces, runtime diagnostics, validation tooling, and release readiness for 0.9.7 beta and 1.0.

Excluded as execution truth: `PICKUP.md`, `MEMORY.md`, session files, `.context/*`, archived/superseded plans, and stale terminal summaries.

## Current Verdict

0.9.7 is not release-ready. C-13 is closed, but Library Sync and Organize Files are not currently trustworthy enough to ship as functional release-candidate workflows, and the overall UX is not yet at the stated Apple-level product bar.

The biggest current 0.9.7 concerns are:

1. A1 wrong-account `cadence://` mismatch retest still requires a notarized binary.
2. 4.2 three-method auth retest still requires a notarized binary.
3. Library Sync is not functionally proven and has release-blocking trust gaps: execute sends `file_paths: []`, preview rows use index keys, and no runtime evidence proves full RB/SR sync, partial failure handling, or selected-item intent.
4. Organize Files is structurally unsafe in both-library mode: the frontend reuses a single backend preview cache, pagination is source-blind, and conflict resolution is keyed only by `track_id`.
5. Real Tauri dev runtime on a 19,385-track rekordbox library emitted repeated React duplicate-key errors.
6. C-13 removed the desktop Backups Cloud tab, but stale "cloud backup" copy remains in onboarding/account/website surfaces.
7. There is no controlled seeded/demo QA harness; runtime UI validation currently depends on real local DJ libraries or ad hoc browser IPC mocks.
8. The UX foundation is calm and premium-adjacent, but it is not yet best-in-class native macOS craft: visual hierarchy, icon language, table density, banners, action placement, and generic first-run copy still feel more like a polished web app than an Apple-caliber DJ operating system.

1.0 is not release-ready without bounded rewrites of the main monoliths, a real regression/diagnostics system, and a full interaction/visual design pass on the core workflows.

## Evidence Collected

- Git truth: `git status --short`, `git log --oneline -15`, `git rev-parse HEAD`.
- Plan truth: `plans/CADENCE-CURRENT-EXECUTION.md`, `plans/CODEX-HANDOFF-2026-04-25.md`, `plans/CADENCE-OPERATING-STANDARD.md`, `plans/product-north-star.md`.
- Source inspection: targeted reads of `AppShell`, `LibraryPanel`, `HealthPanel`, `BackupsPanel`, `AccountPanel`, `Onboarding`, Rust backup/health code, cloud/R2 code, website backup copy.
- Runtime:
  - Plain Vite browser screenshot and console capture.
  - Real `npm run desktop` Tauri dev run loaded 19,385 tracks / 450 playlists from local rekordbox.
  - Runtime-only mocked browser data captured screenshots:
    - `runtime-library-mocked.png`
    - `runtime-backups-mocked.png`
    - `runtime-mocked-observations.json`
- Validation:
  - `npx tsc --noEmit`: passed.
  - `npm test -- --run`: 12 files, 174 tests passed.
  - `npm run build`: passed with large chunk warning.
  - `npm audit --audit-level=moderate`: 0 vulnerabilities.
  - `cargo check --lib`: passed with 13 warnings.
  - `cargo test --lib`: 87 passed, 3 ignored, 0 failed, with 15 warnings.

## Release Readiness

0.9.7 release mechanics should not start yet. The correct next step is a focused 0.9.7 functional/trust fix pass on Library Sync, Organize Files, auth notarized retests, duplicate-key runtime errors, stale cloud copy, and beta diagnostics.

1.0 requires larger architectural and QA work: split `HealthPanel`, split `LibraryPanel`, split or rewrite Sync/Organize around explicit operation contracts, decompose `src-tauri/src/lib.rs`, add a typed Tauri API layer, add controlled seeded data/E2E, install a beta-safe diagnostics bundle, and execute a native macOS product-design pass.
