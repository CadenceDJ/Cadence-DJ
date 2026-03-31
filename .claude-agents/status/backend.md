# Backend Status — B5 Low Quality Replacement Audit

**Agent:** backend (cadence:1.3)
**Status:** COMPLETE → WAIT
**Date:** 2026-04-01

---

## Task: B5 — Audit Low Quality replacement workflow

### Command: `replace_audio_file_inner` (health_commands.rs:336)

**What it does:**
1. Validates new file exists and is a recognized audio format
2. Backs up RB + Serato databases
3. Trashes old file via system trash (recoverable)
4. Updates RB `djmdContent.FolderPath` from old → new path
5. Updates Serato `database V2` + Subcrates paths via binary rewrite
6. Clears health_tracks cache entry for the old path
7. Clears RB + health track caches

**Cue points / beatgrids / loops:** PRESERVED automatically. RB stores cues in `djmdCue` linked via `ContentID` FK to `djmdContent.ID`. The `replace_audio_file_inner` only updates `FolderPath`, not `ID`, so all cue/loop/beatgrid references survive. Serato stores cue data inside the audio file's ID3 tags (GEOB frames) — if the new file already has Serato markers they'll be used; if not, the DJ would need to re-set them.

### Write-Safety Bugs Found and Fixed

**1. Backup failures continued (HIGH) — lines 358-363**
- Both `backup_rekordbox` and `backup_serato` failures pushed warnings but proceeded to trash the old file and update DBs
- If backup fails and then the path update corrupts the DB, the DJ has no recovery
- **Fix:** Both backups now abort via `?` — no file operations without a safety net

**2. RB path update not transactional (MEDIUM) — lines 388-392**
- Single `UPDATE` ran outside a transaction. Low risk for a single statement, but inconsistent with the hardened pattern in B1/B2/B3
- **Fix:** Wrapped in BEGIN/COMMIT with ROLLBACK on failure

### What's NOT a Bug

- **Old file trashed before DB updated:** This ordering is acceptable because (a) trash is recoverable, (b) the new file already exists at `new_path`, and (c) DB update only changes which path the track points to. Even if DB update fails, the DJ still has both files on disk.
- **No Serato cue migration:** By design — Serato cue data lives in file ID3 tags, not the binary DB. If the new file has different cue points, that's expected behavior.

### Files Changed

- `src-tauri/src/core/health_commands.rs` — `replace_audio_file_inner()` backup abort + RB transaction

### Verification

- `cargo check` — clean (28 pre-existing warnings, 0 errors)
- `cargo test` — 56 passed, 0 failed
- Commit: `c179573` (prior), B5 fix not yet committed

### What the Frontend Needs for Batch HQ Replace

The backend command `replace_audio_file` exists and works for **single-file replacement** (old_path → new_path). What's missing for the Low Quality drilldown:

1. **File picker integration** — frontend needs to let the DJ browse for the HQ replacement file per track
2. **Batch wrapper** — no `batch_replace_audio_files` command exists; frontend would need to call `replace_audio_file` in a loop (or backend adds a batch variant)
3. **Provider-assisted discovery** — no "find HQ version" feature exists (would need Beatport/store integration to suggest purchases or match local HQ copies)
4. **Local scan** — no "scan my folders for higher-quality duplicates of this track" exists

These are all feature work, not bugs. The single-file replacement command is solid.
