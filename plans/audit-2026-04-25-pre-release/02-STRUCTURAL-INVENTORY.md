# 02 — Structural Inventory (HEAD `0c0bd18`)

Measured at HEAD; nothing forwarded from master-status.

## Largest files (frontend)

| Lines | File | Notes |
|-------|------|-------|
| 4,423 | `src/panels/HealthPanel.css` | One stylesheet; 243 hardcoded font-sizes, 134 hex hardcodes (see 03) |
| 3,880 | `src/panels/HealthPanel.tsx` | **+51% since 04-21 audit.** 12 distinct concerns. 49 `markX` calls. 43 `invoke<>` callsites. |
| 3,536 | `src/panels/LibraryPanel.tsx` | +8% since audit. 12+ concerns. 19 invoke<>. 21 markX. Custom `lp-dialog-overlay` instead of DangerConfirmModal at 2959 + 3402. |
| 2,419 | `src/AppShell.tsx` | +13% since audit. 8 concerns (borderline; orchestrator role accepted). 36 invoke<>. |
| 1,500 | `src/panels/LibraryPanel.css` | 87 font-sizes, 31 hex |
| 1,472 | `src/AppShell.css` | 79 font-sizes, 47 hex, 18 sub-12px (highest sub-12px concentration); also where the design tokens ARE defined (lines 22-100+) |
| 1,288 | `src/panels/StoresPanel.tsx` | 3 concerns; well-scoped despite size |
| 1,109 | `src/panels/OrganizePanel.tsx` | 5 concerns; at threshold |
| 1,020 | `src/Onboarding.tsx` | 4 concerns; well-scoped. 77 hex hardcodes (top-3 violator) |
| 1,005 | `src/panels/AccountPanel.tsx` | 26 useState hooks (highest in repo); concern count uncertain — needs deeper inspection |
| 985 | `src/panels/StoresPanel.css` | |
| 818 | `src/health-next/LibraryHealth.css` | **DEAD CODE — never imported. See pattern 10.** |
| 793 | `src/panels/BackupsPanel.tsx` | Imports `cloudBackup.ts` (R2 client) at line 15 |
| 790 | `src/components/BatchEnrichUI.tsx` | 6 markX |
| 650 | `src/components/HealthModals.tsx` | |

**Files >1,000 lines (TS/TSX/Rust):** 9
- `src-tauri/src/lib.rs` (6,728)
- `src/panels/HealthPanel.tsx` (3,880)
- `src/panels/LibraryPanel.tsx` (3,536)
- `src/AppShell.tsx` (2,419)
- `src-tauri/src/core/anlz.rs` (1,407)
- `src/panels/StoresPanel.tsx` (1,288)
- `src/panels/OrganizePanel.tsx` (1,109)
- `src/Onboarding.tsx` (1,020)
- `src/panels/AccountPanel.tsx` (1,005)

**Files >1,200 lines:** 6 (top of list above).

## Largest files (Rust)

| Lines | File | Notes |
|-------|------|-------|
| 6,728 | `src-tauri/src/lib.rs` | **17 distinct command domains** in one file (see below). Tauri dispatcher pattern arguable but business logic also lives here. |
| 1,407 | `src-tauri/src/core/anlz.rs` | rekordbox ANLZ format parser; single concern but huge |
| 907 | `src-tauri/src/core/enrichment.rs` | |
| 797 | `src-tauri/src/core/health_commands.rs` | Sync conflicts + duplicates + missing files commands. `batch_resolve_sync_conflicts_inner` lives here. |
| 703 | `src-tauri/src/core/utils.rs` | |
| 545 | `src-tauri/src/core/tag_commands.rs` | |
| 478 | `src-tauri/src/core/serato.rs` | |
| 458 | `src-tauri/src/core/consolidation_commands.rs` | |
| 404 | `src-tauri/src/core/sync_commands.rs` | `cross_library_sync_execute` + `resolve_sync_conflict_inner` (single-row atomicity contract holds at lines 174-218). |
| 348 | `src-tauri/src/core/backup.rs` | iCloud mirror functions added at lines 128-298 (verified). |

`lib.rs` command-domain breakdown (verified by `#[tauri::command]` enumeration via subagent): 17 distinct domains — config/entitlements, library analysis, duplicates, sync/conflicts, relocation, enrichment, beatport, playlists, smart playlists, tags/metadata, backup/restore, audio/waveform, keychain, window/UI, file I/O, misc, OAuth callback. Most domains have a sibling `core/*_commands.rs` file but the dispatcher / glue / business-logic is inconsistent — some commands fully delegate, others contain logic inline.

## Concern-count per monolith (rewrite-trigger threshold = 5)

| File | useState | useEffect | useCallback | Distinct concerns | Verdict |
|------|----------|-----------|-------------|-------------------|---------|
| `src/panels/HealthPanel.tsx` | 25 | 10 | 40 | **12** | REWRITE TRIGGER |
| `src/panels/LibraryPanel.tsx` | 20 | 20 | 32 | **12+** | REWRITE TRIGGER |
| `src-tauri/src/lib.rs` | n/a | n/a | n/a | **17 domains** | REWRITE TRIGGER |
| `src/AppShell.tsx` | 13 | 28 | 16 | 8 | BORDERLINE (orchestrator) |
| `src/panels/AccountPanel.tsx` | 26 | 1 | 4 | 3-5 (high useState count = hidden complexity) | WATCH |
| `src/panels/OrganizePanel.tsx` | 8 | 5 | 4 | 5 | OK at threshold |
| `src/Onboarding.tsx` | 7 | 4 | 0 | 4 | OK |
| `src/panels/StoresPanel.tsx` | 10 | 5 | 0 | 3 | OK |

**HealthPanel concern enumeration (verbatim from subagent):**
1. Scan orchestration (`scanning`, `handleBatchAnalyze`, `handleCancelAnalyze`, `dupTotalScanned`)
2. Missing files drill (`loading`, `search`, `sortAsc`, `selectedPaths`, `handleScanForFile`, `executeRelocate`, `handleScanRelocate`)
3. Duplicate detection & cleanup (`dupPhase`, `dupApply`, `applyDupActions`, `applyBucket`, `selectedClusters`)
4. Conflict resolution (`activeView`, `handleBatchResolveConflicts`, `handleResolveConflict`, `batchResolving`)
5. Batch removal (`handleBatchRemove`, `batchRemoving`, `pendingBatchAction`, `executeRemove`)
6. Quality threshold tuning (`qualityThreshold`, `top5Only`, `handleThresholdChange`)
7. Health card drilling (`drilledView`, `selectedPaths`, `handleRemoveTrack`, `handleEnrichTrack`)
8. Auto-cleanup consent flow (`showAutoClean`, `autoCleanMode`, `autoCleanConsent`, `handleApplySafeMatches`)
9. Walkthrough modal (`walkthroughStarting`, `selectedTracks`, `handleWalkthrough`)
10. Restore/undo (`lastApply`, `restoring`, `restoreResult`, `doRestore`, `handleRestoreTrash`)
11. Modal dialogs (`showFlagged`, `replaceApplying`, `confirmModal`, `setConfirmModal`, `showRestoreModal`)
12. UI state (`scrollTop`, `listHeight`, `drilledView`, `userPickedSort`, `bucketView`)

Any structural change in this file now risks unintended interaction across these 12 concern groups.

## Primitive-duplication scan results

| Pattern | Primitive file(s) | Adoption status | Verdict |
|---------|-------------------|-----------------|---------|
| **Selection / shift-anchor / cmd+a** | `src/components/SelectAllControl.tsx`, `src/lib/selection.ts` (`pruneSelectionToVisible`) | LibraryPanel.tsx:1693-1713 rolls own with manual scrollTop math; PrepPanel.tsx:136 rolls own; OrganizePanel.tsx:828 + HealthPanel.tsx:1600 consume primitive | REWRITE TRIGGER (incomplete adoption) |
| **DangerConfirmModal** | `src/components/DangerConfirmModal.tsx` | **1 caller** (`BackupsCleanupModal.tsx`). LibraryPanel.tsx:2959 + 3402 use custom `lp-dialog-overlay`. HealthModals callers UNVERIFIED. Master-status "rule-of-five reached" claim is FALSE. | REWRITE TRIGGER (broken claim; LibraryPanel migration required) |
| **Source chip** | `src/foundation.css:99-161` (`.chip-source` w/ `data-source=` attr; light theme variants) | Multiple consumers per grep; full callsite audit not yet completed | UNVERIFIED — Phase A2 work |
| **Virtualized table** | None extracted | LibraryPanel.tsx:903 + 1459-1471 (OVERSCAN=8); OrganizePanel.tsx:170 (OVERSCAN=5); HealthDrillComponents.tsx:49+126 (custom abstraction); inconsistent OVERSCAN tuning | REWRITE TRIGGER (extract `useVirtualizedList()`) |
| **Hero / Done state** | None | SyncPanel:521, OrganizePanel:995, ExportPanel:235, HealthPanel:3529 + 3600, BackupsPanel: ?. Each rolls own with panel-prefixed CSS classes. Semantically distinct. | NO rewrite trigger (intentional separation) |
| **Activity / Task terminal** | `src/lib/TaskCenterContext.tsx`, `src/lib/useTaskCenter.ts` | HealthPanel: 49 calls; LibraryPanel: 21; BackupsPanel: 11; Organize: 7; BatchEnrichUI: 6; SyncPanel: 3; ExportPanel: 3; AppShell: 3; StoresPanel: 2; lib/enrichment: 3 | NO rewrite of primitive (well-adopted); HealthPanel call density (49 in one file) IS a HealthPanel-split signal |
| **ActivityRunningBanner** | `src/components/ActivityRunningBanner.tsx` (32 lines) | Adopted in: SyncPanel, ExportPanel, HealthPanel (3 sites: scan + walkthrough + restore), OrganizePanel, BackupsPanel?, BatchEnrichUI?. Missing: LibraryPanel, PrepPanel, StoresPanel | Minor coverage gap; no rewrite |
| **Color tokens (`--accent-*`)** | `src/AppShell.css:22-100+` (full token set defined) | 23 brand-color hex hardcodes that should consume tokens. Tokens DEFINED but consumption incomplete. | REWRITE TRIGGER (regex sweep + adoption) |
| **Typography tokens (`--text-xs/sm/base/...`)** | `src/AppShell.css:71-79` | 975 hardcoded font-sizes; 62 sub-12px. Token set defined but consumption near-zero. | REWRITE TRIGGER |
| **`src/health-next/`** | `LibraryHealth.tsx` 368 lines + `LibraryHealth.css` 818 lines | **NOT IMPORTED ANYWHERE.** Stale rewrite from 2026-04-06. Duplicates `RESULT_CARDS` shape and `hexToRgb` helper. | DELETE (dead code) |
| **`JobQueuePopover` / `ScanProgressPill`** | `src/components/JobQueuePopover.tsx` (178), `src/components/ScanProgressPill.tsx` (108) | Zero JSX consumers. | DELETE (dead code) |

## Raw `invoke<>` callsite census

160 total across 14 files. Top consumers:

| Count | File |
|-------|------|
| 43 | `src/panels/HealthPanel.tsx` |
| 36 | `src/AppShell.tsx` |
| 19 | `src/panels/LibraryPanel.tsx` |
| 11 | `src/panels/OrganizePanel.tsx` |
| 7 | `src/panels/StoresPanel.tsx` |
| 7 | `src/lib/enrichment.ts` |
| 6 | `src/panels/BackupsPanel.tsx` |
| 6 | `src/App.tsx` |
| 5 | `src/panels/SettingsPanel.tsx` |
| 4 | `src/panels/PrepPanel.tsx` |
| 4 | `src/panels/ExportPanel.tsx` |
| 2 | `src/panels/SyncPanel.tsx` |
| 2 | `src/auth/entitlements.ts` |
| 2 | `src/auth/authClient.ts` |
| 1 | `src/TrayApp.tsx` |

160 callsites with **zero compile-time contract enforcement**. Architecture Proposal 1 (typed Tauri API layer) is now 2.4× more leveraged than when it was first proposed.

## `markX` terminal-call census

49 in HealthPanel · 21 in LibraryPanel · 11 in BackupsPanel · 7 in Organize · 6 in BatchEnrichUI · 3 each in Sync/Export/AppShell/lib/enrichment · 2 in Stores. Total ~109. **HealthPanel = 45% of the entire repo's terminal-mapping calls in one file.**

## Concern verdict (rewrite vs patch decision input)

- **Bounded rewrite required:** HealthPanel (split), LibraryPanel (split), `lib.rs` (decompose by domain — most `core/*_commands.rs` files exist but lib.rs still hosts inline glue + dispatch + business)
- **Selective rewrite:** Selection primitive consolidation; Virtualized-list extraction; DangerConfirmModal full migration; Token adoption (color + type)
- **Patch:** Color hardcodes (regex), DangerConfirmModal LibraryPanel migration (2 callsites), banner coverage gaps
- **Delete:** `src/health-next/`, `JobQueuePopover.tsx`, `ScanProgressPill.tsx`
- **Watch (don't act yet):** AppShell concern count, AccountPanel useState-count anomaly

See `05-REWRITE-WATCHLIST.md` for the full classification + sizing.
