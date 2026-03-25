//! Cadence-owned rekordbox database connection layer.
//!
//! Centralizes SC3/SC4 cipher compatibility detection, readonly/readwrite
//! connection opening, and transaction discipline for rekordbox master.db.
//!
//! Uses the bundled sqlcipher engine via rusqlite — no external CLI dependency.
//!
//! Contract: callers are responsible for backup-before-write. This module
//! never performs backups.

use rusqlite::{Connection, OpenFlags, Transaction};
use std::time::Duration;

use crate::RB_KEY;

// ── Public API ──────────────────────────────────────────────────

/// Open rekordbox master.db for read-only access.
/// SC3/SC4 cipher detection is fully internal.
pub fn open_readonly(path: &str) -> Result<Connection, String> {
    open_and_configure(path, OpenFlags::SQLITE_OPEN_READ_ONLY)
}

/// Open rekordbox master.db for read-write access.
/// SC3/SC4 cipher detection is fully internal.
/// Sets busy_timeout = 3000ms for lock handling.
///
/// Caller MUST handle backup-before-write externally.
pub fn open_readwrite(path: &str) -> Result<Connection, String> {
    let conn = open_and_configure(path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;

    conn.busy_timeout(Duration::from_millis(3000))
        .map_err(|e| format!("set busy_timeout: {}", e))?;

    Ok(conn)
}

/// Execute a closure within a real rusqlite transaction.
/// On Ok: commits. On Err: rolls back explicitly before returning the error.
///
/// The closure receives &Transaction, which Derefs to &Connection,
/// so conn.execute() / conn.query_row() work directly on it.
pub fn with_transaction<T, F>(conn: &mut Connection, f: F) -> Result<T, String>
where
    F: FnOnce(&Transaction) -> Result<T, String>,
{
    let tx = conn.transaction().map_err(|e| {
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
            // Transaction auto-rolls-back on drop, but explicit for clarity.
            // Ignore rollback errors — the original error is what matters.
            let _ = tx.rollback();
            Err(e)
        }
    }
}

// ── Internal ────────────────────────────────────────────────────

/// Open master.db with the given flags, detect SC3/SC4, configure connection.
/// Tries SC4 first (rekordbox 6.7+ / 7.x), falls back to SC3 (6.0–6.6).
///
/// Uses catch_unwind to prevent C-library aborts (in bundled sqlcipher)
/// from taking down the entire Tauri process.
fn open_and_configure(path: &str, flags: OpenFlags) -> Result<Connection, String> {
    // Wrap in catch_unwind — bundled sqlcipher's C code can abort on certain
    // error paths (e.g., threading violations, corrupt pages during concurrent access).
    // If the C library panics, we degrade gracefully instead of SIGABRTing.
    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        // Try SC4 first (native defaults)
        if let Ok(conn) = try_open_with_cipher(path, flags, None) {
            eprintln!("[rb_conn] opened {} (SC4)", path);
            return Ok(conn);
        }
        // Fall back to SC3
        if let Ok(conn) = try_open_with_cipher(path, flags, Some("3")) {
            eprintln!("[rb_conn] opened {} (SC3)", path);
            return Ok(conn);
        }
        Err("Could not decrypt master.db — unsupported rekordbox version or corrupted database".to_string())
    }));

    match result {
        Ok(inner) => inner,
        Err(_) => {
            eprintln!("[rb_conn] PANIC caught in open_and_configure for {} — returning error instead of aborting", path);
            Err("Database open failed unexpectedly — try closing rekordbox and restarting Cadence".to_string())
        }
    }
}

/// Attempt to open and decrypt master.db with a specific cipher compatibility mode.
/// If `compat` is None, uses SC4 defaults. If Some("3"), sets cipher_compatibility = 3.
fn try_open_with_cipher(
    path: &str,
    flags: OpenFlags,
    compat: Option<&str>,
) -> Result<Connection, String> {
    let conn = Connection::open_with_flags(path, flags)
        .map_err(|e| format!("open master.db: {}", e))?;

    if let Some(version) = compat {
        conn.pragma_update(None, "cipher_compatibility", version)
            .map_err(|e| format!("set cipher_compatibility: {}", e))?;
    }

    conn.pragma_update(None, "key", RB_KEY)
        .map_err(|e| format!("set key: {}", e))?;

    // Verify decryption succeeded
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM sqlite_master", [], |row| row.get(0))
        .map_err(|e| format!("verify decrypt: {}", e))?;

    if count > 0 {
        Ok(conn)
    } else {
        Err("decrypted but no tables found".to_string())
    }
}
