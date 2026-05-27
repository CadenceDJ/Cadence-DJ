//! Typed error envelope for IPC commands.
//!
//! Tauri serializes `Result<T, E>` via serde; the frontend receives the
//! `E` variant verbatim. Before this module, every command returned
//! `Result<T, String>`, so the frontend could only show the raw message
//! to the user — there was no way to discriminate "rekordbox is locked"
//! from "invalid path" from "out of disk space" without parsing strings.
//!
//! `CadenceError` is the serialized envelope: a tagged enum with a stable
//! shape (`{ kind, data }`) so the frontend can switch on `kind` and
//! render the right surface. Variants stay coarse — six are enough to
//! cover every IPC error class today; subdivide if a real consumer needs
//! finer granularity.
//!
//! Migration is gradual. Legacy commands still return `Result<T, String>`;
//! `impl From<CadenceError> for String` lets new error sites participate
//! without forcing every caller through a single refactor.

use serde::Serialize;
use std::fmt;

/// Serialized error envelope shared by all Tauri commands that opt in.
///
/// Frontend shape: `{ "kind": "RekordboxLocked", "data": { "detail": "..." } }`.
#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", content = "data")]
pub enum CadenceError {
    /// Input violation — bad shape, bad value, outside allowed range.
    Validation { field: String, reason: String },

    /// Referenced resource doesn't exist (path, track id, playlist name).
    NotFound { kind: String, identifier: String },

    /// Rekordbox owns the master.db file; the user must quit rekordbox.
    /// Distinguished because the UI shows a specific affordance for this.
    RekordboxLocked { detail: String },

    /// Filesystem or permission error during an IO operation.
    Io { context: String, source: String },

    /// Unclassified failure — surfaced verbatim. Prefer a specific variant
    /// when the failure mode is actually known.
    Internal { context: String },

    /// A panic was caught and surfaced (via the panic-hook bridge).
    Panicked { thread: String, location: String, payload: String },
}

impl CadenceError {
    /// Build a variant from a raw rusqlite / sqlcipher error message,
    /// promoting "database is locked / busy" strings to `RekordboxLocked`.
    /// Use at the boundary where DB errors are still typed as `String`.
    pub fn from_db_error(detail: impl Into<String>) -> Self {
        let detail = detail.into();
        let lower = detail.to_lowercase();
        // Narrow match to the verbatim sqlite error texts (and the
        // bundled-sqlcipher equivalents). Broader substrings like
        // "locked" alone would mis-classify unrelated errors such as
        // "file is locked by another process" or "device busy",
        // telling users to quit rekordbox when rekordbox isn't the
        // cause. Audit finding 2026-05-26.
        let is_rb_locked = lower.contains("database is locked")
            || lower.contains("database is busy")
            // SQLite SQLITE_BUSY / SQLITE_LOCKED error codes leak as
            // these phrases when stringified via rusqlite.
            || lower.contains("sqlite_busy")
            || lower.contains("sqlite_locked");
        if is_rb_locked {
            CadenceError::RekordboxLocked { detail }
        } else {
            CadenceError::Internal { context: detail }
        }
    }
}

impl fmt::Display for CadenceError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            CadenceError::Validation { field, reason } => {
                write!(f, "Invalid {field}: {reason}")
            }
            CadenceError::NotFound { kind, identifier } => {
                write!(f, "{kind} not found: {identifier}")
            }
            CadenceError::RekordboxLocked { detail } => {
                write!(
                    f,
                    "Rekordbox is using the library. Close rekordbox and try again. ({detail})"
                )
            }
            CadenceError::Io { context, source } => write!(f, "{context}: {source}"),
            CadenceError::Internal { context } => write!(f, "{context}"),
            CadenceError::Panicked { thread, location, payload } => write!(
                f,
                "Internal panic in {thread} at {location}: {payload}"
            ),
        }
    }
}

impl std::error::Error for CadenceError {}

/// Migration shim: lets new typed-error code interop with the legacy
/// `Result<T, String>` surface that most commands still use today.
/// Remove once every command returns `Result<T, CadenceError>`.
impl From<CadenceError> for String {
    fn from(e: CadenceError) -> String {
        e.to_string()
    }
}

impl From<std::io::Error> for CadenceError {
    fn from(e: std::io::Error) -> Self {
        CadenceError::Io {
            context: "io error".to_string(),
            source: e.to_string(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn db_error_locked_promotes_to_rekordbox_locked() {
        let e = CadenceError::from_db_error("database is locked");
        assert!(matches!(e, CadenceError::RekordboxLocked { .. }));
    }

    #[test]
    fn db_error_busy_promotes_to_rekordbox_locked() {
        let e = CadenceError::from_db_error("database is busy (5)");
        assert!(matches!(e, CadenceError::RekordboxLocked { .. }));
    }

    #[test]
    fn db_error_other_falls_to_internal() {
        let e = CadenceError::from_db_error("disk full");
        assert!(matches!(e, CadenceError::Internal { .. }));
    }

    #[test]
    fn serialized_shape_has_kind_and_data() {
        let e = CadenceError::Validation {
            field: "path".to_string(),
            reason: "outside allowed dir".to_string(),
        };
        let json = serde_json::to_string(&e).unwrap();
        assert!(json.contains("\"kind\":\"Validation\""));
        assert!(json.contains("\"field\":\"path\""));
    }

    #[test]
    fn display_for_rekordbox_locked_mentions_close() {
        let e = CadenceError::RekordboxLocked {
            detail: "code 5".to_string(),
        };
        let s = e.to_string();
        assert!(s.contains("Close rekordbox"));
    }
}
