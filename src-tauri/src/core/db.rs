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
    // Migrations: add columns if missing (idempotent)
    conn.execute(
        "ALTER TABLE analysis_meta ADD COLUMN metadata_issues_json TEXT",
        [],
    )
    .ok();
    conn.execute(
        "ALTER TABLE analysis_meta ADD COLUMN source_fingerprint TEXT",
        [],
    )
    .ok();
    conn.execute(
        "ALTER TABLE analysis_meta ADD COLUMN duplicate_result_json TEXT",
        [],
    )
    .ok();
    conn.execute(
        "ALTER TABLE health_tracks ADD COLUMN flagged INTEGER DEFAULT 0",
        [],
    )
    .ok();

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
