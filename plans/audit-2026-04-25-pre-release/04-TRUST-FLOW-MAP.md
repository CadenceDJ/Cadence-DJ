# 04 — Trust Flow Map (HEAD `0c0bd18`)

12 trust-sensitive flows code-traced fresh at HEAD. Source: subagent code-trace pass + direct line-anchored verification.

Phase 1A/1B audited 8 of these flows. **6 flows surfaced new RED FLAGS not covered by Phase 1A/1B.**

---

## Flow contracts at HEAD

| # | Flow | Handler | addTask | Preview | markCompleted | markNeedsReview | markFailed | markCancelled | Backup-abort | Atomicity | Issues |
|---|------|---------|---------|---------|---------------|-----------------|------------|----------------|---------------|------------|---------|
| 1 | **Sync execute** (`cross_library_sync_execute`) | SyncPanel.tsx:144-213 | ✓ :149 | ✓ modal :600-636 | :194 if errorCount===0 | :185-190 if errors>0 | :209 catch | absent (honest) | ✓ in `core/sync_commands.rs:176` | ✓ single-row "both" RB-then-SR atomic | 0 |
| 2 | **Sync Conflicts safe gap-fill** (`handleApplySafeGapFills`) | HealthPanel.tsx:1236-1305 | ✓ :1248 | ✓ filter :1240 | :1273 if errors===0 | :1269-1274 if errors>0 | :1289 | absent | helper guard `buildGapFillItems` | RB+SR via batch IPC | 0 |
| 3 | **Sync Conflicts source-write batch** (`handleBatchResolveConflicts`) | HealthPanel.tsx:636-737 | ✓ :660 | ✓ helper :647 (skips empty) | :699 if resolved>0 && errors===0 | :704-709 + skippedTracks branch demotes to needs-review | :731 | absent | helper guard `buildSourceWriteItems` (54e3066) | **batch path NOT cross-ecosystem atomic** (1A.1.5) | 1 (atomicity gap, audit-named, deferred) |
| 4 | **F-2 Apply N safe matches** (`handleApplySafeMatches`) | HealthPanel.tsx:282-365 | ✓ :296 | filter+gate :283-291 | via per-iter `applyEnrichmentActivity` callback | via callback aggregate | via callback | absent | per-iter; unverified at handler | per-track | 1 (1A.3.7 handler-side entitlement defense-in-depth missing — UpgradeGate is sole defense) |
| 5 | **Quality Coach Replace** (`confirmReplaceTrack`) | HealthPanel.tsx:887-975 | **MISSING** at handler level | ✓ modal `replaceCandidate`:897 | absent at handler | absent at handler | absent at handler | absent | unverified | single-file replace | **2** — no addTask wrapping `replace_audio_file` invoke at line 925; user sees no Activity row for destructive replacement; backup-abort unverified |
| 6 | **Duplicates Remove** (`executeRemove`) | HealthPanel.tsx:1029-1074 | **MISSING** | ✓ context menu | absent | absent | absent | absent | **NO snapshot** before removes | RB then SR sequential at lines 1055-1058; **no atomicity guard** | **4** — no addTask, no Activity terminal, no snapshot, RB-success+SR-fail = library split state |
| 7 | **Missing Files relocate / scan** (`handleRelocateTrack` + `handleScanForFile`) | HealthPanel.tsx:842-871 + 1075-1190 | ✓ :847 (relocate) / **MISSING** (scan) | ✓ file pick (relocate); none (scan) | :855 (relocate) / **MISSING** (scan) | :854 (relocate) / **MISSING** (scan) | :862 (relocate) / **MISSING** (scan) | absent | no snapshot cited | single-library | **2** — scan_missing_files_advanced has no addTask, no Activity terminal |
| 8 | **Organize/consolidate** (`handleOrganize`) | OrganizePanel.tsx:526-628 | ✓ :532 | ✓ modal :523 | :591 if !cancelled && errorCount===0 | :584-589 if errorCount>0 | :625 catch | :579 with `Moved N of M` (truthful, post-await) | ✓ Rust returns backup_path | RB+SR sequential; no inter-source atomicity | 1 (1B.1.5: "Both" cancel during RB doesn't stop SR — known) |
| 9 | **Backups create_manual_backup** | BackupsPanel.tsx:524-545 | ✓ :526 | gate :525 | :535 success | **MISSING** partial-fail branch | :540 catch | absent | ✓ Rust creates snapshot internally | single-op | 1 (no partial-fail branch — but Rust `create_manual_backup` returns success/error binary, so the gap is contract-wise possibly OK; verify Rust signature) |
| 10 | **Backups Cleanup** (`handleCleanup`) | BackupsPanel.tsx:492-505 | **MISSING** | ✓ modal `BackupsCleanupModal`:783 (uses DangerConfirmModal primitive) | absent | absent | absent | absent | n/a (deletes are the destructive op; no snapshot) | per-item delete loop with try/catch swallow | **3** — no addTask, no Activity, individual delete failures silently caught at line 499; user gets only post-hoc summary toast |
| 11 | **Export to USB** (`handleExport`, post-0c0bd18 fix) | ExportPanel.tsx:127-212 | ✓ :152 | ✓ destination + playlist gates :114-143 | :186 if errors===0 | :199-204 if errors>0 (the 0c0bd18 fix) | :209 catch | absent | n/a (additive; no local-state write) | n/a | 0 (the FIX is verified) |
| 12 | **Account / Auth provider link** (`linkProvider` + `handleDeepLink`) | authClient.ts:493-529 | n/a (auth client) | guards :258-261 + :323-326 mismatch intercept | resolve :518 | reject :519 | reject (timeout) :525 | mismatch guard rejects **before** state mutation (truthful) | n/a (OAuth, no file write) | n/a | 1 (no handler-side entitlement check; relies on caller — but plan-mismatch has its own guard, different concern) |

---

## RED FLAGS (consolidated)

**13 issues across 6 flows. None of these are in Phase 1A/1B evidence.**

### F-RF-1 — Quality Coach Replace: no addTask
- **File:** `src/panels/HealthPanel.tsx:914-963`
- **Issue:** `confirmReplaceTrack` invokes `replace_audio_file` at line 925 without wrapping in `addTask`. User sees ZERO Activity row for a destructive file replacement.
- **Severity:** **0.9.7 last-beta blocker.** Trust contract violated — destructive write with no Activity surface.
- **Patch path:** wrap in `addTask("replace", title)` + terminal mapping (markCompleted on errors===0, markNeedsReview on partial, markFailed on catch).

### F-RF-2 — Quality Coach Replace: backup-abort unverified
- **File:** Rust side `replace_audio_file` (need code-trace; not done in this phase)
- **Issue:** Handler doesn't surface a snapshot path or abort condition. Unclear if Rust `replace_audio_file` takes a backup before overwriting.
- **Severity:** **0.9.7 last-beta blocker.** Verify Rust contract; if no snapshot, this is a destructive write without a path back.
- **Phase A2:** code-trace `core/*` for `replace_audio_file` and verify the snapshot-or-abort contract.

### F-RF-3 — Duplicates Remove: no addTask
- **File:** `src/panels/HealthPanel.tsx:1050-1074`
- **Issue:** `executeRemove` invokes `remove_rekordbox_track_refs` then `remove_serato_track_refs` at lines 1055-1058 with no `addTask`. Silent UI removal only.
- **Severity:** **0.9.7 last-beta blocker.** Same as F-RF-1.

### F-RF-4 — Duplicates Remove: no Activity terminal
- **File:** Same as F-RF-3
- **Issue:** No `markCompleted` / `markFailed` even on success/exception. User has no audit trail.
- **Severity:** Bundled with F-RF-3 fix.

### F-RF-5 — Duplicates Remove: no backup-abort + no atomicity
- **File:** `src/panels/HealthPanel.tsx:1055-1058`
- **Issue:** Two sequential destructive RB + SR removes with no pre-snapshot AND no atomicity guard. RB success + SR fail = library split state. No path back.
- **Severity:** **0.9.7 last-beta blocker AND structural.** Cannot ship full release with this seam.
- **Patch:** ensure Rust side takes a `backup_cadence_snapshot` before `remove_rekordbox_track_refs` AND `remove_serato_track_refs`. Wrap calls so SR-fail-after-RB-success rolls back RB or routes to honest split-state recovery.
- **Possible bounded rewrite:** unify `remove_*_track_refs` into a single Rust `remove_track_refs(target: "rekordbox"|"serato"|"both")` with internal atomic semantics — same pattern as `cross_library_sync_execute`'s single-row "both" target.

### F-RF-5b — Duplicates Remove: playlist references DELETED, not substituted (NEW 2026-04-25 · C-14)
- **File:** `src-tauri/src/lib.rs:4811` (rekordbox bare DELETE) + `lib.rs:3760-3870` (Serato database V2 + crate file rewrites with no substitute step)
- **Issue:** When a duplicate is removed, the `djmdSongPlaylist` row pointing to that track is DELETEd outright. Cluster model knows the kept track (`HealthPanel.tsx:2797 changeKeep`) but the IPC signature `remove_*_track_refs(paths)` accepts no `substitute_with_path` to migrate playlist entries. Result: DJ's setlist loses entries silently when duplicates are cleaned. Hot cues / loops / waveforms are per-track and stay with the kept track; only the playlist-membership pointer needs migration.
- **Severity:** **0.9.7 last-beta blocker.** DJ-trust violation in the highest-priority Cadence surface (rekordbox/Serato library integrity). Beta users WILL hit this.
- **Patch path (C-14):**
  - Rust: extend `remove_rekordbox_track_refs_inner(paths, substitute_with_path: Option<String>)` and Serato counterpart. When `substitute_with_path` is `Some(kept)`:
    - For rekordbox: instead of `DELETE FROM djmdSongPlaylist WHERE ContentID IN (...removed...)`, use `UPDATE djmdSongPlaylist SET ContentID = (kept's ID) WHERE ContentID = (removed's ID) AND NOT EXISTS (SELECT 1 FROM djmdSongPlaylist WHERE PlaylistID = djmdSongPlaylist.PlaylistID AND ContentID = (kept's ID))` — mirrors `lib.rs:5978-5987` `INSERT NOT EXISTS` pattern. Then DELETE the residual rows where the kept track is already in that playlist.
    - For Serato: per-crate rewrite — replace removed-path with kept-path in crate's track list, dedup if kept already present.
  - Frontend: `executeRemove` / `applyDupActions` / `applyBucket` pass cluster's kept-path when removing duplicates from a cluster (NOT when removing a stand-alone track).
  - Helper test: pin substitute logic — kept-already-in-playlist case (no double-insert), kept-not-in-playlist case (substitute), removed-not-in-playlist case (no-op).
- **Estimated scope:** ~4-6 hours. Bounded.
- **Sequencing:** schedule BEFORE or alongside C-3 (Duplicates Remove addTask + snapshot wrap). C-3-first means rewiring the frontend wrap when C-14 lands.

### F-RF-6 — Missing Files scan: no addTask, no Activity terminal
- **File:** `src/panels/HealthPanel.tsx:1075-1190` (scan path)
- **Issue:** `scan_missing_files_advanced` invoked at line 1135 with no `addTask`. Long-running scan with no Activity row.
- **Severity:** **0.9.7 last-beta blocker.** Long-running ops MUST show in Activity per master-status's own contract.
- **Patch:** wrap in addTask + terminal mapping.

### F-RF-7 — Backups Cleanup: no addTask
- **File:** `src/panels/BackupsPanel.tsx:492-505` (`handleCleanup`)
- **Issue:** Loop calls `invoke("delete_backup", path)` at line 497 with no `addTask`. Multi-delete with no per-item visibility.
- **Severity:** **0.9.7 last-beta blocker.** `DangerConfirmModal` confirmed the user wants this, but the deletes themselves are silent in Activity.
- **Patch:** wrap loop in single addTask("backup-cleanup", "Cleaning up N backups") with progress + terminal mapping aggregating per-item results. Per-item failures caught at line 499 currently silent — surface in `errors` array passed to markNeedsReview when ≥1 fails.

### F-RF-8 — Backups Cleanup: per-item failures silently caught
- **File:** Same; line 499 try/catch swallow
- **Issue:** Toast shows total deleted count post-hoc; per-item failures absorbed.
- **Severity:** Bundled with F-RF-7.

### F-RF-9 — Backups create_manual_backup: no partial-fail branch
- **File:** `src/panels/BackupsPanel.tsx:524-545`
- **Issue:** Only `markCompleted` on success or `markFailed` on exception. If Rust returns a partial result (e.g., RB backup OK, SR backup failed, or iCloud mirror failed), no markNeedsReview path.
- **Severity:** **Verify before classifying.** Depends on Rust `create_manual_backup` return shape (master-status referenced `ManualBackupResult { count, icloud_paths, icloud_warning }`). If the contract supports partial success, this is a real gap.
- **Phase A2:** code-trace `core/backup_commands.rs::create_manual_backup`.

### F-RF-10 — F-2 handler-side entitlement defense-in-depth (audit-named 1A.3.7)
- **File:** `src/panels/HealthPanel.tsx::handleApplySafeMatches` (lines 282-365)
- **Issue:** Free-plan defense relies on `<UpgradeGate>` wrapper at line 1872-1888. No handler-side `useEntitlements().has("automatedMetadataLookup")` early-return. If a future caller (keyboard shortcut, Commander action, programmatic) reaches this handler bypassing the gate, free-plan dispatches IPC and Rust errors per-track.
- **Severity:** **1.0 blocker** (defensive; no current bypass).
- **Patch:** add `if (!useEntitlements().has("automatedMetadataLookup")) return;` at handler top.

### F-RF-11 — Sync Conflicts batch cross-ecosystem partial atomicity (audit-named 1A.1.5)
- **File:** `src-tauri/src/core/health_commands.rs` (`batch_resolve_sync_conflicts_inner`)
- **Issue:** Single-row resolve "both" target IS atomic (RB transaction commits only after Serato succeeds). Batch path is NOT — RB commits per-tx, then Serato writes per-file after. Serato partial-fail = libraries diverge.
- **Severity:** **1.0 blocker structural.** Audit-deferred 3+ sprints. Sits inside the highest-trust flow we have.
- **Bounded rewrite required:** restructure batch path to apply Serato-first-then-RB-or-rollback per file, mirroring the single-row contract. Or remove the batch path from this surface and force single-row apply.

### F-RF-12 — Organize "Both" mode partial cancel (audit-named 1B.1.5)
- **File:** `src/panels/OrganizePanel.tsx:330-372`
- **Issue:** RB cancel during "Both" mode returns `cancelled: true`, but SR phase still kicks off (line 559). Merged result `cancelled` flag is true but moves continue on SR.
- **Severity:** **0.9.7 last-beta blocker** (UX truthfulness — Cancel button doesn't actually cancel) **OR** documented limitation in copy. Pick one.
- **Patch:** check `result.cancelled` after RB phase and short-circuit before SR invoke.

### F-RF-13 — Account / Auth: no handler-side entitlement on linkProvider
- **File:** `src/auth/authClient.ts:493-529`
- **Issue:** `linkProvider` accepts any caller without entitlement check. Mismatch guard (different concern) IS in place.
- **Severity:** **1.0 blocker** (defensive). Same posture as F-RF-10.

---

## Phase 1A/1B contracts re-verified at HEAD

All 4 audited contracts STILL HOLD at `0c0bd18`. ✓

| Contract | Status |
|----------|--------|
| **A** Sync single-row "both" — RB transaction commits ONLY after Serato succeeds (`core/sync_commands.rs:174-218`) | HOLDS ✓ |
| **B** `buildSourceWriteItems` skips when use_value would be empty (`src/lib/syncConflicts.ts:170-176`) | HOLDS ✓ |
| **C** ExportPanel partial-fail → `markNeedsReview` not `markCompleted` (the 0c0bd18 fix at lines 199-204) | HOLDS ✓ |
| **D** `batch_analyze_tracks` cancel — Activity stays `running` until Rust returns; truthful detail | HOLDS ✓ |

## Coverage gap from Phase 1A/1B

Phase 1A/1B audited **8 of 12 critical flows**. The 4 NOT audited surfaced **9 of the 13 RED FLAGS above** (F-RF-1 through F-RF-9). Gap composition:

| Flow not audited in 1A/1B | RED FLAGs found |
|---------------------------|-----------------|
| Quality Coach Replace | F-RF-1, F-RF-2 |
| Duplicates Remove | F-RF-3, F-RF-4, F-RF-5 |
| Missing Files scan | F-RF-6 |
| Backups Cleanup | F-RF-7, F-RF-8 |
| Backups create_manual_backup | F-RF-9 |
| Account/auth link entitlement | F-RF-13 |

**Phase 1A/1B gave us a false sense of completeness on the "trust contract" question.** It rigorously audited what it audited; it did not audit what it did not audit, and the unaudited flows have the worst contracts in the repo.

## Implications for release

| Item | 0.9.7 | 1.0 | Defer |
|------|-------|-----|-------|
| F-RF-1, 3, 6, 7, 8 (no-addTask trust gaps) | ⛔ blocker | required | — |
| F-RF-2, 9 (backup-abort verification) | ⛔ blocker (verify; fix if needed) | required | — |
| F-RF-5 (Duplicates RB+SR atomicity) | ⛔ blocker | structural rewrite | — |
| F-RF-12 (Organize "Both" partial cancel) | ⛔ blocker (or honest copy) | required | — |
| F-RF-11 (Sync Conflicts batch atomicity) | acceptable if surfaced honestly in copy | structural rewrite | — |
| F-RF-10, 13 (defense-in-depth entitlement) | ok | required | — |
| Phase 1A/1B-class audit on the other 4 panels (Stores publish, BatchEnrichUI applyEnrichment, Library publish-to-both, AppShell auto-scan) | not audited yet | **must audit** before 1.0 | — |
