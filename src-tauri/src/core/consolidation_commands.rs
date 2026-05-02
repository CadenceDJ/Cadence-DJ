//! File consolidation commands — extracted from lib.rs for decomposition.
//!
//! Contains types and preview/execute logic for the Organize/Consolidate feature.
//! Tauri command registration and State/AppHandle handling remain in lib.rs.

use std::collections::{HashMap, HashSet};
use super::config::{serato_dir, validate_file_path};
use super::utils::{sanitize_filename, location_label};

// ── Types ───────────────────────────────────────────────────────

#[derive(serde::Serialize, serde::Deserialize, Clone)]
pub struct ConsolidationMoveItem {
    pub track_id: usize,
    pub title: String,
    pub artist: String,
    pub current_path: String,
    pub dest_path: String,
    pub artist_folder: String,
    pub flagged_no_artist: bool,
    pub filename: String,
    pub current_location: String,
    pub has_conflict: bool,
    pub source: String,
}

#[derive(serde::Serialize, Clone)]
pub struct ConsolidationPreview {
    pub moves: Vec<ConsolidationMoveItem>,
    pub total: usize,
    pub flagged_count: usize,
    pub conflict_count: usize,
    pub already_organized: usize,
    pub missing: usize,
    pub dest_root: String,
    pub source: String,
    #[serde(skip)]
    pub cached_at: std::time::Instant,
}

#[derive(serde::Serialize)]
pub struct ConsolidationPreviewSummary {
    pub total: usize,
    pub flagged_count: usize,
    pub conflict_count: usize,
    pub already_organized: usize,
    pub missing: usize,
    pub dest_root: String,
    pub source: String,
}

#[derive(serde::Serialize)]
pub struct ConsolidationPreviewPage {
    pub rows: Vec<ConsolidationMoveItem>,
    pub total: usize,
    pub offset: usize,
}

#[derive(serde::Serialize)]
pub struct ConsolidationResult {
    pub moved: usize,
    pub skipped: usize,
    pub errors: Vec<ConsolidationError>,
    pub flagged_no_artist: usize,
    pub rekordbox_updated: usize,
    pub serato_updated: usize,
    pub backup_path: Option<String>,
    /// True if the move loop was interrupted by a cancel signal. DB
    /// updates for files that did move still run (see lib.rs:consolidation_execute)
    /// so library state stays coherent with what's on disk.
    pub cancelled: bool,
}

#[derive(serde::Serialize)]
pub struct ConsolidationError {
    pub path: Option<String>,
    pub source: Option<String>,
    pub error: String,
}

#[derive(serde::Deserialize)]
pub struct ConsolidationExecuteRequest {
    pub source: String,
    pub conflict_resolutions: HashMap<String, String>,
}

// ── Preview ────────────────────────────────────────────────────

/// Build consolidation preview — compute all moves without executing them.
/// `destination`: custom root folder (None = ~/Music/Cadence/Organized).
/// `structure`: folder layout — "artist" (default), "artist-album", "genre-artist", "flat".
pub fn consolidation_preview_sync(source: String, destination: Option<String>, structure: Option<String>) -> Result<ConsolidationPreview, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let dest_root = destination.unwrap_or_else(|| format!("{}/Music/Cadence/Organized", home));
    let structure = structure.unwrap_or_else(|| "artist".to_string());

    struct TrackInfo {
        title: String,
        artist: String,
        genre: String,
        album: String,
        file_path: String,
    }
    let mut all_tracks: Vec<TrackInfo> = Vec::new();

    if source == "rekordbox" {
        if let Some(data) = crate::get_rekordbox_data(&home) {
            for t in data.tracks {
                if !t.file_path.is_empty() {
                    all_tracks.push(TrackInfo {
                        title: t.name,
                        artist: t.artist,
                        genre: t.genre,
                        album: t.album,
                        file_path: t.file_path,
                    });
                }
            }
        }
    } else {
        let db_path = format!("{}/database V2", serato_dir(&home));
        let db = crate::core::serato::SeratoDb {
            db_path: std::path::PathBuf::from(&db_path),
            volume_root: std::path::PathBuf::from("/"),
        };
        let track_map = crate::core::serato::parse_serato_main_db(&db);
        for (fp, t) in track_map {
            all_tracks.push(TrackInfo {
                title: t.title,
                artist: t.artist,
                genre: String::new(), // Serato binary DB doesn't expose genre
                album: String::new(),
                file_path: fp,
            });
        }
    }

    let mut moves: Vec<ConsolidationMoveItem> = Vec::new();
    let mut flagged_count = 0usize;
    let mut conflict_count = 0usize;
    let mut already_organized = 0usize;
    let mut missing = 0usize;
    let mut dest_set: HashSet<String> = HashSet::new();

    for (idx, t) in all_tracks.iter().enumerate() {
        if t.file_path.starts_with(&dest_root) {
            already_organized += 1;
            continue;
        }
        if !std::path::Path::new(&t.file_path).exists() {
            missing += 1;
            continue;
        }

        let artist_raw = t.artist.trim();
        let no_artist = artist_raw.is_empty();
        let artist_folder = if no_artist {
            "Unknown Artist".to_string()
        } else {
            sanitize_filename(artist_raw)
        };
        if no_artist {
            flagged_count += 1;
        }

        let filename = std::path::Path::new(&t.file_path)
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("track")
            .to_string();

        // Build subfolder path based on structure option
        let subfolder = match structure.as_str() {
            "artist-album" => {
                let album = if t.album.trim().is_empty() { "Unknown Album" } else { t.album.trim() };
                format!("{}/{}", artist_folder, sanitize_filename(album))
            }
            "genre-artist" => {
                let genre = if t.genre.trim().is_empty() { "Unknown Genre" } else { t.genre.trim() };
                format!("{}/{}", sanitize_filename(genre), artist_folder)
            }
            "flat" => String::new(),
            _ => artist_folder.clone(), // "artist" or unknown → default
        };

        let dest_path = if subfolder.is_empty() {
            format!("{}/{}", dest_root, filename)
        } else {
            format!("{}/{}/{}", dest_root, subfolder, filename)
        };
        let has_conflict = std::path::Path::new(&dest_path).exists() || dest_set.contains(&dest_path);
        if has_conflict {
            conflict_count += 1;
        }
        dest_set.insert(dest_path.clone());

        let current_location = location_label(&t.file_path);

        moves.push(ConsolidationMoveItem {
            track_id: idx,
            title: if t.title.is_empty() { filename.clone() } else { t.title.clone() },
            artist: if no_artist { "Unknown Artist".to_string() } else { t.artist.clone() },
            current_path: t.file_path.clone(),
            dest_path,
            artist_folder,
            flagged_no_artist: no_artist,
            filename,
            current_location,
            has_conflict,
            source: source.clone(),
        });
    }

    let total = moves.len();

    Ok(ConsolidationPreview {
        moves,
        total,
        flagged_count,
        conflict_count,
        already_organized,
        missing,
        dest_root,
        source,
        cached_at: std::time::Instant::now(),
    })
}

/// Get a paginated slice of preview moves.
pub fn consolidation_preview_page_inner(
    preview: &ConsolidationPreview,
    offset: usize,
    limit: usize,
) -> ConsolidationPreviewPage {
    let end = (offset + limit).min(preview.moves.len());
    let rows = if offset < preview.moves.len() {
        preview.moves[offset..end].to_vec()
    } else {
        vec![]
    };
    ConsolidationPreviewPage {
        rows,
        total: preview.moves.len(),
        offset,
    }
}

// ── Execute ────────────────────────────────────────────────────

/// Execute file moves for a consolidation. Returns (path_map, result).
/// The caller is responsible for DB path updates (rb/serato) and cache clearing.
/// `on_progress` is called after each file with (current_index, total_count).
pub fn execute_file_moves(
    preview: &ConsolidationPreview,
    conflict_resolutions: &HashMap<String, String>,
    dest_root: &str,
    on_progress: Option<&dyn Fn(usize, usize)>,
    should_cancel: Option<&dyn Fn() -> bool>,
) -> (Vec<(String, String)>, ConsolidationResult) {
    let mut result = ConsolidationResult {
        moved: 0,
        skipped: 0,
        errors: vec![],
        flagged_no_artist: 0,
        rekordbox_updated: 0,
        serato_updated: 0,
        backup_path: None,
        cancelled: false,
    };

    let mut path_map: Vec<(String, String)> = Vec::new();

    let total_count = preview.moves.len();
    for (move_idx, m) in preview.moves.iter().enumerate() {
        // Truthful cancel checkpoint at top of each iteration. Break leaves
        // already-moved files moved + DB-update phase will run for them.
        if should_cancel.map_or(false, |f| f()) {
            result.cancelled = true;
            break;
        }
        let track_key = m.track_id.to_string();

        let final_dest = if m.has_conflict {
            let resolution = conflict_resolutions
                .get(&track_key)
                .map(|s| s.as_str())
                .unwrap_or("rename");

            match resolution {
                "skip" => {
                    result.skipped += 1;
                    continue;
                }
                "overwrite" => m.dest_path.clone(),
                _ => {
                    let p = std::path::Path::new(&m.dest_path);
                    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("track");
                    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("");
                    let parent = p.parent().unwrap_or(std::path::Path::new(dest_root));
                    let mut n = 2u32;
                    let mut candidate = format!("{}/{} ({}).{}", parent.display(), stem, n, ext);
                    while std::path::Path::new(&candidate).exists() && n < 10000 {
                        n += 1;
                        candidate = format!("{}/{} ({}).{}", parent.display(), stem, n, ext);
                    }
                    if n >= 10000 {
                        result.errors.push(ConsolidationError {
                            path: Some(m.current_path.clone()),
                            source: None,
                            error: "Too many filename conflicts (10000+)".to_string(),
                        });
                        continue;
                    }
                    candidate
                }
            }
        } else {
            m.dest_path.clone()
        };

        if let Err(e) = validate_file_path(&m.current_path) {
            result.errors.push(ConsolidationError {
                path: Some(m.current_path.clone()),
                source: None,
                error: format!("Source path rejected: {}", e),
            });
            continue;
        }
        let dest_root_slash = if dest_root.ends_with('/') { dest_root.to_string() } else { format!("{}/", dest_root) };
        if !final_dest.starts_with(&dest_root_slash) {
            result.errors.push(ConsolidationError {
                path: Some(m.current_path.clone()),
                source: None,
                error: format!("Destination outside organized folder: {}", final_dest),
            });
            continue;
        }

        if let Some(parent) = std::path::Path::new(&final_dest).parent() {
            if let Err(e) = std::fs::create_dir_all(parent) {
                result.errors.push(ConsolidationError {
                    path: Some(m.current_path.clone()),
                    source: None,
                    error: format!("mkdir: {}", e),
                });
                continue;
            }
        }

        let move_ok = if std::fs::rename(&m.current_path, &final_dest).is_ok() {
            true
        } else {
            match std::fs::copy(&m.current_path, &final_dest) {
                Ok(bytes_copied) => {
                    let src_size = std::fs::metadata(&m.current_path).map(|m| m.len()).unwrap_or(0);
                    if bytes_copied != src_size {
                        result.errors.push(ConsolidationError {
                            path: Some(m.current_path.clone()),
                            source: None,
                            error: format!("copy size mismatch: copied {} vs source {}", bytes_copied, src_size),
                        });
                        let _ = std::fs::remove_file(&final_dest);
                        false
                    } else {
                        let _ = std::fs::remove_file(&m.current_path);
                        true
                    }
                }
                Err(e) => {
                    result.errors.push(ConsolidationError {
                        path: Some(m.current_path.clone()),
                        source: None,
                        error: format!("move: {}", e),
                    });
                    false
                }
            }
        };

        if move_ok {
            result.moved += 1;
            if m.flagged_no_artist {
                result.flagged_no_artist += 1;
            }
            path_map.push((m.current_path.clone(), final_dest));
        }

        // Report progress to caller
        if let Some(cb) = on_progress {
            cb(move_idx + 1, total_count);
        }
    }

    (path_map, result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;

    fn make_preview(n: usize, dest_root: &str) -> ConsolidationPreview {
        let moves: Vec<ConsolidationMoveItem> = (0..n)
            .map(|i| ConsolidationMoveItem {
                track_id: i,
                title: format!("t{}", i),
                artist: "a".into(),
                current_path: format!("/tmp/cadence-test-nonexistent/src{}.mp3", i),
                dest_path: format!("{}/a/t{}.mp3", dest_root, i),
                artist_folder: "a".into(),
                flagged_no_artist: false,
                filename: format!("t{}.mp3", i),
                current_location: "Other".into(),
                has_conflict: false,
                source: "rekordbox".into(),
            })
            .collect();
        ConsolidationPreview {
            moves, total: n, flagged_count: 0, conflict_count: 0,
            already_organized: 0, missing: 0,
            dest_root: dest_root.to_string(), source: "rekordbox".into(),
            cached_at: std::time::Instant::now(),
        }
    }

    /// Cancel closure that fires true on the 2nd call. The loop checks at
    /// the TOP of each iteration, so the first iteration runs (and then
    /// errors on nonexistent src), the second call sees cancelled=true
    /// and breaks before entering its own body.
    #[test]
    fn execute_file_moves_honors_cancel() {
        let preview = make_preview(5, "/tmp/cadence-test-dest");
        let resolutions: HashMap<String, String> = HashMap::new();
        let calls = Cell::new(0u32);
        let should_cancel = || {
            let n = calls.get();
            calls.set(n + 1);
            n >= 1 // cancel on 2nd check onward
        };
        let (_path_map, result) = execute_file_moves(
            &preview, &resolutions, "/tmp/cadence-test-dest",
            None, Some(&should_cancel),
        );
        assert!(result.cancelled, "cancelled flag must be true after break");
        // At most one iteration body executed (which likely failed since
        // the source path is fake). The remaining 4 iterations were
        // skipped. Count check: cancel closure was called at least twice
        // (first call returned false, second returned true → break).
        assert!(calls.get() >= 2, "should_cancel must have been consulted at least twice");
    }

    #[test]
    fn execute_file_moves_no_cancel_flag_runs_all() {
        let preview = make_preview(3, "/tmp/cadence-test-dest");
        let resolutions: HashMap<String, String> = HashMap::new();
        let (_path_map, result) = execute_file_moves(
            &preview, &resolutions, "/tmp/cadence-test-dest",
            None, None,
        );
        assert!(!result.cancelled);
    }
}
