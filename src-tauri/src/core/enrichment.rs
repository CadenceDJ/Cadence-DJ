//! Metadata enrichment pipeline — suggestions, apply, audit.
//!
//! Stores enrichment suggestions (from AcoustID, service searches, etc.),
//! manages the preview→apply workflow, and maintains an immutable audit trail
//! of all applied changes.
//!
//! Safety rules (from proven Cadence behavior):
//! - Never auto-write — all suggestions shown as diff with per-field toggles
//! - Confidence visible — each suggested value shows confidence % and source
//! - Provider visible — user sees which service suggested what
//! - Preview before apply — same pattern as Health duplicate review
//! - Undo mindset — backup before writing, log what changed
//! - DJ derivative identity is sacred — edits are not originals
//! - Unresolved stays unresolved when confidence is weak

use super::db::{analysis_db_path, init_analysis_db};

// ── Types ───────────────────────────────────────────────────────

/// A single field-level enrichment suggestion.
#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct EnrichmentSuggestion {
    pub field: String,
    pub current_value: String,
    pub suggested_value: String,
    pub source_provider: String,
    pub confidence: f64,
    pub is_derivative_match: bool,
}

/// Which targets to write enriched tags to.
#[derive(serde::Deserialize, Clone, Debug)]
pub struct ApplyTargets {
    pub file_tags: bool,
    pub rekordbox_db: bool,
    pub serato_db: bool,
}

/// Result of applying enrichment to a single track.
#[derive(serde::Serialize, Clone, Debug)]
pub struct ApplyResult {
    pub file_tags_updated: bool,
    pub rekordbox_updated: bool,
    pub serato_updated: bool,
    pub errors: Vec<String>,
}

/// A record in the applied_enrichments audit trail.
#[derive(serde::Serialize, Clone, Debug)]
#[allow(dead_code)]
pub struct AppliedEnrichment {
    pub file_path: String,
    pub field: String,
    pub old_value: String,
    pub new_value: String,
    pub source_provider: String,
    pub applied_at: String,
}

// ── Schema ──────────────────────────────────────────────────────

/// Ensure enrichment tables exist in analysis.db (idempotent).
pub fn init_enrichment_tables(conn: &rusqlite::Connection) {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS enrichment_suggestions (
            file_path       TEXT NOT NULL,
            field           TEXT NOT NULL,
            current_value   TEXT NOT NULL DEFAULT '',
            suggested_value TEXT NOT NULL DEFAULT '',
            source_provider TEXT NOT NULL,
            confidence      REAL NOT NULL,
            is_derivative   INTEGER NOT NULL DEFAULT 0,
            created_at      TEXT NOT NULL DEFAULT (datetime('now')),
            PRIMARY KEY (file_path, field, source_provider)
        );
        CREATE TABLE IF NOT EXISTS applied_enrichments (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            file_path       TEXT NOT NULL,
            field           TEXT NOT NULL,
            old_value       TEXT,
            new_value       TEXT,
            source_provider TEXT,
            applied_at      TEXT NOT NULL DEFAULT (datetime('now'))
        );",
    )
    .ok();
}

// ── Suggestion Storage ──────────────────────────────────────────

/// Store an enrichment suggestion for a track.
#[allow(dead_code)]
pub fn store_suggestion(
    file_path: &str,
    field: &str,
    current_value: &str,
    suggested_value: &str,
    source_provider: &str,
    confidence: f64,
    is_derivative: bool,
) {
    let db_path = analysis_db_path();
    if let Ok(conn) = rusqlite::Connection::open(&db_path) {
        init_analysis_db(&conn);
        init_enrichment_tables(&conn);
        conn.execute(
            "INSERT OR REPLACE INTO enrichment_suggestions
             (file_path, field, current_value, suggested_value, source_provider, confidence, is_derivative)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            rusqlite::params![
                file_path,
                field,
                current_value,
                suggested_value,
                source_provider,
                confidence,
                is_derivative as i32
            ],
        )
        .ok();
    }
}

/// Load all enrichment suggestions for a track.
pub fn load_suggestions(file_path: &str) -> Vec<EnrichmentSuggestion> {
    let db_path = analysis_db_path();
    let conn = match rusqlite::Connection::open_with_flags(
        &db_path,
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
    ) {
        Ok(c) => c,
        Err(_) => return vec![],
    };
    init_enrichment_tables(&conn);

    let mut stmt = match conn.prepare(
        "SELECT field, current_value, suggested_value, source_provider, confidence, is_derivative
         FROM enrichment_suggestions WHERE file_path = ?1
         ORDER BY confidence DESC",
    ) {
        Ok(s) => s,
        Err(_) => return vec![],
    };

    stmt.query_map(rusqlite::params![file_path], |row| {
        Ok(EnrichmentSuggestion {
            field: row.get(0)?,
            current_value: row.get(1)?,
            suggested_value: row.get(2)?,
            source_provider: row.get(3)?,
            confidence: row.get(4)?,
            is_derivative_match: row.get::<_, i32>(5)? != 0,
        })
    })
    .map(|rows| rows.flatten().collect())
    .unwrap_or_default()
}

/// Clear suggestions for a track (e.g., after successful apply or re-analysis).
pub fn clear_suggestions(file_path: &str) {
    let db_path = analysis_db_path();
    if let Ok(conn) = rusqlite::Connection::open(&db_path) {
        conn.execute(
            "DELETE FROM enrichment_suggestions WHERE file_path = ?1",
            rusqlite::params![file_path],
        )
        .ok();
    }
}

// ── Audit Trail ─────────────────────────────────────────────────

/// Record an applied enrichment in the immutable audit trail.
pub fn log_applied_enrichment(
    file_path: &str,
    field: &str,
    old_value: &str,
    new_value: &str,
    source_provider: &str,
) {
    let db_path = analysis_db_path();
    if let Ok(conn) = rusqlite::Connection::open(&db_path) {
        init_analysis_db(&conn);
        init_enrichment_tables(&conn);
        conn.execute(
            "INSERT INTO applied_enrichments (file_path, field, old_value, new_value, source_provider)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            rusqlite::params![file_path, field, old_value, new_value, source_provider],
        )
        .ok();
    }
}

/// Load the audit trail for a track (most recent first).
#[allow(dead_code)]
pub fn load_audit_trail(file_path: &str) -> Vec<AppliedEnrichment> {
    let db_path = analysis_db_path();
    let conn = match rusqlite::Connection::open_with_flags(
        &db_path,
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
    ) {
        Ok(c) => c,
        Err(_) => return vec![],
    };

    let mut stmt = match conn.prepare(
        "SELECT file_path, field, old_value, new_value, source_provider, applied_at
         FROM applied_enrichments WHERE file_path = ?1
         ORDER BY applied_at DESC",
    ) {
        Ok(s) => s,
        Err(_) => return vec![],
    };

    stmt.query_map(rusqlite::params![file_path], |row| {
        Ok(AppliedEnrichment {
            file_path: row.get(0)?,
            field: row.get(1)?,
            old_value: row.get::<_, Option<String>>(2)?.unwrap_or_default(),
            new_value: row.get::<_, Option<String>>(3)?.unwrap_or_default(),
            source_provider: row.get::<_, Option<String>>(4)?.unwrap_or_default(),
            applied_at: row.get(5)?,
        })
    })
    .map(|rows| rows.flatten().collect())
    .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_suggestion_roundtrip() {
        // Use a temp DB for testing
        let dir = std::env::temp_dir().join("cadence_test_enrichment");
        let _ = std::fs::create_dir_all(&dir);
        let db_path = dir.join("test_enrichment.db");
        let _ = std::fs::remove_file(&db_path);

        let conn = rusqlite::Connection::open(&db_path).unwrap();
        init_enrichment_tables(&conn);

        // Store a suggestion
        conn.execute(
            "INSERT INTO enrichment_suggestions (file_path, field, current_value, suggested_value, source_provider, confidence, is_derivative)
             VALUES ('test.mp3', 'title', '', 'Strobe', 'acoustid', 0.95, 0)",
            [],
        ).unwrap();

        // Load it back
        let mut stmt = conn.prepare(
            "SELECT field, suggested_value, confidence FROM enrichment_suggestions WHERE file_path = 'test.mp3'",
        ).unwrap();
        let row = stmt.query_row([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, f64>(2)?,
            ))
        }).unwrap();

        assert_eq!(row.0, "title");
        assert_eq!(row.1, "Strobe");
        assert!((row.2 - 0.95).abs() < 0.001);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_audit_trail_insert() {
        let dir = std::env::temp_dir().join("cadence_test_audit");
        let _ = std::fs::create_dir_all(&dir);
        let db_path = dir.join("test_audit.db");
        let _ = std::fs::remove_file(&db_path);

        let conn = rusqlite::Connection::open(&db_path).unwrap();
        init_enrichment_tables(&conn);

        conn.execute(
            "INSERT INTO applied_enrichments (file_path, field, old_value, new_value, source_provider)
             VALUES ('test.mp3', 'title', 'Track 1', 'Strobe', 'acoustid')",
            [],
        ).unwrap();

        let count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM applied_enrichments WHERE file_path = 'test.mp3'",
            [],
            |row| row.get(0),
        ).unwrap();
        assert_eq!(count, 1);

        let _ = std::fs::remove_dir_all(&dir);
    }
}
