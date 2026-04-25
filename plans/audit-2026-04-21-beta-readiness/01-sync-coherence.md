# Subagent 1 — Sync Surface Coherence Truth

**Focus:** Library sync / Serato ↔ rekordbox coherence. Current-build operational truth.
**Method:** Code-proven only (Tauri no-computer-use).

---

## Current Sync truth (what the user actually experiences)

- **Entry**: `Library Sync` panel reached only via nav/Commander. No AppShell coherence chip. Gated by `UpgradeGate plan="max"` on both scan and apply buttons (`SyncPanel.tsx:261, 441`). Pro-plan gate enforced server-side on `cross_library_sync_preview` / `cross_library_sync_execute` (`lib.rs:5514, 5529`).
- **Five UI stages** `Stage = "pick" | "scanning" | "preview" | "syncing" | "done"` (`SyncPanel.tsx:13`). "Error" has no dedicated stage — errors render as an inline bar (`sync-error-bar`, line 216) and push the UI back to `pick` or `preview`.
- **Pick**: direction picker (`bidirectional` / `serato_to_rb` / `rb_to_serato`, line 236), "also sync playlist/crate memberships" toggle (default ON, line 253), hard amber warning "Close rekordbox and Serato before syncing" (line 258). No "libraries already clean" affordance shown proactively in pick.
- **Scanning**: single spinner plus 30-second client-side timeout wrapping `cross_library_sync_preview` (line 104-108).
- **Preview**: three-tab diff (To rekordbox / To Serato / Playlists), stats row including `already_synced`, `missing files` counter for `!file_exists`, trust summary with `CheckIcon` claims including "Both databases are backed up before any changes" (line 436).
- **Sync gate**: a `confirmingSync` modal summarises counts + the backup promise before actually firing `handleSync` (line 548-585) — this is the **preview-before-apply gate** landed in `9f4fc0b`.
- **Syncing**: live progress bar driven by `sync-progress` Tauri events (`listen(... "sync-progress", ...)`, line 130). Backend emits 5%/15%/35%/50%/75% with phase strings (`lib.rs:5555, 5567, 5600, 5657, 5747`).
- **Done**: headline "Your libraries are in sync" (line 479), per-ecosystem adds, backup paths surfaced with "Safety snapshot saved — you can restore from Backups if needed" (line 510), up to 4 inline errors shown (line 529).
- **Partial-success**: Done stage renders the actual errors list AND Activity is marked `markNeedsReview` if `result.errors.length > 0`, else `markCompleted` (line 152-167). This is the `82a4b0f` behavior — honest, not masked.

## Commands invoked (code-proven)

| Command | Location | Shape | Long-running | Async |
|---|---|---|---|---|
| `cross_library_sync_preview` | `lib.rs:5512-5516` | `() → SyncPreview` | Yes — parses both master.db (via cached `get_rekordbox_data`) and Serato `database V2` + `Subcrates/*` | No (sync) |
| `cross_library_sync_execute` | `lib.rs:5527-5528` | `SyncExecuteRequest{direction, sync_playlists, file_paths} → SyncExecuteResult{added_to_rekordbox, added_to_serato, playlists_synced, skipped_no_file, errors, rb_backup_path, sr_backup_path}` | Yes — writes both DBs, emits progress | **Yes** (async fn with `AppHandle`) |
| `get_sync_conflicts_detailed` | `lib.rs:3800-3803` | `() → Vec<SyncConflictTrack{file_path, title, artist, source, conflicts: FieldConflict[]}>` | Yes — parses both DBs | No |
| `resolve_sync_conflict` | `lib.rs:3805-3810` | `(file_path, field, use_value, target) → serde_json::Value{ok, errors}` | Yes — writes | No |
| `batch_resolve_sync_conflicts` | `lib.rs:3812-3815` | `Vec<SyncConflictResolution{file_path, field, use_value, target}> → {resolved, errors}` | Yes — writes both DBs | No |
| `publish_tags_to_rekordbox` | `lib.rs:5085-5089` | `PublishTagsRequest → PublishTagsResult{updated, not_found, errors}` | Yes | No |
| `publish_tags_to_serato` | `lib.rs:5079-5083` | `PublishTagsRequest → PublishTagsResult` | Yes | No |

Direction coverage: **both directions, code-proven.** `do_to_rb = direction ∈ {serato_to_rb, bidirectional}` and `do_to_sr` mirror (`lib.rs:5532-5533`), plus bidirectional playlist paths (`lib.rs:5601, 5748`).

## Write-path verdict per ecosystem (code-proven)

**rekordbox — track add (cross_library_sync_execute)** — DB-safe, transactional, reversible.
- Backup-then-abort: `backup_rekordbox(&home)` — on failure `return Err(...)`, no writes occur (`lib.rs:5672-5676`).
- SQLite `master.db` opened read/write via `open_rb_master_db_readwrite`, then `BEGIN` / `COMMIT` per 100-track chunk with parameterized `INSERT...SELECT` guarded by `WHERE NOT EXISTS` (`lib.rs:5683-5740`).
- **Partial failure inside a chunk: rows that error are pushed into `result.errors` but the chunk still commits** (`lib.rs:5731-5739`). That's "continue + record", not "rollback chunk" — honest to the user because error list is surfaced in Done, but NOT truly atomic per chunk.

**rekordbox — publish_tags_to_rekordbox_inner** — DB-safe, ONE transaction over all paths, but full-rollback-on-first-error.
- Backup aborts on failure (`tag_commands.rs:251`). One `BEGIN` over all paths; on any `conn.execute` error, `ROLLBACK` + `Err` (line 261, 344-347). Atomic as a batch.

**rekordbox — resolve_sync_conflict (single, target="both")** — atomic across ecosystems.
- "Write-safety: When target is 'both', RB is written inside a transaction that only commits after Serato also succeeds" — `sync_commands.rs:135-218`. Serato failure → RB `ROLLBACK` (line 217). This is the best write-integrity code path in the file.

**rekordbox — batch_resolve_sync_conflicts_inner** — all-or-nothing per ecosystem, BUT not cross-ecosystem atomic.
- RB: one `BEGIN`, any single field error → full `ROLLBACK` + `resolved = 0` (`health_commands.rs:96-112`).
- Then Serato writes are issued AFTER RB commit, per-file grouped (`health_commands.rs:120-157`). If Serato fails, RB is already committed. Split truth is possible in the batch path (unlike the single path above).

**Serato — track add + tag rewrite** — binary append / in-place rewrite, atomic-via-tmp, NOT rollback-capable.
- `database V2` read as bytes, `otrk` blocks appended (`lib.rs:5581-5587`) or subtag lengths/values rewritten in place (`tag_commands.rs:61-140`).
- Written via `write(tmp)` + `rename(tmp, db_path)` — filesystem-atomic swap, so the DB is never half-written (`lib.rs:5590-5594`, `tag_commands.rs:225-230`).
- Reversibility is only via the backup path (`backup_serato` returns the snapshot path shown in Done). There is no in-place undo; full restore is the only rollback.
- Crate files: the same `tmp + rename` pattern (`lib.rs:5636-5647`). Errors inside the loop are silently `let _ = ...` (line 5638-5639) — a failure here is NOT reported in `result.errors`. That is a **silent-swallow hole**.
- **Partial failure mid-Serato-batch**: no rollback concept — the tmp file contains *all* appended otrk blocks at once, so it's all-or-nothing per invocation. No per-track recovery.

## Conflict detection model (what it catches, what it misses)

**Caught** (`get_sync_conflicts_detailed_inner`, `sync_commands.rs:80-131`): per-field string inequality on `title`, `artist`, `bpm`, `key`, `genre` for tracks that exist in BOTH libraries keyed by lowercase path.

**Misses**:
- Only 5 fields. No conflict on `album`, `comment`, `label`, `remixer`, `year`, `rating`, cue points, hot cues, loops, waveforms, grid/anchors, color tags, star ratings.
- Empty-string short-circuit (`!rb.0.is_empty() && !sr.title.is_empty()`) means "one side blank, other side populated" is treated as NOT a conflict — that's a **missed data-gap case**.
- Key-matching is lowercased path only (`.to_lowercase()`). Any normalization mismatch that isn't a case difference (volume-relative vs absolute, symlinks, trailing slash, Unicode normalization) produces false non-conflicts/duplicates.
- Cross-library sync preview ALSO uses `normalize_path` (line 276, 287) — slightly different function than conflict-detection's manual lowercase. Two different normalization paths for the same product concept.

## Preview + safety-snapshot audit — present, code-proven

- **Preview**: SyncPanel preview stage (SyncPanel.tsx:279-457) + `confirmingSync` modal gate (line 548-585) with explicit counts "N tracks will be added" and "Both databases are backed up automatically before any changes" (line 572). `handleSync` cannot fire without the modal (line 444 → modal → line 579 confirm).
- **Safety snapshot at commit**: `backup_rekordbox(&home)` aborts on failure (`lib.rs:5673-5676`); `backup_serato(&home)` aborts on failure (line 5571-5574). Publish-tags and single-conflict resolve use the same abort-on-backup-fail pattern (`tag_commands.rs:214-215, 251-252`; `sync_commands.rs:176-177, 222-223`).
- **Done stage surfaces both backup paths** (SyncPanel.tsx:506-525) — this is the commit-evidence the user sees.

## Partial-success handling — honest, not masked

- `SyncPanel.handleSync`: `if (errorCount > 0) markNeedsReview(...) else markCompleted(...)` — quoted `SyncPanel.tsx:152-167`.
- `HealthPanel.handleBatchResolveConflicts`: three-branch — all-ok → `markCompleted`; partial → `markNeedsReview` + "Conflicts kept in list — re-check before dismissing"; zero → `markFailed` (`HealthPanel.tsx:486-527`).
- `LibraryPanel` publish branches: same three-branch discipline (`LibraryPanel.tsx:3074-3098, 3126-3141, 3177+`).

## Activity routing coverage for Sync — **partial, with named holes**

Routed: SyncPanel.handleSync, HealthPanel.handleBatchResolveConflicts, all LibraryPanel publish variants.

**Bypass holes**:
1. `HealthPanel.handleResolveConflict` — the single-row conflict resolve (one CTA per row) calls `resolve_sync_conflict` with **no `activity.addTask`** (`HealthPanel.tsx:712-743`). Only surface is a toast. This is the most-clicked sync-repair action and it doesn't show up in Activity.
2. `StoresPanel.applyTagEdits` → `publish_tags_to_rekordbox` / `publish_tags_to_serato` — no Activity task (`StoresPanel.tsx:458-478`). Produces DB writes invisible to Task Center.
3. `src/lib/enrichment.ts` `applyTagEdits` calls publish_tags_to_* with no Activity — (`enrichment.ts:216-235`); Activity routing is left to individual callers and may be missing depending on the enrichment entry point.
4. `export_rekordbox_cleanup_xml` button — intentionally NOT routed through Activity (code comment on `HealthPanel.tsx:2279-2285` — "we do not extend stale paths"). Acknowledged, not a hole.

## Health ↔ Sync integration — disjoint

- **Health "Sync Conflicts" card does NOT navigate to SyncPanel.** It navigates to `health-metadata` drilldown inside HealthPanel (`HealthPanel.tsx:135`, RESULT_CARDS row).
- The drilldown calls its own commands: `get_metadata_issues` for the list (`HealthPanel.tsx:784`) and `get_sync_conflicts_detailed` for per-field drilldown (`HealthPanel.tsx:437`). Same code path as SyncPanel's conflict data in principle, but independent invocation.
- **Count is stale.** `healthCounts.metadata` comes from `get_last_analysis()` cached counts (`AppShell.tsx:347-351`). It is refreshed by `analyze_libraries` (line 909) or manual refresh — **not** by SyncPanel or by resolving an individual conflict. Resolve a conflict in the drilldown and the HealthPanel card number does NOT change until `onRefreshCounts` fires (`HealthPanel.tsx:506` does call it for batch resolve; single-row resolve does NOT call `onRefreshCounts` — `HealthPanel.tsx:712-743`).
- SyncPanel's own `already_synced` / add counts are fresh per scan, but live in a separate truth domain from Health's cached metadata score.

## Ambient coherence signal — **absent**

- Grep for `lastCleanSync|last_clean_sync|last_sync|lastSync|sync_ok|librariesInSync|coherence` in `src/` → zero matches. No persistence of "last clean sync timestamp" anywhere in the frontend.
- No AppShell chip (grep `chip|library-coherence|coherence-chip|in.sync` in AppShell.tsx → zero).
- SyncPanel idle state (`pick`) is neutral: copy reads "Find tracks that exist in one library but not the other, and sync them across" (line 230) + direction picker. Nothing reads the result of the last run — going back to `pick` clears `preview` and `result` (line 542). A user returning to the panel after a clean run sees nothing that says "you're clear".
- The only "in sync" moment is the transient Done stage headline (line 479) and Health's "Libraries in sync" copy on the `metadata` card when `counts.metadata === 0` (line 135, from stale cache).

## Stale-path residue

- **Confirmed**: `Export RB Cleanup XML` button still present in `HealthPanel.tsx:2296`, wired to `export_rekordbox_cleanup_xml` (line 2288). Registered in `lib.rs:5967` invoke_handler and implemented in `core/duplicate_commands.rs:222`. Comment at line 2279-2285 explicitly documents it as stale and NOT Activity-routed.
- **Other residue in the Sync/Health flow** (code-proven):
  - Silent-swallow of Serato crate-file write errors during sync (`lib.rs:5638-5639, 5645-5647`) — `let _ = std::fs::write(...)` / `rename(...)` swallows I/O failures so `result.playlists_synced` may overcount vs actual written crates.
  - `resolve_sync_conflict_inner` result shape for "both" path where RB succeeds in-tx but Serato fails: RB is rolled back, but the caller sees `{ok: errors.is_empty()}` → `ok: false`; the UI then shows `toast.error("Could not resolve conflict", ...)` — honest, not silent. Good.
  - The two normalization functions (`get_sync_conflicts_detailed_inner` lowercase vs `cross_library_sync_preview_inner` `normalize_path`) can disagree on edge paths, causing "conflicts" and "to-add" lists to reference the same track inconsistently. Not a "stale button" but a trust-seam in the user's face.
  - SyncPanel `pick` stage has no "last run was clean, N days ago" affordance — DJ lands on what reads like a tool that has never run.

## Trust risks specific to Sync (prioritized)

1. **Batch conflict resolve is not cross-ecosystem atomic** (`health_commands.rs:74-157`). RB commits, then Serato runs; if Serato partially fails, libraries can diverge. The single-row resolve does it correctly — the batch path does not. High-impact because this is the primary multi-track conflict workflow.
2. **Silent swallow on Serato playlist-sync writes** (`lib.rs:5638-5647`). `result.playlists_synced` can overstate success; errors never appear in the Done errors list.
3. **No ambient coherence signal**. After a successful sync, the user has no standing evidence the libraries are still clean until they re-scan. Every visit to Sync starts from zero.
4. **Health "Sync Conflicts" card uses stale cache for count**, live data for the drilldown. Single-row resolve does not refresh the count. User sees a number that disagrees with the list below it after resolving one row.
5. **Single-row conflict resolve bypasses Activity** (`HealthPanel.tsx:712-743`). Backup runs server-side but produces no Task Center record the DJ can go back to.
6. **`export_rekordbox_cleanup_xml` button is still user-clickable** with intent comment that says it's stale. DJs don't read source comments.
7. **Conflict model misses 5+ commonly-changed fields** (album, comment, label, remixer, year, rating) and treats "one side blank" as non-conflict. DJs who sort by comment or label won't see those conflicts at all.
8. **RB chunk-commit continues on per-row error** (`lib.rs:5731-5740`). Partial chunk is honest (errors listed) but confusing — a user may see "12 added" while only 11 are actually in master.db, with the 12th in the `errors` array.

## Runtime-proven vs code-proven vs not-observed

| Claim | Status |
|---|---|
| SyncPanel has 5 named stages + inline error surface | Code-proven |
| `cross_library_sync_execute` writes both ecosystems | Code-proven (`lib.rs:5532-5801`) |
| rekordbox uses DB-safe direct-write (not cleanup XML) | Code-proven (`lib.rs:5683-5740`; `tag_commands.rs:243-358`) |
| Serato write is atomic via tmp+rename | Code-proven (`lib.rs:5591-5594`; `tag_commands.rs:225-230`) |
| Backup-abort-on-fail before any write | Code-proven (`lib.rs:5571-5574, 5673-5676`; `tag_commands.rs:214, 251`; `sync_commands.rs:176, 222`) |
| Preview-before-apply gate exists | Code-proven (SyncPanel `confirmingSync` modal, line 548-585) |
| Partial-success routes to `markNeedsReview` for SyncPanel | Code-proven (line 152-167) |
| Single-row conflict resolve bypasses Activity | Code-proven (HealthPanel.tsx:712-743, no `activity.addTask`) |
| Batch resolve is NOT cross-ecosystem atomic | Code-proven (`health_commands.rs:87-157`) |
| `export_rekordbox_cleanup_xml` button still present and not Activity-routed | Code-proven (HealthPanel.tsx:2270-2297; grep) |
| No AppShell coherence chip / last-sync persistence | Code-proven (zero grep hits) |
| Health "Sync Conflicts" card count is stale-cached | Code-proven (AppShell.tsx:347-351; card uses `counts.metadata`) |
| Silent-swallow on Serato playlist/crate writes | Code-proven (lib.rs:5638-5647) |
| SyncPanel idle state has no "clear" affordance | Code-proven (no read of prior `result` in `pick` render) |
| Actual DB state after a real sync run | **Not observed** |
| Progress-event cadence under load | Not observed |
| User-visible timing of 30s scan timeout vs real library sizes | Not observed |
