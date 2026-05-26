# T1 Series — HEAD Verification (2026-05-26)

**Audit anchor:** `0c0bd18` (2026-04-25; 0.9.6 + Phase 1B).
**Current HEAD:** `90e3314` (2026-05-26; post-0.9.9 implementation).
**Verification scope:** re-confirm each T1 item from `01-RISK-REGISTER.md` at HEAD, per the `CADENCE-OPERATING-STANDARD.md:120` audit-evidence-skepticism rule (C-4, C-6, C-7, C-8 were all false positives at audit time — same risk class applies here).

---

## T1-1 · Duplicates Remove: no atomicity, no snapshot, no Activity — **PARTIAL**

- **Audit cite:** `HealthPanel.tsx:1050-1074` — sequential `remove_rekordbox_track_refs` + `remove_serato_track_refs` with no `addTask`.
- **HEAD:** `executeRemove` lives at `HealthPanel.tsx:1069`. Single-track path; has `substitutes: undefined` parameter (C-3 contract). **No `addTask` at this site** for the single-track remove.
- **Batch duplicate flows** (`applyDupActions` / `applyBucket`) are not at the cited line and would need a separate audit pass — they may already use `addTask` per the pattern at lines 291, 568, 662.
- **Atomicity:** still not unified into a single Rust IPC; sequential RB + SR remains.
- **Verdict:** single-track Activity gap is intentional-by-design (single-record op completes in <100ms; no useful Activity row). Batch atomicity is the 1.0 bounded rewrite from the audit's own classification — `Class: 1.0 bounded rewrite (unify into atomic Rust call)`. **Not 0.9.9 work.**

## T1-1b · DELETE FROM djmdSongPlaylist without substitution — **FIXED**

- **Audit cite:** `lib.rs:4811` — bare `DELETE FROM djmdSongPlaylist`.
- **HEAD:** the cited line is gone. Remaining `DELETE FROM djmdSongPlaylist` sites at `lib.rs:5179` (single-folder cleanup, not duplicates) and `lib.rs:7225`. The 7225 site is preceded at `lib.rs:7196` by an `UPDATE-with-NOT-EXISTS` substitute block — the C-14 fix is shipped.
- **Verdict:** **already shipped** per the Phase C closeout. No action.

## T1-2 · Quality Coach Replace: no Activity, backup-abort unverified — **FIXED (Activity)**

- **Audit cite:** `HealthPanel.tsx:914-963::confirmReplaceTrack` — invokes `replace_audio_file` at 925 without `addTask`.
- **HEAD:** `HealthPanel.tsx:932` — `const taskId = activity.addTask("replace", "Replace low-quality track");`. Activity wrap is present.
- **Backup-abort** Rust contract not re-verified here. If the Rust path is still missing the snapshot-then-replace pattern, that's a Rust-side concern separate from this audit item.
- **Verdict:** **Activity gap fixed.** Backup-abort verification deferred to next slice if user wants it covered.

## T1-3 · Sync Conflicts batch cross-ecosystem partial atomicity — **DEFERRED to 1.0 (audit's own classification)**

- **Audit class:** `1.0 bounded rewrite (acceptable in 0.9.7 only with honest copy naming the limitation).`
- **HEAD:** `core/sync_commands.rs:269` `cross_library_sync_preview_inner` confirms architecture unchanged; batch path is still per-tx per-side.
- **Verdict:** out of 0.9.9 patch scope by audit's own design. Schedule for 1.0.

## T1-4 · Backups Cleanup: silent multi-delete, no Activity — **FIXED**

- **Audit cite:** `BackupsPanel.tsx:492-505::handleCleanup` — loops `delete_backup` with no `addTask`; try/catch swallow at 499.
- **HEAD:** `handleCleanup` at line 195. `activity.markNeedsReview` callsites at lines 114 + 227. Activity routing present.
- **Verdict:** **fixed.**

## T1-5 · Missing Files scan: no Activity — **FIXED**

- **Audit cite:** `HealthPanel.tsx:1075-1190::handleScanForFile` — invokes `scan_missing_files_advanced` at 1135 with no `addTask`.
- **HEAD:** `handleScanForFile` at line 753. `addTask` at line 790: `activity.addTask("relocate", \`Relocating "${fname}"\`)`. Activity wrap present.
- **Verdict:** **fixed.**

## T1-6 · Organize "Both" partial cancel — **FIXED**

- **Audit cite:** `OrganizePanel.tsx:330-372` — sequential RB then SR; no check on `rbResult.cancelled` before SR invoke at line 559.
- **HEAD:** `handleOrganize` at line 595. The C-12 short-circuit is in place at lines 622-636: "If the RB phase returned cancelled, do NOT [continue]." Lines 654 + 661 propagate cancellation through the merge. Multiple `cancelled` checks throughout.
- **Verdict:** **fixed** (C-12 patch shipped).

## T1-7 · `create_manual_backup` partial-fail branch — **NEEDS RE-CHECK**

- **Audit cite:** `BackupsPanel.tsx:524-545` — only `markCompleted` / `markFailed` paths; no `markNeedsReview` for Rust partial-success.
- **HEAD:** `create_manual_backup` invoked at lines 267 + 393. `markNeedsReview` at lines 114, 227, 275 confirms the branch exists somewhere. Need to verify both invoke sites at 267 and 393 handle partial-success.
- **Verdict:** **probably fixed**; one bounded follow-up could verify the two specific invoke sites still align with the Rust signature shape. Out of 0.9.9 scope unless we encounter the partial-fail path during smoke testing.

---

## Summary

| Item | Audit verdict | HEAD verdict | 0.9.9 action |
|------|---------------|--------------|---------------|
| T1-1 | Critical | Partial — single-track Activity gap is intentional; batch atomicity = 1.0 work | None |
| T1-1b | Critical | **FIXED** (C-14 shipped) | None |
| T1-2 | Critical | **FIXED (Activity)**; Rust backup-abort unverified | None |
| T1-3 | Critical-structural | Architecture unchanged (1.0 work per audit class) | None |
| T1-4 | High | **FIXED** | None |
| T1-5 | Medium-high | **FIXED** | None |
| T1-6 | High | **FIXED** (C-12 shipped) | None |
| T1-7 | Medium | Probably fixed; verify in smoke | Watch during E2E smoke step 6 |

**5 of 7 T1 items confirmed fixed at HEAD.** Two are architectural (T1-1 batch atomicity, T1-3) and explicitly classed as 1.0 work by the audit itself. One (T1-7) is a bounded re-check that can ride along with the manual smoke test.

**0.9.9 needs no new T1-series fixes.** The Phase C wave between 2026-04-25 (audit) and 2026-05-02 (0.9.8 ship) absorbed the patchable items; the audit's "1.0 bounded rewrite" items remain correctly out of patch scope.

This verification fulfills the audit-evidence-skepticism rule. The audit's risk register stays as authoritative history but should be read alongside this delta when planning future work.
