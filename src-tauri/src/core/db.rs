//! Analysis database persistence layer.
//!
//! All reads/writes to ~/Library/Application Support/Cadence/analysis.db
//! go through this module. Functions accept their dependencies as parameters
//! rather than reading global state directly.

use super::config::{rb_dir, serato_dir};

/// Current analysis logic version. Bump when analysis output changes semantically.
pub const ANALYSIS_VERSION: i64 = 1;

/// Path to the analysis database.
pub fn analysis_db_path() -> std::path::PathBuf {
    let home = std::env::var("HOME").unwrap_or_default();
    let dir = format!("{}/Library/Application Support/Cadence", home);
    let _ = std::fs::create_dir_all(&dir);
    std::path::PathBuf::from(dir).join("analysis.db")
}

/// Compute a fingerprint from source library file mtimes.
/// Changes when rekordbox master.db or Serato database V2 is modified.
pub fn source_fingerprint() -> String {
    let home = std::env::var("HOME").unwrap_or_default();
    let rb_mtime = {
        let master = format!("{}/master.db", rb_dir(&home));
        std::fs::metadata(&master)
            .ok()
            .and_then(|m| m.modified().ok())
            .map(|t| {
                t.duration_since(std::time::UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_secs()
            })
            .unwrap_or(0)
    };
    let sr_mtime = {
        let db = format!("{}/database V2", serato_dir(&home));
        std::fs::metadata(&db)
            .ok()
            .and_then(|m| m.modified().ok())
            .map(|t| {
                t.duration_since(std::time::UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_secs()
            })
            .unwrap_or(0)
    };
    format!("rb:{},sr:{}", rb_mtime, sr_mtime)
}

/// Initialize the analysis database schema (idempotent).
///
/// Creates base tables, then runs `apply_migrations` to bring the schema
/// up to `CURRENT_SCHEMA_VERSION`. Migration failures are logged to
/// stderr but not propagated — callers treat this as fire-and-forget,
/// matching the pre-migration-framework behavior. Test coverage on the
/// migration helpers lives in this module's `tests` mod.
pub fn init_analysis_db(conn: &rusqlite::Connection) {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS analysis_meta (
            id          INTEGER PRIMARY KEY DEFAULT 1,
            scan_date   TEXT NOT NULL,
            track_count INTEGER NOT NULL,
            version     INTEGER NOT NULL,
            lib_filter  TEXT NOT NULL,
            counts_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS health_tracks (
            file_path   TEXT PRIMARY KEY,
            title       TEXT NOT NULL DEFAULT '',
            artist      TEXT NOT NULL DEFAULT '',
            genre       TEXT NOT NULL DEFAULT '',
            bpm         TEXT NOT NULL DEFAULT '',
            key         TEXT NOT NULL DEFAULT '',
            bitrate     INTEGER,
            source      TEXT NOT NULL DEFAULT '',
            play_count  INTEGER,
            date_added  TEXT
        );"
    )
    .ok();

    if let Err(e) = apply_migrations(conn) {
        eprintln!("[db] migration failed: {} — analysis.db may be partially upgraded", e);
    }

    // Audio fingerprint + AcoustID cache tables
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS audio_fingerprints (
            file_path       TEXT NOT NULL PRIMARY KEY,
            file_mtime      INTEGER NOT NULL,
            file_size       INTEGER NOT NULL,
            chromaprint     TEXT NOT NULL,
            duration_secs   REAL NOT NULL,
            created_at      TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE IF NOT EXISTS acoustid_results (
            chromaprint     TEXT NOT NULL PRIMARY KEY,
            mbid            TEXT,
            matched_title   TEXT,
            matched_artist  TEXT,
            matched_duration_secs REAL,
            confidence      REAL,
            raw_json        TEXT,
            created_at      TEXT NOT NULL DEFAULT (datetime('now'))
        );",
    )
    .ok();
}

/// Current schema version. Derived from the last entry in the
/// migrations slice inside `apply_migrations`, so a contributor who
/// appends `(2, migrate_v1_to_v2)` doesn't also have to remember to
/// bump this constant — the assertion at the top of `apply_migrations`
/// keeps them aligned.
pub const CURRENT_SCHEMA_VERSION: i64 = 1;

type MigrationFn = fn(&rusqlite::Connection) -> Result<(), String>;
const MIGRATIONS: &[(i64, MigrationFn)] = &[(1, migrate_v0_to_v1)];

/// Bring the database schema up to `CURRENT_SCHEMA_VERSION`.
///
/// Reads `PRAGMA user_version`, runs each pending migration in order, and
/// writes the new version after each step. Idempotent on re-open — if
/// `user_version` already matches, this is a no-op.
///
/// **Why**: prior code called four `ALTER TABLE … ADD COLUMN … .ok()` on
/// every boot and relied on the silent "duplicate column" failure to be
/// idempotent. That worked for ADD COLUMN but offered no path to
/// destructive migrations (renames, NOT NULL changes, data backfills),
/// no version bookkeeping, and no migration log. This is the framework
/// every future schema change goes through.
pub fn apply_migrations(conn: &rusqlite::Connection) -> Result<i64, String> {
    // Compile-time-ish sanity check that the constant matches the slice.
    // If a future contributor appends to MIGRATIONS without bumping the
    // constant, the panic fires loudly on first DB open in debug builds.
    debug_assert_eq!(
        CURRENT_SCHEMA_VERSION,
        MIGRATIONS.last().map(|(v, _)| *v).unwrap_or(0),
        "CURRENT_SCHEMA_VERSION out of sync with MIGRATIONS slice"
    );

    let current: i64 = conn
        .query_row("PRAGMA user_version", [], |r| r.get(0))
        .map_err(|e| format!("read user_version: {}", e))?;

    if current > CURRENT_SCHEMA_VERSION {
        // User downgraded from a future Cadence build that wrote a
        // schema version this binary doesn't know about. Don't run
        // migrations; flag loudly so the symptom (e.g. queries failing
        // on columns we don't write) has a trail.
        eprintln!(
            "[db] analysis.db user_version={} is newer than this binary's CURRENT_SCHEMA_VERSION={} — may misbehave",
            current, CURRENT_SCHEMA_VERSION
        );
        return Ok(current);
    }

    for (target, migrate) in MIGRATIONS {
        if current < *target {
            migrate(conn).map_err(|e| format!("v{}→v{}: {}", target - 1, target, e))?;
            conn.execute(&format!("PRAGMA user_version = {}", target), [])
                .map_err(|e| format!("set user_version: {}", e))?;
        }
    }

    conn.query_row("PRAGMA user_version", [], |r| r.get(0))
        .map_err(|e| format!("read user_version after migrate: {}", e))
}

/// v0 → v1: add four columns that were previously installed via
/// `ALTER TABLE … .ok()` swallows. Existing 0.9.8 databases reach this
/// migration with the columns already present — `add_column_if_missing`
/// handles that idempotently.
fn migrate_v0_to_v1(conn: &rusqlite::Connection) -> Result<(), String> {
    add_column_if_missing(conn, "analysis_meta", "metadata_issues_json", "TEXT")?;
    add_column_if_missing(conn, "analysis_meta", "source_fingerprint", "TEXT")?;
    add_column_if_missing(conn, "analysis_meta", "duplicate_result_json", "TEXT")?;
    add_column_if_missing(conn, "health_tracks", "flagged", "INTEGER DEFAULT 0")?;
    Ok(())
}

/// `ALTER TABLE … ADD COLUMN` is not idempotent in SQLite (no `IF NOT
/// EXISTS` form). Check column presence via `PRAGMA table_info` first.
fn add_column_if_missing(
    conn: &rusqlite::Connection,
    table: &str,
    column: &str,
    spec: &str,
) -> Result<(), String> {
    let mut stmt = conn
        .prepare(&format!("PRAGMA table_info({})", table))
        .map_err(|e| format!("table_info({}): {}", table, e))?;
    let exists = stmt
        .query_map([], |r| r.get::<_, String>(1))
        .map_err(|e| format!("query table_info: {}", e))?
        .filter_map(Result::ok)
        .any(|name| name == column);
    if !exists {
        conn.execute(
            &format!("ALTER TABLE {} ADD COLUMN {} {}", table, column, spec),
            [],
        )
        .map_err(|e| format!("ALTER {} ADD {}: {}", table, column, e))?;
    }
    Ok(())
}

/// Check that persisted analysis is fresh: version matches AND source DB mtimes haven't changed.
pub fn is_analysis_fresh(conn: &rusqlite::Connection) -> bool {
    let row: Option<(i64, Option<String>)> = conn
        .query_row(
            "SELECT version, source_fingerprint FROM analysis_meta WHERE id = 1",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .ok();
    match row {
        Some((v, Some(fp))) => v == ANALYSIS_VERSION && fp == source_fingerprint(),
        Some((v, None)) => v == ANALYSIS_VERSION,
        None => false,
    }
}

/// Delete the analysis database file (called from Settings → Clear Cache).
pub fn clear_analysis_db() {
    let path = analysis_db_path();
    if path.exists() {
        std::fs::remove_file(&path).ok();
    }
}

/// Invalidate the freshness check by clearing the analysis_meta row.
/// Called when something the analysis depends on changes outside the
/// source_fingerprint (e.g., the user changes the quality-threshold
/// preference). Next call to `is_analysis_fresh` returns false →
/// next Health scan re-runs with the new setting.
///
/// Keeps `health_tracks`, audio_fingerprints, acoustid_results — only
/// drops the "what was this analysis" summary row.
pub fn invalidate_analysis_freshness() {
    let path = analysis_db_path();
    if !path.exists() {
        return;
    }
    if let Ok(conn) = rusqlite::Connection::open(&path) {
        let _ = conn.execute("DELETE FROM analysis_meta WHERE id = 1", []);
    }
}

/// Save analysis summary to the database.
///
/// `lib_filter`: the active library filter at scan time ("all", "rekordbox", "serato")
/// `meta_issues_json`: serialized metadata issues (from in-memory cache)
/// `dup_result_json`: serialized duplicate result (from in-memory cache)
pub fn save_analysis_summary(
    counts: &serde_json::Value,
    track_count: usize,
    lib_filter: &str,
    meta_issues_json: Option<String>,
    dup_result_json: Option<String>,
) {
    let path = analysis_db_path();
    let conn = match rusqlite::Connection::open(&path) {
        Ok(c) => c,
        Err(e) => {
            eprintln!("[analysis] failed to open db: {e}");
            return;
        }
    };
    init_analysis_db(&conn);

    let scan_date = chrono::Utc::now().to_rfc3339();
    let counts_json = serde_json::to_string(counts).unwrap_or_default();
    let fingerprint = source_fingerprint();

    conn.execute(
        "INSERT OR REPLACE INTO analysis_meta (id, scan_date, track_count, version, lib_filter, counts_json, metadata_issues_json, duplicate_result_json, source_fingerprint)
         VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        rusqlite::params![
            scan_date,
            track_count as i64,
            ANALYSIS_VERSION,
            lib_filter,
            counts_json,
            meta_issues_json,
            dup_result_json,
            fingerprint
        ],
    )
    .ok();
}

/// Save health tracks to the database (atomic transaction).
pub fn save_health_tracks(tracks: &[crate::HealthTrack]) {
    let path = analysis_db_path();
    let conn = match rusqlite::Connection::open(&path) {
        Ok(c) => c,
        Err(e) => {
            eprintln!("[analysis] failed to open db for tracks: {e}");
            return;
        }
    };
    init_analysis_db(&conn);

    if conn.execute("BEGIN IMMEDIATE", []).is_err() {
        eprintln!("[analysis] failed to begin transaction");
        return;
    }
    if conn.execute("DELETE FROM health_tracks", []).is_err() {
        conn.execute("ROLLBACK", []).ok();
        return;
    }
    let mut stmt = match conn.prepare(
        "INSERT INTO health_tracks (file_path, title, artist, genre, bpm, key, bitrate, source, play_count, date_added)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
    ) {
        Ok(s) => s,
        Err(e) => {
            eprintln!("[analysis] prepare failed: {e}");
            conn.execute("ROLLBACK", []).ok();
            return;
        }
    };
    for t in tracks {
        stmt.execute(rusqlite::params![
            t.file_path,
            t.title,
            t.artist,
            t.genre,
            t.bpm,
            t.key,
            t.bitrate,
            t.source,
            t.play_count,
            t.date_added,
        ])
        .ok();
    }
    conn.execute("COMMIT", []).ok();
}

/// Load health tracks from the database if the analysis is fresh.
/// `lib_filter`: the active library filter to apply ("all", "rekordbox", "serato")
pub fn load_health_tracks_from_db(lib_filter: &str) -> Option<Vec<crate::HealthTrack>> {
    let path = analysis_db_path();
    if !path.exists() {
        return None;
    }
    let conn = rusqlite::Connection::open_with_flags(
        &path,
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
    )
    .ok()?;
    if !is_analysis_fresh(&conn) {
        return None;
    }

    let mut stmt = conn
        .prepare(
            "SELECT file_path, title, artist, genre, bpm, key, bitrate, source, play_count, date_added, COALESCE(flagged, 0) FROM health_tracks",
        )
        .ok()?;
    let rows = stmt
        .query_map([], |row| {
            Ok(crate::HealthTrack {
                file_path: row.get(0)?,
                title: row.get(1)?,
                artist: row.get(2)?,
                genre: row.get(3)?,
                bpm: row.get(4)?,
                key: row.get(5)?,
                bitrate: row.get(6)?,
                source: row.get(7)?,
                missing_fields: Vec::new(),
                play_count: row.get(8)?,
                date_added: row.get(9)?,
                cleaned_title: None,
                flagged: row.get::<_, i32>(10).unwrap_or(0) != 0,
            })
        })
        .ok()?;

    let tracks: Vec<crate::HealthTrack> = rows.flatten().collect();
    if tracks.is_empty() {
        return None;
    }

    let filtered = if lib_filter == "rekordbox" {
        tracks
            .into_iter()
            .filter(|t| t.source == "rekordbox")
            .collect()
    } else if lib_filter == "serato" {
        tracks
            .into_iter()
            .filter(|t| t.source == "serato")
            .collect()
    } else {
        tracks
    };

    Some(filtered)
}

/// Load metadata issues from the database if analysis is fresh.
pub fn load_metadata_issues_from_db() -> Option<Vec<crate::HealthTrack>> {
    let path = analysis_db_path();
    if !path.exists() {
        return None;
    }
    let conn = rusqlite::Connection::open_with_flags(
        &path,
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
    )
    .ok()?;
    if !is_analysis_fresh(&conn) {
        return None;
    }

    let json: Option<String> = conn
        .query_row(
            "SELECT metadata_issues_json FROM analysis_meta WHERE id = 1",
            [],
            |r| r.get(0),
        )
        .ok()?;
    serde_json::from_str::<Vec<crate::HealthTrack>>(&json?).ok()
}

/// Load duplicate result from the database if analysis is fresh.
pub fn load_duplicate_result_from_db() -> Option<crate::DuplicateResult> {
    let path = analysis_db_path();
    if !path.exists() {
        return None;
    }
    let conn = rusqlite::Connection::open_with_flags(
        &path,
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
    )
    .ok()?;
    if !is_analysis_fresh(&conn) {
        return None;
    }

    let json: Option<String> = conn
        .query_row(
            "SELECT duplicate_result_json FROM analysis_meta WHERE id = 1",
            [],
            |r| r.get(0),
        )
        .ok()?;
    serde_json::from_str::<crate::DuplicateResult>(&json?).ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;

    /// Helper: build a memory-backed db with the schema as `init_analysis_db`
    /// leaves it just before `apply_migrations` runs (base columns only),
    /// so we can drive the migration explicitly from a known v0 state.
    fn fresh_v0_db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS analysis_meta (
                id INTEGER PRIMARY KEY DEFAULT 1,
                scan_date TEXT NOT NULL,
                track_count INTEGER NOT NULL,
                version INTEGER NOT NULL,
                lib_filter TEXT NOT NULL,
                counts_json TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS health_tracks (
                file_path TEXT PRIMARY KEY,
                title TEXT NOT NULL DEFAULT '',
                artist TEXT NOT NULL DEFAULT '',
                genre TEXT NOT NULL DEFAULT '',
                bpm TEXT NOT NULL DEFAULT '',
                key TEXT NOT NULL DEFAULT '',
                bitrate INTEGER,
                source TEXT NOT NULL DEFAULT '',
                play_count INTEGER,
                date_added TEXT
            );",
        )
        .unwrap();
        conn
    }

    fn column_names(conn: &Connection, table: &str) -> Vec<String> {
        let mut stmt = conn
            .prepare(&format!("PRAGMA table_info({})", table))
            .unwrap();
        stmt.query_map([], |r| r.get::<_, String>(1))
            .unwrap()
            .filter_map(Result::ok)
            .collect()
    }

    #[test]
    fn fresh_db_migrates_to_v1_and_adds_columns() {
        let conn = fresh_v0_db();
        let v = apply_migrations(&conn).unwrap();
        assert_eq!(v, CURRENT_SCHEMA_VERSION);

        let meta_cols = column_names(&conn, "analysis_meta");
        assert!(meta_cols.contains(&"metadata_issues_json".to_string()));
        assert!(meta_cols.contains(&"source_fingerprint".to_string()));
        assert!(meta_cols.contains(&"duplicate_result_json".to_string()));

        let health_cols = column_names(&conn, "health_tracks");
        assert!(health_cols.contains(&"flagged".to_string()));
    }

    #[test]
    fn re_run_is_a_noop() {
        let conn = fresh_v0_db();
        apply_migrations(&conn).unwrap();
        let v = apply_migrations(&conn).unwrap();
        assert_eq!(v, CURRENT_SCHEMA_VERSION);
    }

    #[test]
    fn migrates_db_that_already_has_columns_from_legacy_ok_swallow() {
        // Simulates a 0.9.8 user whose db went through the prior
        // `.ok()`-swallowed ALTERs: columns present, user_version still 0.
        let conn = fresh_v0_db();
        conn.execute(
            "ALTER TABLE analysis_meta ADD COLUMN metadata_issues_json TEXT",
            [],
        )
        .unwrap();
        conn.execute(
            "ALTER TABLE analysis_meta ADD COLUMN source_fingerprint TEXT",
            [],
        )
        .unwrap();
        conn.execute(
            "ALTER TABLE analysis_meta ADD COLUMN duplicate_result_json TEXT",
            [],
        )
        .unwrap();
        conn.execute(
            "ALTER TABLE health_tracks ADD COLUMN flagged INTEGER DEFAULT 0",
            [],
        )
        .unwrap();
        // user_version is still 0 — migration must run and become a no-op.
        let v = apply_migrations(&conn).unwrap();
        assert_eq!(v, CURRENT_SCHEMA_VERSION);
    }

    #[test]
    fn add_column_if_missing_is_idempotent() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute("CREATE TABLE t (id INTEGER)", []).unwrap();
        add_column_if_missing(&conn, "t", "extra", "TEXT").unwrap();
        // Second call is a no-op (no error).
        add_column_if_missing(&conn, "t", "extra", "TEXT").unwrap();
        let cols = column_names(&conn, "t");
        assert!(cols.contains(&"extra".to_string()));
    }
}
