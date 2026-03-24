# Bundled SQLCipher Writes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace every external sqlcipher CLI shell-out in rekordbox write paths with in-process bundled sqlcipher via rusqlite, eliminating the Homebrew dependency for writes.

**Architecture:** Add `open_rb_master_db(path, read_only)` that generalizes the existing readonly opener. Each CLI callsite swaps `Command::new(sqlcipher_bin).arg(sql)` for `conn.execute_batch(sql)` using identical SQL strings. Backup/error/rollback behavior is preserved exactly. CLI helper functions are kept during migration and removed in a separate final commit.

**Tech Stack:** Rust, rusqlite with `bundled-sqlcipher` (already in Cargo.toml)

---

## File Structure

**One file changes:** `src-tauri/src/lib.rs`

| Change | What |
|---|---|
| Add | `open_rb_master_db(path, read_only)` function (~40 lines) |
| Modify | `open_rb_master_db_readonly` → one-line delegate |
| Modify | 7 write-path CLI blocks → in-process `execute_batch` |
| Modify | `check_sqlcipher_status` → reflect bundled status |
| Remove (final commit) | `find_sqlcipher`, `detect_rb_cipher_compat` |

---

## Tasks

### Task 1: Add `open_rb_master_db` and delegate readonly

**Files:**
- Modify: `src-tauri/src/lib.rs:523-567`

- [ ] **Step 1: Add the generalized opener above `open_rb_master_db_readonly`**

Insert before line 523. This is the same SC4/SC3 probe logic, but accepts a `read_only` flag:

```rust
/// Open rekordbox master.db using bundled sqlcipher.
/// Auto-detects SC3 vs SC4 cipher format.
/// `read_only`: true for reads, false for writes.
fn open_rb_master_db(path: &str, read_only: bool) -> Result<rusqlite::Connection, String> {
    let flags = if read_only {
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY
    } else {
        rusqlite::OpenFlags::SQLITE_OPEN_READ_WRITE
    };

    // Try SC4 first (RB 6.7+ / 7.x)
    let conn = rusqlite::Connection::open_with_flags(path, flags)
        .map_err(|e| format!("open master.db: {}", e))?;
    conn.pragma_update(None, "key", RB_KEY)
        .map_err(|e| format!("set key: {}", e))?;
    if let Ok(count) = conn.query_row(
        "SELECT COUNT(*) FROM sqlite_master", [], |row| row.get::<_, i64>(0),
    ) {
        if count > 0 { return Ok(conn); }
    }
    drop(conn);

    // Fall back to SC3 (RB 6.0–6.6)
    let conn = rusqlite::Connection::open_with_flags(path, flags)
        .map_err(|e| format!("reopen for SC3: {}", e))?;
    conn.pragma_update(None, "cipher_compatibility", "3")
        .map_err(|e| format!("set SC3 compat: {}", e))?;
    conn.pragma_update(None, "key", RB_KEY)
        .map_err(|e| format!("set SC3 key: {}", e))?;
    let count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM sqlite_master", [], |row| row.get(0),
    ).map_err(|e| format!("SC3 decrypt also failed: {}", e))?;
    if count == 0 {
        return Err("master.db decrypted but contains no tables".into());
    }
    Ok(conn)
}
```

- [ ] **Step 2: Replace `open_rb_master_db_readonly` body with delegate**

```rust
fn open_rb_master_db_readonly(path: &str) -> Result<rusqlite::Connection, String> {
    open_rb_master_db(path, true)
}
```

- [ ] **Step 3: Verify**

Run: `cd /Users/nadim/Projects/Cadence-v0.8.1/src-tauri && cargo check`
Expected: PASS — no behavioral change yet

- [ ] **Step 4: Commit**

```bash
git add src-tauri/src/lib.rs
git commit -m "feat: add open_rb_master_db with read/write mode for bundled sqlcipher"
```

---

### Task 2: Migrate `resolve_sync_conflict` (W1 — single UPDATE, no transaction)

**Files:**
- Modify: `src-tauri/src/lib.rs:4269-4308`

- [ ] **Step 1: Replace the CLI block**

Replace the `if let Some(sqlcipher_bin) = find_sqlcipher() { ... } else { errors.push(...) }` block (lines ~4273-4307) with:

```rust
            match open_rb_master_db(&master_db, false) {
                Ok(conn) => {
                    let sql = format!(
                        "UPDATE djmdContent SET {} = {} WHERE FolderPath = '{}' COLLATE NOCASE;",
                        col, val_sql, escaped_path
                    );
                    if let Err(e) = conn.execute_batch(&sql) {
                        errors.push(format!("rb: {}", e));
                    }
                }
                Err(e) => errors.push(format!("rb: {}", e)),
            }
```

Keep all surrounding code (field matching, BPM×100 logic, Serato branch) unchanged.

- [ ] **Step 2: Verify**

Run: `cargo check`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src-tauri/src/lib.rs
git commit -m "feat: resolve_sync_conflict rb writes use bundled sqlcipher"
```

---

### Task 3: Migrate `relocate_track` (W2 — single UPDATE with backup)

**Files:**
- Modify: `src-tauri/src/lib.rs:4383-4408`

- [ ] **Step 1: Replace the CLI block**

Replace `if let Some(sqlcipher_bin) = find_sqlcipher() { ... }` (lines ~4386-4407) with:

```rust
        if let Err(e) = backup_rekordbox(&home) {
            errors.push(format!("rb backup warning: {}", e));
        }
        match open_rb_master_db(&master_db, false) {
            Ok(conn) => {
                let old_esc = sanitize_sql_string(&old_path);
                let new_esc = sanitize_sql_string(&new_path);
                let sql = format!(
                    "UPDATE djmdContent SET FolderPath = '{}' WHERE FolderPath = '{}' COLLATE NOCASE;",
                    new_esc, old_esc
                );
                match conn.execute_batch(&sql) {
                    Ok(_) => { rb_updated = true; }
                    Err(e) => { errors.push(format!("rb: {}", e)); }
                }
            }
            Err(e) => { errors.push(format!("rb open: {}", e)); }
        }
```

- [ ] **Step 2: Verify**

Run: `cargo check`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src-tauri/src/lib.rs
git commit -m "feat: relocate_track rb writes use bundled sqlcipher"
```

---

### Task 4: Migrate `remove_rekordbox_track_refs_inner` (W3 — batched DELETEs in transaction)

**Files:**
- Modify: `src-tauri/src/lib.rs:4591-4642`

- [ ] **Step 1: Replace the CLI block**

Replace from `let sqlcipher_bin = find_sqlcipher()...` through `clear_rb_cache();` (lines ~4592-4641) with:

```rust
    // 3. Delete from master.db using bundled sqlcipher
    let master_db = format!("{}/master.db", rb_dir(&home));
    if std::path::Path::new(&master_db).exists() {
        let conn = open_rb_master_db(&master_db, false)
            .map_err(|e| format!("Cannot open master.db for write: {}", e))?;

        let mut delete_stmts: Vec<String> = Vec::new();
        for p in &paths_set {
            let escaped = sanitize_sql_string(p);
            delete_stmts.push(format!(
                "DELETE FROM djmdSongPlaylist WHERE ContentID IN (SELECT ID FROM djmdContent WHERE FolderPath = '{}' COLLATE NOCASE);",
                escaped
            ));
            delete_stmts.push(format!(
                "DELETE FROM djmdCue WHERE ContentID IN (SELECT ID FROM djmdContent WHERE FolderPath = '{}' COLLATE NOCASE);",
                escaped
            ));
            delete_stmts.push(format!(
                "DELETE FROM djmdContent WHERE FolderPath = '{}' COLLATE NOCASE;",
                escaped
            ));
        }

        let full_sql = format!("BEGIN TRANSACTION; {} COMMIT;", delete_stmts.join(" "));
        conn.execute_batch(&full_sql)
            .map_err(|e| format!("Rekordbox track removal failed: {}", e))?;

        clear_rb_cache();
    }
```

- [ ] **Step 2: Verify**

Run: `cargo check`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src-tauri/src/lib.rs
git commit -m "feat: remove_rekordbox_track_refs_inner uses bundled sqlcipher"
```

---

### Task 5: Migrate `publish_tags_to_rekordbox` (W4 — INSERTs + UPDATEs + total_changes)

**Files:**
- Modify: `src-tauri/src/lib.rs:5271-5446`

- [ ] **Step 1: Replace from `let sqlcipher_bin = find_sqlcipher()...` through the return**

Replace lines ~5271-5446. Keep the SQL-building logic (insert_stmts, update_stmts) unchanged.
Replace the CLI execution and stdout parsing:

```rust
    let conn = open_rb_master_db(&master_db, false)
        .map_err(|e| format!("Cannot open master.db for write: {}", e))?;

    let full_sql = format!(
        "BEGIN TRANSACTION; {} {} COMMIT;",
        insert_stmts.join(" "),
        update_stmts.join(" ")
    );
    conn.execute_batch(&full_sql)
        .map_err(|e| format!("Rekordbox publish failed: {}", e))?;

    let total_changes: i64 = conn.query_row(
        "SELECT total_changes()", [], |row| row.get(0),
    ).unwrap_or(0);
    let updated = (total_changes as usize)
        .saturating_sub(insert_stmts.len())
        .min(paths_set.len());

    clear_rb_cache();

    let not_found = paths_set.len().saturating_sub(updated);
    Ok(PublishTagsResult { updated, not_found, errors })
```

- [ ] **Step 2: Verify**

Run: `cargo check`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src-tauri/src/lib.rs
git commit -m "feat: publish_tags_to_rekordbox uses bundled sqlcipher"
```

---

### Task 6: Migrate `consolidation_execute` (W5 — batched UPDATE FolderPath)

**Files:**
- Modify: `src-tauri/src/lib.rs:5940-5998`

- [ ] **Step 1: Replace the `match find_sqlcipher()` block**

Replace the entire `match find_sqlcipher() { Some(...) => { ... }, None => { ... } }` with:

```rust
                    // Backup before modifying
                    if let Err(e) = backup_rekordbox(&home) {
                        result.errors.push(ConsolidationError {
                            path: None, source: Some("rekordbox".into()),
                            error: format!("Backup failed — skipping rb path update: {}", e),
                        });
                    } else {
                        match open_rb_master_db(&master_db, false) {
                            Ok(conn) => {
                                let mut update_stmts: Vec<String> = Vec::new();
                                for (old_path, new_path) in &path_map {
                                    let old_escaped = sanitize_sql_string(old_path);
                                    let new_escaped = sanitize_sql_string(new_path);
                                    update_stmts.push(format!(
                                        "UPDATE djmdContent SET FolderPath = '{}' WHERE FolderPath = '{}' COLLATE NOCASE;",
                                        new_escaped, old_escaped
                                    ));
                                }
                                let full_sql = format!(
                                    "BEGIN TRANSACTION; {} COMMIT;",
                                    update_stmts.join(" ")
                                );
                                match conn.execute_batch(&full_sql) {
                                    Ok(_) => {
                                        result.rekordbox_updated = path_map.len();
                                    }
                                    Err(e) => {
                                        result.errors.push(ConsolidationError {
                                            path: None, source: Some("rekordbox".into()),
                                            error: format!("sqlcipher path update failed: {}", e),
                                        });
                                    }
                                }
                            }
                            Err(e) => {
                                result.errors.push(ConsolidationError {
                                    path: None, source: Some("rekordbox".into()),
                                    error: format!("Cannot open master.db: {}", e),
                                });
                            }
                        }
                    }
```

- [ ] **Step 2: Verify**

Run: `cargo check`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src-tauri/src/lib.rs
git commit -m "feat: consolidation_execute rb writes use bundled sqlcipher"
```

---

### Task 7: Migrate `cross_library_sync_execute` tracks (W6 — chunked INSERTs + total_changes)

**Files:**
- Modify: `src-tauri/src/lib.rs:6616-6706`

- [ ] **Step 1: Replace the CLI block**

Replace from `let sqlcipher_bin = find_sqlcipher()...` (line ~6616) through `clear_rb_cache();` (line ~6705). Keep the stmts-building loop unchanged. Replace CLI execution:

```rust
                let conn = open_rb_master_db(&master_db, false)
                    .map_err(|e| format!("Cannot open master.db: {}", e))?;

                for chunk in tracks_to_add.chunks(100) {
                    let mut stmts: Vec<String> = Vec::new();
                    // ... existing stmts building loop unchanged ...

                    if !stmts.is_empty() {
                        let full_sql = format!(
                            "BEGIN TRANSACTION; {} COMMIT;",
                            stmts.join(" ")
                        );
                        match conn.execute_batch(&full_sql) {
                            Ok(_) => {
                                let tc: i64 = conn.query_row(
                                    "SELECT total_changes()", [], |row| row.get(0),
                                ).unwrap_or(0);
                                result.added_to_rekordbox += tc as usize;
                            }
                            Err(e) => {
                                result.errors.push(format!("RB batch error: {}", e));
                            }
                        }
                    }
                }
                clear_rb_cache();
```

- [ ] **Step 2: Verify**

Run: `cargo check`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src-tauri/src/lib.rs
git commit -m "feat: cross_library_sync track adds use bundled sqlcipher"
```

---

### Task 8: Migrate `cross_library_sync_execute` playlists (W7 — per-playlist INSERTs)

**Files:**
- Modify: `src-tauri/src/lib.rs:6714-6790`

- [ ] **Step 1: Replace the CLI block**

Replace the `if let Some(ref sqlcipher_bin) = find_sqlcipher() { ... }` block with:

```rust
                match open_rb_master_db(&master_db, false) {
                    Ok(conn) => {
                        for diff in &preview.playlist_diffs {
                            // ... existing stmts building logic unchanged ...

                            let full_sql = format!(
                                "BEGIN TRANSACTION; {} COMMIT;",
                                stmts.join(" ")
                            );
                            match conn.execute_batch(&full_sql) {
                                Ok(_) => { result.playlists_synced += 1; }
                                Err(e) => {
                                    result.errors.push(format!(
                                        "Playlist '{}' sync error: {}", diff.source_name, e
                                    ));
                                }
                            }
                        }
                    }
                    Err(e) => result.errors.push(format!("Cannot open master.db for playlist sync: {}", e)),
                }
```

- [ ] **Step 2: Verify**

Run: `cargo check`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src-tauri/src/lib.rs
git commit -m "feat: cross_library_sync playlist sync uses bundled sqlcipher"
```

---

### Task 9: Update `check_sqlcipher_status` diagnostic

**Files:**
- Modify: `src-tauri/src/lib.rs:4429-4438`

- [ ] **Step 1: Update to reflect bundled status**

```rust
#[tauri::command]
fn check_sqlcipher_status() -> serde_json::Value {
    let home = std::env::var("HOME").unwrap_or_default();
    let master_path = format!("{}/master.db", rb_dir(&home));
    let rb_found = std::path::Path::new(&master_path).exists();
    let can_open = if rb_found {
        open_rb_master_db_readonly(&master_path).is_ok()
    } else {
        false
    };
    serde_json::json!({
        "available": true,
        "bundled": true,
        "rekordboxFound": rb_found,
        "canOpen": can_open,
    })
}
```

- [ ] **Step 2: Verify**

Run: `cargo check`
Expected: PASS

- [ ] **Step 3: Verify no remaining live CLI write references**

Run: `grep -n 'Command::new.*sqlcipher\|find_sqlcipher()' src-tauri/src/lib.rs | grep -v '^\s*//' | grep -v '^[0-9]*:fn '`
Expected: Only the function definitions of `find_sqlcipher` and `detect_rb_cipher_compat` — no call sites.

- [ ] **Step 4: Commit**

```bash
git add src-tauri/src/lib.rs
git commit -m "feat: check_sqlcipher_status reflects bundled sqlcipher — no CLI needed"
```

---

### Task 10: Full build verification (DO NOT remove dead helpers yet)

- [ ] **Step 1: Full cargo build**

Run: `cd /Users/nadim/Projects/Cadence-v0.8.1/src-tauri && cargo build`
Expected: PASS

- [ ] **Step 2: Confirm no live CLI references remain**

Run: `grep -n 'find_sqlcipher()\b' src-tauri/src/lib.rs | grep -v '^\s*//' | grep -v '^[0-9]*:fn \|^[0-9]*:.*let available'`
Expected: Zero lines (the `check_sqlcipher_status` no longer calls it)

Run: `grep -n 'detect_rb_cipher_compat' src-tauri/src/lib.rs | grep -v '^\s*//' | grep -v '^[0-9]*:fn '`
Expected: Zero lines

- [ ] **Step 3: Commit verified state**

```bash
git add -A
git commit -m "Alpha 0.8.0: All rekordbox writes use bundled sqlcipher — verified"
```

- [ ] **Step 4: Recommend dead helper cleanup as separate follow-up**

After verification, the following functions are dead and can be removed in a follow-up commit:
- `find_sqlcipher` (~25 lines)
- `detect_rb_cipher_compat` (~40 lines)

This should be a separate commit so the migration commit is clean and reviewable on its own.
