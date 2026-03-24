# Cadence Rekordbox Connection Layer — rb_conn v1

## Overview

A thin, Cadence-owned module (`src-tauri/src/core/rb_conn.rs`) that centralizes
rekordbox master.db connection lifecycle: cipher compatibility detection,
readonly/readwrite opening, and transaction discipline.

This is Step 1 of a staged migration that removes Cadence's dependency on the
external `sqlcipher` CLI binary for database writes. The bundled
`rusqlite` + `bundled-sqlcipher` crate (already proven for reads) becomes the
single engine for all rekordbox database access.

## Problem

Cadence currently has two separate code paths for rekordbox database access:

- **Reads** use `open_rb_master_db_readonly()` in lib.rs — bundled sqlcipher via
  rusqlite, no external dependency. Battle-tested.
- **Writes** shell out to an external `sqlcipher` CLI binary via
  `std::process::Command`. This requires `brew install sqlcipher`, uses string-
  concatenated SQL (injection risk mitigated by `sanitize_sql_string()`), and
  has a separate SC3/SC4 detection path (`detect_rb_cipher_compat()`) that
  duplicates the logic already in the read opener.

Six write callsites depend on the CLI path. If the CLI binary is missing, all
writes fail silently or with an unhelpful error.

## Goals

1. Centralize SC3/SC4 compatibility detection — one implementation, used by both
   reads and writes.
2. Centralize connection lifecycle — readonly and readwrite opens through a
   single internal flow.
3. Centralize transaction discipline — real rusqlite transaction handles with
   explicit rollback.
4. Remove the external `sqlcipher` CLI dependency for writes.
5. Enable parameterized queries (eliminating SQL injection surface).
6. Preserve maximum rekordbox compatibility — same cipher, same key, same page
   format.

## Non-Goals

- Full rekordbox module extraction (deferred — lib.rs callsites stay for now)
- Custom encrypted database engine or SQLCipher replacement
- Automatic backup inside rb_conn (caller's responsibility)
- Custom retry/reconnection logic
- Changes to frontend commands or response types

## Architecture

```
lib.rs (callsites)
  │
  ├── backup_rekordbox()          ← caller handles before write
  ├── rb_conn::open_readonly()    ← replaces open_rb_master_db_readonly()
  ├── rb_conn::open_readwrite()   ← replaces find_sqlcipher() + CLI
  ├── rb_conn::with_transaction() ← replaces "BEGIN; ... COMMIT;" strings
  ├── conn.execute(params![...])  ← replaces sanitize_sql_string() + format!()
  └── clear_rb_cache()            ← caller handles after write

core/rb_conn.rs (this module)
  │
  ├── open_readonly(path)         ← public
  ├── open_readwrite(path)        ← public
  ├── with_transaction(conn, f)   ← public
  └── open_and_configure(path, flags) ← internal
        │
        └── rusqlite + bundled-sqlcipher (unchanged dependency)
```

### Module placement

- **New file:** `src-tauri/src/core/rb_conn.rs`
- **Wire up:** Add `pub mod rb_conn;` to `src-tauri/src/core/mod.rs`
- **Sits alongside:** `core/rekordbox.rs` (types/parsing), `core/backup.rs`

### RB_KEY access

`RB_KEY` is currently a private `const` in `lib.rs`. To make it accessible from
`core/rb_conn.rs`:

- Add `pub(crate) const RB_KEY: &str = ...;` visibility (change from private to
  crate-visible). No behavioral change — the constant is compile-time and
  already embedded in the binary.
- rb_conn accesses it via `use crate::RB_KEY;`

---

## Step 1: rb_conn Module

### File: `src-tauri/src/core/rb_conn.rs`

#### Public API

```rust
use rusqlite::{Connection, OpenFlags, Transaction};

/// Open rekordbox master.db for read-only access.
/// SC3/SC4 cipher detection is fully internal.
/// Returns a configured, decrypted connection.
pub fn open_readonly(path: &str) -> Result<Connection, String>

/// Open rekordbox master.db for read-write access.
/// SC3/SC4 cipher detection is fully internal.
/// Sets busy_timeout = 3000ms for lock handling.
///
/// Contract: caller MUST handle backup-before-write externally.
/// This function never performs backups.
pub fn open_readwrite(path: &str) -> Result<Connection, String>

/// Execute a closure within a real rusqlite transaction.
/// Uses conn.transaction() for a proper Transaction handle.
/// On Ok(T): commits the transaction.
/// On Err: rolls back explicitly before returning the error.
///
/// The closure receives &Transaction, which Derefs to &Connection,
/// so conn.execute() / conn.query_row() work directly on it.
pub fn with_transaction<T, F>(conn: &mut Connection, f: F) -> Result<T, String>
where
    F: FnOnce(&Transaction) -> Result<T, String>
```

Note: `with_transaction` takes `&mut Connection` because `conn.transaction()`
requires `&mut self` in rusqlite.

#### Internal function

```rust
/// Internal — not public.
/// Opens master.db with the given flags, detects SC3/SC4, configures connection.
fn open_and_configure(path: &str, flags: OpenFlags) -> Result<Connection, String>
```

#### SC3/SC4 detection flow (inside `open_and_configure`)

1. Open connection with requested flags
2. `conn.pragma_update(None, "key", RB_KEY)` — set decryption key
3. `conn.query_row("SELECT COUNT(*) FROM sqlite_master", [], ...)` — verify
4. If count > 0: SC4 confirmed. Log `[rb_conn] opened {path} (SC4)`. Return.
5. If SC4 fails: drop connection, reopen with same flags
6. `conn.pragma_update(None, "cipher_compatibility", "3")` — set SC3 mode
7. `conn.pragma_update(None, "key", RB_KEY)` — set key
8. Verify again with SELECT COUNT(*)
9. If count > 0: SC3 confirmed. Log `[rb_conn] opened {path} (SC3)`. Return.
10. If both fail: return error "Could not decrypt master.db — unsupported
    rekordbox version or corrupted database"

For readwrite connections, after successful cipher detection:
- `conn.busy_timeout(std::time::Duration::from_millis(3000))` — use the
  rusqlite API method, not raw PRAGMA
- Cipher mode is logged for diagnostics but NOT exposed in the public API

#### with_transaction implementation

```rust
pub fn with_transaction<T, F>(conn: &mut Connection, f: F) -> Result<T, String>
where
    F: FnOnce(&Transaction) -> Result<T, String>,
{
    let tx = conn.transaction()
        .map_err(|e| {
            let msg = e.to_string();
            if msg.contains("locked") || msg.contains("busy") {
                format!("database is locked — is rekordbox running? ({})", msg)
            } else {
                format!("begin transaction: {}", msg)
            }
        })?;

    match f(&tx) {
        Ok(val) => {
            tx.commit().map_err(|e| format!("commit: {}", e))?;
            Ok(val)
        }
        Err(e) => {
            // Transaction drops and auto-rolls-back, but we are explicit
            // about the rollback for clarity. If rollback itself fails,
            // the drop will still attempt it.
            let _ = tx.rollback();
            Err(e)
        }
    }
}
```

Note on rollback: rusqlite's `Transaction` rolls back on drop if not committed.
The explicit `tx.rollback()` call is for clarity and logging. The `let _ =`
handles the case where rollback itself fails (connection severed, etc.) — the
original error from the closure is still returned.

#### Error approach

v1 uses `Result<_, String>` throughout, matching every existing tauri command in
the codebase. Error strings distinguish failure modes by message content:

- Open failure: `"open master.db: {detail}"`
- Cipher detection: `"Could not decrypt master.db — unsupported rekordbox version or corrupted database"`
- Lock/busy: `"database is locked — is rekordbox running? ({detail})"`
- Transaction begin/commit: `"begin transaction: {detail}"` / `"commit: {detail}"`
- SQL errors from callsites pass through rusqlite's error messages

No custom error enum in v1. If conversion friction arises in later tiers, we
upgrade then.

### Files touched in Step 1

| File | Change |
|------|--------|
| `src-tauri/src/core/rb_conn.rs` | **NEW** — module as specified above |
| `src-tauri/src/core/mod.rs` | Add `pub mod rb_conn;` |
| `src-tauri/src/lib.rs` | Change `const RB_KEY` to `pub(crate) const RB_KEY` |

### Verification — Step 1

- [ ] `cargo check` passes
- [ ] No new dependencies in Cargo.toml
- [ ] `RB_KEY` visibility is `pub(crate)`, not `pub`
- [ ] No existing behavior changed (no callsites migrated yet)
- [ ] Module compiles and is importable from lib.rs

---

## Step 2: Migrate Inline Field Edit

### Callsite: lib.rs ~L4270–4307

This is the single-field UPDATE path used by the health panel's inline edit
(title, BPM). It is the simplest write callsite — one UPDATE, one table, no FK
logic, no transaction needed.

### Current code (to be replaced)

```rust
if let Some(sqlcipher_bin) = find_sqlcipher() {
    let compat = detect_rb_cipher_compat(&sqlcipher_bin, &master_db);
    let col = match field.as_str() {
        "title" => "Title",
        "artist" => return Err("Artist update requires FK lookup — use batch edit instead".into()),
        "bpm" => "BPM",
        "key" => return Err("Key update requires FK lookup — use batch edit instead".into()),
        _ => return Err(format!("Unknown field: {}", field)),
    };
    let escaped_val = sanitize_sql_string(&use_value);
    let escaped_path = sanitize_sql_string(&file_path);
    let val_sql = if col == "BPM" {
        let bpm_100: f64 = use_value.parse::<f64>().unwrap_or(0.0) * 100.0;
        format!("{:.0}", bpm_100)
    } else {
        format!("'{}'", escaped_val)
    };
    let sql = format!(
        "{}PRAGMA key = \"{}\"; UPDATE djmdContent SET {} = {} WHERE FolderPath = '{}' COLLATE NOCASE;",
        compat, RB_KEY, col, val_sql, escaped_path
    );
    match std::process::Command::new(&sqlcipher_bin)
        .arg(&master_db).arg(&sql)
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .output()
    {
        Ok(r) if r.status.success() => {}
        Ok(r) => errors.push(format!("rb: {}", String::from_utf8_lossy(&r.stderr))),
        Err(e) => errors.push(format!("rb exec: {}", e)),
    }
} else {
    errors.push("sqlcipher not found".into());
}
```

### New code (replacement)

```rust
// Field→column mapping stays exactly as-is
let col = match field.as_str() {
    "title" => "Title",
    "artist" => return Err("Artist update requires FK lookup — use batch edit instead".into()),
    "bpm" => "BPM",
    "key" => return Err("Key update requires FK lookup — use batch edit instead".into()),
    _ => return Err(format!("Unknown field: {}", field)),
};

match core::rb_conn::open_readwrite(&master_db) {
    Ok(conn) => {
        let result = if col == "BPM" {
            // rekordbox stores BPM * 100
            let bpm_100: f64 = use_value.parse::<f64>().unwrap_or(0.0) * 100.0;
            conn.execute(
                &format!(
                    "UPDATE djmdContent SET {} = ?1 WHERE FolderPath = ?2 COLLATE NOCASE",
                    col
                ),
                rusqlite::params![bpm_100, file_path],
            )
        } else {
            conn.execute(
                &format!(
                    "UPDATE djmdContent SET {} = ?1 WHERE FolderPath = ?2 COLLATE NOCASE",
                    col
                ),
                rusqlite::params![use_value, file_path],
            )
        };
        match result {
            Ok(_) => {}
            Err(e) => errors.push(format!("rb: {}", e)),
        }
    }
    Err(e) => errors.push(e),
}
```

### Design notes — Step 2

- **Column name is NOT parameterized.** `col` is from a hardcoded match arm, not
  user input. It goes into the SQL string via `format!()`. Only the value and
  path are parameterized with `?1` / `?2`.
- **No transaction wrapper needed.** Single UPDATE auto-commits.
- **`sanitize_sql_string` is no longer called** from this path — params handle
  escaping. But the function is NOT removed from the codebase.
- **BPM multiplier logic preserved exactly** — `* 100.0` for rekordbox's
  internal format.
- **FK-field rejection preserved exactly** — artist and key still return errors
  directing user to batch edit.
- **Error collection pattern preserved** — errors push to `Vec<String>`, same
  as before.

### What stays untouched in Step 2

- Backup call before this block
- `clear_rb_cache()` / `clear_health_track_cache()` after
- Serato write block below
- Return value structure
- `find_sqlcipher()` — still exists, still used by other callsites
- `sanitize_sql_string()` — still exists, still used by other callsites

### SQL after parameterization

Title update:
```sql
UPDATE djmdContent SET Title = ?1 WHERE FolderPath = ?2 COLLATE NOCASE
-- ?1 = use_value (String)
-- ?2 = file_path (String)
```

BPM update:
```sql
UPDATE djmdContent SET BPM = ?1 WHERE FolderPath = ?2 COLLATE NOCASE
-- ?1 = bpm_100 (f64, already multiplied by 100)
-- ?2 = file_path (String)
```

### Files touched in Step 2

| File | Change |
|------|--------|
| `src-tauri/src/lib.rs` | Replace CLI block at ~L4270–4307 with rb_conn call |

### Verification — Step 2

- [ ] `cargo check` passes
- [ ] No `find_sqlcipher()` call in the inline field edit path
- [ ] No `Command::new` in the inline field edit path
- [ ] No `sanitize_sql_string()` in the inline field edit path
- [ ] `find_sqlcipher()` still exists and compiles (used by other callsites)
- [ ] Backup call before this block is unchanged
- [ ] `clear_rb_cache()` after is unchanged
- [ ] FK-field rejection ("artist", "key") behavior unchanged

---

## Step 3: Migrate relocate_track

### Callsite: lib.rs ~L4383–4408

Single UPDATE on `djmdContent.FolderPath`. Same pattern as Step 2 but
specifically exercises path values with special characters (spaces, unicode,
quotes) through parameterized queries.

### Current code (to be replaced)

```rust
if let Some(sqlcipher_bin) = find_sqlcipher() {
    if let Err(e) = backup_rekordbox(&home) {
        errors.push(format!("rb backup warning: {}", e));
    }
    let compat = detect_rb_cipher_compat(&sqlcipher_bin, &master_db);
    let old_esc = sanitize_sql_string(&old_path);
    let new_esc = sanitize_sql_string(&new_path);
    let sql = format!(
        "{}PRAGMA key = \"{}\"; UPDATE djmdContent SET FolderPath = '{}' WHERE FolderPath = '{}' COLLATE NOCASE;",
        compat, RB_KEY, new_esc, old_esc
    );
    match std::process::Command::new(&sqlcipher_bin)
        .arg(&master_db).arg(&sql)
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .output()
    {
        Ok(r) if r.status.success() => { rb_updated = true; }
        Ok(r) => { errors.push(format!("rb: {}", String::from_utf8_lossy(&r.stderr))); }
        Err(e) => { errors.push(format!("rb exec: {}", e)); }
    }
}
```

### New code (replacement)

```rust
if let Err(e) = backup_rekordbox(&home) {
    errors.push(format!("rb backup warning: {}", e));
}
match core::rb_conn::open_readwrite(&master_db) {
    Ok(conn) => {
        match conn.execute(
            "UPDATE djmdContent SET FolderPath = ?1 WHERE FolderPath = ?2 COLLATE NOCASE",
            rusqlite::params![new_path, old_path],
        ) {
            Ok(n) if n > 0 => { rb_updated = true; }
            Ok(_) => {} // no rows matched — path not in rekordbox
            Err(e) => errors.push(format!("rb: {}", e)),
        }
    }
    Err(e) => errors.push(format!("rb open: {}", e)),
}
```

### Design notes — Step 3

- **"No rows matched" is NOT an error.** `Ok(0)` means the path wasn't in
  rekordbox — this is expected behavior when relocating a track that only exists
  in Serato. Preserved exactly from current code (CLI version also silently
  succeeds with 0 rows).
- **Backup call moves OUTSIDE the `find_sqlcipher` guard.** Currently backup
  only runs if sqlcipher CLI is found. With rb_conn, backup always runs before
  the write attempt (sqlcipher is always available since it's bundled). This is
  strictly safer — the backup now happens even in cases where the CLI was
  previously missing.
- **No transaction wrapper needed.** Single UPDATE auto-commits.
- **`sanitize_sql_string` no longer called** — params handle path escaping.

### SQL after parameterization

```sql
UPDATE djmdContent SET FolderPath = ?1 WHERE FolderPath = ?2 COLLATE NOCASE
-- ?1 = new_path (String)
-- ?2 = old_path (String)
```

### Files touched in Step 3

| File | Change |
|------|--------|
| `src-tauri/src/lib.rs` | Replace CLI block at ~L4383–4408 with rb_conn call |

### Verification — Step 3

- [ ] `cargo check` passes
- [ ] No `find_sqlcipher()` call in the relocate_track rb path
- [ ] No `Command::new` in the relocate_track rb path
- [ ] No `sanitize_sql_string()` in the relocate_track rb path
- [ ] `rb_updated = true` only when rows > 0 (same behavior as before)
- [ ] `Ok(0)` is NOT treated as an error
- [ ] Backup call is preserved (now unconditional, which is safer)
- [ ] Serato relocate block below is untouched
- [ ] `clear_rb_cache()` / `clear_health_track_cache()` after are unchanged

---

## Deferred Work

The following items are explicitly NOT part of this spec. They will be addressed
in subsequent specs after Steps 1–3 are verified and stable.

### Future migration tiers (separate specs)

| Tier | Callsite | Complexity |
|------|----------|------------|
| 2 | `remove_rekordbox_track_refs_inner` (~L4543) | Multi-table DELETEs, first real `with_transaction` use |
| 3 | Consolidation path updates (~L5940) | Batch UPDATEs, scale testing |
| 4a | `publish_tags_to_rekordbox` (~L5262) | FK subquery params, most complex |
| 4b | Serato→RB sync (~L6650) | Multi-table INSERTs, UUID generation |

### Deferred removals (after ALL callsites migrate)

- `find_sqlcipher()` — kept until zero callsites use it
- `detect_rb_cipher_compat()` — kept until zero callsites use it
- `sanitize_sql_string()` — kept until grep confirms zero live callsites
- `check_sqlcipher_status()` — repurposed as diagnostics for bundled capability,
  not removed

### Deferred structural work

- Move `open_rb_master_db_readonly()` into rb_conn as `open_readonly` (after
  Tier 1 is proven)
- Extract higher-level rekordbox operations into `core/rekordbox.rs` (after all
  tiers complete)
- Custom error enum (if `Result<_, String>` becomes friction)
- Connection pooling / caching (if performance warrants it)

---

## Risks

| Risk | Likelihood | Mitigation |
|------|-----------|------------|
| Bundled sqlcipher readwrite behaves differently from CLI | Low — same engine, same cipher | Tier 1 proves this on simplest cases first |
| Parameterized COLLATE NOCASE behaves differently | Very low — standard SQLite | Verified by Step 2 and 3 on real master.db |
| `pub(crate)` on RB_KEY exposes it too broadly | Negligible — crate-internal only | Could use a getter function later if needed |
| Busy timeout (3s) is too short/long | Low | 3s matches typical file lock duration; adjustable later |
| Rekordbox rejects writes from bundled sqlcipher | Very low — identical page format | Backup-before-write ensures rollback path |

---

## Dependencies

- **No new crate dependencies.** `rusqlite` with `bundled-sqlcipher` feature is
  already in Cargo.toml.
- **No Cargo.toml changes.**
- **No frontend changes.**
- **No tauri command signature changes.**
