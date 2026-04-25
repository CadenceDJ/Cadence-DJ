# A2-3 — Activity / Task Center Coverage Audit (HEAD `0c0bd18`)

Method: Explore subagent mapped 27 long-running / heavy / IPC-intensive workflows against the 7-question contract (addTask · background · progress · terminal · cancel · responsive · noise).

## Headline answer

**Are Activity Center fixes done? NO. Coverage is incomplete.**

- 13 workflows PASS the contract.
- 5 PASS-with-caveat (functionally honest, polish-grade gaps).
- **7 FAIL-noaddTask** — destructive or long-running workflows that show ZERO Activity row to the user.
- 2 UNKNOWN (code not located in expected handler positions).

The FAILs are not edge cases. They include the Duplicates scan, the Missing Files scan, the Quality Coach Replace, and the Backups Cleanup — every one of these is a destructive or long-running operation a user would absolutely expect to see in Activity.

## Confirmed FAIL-noaddTask (0.9.7 blockers)

| # | Workflow | Handler file:line | Severity |
|---|----------|-------------------|----------|
| ~~F-1~~ | ~~**Duplicate scan (`detect_duplicates`)**~~ | ~~`HealthPanel.tsx:2755` (auto-triggered on nav to health-duplicates)~~ | **CORRECTION 2026-04-25 — REFUTED. Already Activity-routed at HEAD: `addTask("dup-scan", ...)` at `HealthPanel.tsx:2772`; terminal mapping at `:2797-2803`; auto-trigger useEffect at `:2810-2814` calls the wrapped `startDupScan`. The original `:2755` citation was a misread of the Serato-restore `markFailed` handler.** |
| ~~F-2~~ | ~~**Missing Files scan (`batch_scan_missing_files`)**~~ | ~~`HealthPanel.tsx:1758`~~ | **CORRECTION 2026-04-25 — REFUTED. Already Activity-routed at HEAD: `addTask("missing-scan", ...)` at `HealthPanel.tsx:1772`; full terminal mapping at `:1786, :1789`. The `:1758` citation was the visual section-header `<div>` line, not the IPC invoke (which is at `:1778`).** |
| ~~F-3~~ | ~~**Missing Files relocate (`batch_relocate_tracks`)**~~ | ~~`HealthPanel.tsx:576`~~ | **CORRECTION 2026-04-25 — REFUTED. Already Activity-routed at HEAD: `addTask("relocate", ...)` at `HealthPanel.tsx:572`; terminal mapping at `:600-604`. Single-track paths `handleScanRelocate` (`:776-789`) and `handleRelocateTrack` (`:842-857`) also fully wrapped. The `:576` citation was the IPC line; the addTask wrap is 4 lines earlier.** |
| ~~F-4~~ | ~~**Missing Files trash refs (`remove_*_track_refs`, `trash_audio_files`)**~~ | ~~`HealthPanel.tsx:2927/2939/2951`~~ | **CORRECTION 2026-04-25 — REFUTED. Audit conflated two separate flows: (a) Missing Files Remove Dead routes button click `:1798/1841/2281` → `pendingBatchAction` → `BatchConfirmModal:2586` → `handleBatchRemove("both"):2593` → wrapped at `:432` with `addTask("bulk-remove", ...)` + terminal mapping at `:484-497`. Uses `remove_*_track_refs` only (`:441, :445`); does NOT call `trash_audio_files`. (b) The cited `:2927+` lines are inside `applyBucket` dup-clean handler — wrapped under TaskType `"dup-clean"` at `:2928`. Both flows already Activity-routed.** |
| F-5 | **Quality Coach Replace (`replace_audio_file`)** | `HealthPanel.tsx:912` | T1 — destructive file overwrite (Rust DOES backup per A2-1; FRONTEND lies about visibility) |
| F-6 | **Backups Cleanup (`delete_backup` loop)** | `BackupsPanel.tsx:492` | T1 — multi-delete, swallowed per-item failures, no Activity |
| F-7 | **Library Batch Edit (`batch_write_tags`)** | `LibraryPanel.tsx` (location unknown — needs A2.4 location) | UNKNOWN — verify |

All 7 are inside HealthPanel + BackupsPanel + LibraryPanel — the same three monoliths flagged for split (R-1 / R-2). **The patch (add `addTask` wrapping) is bounded — 2-4 hours per finding, 1 day total — and unblocks 0.9.7.** It does NOT replace the rewrite need.

## PASS-with-caveat (acceptable for 0.9.7; consider for 1.0)

1. **Duplicate clean (applyDupActions)** — HealthPanel.tsx:2994. No per-item progress; Activity row jumps 0 → 100% at end. Honest about outcome.
2. **Export to USB** — ExportPanel.tsx:127. Progress via manual updateTask detail (not event-driven). Functionally correct.
3. **Library Remove refs / Trash** — LibraryPanel.tsx:2075. No per-item progress; honest final outcome.
4. **F-2 per-row enrich (`applyEnrichmentActivity`)** — enrichment.ts:300. Creates nested Activity rows (parent + N children). Could fragment attention at 100+ tracks.
5. **Cold-start preloadAll** — App.tsx:278. Background preload, not user-facing Activity. Correctly non-blocking.

## PASS (13 workflows)

Library Analyze (statusbar) · Sync execute · Sync Conflicts safe gap-fill · Sync Conflicts source-write batch · Health scan (`analyze_libraries`) · F-2 Apply N safe matches · Organize/consolidate · Backups create_manual_backup · Backups Restore · Stores Publish · Library Remove refs · AppShell auto-scan-on-launch · BatchEnrichUI aggregate enrichment.

All PASS workflows correctly:
- Wrap in `addTask` before invoke.
- Use spawn_blocking on Rust side.
- Emit progress events OR use updateTask detail honestly.
- Apply terminal mapping with branches.
- Either support cancel truthfully or omit cancel UI honestly.
- Dismiss modals on dispatch (not on await-return).
- Surface single Activity row per logical workflow.

## Cross-reference with prior audit

| Prior finding | A2-3 verdict | Notes |
|---------------|--------------|-------|
| F-RF-1 (Quality Coach Replace no addTask) | **CONFIRMED** F-5 | Patch path: wrap line 912 |
| F-RF-3..5 (Duplicates Remove no addTask + atomicity) | **CONFIRMED** F-4 | A2-1 reframed atomicity to JS-orchestration concern; addTask is the 0.9.7 blocker |
| F-RF-6 (Missing Files scan no addTask) | **CONFIRMED** F-2 | Patch path: wrap line 1758 |
| F-RF-7..8 (Backups Cleanup) | **CONFIRMED** F-6 | Patch path: wrap line 492 loop |
| F-RF-12 (Organize "Both" partial cancel) | NOT in this pass | A2.3 looked at coverage, not flow correctness; F-RF-12 still stands |
| ~~**NEW:** Duplicate scan no addTask~~ | **REFUTED 2026-04-25** F-1 | Re-verification at HEAD shows `addTask` already in place at `HealthPanel.tsx:2772`; original A2-3 line citation was a misread |
| **NEW:** Missing Files relocate no addTask | **DISCOVERED** F-3 | NOT in prior audit |
| **NEW:** Missing Files trash refs no addTask | **DISCOVERED** F-4 | NOT in prior audit |
| **NEW:** Library Batch Edit unknown | **UNCERTAIN** F-7 | Code not located; Phase A2.4 to find/verify |

## Implication for R-1 (HealthPanel split)

Of the 7 FAIL-noaddTask findings, **5 live in HealthPanel** (F-1 through F-5). Phase C will patch each in place (because R-1 split is Phase D), but every one of those patches adds another concern to a 3,880-line file with 12 existing concerns. **The structural argument for R-1 strengthens: each 0.9.7 patch makes the eventual split harder.**

Recommended C-phase discipline: each addTask wrap is added with the explicit intent that R-1 splits the surrounding handler in D. Patch comments should note this so the split phase can lift cleanly.

## Patch sizing

| Workflow | Patch effort |
|----------|--------------|
| ~~Duplicate scan (F-1)~~ | **0 min — already wrapped at `HealthPanel.tsx:2772` (REFUTED 2026-04-25)** |
| Missing Files scan (F-2) | 30 min — same pattern |
| Missing Files relocate (F-3) | 45 min — needs aggregation across batch |
| Missing Files trash refs (F-4) | 1 hour — single Activity row across remove + trash IPC pair |
| Quality Coach Replace (F-5) | 30 min — wrap confirmReplaceTrack |
| Backups Cleanup (F-6) | 45 min — wrap delete loop with progress detail per item |
| Library Batch Edit (F-7) | unknown — need to locate first |

**Total Phase C addTask sweep: ~5 hours (~1 day with verification).** Smallest 0.9.7 work in the audit.

## Final answer

**Activity Center fixes are not done.** 7 FAIL-noaddTask + 5 PASS-with-caveat + 2 UNKNOWN out of 27 workflows = ~52% complete on PASS-only criteria; ~67% on PASS+caveat. The remaining patches are bounded (~1 day) but cannot be deferred without conceding the trust contract on destructive operations.

After the 7 patches, Activity coverage is COMPLETE for 0.9.7. The 5 PASS-with-caveat items become 1.0 polish work (per-item progress, child-row consolidation, event-driven progress). The cancel-primitive coverage (cancel UI on long-running flows beyond `consolidation_execute` + `batch_analyze_tracks`) remains a 1.0 expansion target — Sync, Health scan, Export, Backups create/restore, Stores publish, batch_resolve_sync_conflicts, batch_relocate_tracks all lack cancel UI today (honest absence per Phase 1A 1A.1.3, but a DJ-grade product would expand coverage).
