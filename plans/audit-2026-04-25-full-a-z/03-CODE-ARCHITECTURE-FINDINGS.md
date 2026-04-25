# Code / Architecture Findings

## Monoliths

| File | Current evidence | Finding | Classification |
|---|---:|---|---|
| `src/panels/HealthPanel.tsx` | 3,905 lines | Too many trust workflows in one file: scan, duplicates, missing files, missing tags, quality, sync conflicts, restore, modals, Activity routing. | 1.0 blocker / bounded rewrite candidate |
| `src/panels/LibraryPanel.tsx` | 3,555 lines | Core table, selection, deck, playlist actions, stats, context menus, destructive flows, and Activity routing are coupled. | 1.0 blocker / bounded rewrite candidate |
| `src/AppShell.tsx` | 2,419 lines | Orchestrator role is plausible, but it also owns nav, task launch, playlists, hero state, health count reconciliation, dev tour, smoke tests, and content routing. | 1.0 should-fix / bounded rewrite candidate |
| `src/panels/OrganizePanel.tsx` | 1,127 lines | High-trust file movement flow is coupled to preview cache management, source merging, conflict resolution, selection, virtualization, and apply orchestration. Both-library mode is structurally risky. | 0.9.7 blocker / bounded rewrite candidate |
| `src/panels/SyncPanel.tsx` | 639 lines | Cross-library write workflow keeps preview, execution, Activity state, error handling, and row rendering together; execute contract does not prove selected affected files. | 0.9.7 blocker / bounded rewrite candidate if backend contract is implicit |
| `src-tauri/src/lib.rs` | 6,953 lines | Command registration, setup, and business logic remain mixed across many domains despite `core/*` modules. | 1.0 blocker / bounded rewrite candidate |

## Repeated Primitives

1. Selection logic remains fragmented.
   - Evidence: `src/lib/selection.ts` exists, but Library has its own selection model; runtime duplicate-key issue increases selection risk.
   - Action: One `useSelectionModel` hook with visible/filter-aware selection, shift anchor, cmd+a, and stable ids.
   - Classification: 1.0 blocker.

2. Destructive confirmation primitives are inconsistently used.
   - Evidence: `DangerConfirmModal` exists; Backups and Library still have bespoke destructive confirms.
   - Action: Migrate backup delete, library remove/trash, cross-reference warnings, and account delete to one primitive family.
   - Classification: 1.0 should-fix; backup delete is 0.9.7 should-fix.

3. Tauri IPC is scattered.
   - Evidence: raw `invoke(...)` calls across panels and auth; no typed API boundary.
   - Action: `src/lib/tauriApi/*` typed facade with runtime result validation for high-trust commands.
   - Classification: 1.0 blocker.

4. Active `health-next` naming is misleading.
   - Evidence: `src/AppShell.tsx:12` imports `./health-next/LibraryHealth`; active route at `src/AppShell.tsx:1971`.
   - Action: Rename/move into the Health module split.
   - Classification: 1.0 blocker.

5. Dead primitives remain.
   - Evidence: `JobQueuePopover.tsx`, `ScanProgressPill.tsx` have no consumers.
   - Action: Delete or wire into Activity; do not leave false architecture signals.
   - Classification: delete/remove candidate.

6. Organize both-library identity is source-unsafe.
   - Evidence: `src/panels/OrganizePanel.tsx:471`, `src/panels/OrganizePanel.tsx:543-577`.
   - Action: Introduce source-qualified preview sessions and row ids: `{ source, track_id, file_path }`, with source-aware pagination and source-aware conflict resolution.
   - Classification: 0.9.7 blocker.

7. Sync execution contract is too implicit.
   - Evidence: `src/panels/SyncPanel.tsx:161` sends `file_paths: []`; `src/panels/SyncPanel.tsx:389-430` uses index keys for preview rows.
   - Action: Make affected items explicit in the command contract or prove backend derives all intended writes from a stable preview session id; use stable source-qualified row keys.
   - Classification: 0.9.7 blocker.

## Hardcoded Debt

Measured at current HEAD:

- 975 hardcoded `font-size: Npx`.
- 716 hex colors.
- 62 sub-12px font sizes.
- 525 `style={{...}}` inline props.

This is not a 0.9.7 code blocker, but it is a 1.0 design-system blocker.

## Recommended Architecture Plan

1. Fix or prove Library Sync and Organize Files before any release mechanics.
2. Patch remaining 0.9.7 trust/copy/runtime blockers.
3. Split `LibraryPanel` around stable row identity and selection.
4. Split `HealthPanel` by workflow.
5. Split Sync/Organize into explicit preview-session, selection, execution, and done-state modules.
6. Introduce typed Tauri API facade.
7. Decompose `src-tauri/src/lib.rs` into domain command modules.
8. Run token/icon/destructive-confirm sweeps after the splits, not before.
