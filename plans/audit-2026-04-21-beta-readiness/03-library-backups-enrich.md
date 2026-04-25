# Subagent 3 — LibraryPanel / BackupsPanel / Enrichment / Restore-Undo

**Focus:** Remediation surfaces on libraries. Preview primitives, safety snapshots, restore trust, cue-preservation scope, undo paths, enrichment, backup direction.
**Method:** Code-proven only (Tauri no-computer-use).

---

## 1. LibraryPanel bulk-handler matrix

| Handler | Location | Activity routed | Preview before apply | Safety snapshot | Partial-success routed to needs-review | Notes |
|---|---|---|---|---|---|---|
| `handleRemoveRefs` | `src/panels/LibraryPanel.tsx:2005-2062` | YES `activity.addTask("bulk-remove"…)` | YES — `setRemoveDialog` lp-dialog (line 2882) | Backend snapshot via `backup_cadence_snapshot` in both `remove_serato_track_refs` and `remove_rekordbox_track_refs` (`src-tauri/src/lib.rs:3711`, `:4617`) | YES — `Promise.allSettled` captures both envelopes, `rejections[]` aggregated, `markNeedsReview` at `:2044-2049` | Quoted block below |
| `executeTrash` (was `handleTrashFiles`) | `:2064-2148` | YES `"bulk-remove"` | YES — cross-ref dialog at `:3325`, plus `removeDialog` | Backend `backup_cadence_snapshot("trash_audio_files")` at `lib.rs:4753` | YES — `reviewCount = cross_ref_warnings + files_trash_failed + errors`; `markNeedsReview` at `:2131` | Honest envelope |
| `handleBatchEdit` (`batch_write_tags`) | `:2960-3014` | YES `"tag-write"` | NO explicit "will-touch-N" preview — spawns from `BatchEditModal` | Not observed on this path | YES — `markNeedsReview` at `:3006` on `res.failed.length > 0` | |
| `publish_tags_to` — Publish to Both | `:3040-3108` | YES — ONE aggregated task (`:3043`) via `Promise.allSettled` | NO dedicated preview (same payload already shown in edit dialog) | Not observed | YES — aggregate `issueCount = rbIssues + srIssues + rejections`; `markNeedsReview` at `:3093-3098` | Single Activity task confirmed |
| `publish_tags_to_rekordbox` (individual) | `:3111-3153` | YES | NO | Not observed | YES — `markNeedsReview` at `:3132` |  |
| `publish_tags_to_serato` (individual) | `:3158-3198` | YES | NO | Not observed | YES — `markNeedsReview` at `:3179` |  |

**Exact `handleRemoveRefs` partial-success block** (`src/panels/LibraryPanel.tsx:2016-2053`):
```ts
if (activeLibrary === "all") {
  const results = await Promise.allSettled([
    invoke("remove_rekordbox_track_refs", { paths }),
    invoke("remove_serato_track_refs", { paths }),
  ]);
  results.forEach((r, i) => {
    if (r.status === "rejected") {
      const which = i === 0 ? "rekordbox" : "Serato";
      rejections.push(`${which}: ${msg}`);
    }
  });
...
if (rejections.length > 0) {
  activity.markNeedsReview(taskId, `Review ${rejections.length} remove failure${…}`, "library", rejections.length);
}
```
**This matches the `f949453` claim.** Confirmed in code.

**Publish to Both aggregation** (`7421ca3` claim): confirmed — ONE `activity.addTask("tag-write", …)` at line 3043, followed by `Promise.allSettled`, then a single `markCompleted` / `markNeedsReview` / `markFailed` based on aggregated `rbIssues + srIssues + rejections`. Does NOT spawn two tasks.

---

## 2. Preview-before-apply verdict

Primitives:
- `BatchConfirmModal` — `src/components/HealthModals.tsx:133-216`. Single consumer: `HealthPanel.tsx:1610` (Remove / Resolve in drilldowns).
- `ConfirmCleanupModal` — `HealthModals.tsx:29-90`. Single consumer: `HealthPanel.tsx:2722` (duplicate cleanup bucket).
- LibraryPanel uses bespoke `lp-dialog` (`removeDialog`/`crossRefDialog` at `:2882`, `:3325`), not the shared primitive.
- `AutoCleanConsentModal` (`HealthModals.tsx:94-129`) — staging gate for auto-clean.
- `BatchEnrichUI` uses an inline `hp-enrich-confirm` gate (`:486-505`) showing track count + field count.
- BackupsPanel: inline pills (`confirmDelete`, `confirmRestore`) with stale-amber age label.

`>10 items` typed-confirm (DECISIONS.md):
- `BatchConfirmModal`: `const needsTypedConfirm = action.kind === "remove" && action.count > 10;` (line 140); input requires typing `REMOVE` (line 203).
- `ConfirmCleanupModal`: `const needsTypedConfirm = totalCount > 10;` (line 40); input requires typing `DELETE` (line 74).

Destructive actions that BYPASS the shared preview primitives:
- LibraryPanel `handleRemoveRefs` / `executeTrash` use a lighter `lp-dialog` with no typed-confirm at `>10` and no track-level preview list. This is inconsistent with HealthPanel's Remove path.
- LibraryPanel `handleBatchEdit` → `batch_write_tags` writes tags with no summary-preview (count + field list) before apply; BatchEnrichUI has a confirm gate, but batch-edit does not.
- BackupsPanel `handleCleanup` (keep-3 retention delete, `BackupsPanel.tsx:499-512`) deletes old backups on a single-click "Confirm" with no preview list of which files will be deleted.
- Dismiss/flag (`handleBatchFlag`, `:319-342`) — no preview; cue-preservation copy not applicable here.

---

## 3. Safety-snapshot verdict

Shared primitive: `backup_cadence_snapshot` in `src-tauri/src/core/backup.rs:128-153` writes `cadence-backup-{ts}.json`.

Call-sites (all in `src-tauri/src/lib.rs`):
- `:3711` — `remove_serato_track_refs`
- `:4617` — `remove_rekordbox_track_refs`
- `:4753` — `trash_audio_files`
- `:5202` — `file_consolidation`

Sync snapshot labeling — evidence of `9f4fc0b` pattern: backend returns `rb_backup_path` + `sr_backup_path`; `SyncPanel.tsx:146-164` counts them and appends `"· N safety snapshot(s) saved"` to the Activity task detail regardless of outcome (both the `markCompleted` and the partial `markNeedsReview` branches).

Dup-clean snapshot call-site (`HealthPanel.tsx:1965-1985`): `remove_serato_track_refs` and `remove_rekordbox_track_refs` each return `{ serato_backup_dir, cadence_snapshot, … }` / `{ rekordbox_backup_dir, cadence_snapshot, … }`. The bucket apply pulls `srBackupDir`/`rbBackupDir`/`cadenceSnap` into `persistLastApply` (`:2001-2009`) so Restore Previous can target them. The snapshot is NOT created by a dedicated UI-level primitive; it is baked into the Rust command.

Source-labeling audit: Activity tasks vary by the command that actually spawned the task. No centralized "destructive-write snapshot created" label exists; each handler appends its own free-form detail.

---

## 4. Restore-trust pattern verification

**BackupsPanel** (`src/panels/BackupsPanel.tsx`):
- Age rendering: `bp-row-meta` shows `relativeTime(entry.date)` (lines 641, 728).
- Stale-amber on restore confirm (line 663-665):
  ```tsx
  <span className="bp-confirm-label"
    style={(Date.now() - new Date(entry.date).getTime()) > 7 * 86400000 ? { color: "var(--amber)" } : undefined}>
    {relativeTime(entry.date)} · Restoring replaces your current {entry.kind} library from this local backup. This cannot be undone.
  </span>
  ```
- Activity source label: `"Restoring ${targetLabel} from local backup · ${age}"` (line 338) and `"${restoredCount} file(s) restored to ${targetLabel} from local backup"` (line 348). Uses neutral "local backup".
- Explicit safety snapshot option: pre-restore "Back Up First" button (line 686-688) calls `create_manual_backup` and runs through its own Activity task.

**HealthPanel `doRestore`** (`HealthPanel.tsx:1702-1785`):
- Two stale-amber renders:
  - Dup-header pill: `HealthPanel.tsx:2260` — `style={(Date.now() - new Date(lastApply.lastApplyAt).getTime()) > 7 * 86400000 ? { color: "var(--amber)" } : undefined}`.
  - Restore modal body: `:2660` — same expression, wrapping the `<strong>{new Date(lastApply.lastApplyAt).toLocaleString()}</strong>`.
- Activity task label: `"Restoring previous duplicate cleanup · ${relAge}"` (line 1717); success detail: `"${seratoRestoredCount} Serato file(s) restored from local backup"` (line 1768); partial: `"${seratoRestoredCount} restored from local backup, ${seratoErrorCount} error(s)"` (line 1777).
- Source label is neutral "local backup" on both surfaces. No mention of iCloud or cadencedj.com on the restore path.

Verdict: restore-trust pattern confirmed on both surfaces per commits `3be5fd2` / `c73b77d`. Both use the `> 7 * 86400000` threshold and `var(--amber)`.

---

## 5. Cue-preservation copy scope

All matches in `src/components/HealthModals.tsx`:
- `:192` — BatchConfirmModal `resolve` branch: "Cue points, memory cues, and beatgrids are not affected — only metadata fields are written."
- `:221` (`relocated`): "...Cue points, memory cues, and beatgrids preserved."
- `:223` (`resolved`): "...Cue points, memory cues, and beatgrids preserved."
- `:225` (`enriched`): "...Cue points, memory cues, and beatgrids preserved."

Missing (correctly, per `7ca7c00` scope):
- `:222` (`removed`): "References removed from library databases. Files on disk are untouched." — no cue claim.
- `:224` (`dismissed`): "Flagged items hidden from the health report." — no cue claim.
- `:226` (`cleaned`): "Duplicate references cleaned up. Backups saved." — no cue claim.
- ConfirmCleanupModal, BatchEnrichUI progress/confirm gates, LibraryPanel remove dialog: no cue copy.

Verdict: scope is exactly the DB-safe remediation paths (relocate / resolve / enrich). No scope drift.

---

## 6. Undo / reversibility paths

- `undo_last_relocate`:
  - Rust: `src-tauri/src/lib.rs:3843`, `src-tauri/src/core/health_commands.rs:521`.
  - UI: `src/panels/HealthPanel.tsx:1365` — `const res = await invoke<{ rbReverted; srReverted; errors }>("undo_last_relocate");` wrapped in an Activity task (`:1370` calls `activity.markNeedsReview` on error).
- Dup-cleanup pseudo-undo: `doRestore` (`HealthPanel.tsx:1702`) restores Serato from backup via `restore_serato_backup`; rekordbox is explicitly flagged manual ("Cannot auto-restore encrypted database" at `:1745`); trashed files require user action from system Trash.
- BackupsPanel: `handleRestore` (`:334`) restores a chosen backup; Activity-routed with partial-success `markNeedsReview`.
- BatchEnrich: the confirm gate copy explicitly warns (`BatchEnrichUI.tsx:494`): *"Changes are written to file tags, rekordbox, and Serato where applicable. This cannot be undone automatically."* — no undo primitive.
- Sync: no undo wired; safety snapshots are preserved and surfaced but user must use BackupsPanel restore manually.
- `handleRemoveRefs`, `executeTrash`, `handleBatchEdit`, `publish_tags_to_*`: no dedicated undo. Fallback = restore-from-snapshot. Click count ≈ 3–4 (navigate to Backups → pick library backup row → "Restore" → confirm; optional "Back Up First" adds one more).

---

## 7. Enrichment trust

- Partial-success: batch path (`BatchEnrichUI.tsx:194-198`) counts `matchCount = results.filter(r => r.analysis?.best_match).length` and calls `activity.markNeedsReview(taskIdRef.current, "Review ${matchCount} matches", "health-missing-tags", matchCount)`. Fallback path duplicates this at `:229`. Enrichment ending in review state is the intended honest outcome.
- Confidence visibility: per-card score badge with three-tier class (`high`/`mid`/`low` at `:523`) plus tooltip; per-field confidence badge (`:578`). High-confidence auto-accept gated at `>= 80` AND no `is_derivative_match` flag (`:349-354`).
- Derivative cap enforcement: YES.
  - Rust: `src-tauri/src/core/acoustid.rs:217-233` (`apply_derivative_cap` sets `result.confidence = result.confidence.min(0.4)`).
  - Invocation sites: `src-tauri/src/lib.rs:4459`, `:4512`, and `:3191-3200` (post-match cap comment: *"If AcoustID flagged derivative, cap all provider match scores too. North star: 'preserve DJ derivative identity'"*).
  - UI derivative warning banner renders whenever any `DiffField.is_derivative_match` is true (`BatchEnrichUI.tsx:533-537`: "⚠ Possible edit/remix/derivative — suggestions are reference only. Review carefully before applying.").
  - Auto-accept exclusion: the `highConfidenceItems` filter (line 353) excludes anything with `is_derivative_match`, so derivative-flagged tracks CANNOT enter the bulk auto-apply path — they require per-card manual Apply. Confirmed.

---

## 8. Backup direction surfacing (OPEN canon)

- User-facing copy stays neutral "Cloud" (tab label `BackupsPanel.tsx:556`; subtitle `"Sync your backups to the cloud for safekeeping."` line 528; badge `.bp-cloud-badge` at `:239`).
- UI NEVER names the backing store — no "iCloud", no "r2", no "cadencedj.com" in any visible string.
- Code path DOES pick a side: `src/lib/cloudBackup.ts:4` — *"Talks to the cadencedj.com backup endpoints."* The file is imported by `BackupsPanel.tsx:6-14` (`getCloudQuota`, `listCloudBackups`, `deleteCloudBackup`, `getDownloadUrl`, `uploadLocalBackup`). All cloud actions route to cadencedj.com/r2 under the hood, contradicting the OPEN canon entry that holds the direction UNRESOLVED.
- `CloudBackupSection` (`BackupsPanel.tsx:91-271`) labels rows `"Cloud"`, uses a generic cloud glyph, and surfaces quota as `"${usedBytes} of ${maxBytes} used"` + `backupCount / maxBackups`. The plan-gate error path shows `"Cloud backup is available on Max and Friends & Family plans."` — ties the cloud path implicitly to paid tiers without naming the provider.

---

## 9. Trust risks prioritized

1. **Cloud direction hardcoded while canon is open** — `cloudBackup.ts` routes to cadencedj.com/r2 but UI says "Cloud". If canon flips to iCloud, every cloud call-site in BackupsPanel is bound to the wrong backend.
2. **LibraryPanel remove dialog has no typed-confirm at `>10`** while HealthPanel's BatchConfirmModal does. Same destructive surface, inconsistent guardrail.
3. **Dup-cleanup snapshot is backend-embedded, not UI-enforced** — means any new destructive command that forgets to call `backup_cadence_snapshot` will silently ship without a safety net; no compile-time or lint-time protection.
4. **Rekordbox restore from dup-cleanup is manual-only** (encrypted DB). `doRestore` shows a message but takes no action. A user who trusts "Restore Previous" discovers halfway through that only Serato was restored.
5. **BatchEnrich apply-all and publish-to-both write across file tags + rekordbox + Serato with no undo primitive.** Confirm gate warns, but the only recovery is snapshot restore — not wired into BatchEnrichUI at all.
6. **BackupsPanel keep-3 cleanup deletes without preview list** — no way to see which backups are the 3 kept / which are being deleted before hitting Confirm.

---

## 10. Runtime-proven vs code-proven vs not-observed

- **Code-proven** (this audit, by file+line): all items in sections 1, 2, 4, 5, 6, 7, and the "neutral Cloud label" part of 8.
- **Code-proven by Rust source**: derivative cap at 0.4 (`core/acoustid.rs:228`); `backup_cadence_snapshot` call-sites in lib.rs; `undo_last_relocate` command registration.
- **Code-proven by import graph**: cloud path hardcoded to cadencedj.com (`lib/cloudBackup.ts` header comment + BackupsPanel import).
- **Not runtime-observed** (Tauri cannot be launched here): actual partial-failure behavior of `Promise.allSettled`, whether `markNeedsReview` visibly renders the needs-review chip in TaskCenter, restore age color rendering, typed-confirm enforcement at the input layer, and the exact contents of `cadence-backup-*.json` snapshots.
- **Relied on commit-log description, verified against code**: `f949453` (`handleRemoveRefs` partial-success) — verified; `7421ca3` (Publish to Both single task) — verified; `3be5fd2`/`c73b77d` (restore-trust) — verified both files; `7ca7c00` (cue copy scope) — verified, no drift; `9f4fc0b` (post-sync safety-snapshot label) — verified in SyncPanel's `snapshotTail` string.
