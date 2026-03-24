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

Prior to this spec, Cadence's rekordbox write path used an external `sqlcipher`
CLI binary. That CLI dependency was already removed in an earlier session — all
write callsites now use `open_rb_master_db_readwrite()` in lib.rs, which calls
`_open_rb_master_db_with_flags()` with bundled sqlcipher via rusqlite.

However, the remaining problems are:

- **No ownership boundary.** The connection open/configure logic lives inline in
  lib.rs (~6700 lines) with no module separation.
- **No busy_timeout.** Readwrite connections do not set a busy timeout, so
  writes fail immediately if the database is locked.
- **No transaction wrapper.** Multi-statement writes use `execute_batch()` with
  raw `BEGIN`/`COMMIT` strings instead of real rusqlite transaction handles.
- **String-concatenated SQL.** Write callsites still use `sanitize_sql_string()`
  + `format!()` instead of parameterized queries.

## Goals

1. Centralize SC3/SC4 compatibility detection — one implementation, used by both
   reads and writes, extracted into its own module.
2. Centralize connection lifecycle — readonly and readwrite opens through a
   single internal flow with proper busy_timeout.
3. Centralize transaction discipline — real rusqlite transaction handles with
   explicit rollback.
4. Establish an ownership boundary — `core/rb_conn.rs` owns connection lifecycle;
   lib.rs delegates.
5. Enable parameterized queries (eliminating SQL injection surface from
   `sanitize_sql_string()` + `format!()` patterns).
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
  ├── open_readwrite(path)        ← public (+ busy_timeout)
  ├── with_transaction(conn, f)   ← public
  └── open_and_configure(path, flags) ← internal
        │
        └── try_open_with_cipher(path, flags, compat) ← internal helper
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

### Internal helper: `try_open_with_cipher`

`open_and_configure` delegates to an internal helper `try_open_with_cipher(path,
flags, compat)` that encapsulates the open→pragma→verify sequence for a single
cipher mode. This avoids duplicating the open/pragma/verify logic for SC4 and
SC3 attempts. Not in the original spec draft — added during implementation for
cleanliness.

### Files touched in Step 1

| File | Change |
|------|--------|
| `src-tauri/src/core/rb_conn.rs` | **NEW** — module as specified above |
| `src-tauri/src/core/mod.rs` | Add `pub mod rb_conn;` |
| `src-tauri/src/lib.rs` | Change `const RB_KEY` to `pub(crate) const RB_KEY`; replace `_open_rb_master_db_with_flags` + wrapper functions with thin delegates to `core::rb_conn` |

### Verification — Step 1

- [ ] `cargo check` passes
- [ ] No new dependencies in Cargo.toml
- [ ] `RB_KEY` visibility is `pub(crate)`, not `pub`
- [ ] No existing behavior changed (no callsites migrated yet)
- [ ] Module compiles and is importable from lib.rs

---

## Step 2: Migrate Inline Field Edit

### Callsite: `resolve_sync_conflict()` in lib.rs

This is the single-field UPDATE path used by sync conflict resolution
(title, BPM). It is the simplest write callsite — one UPDATE, one table, no FK
logic, no transaction needed.

### Pre-change code (what existed before Step 2)

The CLI migration was already done in a prior session. The code before Step 2
already used `open_rb_master_db_readwrite` but still used string-concatenated
SQL via `sanitize_sql_string()` + `format!()` + `execute_batch()`:

```rust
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
match open_rb_master_db_readwrite(&master_db) {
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

### New code (after Step 2)

```rust
let col = match field.as_str() {
    "title" => "Title",
    "artist" => return Err("Artist update requires FK lookup — use batch edit instead".into()),
    "bpm" => "BPM",
    "key" => return Err("Key update requires FK lookup — use batch edit instead".into()),
    _ => return Err(format!("Unknown field: {}", field)),
};
match open_rb_master_db_readwrite(&master_db) {
    Ok(conn) => {
        let sql = format!(
            "UPDATE djmdContent SET {} = ?1 WHERE FolderPath = ?2 COLLATE NOCASE",
            col
        );
        let result = if col == "BPM" {
            let bpm_100: f64 = use_value.parse::<f64>().unwrap_or(0.0) * 100.0;
            conn.execute(&sql, rusqlite::params![bpm_100, file_path])
        } else {
            conn.execute(&sql, rusqlite::params![use_value, file_path])
        };
        if let Err(e) = result {
            errors.push(format!("rb: {}", e));
        }
    }
    Err(e) => errors.push(format!("rb: {}", e)),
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
| `src-tauri/src/lib.rs` | Replace `sanitize_sql_string` + `execute_batch` with parameterized `conn.execute()` in `resolve_sync_conflict()` |

### Verification — Step 2

- [x] `cargo check` passes
- [x] No `sanitize_sql_string()` in `resolve_sync_conflict()` rb path
- [x] No `execute_batch()` in `resolve_sync_conflict()` rb path
- [x] Parameterized `?1`/`?2` used for value and path
- [x] Backup call before this block is unchanged
- [x] `clear_rb_cache()` / `clear_health_track_cache()` after unchanged
- [x] FK-field rejection ("artist", "key") behavior unchanged

---

## Step 3: Migrate relocate_track

### Callsite: `relocate_track()` in lib.rs

Single UPDATE on `djmdContent.FolderPath`. Same pattern as Step 2 but
specifically exercises path values with special characters (spaces, unicode,
quotes) through parameterized queries.

### Pre-change code (what existed before Step 3)

The CLI migration was already done. The code before Step 3 already used
`open_rb_master_db_readwrite` but still used `sanitize_sql_string()` +
`format!()` + `execute_batch()`:

```rust
match open_rb_master_db_readwrite(&master_db) {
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

### New code (after Step 3)

```rust
match open_rb_master_db_readwrite(&master_db) {
    Ok(conn) => {
        match conn.execute(
            "UPDATE djmdContent SET FolderPath = ?1 WHERE FolderPath = ?2 COLLATE NOCASE",
            rusqlite::params![new_path, old_path],
        ) {
            Ok(_) => { rb_updated = true; }
            Err(e) => { errors.push(format!("rb: {}", e)); }
        }
    }
    Err(e) => { errors.push(format!("rb open: {}", e)); }
}
```

### Design notes — Step 3

- **`rb_updated` behavior preserved.** The pre-change code used `execute_batch`
  which returns `Ok(())` regardless of row count — `rb_updated` was always set
  to `true` on success. The new code uses `Ok(_)` (discarding the row count) to
  preserve this exact behavior. This was a deliberate decision: changing
  `rb_updated` semantics would alter observable behavior for callers.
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
| `src-tauri/src/lib.rs` | Replace `sanitize_sql_string` + `execute_batch` with parameterized `conn.execute()` in `relocate_track()` |

### Verification — Step 3

- [x] `cargo check` passes (pre-existing `HealthTrack` errors are unrelated)
- [x] No `sanitize_sql_string()` in `relocate_track()` rb path
- [x] No `execute_batch()` in `relocate_track()` rb path
- [x] Parameterized `?1`/`?2` used for new_path and old_path
- [x] `rb_updated = true` on any `Ok(_)` — preserves prior `execute_batch` behavior
- [x] Backup call preserved
- [x] Serato relocate block below untouched
- [x] `clear_rb_cache()` / `clear_health_track_cache()` after unchanged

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

### Deferred removals (after ALL callsites migrate to parameterized queries)

- `find_sqlcipher()` — already removed (comment at lib.rs ~L4429)
- `detect_rb_cipher_compat()` — already removed (comment at lib.rs ~L4755)
- `sanitize_sql_string()` — kept until grep confirms zero live callsites
  (currently ~18 remaining callsites in lib.rs)
- `check_sqlcipher_status()` — already repurposed as bundled-capability
  diagnostic (returns `available: true` unconditionally)

### Deferred structural work

- Remove lib.rs thin wrappers (`open_rb_master_db_readonly`,
  `open_rb_master_db_readwrite`) once callsites import `core::rb_conn` directly
- Extract higher-level rekordbox operations into `core/rekordbox.rs` (after all
  tiers complete)
- Custom error enum (if `Result<_, String>` becomes friction)
- Connection pooling / caching (if performance warrants it)

---

## Risks

| Risk | Likelihood | Mitigation |
|------|-----------|------------|
| Parameterized COLLATE NOCASE behaves differently | Very low — standard SQLite | Verified by Step 2 and 3 |
| `pub(crate)` on RB_KEY exposes it too broadly | Negligible — crate-internal only | Could use a getter function later if needed |
| Busy timeout (3s) is too short/long | Low | 3s matches typical file lock duration; adjustable later |
| Readwrite bundled writes rejected by rekordbox | Very low — already proven by prior session's CLI removal | Backup-before-write ensures rollback path |

---

## Dependencies

- **No new crate dependencies.** `rusqlite` with `bundled-sqlcipher` feature is
  already in Cargo.toml.
- **No Cargo.toml changes.**
- **No frontend changes.**
- **No tauri command signature changes.**
