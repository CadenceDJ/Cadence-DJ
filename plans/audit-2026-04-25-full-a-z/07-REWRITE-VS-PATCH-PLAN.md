# Rewrite vs Patch Plan

## Patch Before 0.9.7

1. Fix or prove Library Sync.
   - Why patch may be insufficient: `src/panels/SyncPanel.tsx:161` executes with `file_paths: []`, so the user-selected/previewed intent is not visible at the frontend command boundary.
   - Minimum acceptable 0.9.7 result: deterministic fixture/E2E proof for RB->Serato, Serato->RB, bidirectional, playlist sync, partial failure, cancel, backup, Activity, and done state. If proof requires changing command shape, do the bounded contract rewrite.
   - Classification: 0.9.7 blocker.

2. Rewrite or source-scope Organize Files.
   - Why patching is likely insufficient: both-library mode depends on a single backend preview cache, source-blind pagination, and `track_id`-only conflict keys.
   - Minimum acceptable 0.9.7 result: source-scoped preview session ids, source-qualified row/conflict ids, and runtime proof for RB-only, Serato-only, both, conflicts, cancel, and backup/done-state truth.
   - Classification: 0.9.7 blocker / bounded rewrite candidate.

3. Fix duplicate React row keys.
   - Why patch: narrow defect with real runtime evidence.
   - Classification: 0.9.7 blocker.

4. Remove stale cloud copy in onboarding/account/website beta-facing pages.
   - Why patch: C-13 canon is decided; copy must match.
   - Classification: 0.9.7 should-fix.

5. Handle `create_manual_backup` count 0 truthfully.
   - Why patch: small UI/Task Center state correction.
   - Classification: 0.9.7 should-fix.

6. Add beta diagnostics export or at least local runtime error capture.
   - Why patch: beta support risk is immediate.
   - Classification: 0.9.7 should-fix.

7. Add dev-only seeded/mock QA harness.
   - Why patch: enables reliable validation without touching real libraries.
   - Classification: 0.9.7 should-fix.

## Bounded Rewrites Before 1.0

1. Split `LibraryPanel`.
   - Why patching is insufficient: runtime row-key defect, selection, playlist, deck, and destructive flows are coupled in 3,555 lines.

2. Split `HealthPanel`.
   - Why patching is insufficient: 3,905 lines and many trust workflows in one file.

3. Decompose `src-tauri/src/lib.rs`.
   - Why patching is insufficient: 6,953 lines with too many command domains.

4. Typed Tauri API facade.
   - Why patching is insufficient: raw `invoke` calls cannot enforce result semantics or terminal mapping.

5. Design-system/token/icon sweep.
   - Why patching is insufficient: hundreds of hardcoded values and mixed icon systems require systematic replacement.

6. Performance/code-splitting pass.
   - Why patching is insufficient: large bundle is an architectural loading issue, not a one-line fix.

7. Full native UX/product-design pass.
   - Why patching is insufficient: the gap is systemic across hierarchy, icons, chips, buttons, first-run, banners, and high-trust workflow structure; isolated CSS polish will not make the product Apple-caliber.

## Delete / Remove

- Delete or wire `JobQueuePopover.tsx`.
- Delete or wire `ScanProgressPill.tsx`.
- Remove or feature-flag desktop cloud upload commands if cloud remains deferred.

## Needs Product Decision

- Whether light theme is a 1.0 feature or should be hidden.
- Whether Cadence-hosted cloud backup returns in 1.1, and under which plan/privacy model.
- Whether first-launch should be cinematic/personalized or stay minimal.
