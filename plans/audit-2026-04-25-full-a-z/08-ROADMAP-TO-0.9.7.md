# Roadmap To 0.9.7

## Blockers

1. Retest A1 wrong-account `cadence://` mismatch in notarized binary.
2. Retest 4.2 email/Apple/Google auth in notarized binary.
3. Runtime-validate Library Sync on non-destructive fixture/RC data. Source-level trust gaps are patched; remaining proof must cover RB → Serato writes, Serato → RB writes, bidirectional behavior, playlist sync on/off, partial failure, and done-state/Activity truth without touching a live DJ library.
4. Runtime-validate Organize Files on non-destructive fixture/RC data. Source-level trust gaps are patched; remaining proof must cover rekordbox-only, Serato-only, Both mode, source-specific pagination, conflict resolution, cancellation, partial failure, and done-state/Activity truth without touching a live DJ library.

## Should-Fix Before 0.9.7

1. Run a focused UX pass on beta-critical surfaces so the app no longer feels like a polished web dashboard: shell, first launch, Library, Sync, Organize, Health, Backups, Account.
2. Remove stale "cloud backup" copy from onboarding.
3. Remove or qualify "Cloud backups" in account deletion scope.
4. Align public/beta website backup copy with local-first + iCloud mirror canon.
5. Handle manual backup `count === 0` without marking success.
6. Strengthen local backup delete confirmation.
7. Add beta diagnostics export or local runtime error capture.
8. Add dev-only seeded/mock QA launch path for browser validation.
9. Gate dev analytics/version calls to reduce false console noise.

## Validation Commands To Re-run

- `git status --short`
- `npx tsc --noEmit`
- `npm test -- --run`
- `npm run build`
- `cargo check --lib`
- `cargo test --lib`
- `npm audit --audit-level=moderate`
- Targeted runtime: notarized auth, real 19k+ library launch, Library selection, Library Sync RB/SR/bidirectional, Organize RB-only/Serato-only/both, Backups, Health.

## Do Not Start Yet

- Version bump.
- Changelog.
- Tagging.
- Push.
- Release packaging beyond a validation-only notarized RC build.

## Patched During 0.9.7 Fix Pass

- Duplicate React row keys observed in the real Tauri runtime: patched by replacing visible-index/seed-only row keys with source-qualified normalized path keys plus stable load-seed collision suffix; verified with `npx tsc --noEmit`, `npm test -- --run`, and targeted grep.
- Library Sync source-level trust gaps: patched by replacing preview index keys with stable source/path keys, sending explicit direction-scoped track paths instead of an implicit empty track filter, making direction-scoped counts/copy consistent, and showing a needs-review Done state on partial errors; verified with `npx tsc --noEmit`, `npm test -- --run`, and targeted grep.
- Organize Files source-level trust gaps: patched by preserving per-source backend preview caches, requiring source-scoped pagination, using source-qualified row identity for React keys/selection/conflict resolutions, and sending source-specific conflict maps during apply; verified with `npx tsc --noEmit`, `npm test -- --run`, `cargo check --lib`, `cargo test --lib`, and targeted grep.
