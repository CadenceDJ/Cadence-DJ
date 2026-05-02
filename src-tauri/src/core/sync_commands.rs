//! Cross-library sync commands — extracted from lib.rs for decomposition.
//!
//! Contains types, conflict detection, conflict resolution, and sync preview logic.
//! Tauri command registration and execute (which needs AppHandle) remain in lib.rs.

use std::collections::{HashMap, HashSet};
use super::config::{rb_dir, serato_dir};
use super::serato::parse_serato_crate;

// ── Conflict Types ──────────────────────────────────────────────

#[derive(serde::Serialize, Clone)]
pub struct FieldConflict {
    pub field: String,
    pub rb_value: String,
    pub sr_value: String,
}

#[derive(serde::Serialize, Clone)]
pub struct SyncConflictTrack {
    pub file_path: String,
    pub title: String,
    pub artist: String,
    pub source: String,
    pub conflicts: Vec<FieldConflict>,
}

// ── Sync Preview Types ──────────────────────────────────────────

#[derive(serde::Serialize, Clone)]
pub struct SyncTrackPreview {
    pub file_path: String,
    pub title: String,
    pub artist: String,
    pub bpm: String,
    pub key: String,
    pub genre: String,
    pub source: String,
    pub playlists: Vec<String>,
    pub file_exists: bool,
}

#[derive(serde::Serialize, Clone)]
pub struct PlaylistSyncPreview {
    pub source_name: String,
    pub source_platform: String,
    pub target_match: Option<String>,
    pub track_count: usize,
    pub missing_in_target: usize,
}

#[derive(serde::Serialize)]
pub struct SyncPreview {
    pub to_add_to_rekordbox: Vec<SyncTrackPreview>,
    pub to_add_to_serato: Vec<SyncTrackPreview>,
    pub already_synced: usize,
    pub playlist_diffs: Vec<PlaylistSyncPreview>,
}

#[derive(serde::Deserialize)]
pub struct SyncExecuteRequest {
    pub direction: String,
    pub sync_playlists: bool,
    pub file_paths: Vec<String>,
}

#[derive(serde::Serialize)]
pub struct SyncExecuteResult {
    pub added_to_rekordbox: usize,
    pub added_to_serato: usize,
    pub playlists_synced: usize,
    pub skipped_no_file: usize,
    pub errors: Vec<String>,
    pub rb_backup_path: Option<String>,
    pub sr_backup_path: Option<String>,
}

// ── Conflict Detection ──────────────────────────────────────────

/// Get detailed sync conflicts with both rb and sr values per field.
pub fn get_sync_conflicts_detailed_inner() -> Vec<SyncConflictTrack> {
    let home = std::env::var("HOME").unwrap_or_default();
    let mut rb_map: HashMap<String, (String, String, String, String, String)> = HashMap::new();
    let mut results: Vec<SyncConflictTrack> = Vec::new();

    if let Some(data) = crate::get_rekordbox_data(&home) {
        for t in data.tracks {
            rb_map.insert(
                t.file_path.replace('\\', "/").to_lowercase(),
                (t.name, t.artist, t.bpm, t.tonality, t.genre),
            );
        }
    }

    let serato_db = format!("{}/database V2", serato_dir(&home));
    if std::path::Path::new(&serato_db).exists() {
        let db = crate::core::serato::SeratoDb {
            db_path: std::path::PathBuf::from(&serato_db),
            volume_root: std::path::PathBuf::from("/"),
        };
        let track_map = crate::core::serato::parse_serato_main_db(&db);
        for (fp, sr) in &track_map {
            let key = fp.replace('\\', "/").to_lowercase();
            if let Some(rb) = rb_map.get(&key) {
                let mut conflicts = Vec::new();
                if !rb.0.is_empty() && !sr.title.is_empty() && rb.0.trim() != sr.title.trim() {
                    conflicts.push(FieldConflict { field: "title".into(), rb_value: rb.0.clone(), sr_value: sr.title.clone() });
                }
                if !rb.1.is_empty() && !sr.artist.is_empty() && rb.1.trim() != sr.artist.trim() {
                    conflicts.push(FieldConflict { field: "artist".into(), rb_value: rb.1.clone(), sr_value: sr.artist.clone() });
                }
                if !rb.2.is_empty() && !sr.bpm.is_empty() && rb.2.trim() != sr.bpm.trim() {
                    conflicts.push(FieldConflict { field: "bpm".into(), rb_value: rb.2.clone(), sr_value: sr.bpm.clone() });
                }
                if !rb.3.is_empty() && !sr.key.is_empty() && rb.3.trim() != sr.key.trim() {
                    conflicts.push(FieldConflict { field: "key".into(), rb_value: rb.3.clone(), sr_value: sr.key.clone() });
                }
                if !rb.4.is_empty() && !sr.genre.is_empty() && rb.4.trim() != sr.genre.trim() {
                    conflicts.push(FieldConflict { field: "genre".into(), rb_value: rb.4.clone(), sr_value: sr.genre.clone() });
                }
                if !conflicts.is_empty() {
                    results.push(SyncConflictTrack {
                        file_path: fp.clone(),
                        title: rb.0.clone(),
                        artist: rb.1.clone(),
                        source: "both".into(),
                        conflicts,
                    });
                }
            }
        }
    }

    results
}

/// Resolve a single sync conflict (inner logic, no Tauri State).
///
/// Write-safety: When target is "both", RB is written inside a transaction
/// that only commits after Serato also succeeds. This prevents split truth
/// where one DB is updated but the other isn't.
pub fn resolve_sync_conflict_inner(
    file_path: &str,
    field: &str,
    use_value: &str,
    target: &str,
) -> Result<serde_json::Value, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let mut errors: Vec<String> = Vec::new();

    // Build the Serato request up front (used for "serato" and "both")
    let needs_serato = target == "serato" || target == "both";
    let serato_request = if needs_serato {
        let mut request = super::tag_commands::PublishTagsRequest {
            file_paths: vec![file_path.to_string()],
            title: None, artist: None, album: None, genre: None,
            bpm: None, key: None, comment: None, label: None,
            remixer: None, year: None, rating: None,
        };
        match field {
            "title"  => request.title  = Some(use_value.to_string()),
            "artist" => request.artist = Some(use_value.to_string()),
            "bpm"    => request.bpm    = Some(use_value.to_string()),
            "key"    => request.key    = Some(use_value.to_string()),
            "genre"  => request.genre  = Some(use_value.to_string()),
            _ => {
                return Ok(serde_json::json!({
                    "ok": false,
                    "errors": [format!("Unsupported field for Serato write: {}", field)],
                }));
            }
        }
        Some(request)
    } else {
        None
    };

    if target == "both" {
        // ── Atomic "both" path: RB in transaction, commit only if Serato succeeds ──
        crate::core::backup::backup_rekordbox(&home)
            .map_err(|e| format!("RB backup failed — aborting: {}", e))?;

        let master_db = format!("{}/master.db", rb_dir(&home));
        if !std::path::Path::new(&master_db).exists() {
            return Ok(serde_json::json!({
                "ok": false,
                "errors": ["rekordbox master.db not found"],
            }));
        }

        let conn = crate::open_rb_master_db_readwrite(&master_db)
            .map_err(|e| format!("rb open: {}", e))?;

        // Begin RB transaction — do NOT commit until Serato also succeeds
        conn.execute("BEGIN", []).map_err(|e| format!("rb BEGIN: {}", e))?;

        if let Err(e) = crate::core::health_commands::resolve_sync_field_rb(&conn, file_path, field, use_value) {
            conn.execute("ROLLBACK", []).map_err(|e2| format!("rb ROLLBACK: {}", e2))?;
            errors.push(format!("rb: {}", e));
        } else {
            // RB write succeeded inside transaction — now attempt Serato
            // (publish_tags_to_serato_inner handles its own backup internally)
            let serato_ok = match super::tag_commands::publish_tags_to_serato_inner(serato_request.as_ref().unwrap()) {
                Ok(res) => {
                    if res.not_found > 0 {
                        errors.push("Track not found in Serato database".to_string());
                    }
                    errors.extend(res.errors);
                    errors.is_empty()
                }
                Err(e) => {
                    errors.push(format!("serato: {}", e));
                    false
                }
            };

            if serato_ok {
                conn.execute("COMMIT", []).map_err(|e| format!("rb COMMIT: {}", e))?;
            } else {
                // Serato failed — rollback RB to prevent split truth
                conn.execute("ROLLBACK", []).map_err(|e| format!("rb ROLLBACK: {}", e))?;
            }
        }
    } else if target == "rekordbox" {
        // ── RB-only path: backup, transaction, write, commit ──
        crate::core::backup::backup_rekordbox(&home)
            .map_err(|e| format!("RB backup failed — aborting: {}", e))?;

        let master_db = format!("{}/master.db", rb_dir(&home));
        if std::path::Path::new(&master_db).exists() {
            match crate::open_rb_master_db_readwrite(&master_db) {
                Ok(conn) => {
                    conn.execute("BEGIN", []).map_err(|e| format!("rb BEGIN: {}", e))?;
                    if let Err(e) = crate::core::health_commands::resolve_sync_field_rb(&conn, file_path, field, use_value) {
                        conn.execute("ROLLBACK", []).map_err(|e2| format!("rb ROLLBACK: {}", e2))?;
                        errors.push(format!("rb: {}", e));
                    } else {
                        conn.execute("COMMIT", []).map_err(|e| format!("rb COMMIT: {}", e))?;
                    }
                }
                Err(e) => errors.push(format!("rb open: {}", e)),
            }
        }
    } else if target == "serato" {
        // ── Serato-only path: publish_tags_to_serato_inner handles its own backup ──
        match super::tag_commands::publish_tags_to_serato_inner(serato_request.as_ref().unwrap()) {
            Ok(res) => {
                if res.not_found > 0 {
                    errors.push("Track not found in Serato database".to_string());
                }
                errors.extend(res.errors);
            }
            Err(e) => errors.push(format!("serato: {}", e)),
        }
    }

    crate::clear_rb_cache();
    crate::clear_health_track_cache();

    Ok(serde_json::json!({
        "ok": errors.is_empty(),
        "errors": errors,
    }))
}

// ── Sync Preview ────────────────────────────────────────────────

/// Build cross-library sync preview (inner logic, no Tauri State).
pub fn cross_library_sync_preview_inner() -> Result<SyncPreview, String> {
    let home = std::env::var("HOME").unwrap_or_default();

    let rb_data = crate::get_rekordbox_data(&home);
    let serato_db_path = format!("{}/database V2", serato_dir(&home));
    let serato_db = crate::core::serato::SeratoDb {
        db_path: std::path::PathBuf::from(&serato_db_path),
        volume_root: std::path::PathBuf::from("/"),
    };
    let serato_tracks = crate::core::serato::parse_serato_main_db(&serato_db);

    let mut rb_by_path: HashMap<String, (String, String, String, String, String)> = HashMap::new();
    let mut rb_path_to_original: HashMap<String, String> = HashMap::new();
    if let Some(ref data) = rb_data {
        for t in &data.tracks {
            let norm = crate::normalize_path(&t.file_path);
            if !norm.is_empty() {
                rb_by_path.insert(norm.clone(), (t.name.clone(), t.artist.clone(), t.bpm.clone(), t.tonality.clone(), t.genre.clone()));
                rb_path_to_original.insert(norm, t.file_path.clone());
            }
        }
    }

    let mut sr_by_path: HashMap<String, (String, String, String, String, String, String)> = HashMap::new();
    let mut sr_path_to_original: HashMap<String, String> = HashMap::new();
    for t in serato_tracks.values() {
        let norm = crate::normalize_path(&t.file_path);
        if !norm.is_empty() {
            sr_by_path.insert(norm.clone(), (t.title.clone(), t.artist.clone(), t.bpm.clone(), t.key.clone(), t.genre.clone(), t.file_path.clone()));
            sr_path_to_original.insert(norm, t.file_path.clone());
        }
    }

    let rb_paths: HashSet<String> = rb_by_path.keys().cloned().collect();
    let sr_paths: HashSet<String> = sr_by_path.keys().cloned().collect();

    let only_in_rb: Vec<String> = rb_paths.difference(&sr_paths).cloned().collect();
    let only_in_sr: Vec<String> = sr_paths.difference(&rb_paths).cloned().collect();
    let already_synced = rb_paths.intersection(&sr_paths).count();

    // Playlist membership
    let mut rb_playlist_members: HashMap<String, Vec<String>> = HashMap::new();
    if let Some(ref data) = rb_data {
        for node in &data.playlists {
            if node.node_type == 1 && !node.track_keys.is_empty() {
                let paths: Vec<String> = node.track_keys.iter()
                    .map(|k| crate::normalize_path(k))
                    .filter(|p| !p.is_empty())
                    .collect();
                if !paths.is_empty() {
                    rb_playlist_members.insert(node.name.clone(), paths);
                }
            }
        }
    }

    let mut sr_playlist_members: HashMap<String, Vec<String>> = HashMap::new();
    let subcrates_dir = format!("{}/Subcrates", serato_dir(&home));
    if std::path::Path::new(&subcrates_dir).exists() {
        if let Ok(entries) = std::fs::read_dir(&subcrates_dir) {
            let mut crate_files: Vec<std::path::PathBuf> = entries
                .flatten()
                .map(|e| e.path())
                .filter(|p| p.extension().and_then(|e| e.to_str()) == Some("crate"))
                .collect();
            crate_files.sort();
            for path in &crate_files {
                let filename = path.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
                if filename.is_empty() { continue; }
                let parts: Vec<&str> = filename.split("%%").collect();
                let crate_name = parts.last().unwrap_or(&"").to_string();
                let tracks = parse_serato_crate(&path.to_string_lossy());
                let paths: Vec<String> = tracks.iter().map(|p| crate::normalize_path(p)).filter(|p| !p.is_empty()).collect();
                if !paths.is_empty() {
                    sr_playlist_members.insert(crate_name, paths);
                }
            }
        }
    }

    // Build track previews
    let to_add_to_serato: Vec<SyncTrackPreview> = only_in_rb.iter().filter_map(|norm| {
        let rb = rb_by_path.get(norm)?;
        let orig = rb_path_to_original.get(norm).cloned().unwrap_or_default();
        let file_exists = std::path::Path::new(&orig).exists();
        let playlists: Vec<String> = rb_playlist_members.iter()
            .filter(|(_, paths)| paths.iter().any(|p| p == norm))
            .map(|(name, _)| name.clone())
            .collect();
        Some(SyncTrackPreview {
            file_path: orig, title: rb.0.clone(), artist: rb.1.clone(),
            bpm: rb.2.clone(), key: rb.3.clone(), genre: rb.4.clone(),
            source: "rekordbox".into(), playlists, file_exists,
        })
    }).collect();

    let to_add_to_rekordbox: Vec<SyncTrackPreview> = only_in_sr.iter().filter_map(|norm| {
        let sr = sr_by_path.get(norm)?;
        let orig = sr_path_to_original.get(norm).cloned().unwrap_or_default();
        let file_exists = std::path::Path::new(&orig).exists();
        let playlists: Vec<String> = sr_playlist_members.iter()
            .filter(|(_, paths)| paths.iter().any(|p| p == norm))
            .map(|(name, _)| name.clone())
            .collect();
        Some(SyncTrackPreview {
            file_path: orig, title: sr.0.clone(), artist: sr.1.clone(),
            bpm: sr.2.clone(), key: sr.3.clone(), genre: sr.4.clone(),
            source: "serato".into(), playlists, file_exists,
        })
    }).collect();

    // Playlist diffs
    let mut playlist_diffs: Vec<PlaylistSyncPreview> = Vec::new();
    for (name, members) in &rb_playlist_members {
        let target_match = sr_playlist_members.keys()
            .find(|sn| sn.to_lowercase() == name.to_lowercase()).cloned();
        let missing_in_target = members.iter().filter(|p| !sr_paths.contains(p.as_str())).count();
        if missing_in_target > 0 || target_match.is_none() {
            playlist_diffs.push(PlaylistSyncPreview {
                source_name: name.clone(), source_platform: "rekordbox".into(),
                target_match, track_count: members.len(), missing_in_target,
            });
        }
    }
    for (name, members) in &sr_playlist_members {
        let target_match = rb_playlist_members.keys()
            .find(|rn| rn.to_lowercase() == name.to_lowercase()).cloned();
        let missing_in_target = members.iter().filter(|p| !rb_paths.contains(p.as_str())).count();
        if missing_in_target > 0 || target_match.is_none() {
            let already_listed = playlist_diffs.iter().any(|d| {
                d.source_name.to_lowercase() == name.to_lowercase()
                    && d.target_match.as_ref().map(|m| m.to_lowercase()) == Some(name.to_lowercase())
            });
            if !already_listed {
                playlist_diffs.push(PlaylistSyncPreview {
                    source_name: name.clone(), source_platform: "serato".into(),
                    target_match, track_count: members.len(), missing_in_target,
                });
            }
        }
    }

    Ok(SyncPreview { to_add_to_rekordbox, to_add_to_serato, already_synced, playlist_diffs })
}
