# Functional / Trust Findings

## 0.9.7 Trust Issues

1. Notarized auth retests remain unverified.
   - Evidence: A1 and 4.2 remain known release-validation items.
   - Impact: Auth correctness is not proven in the distributed macOS path.
   - Action: notarized validation build; capture wrong-account mismatch and three-method auth.
   - Classification: 0.9.7 blocker.

2. Library Sync is not release-candidate functional yet.
   - Evidence: `src/panels/SyncPanel.tsx:161` executes with `file_paths: []`; `src/panels/SyncPanel.tsx:389-430` uses index keys for preview rows; no captured runtime proof of successful RB/SR sync exists in this audit.
   - Impact: Cross-library sync is a high-trust write operation. Without explicit affected items or a proven preview-session contract, the user cannot trust that the right tracks/playlists were changed.
   - Action: Either prove the backend safely derives all writes from a stable preview session id, or change the contract to pass source-qualified affected items; add fixture/E2E coverage for RB->Serato, Serato->RB, bidirectional, playlist sync on/off, partial failures, cancel, backup, and done-state truth.
   - Classification: 0.9.7 blocker.

3. Organize Files is not release-candidate functional yet.
   - Evidence: `src/panels/OrganizePanel.tsx:471` paginates without source; `src/panels/OrganizePanel.tsx:484-489` merges first pages from two source scans; `src/panels/OrganizePanel.tsx:543-577` applies both libraries by reusing a single-source backend cache and `track_id`-only conflict map.
   - Impact: File relocation is destructive. Source-blind pagination and source-agnostic conflict resolution can make preview/apply drift from user intent.
   - Action: Add source-scoped preview sessions, source-qualified row/conflict ids, runtime fixture proof for RB-only/Serato-only/both, and a clear backup/rollback/done story.
   - Classification: 0.9.7 blocker.

4. Real Tauri runtime duplicate-key errors.
   - Evidence: `npm run desktop` loaded 19,385 rekordbox tracks and emitted repeated React duplicate-key errors.
   - Impact: Row identity, selection, virtualization, and context actions can become untrustworthy.
   - Action: stable row keys based on normalized file path/source; regression test with merged RB/SR data.
   - Classification: 0.9.7 blocker.

5. Backup success can be reported when zero libraries are backed up.
   - Evidence: `create_manual_backup` can return `count: 0`; `BackupsPanel` marks completed unconditionally.
   - Impact: False positive backup completion.
   - Action: `count === 0` should be a no-op/needs-review state.
   - Classification: 0.9.7 should-fix.

6. Stale cloud copy remains.
   - Evidence: `Onboarding.tsx:932`, `AccountPanel.tsx:949`, website pricing/changelog copy.
   - Impact: Confusing data ownership and backup expectations.
   - Action: align all copy to local-first + iCloud mirror.
   - Classification: 0.9.7 should-fix.

7. Local backup delete confirmation is too light.
   - Evidence: inline confirm in Backups row.
   - Impact: Backup deletion is destructive; a quick inline confirm is below trust bar.
   - Action: use a stronger destructive modal.
   - Classification: 0.9.7 should-fix.

## 1.0 Trust Issues

1. Cross-ecosystem operations still need atomicity review.
   - Evidence: prior pre-release audit; `src/panels/SyncPanel.tsx`; `src/panels/OrganizePanel.tsx`; raw source still has many cross-library paths split across frontend and Rust.
   - Impact: RB success + SR fail can produce divergent libraries.
   - Action: unify cross-ecosystem writes in Rust commands with explicit partial-failure contracts.
   - Classification: 1.0 blocker.

2. Activity/Task Center is useful but not yet backed by a typed operation contract.
   - Evidence: terminal calls are scattered through panels.
   - Impact: Future flows can mark complete on partial failure.
   - Action: typed operation wrapper that requires terminal mapping.
   - Classification: 1.0 blocker.

3. No controlled seeded QA fixtures.
   - Evidence: fixture search found no DJ library fixtures.
   - Impact: Human QA cannot consistently reproduce health, backup, sync, export, and empty states.
   - Action: fixture datasets plus dev-only IPC fixture mode.
   - Classification: 0.9.7 should-fix for beta QA; 1.0 blocker for release.
