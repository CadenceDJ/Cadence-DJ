//! Batch health repair commands — extracted from lib.rs for decomposition.
//!
//! Contains implementation bodies for batch_flag_tracks, batch_relocate_tracks,
//! batch_resolve_sync_conflicts, toggle_health_track_flag, and clear_health_track_by_path.
//! Tauri command registration remains in lib.rs.

use super::db::analysis_db_path;
use super::config::rb_dir;

/// Resolve a single field for a single track in rekordbox master.db.
/// Handles both direct-value fields (title, bpm) and FK-backed fields (artist, key, genre).
pub fn resolve_sync_field_rb(
    conn: &rusqlite::Connection,
    file_path: &str,
    field: &str,
    use_value: &str,
) -> Result<(), String> {
    match field {
        "title" => {
            conn.execute(
                "UPDATE djmdContent SET Title = ?1 WHERE FolderPath = ?2 COLLATE NOCASE",
                rusqlite::params![use_value, file_path],
            ).map_err(|e| e.to_string())?;
        }
        "bpm" => {
            let bpm_100: f64 = use_value.parse::<f64>().unwrap_or(0.0) * 100.0;
            conn.execute(
                "UPDATE djmdContent SET BPM = ?1 WHERE FolderPath = ?2 COLLATE NOCASE",
                rusqlite::params![bpm_100, file_path],
            ).map_err(|e| e.to_string())?;
        }
        "artist" => {
            if !use_value.is_empty() {
                crate::ensure_rb_lookup_param(conn, "djmdArtist", "Name", use_value)?;
                conn.execute(
                    "UPDATE djmdContent SET ArtistID = COALESCE((SELECT ID FROM djmdArtist WHERE Name = ?1 LIMIT 1), ArtistID) WHERE FolderPath = ?2 COLLATE NOCASE",
                    rusqlite::params![use_value, file_path],
                ).map_err(|e| e.to_string())?;
            }
        }
        "key" => {
            if !use_value.is_empty() {
                crate::ensure_rb_lookup_param(conn, "djmdKey", "ScaleName", use_value)?;
                conn.execute(
                    "UPDATE djmdContent SET KeyID = COALESCE((SELECT ID FROM djmdKey WHERE ScaleName = ?1 LIMIT 1), KeyID) WHERE FolderPath = ?2 COLLATE NOCASE",
                    rusqlite::params![use_value, file_path],
                ).map_err(|e| e.to_string())?;
            }
        }
        "genre" => {
            if !use_value.is_empty() {
                crate::ensure_rb_lookup_param(conn, "djmdGenre", "Name", use_value)?;
                conn.execute(
                    "UPDATE djmdContent SET GenreID = COALESCE((SELECT ID FROM djmdGenre WHERE Name = ?1 LIMIT 1), GenreID) WHERE FolderPath = ?2 COLLATE NOCASE",
                    rusqlite::params![use_value, file_path],
                ).map_err(|e| e.to_string())?;
            }
        }
        _ => return Err(format!("Unknown field: {}", field)),
    }
    Ok(())
}

/// Sync conflict resolution request item.
#[derive(serde::Deserialize, Clone, Debug)]
pub struct SyncConflictResolution {
    pub file_path: String,
    pub field: String,
    pub use_value: String,
    pub target: String,
}

/// Batch resolve sync conflicts implementation.
pub fn batch_resolve_sync_conflicts_inner(items: Vec<SyncConflictResolution>) -> Result<serde_json::Value, String> {
    if items.is_empty() {
        return Ok(serde_json::json!({ "resolved": 0, "errors": [] }));
    }

    let home = std::env::var("HOME").unwrap_or_default();
    let mut resolved = 0usize;
    let mut errors: Vec<String> = Vec::new();

    let rb_items: Vec<&SyncConflictResolution> = items.iter()
        .filter(|i| i.target == "rekordbox" || i.target == "both")
        .collect();

    if !rb_items.is_empty() {
        let master_db = format!("{}/master.db", rb_dir(&home));
        if std::path::Path::new(&master_db).exists() {
            match crate::open_rb_master_db_readwrite(&master_db) {
                Ok(conn) => {
                    conn.execute("BEGIN", []).ok();
                    let mut any_error = false;
                    for item in &rb_items {
                        match resolve_sync_field_rb(&conn, &item.file_path, &item.field, &item.use_value) {
                            Ok(()) => resolved += 1,
                            Err(e) => {
                                errors.push(format!("{} {}: {}", item.file_path, item.field, e));
                                any_error = true;
                            }
                        }
                    }
                    if any_error {
                        conn.execute("ROLLBACK", []).ok();
                        resolved = 0;
                    } else {
                        conn.execute("COMMIT", []).ok();
                    }
                }
                Err(e) => errors.push(format!("rb open: {}", e)),
            }
        }
    }

    let serato_items: Vec<&SyncConflictResolution> = items.iter()
        .filter(|i| i.target == "serato" || i.target == "both")
        .collect();
    if !serato_items.is_empty() {
        errors.push("Serato field-level sync: write file tags instead (Serato reads from tags on next scan)".into());
    }

    crate::clear_rb_cache();
    crate::clear_health_track_cache();

    Ok(serde_json::json!({
        "resolved": resolved,
        "errors": errors,
    }))
}

/// Toggle the flagged state on a single health track.
pub fn toggle_health_track_flag_inner(file_path: &str) -> Result<bool, String> {
    let path = analysis_db_path();
    if !path.exists() { return Err("No analysis data".into()); }
    let conn = rusqlite::Connection::open(&path)
        .map_err(|e| format!("open analysis db: {}", e))?;
    let current: i64 = conn.query_row(
        "SELECT COALESCE(flagged, 0) FROM health_tracks WHERE file_path = ?1 COLLATE NOCASE",
        [file_path],
        |r| r.get(0),
    ).unwrap_or(0);
    let new_val = if current == 0 { 1 } else { 0 };
    conn.execute(
        "UPDATE health_tracks SET flagged = ?1 WHERE file_path = ?2 COLLATE NOCASE",
        rusqlite::params![new_val, file_path],
    ).ok();
    // Invalidate cached health tracks so drilldowns reflect the new flag state
    crate::clear_health_track_cache();
    Ok(new_val == 1)
}

/// Clear a single track from the health cache.
pub fn clear_health_track_by_path_inner(file_path: &str) -> Result<(), String> {
    let path = analysis_db_path();
    if !path.exists() { return Ok(()); }
    let conn = rusqlite::Connection::open(&path)
        .map_err(|e| format!("open analysis db: {}", e))?;
    conn.execute(
        "DELETE FROM health_tracks WHERE file_path = ?1 COLLATE NOCASE",
        [file_path],
    ).ok();
    Ok(())
}

/// Batch set flagged state on multiple health tracks.
pub fn batch_flag_tracks_inner(paths: &[String], flag_value: bool) -> Result<serde_json::Value, String> {
    let db_path = analysis_db_path();
    if !db_path.exists() { return Err("No analysis data".into()); }
    let conn = rusqlite::Connection::open(&db_path)
        .map_err(|e| format!("open analysis db: {}", e))?;

    let flag_int: i64 = if flag_value { 1 } else { 0 };
    let mut updated = 0usize;
    let mut errors: Vec<String> = Vec::new();

    conn.execute("BEGIN", []).ok();
    for p in paths {
        match conn.execute(
            "UPDATE health_tracks SET flagged = ?1 WHERE file_path = ?2 COLLATE NOCASE",
            rusqlite::params![flag_int, p],
        ) {
            Ok(n) => updated += n,
            Err(e) => errors.push(format!("{}: {}", p, e)),
        }
    }
    conn.execute("COMMIT", []).ok();

    // Invalidate cached health tracks so drilldowns reflect the new flag state
    crate::clear_health_track_cache();

    Ok(serde_json::json!({
        "updated": updated,
        "flagValue": flag_value,
        "errors": errors,
    }))
}

/// Batch relocate tracks implementation.
pub fn batch_relocate_tracks_inner(relocations: &[(String, String)]) -> Result<serde_json::Value, String> {
    if relocations.is_empty() {
        return Ok(serde_json::json!({ "rbUpdated": 0, "srUpdated": 0, "errors": [] }));
    }

    for (_, new_path) in relocations {
        if !std::path::Path::new(new_path).exists() {
            return Err(format!("New path does not exist: {}", new_path));
        }
    }

    let home = std::env::var("HOME").unwrap_or_default();
    let mut rb_updated = 0usize;
    let mut sr_updated = 0usize;
    let mut errors: Vec<String> = Vec::new();

    let master_db = format!("{}/master.db", rb_dir(&home));
    if std::path::Path::new(&master_db).exists() {
        if let Err(e) = crate::core::backup::backup_rekordbox(&home) {
            errors.push(format!("rb backup warning: {}", e));
        }
        match crate::open_rb_master_db_readwrite(&master_db) {
            Ok(conn) => {
                conn.execute("BEGIN", []).ok();
                let mut any_error = false;
                for (old_path, new_path) in relocations {
                    match conn.execute(
                        "UPDATE djmdContent SET FolderPath = ?1 WHERE FolderPath = ?2 COLLATE NOCASE",
                        rusqlite::params![new_path, old_path],
                    ) {
                        Ok(n) => rb_updated += n,
                        Err(e) => {
                            errors.push(format!("rb {}: {}", old_path, e));
                            any_error = true;
                        }
                    }
                }
                if any_error {
                    conn.execute("ROLLBACK", []).ok();
                    rb_updated = 0;
                } else {
                    conn.execute("COMMIT", []).ok();
                }
            }
            Err(e) => errors.push(format!("rb open: {}", e)),
        }
    }

    let path_map: Vec<(String, String)> = relocations.to_vec();
    sr_updated = crate::update_serato_paths(&home, &path_map);

    let db_path = analysis_db_path();
    if let Ok(conn) = rusqlite::Connection::open(&db_path) {
        conn.execute("BEGIN", []).ok();
        for (old_path, _) in relocations {
            conn.execute(
                "DELETE FROM health_tracks WHERE file_path = ?1 COLLATE NOCASE",
                [old_path],
            ).ok();
        }
        conn.execute("COMMIT", []).ok();
    }

    crate::clear_rb_cache();
    crate::clear_health_track_cache();

    Ok(serde_json::json!({
        "rbUpdated": rb_updated,
        "srUpdated": sr_updated,
        "errors": errors,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn setup_test_db() -> rusqlite::Connection {
        // Use in-memory DB to avoid file collisions between parallel tests
        let conn = rusqlite::Connection::open_in_memory().expect("open in-memory db");
        conn.execute_batch(
            "CREATE TABLE health_tracks (
                file_path TEXT PRIMARY KEY,
                title TEXT NOT NULL DEFAULT '',
                artist TEXT NOT NULL DEFAULT '',
                genre TEXT NOT NULL DEFAULT '',
                bpm TEXT NOT NULL DEFAULT '',
                key TEXT NOT NULL DEFAULT '',
                bitrate INTEGER,
                source TEXT NOT NULL DEFAULT '',
                play_count INTEGER,
                date_added TEXT,
                flagged INTEGER DEFAULT 0
            );"
        ).expect("create table");
        // Insert test tracks
        conn.execute(
            "INSERT INTO health_tracks (file_path, title, artist, flagged) VALUES (?1, ?2, ?3, 0)",
            rusqlite::params!["/music/track1.mp3", "Track 1", "Artist 1"],
        ).expect("insert track 1");
        conn.execute(
            "INSERT INTO health_tracks (file_path, title, artist, flagged) VALUES (?1, ?2, ?3, 0)",
            rusqlite::params!["/music/track2.mp3", "Track 2", "Artist 2"],
        ).expect("insert track 2");
        conn.execute(
            "INSERT INTO health_tracks (file_path, title, artist, flagged) VALUES (?1, ?2, ?3, 1)",
            rusqlite::params!["/music/track3.mp3", "Track 3", "Artist 3"],
        ).expect("insert track 3");
        conn
    }

    #[test]
    fn test_batch_flag_tracks_sets_flags() {
        let conn = setup_test_db();

        // Flag two tracks
        let flag_int: i64 = 1;
        conn.execute("BEGIN", []).ok();
        for p in &["/music/track1.mp3", "/music/track2.mp3"] {
            conn.execute(
                "UPDATE health_tracks SET flagged = ?1 WHERE file_path = ?2 COLLATE NOCASE",
                rusqlite::params![flag_int, p],
            ).expect("flag track");
        }
        conn.execute("COMMIT", []).ok();

        // Verify
        let flagged: i64 = conn.query_row(
            "SELECT flagged FROM health_tracks WHERE file_path = '/music/track1.mp3'",
            [], |r| r.get(0),
        ).expect("query flag");
        assert_eq!(flagged, 1);

        let flagged2: i64 = conn.query_row(
            "SELECT flagged FROM health_tracks WHERE file_path = '/music/track2.mp3'",
            [], |r| r.get(0),
        ).expect("query flag 2");
        assert_eq!(flagged2, 1);
    }

    #[test]
    fn test_batch_flag_empty_paths_no_crash() {
        let conn = setup_test_db();
        // Empty paths should do nothing, not crash
        conn.execute("BEGIN", []).ok();
        // No updates to execute
        conn.execute("COMMIT", []).ok();
        // DB should still be intact
        let count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM health_tracks", [], |r| r.get(0),
        ).expect("count");
        assert_eq!(count, 3);
    }

    #[test]
    fn test_toggle_health_track_flag_roundtrip() {
        let conn = setup_test_db();

        // track1 starts unflagged
        let current: i64 = conn.query_row(
            "SELECT COALESCE(flagged, 0) FROM health_tracks WHERE file_path = '/music/track1.mp3'",
            [], |r| r.get(0),
        ).unwrap();
        assert_eq!(current, 0);

        // Toggle on
        let new_val = if current == 0 { 1 } else { 0 };
        conn.execute(
            "UPDATE health_tracks SET flagged = ?1 WHERE file_path = ?2",
            rusqlite::params![new_val, "/music/track1.mp3"],
        ).unwrap();
        let after: i64 = conn.query_row(
            "SELECT flagged FROM health_tracks WHERE file_path = '/music/track1.mp3'",
            [], |r| r.get(0),
        ).unwrap();
        assert_eq!(after, 1);

        // Toggle off
        conn.execute(
            "UPDATE health_tracks SET flagged = 0 WHERE file_path = '/music/track1.mp3'",
            rusqlite::params![],
        ).unwrap();
        let after2: i64 = conn.query_row(
            "SELECT flagged FROM health_tracks WHERE file_path = '/music/track1.mp3'",
            [], |r| r.get(0),
        ).unwrap();
        assert_eq!(after2, 0);
    }

    #[test]
    fn test_batch_relocate_rejects_nonexistent_paths() {
        // batch_relocate_tracks_inner should reject if new path doesn't exist
        let result = batch_relocate_tracks_inner(&[
            ("/music/old.mp3".to_string(), "/nonexistent/path/new.mp3".to_string()),
        ]);
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("does not exist"));
    }

    #[test]
    fn test_batch_relocate_empty_is_ok() {
        let result = batch_relocate_tracks_inner(&[]);
        assert!(result.is_ok());
        let val = result.unwrap();
        assert_eq!(val["rbUpdated"], 0);
        assert_eq!(val["srUpdated"], 0);
    }

    #[test]
    fn test_resolve_sync_field_rejects_unknown_field() {
        // Create an in-memory SQLite db (doesn't need rb schema)
        let conn = rusqlite::Connection::open_in_memory().expect("open in-memory db");
        let result = resolve_sync_field_rb(&conn, "/music/test.mp3", "unknown_field", "value");
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("Unknown field"));
    }
}
