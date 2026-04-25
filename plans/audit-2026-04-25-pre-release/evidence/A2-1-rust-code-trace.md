# A2-1 — Rust Code-Trace Closure (HEAD `0c0bd18`)

Method: Explore subagent code-traced 11 Tauri commands at HEAD. Every claim cites file:line. PASS verdicts derive from snapshot-or-abort + atomicity + honest partial-success-shape + truthful cancel.

## Per-command verdicts

| # | Command | Snapshot/abort | Cancel | Progress | Atomicity | Verdict |
|---|---------|----------------|--------|----------|-----------|---------|
| 1 | `replace_audio_file` (`health_commands.rs:393-483`) | ✓ RB backup `:415` + Serato backup `:417`, fatal via `?` | n/a (single op) | none | RB transactional `:443-450`; Serato atomic rename `:803-806`; per-DB ok; no cross-rollback but separate counters in result | **PASS** |
| 2 | `create_manual_backup` (`lib.rs:3595-3637`, struct `:3587-3591`) | ✓ RB `:3604` + SR `:3621` fatal via `?`; iCloud mirrors non-fatal `:3606-3614` | n/a | none | independent backups; iCloud mirror failure → warning, not abort | **PASS** |
| 3 | `remove_rekordbox_track_refs` (`lib.rs:4732-4830`) | ✓ RB backup fatal `:4761-4763`; cadence snapshot non-fatal `:4765-4769` | n/a | none | RB-only; single transaction across 3 tables `:4808-4821` | **PASS** |
| 4 | `remove_serato_track_refs` (`lib.rs:3760-3870`) | ✓ Serato backup fatal `:3785-3787`; cadence snapshot non-fatal `:3789-3793` | n/a | none | Serato-only; per-file atomic rename `:3804-3805`, `:3842-3843` | **PASS** |
| 5 | `delete_backup` (`backup_commands.rs:115-131`) | n/a (delete IS the destructive op) | n/a | none | path validation enforces deletion under `~/Music/Cadence/Backups` `:120-125`; no escape | **PASS** |
| 6 | `batch_scan_missing_files` (`lib.rs:1569-1655`) | n/a (read-only) | no flag; 60s timeout `:1605, :1619-1620` | none | partial results returned on timeout | **PASS** |
| 7 | `cancel_consolidation` (`lib.rs:3280-3282`) + `consolidation_execute` (`lib.rs:5326+`) | ✓ Cadence snapshot fatal `:5357-5358`; Serato backup fatal `:5361-5362` | ✓ AtomicBool flipped at `:3281`; reset at `:5351`; closure passed to `execute_file_moves` `:5379-5383` | yes (organize-progress) | RB updates in transaction `:5405-5413` | **PASS** |
| 8 | `cancel_batch_analyze` (`lib.rs:3270-3271`) + `batch_analyze_tracks` (`lib.rs:4068+`) | n/a (analysis read-only) | ✓ AtomicBool flipped `:3271`; reset `:4068`; checked in loop `:4080-4082` | yes per-track | n/a | **PASS** |
| 9 | `batch_resolve_sync_conflicts_inner` (`health_commands.rs:80-202`) | ✓ Serato-handled inside `publish_tags_to_serato_inner`; RB backup fatal `:161-162` | n/a | none | Serato-first `:104-140`; **per-path gating for `target=both`** `:145-157` (RB write blocked if Serato failed for that path); RB transaction `:168-185`; honest counters `:196-201` | **PASS** |
| 10 | `cross_library_sync_execute` (`lib.rs:5685+`) | ✓ Serato `:5736` + RB `:5858` fatal | n/a | yes (sync-progress) | sequential SR-then-RB; **chunked RB transactions** `:5866-5922` (each chunk independent — partial-success across chunks is honest via separate counters but is NOT all-or-nothing); spawn_blocking `:5692` | **PASS-with-qualification** (chunked atomicity, honest in result shape) |
| 11 | `consolidation_execute` (`lib.rs:5326+`) | ✓ snapshots fatal | ✓ AtomicBool gating file moves; DB updates run regardless (cancelled flag set in result) | yes | RB updates in single transaction `:5405-5413`; per-source not cross-source | **PASS** |

## Critical drift findings vs prior audits

### DRIFT-1 — Phase 1A 1A.1.5 claim re-tested at HEAD: PASS (was deferred-as-FAIL)

**Prior claim (Phase 1A · master-status · this audit's `04-TRUST-FLOW-MAP.md` and `05-REWRITE-WATCHLIST.md` R-6):** "Batch conflict resolve NOT cross-ecosystem atomic — RB commits, then Serato writes per-file after. If Serato partially fails, libraries diverge."

**Re-traced at HEAD (`health_commands.rs:80-202`):** the function is **Serato-first, then RB** with **per-path gating** at lines 145-157. For `target=both` items, RB write is BLOCKED if Serato did not succeed for that file_path. RB writes happen inside a single transaction at lines 168-185 with explicit BEGIN / ROLLBACK / COMMIT.

**Implication for R-6:** the rewrite candidate as currently scoped is at minimum mis-described, possibly entirely refuted. Either:
- (a) The audit-04-21 claim was about an earlier state of the function and has already been fixed (likely; master-status drifts on numbers, this could be a similar drift).
- (b) The current Serato-first + per-path-gate IS the rewrite the audit asked for, and we already have it.
- (c) There is a still-unaudited path where atomicity breaks (e.g., RB transaction commits, then Serato per-crate writes happen after — still an issue depending on what `publish_tags_to_serato_inner` does internally).

**Action:** R-6 must be re-stated in `05-REWRITE-WATCHLIST.md` with the corrected understanding. Phase A2 sub-pass A2.4 should trace `publish_tags_to_serato_inner` to verify whether the post-RB Serato writes are file-atomic. If yes, R-6 may be downgrade-to-defer.

### DRIFT-2 — Phase A1 F-RF-2 claim re-tested at HEAD: REFUTED

**Prior claim (this audit, `04-TRUST-FLOW-MAP.md` F-RF-2):** "Quality Coach Replace backup-abort unverified."

**Re-traced at HEAD (`health_commands.rs:415-418`):** `replace_audio_file_inner` calls `backup_rekordbox(&home)?` AND `backup_serato(&home)?` BEFORE the destructive write. Both abort the function (via `?`) on failure. Snapshot-or-abort contract IS honored.

**Implication:** F-RF-2 is REFUTED. Quality Coach Replace's only remaining gap is the FRONTEND-side missing `addTask` (F-RF-1), not Rust backup-abort. Severity downgraded for the Rust-side concern, unchanged for frontend Activity-coverage concern.

### DRIFT-3 — F-RF-5 (Duplicates Remove) reframed

**Prior claim (this audit, F-RF-5):** "Duplicates Remove: no atomicity, no snapshot, RB success + SR fail = library split state."

**Re-traced at HEAD:** Each command independently honors snapshot-or-abort:
- `remove_rekordbox_track_refs` backs up RB before write.
- `remove_serato_track_refs` backs up Serato before write.
- Both are RB-only or SR-only operations; the Rust commands themselves are atomic per-ecosystem.

**The actual gap is FRONTEND-LEVEL, not Rust-level:** `HealthPanel.tsx:1050-1074::executeRemove` calls the two commands sequentially without:
- An umbrella `addTask` wrapping both (F-RF-3 gap).
- An atomicity guard at the JS layer (if RB succeeds and SR throws, frontend has RB-removed-only state with no compensating action).

**Implication:** R-7 (Duplicates Remove unification) is correctly classified as bounded rewrite — but the rewrite's job is to either (a) unify into a single Rust `remove_track_refs(target: "both")` command with internal atomic semantics, OR (b) keep the per-ecosystem commands but add JS-layer error compensation when one succeeds and the other fails. The Rust commands themselves are NOT broken; the FRONTEND ORCHESTRATION is.

## Summary

- **All 11 Rust commands PASS** the snapshot/abort + atomicity + honest-shape + truthful-cancel contract at HEAD.
- **Phase 1A 1A.1.5 claim is now uncertain** — needs `publish_tags_to_serato_inner` deep-trace before R-6 can be confirmed/downgraded.
- **F-RF-2 (Quality Coach backup-abort) is REFUTED** — Rust contract is honored.
- **F-RF-5 (Duplicates atomicity) reframed** — the gap is JS orchestration, not Rust correctness. Rewrite scope shifts accordingly.

## Recommendation

`05-REWRITE-WATCHLIST.md` R-6 (Sync Conflicts batch atomicity) requires Phase A2.4 evidence on `publish_tags_to_serato_inner` before classification holds. If `publish_tags_to_serato_inner` is per-file atomic AND error-honest, R-6 may be downgraded from "1.0 bounded rewrite" to "defer / monitor" (with Phase 1A re-verified). If not, R-6 stands.

R-7 (Duplicates Remove unification) classification stands; rewrite scope is JS orchestration + optional Rust unification.
