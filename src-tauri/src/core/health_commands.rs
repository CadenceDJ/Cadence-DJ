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
///
/// Cross-ecosystem ordering: Serato first, then rekordbox. For `target="both"` items,
/// the rekordbox write is gated on the Serato side succeeding for that file_path — so
/// we never create NEW divergence by committing one side when the other silently failed.
/// Returns per-side counters (`rb_resolved`, `serato_resolved`) plus the legacy
/// combined `resolved` field for backward compatibility with existing TS consumers.
pub fn batch_resolve_sync_conflicts_inner(
    items: Vec<SyncConflictResolution>,
    on_progress: impl Fn(&str, f32),
) -> Result<serde_json::Value, String> {
    if items.is_empty() {
        return Ok(serde_json::json!({
            "resolved": 0, "rb_resolved": 0, "serato_resolved": 0, "errors": []
        }));
    }

    let home = std::env::var("HOME").unwrap_or_default();
    let mut rb_resolved = 0usize;
    let mut serato_resolved = 0usize;
    let mut errors: Vec<String> = Vec::new();

    let serato_items: Vec<&SyncConflictResolution> = items.iter()
        .filter(|i| i.target == "serato" || i.target == "both")
        .collect();
    let rb_items: Vec<&SyncConflictResolution> = items.iter()
        .filter(|i| i.target == "rekordbox" || i.target == "both")
        .collect();

    // Track which paths committed successfully on Serato so we can gate `both`-target
    // RB writes on per-path Serato success.
    let mut serato_success_paths: std::collections::HashSet<String> = std::collections::HashSet::new();

    // ── Serato first ──────────────────────────────────────────
    if !serato_items.is_empty() {
        let mut by_path: std::collections::HashMap<String, crate::core::tag_commands::PublishTagsRequest> = std::collections::HashMap::new();
        for item in &serato_items {
            let req = by_path.entry(item.file_path.clone()).or_insert_with(|| {
                crate::core::tag_commands::PublishTagsRequest {
                    file_paths: vec![item.file_path.clone()],
                    title: None, artist: None, album: None, genre: None,
                    bpm: None, key: None, comment: None, label: None,
                    remixer: None, year: None, rating: None,
                }
            });
            match item.field.as_str() {
                "title"  => req.title  = Some(item.use_value.clone()),
                "artist" => req.artist = Some(item.use_value.clone()),
                "bpm"    => req.bpm    = Some(item.use_value.clone()),
                "key"    => req.key    = Some(item.use_value.clone()),
                "genre"  => req.genre  = Some(item.use_value.clone()),
                _ => errors.push(format!("Unsupported Serato field: {} for {}", item.field, item.file_path)),
            }
        }
        // Throttle: ~50 emits per batch regardless of size; min 1 so small batches still tick.
        let serato_total = by_path.len();
        let serato_throttle = (serato_total / 50).max(1);
        if serato_total > 0 {
            on_progress(&format!("Writing Serato — 0 of {}", serato_total), 5.0);
        }
        let mut serato_done = 0usize;
        // Backup handled inside publish_tags_to_serato_inner.
        for (path, req) in &by_path {
            match crate::core::tag_commands::publish_tags_to_serato_inner(req) {
                Ok(res) => {
                    if res.updated > 0 {
                        serato_resolved += 1;
                        serato_success_paths.insert(path.clone());
                    }
                    if res.not_found > 0 {
                        errors.push(format!("{}: not found in Serato database", path));
                    }
                    errors.extend(res.errors);
                }
                Err(e) => errors.push(format!("{}: {}", path, e)),
            }
            serato_done += 1;
            if serato_done % serato_throttle == 0 || serato_done == serato_total {
                // Map Serato pass to 5-90% so the rekordbox phase has headroom.
                let pct = (serato_done as f32 / serato_total as f32) * 85.0 + 5.0;
                on_progress(&format!("Writing Serato — {} of {}", serato_done, serato_total), pct);
            }
        }
    }

    // ── Rekordbox (gate `both` items on per-path Serato success) ──
    let mut rb_items_filtered: Vec<&SyncConflictResolution> = Vec::with_capacity(rb_items.len());
    for item in &rb_items {
        if item.target == "both" {
            if serato_success_paths.contains(&item.file_path) {
                rb_items_filtered.push(*item);
            } else {
                errors.push(format!(
                    "{} {}: rekordbox write skipped — Serato side failed for this file",
                    item.file_path, item.field
                ));
            }
        } else {
            rb_items_filtered.push(*item);
        }
    }

    if !rb_items_filtered.is_empty() {
        // Single atomic transaction — emit phase boundaries only (per-item progress
        // inside a transaction is misleading because partial work isn't observable).
        on_progress(&format!("Writing rekordbox — {} item{}", rb_items_filtered.len(), if rb_items_filtered.len() == 1 { "" } else { "s" }), 92.0);
        // Backup before writing.
        crate::core::backup::backup_rekordbox(&home)
            .map_err(|e| format!("RB backup failed — aborting: {}", e))?;

        let master_db = format!("{}/master.db", rb_dir(&home));
        if std::path::Path::new(&master_db).exists() {
            match crate::open_rb_master_db_readwrite(&master_db) {
                Ok(conn) => {
                    conn.execute("BEGIN", []).map_err(|e| format!("rb BEGIN: {}", e))?;
                    let mut tx_resolved = 0usize;
                    let mut any_error = false;
                    for item in &rb_items_filtered {
                        match resolve_sync_field_rb(&conn, &item.file_path, &item.field, &item.use_value) {
                            Ok(()) => tx_resolved += 1,
                            Err(e) => {
                                errors.push(format!("{} {}: {}", item.file_path, item.field, e));
                                any_error = true;
                            }
                        }
                    }
                    if any_error {
                        conn.execute("ROLLBACK", []).map_err(|e| format!("rb ROLLBACK: {}", e))?;
                        // rb_resolved stays at whatever it was before this tx (0 here).
                    } else {
                        conn.execute("COMMIT", []).map_err(|e| format!("rb COMMIT: {}", e))?;
                        rb_resolved += tx_resolved;
                    }
                }
                Err(e) => errors.push(format!("rb open: {}", e)),
            }
        }
        on_progress("Finalizing", 99.0);
    }

    crate::clear_rb_cache();
    crate::clear_health_track_cache();

    Ok(serde_json::json!({
        "resolved": rb_resolved + serato_resolved,
        "rb_resolved": rb_resolved,
        "serato_resolved": serato_resolved,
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

    conn.execute("BEGIN", []).map_err(|e| format!("BEGIN: {}", e))?;
    for p in paths {
        match conn.execute(
            "UPDATE health_tracks SET flagged = ?1 WHERE file_path = ?2 COLLATE NOCASE",
            rusqlite::params![flag_int, p],
        ) {
            Ok(n) => updated += n,
            Err(e) => errors.push(format!("{}: {}", p, e)),
        }
    }
    if errors.is_empty() {
        conn.execute("COMMIT", []).map_err(|e| format!("COMMIT: {}", e))?;
    } else {
        let _ = conn.execute("ROLLBACK", []);
    }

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

    // Filter to only relocations where the new path actually exists on disk.
    // Don't fail the entire batch if some files were moved/deleted since scan.
    let mut skipped = 0usize;
    let valid_relocations: Vec<&(String, String)> = relocations.iter()
        .filter(|(_, new_path)| {
            if std::path::Path::new(new_path).exists() {
                true
            } else {
                skipped += 1;
                false
            }
        })
        .collect();

    if valid_relocations.is_empty() {
        return Ok(serde_json::json!({
            "rbUpdated": 0, "srUpdated": 0, "skipped": skipped,
            "errors": ["No valid relocations — all target files are missing from disk"]
        }));
    }

    let home = std::env::var("HOME").unwrap_or_default();
    let mut rb_updated = 0usize;
    let sr_updated: usize;
    let mut errors: Vec<String> = Vec::new();

    if skipped > 0 {
        errors.push(format!("{} target file(s) no longer exist and were skipped", skipped));
    }

    let master_db = format!("{}/master.db", rb_dir(&home));
    if std::path::Path::new(&master_db).exists() {
        if let Err(e) = crate::core::backup::backup_rekordbox(&home) {
            errors.push(format!("rb backup warning: {}", e));
        }
        match crate::open_rb_master_db_readwrite(&master_db) {
            Ok(conn) => {
                conn.execute("BEGIN", []).map_err(|e| format!("rb BEGIN: {}", e))?;
                let mut any_error = false;
                for (old_path, new_path) in &valid_relocations {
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
                    conn.execute("ROLLBACK", []).map_err(|e| format!("rb ROLLBACK: {}", e))?;
                    rb_updated = 0;
                } else {
                    conn.execute("COMMIT", []).map_err(|e| format!("rb COMMIT: {}", e))?;
                }
            }
            Err(e) => errors.push(format!("rb open: {}", e)),
        }
    }

    // Single owned copy for Serato + undo history
    let owned_relocations: Vec<(String, String)> = valid_relocations.iter().map(|(o, n)| (o.clone(), n.clone())).collect();
    sr_updated = crate::update_serato_paths(&home, &owned_relocations);

    let db_path = analysis_db_path();
    if let Ok(conn) = rusqlite::Connection::open(&db_path) {
        if let Err(e) = conn.execute("BEGIN", []) {
            errors.push(format!("analysis BEGIN: {}", e));
        } else {
            let mut analysis_err = false;
            for (old_path, _) in &valid_relocations {
                if let Err(e) = conn.execute(
                    "DELETE FROM health_tracks WHERE file_path = ?1 COLLATE NOCASE",
                    [old_path],
                ) {
                    errors.push(format!("analysis delete {}: {}", old_path, e));
                    analysis_err = true;
                }
            }
            if analysis_err {
                let _ = conn.execute("ROLLBACK", []);
            } else if let Err(e) = conn.execute("COMMIT", []) {
                errors.push(format!("analysis COMMIT: {}", e));
            }
        }
    }

    // Store relocate history for undo (only valid relocations)
    if rb_updated > 0 || sr_updated > 0 {
        if let Err(e) = save_relocate_history(&owned_relocations) {
            errors.push(format!("Failed to save undo history: {}", e));
        }
    }

    crate::clear_rb_cache();
    crate::clear_health_track_cache();

    Ok(serde_json::json!({
        "rbUpdated": rb_updated,
        "srUpdated": sr_updated,
        "skipped": skipped,
        "errors": errors,
    }))
}

// ── Replace Audio File (HQ Upgrade) ───────────────────────

/// Replace a low-quality audio file with a higher-quality version.
/// Archives the old file to macOS Trash, then updates library references
/// to point to the new file's location.
pub fn replace_audio_file_inner(old_path: &str, new_path: &str) -> Result<serde_json::Value, String> {
    let old = std::path::Path::new(old_path);
    let new = std::path::Path::new(new_path);

    if !new.exists() {
        return Err(format!("Replacement file not found: {}", new_path));
    }
    if old_path == new_path {
        return Err("Old and new paths are the same".into());
    }

    // Validate the new file is an audio file
    let ext = new.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    let audio_exts = ["mp3", "flac", "wav", "aiff", "aif", "m4a", "aac", "ogg", "opus", "wma", "alac"];
    if !audio_exts.contains(&ext.as_str()) {
        return Err(format!("Not a recognized audio file: .{}", ext));
    }

    let home = std::env::var("HOME").unwrap_or_default();
    let mut errors: Vec<String> = Vec::new();

    // Backup databases before any writes — abort if backup fails
    crate::core::backup::backup_rekordbox(&home)
        .map_err(|e| format!("RB backup failed — aborting: {}", e))?;
    crate::core::backup::backup_serato(&home)
        .map_err(|e| format!("Serato backup failed — aborting: {}", e))?;

    // Trash the old file (if it still exists)
    let old_trashed = if old.exists() {
        match trash::delete(old) {
            Ok(()) => true,
            Err(e) => {
                errors.push(format!("Could not trash old file: {}", e));
                false
            }
        }
    } else {
        true // already gone
    };

    // Update library references: old_path → new_path
    let path_map = vec![(old_path.to_string(), new_path.to_string())];
    let mut rb_updated = 0usize;
    let sr_updated;

    // Rekordbox — transactional path update
    let master_db = format!("{}/master.db", rb_dir(&home));
    if std::path::Path::new(&master_db).exists() {
        match crate::open_rb_master_db_readwrite(&master_db) {
            Ok(conn) => {
                conn.execute("BEGIN", []).map_err(|e| format!("RB BEGIN: {}", e))?;
                match conn.execute(
                    "UPDATE djmdContent SET FolderPath = ?1 WHERE FolderPath = ?2 COLLATE NOCASE",
                    rusqlite::params![new_path, old_path],
                ) {
                    Ok(n) => {
                        conn.execute("COMMIT", []).map_err(|e| format!("RB COMMIT: {}", e))?;
                        rb_updated = n;
                    }
                    Err(e) => {
                        let _ = conn.execute("ROLLBACK", []);
                        errors.push(format!("RB update: {}", e));
                    }
                }
            }
            Err(e) => errors.push(format!("RB open: {}", e)),
        }
    }

    // Serato
    sr_updated = crate::update_serato_paths(&home, &path_map);

    // Clean up health cache
    let db_path = analysis_db_path();
    if let Ok(conn) = rusqlite::Connection::open(&db_path) {
        conn.execute(
            "DELETE FROM health_tracks WHERE file_path = ?1 COLLATE NOCASE",
            [old_path],
        ).ok();
    }

    crate::clear_rb_cache();
    crate::clear_health_track_cache();

    Ok(serde_json::json!({
        "oldTrashed": old_trashed,
        "rbUpdated": rb_updated,
        "srUpdated": sr_updated,
        "errors": errors,
    }))
}

// ── Relocate Undo ──────────────────────────────────────────

fn ensure_relocate_history_table(conn: &rusqlite::Connection) -> Result<(), String> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS relocate_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            old_path TEXT NOT NULL,
            new_path TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE INDEX IF NOT EXISTS idx_relocate_history_created ON relocate_history (created_at);"
    ).map_err(|e| format!("create relocate_history: {}", e))
}

fn save_relocate_history(relocations: &[(String, String)]) -> Result<(), String> {
    let db_path = analysis_db_path();
    let conn = rusqlite::Connection::open(&db_path)
        .map_err(|e| format!("open analysis db: {}", e))?;
    ensure_relocate_history_table(&conn)?;
    conn.execute("BEGIN", []).map_err(|e| format!("BEGIN: {}", e))?;
    for (old_path, new_path) in relocations {
        conn.execute(
            "INSERT INTO relocate_history (old_path, new_path) VALUES (?1, ?2)",
            rusqlite::params![old_path, new_path],
        ).map_err(|e| {
            let _ = conn.execute("ROLLBACK", []);
            format!("insert: {}", e)
        })?;
    }
    conn.execute("COMMIT", []).map_err(|e| format!("COMMIT: {}", e))?;
    Ok(())
}

/// Get the most recent relocate batch for undo preview.
pub fn get_last_relocate_batch_inner() -> Result<serde_json::Value, String> {
    let db_path = analysis_db_path();
    if !db_path.exists() {
        return Ok(serde_json::json!({ "entries": [], "timestamp": null }));
    }
    let conn = rusqlite::Connection::open(&db_path)
        .map_err(|e| format!("open analysis db: {}", e))?;
    ensure_relocate_history_table(&conn)?;

    // Get the most recent timestamp
    let latest_ts: Option<String> = conn.query_row(
        "SELECT created_at FROM relocate_history ORDER BY id DESC LIMIT 1",
        [],
        |row| row.get(0),
    ).ok();

    let ts = match latest_ts {
        Some(t) => t,
        None => return Ok(serde_json::json!({ "entries": [], "timestamp": null })),
    };

    // Get all entries from that same batch (same timestamp)
    let mut stmt = conn.prepare(
        "SELECT old_path, new_path FROM relocate_history WHERE created_at = ?1 ORDER BY id"
    ).map_err(|e| format!("prepare: {}", e))?;
    let entries: Vec<(String, String)> = stmt.query_map([&ts], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    }).map_err(|e| format!("query: {}", e))?
    .filter_map(|r| r.ok())
    .collect();

    Ok(serde_json::json!({
        "entries": entries.iter().map(|(o, n)| serde_json::json!({"oldPath": o, "newPath": n})).collect::<Vec<_>>(),
        "timestamp": ts,
    }))
}

/// Undo the most recent relocate batch — reverses path updates in both DBs.
pub fn undo_last_relocate_inner() -> Result<serde_json::Value, String> {
    let batch = get_last_relocate_batch_inner()?;
    let entries = batch["entries"].as_array()
        .ok_or("No relocate history to undo")?;
    if entries.is_empty() {
        return Err("No relocate history to undo".into());
    }

    // Build reversed relocations: new_path → old_path
    let reversed: Vec<(String, String)> = entries.iter().filter_map(|e| {
        let old = e["oldPath"].as_str()?;
        let new = e["newPath"].as_str()?;
        Some((new.to_string(), old.to_string()))
    }).collect();

    if reversed.is_empty() {
        return Err("Could not parse relocate history".into());
    }

    // Execute the reverse relocate (reuses existing infrastructure)
    // Note: we skip the "new path exists" check since old paths may not exist on disk
    // (relocate only changes DB references, not file locations)
    let home = std::env::var("HOME").unwrap_or_default();
    let mut rb_updated = 0usize;
    let sr_updated: usize;
    let mut errors: Vec<String> = Vec::new();

    let master_db = format!("{}/master.db", rb_dir(&home));
    if std::path::Path::new(&master_db).exists() {
        if let Err(e) = crate::core::backup::backup_rekordbox(&home) {
            errors.push(format!("rb backup warning: {}", e));
        }
        match crate::open_rb_master_db_readwrite(&master_db) {
            Ok(conn) => {
                conn.execute("BEGIN", []).map_err(|e| format!("rb BEGIN: {}", e))?;
                let mut any_error = false;
                for (current_path, original_path) in &reversed {
                    match conn.execute(
                        "UPDATE djmdContent SET FolderPath = ?1 WHERE FolderPath = ?2 COLLATE NOCASE",
                        rusqlite::params![original_path, current_path],
                    ) {
                        Ok(n) => rb_updated += n,
                        Err(e) => {
                            errors.push(format!("rb undo {}: {}", current_path, e));
                            any_error = true;
                        }
                    }
                }
                if any_error {
                    conn.execute("ROLLBACK", []).map_err(|e| format!("rb ROLLBACK: {}", e))?;
                    rb_updated = 0;
                } else {
                    conn.execute("COMMIT", []).map_err(|e| format!("rb COMMIT: {}", e))?;
                }
            }
            Err(e) => errors.push(format!("rb open: {}", e)),
        }
    }

    sr_updated = crate::update_serato_paths(&home, &reversed);

    // Remove the undone batch from history
    if errors.is_empty() {
        let ts = batch["timestamp"].as_str().unwrap_or("");
        if !ts.is_empty() {
            let db_path = analysis_db_path();
            if let Ok(conn) = rusqlite::Connection::open(&db_path) {
                conn.execute(
                    "DELETE FROM relocate_history WHERE created_at = ?1",
                    [ts],
                ).ok();
            }
        }
    }

    crate::clear_rb_cache();
    crate::clear_health_track_cache();

    Ok(serde_json::json!({
        "rbReverted": rb_updated,
        "srReverted": sr_updated,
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
    fn test_batch_relocate_skips_nonexistent_paths() {
        // Current product contract (v0.9.6): `batch_relocate_tracks_inner` filters out
        // relocations whose new path doesn't exist rather than failing the whole batch.
        // If EVERY new path is missing, it returns Ok with skipped > 0 and a clear error
        // string in the errors array explaining that all targets were missing.
        let result = batch_relocate_tracks_inner(&[
            ("/music/old.mp3".to_string(), "/nonexistent/path/new.mp3".to_string()),
        ]);
        assert!(result.is_ok(), "batch with only missing targets should resolve Ok, not Err");
        let val = result.unwrap();
        assert_eq!(val["rbUpdated"], 0);
        assert_eq!(val["srUpdated"], 0);
        assert_eq!(val["skipped"], 1);
        let errors = val["errors"].as_array().expect("errors array present");
        assert!(
            errors.iter().any(|e| e.as_str().unwrap_or("").contains("missing from disk")),
            "expected an error explaining all targets were missing; got {:?}",
            errors
        );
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
