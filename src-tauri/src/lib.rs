use std::collections::HashMap;
use std::collections::HashSet;
use std::process::Command;
use std::sync::Mutex;
use std::sync::Arc;
use tauri::{Emitter, Manager, State};
use hmac::{Hmac, Mac};
use sha2::Sha256;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;

#[cfg(target_os = "macos")]
#[macro_use]
extern crate objc;

mod core;

// Re-export analysis DB functions from the new module
use core::db::{
    analysis_db_path, init_analysis_db, is_analysis_fresh,
    clear_analysis_db,
    load_metadata_issues_from_db,
    load_duplicate_result_from_db,
};

// Re-export waveform types and functions from the new module
use core::waveform::WaveformData;
use core::waveform::{
    analyze_waveform_sync,
    load_cached_waveform,
    save_cached_waveform,
};

// Re-export utility functions from the new module
use core::utils::{
    normalize_str, round_bpm, parse_duration_secs, duration_bucket,
    normalize_key, cluster_id, csv_escape, normalize_path,
    normalize_membership_path, sanitize_filename,
    location_label, timestamp_slug,
};

// Re-export ANLZ types and parsing functions from the new module
use core::anlz::{
    AnlzCuePoint, AnlzBeatEntry, AnlzData,
    read_anlz_sections, parse_pcob_cues, parse_pco2_cues,
    parse_pqtz_beats, parse_pqt2_beats,
    parse_pwv5_to_waveform,
    load_serato_beats, load_serato_cues,
};

// Re-export backup functions from the new module
use core::backup::{
    copy_dir_recursive, dir_size,
    backup_serato, backup_rekordbox, backup_cadence_snapshot,
};

// Re-export config and path functions from the new module
use core::config::{
    validate_file_path, validate_crate_name,
    PathConfig, load_path_config, save_path_config,
    invalidate_path_config_cache,
    rb_dir, serato_dir,
};

// Re-export rekordbox types and parsing functions from the new module
use core::rekordbox::{
    RbXmlTrack, RbXmlPlaylistNode, RbXmlResult,
    decode_rb_location, xml_attr,
    find_rekordbox_xml, count_rekordbox_tracks,
};

// Re-export Serato parsing functions from the new module
use core::serato::{
    TopTrack, decode_utf16be, encode_utf16be,
    parse_serato_main_db, count_serato_plays,
    count_serato_tracks, parse_serato_crate, remove_otrk_blocks,
    build_serato_otrk_block, build_serato_crate_entry, build_serato_crate_file,
};

// ─────────────────────────────────────────────────────────────
//  PATH CONFIG — configurable library paths with defaults
// ─────────────────────────────────────────────────────────────

// PathConfig has been extracted to core::config module.

// home_dir has been extracted to core::config module.

// validate_file_path has been extracted to core::config module.

// validate_crate_name has been extracted to core::config module.

// config_path has been extracted to core::config module.

// load_path_config has been extracted to core::config module.

// save_path_config has been extracted to core::config module.

// PATH_CONFIG_CACHE has been extracted to core::config module.

// get_cached_path_config has been extracted to core::config module.

// invalidate_path_config_cache has been extracted to core::config module.

// rb_dir has been extracted to core::config module.

// serato_dir has been extracted to core::config module.

#[tauri::command]
fn get_library_paths() -> HashMap<String, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let rb_default = format!("{}/Library/Pioneer/rekordbox", home);
    let sr_default = format!("{}/Music/_Serato_", home);
    let config = load_path_config();
    let mut map = HashMap::new();
    map.insert("rekordbox".to_string(), config.rekordbox_dir.unwrap_or_else(|| rb_default.clone()));
    map.insert("serato".to_string(), config.serato_dir.unwrap_or_else(|| sr_default.clone()));
    map.insert("rekordbox_default".to_string(), rb_default);
    map.insert("serato_default".to_string(), sr_default);
    map
}

#[tauri::command]
fn set_library_paths(rekordbox: Option<String>, serato: Option<String>) -> Result<(), String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let rb_default = format!("{}/Library/Pioneer/rekordbox", home);
    let sr_default = format!("{}/Music/_Serato_", home);

    let config = PathConfig {
        rekordbox_dir: rekordbox.filter(|p| p != &rb_default && !p.is_empty()),
        serato_dir: serato.filter(|p| p != &sr_default && !p.is_empty()),
    };
    save_path_config(&config)?;
    invalidate_path_config_cache();
    // Clear caches so next load picks up new paths
    clear_rb_cache();
    {
        let mut guard = MEMBERSHIP_CACHE.lock().unwrap_or_else(|e| {
            eprintln!("[warn] MEMBERSHIP_CACHE poisoned, recovering");
            e.into_inner()
        });
        *guard = None;
    }
    {
        let mut guard = HEALTH_TRACK_CACHE.lock().unwrap_or_else(|e| {
            eprintln!("[warn] HEALTH_TRACK_CACHE poisoned, recovering");
            e.into_inner()
        });
        *guard = None;
    }
    Ok(())
}

// ─────────────────────────────────────────────────────────────
//  ENTITLEMENT VERIFICATION (Rust-side anti-tamper)
// ─────────────────────────────────────────────────────────────

/// The ENTITLEMENT_SECRET must match the server's ENTITLEMENT_SECRET env var.
/// In production, this is baked into the binary at compile time via env var.
/// Debug builds use a dev fallback; release builds fail to compile without it.
#[cfg(debug_assertions)]
const ENTITLEMENT_SECRET: &str = match option_env!("ENTITLEMENT_SECRET") {
    Some(s) => s,
    None => "cadence-entitlement-secret-change-in-prod",
};
#[cfg(not(debug_assertions))]
const ENTITLEMENT_SECRET: &str = {
    match option_env!("ENTITLEMENT_SECRET") {
        Some(s) => s,
        None => panic!("ENTITLEMENT_SECRET env var must be set for release builds"),
    }
};

/// Logical width of the tray slide-out panel (points, not pixels).
const TRAY_PANEL_WIDTH: f64 = 360.0;

type HmacSha256 = Hmac<Sha256>;

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct VerifiedPlan {
    pub plan: String,       // "free" | "pro" | "max"
    pub device_active: bool,
    pub expires_at: u64,    // Unix timestamp
}

impl Default for VerifiedPlan {
    fn default() -> Self {
        VerifiedPlan {
            plan: "free".to_string(),
            device_active: true,
            expires_at: 0,
        }
    }
}

pub struct EntitlementState(Mutex<VerifiedPlan>);

/// Verify a JWT's HMAC-SHA256 signature and extract the payload.
fn verify_jwt(token: &str) -> Result<serde_json::Value, String> {
    let parts: Vec<&str> = token.split('.').collect();
    if parts.len() != 3 {
        return Err("Invalid JWT structure".to_string());
    }

    let signing_input = format!("{}.{}", parts[0], parts[1]);
    let signature = URL_SAFE_NO_PAD
        .decode(parts[2])
        .map_err(|e| format!("Bad signature encoding: {}", e))?;

    let mut mac = HmacSha256::new_from_slice(ENTITLEMENT_SECRET.as_bytes())
        .map_err(|e| format!("HMAC init error: {}", e))?;
    mac.update(signing_input.as_bytes());
    mac.verify_slice(&signature)
        .map_err(|_| "Invalid JWT signature — entitlements may be tampered".to_string())?;

    let payload_bytes = URL_SAFE_NO_PAD
        .decode(parts[1])
        .map_err(|e| format!("Bad payload encoding: {}", e))?;
    let payload: serde_json::Value = serde_json::from_slice(&payload_bytes)
        .map_err(|e| format!("Bad payload JSON: {}", e))?;

    // Check expiration — exp claim is mandatory
    let exp = payload.get("exp").and_then(|v| v.as_u64())
        .ok_or_else(|| "Entitlement token missing exp claim".to_string())?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|_| "System clock is before UNIX epoch".to_string())?
        .as_secs();
    if now > exp {
        return Err("Entitlement token expired".to_string());
    }

    Ok(payload)
}

/// Called by the frontend after fetching entitlements. Verifies the JWT
/// and stores the verified plan in Rust-managed state.
#[tauri::command]
fn set_entitlement_token(
    token: String,
    expected_fingerprint: String,
    plan_hint: Option<String>,
    state: State<'_, EntitlementState>,
) -> Result<VerifiedPlan, String> {
    let payload = match verify_jwt(&token) {
        Ok(p) => p,
        Err(e) => {
            // In debug builds, trust the plan_hint from the frontend if JWT verification fails
            // (dev secret doesn't match production server secret)
            #[cfg(debug_assertions)]
            if let Some(hint) = plan_hint {
                let now = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map_err(|_| "System clock error".to_string())?
                    .as_secs();
                let verified = VerifiedPlan {
                    plan: hint,
                    device_active: true,
                    expires_at: now + 3600, // 1 hour in dev
                };
                let mut lock = state.0.lock().map_err(|_| "Internal state error (mutex poisoned)".to_string())?;
                *lock = verified.clone();
                eprintln!("[entitlements] JWT verification failed in dev, using plan_hint: {:?} (expires in 1h)", verified.plan);
                return Ok(verified);
            }
            return Err(e);
        }
    };

    // Verify the fingerprint matches — if caller provided a fingerprint, it must be in the JWT
    if !expected_fingerprint.is_empty() {
        let fp = payload.get("fp").and_then(|v| v.as_str())
            .ok_or_else(|| "Entitlement token missing fingerprint claim".to_string())?;
        if fp != expected_fingerprint {
            return Err("Entitlement token fingerprint mismatch".to_string());
        }
    }

    let plan = payload.get("plan")
        .and_then(|v| v.as_str())
        .unwrap_or("free")
        .to_string();

    let device_active = payload.get("seat")
        .and_then(|s| s.get("active"))
        .and_then(|v| v.as_bool())
        .unwrap_or(plan == "free"); // free tier is always "active"

    let expires_at = payload.get("exp").and_then(|v| v.as_u64()).unwrap_or(0);

    let verified = VerifiedPlan { plan, device_active, expires_at };
    let mut lock = state.0.lock().map_err(|e| e.to_string())?;
    *lock = verified.clone();

    Ok(verified)
}

/// Reset Rust-side entitlements to free (called on sign-out).
#[tauri::command]
fn reset_entitlement_state(state: State<'_, EntitlementState>) -> Result<(), String> {
    let mut lock = state.0.lock().map_err(|_| "Internal state error (mutex poisoned)".to_string())?;
    *lock = VerifiedPlan::default();
    Ok(())
}

/// Check if the current verified plan allows a given feature tier.
/// Returns the verified plan for the frontend to read.
#[tauri::command]
fn get_verified_plan(state: State<'_, EntitlementState>) -> Result<VerifiedPlan, String> {
    let lock = state.0.lock().map_err(|_| "Internal state error (mutex poisoned)".to_string())?;
    Ok(lock.clone())
}

/// Guard: check if the user has at least the given plan level.
/// Used internally before destructive operations.
fn require_plan(state: &EntitlementState, min_plan: &str) -> Result<(), String> {
    let lock = state.0.lock().map_err(|e| e.to_string())?;
    let level = match lock.plan.as_str() {
        "max" | "friends_family" => 3,
        "pro" => 2,
        "free" => 1,
        _ => 0,
    };
    let required = match min_plan {
        "max" => 3,
        "pro" => 2,
        "free" => 1,
        _ => 0,
    };

    if level < required {
        return Err(format!(
            "This feature requires the {} plan. Current plan: {}",
            min_plan, lock.plan
        ));
    }

    if !lock.device_active && lock.plan != "free" {
        return Err("This device is not the active licensed device".to_string());
    }

    Ok(())
}

// ─────────────────────────────────────────────────────────────
//  TOP TRACKS
// ─────────────────────────────────────────────────────────────

// TopTrack has been extracted to core::serato module.

// decode_utf16be has been extracted to core::serato module.

// parse_serato_main_db has been extracted to core::serato module.

// parse_serato_session has been extracted to core::serato module.

// count_serato_plays has been extracted to core::serato module.

#[tauri::command]
fn get_top_tracks(source: String, limit: usize) -> Vec<TopTrack> {
    let home = std::env::var("HOME").unwrap_or_default();
    let limit = if limit == 0 { 10 } else { limit };
    match source.as_str() {
        "serato" => {
            let db_path = format!("{}/database V2", serato_dir(&home));
            let sessions_dir = format!("{}/History/Sessions", serato_dir(&home));
            let mut track_map = parse_serato_main_db(&db_path);
            let play_counts = count_serato_plays(&sessions_dir);
            for (fp, count) in &play_counts {
                if let Some(t) = track_map.get_mut(fp) {
                    t.play_count = *count;
                }
            }
            let mut sorted: Vec<TopTrack> = track_map
                .into_values()
                .filter(|t| t.play_count > 0)
                .collect();
            sorted.sort_by(|a, b| b.play_count.cmp(&a.play_count));
            sorted.truncate(limit);
            sorted
        }
        "rekordbox" => {
            if let Some(result) = get_rekordbox_data(&home) {
                let mut sorted = result.tracks;
                // Sort by play_count desc, then by date_added desc
                sorted.sort_by(|a, b| {
                    b.play_count
                        .cmp(&a.play_count)
                        .then_with(|| b.date_added.cmp(&a.date_added))
                });
                sorted.truncate(limit);
                sorted
                    .into_iter()
                    .map(|t| TopTrack {
                        title: t.name,
                        artist: t.artist,
                        bpm: t.bpm,
                        key: t.tonality,
                        genre: t.genre,
                        play_count: t.play_count,
                        file_path: t.file_path,
                    })
                    .collect()
            } else {
                // Fallback: networkAnalyze6.db only has file paths
                let db_path = format!("{}/networkAnalyze6.db", rb_dir(&home));
                let conn = match rusqlite::Connection::open_with_flags(
                    &db_path,
                    rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
                ) {
                    Ok(c) => c,
                    Err(_) => return vec![],
                };
                let sql = "SELECT SongFilePath FROM manage_tbl ORDER BY Modified DESC LIMIT ?1";
                let mut stmt = match conn.prepare(sql) {
                    Ok(s) => s,
                    Err(_) => return vec![],
                };
                stmt.query_map([limit as i64], |row| row.get::<_, String>(0))
                    .map(|rows| {
                        rows.flatten()
                            .enumerate()
                            .map(|(i, fp)| {
                                let filename = std::path::Path::new(&fp)
                                    .file_stem()
                                    .and_then(|s| s.to_str())
                                    .unwrap_or("")
                                    .to_string();
                                TopTrack {
                                    title: filename,
                                    artist: String::new(),
                                    bpm: String::new(),
                                    key: String::new(),
                                    genre: String::new(),
                                    play_count: (limit.saturating_sub(i)) as u32,
                                    file_path: fp,
                                }
                            })
                            .collect()
                    })
                    .unwrap_or_default()
            }
        }
        _ => vec![],
    }
}

#[derive(serde::Serialize)]
struct DetectedLibrary {
    #[serde(rename = "type")]
    kind: String,
    path: String,
    #[serde(rename = "trackCount")]
    track_count: usize,
}

// count_rekordbox_tracks has been extracted to core::rekordbox module.

// count_serato_tracks has been extracted to core::serato module.

// ─────────────────────────────────────────────────────────────
//  REKORDBOX XML PARSER  (master.db is encrypted; use XML export)
// ─────────────────────────────────────────────────────────────

// RbXmlTrack has been extracted to core::rekordbox module.

// RbXmlPlaylistNode has been extracted to core::rekordbox module.

// RbXmlResult has been extracted to core::rekordbox module.

// find_rekordbox_xml has been extracted to core::rekordbox module.

// ─────────────────────────────────────────────────────────────
//  REKORDBOX DATA CACHE — bundled sqlcipher, master.db only
// ─────────────────────────────────────────────────────────────

// Cache only — poison recovery via into_inner() is acceptable (data is re-parseable)
static RB_DATA_CACHE: std::sync::Mutex<Option<RbXmlResult>> = std::sync::Mutex::new(None);

fn clear_rb_cache() {
    let mut cache = RB_DATA_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
    *cache = None;
}

/// Clear all caches (in-memory + durable). Called from Settings → Clear Cache.
#[tauri::command]
fn clear_cache() {
    clear_rb_cache();
    // Clear membership cache
    if let Ok(mut guard) = MEMBERSHIP_CACHE.lock() {
        *guard = None;
    }
    // Clear all health caches (in-memory)
    clear_health_track_cache();
    // Clear durable analysis cache (analysis.db)
    clear_analysis_db();
    // Reset quality threshold to default
    if let Ok(mut t) = QUALITY_THRESHOLD.lock() {
        *t = 320;
    }
    // Reset active library filter
    if let Ok(mut f) = ACTIVE_LIBRARY_FILTER.lock() {
        f.clear();
    }
}

/// Get rekordbox data from master.db via bundled sqlcipher.
/// Results are cached in memory — call `clear_rb_cache()` after writes.
fn get_rekordbox_data(home: &str) -> Option<RbXmlResult> {
    // Check cache first
    {
        let cache = RB_DATA_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
        if let Some(ref data) = *cache {
            return Some(data.clone());
        }
    }

    let result = read_rekordbox_master_db(home);
    // NOTE: XML fallback removed — Alpha 0.8.0 is master.db-only via sqlcipher.
    // rekordbox master.db is the single source of truth.

    // Cache the result
    if let Some(ref data) = result {
        let mut cache = RB_DATA_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
        *cache = Some(data.clone());
    }

    result
}

// ─────────────────────────────────────────────────────────────
//  REKORDBOX MASTER.DB OPENERS — delegates to core::rb_conn
// ─────────────────────────────────────────────────────────────

/// Open rekordbox master.db for **read-only** access.
fn open_rb_master_db_readonly(path: &str) -> Result<rusqlite::Connection, String> {
    core::rb_conn::open_readonly(path)
}

/// Open rekordbox master.db for **read-write** access (writes to encrypted DB in-place).
fn open_rb_master_db_readwrite(path: &str) -> Result<rusqlite::Connection, String> {
    core::rb_conn::open_readwrite(path)
}

fn read_rekordbox_master_db(home: &str) -> Option<RbXmlResult> {
    let master_db = format!("{}/master.db", rb_dir(&home));
    if !std::path::Path::new(&master_db).exists() {
        return None;
    }

    let t0 = std::time::Instant::now();

    // Open master.db directly with bundled sqlcipher — no CLI, no temp files
    let result = (|| -> Result<RbXmlResult, String> {
        let conn = open_rb_master_db_readonly(&master_db)?;

        // ── Query tracks with JOINs for names ──
        let mut stmt = conn.prepare(
            "SELECT c.ID, c.FolderPath, c.FileNameL, c.Title,
                    COALESCE(a.Name, '') as ArtistName,
                    COALESCE(al.Name, '') as AlbumName,
                    COALESCE(g.Name, '') as GenreName,
                    c.BPM, COALESCE(k.ScaleName, '') as KeyName,
                    c.BitRate, c.SampleRate, c.Length,
                    c.DJPlayCount, c.Rating, c.StockDate,
                    c.FileSize, COALESCE(l.Name, '') as LabelName,
                    COALESCE(rmx.Name, '') as Remixer,
                    COALESCE(c.ReleaseYear, 0) as Year,
                    COALESCE(c.Commnt, '') as Comment,
                    COALESCE(c.FileType, 0) as Kind,
                    COALESCE(c.AnalysisDataPath, '') as AnalysisDataPath
             FROM djmdContent c
             LEFT JOIN djmdArtist a ON c.ArtistID = a.ID
             LEFT JOIN djmdAlbum al ON c.AlbumID = al.ID
             LEFT JOIN djmdGenre g ON c.GenreID = g.ID
             LEFT JOIN djmdKey k ON c.KeyID = k.ID
             LEFT JOIN djmdLabel l ON c.LabelID = l.ID
             LEFT JOIN djmdArtist rmx ON c.RemixerID = rmx.ID
             WHERE c.FolderPath IS NOT NULL AND c.FolderPath != ''"
        ).map_err(|e| format!("prepare tracks query: {}", e))?;

        let tracks: Vec<RbXmlTrack> = stmt.query_map([], |row| {
            let id: String = row.get::<_, String>(0).unwrap_or_default();
            let folder: String = row.get::<_, String>(1).unwrap_or_default();
            let _filename: String = row.get::<_, String>(2).unwrap_or_default();
            let file_path = folder.clone(); // FolderPath already contains the full path including filename
            let duration_ms: i64 = row.get::<_, i64>(11).unwrap_or(0);
            let bpm_raw: f64 = row.get::<_, f64>(7).unwrap_or(0.0);
            let bpm_str = if bpm_raw > 0.0 {
                format!("{:.2}", bpm_raw / 100.0) // rekordbox stores BPM * 100
            } else {
                String::new()
            };

            Ok(RbXmlTrack {
                track_id: id,
                name: row.get::<_, String>(3).unwrap_or_default(),
                artist: row.get::<_, String>(4).unwrap_or_default(),
                album: row.get::<_, String>(5).unwrap_or_default(),
                genre: row.get::<_, String>(6).unwrap_or_default(),
                bpm: bpm_str,
                tonality: row.get::<_, String>(8).unwrap_or_default(),
                bitrate: row.get::<_, i64>(9).unwrap_or(0),
                sample_rate: row.get::<_, i64>(10).unwrap_or(0),
                total_time: duration_ms, // Length is already in seconds
                play_count: row.get::<_, u32>(12).unwrap_or(0),
                rating: row.get::<_, u32>(13).unwrap_or(0),
                date_added: row.get::<_, String>(14).unwrap_or_default(),
                location: String::new(),
                file_path,
                label: row.get::<_, String>(16).unwrap_or_default(),
                remixer: row.get::<_, String>(17).unwrap_or_default(),
                year: row.get::<_, i64>(18).map(|y| if y > 0 { y.to_string() } else { String::new() }).unwrap_or_default(),
                comment: row.get::<_, String>(19).unwrap_or_default(),
                kind: row.get::<_, i64>(20).map(|k| k.to_string()).unwrap_or_default(),
                size: row.get::<_, i64>(15).unwrap_or(0),
                analysis_path: row.get::<_, String>(21).unwrap_or_default(),
            })
        }).map_err(|e| format!("query tracks: {}", e))?
          .filter_map(|r| r.ok())
          .collect();

        // ── Query playlists ──
        let mut pl_stmt = conn.prepare(
            "SELECT ID, Name, ParentID, Seq
             FROM djmdPlaylist
             ORDER BY ParentID, Seq"
        ).map_err(|e| format!("prepare playlists query: {}", e))?;

        let mut playlists: Vec<RbXmlPlaylistNode> = Vec::new();
        let pl_rows: Vec<(String, String, Option<String>, i64)> = pl_stmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0).unwrap_or_default(),
                row.get::<_, String>(1).unwrap_or_default(),
                row.get::<_, Option<String>>(2).unwrap_or(None),
                row.get::<_, i64>(3).unwrap_or(0),
            ))
        }).map_err(|e| format!("query playlists: {}", e))?
          .filter_map(|r| r.ok())
          .collect();

        // ── Query playlist memberships ──
        let mut mem_stmt = conn.prepare(
            "SELECT sp.PlaylistID, c.FolderPath as FilePath
             FROM djmdSongPlaylist sp
             JOIN djmdContent c ON sp.ContentID = c.ID
             ORDER BY sp.TrackNo"
        ).map_err(|e| format!("prepare membership query: {}", e))?;

        let mut membership: std::collections::HashMap<String, Vec<String>> = std::collections::HashMap::new();
        let _ = mem_stmt.query_map([], |row| {
            let pl_id: String = row.get(0).unwrap_or_default();
            let path: String = row.get(1).unwrap_or_default();
            Ok((pl_id, path))
        }).map_err(|e| format!("query membership: {}", e))?
          .filter_map(|r| r.ok())
          .for_each(|(pl_id, path)| {
              membership.entry(pl_id).or_default().push(path);
          });

        // Build playlist nodes — check if it has children (folder) or tracks (playlist)
        let child_parents: std::collections::HashSet<String> = pl_rows.iter()
            .filter_map(|(_, _, parent, _)| parent.clone())
            .collect();

        for (id, name, parent_id, _) in &pl_rows {
            if name == "root" || name == "ROOT" { continue; }
            let has_children = child_parents.contains(id);
            let track_keys = membership.get(id).cloned().unwrap_or_default();
            let node_type = if has_children && track_keys.is_empty() { 0u8 } else { 1u8 };
            playlists.push(RbXmlPlaylistNode {
                db_id: Some(id.clone()),
                name: name.clone(),
                node_type,
                parent_id: parent_id.clone(),
                track_keys,
            });
        }

        Ok(RbXmlResult { tracks, playlists })
    })();

    match result {
        Ok(data) => {
            eprintln!("[rb-reader] loaded {} tracks, {} playlists from master.db in {:?}",
                data.tracks.len(), data.playlists.len(), t0.elapsed());
            Some(data)
        }
        Err(e) => {
            eprintln!("[rb-reader] master.db read failed: {}", e);
            None
        }
    }
}

// decode_rb_location has been extracted to core::rekordbox module.

// xml_attr has been extracted to core::rekordbox module.

// xml_unescape has been extracted to core::rekordbox module.

// parse_rekordbox_xml has been extracted to core::rekordbox module.

#[tauri::command]
fn detect_libraries() -> Vec<DetectedLibrary> {
    let home = std::env::var("HOME").unwrap_or_default();
    let mut results = Vec::new();

    // Rekordbox: prefer XML for track count (master.db is encrypted)
    let rb_dir = rb_dir(&home);
    let rb_db = format!("{}/master.db", rb_dir);
    if std::path::Path::new(&rb_db).exists() {
        let track_count = if let Some(data) = get_rekordbox_data(&home) {
            data.tracks.len()
        } else {
            count_rekordbox_tracks(&rb_dir)
        };
        results.push(DetectedLibrary {
            kind: "rekordbox".into(),
            path: rb_db,
            track_count,
        });
    }

    let serato_path = format!("{}/database V2", serato_dir(&home));
    if std::path::Path::new(&serato_path).exists() {
        results.push(DetectedLibrary {
            kind: "serato".into(),
            track_count: count_serato_tracks(&serato_path),
            path: serato_path,
        });
    }
    results
}

// ─────────────────────────────────────────────────────────────
//  ANALYSIS PERSISTENCE — survives app relaunch
// ─────────────────────────────────────────────────────────────

// ANALYSIS_VERSION has been extracted to core::db module.

// analysis_db_path has been extracted to core::db module.

// source_fingerprint has been extracted to core::db module.

// init_analysis_db has been extracted to core::db module.

/// Save analysis summary — reads in-memory caches, delegates to core::db.
fn save_analysis_summary(counts: &HealthCounts, track_count: usize) {
    let lib_filter = ACTIVE_LIBRARY_FILTER.lock()
        .unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned"); e.into_inner() })
        .clone();
    let meta_issues_json: Option<String> = {
        let cache = METADATA_ISSUES_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned"); e.into_inner() });
        cache.as_ref().and_then(|issues| serde_json::to_string(issues).ok())
    };
    let dup_result_json: Option<String> = {
        let cache = DUPLICATE_RESULT_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned"); e.into_inner() });
        cache.as_ref().and_then(|result| serde_json::to_string(result).ok())
    };
    let counts_val = serde_json::to_value(counts).unwrap_or_default();
    core::db::save_analysis_summary(&counts_val, track_count, &lib_filter, meta_issues_json, dup_result_json);
}

/// Save health tracks — delegates to core::db.
fn save_health_tracks(tracks: &[HealthTrack]) {
    core::db::save_health_tracks(tracks);
}

// is_analysis_fresh has been extracted to core::db module.

/// Load health tracks from DB — reads ACTIVE_LIBRARY_FILTER, delegates to core::db.
fn load_health_tracks_from_db() -> Option<Vec<HealthTrack>> {
    let lib_filter = ACTIVE_LIBRARY_FILTER.lock()
        .unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned"); e.into_inner() })
        .clone();
    core::db::load_health_tracks_from_db(&lib_filter)
}

// load_metadata_issues_from_db has been extracted to core::db module.

// load_duplicate_result_from_db has been extracted to core::db module.

#[derive(serde::Serialize)]
struct AnalysisSummary {
    counts: HealthCounts,
    #[serde(rename = "scanDate")]
    scan_date: String,
    #[serde(rename = "trackCount")]
    track_count: usize,
    #[serde(rename = "libFilter")]
    lib_filter: String,
}

#[tauri::command]
fn get_last_analysis() -> Option<AnalysisSummary> {
    let path = analysis_db_path();
    if !path.exists() { return None; }
    let conn = rusqlite::Connection::open_with_flags(
        &path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
    ).ok()?;
    if !is_analysis_fresh(&conn) { return None; }

    let row: (String, i64, String, String) = conn.query_row(
        "SELECT scan_date, track_count, lib_filter, counts_json FROM analysis_meta WHERE id = 1", [],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    ).ok()?;

    let counts: HealthCounts = serde_json::from_str(&row.3).ok()?;
    Some(AnalysisSummary {
        counts,
        scan_date: row.0,
        track_count: row.1 as usize,
        lib_filter: row.2,
    })
}

#[derive(serde::Serialize, serde::Deserialize)]
struct HealthCounts {
    duplicates: usize,
    quality: usize,
    #[serde(rename = "missingTags")]
    missing_tags: usize,
    #[serde(rename = "missingFiles")]
    missing_files: usize,
    orphans: usize,
    #[serde(rename = "unknownArtists")]
    unknown_artists: usize,
    metadata: usize,
}

#[derive(serde::Serialize, Clone)]
struct ScanProgress {
    phase: String,
    progress: f32,
}

// User-configurable quality threshold (kbps). Default 320.
// Cache/setting — poison recovery via into_inner() is acceptable
static QUALITY_THRESHOLD: Mutex<i64> = Mutex::new(320);

// Active library filter: "all", "rekordbox", or "serato"
// Cache/setting — poison recovery via into_inner() is acceptable
static ACTIVE_LIBRARY_FILTER: Mutex<String> = Mutex::new(String::new());

#[tauri::command]
fn set_active_library_filter(source: String) {
    let mut s = ACTIVE_LIBRARY_FILTER.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
    *s = source;
    // Clear cache so drilldowns pick up the new filter
    clear_health_track_cache();
}

#[tauri::command]
fn set_quality_threshold(threshold: i64) {
    let mut t = QUALITY_THRESHOLD.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
    *t = threshold.clamp(128, 1024);
}

#[tauri::command]
async fn analyze_libraries(app: tauri::AppHandle, entitlements: State<'_, EntitlementState>) -> Result<HealthCounts, String> {
    require_plan(&entitlements, "pro")?;
    tauri::async_runtime::spawn_blocking(move || {
    // Clear cached health tracks so drilldowns use fresh data
    clear_health_track_cache();

    let home = std::env::var("HOME").unwrap_or_default();
    let mut counts = HealthCounts {
        duplicates: 0,
        quality: 0,
        missing_tags: 0,
        missing_files: 0,
        orphans: 0,
        unknown_artists: 0,
        metadata: 0,
    };

    // Progress helper — emits granular per-track progress within each phase.
    // Each phase occupies a percentage range (e.g., 35–50%).
    // `phase_emit` sends an update every N tracks to avoid flooding the event bus.
    let emit = {
        let app = app.clone();
        move |phase: &str, progress: f32| {
            let _ = app.emit("scan-progress", ScanProgress {
                phase: phase.to_string(),
                progress,
            });
        }
    };

    emit("Parsing libraries…", 2.0);

    // ── Collect all track file paths + metadata from both libraries ──
    struct TrackInfo {
        file_path: String,
        title: String,
        artist: String,
        genre: String,
        bpm: String,
        key: String,
        bitrate: Option<i64>,
        play_count: u32,
        source: String, // "rekordbox" or "serato"
        date_added: Option<String>,
    }
    let mut all_tracks: Vec<TrackInfo> = Vec::new();

    // ── rekordbox (master.db via sqlcipher → XML fallback) ──
    if let Some(result) = get_rekordbox_data(&home) {
        emit("Reading rekordbox library…", 5.0);
        let rb_total = result.tracks.len();
        for (i, t) in result.tracks.into_iter().enumerate() {
            all_tracks.push(TrackInfo {
                date_added: if t.date_added.is_empty() { None } else { Some(t.date_added) },
                file_path: t.file_path,
                title: t.name,
                artist: t.artist,
                genre: t.genre,
                bpm: t.bpm,
                key: t.tonality,
                bitrate: if t.bitrate > 0 { Some(t.bitrate) } else { None },
                play_count: t.play_count,
                source: "rekordbox".into(),
            });
            if rb_total > 0 && i % 200 == 0 {
                let pct = 5.0 + (i as f32 / rb_total as f32) * 15.0; // 5–20%
                emit("Parsing rekordbox…", pct);
            }
        }
    } else {
        // Fallback: networkAnalyze6.db only has file paths
        let rb_db = format!("{}/networkAnalyze6.db", rb_dir(&home));
        if std::path::Path::new(&rb_db).exists() {
            if let Ok(conn) = rusqlite::Connection::open_with_flags(
                &rb_db,
                rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
            ) {
                let sql = "SELECT SongFilePath FROM manage_tbl";
                if let Ok(mut stmt) = conn.prepare(sql) {
                    let rows = stmt.query_map([], |row| {
                        let fp: String = row.get::<_, String>(0).unwrap_or_default();
                        let filename = std::path::Path::new(&fp)
                            .file_stem()
                            .and_then(|s| s.to_str())
                            .unwrap_or("")
                            .to_string();
                        Ok(TrackInfo {
                            file_path: fp,
                            title: filename,
                            artist: String::new(),
                            genre: String::new(),
                            bpm: String::new(),
                            key: String::new(),
                            bitrate: None,
                            play_count: 0,
                            source: "rekordbox".into(),
                            date_added: None,
                        })
                    });
                    if let Ok(rows) = rows {
                        for row in rows.flatten() {
                            all_tracks.push(row);
                        }
                    }
                }
            }
        }
    }

    emit("Parsing Serato…", 20.0);

    // ── Serato (binary DB) ──
    let serato_db = format!("{}/database V2", serato_dir(&home));
    if std::path::Path::new(&serato_db).exists() {
        let track_map = parse_serato_main_db(&serato_db);
        let sr_total = track_map.len();
        for (i, (fp, t)) in track_map.iter().enumerate() {
            let da = std::fs::metadata(fp).ok()
                .and_then(|m| m.created().ok().or_else(|| m.modified().ok()))
                .map(|ts| {
                    let dt: chrono::NaiveDateTime = chrono::DateTime::<chrono::Utc>::from(ts).naive_utc();
                    dt.format("%Y-%m-%d").to_string()
                });
            all_tracks.push(TrackInfo {
                file_path: fp.clone(),
                title: t.title.clone(),
                artist: t.artist.clone(),
                genre: t.genre.clone(),
                bpm: t.bpm.clone(),
                key: t.key.clone(),
                bitrate: None,
                play_count: 0, // enriched from sessions below
                source: "serato".into(),
                date_added: da,
            });
            if sr_total > 0 && i % 200 == 0 {
                let pct = 20.0 + (i as f32 / sr_total as f32) * 10.0; // 20–30%
                emit("Parsing Serato…", pct);
            }
        }
    }

    // ── Warm-cache: compute sync conflicts (rb vs sr comparison) before dedup/filter ──
    // This runs while both libraries are still in all_tracks, so Sync Conflicts drilldown is instant.
    {
        let mut rb_map: HashMap<String, &TrackInfo> = HashMap::new();
        for t in all_tracks.iter() {
            if t.source == "rekordbox" {
                rb_map.insert(t.file_path.replace('\\', "/").to_lowercase(), t);
            }
        }
        let mut issues: Vec<HealthTrack> = Vec::new();
        for t in all_tracks.iter() {
            if t.source != "serato" { continue; }
            let key = t.file_path.replace('\\', "/").to_lowercase();
            if let Some(rb) = rb_map.get(&key) {
                let mut diffs = Vec::new();
                if !rb.title.is_empty() && !t.title.is_empty() && rb.title.trim() != t.title.trim() {
                    diffs.push("title".into());
                }
                if !rb.artist.is_empty() && !t.artist.is_empty() && rb.artist.trim() != t.artist.trim() {
                    diffs.push("artist".into());
                }
                if !rb.bpm.is_empty() && !t.bpm.is_empty() && rb.bpm.trim() != t.bpm.trim() {
                    diffs.push("bpm".into());
                }
                if !rb.key.is_empty() && !t.key.is_empty() && rb.key.trim() != t.key.trim() {
                    diffs.push("key".into());
                }
                if !diffs.is_empty() {
                    issues.push(HealthTrack {
                        title: rb.title.clone(), artist: rb.artist.clone(), genre: rb.genre.clone(),
                        bpm: rb.bpm.clone(), key: rb.key.clone(),
                        bitrate: rb.bitrate,
                        file_path: rb.file_path.clone(), source: "rekordbox".into(),
                        missing_fields: diffs,
                        play_count: None, date_added: None,
                        cleaned_title: None,
                    });
                }
            }
        }
        let mut meta_cache = METADATA_ISSUES_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
        *meta_cache = Some(issues);
    }

    // Filter by active library selection
    let lib_filter = ACTIVE_LIBRARY_FILTER.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() }).clone();
    if lib_filter == "rekordbox" {
        all_tracks.retain(|t| t.source == "rekordbox");
    } else if lib_filter == "serato" {
        all_tracks.retain(|t| t.source == "serato");
    }
    // "all" or empty → keep everything, but de-duplicate by file_path.
    // When the same file exists in both libraries, keep the entry with
    // richer metadata (more non-empty fields) so health checks are accurate.
    {
        let mut seen: HashMap<String, usize> = HashMap::new();
        let mut deduped: Vec<TrackInfo> = Vec::with_capacity(all_tracks.len());
        for t in all_tracks.into_iter() {
            let key = t.file_path.replace('\\', "/").to_lowercase();
            if let Some(&existing_idx) = seen.get(&key) {
                // Compare richness: count non-empty fields
                let existing = &deduped[existing_idx];
                let existing_score = [!existing.title.is_empty(), !existing.artist.is_empty(),
                    !existing.genre.is_empty(), !existing.bpm.is_empty() && existing.bpm != "0",
                    !existing.key.is_empty(), existing.bitrate.is_some(), existing.play_count > 0]
                    .iter().filter(|&&b| b).count();
                let new_score = [!t.title.is_empty(), !t.artist.is_empty(),
                    !t.genre.is_empty(), !t.bpm.is_empty() && t.bpm != "0",
                    !t.key.is_empty(), t.bitrate.is_some(), t.play_count > 0]
                    .iter().filter(|&&b| b).count();
                if new_score > existing_score {
                    deduped[existing_idx] = t;
                }
            } else {
                seen.insert(key, deduped.len());
                deduped.push(t);
            }
        }
        all_tracks = deduped;
    }

    let track_count = all_tracks.len();
    let throttle = (track_count / 50).max(1); // emit ~50 updates per phase

    // ── Analysis ──
    // Progress is mapped to 6 equal slices (0-16.7, 16.7-33.3, etc.)
    // matching the 6 UI module cards. Each phase emits granular per-track
    // progress to keep bars filling smoothly.
    let slice = 100.0 / 6.0;

    // ── Phase 1: Missing Files (0 – 16.7%) ──
    // Filesystem stat calls — this is the heaviest phase
    emit("Checking file references…", 0.5);
    for (i, t) in all_tracks.iter().enumerate() {
        if !t.file_path.is_empty() && !std::path::Path::new(&t.file_path).exists() {
            counts.missing_files += 1;
        }
        if i % throttle == 0 {
            let pct = (i as f32 / track_count as f32) * slice;
            emit("Checking file references…", pct);
        }
    }

    // ── Phase 2: Duplicates (16.7 – 33.3%) ──
    // Run full duplicate detection here so progress fills naturally during this phase.
    emit("Comparing track groups…", slice);
    let dup_result = build_duplicate_clusters();
    counts.duplicates = dup_result.clusters.iter()
        .map(|c| c.tracks.len().saturating_sub(1))
        .sum();
    {
        let mut dup_cache = DUPLICATE_RESULT_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
        *dup_cache = Some(dup_result);
    }
    emit("Comparing track groups…", slice * 2.0 - 0.5);

    // ── Phase 3: Quality (33.3 – 50%) ──
    emit("Evaluating audio quality…", slice * 2.0);
    let q_threshold = QUALITY_THRESHOLD.lock().map(|t| *t).unwrap_or(320);
    for (i, t) in all_tracks.iter().enumerate() {
        if let Some(br) = t.bitrate {
            let lossless = t.file_path.ends_with(".flac")
                || t.file_path.ends_with(".alac")
                || t.file_path.ends_with(".wav")
                || t.file_path.ends_with(".aiff")
                || t.file_path.ends_with(".aif");
            if br > 0 && br < q_threshold && !lossless {
                counts.quality += 1;
            }
        }
        if i % throttle == 0 {
            let pct = slice * 2.0 + (i as f32 / track_count as f32) * slice;
            emit("Evaluating audio quality…", pct);
        }
    }

    // ── Phase 4: Missing Tags (50 – 66.7%) ──
    emit("Scanning metadata fields…", slice * 3.0);
    for (i, t) in all_tracks.iter().enumerate() {
        let missing = t.artist.trim().is_empty()
            || is_effectively_empty_title(t.title.trim())
            || t.genre.trim().is_empty()
            || t.bpm.trim().is_empty()
            || t.bpm.trim() == "0"
            || t.bpm.trim() == "0.00"
            || t.key.trim().is_empty();
        if missing {
            counts.missing_tags += 1;
        }
        if i % throttle == 0 {
            let pct = slice * 3.0 + (i as f32 / track_count as f32) * slice;
            emit("Scanning metadata fields…", pct);
        }
    }

    // ── Phase 5: Stale Tracks (66.7 – 83.3%) ──
    // Count tracks that have never been played (play_count == 0)
    emit("Checking for stale tracks…", slice * 4.0);

    // Enrich Serato tracks with play counts from session files
    let serato_play_counts: HashMap<String, u32> = {
        let sessions_dir = format!("{}/History/Sessions", serato_dir(&home));
        if std::path::Path::new(&sessions_dir).exists() {
            count_serato_plays(&sessions_dir)
        } else {
            HashMap::new()
        }
    };
    // Apply session play counts to serato tracks
    for t in all_tracks.iter_mut() {
        if t.source == "serato" {
            if let Some(&pc) = serato_play_counts.get(&t.file_path) {
                t.play_count = pc;
            }
        }
    }

    let mut stale_count = 0usize;
    for (i, t) in all_tracks.iter().enumerate() {
        if t.artist.trim().is_empty() || t.artist.trim().to_lowercase() == "unknown artist" {
            counts.unknown_artists += 1;
        }
        if t.play_count == 0 {
            stale_count += 1;
        }
        if i % throttle == 0 {
            let pct = slice * 4.0 + (i as f32 / track_count as f32) * slice;
            emit("Checking for stale tracks…", pct);
        }
    }
    counts.orphans = stale_count;

    // ── Phase 6: Sync Conflicts (83.3 – 100%) ──
    // Use the rb-vs-sr conflict count from METADATA_ISSUES_CACHE (computed earlier).
    // This ensures the sidebar count matches what the Sync Conflicts drilldown shows.
    emit("Checking sync conflicts…", slice * 5.0);
    counts.metadata = {
        let cache = METADATA_ISSUES_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
        cache.as_ref().map_or(0, |v| v.len())
    };

    emit("Finalizing…", 99.0);

    // Populate HEALTH_TRACK_CACHE so drilldown clicks are instant
    // (avoids re-parsing both libraries on first card click)
    {
        let health_tracks: Vec<HealthTrack> = all_tracks.into_iter().map(|t| HealthTrack {
            title: t.title,
            artist: t.artist,
            genre: t.genre,
            bpm: t.bpm,
            key: t.key,
            bitrate: t.bitrate,
            file_path: t.file_path,
            source: t.source,
            missing_fields: Vec::new(),
            play_count: Some(t.play_count),
            date_added: t.date_added,
            cleaned_title: None,
        }).collect();
        let mut cache = HEALTH_TRACK_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
        *cache = Some(health_tracks);
    }

    // Persist analysis to disk so it survives app relaunch
    save_analysis_summary(&counts, track_count);
    {
        let cache = HEALTH_TRACK_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
        if let Some(ref tracks) = *cache {
            save_health_tracks(tracks);
        }
    }

    counts
    }).await.map_err(|e| e.to_string())
}

// ─────────────────────────────────────────────────────────────
//  HEALTH DRILL-DOWN — shared track struct + collection helper
// ─────────────────────────────────────────────────────────────

#[derive(serde::Serialize, serde::Deserialize, Clone)]
struct HealthTrack {
    title: String,
    artist: String,
    genre: String,
    bpm: String,
    key: String,
    bitrate: Option<i64>,
    #[serde(rename = "filePath")]
    file_path: String,
    source: String,
    #[serde(rename = "missingFields")]
    missing_fields: Vec<String>,
    #[serde(rename = "playCount")]
    play_count: Option<u32>,
    #[serde(rename = "dateAdded")]
    date_added: Option<String>,
    /// Cleaned title derived from filename when the original title is empty/generic.
    /// Only populated for tracks flagged with missing title.
    #[serde(rename = "cleanedTitle")]
    cleaned_title: Option<String>,
}

// Cached health tracks — avoids re-parsing XML/DB on every drilldown click
// Cache only — poison recovery via into_inner() is acceptable
static HEALTH_TRACK_CACHE: std::sync::Mutex<Option<Vec<HealthTrack>>> =
    std::sync::Mutex::new(None);

// Cached duplicate result — populated during analyze_libraries so Duplicates card is instant
static DUPLICATE_RESULT_CACHE: std::sync::Mutex<Option<DuplicateResult>> =
    std::sync::Mutex::new(None);

// Cached sync-conflict (metadata issues) result — populated during analyze_libraries
// so Sync Conflicts drilldown avoids reparsing both databases
static METADATA_ISSUES_CACHE: std::sync::Mutex<Option<Vec<HealthTrack>>> =
    std::sync::Mutex::new(None);

// clear_analysis_db has been extracted to core::db module.

/// Clear all health caches (call when starting a new analysis).
fn clear_health_track_cache() {
    let mut cache = HEALTH_TRACK_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
    *cache = None;
    let mut dup_cache = DUPLICATE_RESULT_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
    *dup_cache = None;
    let mut meta_cache = METADATA_ISSUES_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
    *meta_cache = None;
}

/// Collect all tracks from both libraries for drill-down queries.
/// Results are cached so repeated drilldown clicks are instant.
fn collect_all_health_tracks() -> Vec<HealthTrack> {
    // 1. In-memory cache (fastest — same session, post-Analyze)
    {
        let cache = HEALTH_TRACK_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
        if let Some(ref cached) = *cache {
            return cached.clone();
        }
    }

    // 2. SQLite durable cache (fast — post-relaunch, previous Analyze persisted)
    if let Some(tracks) = load_health_tracks_from_db() {
        // Warm the in-memory cache so subsequent calls are instant
        let mut cache = HEALTH_TRACK_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
        *cache = Some(tracks.clone());
        return tracks;
    }

    // 3. Cold reparse (slow — no cache at all, first-ever use)
    let home = std::env::var("HOME").unwrap_or_default();
    let mut all: Vec<HealthTrack> = Vec::new();

    // rekordbox
    if let Some(result) = get_rekordbox_data(&home) {
        for t in result.tracks {
            all.push(HealthTrack {
                title: t.name, artist: t.artist, genre: t.genre,
                bpm: t.bpm, key: t.tonality,
                bitrate: if t.bitrate > 0 { Some(t.bitrate) } else { None },
                file_path: t.file_path, source: "rekordbox".into(),
                missing_fields: Vec::new(),
                play_count: Some(t.play_count),
                date_added: if t.date_added.is_empty() { None } else { Some(t.date_added) },
                cleaned_title: None,
            });
        }
    }

    // serato — enrich with play counts from session files
    let serato_db = format!("{}/database V2", serato_dir(&home));
    if std::path::Path::new(&serato_db).exists() {
        let track_map = parse_serato_main_db(&serato_db);
        let sessions_dir = format!("{}/History/Sessions", serato_dir(&home));
        let play_counts = if std::path::Path::new(&sessions_dir).exists() {
            count_serato_plays(&sessions_dir)
        } else {
            HashMap::new()
        };
        for (fp, t) in &track_map {
            let pc = play_counts.get(fp).copied().unwrap_or(0);
            all.push(HealthTrack {
                title: t.title.clone(), artist: t.artist.clone(),
                genre: String::new(), bpm: t.bpm.clone(), key: t.key.clone(),
                bitrate: None, file_path: fp.clone(), source: "serato".into(),
                missing_fields: Vec::new(),
                play_count: Some(pc),
                date_added: std::fs::metadata(fp).ok()
                    .and_then(|m| m.created().ok().or_else(|| m.modified().ok()))
                    .map(|t| {
                        let dt: chrono::NaiveDateTime = chrono::DateTime::<chrono::Utc>::from(t).naive_utc();
                        dt.format("%Y-%m-%d").to_string()
                    }),
                cleaned_title: None,
            });
        }
    }

    // Filter by active library selection
    let lib_filter = ACTIVE_LIBRARY_FILTER.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() }).clone();
    if lib_filter == "rekordbox" {
        all.retain(|t| t.source == "rekordbox");
    } else if lib_filter == "serato" {
        all.retain(|t| t.source == "serato");
    }

    // Store in cache
    let mut cache = HEALTH_TRACK_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
    *cache = Some(all.clone());

    all
}

#[tauri::command]
fn get_low_quality_tracks() -> Vec<HealthTrack> {
    let q_threshold = QUALITY_THRESHOLD.lock().map(|t| *t).unwrap_or(320);
    collect_all_health_tracks()
        .into_iter()
        .filter(|t| {
            let lossless = t.file_path.ends_with(".flac")
                || t.file_path.ends_with(".alac")
                || t.file_path.ends_with(".wav")
                || t.file_path.ends_with(".aiff")
                || t.file_path.ends_with(".aif");
            matches!(t.bitrate, Some(br) if br > 0 && br < q_threshold) && !lossless
        })
        .collect()
}

/// Returns true if a title is empty or a generic placeholder that carries no
/// meaningful track identity. Used by both the scan-phase counter and the
/// drilldown filter so counts always match.
///
/// Matches:
///   - empty / whitespace-only
///   - bare numbers: "01", "1", "001"
///   - "Track N" / "Track_N" / "Audio Track N" patterns
///   - "Untitled", "Unknown", "Unknown Title", "No Title"
///   - single-letter titles ("A", "B") which are often vinyl side markers
fn is_effectively_empty_title(title: &str) -> bool {
    if title.is_empty() {
        return true;
    }
    let t = title.to_lowercase();
    // Bare numbers: "01", "1", "001", "0001" etc.
    if t.chars().all(|c| c.is_ascii_digit()) {
        return true;
    }
    // "Track 1", "Track 01", "Track_1", "Audio Track 01"
    let t_no_underscore = t.replace('_', " ");
    let stripped = t_no_underscore.trim();
    if let Some(rest) = stripped.strip_prefix("audio track") {
        return rest.trim().is_empty() || rest.trim().chars().all(|c| c.is_ascii_digit());
    }
    if let Some(rest) = stripped.strip_prefix("track") {
        return rest.trim().is_empty() || rest.trim().chars().all(|c| c.is_ascii_digit());
    }
    // Common placeholders
    matches!(stripped, "untitled" | "unknown" | "unknown title" | "no title" | "new track")
    // Single letter (vinyl side markers without a number are not titles)
    || (title.len() == 1 && title.chars().next().map_or(false, |c| c.is_ascii_alphabetic()))
}

#[tauri::command]
fn get_missing_tags_tracks() -> Vec<HealthTrack> {
    collect_all_health_tracks()
        .into_iter()
        .filter_map(|mut t| {
            let mut missing = Vec::new();
            if t.artist.trim().is_empty() { missing.push("artist".into()); }
            if is_effectively_empty_title(t.title.trim()) { missing.push("title".into()); }
            if t.bpm.trim().is_empty() || t.bpm.trim() == "0" || t.bpm.trim() == "0.00" {
                missing.push("bpm".into());
            }
            if t.key.trim().is_empty() { missing.push("key".into()); }
            // Genre-only tracks are not flagged — genre is included as extra info when other fields are missing
            let has_critical = !missing.is_empty();
            if t.genre.trim().is_empty() { missing.push("genre".into()); }
            if !has_critical { None } else {
                t.missing_fields = missing.clone();
                // Generate cleaned title from filename when title is effectively empty
                if missing.contains(&"title".to_string()) {
                    let filename = std::path::Path::new(&t.file_path)
                        .file_stem()
                        .and_then(|s| s.to_str())
                        .unwrap_or("");
                    let cleaned = core::utils::clean_track_title(filename);
                    if !cleaned.is_empty() && !is_effectively_empty_title(&cleaned) {
                        t.cleaned_title = Some(cleaned);
                    }
                }
                Some(t)
            }
        })
        .collect()
}

#[tauri::command]
fn get_missing_files_tracks() -> Vec<HealthTrack> {
    collect_all_health_tracks()
        .into_iter()
        .filter(|t| !t.file_path.is_empty() && !std::path::Path::new(&t.file_path).exists())
        .collect()
}

#[tauri::command]
fn get_stale_tracks() -> Vec<HealthTrack> {
    let mut tracks = collect_all_health_tracks();
    // Keep only tracks that have never been played
    tracks.retain(|t| t.play_count.map_or(true, |c| c == 0));

    // Exclude tracks added in the last 30 days
    let now = chrono::Utc::now().naive_utc().date();
    let cutoff = now - chrono::Duration::days(30);
    let cutoff_str = cutoff.format("%Y-%m-%d").to_string();
    tracks.retain(|t| {
        match &t.date_added {
            Some(d) => d.as_str() <= cutoff_str.as_str(),
            None => true, // Keep tracks with unknown dates
        }
    });

    // Sort by date_added ascending (oldest first), empty dates last
    tracks.sort_by(|a, b| {
        let da = a.date_added.as_deref().unwrap_or("9999");
        let db = b.date_added.as_deref().unwrap_or("9999");
        da.cmp(db)
    });
    tracks
}

#[tauri::command]
fn get_metadata_issues() -> Vec<HealthTrack> {
    // 1. In-memory cache (fastest — same session, post-Analyze)
    {
        let cache = METADATA_ISSUES_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
        if let Some(ref cached) = *cache {
            return cached.clone();
        }
    }

    // 2. SQLite durable cache (fast — post-relaunch)
    if let Some(issues) = load_metadata_issues_from_db() {
        // Warm in-memory cache
        let mut cache = METADATA_ISSUES_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
        *cache = Some(issues.clone());
        return issues;
    }

    // 3. Cold path fallback: reparse both databases (only if Analyze hasn't run yet)
    let home = std::env::var("HOME").unwrap_or_default();
    let lib_filter = ACTIVE_LIBRARY_FILTER.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() }).clone();
    let mut rb_map: std::collections::HashMap<String, HealthTrack> = std::collections::HashMap::new();
    let mut issues: Vec<HealthTrack> = Vec::new();

    if lib_filter != "serato" {
        if let Some(result) = get_rekordbox_data(&home) {
            for t in result.tracks {
                rb_map.insert(t.file_path.clone(), HealthTrack {
                    title: t.name, artist: t.artist, genre: t.genre,
                    bpm: t.bpm, key: t.tonality,
                    bitrate: if t.bitrate > 0 { Some(t.bitrate) } else { None },
                    file_path: t.file_path, source: "rekordbox".into(),
                    missing_fields: Vec::new(),
                    play_count: None, date_added: None,
                    cleaned_title: None,
                });
            }
        }
    }

    if lib_filter != "rekordbox" {
    let serato_db = format!("{}/database V2", serato_dir(&home));
    if std::path::Path::new(&serato_db).exists() {
        let track_map = parse_serato_main_db(&serato_db);
        for (fp, sr) in &track_map {
            if let Some(rb) = rb_map.get(fp) {
                let mut diffs = Vec::new();
                if !rb.title.is_empty() && !sr.title.is_empty() && rb.title.trim() != sr.title.trim() {
                    diffs.push("title".into());
                }
                if !rb.artist.is_empty() && !sr.artist.is_empty() && rb.artist.trim() != sr.artist.trim() {
                    diffs.push("artist".into());
                }
                if !rb.bpm.is_empty() && !sr.bpm.is_empty() && rb.bpm.trim() != sr.bpm.trim() {
                    diffs.push("bpm".into());
                }
                if !rb.key.is_empty() && !sr.key.is_empty() && rb.key.trim() != sr.key.trim() {
                    diffs.push("key".into());
                }
                if !diffs.is_empty() {
                    let mut track = rb.clone();
                    track.missing_fields = diffs;
                    issues.push(track);
                }
            }
        }
    }
    } // end if lib_filter != "rekordbox"

    issues
}

// ─────────────────────────────────────────────────────────────
//  DUPLICATE DETECTION — cluster duplicates across libraries
// ─────────────────────────────────────────────────────────────

#[derive(serde::Serialize, serde::Deserialize, Clone)]
struct DuplicateTrack {
    title: String,
    artist: String,
    bpm: String,
    key: String,
    duration: String,
    genre: String,
    bitrate: Option<i64>,
    file_path: String,
    sources: Vec<String>,             // ["rb"], ["sr"], or ["rb","sr"]
    #[serde(rename = "sampleRate")]
    sample_rate: Option<i64>,
    #[serde(rename = "dateAdded")]
    date_added: String,
    #[serde(rename = "fileSize")]
    file_size: Option<u64>,
    #[serde(rename = "pathDepth")]
    path_depth: usize,
}

#[derive(serde::Serialize, serde::Deserialize, Clone)]
struct DuplicateCluster {
    id: String,                       // deterministic: sha256(sorted file_paths)
    match_type: String,               // "path" | "content"
    tracks: Vec<DuplicateTrack>,
    #[serde(rename = "recommendedKeepIdx")]
    recommended_keep_idx: usize,
}

#[derive(serde::Serialize, serde::Deserialize, Clone)]
struct DuplicateResult {
    clusters: Vec<DuplicateCluster>,
    #[serde(rename = "totalScanned")]
    total_scanned: usize,
}

// normalize_str, round_bpm, parse_duration_secs, duration_bucket,
// normalize_key, cluster_id have been extracted to core::utils module.

/// Score a track for "recommended keep" ranking (higher = better keep candidate)
fn keep_score(t: &DuplicateTrack) -> (i64, i64, i64, i64) {
    // 1. Best audio quality (bitrate)
    let quality = t.bitrate.unwrap_or(0);
    // 2. Present in both libraries (sources includes both)
    let both_libs = if t.sources.len() > 1 { 1i64 } else { 0i64 };
    // 3. Newest file (date_added as tiebreaker — lexicographic works for ISO dates)
    // Parse YYYY-MM-DD to a simple ordinal: YYYY*10000 + MM*100 + DD
    let date_score: i64 = if t.date_added.len() >= 10 {
        let s = &t.date_added[..10]; // "2024-03-15"
        let parts: Vec<&str> = s.split('-').collect();
        if parts.len() == 3 {
            parts[0].parse::<i64>().unwrap_or(0) * 10000
            + parts[1].parse::<i64>().unwrap_or(0) * 100
            + parts[2].parse::<i64>().unwrap_or(0)
        } else { 0 }
    } else { 0 };
    // 4. Shortest path depth (fewer directories = simpler)
    let depth_score = -(t.path_depth as i64); // negative because lower depth = better
    (quality, both_libs, date_score, depth_score)
}

/// Core duplicate detection logic — used by both analyze_libraries (cache) and detect_duplicates (command).
fn build_duplicate_clusters() -> DuplicateResult {
    let t0 = std::time::Instant::now();
    let home = std::env::var("HOME").unwrap_or_default();
    let lib_filter = ACTIVE_LIBRARY_FILTER.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() }).clone();

    // ── Collect all tracks from both libraries (same as analyze_libraries) ──
    struct RawTrack {
        file_path: String,
        title: String,
        artist: String,
        bpm: String,
        key: String,
        duration: String,
        genre: String,
        bitrate: Option<i64>,
        sample_rate: Option<i64>,
        date_added: String,
        file_size: Option<u64>,
        source: String,
    }
    let mut all_tracks: Vec<RawTrack> = Vec::new();

    // ── rekordbox (XML export) ──
    if lib_filter != "serato" {
    if let Some(result) = get_rekordbox_data(&home) {
        for t in result.tracks {
            all_tracks.push(RawTrack {
                file_path: t.file_path,
                title: t.name,
                artist: t.artist,
                bpm: t.bpm,
                key: t.tonality,
                duration: format!("{}:{:02}", t.total_time / 60, t.total_time % 60),
                genre: t.genre,
                bitrate: if t.bitrate > 0 { Some(t.bitrate) } else { None },
                sample_rate: if t.sample_rate > 0 { Some(t.sample_rate) } else { None },
                date_added: t.date_added.clone(),
                file_size: None, // deferred — resolved only for clustered tracks
                source: "rb".into(),
            });
        }
    }
    } // end if lib_filter != "serato"

    // ── Serato (binary DB) ──
    if lib_filter != "rekordbox" {
    let serato_db = format!("{}/database V2", serato_dir(&home));
    if std::path::Path::new(&serato_db).exists() {
        let track_map = parse_serato_main_db(&serato_db);
        for (fp, t) in &track_map {
            all_tracks.push(RawTrack {
                file_path: fp.clone(),
                title: t.title.clone(),
                artist: t.artist.clone(),
                bpm: t.bpm.clone(),
                key: t.key.clone(),
                duration: String::new(), // Serato binary doesn't have duration in parse
                genre: String::new(),
                bitrate: None,
                sample_rate: None,
                date_added: String::new(),
                file_size: None, // deferred — resolved only for clustered tracks
                source: "sr".into(),
            });
        }
    }
    } // end if lib_filter != "rekordbox"

    let total_scanned = all_tracks.len();
    eprintln!("[detect_duplicates] collected {} tracks in {:?}", total_scanned, t0.elapsed());

    // ── Step 1: Merge same file_path entries from different sources ──
    use std::collections::BTreeMap;
    struct MergedTrack {
        file_path: String,
        title: String,
        artist: String,
        bpm: String,
        key: String,
        duration: String,
        genre: String,
        bitrate: Option<i64>,
        sample_rate: Option<i64>,
        date_added: String,
        file_size: Option<u64>,
        sources: Vec<String>,
    }
    let mut by_path: BTreeMap<String, MergedTrack> = BTreeMap::new();
    for t in &all_tracks {
        let norm_path = normalize_path(&t.file_path);
        let entry = by_path.entry(norm_path.clone()).or_insert_with(|| MergedTrack {
            file_path: norm_path,
            title: t.title.clone(),
            artist: t.artist.clone(),
            bpm: t.bpm.clone(),
            key: t.key.clone(),
            duration: t.duration.clone(),
            genre: t.genre.clone(),
            bitrate: t.bitrate,
            sample_rate: t.sample_rate,
            date_added: t.date_added.clone(),
            file_size: t.file_size,
            sources: vec![],
        });
        if !entry.sources.contains(&t.source) {
            entry.sources.push(t.source.clone());
        }
        // Prefer non-empty metadata
        if entry.title.is_empty() && !t.title.is_empty() { entry.title = t.title.clone(); }
        if entry.artist.is_empty() && !t.artist.is_empty() { entry.artist = t.artist.clone(); }
        if entry.bpm.is_empty() && !t.bpm.is_empty() { entry.bpm = t.bpm.clone(); }
        if entry.key.is_empty() && !t.key.is_empty() { entry.key = t.key.clone(); }
        if entry.duration.is_empty() && !t.duration.is_empty() { entry.duration = t.duration.clone(); }
        if entry.bitrate.is_none() && t.bitrate.is_some() { entry.bitrate = t.bitrate; }
        if entry.sample_rate.is_none() && t.sample_rate.is_some() { entry.sample_rate = t.sample_rate; }
        if entry.date_added.is_empty() && !t.date_added.is_empty() { entry.date_added = t.date_added.clone(); }
        if entry.file_size.is_none() && t.file_size.is_some() { entry.file_size = t.file_size; }
    }

    let merged: Vec<MergedTrack> = by_path.into_values().collect();

    // ── Step 2: Group by content key ──
    // content_key = normalize(title) + "|" + normalize(artist) + "|" + round(bpm) + "|" + normalize(key) + "|" + duration_bucket
    let mut content_groups: BTreeMap<String, Vec<&MergedTrack>> = BTreeMap::new();
    for t in &merged {
        if t.title.is_empty() && t.artist.is_empty() {
            continue;
        }
        let content_key = format!(
            "{}|{}|{}|{}|{}",
            normalize_str(&t.title),
            normalize_str(&t.artist),
            round_bpm(&t.bpm),
            normalize_key(&t.key),
            duration_bucket(&t.duration),
        );
        content_groups.entry(content_key).or_default().push(t);
    }

    // ── Step 3: Build clusters from groups with ≥2 unique file paths ──
    let mut clusters: Vec<DuplicateCluster> = Vec::new();

    for (_key, group) in &content_groups {
        if group.len() < 2 {
            continue;
        }
        // Check for actual different file paths
        let unique_paths: std::collections::BTreeSet<&str> =
            group.iter().map(|t| t.file_path.as_str()).collect();
        if unique_paths.len() < 2 {
            continue; // Same file in both libs = not a duplicate
        }

        let path_refs: Vec<&str> = unique_paths.iter().copied().collect();
        let cid = cluster_id(&path_refs);

        let dup_tracks: Vec<DuplicateTrack> = group
            .iter()
            .map(|t| {
                let depth = t.file_path.matches('/').count();
                DuplicateTrack {
                    title: t.title.clone(),
                    artist: t.artist.clone(),
                    bpm: t.bpm.clone(),
                    key: t.key.clone(),
                    duration: t.duration.clone(),
                    genre: t.genre.clone(),
                    bitrate: t.bitrate,
                    file_path: t.file_path.clone(),
                    sources: { let mut s = t.sources.clone(); s.sort(); s },
                    sample_rate: t.sample_rate,
                    date_added: t.date_added.clone(),
                    // Resolve file_size lazily — only for clustered tracks
                    file_size: std::path::Path::new(&t.file_path).metadata().ok().map(|m| m.len()),
                    path_depth: depth,
                }
            })
            .collect();

        // Find recommended keep: highest keep_score
        let best_idx = dup_tracks
            .iter()
            .enumerate()
            .max_by_key(|(_, t)| keep_score(t))
            .map(|(i, _)| i)
            .unwrap_or(0);

        clusters.push(DuplicateCluster {
            id: cid,
            match_type: "content".into(),
            tracks: dup_tracks,
            recommended_keep_idx: best_idx,
        });
    }

    // Sort clusters deterministically by ID
    clusters.sort_by(|a, b| a.id.cmp(&b.id));

    eprintln!("[detect_duplicates] {} clusters from {} merged tracks, total {:?}", clusters.len(), total_scanned, t0.elapsed());

    DuplicateResult {
        clusters,
        total_scanned,
    }
}

#[tauri::command]
async fn detect_duplicates(entitlements: State<'_, EntitlementState>) -> Result<DuplicateResult, String> {
    require_plan(&entitlements, "pro")?;
    tauri::async_runtime::spawn_blocking(move || {
        // 1. In-memory cache (fastest — same session, post-Analyze)
        {
            let cache = DUPLICATE_RESULT_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
            if let Some(ref cached) = *cache {
                return cached.clone();
            }
        }
        // 2. SQLite durable cache (fast — post-relaunch)
        if let Some(result) = load_duplicate_result_from_db() {
            // Warm in-memory cache
            let mut cache = DUPLICATE_RESULT_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
            *cache = Some(result.clone());
            return result;
        }
        // 3. Cold path — no prior analyze, compute from scratch
        build_duplicate_clusters()
    }).await.map_err(|e| e.to_string())
}

// ─────────────────────────────────────────────────────────────
//  REKORDBOX XML EXPORT — generate cleaned XML for re-import
// ─────────────────────────────────────────────────────────────

#[derive(serde::Deserialize)]
struct RekordboxCleanupRequest {
    paths_to_remove: Vec<String>,
}

#[derive(serde::Serialize)]
struct RekordboxCleanupResult {
    export_path: String,
    tracks_removed: usize,
    backup_path: Option<String>,
    errors: Vec<String>,
}

#[tauri::command]
fn export_rekordbox_cleanup_xml(request: RekordboxCleanupRequest, entitlements: State<'_, EntitlementState>) -> Result<RekordboxCleanupResult, String> {
    require_plan(&entitlements, "pro")?;
    let home = std::env::var("HOME").unwrap_or_default();
    let mut result = RekordboxCleanupResult {
        export_path: String::new(),
        tracks_removed: 0,
        backup_path: None,
        errors: vec![],
    };

    let xml_path = find_rekordbox_xml(&home)
        .ok_or_else(|| "No rekordbox XML export found".to_string())?;

    // Backup existing XML
    match backup_rekordbox(&home) {
        Ok(dir) => result.backup_path = Some(dir),
        Err(e) => result.errors.push(format!("Backup warning: {}", e)),
    }

    // Read the original XML
    let content = std::fs::read_to_string(&xml_path)
        .map_err(|e| format!("Read XML: {}", e))?;

    // Normalize paths to remove for matching
    let remove_set: HashSet<String> = request.paths_to_remove
        .iter()
        .map(|p| p.replace('\\', "/").to_lowercase())
        .collect();

    // Filter out TRACK elements whose Location decodes to a path in remove_set
    let mut output_lines: Vec<String> = Vec::new();
    let mut removed = 0usize;
    let mut inside_removed_track = false;

    for line in content.lines() {
        let trimmed = line.trim();

        // Self-closing <TRACK ... /> tags
        if trimmed.starts_with("<TRACK ") && trimmed.ends_with("/>") {
            let location = xml_attr(trimmed, "Location");
            let normalized = normalize_path(&decode_rb_location(location));
            if remove_set.contains(&normalized) {
                removed += 1;
                continue; // Skip this track
            }
            output_lines.push(line.to_string());
            continue;
        }

        // Opening <TRACK ...> (multi-line track element)
        if trimmed.starts_with("<TRACK ") && !trimmed.ends_with("/>") {
            let location = xml_attr(trimmed, "Location");
            let normalized = normalize_path(&decode_rb_location(location));
            if remove_set.contains(&normalized) {
                removed += 1;
                inside_removed_track = true;
                continue;
            }
            output_lines.push(line.to_string());
            continue;
        }

        // If inside a removed multi-line track, skip until closing </TRACK>
        if inside_removed_track {
            if trimmed == "</TRACK>" || trimmed.starts_with("</TRACK>") {
                inside_removed_track = false;
            }
            continue;
        }

        output_lines.push(line.to_string());
    }

    // Write cleaned XML to Exports directory
    let ts = timestamp_slug();
    let exports_dir = format!("{}/Music/Cadence/Exports", home);
    std::fs::create_dir_all(&exports_dir).map_err(|e| format!("mkdir exports: {}", e))?;
    let export_path = format!("{}/rekordbox-cleanup-{}.xml", exports_dir, ts);

    std::fs::write(&export_path, output_lines.join("\n"))
        .map_err(|e| format!("Write XML: {}", e))?;

    result.export_path = export_path;
    result.tracks_removed = removed;
    clear_rb_cache(); // Invalidate cached data after XML modification

    Ok(result)
}

// ─────────────────────────────────────────────────────────────
//  LIBRARY TRACKS — full catalog from both libraries
// ─────────────────────────────────────────────────────────────

#[derive(serde::Serialize, Clone)]
pub struct LibraryTrack {
    pub title: String,
    pub artist: String,
    pub bpm: String,
    pub key: String,
    pub duration: String,
    pub genre: String,
    pub bitrate: Option<i64>,
    pub source: String, // "rb" or "sr"
    pub file_path: String,
    pub album: Option<String>,
    pub label: Option<String>,
    pub remixer: Option<String>,
    pub year: Option<String>,
    pub comment: Option<String>,
    pub sample_rate: Option<i64>,
    pub play_count: Option<u32>,
    pub rating: Option<u32>,
    pub date_added: Option<String>,
    pub file_size: Option<i64>,
}

fn list_library_tracks_inner(home: &str) -> Vec<LibraryTrack> {
    let mut tracks: Vec<LibraryTrack> = Vec::new();

    // ── rekordbox (XML export — master.db is encrypted) ──
    if let Some(result) = get_rekordbox_data(home) {
        for t in result.tracks {
            let mins = t.total_time / 60;
            let secs = t.total_time % 60;
            tracks.push(LibraryTrack {
                file_path: normalize_path(&t.file_path),
                title: t.name,
                artist: t.artist,
                bpm: t.bpm,
                key: t.tonality,
                genre: t.genre,
                bitrate: if t.bitrate > 0 { Some(t.bitrate) } else { None },
                source: "rb".into(),
                duration: if t.total_time > 0 {
                    format!("{}:{:02}", mins, secs)
                } else {
                    String::new()
                },
                album: Some(t.album).filter(|s| !s.is_empty()),
                label: Some(t.label).filter(|s| !s.is_empty()),
                remixer: Some(t.remixer).filter(|s| !s.is_empty()),
                year: Some(t.year).filter(|s| !s.is_empty()),
                comment: Some(t.comment).filter(|s| !s.is_empty()),
                sample_rate: if t.sample_rate > 0 { Some(t.sample_rate) } else { None },
                play_count: if t.play_count > 0 { Some(t.play_count) } else { None },
                rating: if t.rating > 0 { Some(t.rating) } else { None },
                date_added: Some(t.date_added).filter(|s| !s.is_empty()),
                file_size: if t.size > 0 { Some(t.size) } else { None },
            });
        }
    } else {
        // Fallback: networkAnalyze6.db has file paths + duration only
        let rb_db = format!("{}/networkAnalyze6.db", rb_dir(&home));
        if std::path::Path::new(&rb_db).exists() {
            if let Ok(conn) = rusqlite::Connection::open_with_flags(
                &rb_db,
                rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
            ) {
                let sql = "SELECT SongFilePath, Duration FROM manage_tbl";
                if let Ok(mut stmt) = conn.prepare(sql) {
                    let rows = stmt.query_map([], |row| {
                        let fp: String = row.get::<_, String>(0).unwrap_or_default();
                        let dur_ms: i64 = row.get::<_, i64>(1).unwrap_or(0);
                        let total_secs = dur_ms / 1000;
                        let mins = total_secs / 60;
                        let secs = total_secs % 60;
                        let filename = std::path::Path::new(&fp)
                            .file_stem()
                            .and_then(|s| s.to_str())
                            .unwrap_or("")
                            .to_string();
                        Ok(LibraryTrack {
                            file_path: normalize_path(&fp),
                            title: filename,
                            artist: String::new(),
                            bpm: String::new(),
                            key: String::new(),
                            genre: String::new(),
                            bitrate: None,
                            source: "rb".into(),
                            duration: if total_secs > 0 {
                                format!("{}:{:02}", mins, secs)
                            } else {
                                String::new()
                            },
                            album: None, label: None, remixer: None,
                            year: None, comment: None, sample_rate: None,
                            play_count: None, rating: None, date_added: None,
                            file_size: None,
                        })
                    });
                    if let Ok(rows) = rows {
                        for row in rows.flatten() {
                            tracks.push(row);
                        }
                    }
                }
            }
        }
    }

    // ── Serato (binary DB) ──
    let serato_db = format!("{}/database V2", serato_dir(&home));
    if std::path::Path::new(&serato_db).exists() {
        let track_map = parse_serato_main_db(&serato_db);
        for (fp, t) in &track_map {
            tracks.push(LibraryTrack {
                file_path: normalize_path(fp),
                title: t.title.clone(),
                artist: t.artist.clone(),
                bpm: t.bpm.clone(),
                key: t.key.clone(),
                genre: String::new(),
                bitrate: None,
                source: "sr".into(),
                duration: String::new(),
                album: None, label: None, remixer: None,
                year: None, comment: None, sample_rate: None,
                play_count: None, rating: None, date_added: None,
                file_size: None,
            });
        }
    }

    tracks
}

#[tauri::command]
fn list_library_tracks() -> Vec<LibraryTrack> {
    let home = std::env::var("HOME").unwrap_or_default();
    list_library_tracks_inner(&home)
}

// ─────────────────────────────────────────────────────────────
//  PLAYLISTS — import from rekordbox + Serato
// ─────────────────────────────────────────────────────────────

#[derive(serde::Serialize, Clone)]
struct PlaylistDTO {
    id: String,
    name: String,
    source: String, // "rekordbox" or "serato"
    parent_id: Option<String>,
    kind: String, // "folder" or "playlist"
}

#[derive(serde::Serialize)]
struct PlaylistResult {
    playlists: Vec<PlaylistDTO>,
    memberships: HashMap<String, Vec<String>>, // playlist_id → file paths
}

// parse_serato_crate has been extracted to core::serato module.

#[tauri::command]
fn list_library_playlists() -> PlaylistResult {
    let home = std::env::var("HOME").unwrap_or_default();
    let mut all_playlists: Vec<PlaylistDTO> = Vec::new();
    let mut all_memberships: HashMap<String, Vec<String>> = HashMap::new();

    // ── Rekordbox playlists (master.db via sqlcipher → XML fallback) ──
    if let Some(result) = get_rekordbox_data(&home) {
        // Build TrackID → file_path lookup (needed when data comes from XML;
        // when from sqlcipher, track_keys are already file paths)
        let id_to_path: HashMap<String, String> = result
            .tracks
            .iter()
            .map(|t| (t.track_id.clone(), t.file_path.clone()))
            .collect();

        for (i, node) in result.playlists.iter().enumerate() {
            let rb_id = format!("rbxml:{}", i + 1);
            let parent_id = node.parent_id.clone();

            all_playlists.push(PlaylistDTO {
                id: rb_id.clone(),
                name: node.name.clone(),
                source: "rekordbox".into(),
                parent_id,
                kind: if node.node_type == 0 {
                    "folder".into()
                } else {
                    "playlist".into()
                },
            });

            // Resolve track keys to file paths
            if node.node_type == 1 && !node.track_keys.is_empty() {
                let paths: Vec<String> = node
                    .track_keys
                    .iter()
                    .map(|k| {
                        // Try ID→path lookup first (XML source), fall back to key as-is (sqlcipher)
                        id_to_path.get(k).cloned().unwrap_or_else(|| k.clone())
                    })
                    .collect();
                if !paths.is_empty() {
                    all_memberships.insert(rb_id, paths);
                }
            }
        }
    }

    // ── Serato crates (Subcrates directory) ──────────────────
    let subcrates_dir = format!("{}/Subcrates", serato_dir(&home));
    if std::path::Path::new(&subcrates_dir).exists() {
        let mut folder_ids: std::collections::HashSet<String> = std::collections::HashSet::new();

        if let Ok(entries) = std::fs::read_dir(&subcrates_dir) {
            let mut crate_files: Vec<std::path::PathBuf> = entries
                .flatten()
                .map(|e| e.path())
                .filter(|p| p.extension().and_then(|e| e.to_str()) == Some("crate"))
                .collect();
            crate_files.sort();

            for path in &crate_files {
                let filename = path
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("")
                    .to_string();
                if filename.is_empty() {
                    continue;
                }

                // Parse %% folder hierarchy
                let parts: Vec<&str> = filename.split("%%").collect();
                let crate_name = parts.last().unwrap_or(&"").to_string();

                // Create parent folder entries
                let mut parent_id: Option<String> = None;
                for idx in 0..parts.len().saturating_sub(1) {
                    let folder_path = parts[..=idx].join("%%");
                    let folder_id = format!("sr:folder:{}", folder_path);
                    if !folder_ids.contains(&folder_id) {
                        let fp = if idx > 0 {
                            Some(format!("sr:folder:{}", parts[..idx].join("%%")))
                        } else {
                            None
                        };
                        all_playlists.push(PlaylistDTO {
                            id: folder_id.clone(),
                            name: parts[idx].to_string(),
                            source: "serato".into(),
                            parent_id: fp,
                            kind: "folder".into(),
                        });
                        folder_ids.insert(folder_id.clone());
                    }
                    parent_id = Some(format!("sr:folder:{}", folder_path));
                }

                // Create playlist entry
                let playlist_id = format!("sr:crate:{}", filename);
                all_playlists.push(PlaylistDTO {
                    id: playlist_id.clone(),
                    name: crate_name,
                    source: "serato".into(),
                    parent_id,
                    kind: "playlist".into(),
                });

                // Parse crate file for track paths
                let tracks = parse_serato_crate(&path.to_string_lossy());
                if !tracks.is_empty() {
                    all_memberships.insert(playlist_id, tracks);
                }
            }
        }
    }

    PlaylistResult {
        playlists: all_playlists,
        memberships: all_memberships,
    }
}

// ─────────────────────────────────────────────────────────────
//  PLAYLIST COUNTS — lightweight, no track resolution
// ─────────────────────────────────────────────────────────────

#[derive(serde::Serialize)]
struct PlaylistCounts {
    rekordbox: u32,
    serato: u32,
}

/// Fast count of real user playlists/crates per platform.
/// Rekordbox: count <NODE Type="1"> entries (playlists) in the XML <PLAYLISTS> section,
///            excluding ROOT and empty-name nodes.
/// Serato:    count .crate files in ~/Music/_Serato_/Subcrates.
#[tauri::command]
fn get_playlist_counts() -> PlaylistCounts {
    let home = std::env::var("HOME").unwrap_or_default();
    let mut rb_count: u32 = 0;
    let mut sr_count: u32 = 0;

    // ── Rekordbox: count playlists from cached data ──
    if let Some(data) = get_rekordbox_data(&home) {
        rb_count = data.playlists.iter()
            .filter(|p| p.node_type == 1 && !p.name.is_empty())
            .count() as u32;
    }

    // ── Serato: count .crate files in Subcrates ──
    let subcrates_dir = format!("{}/Subcrates", serato_dir(&home));
    if std::path::Path::new(&subcrates_dir).exists() {
        if let Ok(entries) = std::fs::read_dir(&subcrates_dir) {
            sr_count = entries
                .flatten()
                .filter(|e| {
                    e.path()
                        .extension()
                        .and_then(|ext| ext.to_str())
                        == Some("crate")
                })
                .count() as u32;
        }
    }

    PlaylistCounts {
        rekordbox: rb_count,
        serato: sr_count,
    }
}

// ─────────────────────────────────────────────────────────────
//  PLAYLIST TREE — lightweight names + hierarchy, no membership
// ─────────────────────────────────────────────────────────────

#[derive(serde::Serialize, Clone)]
struct PlaylistNode {
    id: String,
    name: String,
    source: String,
    parent_id: Option<String>,
    kind: String,
    depth: u32,
}

#[derive(serde::Serialize)]
struct PlaylistTree {
    rekordbox: Vec<PlaylistNode>,
    serato: Vec<PlaylistNode>,
}

/// Fast playlist tree: names + hierarchy only.
/// Rekordbox: parses <NODE> elements from XML <PLAYLISTS> section.
/// Serato: scans .crate files in ~/Music/_Serato_/Subcrates, derives
///         folder hierarchy from %% delimiters in filenames.
#[tauri::command]
fn list_playlists() -> PlaylistTree {
    let home = std::env::var("HOME").unwrap_or_default();
    let mut rb_nodes: Vec<PlaylistNode> = Vec::new();
    let mut sr_nodes: Vec<PlaylistNode> = Vec::new();

    // ── Rekordbox: playlists from cached data (master.db → XML fallback) ──
    if let Some(data) = get_rekordbox_data(&home) {
        // Build DB-ID → rbxml:N mapping for parent_id resolution (sqlcipher source)
        let mut db_id_to_rbxml: HashMap<String, String> = HashMap::new();
        for (i, node) in data.playlists.iter().enumerate() {
            if let Some(ref db_id) = node.db_id {
                db_id_to_rbxml.insert(db_id.clone(), format!("rbxml:{}", i + 1));
            }
        }

        // Compute depth by walking parent chains
        let mut depth_cache: HashMap<String, u32> = HashMap::new();
        for (i, node) in data.playlists.iter().enumerate() {
            let node_id = format!("rbxml:{}", i + 1);
            let mut depth = 0u32;
            let mut current_parent = node.parent_id.clone();
            while let Some(ref pid) = current_parent {
                // Resolve to rbxml:N if it's a DB ID
                let resolved = db_id_to_rbxml.get(pid).cloned().unwrap_or_else(|| pid.clone());
                if let Some(&cached_d) = depth_cache.get(&resolved) {
                    depth += cached_d + 1;
                    break;
                }
                depth += 1;
                // Find the node for this resolved ID
                let parent_idx = resolved.strip_prefix("rbxml:")
                    .and_then(|n| n.parse::<usize>().ok())
                    .map(|n| n.saturating_sub(1));
                current_parent = parent_idx
                    .and_then(|idx| data.playlists.get(idx))
                    .and_then(|p| p.parent_id.clone());
                if depth > 20 { break; } // safety
            }
            depth_cache.insert(node_id, depth);
        }

        for (i, node) in data.playlists.iter().enumerate() {
            let node_id = format!("rbxml:{}", i + 1);
            let parent_id = node.parent_id.as_ref().and_then(|pid| {
                // Map DB ID to rbxml:N, or keep as-is if already rbxml:N
                if pid.starts_with("rbxml:") {
                    Some(pid.clone())
                } else {
                    db_id_to_rbxml.get(pid).cloned()
                }
            });
            let depth = depth_cache.get(&node_id).copied().unwrap_or(0);

            rb_nodes.push(PlaylistNode {
                id: node_id,
                name: node.name.clone(),
                source: "rekordbox".to_string(),
                parent_id,
                kind: if node.node_type == 0 {
                    "folder".to_string()
                } else {
                    "playlist".to_string()
                },
                depth,
            });
        }
    }

    // ── Serato: scan .crate files, derive hierarchy from %% ──
    let subcrates_dir = format!("{}/Subcrates", serato_dir(&home));
    if std::path::Path::new(&subcrates_dir).exists() {
        if let Ok(entries) = std::fs::read_dir(&subcrates_dir) {
            let mut crate_names: Vec<String> = entries
                .flatten()
                .filter_map(|e| {
                    let p = e.path();
                    if p.extension().and_then(|ext| ext.to_str()) == Some("crate") {
                        p.file_stem()
                            .and_then(|s| s.to_str())
                            .map(|s| s.to_string())
                    } else {
                        None
                    }
                })
                .filter(|n| !n.is_empty())
                .collect();
            crate_names.sort();

            let mut seen_folders =
                std::collections::HashSet::<String>::new();

            for crate_name in &crate_names {
                let parts: Vec<&str> = crate_name.split("%%").collect();

                // Create folder nodes for intermediate segments
                for i in 0..parts.len().saturating_sub(1) {
                    let folder_path = parts[..=i].join("%%");
                    if seen_folders.insert(folder_path.clone()) {
                        let parent_id = if i > 0 {
                            Some(format!(
                                "sr:folder:{}",
                                parts[..i].join("%%")
                            ))
                        } else {
                            None
                        };
                        sr_nodes.push(PlaylistNode {
                            id: format!("sr:folder:{}", folder_path),
                            name: parts[i].to_string(),
                            source: "serato".to_string(),
                            parent_id,
                            kind: "folder".to_string(),
                            depth: i as u32,
                        });
                    }
                }

                // Playlist (crate) node
                let depth = parts.len().saturating_sub(1) as u32;
                let parent_id = if parts.len() > 1 {
                    Some(format!(
                        "sr:folder:{}",
                        parts[..parts.len() - 1].join("%%")
                    ))
                } else {
                    None
                };
                sr_nodes.push(PlaylistNode {
                    id: format!("sr:crate:{}", crate_name),
                    name: parts.last().unwrap_or(&"").to_string(),
                    source: "serato".to_string(),
                    parent_id,
                    kind: "playlist".to_string(),
                    depth,
                });
            }
        }
    }

    PlaylistTree {
        rekordbox: rb_nodes,
        serato: sr_nodes,
    }
}

// ─────────────────────────────────────────────────────────────
//  PLAYLIST MEMBERSHIP — on-demand track paths, cached
// ─────────────────────────────────────────────────────────────

// Cache only — poison recovery via into_inner() is acceptable
static MEMBERSHIP_CACHE: std::sync::Mutex<Option<HashMap<String, Vec<String>>>> =
    std::sync::Mutex::new(None);

// sanitize_sql_string, normalize_path, normalize_membership_path
// have been extracted to core::utils module.

/// Return normalized file paths for tracks in a single playlist.
/// Rekordbox: parse XML, find node by rbxml:N id, resolve track keys via COLLECTION.
/// Serato: derive crate path from sr:crate:X id, parse binary .crate file.
/// Results are cached in-memory for the app session.
#[tauri::command]
fn get_playlist_membership(source: String, playlist_id: String) -> Vec<String> {
    let cache_key = format!("{}::{}", source, playlist_id);

    // Check cache
    {
        let guard = MEMBERSHIP_CACHE.lock().unwrap_or_else(|e| {
            eprintln!("[warn] MEMBERSHIP_CACHE poisoned, recovering");
            e.into_inner()
        });
        if let Some(map) = guard.as_ref() {
            if let Some(cached) = map.get(&cache_key) {
                return cached.clone();
            }
        }
    }

    let home = std::env::var("HOME").unwrap_or_default();
    let paths: Vec<String> = match source.as_str() {
        "rekordbox" => {
            // playlist_id format: "rbxml:N"
            let target_index: usize = playlist_id
                .strip_prefix("rbxml:")
                .and_then(|n| n.parse::<usize>().ok())
                .unwrap_or(0);
            if target_index == 0 {
                return vec![];
            }

            if let Some(result) = get_rekordbox_data(&home) {
                // Build TrackID → file_path lookup (for XML source;
                // sqlcipher track_keys are already file paths)
                let id_to_path: HashMap<String, String> = result
                    .tracks
                    .iter()
                    .map(|t| (t.track_id.clone(), t.file_path.clone()))
                    .collect();

                // Playlist nodes are 1-indexed
                if let Some(node) = result.playlists.get(target_index - 1) {
                    node.track_keys
                        .iter()
                        .map(|k| {
                            id_to_path.get(k).cloned().unwrap_or_else(|| k.clone())
                        })
                        .map(|p| normalize_membership_path(&p))
                        .collect()
                } else {
                    vec![]
                }
            } else {
                vec![]
            }
        }
        "serato" => {
            // playlist_id format: "sr:crate:CrateName" or "sr:crate:Folder%%Sub%%Name"
            let crate_name = playlist_id
                .strip_prefix("sr:crate:")
                .unwrap_or("");
            if !validate_crate_name(crate_name) {
                return vec![];
            }

            let crate_path = format!(
                "{}/Subcrates/{}.crate",
                serato_dir(&home), crate_name
            );
            parse_serato_crate(&crate_path)
                .into_iter()
                .map(|p| normalize_membership_path(&p))
                .collect()
        }
        _ => vec![],
    };

    // Store in cache
    {
        let mut guard = MEMBERSHIP_CACHE.lock().unwrap_or_else(|e| {
            eprintln!("[warn] MEMBERSHIP_CACHE poisoned, recovering");
            e.into_inner()
        });
        let map = guard.get_or_insert_with(HashMap::new);
        map.insert(cache_key, paths.clone());
    }

    paths
}

// ─────────────────────────────────────────────────────────────
//  PLAYLIST EXPORT — M3U + CSV
// ─────────────────────────────────────────────────────────────

/// Export a playlist as M3U or CSV.
/// `format` is "m3u" or "csv". Prompts user for save location via rfd.
#[tauri::command]
fn export_playlist(
    source: String,
    playlist_id: String,
    playlist_name: String,
    format: String,
    entitlements: State<'_, EntitlementState>,
) -> Result<String, String> {
    require_plan(&entitlements, "pro")?;
    // Get the track paths for this playlist
    let paths = get_playlist_membership(source.clone(), playlist_id.clone());
    if paths.is_empty() {
        return Err("Playlist is empty — nothing to export".to_string());
    }

    let extension = match format.as_str() {
        "m3u" => "m3u8",
        "csv" => "csv",
        _ => return Err(format!("Unsupported format: {}", format)),
    };

    let sanitized = playlist_name.replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_");
    let default_name = format!("{}.{}", sanitized, extension);

    // Show save dialog
    let dialog = rfd::FileDialog::new()
        .set_file_name(&default_name)
        .add_filter(
            if format == "m3u" { "M3U Playlist" } else { "CSV File" },
            &[extension],
        );

    let save_path = dialog.save_file();
    let save_path = match save_path {
        Some(p) => p,
        None => return Err("Export cancelled".to_string()),
    };

    match format.as_str() {
        "m3u" => {
            let mut content = String::from("#EXTM3U\n");
            // Try to enrich with track metadata
            let home = std::env::var("HOME").unwrap_or_default();
            let tracks = list_library_tracks_inner(&home);
            let track_map: HashMap<String, &LibraryTrack> = tracks
                .iter()
                .map(|t| (normalize_path(&t.file_path), t))
                .collect();

            for path in &paths {
                let norm = normalize_path(path);
                if let Some(t) = track_map.get(&norm) {
                    let dur_secs: i64 = parse_duration_secs(&t.duration).unwrap_or(0);
                    content.push_str(&format!(
                        "#EXTINF:{},{} - {}\n{}\n",
                        dur_secs, t.artist, t.title, path
                    ));
                } else {
                    content.push_str(&format!("{}\n", path));
                }
            }
            std::fs::write(&save_path, content)
                .map_err(|e| format!("Failed to write M3U: {}", e))?;
        }
        "csv" => {
            let home = std::env::var("HOME").unwrap_or_default();
            let tracks = list_library_tracks_inner(&home);
            let track_map: HashMap<String, &LibraryTrack> = tracks
                .iter()
                .map(|t| (normalize_path(&t.file_path), t))
                .collect();

            let mut csv = String::from("Title,Artist,BPM,Key,Duration,Genre,Album,File Path\n");
            for path in &paths {
                let norm = normalize_path(path);
                if let Some(t) = track_map.get(&norm) {
                    csv.push_str(&format!(
                        "{},{},{},{},{},{},{},{}\n",
                        csv_escape(&t.title),
                        csv_escape(&t.artist),
                        csv_escape(&t.bpm),
                        csv_escape(&t.key),
                        csv_escape(&t.duration),
                        csv_escape(&t.genre),
                        csv_escape(t.album.as_deref().unwrap_or("")),
                        csv_escape(path),
                    ));
                } else {
                    csv.push_str(&format!(",,,,,,,,{}\n", csv_escape(path)));
                }
            }
            std::fs::write(&save_path, csv)
                .map_err(|e| format!("Failed to write CSV: {}", e))?;
        }
        _ => {}
    }

    Ok(save_path.to_string_lossy().to_string())
}

// csv_escape has been extracted to core::utils module.

// ─────────────────────────────────────────────────────────────
//  CADENCE PLAYLISTS — user-created playlists stored locally
// ─────────────────────────────────────────────────────────────

#[derive(serde::Serialize, serde::Deserialize, Clone)]
struct SmartRule {
    field: String,    // "bpm", "key", "genre", "source", "artist", "rating", "title"
    op: String,       // "eq", "contains", "gte", "lte", "range"
    value: String,    // single value or "min-max" for range
}

#[derive(serde::Serialize, serde::Deserialize, Clone)]
struct CadencePlaylist {
    id: String,
    name: String,
    tracks: Vec<String>,           // normalized file paths (static playlists)
    created_at: String,
    #[serde(default)]
    smart_rules: Vec<SmartRule>,   // empty = static playlist, non-empty = smart playlist
    #[serde(default = "default_match_all")]
    match_mode: String,            // "all" or "any"
}

fn default_match_all() -> String { "all".to_string() }

#[derive(serde::Serialize, serde::Deserialize, Clone, Default)]
struct CadencePlaylistStore {
    playlists: Vec<CadencePlaylist>,
}

fn cadence_playlists_path() -> std::path::PathBuf {
    let home = std::env::var("HOME").unwrap_or_default();
    let dir = std::path::PathBuf::from(format!(
        "{}/Library/Application Support/Cadence",
        home
    ));
    let _ = std::fs::create_dir_all(&dir);
    dir.join("playlists.json")
}

fn load_cadence_playlists() -> CadencePlaylistStore {
    let path = cadence_playlists_path();
    match std::fs::read_to_string(&path) {
        Ok(data) => serde_json::from_str(&data).unwrap_or_default(),
        Err(_) => CadencePlaylistStore::default(),
    }
}

fn save_cadence_playlists(store: &CadencePlaylistStore) -> Result<(), String> {
    let path = cadence_playlists_path();
    let json = serde_json::to_string_pretty(store)
        .map_err(|e| format!("Failed to serialize playlists: {e}"))?;
    let tmp = format!("{}.tmp", path.display());
    std::fs::write(&tmp, &json)
        .map_err(|e| format!("Failed to write playlists: {e}"))?;
    std::fs::rename(&tmp, &path)
        .map_err(|e| format!("Failed to save playlists: {e}"))?;
    Ok(())
}

#[tauri::command]
fn list_cadence_playlists() -> Vec<CadencePlaylist> {
    load_cadence_playlists().playlists
}

#[tauri::command]
fn create_cadence_playlist(name: String, entitlements: State<'_, EntitlementState>) -> Result<CadencePlaylist, String> {
    require_plan(&entitlements, "pro")?;
    let mut store = load_cadence_playlists();
    let id = format!("cd:{}", chrono::Utc::now().timestamp_millis());
    let pl = CadencePlaylist {
        id: id.clone(),
        name,
        tracks: vec![],
        created_at: chrono::Utc::now().to_rfc3339(),
        smart_rules: vec![],
        match_mode: "all".to_string(),
    };
    store.playlists.push(pl.clone());
    save_cadence_playlists(&store)?;
    Ok(pl)
}

#[tauri::command]
fn rename_cadence_playlist(playlist_id: String, new_name: String, entitlements: State<'_, EntitlementState>) -> Result<(), String> {
    require_plan(&entitlements, "pro")?;
    let mut store = load_cadence_playlists();
    let pl = store.playlists.iter_mut().find(|p| p.id == playlist_id)
        .ok_or("Playlist not found")?;
    pl.name = new_name;
    save_cadence_playlists(&store)
}

#[tauri::command]
fn delete_cadence_playlist(playlist_id: String, entitlements: State<'_, EntitlementState>) -> Result<(), String> {
    require_plan(&entitlements, "pro")?;
    let mut store = load_cadence_playlists();
    store.playlists.retain(|p| p.id != playlist_id);
    save_cadence_playlists(&store)
}

#[tauri::command]
fn add_tracks_to_cadence_playlist(playlist_id: String, file_paths: Vec<String>, entitlements: State<'_, EntitlementState>) -> Result<usize, String> {
    require_plan(&entitlements, "pro")?;
    let mut store = load_cadence_playlists();
    let pl = store.playlists.iter_mut().find(|p| p.id == playlist_id)
        .ok_or("Playlist not found")?;
    let mut added = 0usize;
    for fp in &file_paths {
        let norm = normalize_path(fp);
        if !pl.tracks.contains(&norm) {
            pl.tracks.push(norm);
            added += 1;
        }
    }
    save_cadence_playlists(&store)?;
    Ok(added)
}

#[tauri::command]
fn remove_tracks_from_cadence_playlist(playlist_id: String, file_paths: Vec<String>, entitlements: State<'_, EntitlementState>) -> Result<usize, String> {
    require_plan(&entitlements, "pro")?;
    let mut store = load_cadence_playlists();
    let pl = store.playlists.iter_mut().find(|p| p.id == playlist_id)
        .ok_or("Playlist not found")?;
    let norms: Vec<String> = file_paths.iter().map(|fp| normalize_path(fp)).collect();
    let before = pl.tracks.len();
    pl.tracks.retain(|t| !norms.contains(t));
    let removed = before - pl.tracks.len();
    save_cadence_playlists(&store)?;
    Ok(removed)
}

#[tauri::command]
fn create_smart_playlist(name: String, rules: Vec<SmartRule>, match_mode: String, entitlements: State<'_, EntitlementState>) -> Result<CadencePlaylist, String> {
    require_plan(&entitlements, "pro")?;
    let mut store = load_cadence_playlists();
    let id = format!("cd:smart:{}", chrono::Utc::now().timestamp_millis());
    let pl = CadencePlaylist {
        id: id.clone(),
        name,
        tracks: vec![],
        created_at: chrono::Utc::now().to_rfc3339(),
        smart_rules: rules,
        match_mode,
    };
    store.playlists.push(pl.clone());
    save_cadence_playlists(&store)?;
    Ok(pl)
}

#[tauri::command]
fn update_smart_playlist_rules(playlist_id: String, rules: Vec<SmartRule>, match_mode: String, entitlements: State<'_, EntitlementState>) -> Result<(), String> {
    require_plan(&entitlements, "pro")?;
    let mut store = load_cadence_playlists();
    let pl = store.playlists.iter_mut().find(|p| p.id == playlist_id)
        .ok_or("Playlist not found")?;
    pl.smart_rules = rules;
    pl.match_mode = match_mode;
    save_cadence_playlists(&store)
}

/// Evaluate smart playlist rules against the full library and return matching file paths.
#[tauri::command]
fn evaluate_smart_playlist(playlist_id: String) -> Result<Vec<String>, String> {
    let store = load_cadence_playlists();
    let pl = store.playlists.iter().find(|p| p.id == playlist_id)
        .ok_or("Playlist not found")?;
    if pl.smart_rules.is_empty() {
        return Ok(pl.tracks.clone()); // Static playlist — just return tracks
    }

    let home = std::env::var("HOME").unwrap_or_default();
    let tracks = list_library_tracks_inner(&home);
    let match_all = pl.match_mode != "any";

    let matched: Vec<String> = tracks.iter()
        .filter(|t| {
            let results: Vec<bool> = pl.smart_rules.iter()
                .map(|rule| evaluate_rule(rule, t))
                .collect();
            if match_all { results.iter().all(|r| *r) }
            else { results.iter().any(|r| *r) }
        })
        .map(|t| t.file_path.clone())
        .collect();

    Ok(matched)
}

fn evaluate_rule(rule: &SmartRule, track: &LibraryTrack) -> bool {
    let field_val = match rule.field.as_str() {
        "bpm" => track.bpm.clone(),
        "key" => track.key.clone(),
        "genre" => track.genre.clone(),
        "source" => track.source.clone(),
        "artist" => track.artist.clone(),
        "title" => track.title.clone(),
        "rating" => track.rating.map(|r| r.to_string()).unwrap_or_default(),
        "album" => track.album.clone().unwrap_or_default(),
        "label" => track.label.clone().unwrap_or_default(),
        "year" => track.year.clone().unwrap_or_default(),
        _ => String::new(),
    };

    match rule.op.as_str() {
        "eq" => field_val.to_lowercase() == rule.value.to_lowercase(),
        "contains" => field_val.to_lowercase().contains(&rule.value.to_lowercase()),
        "gte" => {
            let v: f64 = parse_bpm_or_num(&field_val);
            let r: f64 = parse_bpm_or_num(&rule.value);
            v >= r
        }
        "lte" => {
            let v: f64 = parse_bpm_or_num(&field_val);
            let r: f64 = parse_bpm_or_num(&rule.value);
            v <= r
        }
        "range" => {
            // value format: "min-max"
            let parts: Vec<&str> = rule.value.split('-').collect();
            if parts.len() == 2 {
                let v: f64 = parse_bpm_or_num(&field_val);
                let lo: f64 = parse_bpm_or_num(parts[0]);
                let hi: f64 = parse_bpm_or_num(parts[1]);
                v >= lo && v <= hi
            } else {
                false
            }
        }
        _ => false,
    }
}

fn parse_bpm_or_num(s: &str) -> f64 {
    s.trim().parse::<f64>().unwrap_or(0.0)
}

// ─────────────────────────────────────────────────────────────
//  REKORDBOX ANLZ PARSER — read waveforms, cues, beat grids
// ─────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────
//  SERATO GEOB READER — cues, beat grid from audio file tags
// ─────────────────────────────────────────────────────────────

// load_serato_beats has been extracted to core::anlz module.

// load_serato_autotags has been extracted to core::anlz module.

/// Try to load waveform data from rekordbox ANLZ files for a given track.
/// Returns WaveformData in the same format as the FFT analyzer if found.
fn load_anlz_waveform(file_path: &str) -> Option<WaveformData> {
    // Look up the track's analysis_path from the cached rb data
    let analysis_path = {
        let cache = RB_DATA_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned"); e.into_inner() });
        let data = cache.as_ref()?;
        let norm_fp = file_path.replace('\\', "/").to_lowercase();
        let found = data.tracks.iter()
            .find(|t| t.file_path.replace('\\', "/").to_lowercase() == norm_fp);
        if found.is_none() {
            eprintln!("[anlz-wf] track not in RB cache (Serato-only or path mismatch): {}", file_path);
            return None;
        }
        let ap = found.unwrap().analysis_path.clone();
        if ap.is_empty() {
            eprintln!("[anlz-wf] track has no AnalysisDataPath in RB: {}", file_path);
            return None;
        }
        ap
    };

    let home = std::env::var("HOME").unwrap_or_default();
    let rb_share = format!("{}/share", rb_dir(&home));
    let anlz_dir = std::path::Path::new(&analysis_path)
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(|| analysis_path.clone());

    // Try EXT file first (has PWV5/PWV4 — best quality color waveforms)
    let ext_path = format!("{}{}/ANLZ0000.EXT", rb_share, anlz_dir);
    if let Some(wf) = try_load_waveform_from_anlz_file(&ext_path, file_path) {
        return Some(wf);
    }

    // Try 2EX file (some newer RB versions use this alongside EXT)
    let ext2_path = format!("{}{}/ANLZ0000.2EX", rb_share, anlz_dir);
    if let Some(wf) = try_load_waveform_from_anlz_file(&ext2_path, file_path) {
        return Some(wf);
    }

    // DAT file intentionally NOT tried for waveform — it only has PWAV (400 bytes,
    // monochrome, too low quality). Fresh FFT analysis produces a much better result.
    // DAT IS still used for cues/beats in load_anlz_data_for_track().

    eprintln!("[anlz-wf] no high-quality waveform in ANLZ — will use FFT: {}", anlz_dir);
    None
}

/// Try to load the best available waveform from a single ANLZ file.
/// Prefers PWV5 > PWV4 > PWV3 > PWAV (in order of quality).
fn try_load_waveform_from_anlz_file(path: &str, track_label: &str) -> Option<WaveformData> {
    if !std::path::Path::new(path).exists() {
        return None;
    }

    let data = std::fs::read(path).ok()?;
    if data.len() < 28 || &data[0..4] != b"PMAI" {
        eprintln!("[anlz-wf] invalid ANLZ header in: {}", path);
        return None;
    }

    // Collect all waveform sections — we want the best one
    let mut best_wf: Option<(u8, WaveformData)> = None; // (priority, data)

    let mut offset = 28;
    while offset + 12 < data.len() {
        let tag = &data[offset..offset + 4];
        let hdr_len = u32::from_be_bytes(
            data[offset + 4..offset + 8].try_into().unwrap_or([0; 4]),
        ) as usize;
        let total_len = u32::from_be_bytes(
            data[offset + 8..offset + 12].try_into().unwrap_or([0; 4]),
        ) as usize;

        if total_len == 0 || total_len > data.len() - offset {
            break;
        }

        // Only accept high-quality color waveforms (PWV5, PWV4).
        // PWV3/PWAV are monochrome and too low-resolution (400 bytes for PWAV) —
        // fresh FFT analysis produces a dramatically better 3-band waveform.
        // Data: 99.4% of tracks with EXT files have PWV5. The 0.6% with only
        // DAT files get better results from FFT than from PWAV's 400 data points.
        // Only accept PWV5 — the high-res color waveform (2 bytes/entry: height + color).
        //
        // PWV4 is NOT the same format: it uses 6 bytes/entry (1200 entries = 7200 bytes)
        // with a different RGB encoding. Parsing it as PWV5 (2 bytes/entry) produces
        // a jittery, noisy waveform with wrong values. Since every EXT file that has
        // PWV4 also has PWV5, PWV4 is never needed as a waveform source.
        //
        // PWV3/PWAV are monochrome and too low-res — FFT is visually superior.
        let priority_and_wf = match tag {
            b"PWV5" if hdr_len <= total_len => {
                let wv_data = &data[offset + hdr_len..offset + total_len];
                parse_pwv5_to_waveform(wv_data).map(|wf| (4u8, wf))
            }
            _ => None,
        };

        if let Some((prio, wf)) = priority_and_wf {
            if best_wf.as_ref().map_or(true, |(bp, _)| prio > *bp) {
                best_wf = Some((prio, wf));
            }
        }

        offset += total_len;
    }

    if let Some((_prio, wf)) = best_wf {
        let source = "PWV5"; // only PWV5 is accepted now
        eprintln!(
            "[anlz-wf] reused {} waveform ({} points, {:.1}s) for: {}",
            source,
            wf.bass.len(),
            wf.duration_secs,
            std::path::Path::new(track_label)
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or(track_label)
        );
        Some(wf)
    } else {
        eprintln!("[anlz-wf] no waveform sections found in: {}", path);
        None
    }
}

// parse_pwv5_to_waveform has been extracted to core::anlz module.

// AnlzCuePoint has been extracted to core::anlz module.

// AnlzBeatEntry has been extracted to core::anlz module.

// AnlzData has been extracted to core::anlz module.

// read_anlz_sections has been extracted to core::anlz module.

// parse_pcob_cues has been extracted to core::anlz module.

// parse_pqtz_beats has been extracted to core::anlz module.

/// Load all ANLZ data (cues + beat grid) for a track by its file path.
fn load_anlz_data_for_track(file_path: &str) -> Option<AnlzData> {
    let analysis_path = {
        let cache = RB_DATA_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned"); e.into_inner() });
        let data = cache.as_ref()?;
        let norm_fp = file_path.replace('\\', "/").to_lowercase();
        data.tracks.iter()
            .find(|t| t.file_path.replace('\\', "/").to_lowercase() == norm_fp)
            .map(|t| t.analysis_path.clone())
            .filter(|p| !p.is_empty())?
    };

    let home = std::env::var("HOME").unwrap_or_default();
    let rb_share = format!("{}/share", rb_dir(&home));
    // analysis_path from master.db includes filename — strip to get directory
    let anlz_dir = std::path::Path::new(&analysis_path)
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(|| analysis_path.clone());
    let dat_path = format!("{}{}/ANLZ0000.DAT", rb_share, anlz_dir);
    let ext_path = format!("{}{}/ANLZ0000.EXT", rb_share, anlz_dir);

    let mut cues = Vec::new();
    let mut beats = Vec::new();
    let mut has_waveform = false;

    // Parse DAT file (cues + beat grid + basic waveform)
    if std::path::Path::new(&dat_path).exists() {
        for (tag, hdr_len, raw) in read_anlz_sections(&dat_path) {
            match &tag {
                b"PCOB" => cues.extend(parse_pcob_cues(&raw, hdr_len)),
                b"PQTZ" => beats = parse_pqtz_beats(&raw, hdr_len),
                _ => {}
            }
        }
    }

    // Parse EXT file (color waveform + extended cues with colors + extended beat grid)
    if std::path::Path::new(&ext_path).exists() {
        let mut ext_cues: Vec<AnlzCuePoint> = Vec::new();
        let mut ext_beats: Vec<AnlzBeatEntry> = Vec::new();
        for (tag, hdr_len, raw) in read_anlz_sections(&ext_path) {
            match &tag {
                b"PWV5" | b"PWV4" | b"PWV3" => has_waveform = true,
                b"PCO2" => {
                    let parsed = parse_pco2_cues(&raw, hdr_len);
                    ext_cues.extend(parsed);
                }
                b"PQT2" => {
                    let parsed = parse_pqt2_beats(&raw, hdr_len);
                    if !parsed.is_empty() {
                        ext_beats = parsed;
                    }
                }
                _ => {}
            }
        }
        // PCO2 cues override PCOB — they have color + label data
        if !ext_cues.is_empty() {
            cues = ext_cues;
        }
        // PQT2 beats override PQTZ — higher precision
        if !ext_beats.is_empty() {
            beats = ext_beats;
        }
    }

    Some(AnlzData { cues, beats, has_waveform })
}

/// Tauri command: get pre-analyzed data (cues + beat grid) for a track.
/// Tries rekordbox ANLZ first, falls back to Serato GEOB tags.
#[tauri::command]
fn get_anlz_data(file_path: String) -> Option<AnlzData> {
    // 1. Try rekordbox ANLZ files
    if let Some(data) = load_anlz_data_for_track(&file_path) {
        if !data.beats.is_empty() || !data.cues.is_empty() {
            return Some(data);
        }
    }
    // 2. Fall back to Serato GEOB tags in the audio file
    let beats = load_serato_beats(&file_path).unwrap_or_default();
    let cues = load_serato_cues(&file_path).unwrap_or_default();
    if !beats.is_empty() || !cues.is_empty() {
        return Some(AnlzData { cues, beats, has_waveform: false });
    }
    None
}

// ─────────────────────────────────────────────────────────────
//  WAVEFORM ANALYSIS — ANLZ first, FFT fallback
// ─────────────────────────────────────────────────────────────

// WaveformData, analyze_waveform_sync, and waveform cache functions
// have been extracted to core::waveform module.

/// Read audio file bytes for playback. Returns raw bytes as Vec<u8>
/// (serialized as Uint8Array to JS). The frontend creates a Blob URL from this.
#[tauri::command]
async fn get_audio_data(file_path: String) -> Result<Vec<u8>, String> {
    validate_file_path(&file_path)?;
    tauri::async_runtime::spawn_blocking(move || {
        std::fs::read(&file_path).map_err(|e| format!("Cannot read audio file: {}", e))
    })
    .await
    .map_err(|e| format!("Task join error: {}", e))?
}

#[tauri::command]
async fn analyze_waveform(file_path: String) -> Result<WaveformData, String> {
    validate_file_path(&file_path)?;
    tauri::async_runtime::spawn_blocking(move || {
        // 1. Check local waveform cache
        if let Some(mut cached) = load_cached_waveform(&file_path) {
            // Old cached entries lack source — tag them so the frontend knows
            if cached.source.is_empty() {
                cached.source = "cache".into();
            }
            return Ok(cached);
        }
        // 2. Try rekordbox ANLZ data (instant — pre-analyzed by rekordbox)
        if let Some(anlz_wf) = load_anlz_waveform(&file_path) {
            save_cached_waveform(&file_path, &anlz_wf); // cache for next time
            return Ok(anlz_wf);
        }
        // 3. Fall back to FFT analysis from audio file (~2-5s)
        let wf = analyze_waveform_sync(&file_path)?;
        save_cached_waveform(&file_path, &wf);
        Ok(wf)
    })
    .await
    .map_err(|e| format!("Task join error: {}", e))?
}

// analyze_waveform_sync has been extracted to core::waveform module.

// ─────────────────────────────────────────────────────────────
//  CREDENTIAL STORE — single keychain entry for all providers
// ─────────────────────────────────────────────────────────────
//
// All provider credentials (Beatport, Discogs, etc.) are stored as
// a single JSON object under one keychain entry. This means ONE macOS
// keychain prompt total, not per-provider.

const KEYCHAIN_SERVICE: &str = "com.cadencedj.app";
const CREDENTIALS_KEY: &str = "credentials";

/// In-memory credential cache — loaded once from keychain per session.
/// Global singleton avoids passing through Tauri State on every provider call.
static CRED_CACHE: std::sync::LazyLock<Mutex<Option<serde_json::Value>>> =
    std::sync::LazyLock::new(|| Mutex::new(None));

/// Path for file-based credential storage (dev builds only).
/// Dev binaries are unsigned so macOS Keychain prompts on every launch.
/// File store avoids this while preserving identical API surface.
fn credentials_file_path() -> std::path::PathBuf {
    let home = std::env::var("HOME").unwrap_or_default();
    let dir = format!("{}/Library/Application Support/Cadence", home);
    let _ = std::fs::create_dir_all(&dir);
    std::path::PathBuf::from(dir).join(".credentials.json")
}

/// True if running a debug/dev build (unsigned binary → keychain prompts).
fn is_dev_build() -> bool {
    cfg!(debug_assertions)
}

/// Read credentials from file-based store (dev builds).
fn credentials_read_file() -> serde_json::Value {
    let path = credentials_file_path();
    std::fs::read_to_string(&path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_else(|| serde_json::json!({}))
}

/// Write credentials to file-based store (dev builds).
fn credentials_write_file(creds: &serde_json::Value) -> Result<(), String> {
    let path = credentials_file_path();
    let json_str = serde_json::to_string_pretty(creds)
        .map_err(|e| format!("credential serialize: {e}"))?;
    std::fs::write(&path, json_str)
        .map_err(|e| format!("credential file write: {e}"))?;
    Ok(())
}

/// Read the full credential bundle from keychain/file (or memory cache).
fn credentials_read() -> serde_json::Value {
    let mut guard = CRED_CACHE.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(ref cached) = *guard {
        return cached.clone();
    }
    // First access this session — read from backing store
    let creds = if is_dev_build() {
        credentials_read_file()
    } else {
        (|| -> Option<serde_json::Value> {
            let entry = keyring::Entry::new(KEYCHAIN_SERVICE, CREDENTIALS_KEY).ok()?;
            let json_str = entry.get_password().ok()?;
            serde_json::from_str(&json_str).ok()
        })().unwrap_or_else(|| serde_json::json!({}))
    };
    *guard = Some(creds.clone());
    creds
}

/// Write the full credential bundle to keychain/file + update memory cache.
fn credentials_write(creds: &serde_json::Value) -> Result<(), String> {
    if is_dev_build() {
        credentials_write_file(creds)?;
    } else {
        let json_str = serde_json::to_string(creds)
            .map_err(|e| format!("credential serialize: {e}"))?;
        let entry = keyring::Entry::new(KEYCHAIN_SERVICE, CREDENTIALS_KEY)
            .map_err(|e| format!("keychain init: {e}"))?;
        entry.set_password(&json_str)
            .map_err(|e| format!("keychain write: {e}"))?;
    }
    let mut guard = CRED_CACHE.lock().unwrap_or_else(|e| e.into_inner());
    *guard = Some(creds.clone());
    Ok(())
}

/// Get a provider's credential value. Returns None if not set.
fn credential_get(provider: &str, field: &str) -> Option<String> {
    let creds = credentials_read();
    creds.get(provider)?.get(field)?.as_str().map(|s| s.to_string())
}

/// Set a provider's credential value (merges into existing bundle).
fn credential_set(provider: &str, field: &str, value: &str) -> Result<(), String> {
    let mut creds = credentials_read();
    let provider_obj = creds.as_object_mut()
        .ok_or("credentials not an object")?
        .entry(provider)
        .or_insert_with(|| serde_json::json!({}));
    provider_obj.as_object_mut()
        .ok_or("provider entry not an object")?
        .insert(field.to_string(), serde_json::Value::String(value.to_string()));
    credentials_write(&creds)
}

/// Set a provider's entire credential object (replaces provider section).
fn credential_set_provider(provider: &str, data: &serde_json::Value) -> Result<(), String> {
    let mut creds = credentials_read();
    creds.as_object_mut()
        .ok_or("credentials not an object")?
        .insert(provider.to_string(), data.clone());
    credentials_write(&creds)
}

/// Remove a provider's credentials entirely.
fn credential_remove_provider(provider: &str) -> Result<(), String> {
    let mut creds = credentials_read();
    if let Some(obj) = creds.as_object_mut() {
        obj.remove(provider);
    }
    credentials_write(&creds)
}

/// Check if a provider has any credentials stored.
fn credential_has(provider: &str) -> bool {
    let creds = credentials_read();
    creds.get(provider).and_then(|v| v.as_object()).map(|o| !o.is_empty()).unwrap_or(false)
}

/// Initialize the credential cache eagerly and migrate any legacy entries.
/// Called once at startup. This ensures the backing store is accessed exactly ONCE,
/// warming the cache so no further keychain/file prompts occur during the session.
///
/// Dev builds use file-based storage (no keychain prompts).
/// Release builds use macOS Keychain (signed binary = no repeated prompts).
fn credentials_init_and_migrate() {
    let mut creds = if is_dev_build() {
        // Dev build: read from file, no keychain interaction at all
        eprintln!("[credentials] dev mode — using file-based store (no keychain prompts)");
        credentials_read_file()
    } else {
        // Release build: read from keychain (one prompt max for signed binary)
        let entry = match keyring::Entry::new(KEYCHAIN_SERVICE, CREDENTIALS_KEY) {
            Ok(e) => e,
            Err(_) => {
                // Keychain not available — initialize empty cache
                let mut guard = CRED_CACHE.lock().unwrap_or_else(|e| e.into_inner());
                *guard = Some(serde_json::json!({}));
                return;
            }
        };
        match entry.get_password() {
            Ok(json_str) => {
                serde_json::from_str::<serde_json::Value>(&json_str)
                    .unwrap_or_else(|_| serde_json::json!({}))
            }
            Err(_) => serde_json::json!({}),
        }
    };

    // Warm the cache immediately so no other code path hits the backing store
    {
        let mut guard = CRED_CACHE.lock().unwrap_or_else(|e| e.into_inner());
        *guard = Some(creds.clone());
    }

    // Only attempt legacy migration on release builds with empty consolidated store
    // Dev builds don't have legacy keychain entries worth migrating
    if !is_dev_build() && creds.as_object().map(|o| o.is_empty()).unwrap_or(true) {
        let legacy_keys: &[(&str, &str)] = &[
            ("beatport_token", "beatport"),
            ("discogs_key", "discogs"),
            ("discogs_secret", "discogs"),
        ];
        let mut migrated_any = false;
        for (old_key, provider) in legacy_keys {
            if let Ok(entry) = keyring::Entry::new(KEYCHAIN_SERVICE, old_key) {
                if let Ok(val) = entry.get_password() {
                    let obj = creds.as_object_mut().unwrap();
                    if *old_key == "beatport_token" {
                        if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&val) {
                            obj.insert(provider.to_string(), parsed);
                        } else {
                            obj.insert(provider.to_string(), serde_json::json!({"access_token": val}));
                        }
                    } else if *old_key == "discogs_key" {
                        let prov = obj.entry(provider.to_string()).or_insert_with(|| serde_json::json!({}));
                        prov.as_object_mut().unwrap().insert("key".into(), serde_json::Value::String(val));
                    } else if *old_key == "discogs_secret" {
                        let prov = obj.entry(provider.to_string()).or_insert_with(|| serde_json::json!({}));
                        prov.as_object_mut().unwrap().insert("secret".into(), serde_json::Value::String(val));
                    }
                    let _ = entry.delete_credential();
                    migrated_any = true;
                    eprintln!("[credentials] migrated legacy entry: {}", old_key);
                }
            }
        }
        if migrated_any {
            let _ = credentials_write(&creds);
            eprintln!("[credentials] legacy migration complete");
        }
    }

    eprintln!("[credentials] initialized ({} providers, store={})",
        creds.as_object().map(|o| o.len()).unwrap_or(0),
        if is_dev_build() { "file" } else { "keychain" });
}

// ── Generic keychain commands (used by frontend for auth tokens) ──

#[tauri::command]
async fn keychain_store(key: String, value: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        credential_set(&key, "value", &value)
    }).await.map_err(|e| format!("task error: {e}"))?
}

#[tauri::command]
async fn keychain_load(key: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        Ok(credential_get(&key, "value"))
    }).await.map_err(|e| format!("task error: {e}"))?
}

#[tauri::command]
async fn keychain_delete(key: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        credential_remove_provider(&key)
    }).await.map_err(|e| format!("task error: {e}"))?
}

// ─────────────────────────────────────────────────────────────
//  BEATPORT API — search and metadata for DJ tag enrichment
// ─────────────────────────────────────────────────────────────

const BEATPORT_API: &str = "https://api.beatport.com/v4";

/// Scrape the public client_id from Beatport's docs page.
async fn beatport_get_client_id(client: &reqwest::Client) -> Result<String, String> {
    let docs_html = client.get(format!("{}/docs/", BEATPORT_API))
        .header("User-Agent", "Cadence/1.0")
        .send().await.map_err(|e| format!("Beatport docs fetch: {e}"))?
        .text().await.map_err(|e| format!("Beatport docs read: {e}"))?;

    // Find JS bundle URLs in the HTML
    let re = regex::Regex::new(r#"src=["'](.*?\.js)["']"#)
        .map_err(|e| format!("regex: {e}"))?;

    for cap in re.captures_iter(&docs_html) {
        let script_path = &cap[1];
        let script_url = if script_path.starts_with("http") {
            script_path.to_string()
        } else {
            format!("https://api.beatport.com{}", script_path)
        };
        if let Ok(resp) = client.get(&script_url)
            .header("User-Agent", "Cadence/1.0")
            .send().await
        {
            if let Ok(js) = resp.text().await {
                // Look for API_CLIENT_ID: 'xxxx' or "xxxx"
                let cid_re = regex::Regex::new(r#"API_CLIENT_ID:\s*['"]([^'"]+)['"]"#).unwrap();
                if let Some(m) = cid_re.captures(&js) {
                    return Ok(m[1].to_string());
                }
            }
        }
    }
    Err("Could not find Beatport client_id in docs".into())
}

/// Get a valid Beatport access token, refreshing if expired.
/// Returns the access_token string.
async fn beatport_get_token(client: &reqwest::Client) -> Result<String, String> {
    let access_token = credential_get("beatport", "access_token")
        .unwrap_or_default();
    let refresh_token = credential_get("beatport", "refresh_token")
        .unwrap_or_default();

    if access_token.is_empty() {
        return Err("beatport_not_connected".into());
    }

    // Quick check: try a lightweight API call to test if token works
    let test = client.get(format!("{}/auth/me/", BEATPORT_API))
        .header("Authorization", format!("Bearer {}", access_token))
        .header("User-Agent", "Cadence/1.0")
        .send().await;

    if let Ok(resp) = test {
        if resp.status().is_success() {
            return Ok(access_token);
        }
    }

    // Token expired — try refresh
    if refresh_token.is_empty() {
        return Err("beatport_token_expired".into());
    }

    eprintln!("[beatport] access token expired, refreshing...");
    let client_id = beatport_get_client_id(client).await?;
    let params = [
        ("grant_type", "refresh_token"),
        ("refresh_token", &refresh_token),
        ("client_id", &client_id),
    ];

    let resp = client.post(format!("{}/auth/o/token/", BEATPORT_API))
        .header("User-Agent", "Cadence/1.0")
        .form(&params)
        .send().await
        .map_err(|e| format!("Beatport refresh: {e}"))?;

    if !resp.status().is_success() {
        return Err("beatport_token_expired".into());
    }

    let new_token: serde_json::Value = resp.json().await
        .map_err(|e| format!("Beatport refresh parse: {e}"))?;

    // Store refreshed token via consolidated credential store
    credential_set_provider("beatport", &new_token)
        .map_err(|e| format!("store refreshed token: {e}"))?;

    eprintln!("[beatport] token refreshed successfully");
    Ok(new_token["access_token"].as_str().unwrap_or("").to_string())
}

/// In-app Beatport login: username + password → OAuth token stored in keychain.
/// The user never needs to run a terminal script.
#[tauri::command]
async fn beatport_login(username: String, password: String) -> Result<serde_json::Value, String> {
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .cookie_store(true)
        .build()
        .map_err(|e| format!("HTTP client: {e}"))?;

    // 1. Scrape client_id
    let client_id = beatport_get_client_id(&client).await?;

    // 2. Login
    let login_body = serde_json::json!({ "username": username, "password": password });
    let login_resp = client.post(format!("{}/auth/login/", BEATPORT_API))
        .header("User-Agent", "Cadence/1.0")
        .json(&login_body)
        .send().await
        .map_err(|e| format!("Beatport login: {e}"))?;

    if !login_resp.status().is_success() {
        let body = login_resp.text().await.unwrap_or_default();
        return Err(format!("Beatport login failed: {}", body));
    }

    // 3. Get authorization code
    let redirect_uri = format!("{}/auth/o/post-message/", BEATPORT_API);
    let auth_url = format!(
        "{}/auth/o/authorize/?response_type=code&client_id={}&redirect_uri={}",
        BEATPORT_API, urlencoding::encode(&client_id), urlencoding::encode(&redirect_uri)
    );

    let auth_resp = client.get(&auth_url)
        .header("User-Agent", "Cadence/1.0")
        .send().await
        .map_err(|e| format!("Beatport authorize: {e}"))?;

    // The response should be a redirect with ?code= in the Location header
    let location = auth_resp.headers().get("location")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());

    let code = if let Some(loc) = location {
        url::Url::parse(&loc)
            .or_else(|_| url::Url::parse(&format!("{}{}", BEATPORT_API, loc)))
            .ok()
            .and_then(|u| u.query_pairs().find(|(k, _)| k == "code").map(|(_, v)| v.to_string()))
    } else {
        // Some flows return the code in the response body
        let body = auth_resp.text().await.unwrap_or_default();
        // Try to find code in response
        let code_re = regex::Regex::new(r#"code=([^&"]+)"#).ok();
        code_re.and_then(|re| re.captures(&body).map(|c| c[1].to_string()))
    };

    let code = code.ok_or("Could not get authorization code from Beatport")?;

    // 4. Exchange code for token
    let token_params = [
        ("code", code.as_str()),
        ("grant_type", "authorization_code"),
        ("redirect_uri", &redirect_uri),
        ("client_id", &client_id),
    ];

    let token_resp = client.post(format!("{}/auth/o/token/", BEATPORT_API))
        .header("User-Agent", "Cadence/1.0")
        .form(&token_params)
        .send().await
        .map_err(|e| format!("Beatport token exchange: {e}"))?;

    if !token_resp.status().is_success() {
        let body = token_resp.text().await.unwrap_or_default();
        return Err(format!("Beatport token exchange failed: {}", body));
    }

    let token_data: serde_json::Value = token_resp.json().await
        .map_err(|e| format!("Token parse: {e}"))?;

    // Store via consolidated credential store
    credential_set_provider("beatport", &token_data)
        .map_err(|e| format!("store token: {e}"))?;

    eprintln!("[beatport] login successful, token stored");
    Ok(serde_json::json!({
        "success": true,
        "username": username,
        "scope": token_data["scope"],
    }))
}

/// Disconnect Beatport — remove credentials from store.
#[tauri::command]
async fn beatport_disconnect() -> Result<(), String> {
    credential_remove_provider("beatport")
}

/// Search Beatport API v4 for tracks. Token is read from keychain with auto-refresh.
#[tauri::command]
async fn beatport_search(query: String, limit: Option<u32>) -> Result<serde_json::Value, String> {
    let limit = limit.unwrap_or(12).min(25);
    let client = reqwest::Client::new();
    let token = beatport_get_token(&client).await?;

    let url = format!(
        "{}/catalog/search/?q={}&type=tracks&per_page={}",
        BEATPORT_API, urlencoding::encode(&query), limit
    );

    let resp = client
        .get(&url)
        .header("Authorization", format!("Bearer {}", token))
        .header("User-Agent", "Cadence/1.0")
        .send()
        .await
        .map_err(|e| format!("Beatport API error: {e}"))?;

    if resp.status() == reqwest::StatusCode::UNAUTHORIZED {
        return Err("beatport_token_expired".into());
    }
    if !resp.status().is_success() {
        return Err(format!("Beatport API returned {}", resp.status()));
    }

    let body: serde_json::Value = resp.json().await
        .map_err(|e| format!("Beatport response parse error: {e}"))?;

    // Transform Beatport response into StoresPanel TrackResult format
    let mut results = Vec::new();
    if let Some(tracks) = body.get("tracks") {
        // Beatport returns tracks as object with numeric string keys
        let track_entries: Vec<&serde_json::Value> = if tracks.is_object() {
            tracks.as_object().unwrap().values().collect()
        } else if tracks.is_array() {
            tracks.as_array().unwrap().iter().collect()
        } else {
            vec![]
        };

        for t in track_entries {
            let artists: Vec<&str> = t.get("artists")
                .and_then(|a| a.as_array())
                .map(|arr| arr.iter().filter_map(|a| a.get("name").and_then(|n| n.as_str())).collect())
                .unwrap_or_default();

            let key_str = t.get("key").and_then(|k| {
                let num = k.get("camelot_number").and_then(|n| n.as_u64())?;
                let letter = k.get("camelot_letter").and_then(|l| l.as_str())?;
                Some(format!("{}{}", num, letter))
            });

            let artwork = t.get("image")
                .and_then(|img| img.get("dynamic_uri"))
                .and_then(|u| u.as_str())
                .map(|u| u.replace("{w}x{h}", "500x500"))
                .unwrap_or_default();

            let store_url = format!(
                "https://www.beatport.com/track/{}/{}",
                t.get("slug").and_then(|s| s.as_str()).unwrap_or(""),
                t.get("id").and_then(|id| id.as_u64()).unwrap_or(0)
            );

            results.push(serde_json::json!({
                "source": "beatport",
                "title": t.get("name").and_then(|n| n.as_str()).unwrap_or(""),
                "artist": artists.join(", "),
                "album": t.get("release").and_then(|r| r.get("name")).and_then(|n| n.as_str()).unwrap_or(""),
                "genre": t.get("genre").and_then(|g| g.get("name")).and_then(|n| n.as_str()).unwrap_or(""),
                "year": t.get("publish_date").and_then(|d| d.as_str()).and_then(|s| s.get(..4)).and_then(|y| y.parse::<u32>().ok()),
                "duration_ms": t.get("length_ms").and_then(|l| l.as_u64()),
                "artwork_url": artwork,
                "store_url": store_url,
                "preview_url": t.get("sample_url").and_then(|u| u.as_str()).unwrap_or(""),
                "track_number": null,
                "isrc": t.get("isrc").and_then(|i| i.as_str()),
                "label": t.get("label").and_then(|l| l.get("name")).and_then(|n| n.as_str()),
                "bpm": t.get("bpm").and_then(|b| b.as_f64()),
                "key": key_str,
                "popularity": null,
                "is_dj_edit": t.get("is_dj_edit").and_then(|b| b.as_bool()).unwrap_or(false),
            }));
        }
    }

    Ok(serde_json::json!({ "results": results }))
}

/// Check if Beatport credentials exist in store.
#[tauri::command]
async fn beatport_status() -> Result<serde_json::Value, String> {
    let connected = credential_has("beatport");
    Ok(serde_json::json!({ "connected": connected }))
}

// ─────────────────────────────────────────────────────────────
//  BATCH ENRICHMENT — multi-provider tag lookup pipeline
// ─────────────────────────────────────────────────────────────

use core::enrichment::{
    BatchTrackInput, BatchTrackResult, ProviderMatch,
    score_match, merge_provider_results, normalize_for_match,
};

/// Search MusicBrainz for a track by title + artist. Returns best match fields.
async fn musicbrainz_search(client: &reqwest::Client, title: &str, artist: &str) -> Option<ProviderMatch> {
    let query = format!("recording:\"{}\" AND artist:\"{}\"", title.replace('"', ""), artist.replace('"', ""));
    let url = format!(
        "https://musicbrainz.org/ws/2/recording/?query={}&fmt=json&limit=5",
        urlencoding::encode(&query)
    );

    let resp = client.get(&url)
        .header("User-Agent", "Cadence/1.0 (nadim@cadencedj.com)")
        .send().await.ok()?;

    if !resp.status().is_success() { return None; }
    let body: serde_json::Value = resp.json().await.ok()?;
    let recordings = body.get("recordings")?.as_array()?;

    // Score each result and pick best
    let mut best: Option<(f64, ProviderMatch)> = None;
    for rec in recordings.iter().take(5) {
        let m_title = rec.get("title")?.as_str().unwrap_or("");
        let m_artists: Vec<&str> = rec.get("artist-credit")
            .and_then(|ac| ac.as_array())
            .map(|arr| arr.iter().filter_map(|a| a.get("name").and_then(|n| n.as_str())).collect())
            .unwrap_or_default();
        let m_artist = m_artists.join(", ");
        let m_duration = rec.get("length").and_then(|l| l.as_u64());

        let sc = score_match(title, artist, m_title, &m_artist, None, m_duration);
        if sc < 0.7 { continue; }

        let mut fields = std::collections::HashMap::new();
        // Get release info for year, label, album
        if let Some(releases) = rec.get("releases").and_then(|r| r.as_array()) {
            if let Some(rel) = releases.first() {
                if let Some(date) = rel.get("date").and_then(|d| d.as_str()) {
                    if date.len() >= 4 { fields.insert("year".into(), date[..4].to_string()); }
                }
                if let Some(album) = rel.get("title").and_then(|t| t.as_str()) {
                    fields.insert("album".into(), album.to_string());
                }
            }
        }
        // ISRC
        if let Some(isrcs) = rec.get("isrcs").and_then(|i| i.as_array()) {
            if let Some(isrc) = isrcs.first().and_then(|i| i.as_str()) {
                fields.insert("isrc".into(), isrc.to_string());
            }
        }

        let pm = ProviderMatch {
            provider: "musicbrainz".into(),
            matched_title: m_title.to_string(),
            matched_artist: m_artist,
            score: sc,
            fields,
        };
        if best.as_ref().map(|(s, _)| sc > *s).unwrap_or(true) {
            best = Some((sc, pm));
        }
    }
    best.map(|(_, pm)| pm)
}

/// Search Discogs for a track by title + artist. Returns genre/style/label/year.
async fn discogs_search(client: &reqwest::Client, title: &str, artist: &str) -> Option<ProviderMatch> {
    let key = credential_get("discogs", "key")?;
    let secret = credential_get("discogs", "secret")?;

    let query = format!("{} {}", artist, title);
    let url = format!(
        "https://api.discogs.com/database/search?q={}&type=release&per_page=5&key={}&secret={}",
        urlencoding::encode(&query), urlencoding::encode(&key), urlencoding::encode(&secret)
    );

    let resp = client.get(&url)
        .header("User-Agent", "Cadence/1.0")
        .send().await.ok()?;

    if !resp.status().is_success() { return None; }
    let body: serde_json::Value = resp.json().await.ok()?;
    let results = body.get("results")?.as_array()?;

    for r in results.iter().take(5) {
        let r_title = r.get("title").and_then(|t| t.as_str()).unwrap_or("");
        // Discogs title format: "Artist - Title"
        let parts: Vec<&str> = r_title.splitn(2, " - ").collect();
        let (m_artist, m_title) = if parts.len() == 2 {
            (parts[0], parts[1])
        } else {
            ("", r_title)
        };

        let sc = score_match(title, artist, m_title, m_artist, None, None);
        if sc < 0.65 { continue; } // Lower threshold — Discogs titles are less precise

        let mut fields = std::collections::HashMap::new();
        if let Some(genres) = r.get("genre").and_then(|g| g.as_array()) {
            let genre_str: Vec<&str> = genres.iter().filter_map(|g| g.as_str()).collect();
            if !genre_str.is_empty() { fields.insert("genre".into(), genre_str.join(", ")); }
        }
        if let Some(styles) = r.get("style").and_then(|s| s.as_array()) {
            let style_str: Vec<&str> = styles.iter().filter_map(|s| s.as_str()).collect();
            if !style_str.is_empty() && !fields.contains_key("genre") {
                fields.insert("genre".into(), style_str.join(", "));
            }
        }
        if let Some(labels) = r.get("label").and_then(|l| l.as_array()) {
            if let Some(label) = labels.first().and_then(|l| l.as_str()) {
                fields.insert("label".into(), label.to_string());
            }
        }
        if let Some(year) = r.get("year").and_then(|y| y.as_str()) {
            if !year.is_empty() && year != "0" { fields.insert("year".into(), year.to_string()); }
        }
        if let Some(country) = r.get("country").and_then(|c| c.as_str()) {
            fields.insert("country".into(), country.to_string());
        }

        return Some(ProviderMatch {
            provider: "discogs".into(),
            matched_title: m_title.to_string(),
            matched_artist: m_artist.to_string(),
            score: sc,
            fields,
        });
    }
    None
}

/// Parse Beatport search results into ProviderMatch format.
fn beatport_results_to_match(results: &serde_json::Value, title: &str, artist: &str) -> Option<ProviderMatch> {
    let results_arr = results.get("results")?.as_array()?;

    let mut best: Option<(f64, ProviderMatch)> = None;
    for r in results_arr.iter().take(5) {
        let m_title = r.get("title").and_then(|t| t.as_str()).unwrap_or("");
        let m_artist = r.get("artist").and_then(|a| a.as_str()).unwrap_or("");
        let m_duration = r.get("duration_ms").and_then(|d| d.as_u64());

        let sc = score_match(title, artist, m_title, m_artist, None, m_duration);
        if sc < 0.7 { continue; }

        let mut fields = std::collections::HashMap::new();
        if let Some(bpm) = r.get("bpm").and_then(|b| b.as_f64()) {
            if bpm > 0.0 { fields.insert("bpm".into(), format!("{:.1}", bpm)); }
        }
        if let Some(key) = r.get("key").and_then(|k| k.as_str()) {
            if !key.is_empty() { fields.insert("key".into(), key.to_string()); }
        }
        if let Some(genre) = r.get("genre").and_then(|g| g.as_str()) {
            if !genre.is_empty() { fields.insert("genre".into(), genre.to_string()); }
        }
        if let Some(label) = r.get("label").and_then(|l| l.as_str()) {
            if !label.is_empty() { fields.insert("label".into(), label.to_string()); }
        }
        if let Some(year) = r.get("year").and_then(|y| y.as_u64()) {
            if year > 0 { fields.insert("year".into(), year.to_string()); }
        }
        if let Some(album) = r.get("album").and_then(|a| a.as_str()) {
            if !album.is_empty() { fields.insert("album".into(), album.to_string()); }
        }
        if let Some(isrc) = r.get("isrc").and_then(|i| i.as_str()) {
            if !isrc.is_empty() { fields.insert("isrc".into(), isrc.to_string()); }
        }

        let pm = ProviderMatch {
            provider: "beatport".into(),
            matched_title: m_title.to_string(),
            matched_artist: m_artist.to_string(),
            score: sc,
            fields,
        };
        if best.as_ref().map(|(s, _)| sc > *s).unwrap_or(true) {
            best = Some((sc, pm));
        }
    }
    best.map(|(_, pm)| pm)
}

/// Batch enrich tracks: search multiple providers, score matches, emit suggestions.
/// Rate-limited: ~300ms between Beatport calls, ~1100ms between MusicBrainz/Discogs.
///
/// Tier 2: For tracks with missing/weak title+artist, attempts AcoustID fingerprint
/// lookup first. If a match is found, uses the matched title+artist as the search
/// query for provider searches. Derivative detection applies — remixes/edits get
/// confidence-capped and the original identity is preserved.
/// Progress event emitted per-track during batch enrichment.
#[derive(serde::Serialize, Clone)]
struct BatchEnrichProgress {
    current: usize,
    total: usize,
    track_title: String,
    status: String, // "analyzing" | "matched" | "no_match" | "error"
}

#[tauri::command]
async fn batch_enrich_tracks(
    app: tauri::AppHandle,
    tracks: Vec<BatchTrackInput>,
    providers: Vec<String>,
    fields: Vec<String>,
    fill_mode: String,
) -> Result<Vec<BatchTrackResult>, String> {
    let client = reqwest::Client::new();
    let use_beatport = providers.iter().any(|p| p == "beatport") && credential_has("beatport");
    let use_mb = providers.iter().any(|p| p == "musicbrainz");
    let use_discogs = providers.iter().any(|p| p == "discogs") && credential_has("discogs");
    let has_acoustid_key = core::acoustid::resolve_api_key().is_some();

    let mut results = Vec::with_capacity(tracks.len());
    let total = tracks.len();

    for (idx, track) in tracks.iter().enumerate() {
        let mut matches: Vec<ProviderMatch> = Vec::new();

        // Emit "analyzing" progress event
        let display_title = if track.title.trim().is_empty() {
            std::path::Path::new(&track.file_path)
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("Unknown")
                .to_string()
        } else {
            track.title.clone()
        };
        let _ = app.emit("batch-enrich-progress", BatchEnrichProgress {
            current: idx + 1,
            total,
            track_title: display_title.clone(),
            status: "analyzing".into(),
        });

        // Determine effective title+artist for provider searches.
        // If the track has weak/empty title or artist, try AcoustID first.
        let title_weak = is_effectively_empty_title(track.title.trim());
        let artist_weak = track.artist.trim().is_empty();
        let needs_fingerprint = title_weak || artist_weak;

        let mut search_title = track.title.clone();
        let mut search_artist = track.artist.clone();
        let mut acoustid_is_derivative = false;
        let mut acoustid_derivative_reason = String::new();

        if needs_fingerprint && has_acoustid_key {
            eprintln!("[enrich] {}/{} — weak metadata, trying AcoustID for: {}", idx + 1, total, track.file_path);
            match lookup_acoustid(track.file_path.clone()).await {
                Ok(aid_result) => {
                    if aid_result.confidence >= 0.5 {
                        // Use AcoustID match as search anchor
                        if let Some(ref t) = aid_result.matched_title {
                            if title_weak && !t.is_empty() {
                                search_title = t.clone();
                            }
                        }
                        if let Some(ref a) = aid_result.matched_artist {
                            if artist_weak && !a.is_empty() {
                                search_artist = a.clone();
                            }
                        }
                        acoustid_is_derivative = aid_result.is_derivative;
                        acoustid_derivative_reason = aid_result.derivative_reason.clone();

                        // Add AcoustID as a provider match so suggestions include it
                        let mut aid_fields = std::collections::HashMap::new();
                        if let Some(ref t) = aid_result.matched_title {
                            aid_fields.insert("title".to_string(), t.clone());
                        }
                        if let Some(ref a) = aid_result.matched_artist {
                            aid_fields.insert("artist".to_string(), a.clone());
                        }

                        matches.push(ProviderMatch {
                            provider: "acoustid".to_string(),
                            matched_title: aid_result.matched_title.unwrap_or_default(),
                            matched_artist: aid_result.matched_artist.unwrap_or_default(),
                            score: aid_result.confidence,
                            fields: aid_fields,
                        });

                        eprintln!("[enrich]   AcoustID hit: {} - {} (conf={:.2}{})",
                            search_title, search_artist, aid_result.confidence,
                            if aid_result.is_derivative { ", DERIVATIVE" } else { "" });
                    } else if aid_result.confidence > 0.0 {
                        eprintln!("[enrich]   AcoustID low confidence ({:.2}), skipping", aid_result.confidence);
                    } else {
                        eprintln!("[enrich]   AcoustID no match");
                    }
                }
                Err(e) => eprintln!("[enrich]   AcoustID error: {}", e),
            }
        }

        let query = format!("{} {}", search_artist, search_title);
        let has_usable_query = !is_effectively_empty_title(search_title.trim())
            || !search_artist.trim().is_empty();

        eprintln!("[enrich] {}/{} — {} - {}{}", idx + 1, total, search_artist, search_title,
            if needs_fingerprint { " (fingerprint-assisted)" } else { "" });

        // Only run provider searches if we have a usable query
        if has_usable_query {
            // 1. Beatport (highest priority for DJ metadata)
            if use_beatport {
                match beatport_search(query.clone(), Some(5)).await {
                    Ok(bp_results) => {
                        if let Some(pm) = beatport_results_to_match(&bp_results, &search_title, &search_artist) {
                            matches.push(pm);
                        }
                    }
                    Err(e) => eprintln!("[enrich] beatport error: {}", e),
                }
                tokio::time::sleep(std::time::Duration::from_millis(350)).await;
            }

            // 2. MusicBrainz (identity + ISRC + release info)
            if use_mb {
                if let Some(pm) = musicbrainz_search(&client, &search_title, &search_artist).await {
                    matches.push(pm);
                }
                tokio::time::sleep(std::time::Duration::from_millis(1100)).await;
            }

            // 3. Discogs (genre depth + label + year)
            if use_discogs {
                if let Some(pm) = discogs_search(&client, &search_title, &search_artist).await {
                    matches.push(pm);
                }
                tokio::time::sleep(std::time::Duration::from_millis(1100)).await;
            }
        }

        // If AcoustID flagged derivative, cap all provider match scores too.
        // North star: "preserve DJ derivative identity" — derivative tracks should
        // surface suggestions as low-confidence candidates, not high-confidence rewrites.
        if acoustid_is_derivative {
            for m in &mut matches {
                if m.provider != "acoustid" {
                    m.score = m.score.min(0.5);
                }
            }
            eprintln!("[enrich]   derivative detected ({}), provider scores capped", acoustid_derivative_reason);
        }

        // Merge and generate suggestions
        let best_score = matches.iter().map(|m| m.score).fold(0.0f64, f64::max);
        let suggestions = merge_provider_results(
            &track.file_path, &track.existing, &matches, &fields, &fill_mode,
        );

        // Determine status for progress event
        let status = if best_score >= 0.7 { "matched" }
            else if best_score > 0.0 { "no_match" }
            else { "no_match" };

        results.push(BatchTrackResult {
            file_path: track.file_path.clone(),
            title: track.title.clone(),
            artist: track.artist.clone(),
            suggestions,
            provider_matches: matches,
            best_score,
        });

        // Emit completion progress event for this track
        let _ = app.emit("batch-enrich-progress", BatchEnrichProgress {
            current: idx + 1,
            total,
            track_title: display_title,
            status: status.into(),
        });
    }

    eprintln!("[enrich] batch complete: {} tracks processed", results.len());
    Ok(results)
}

/// Shared state for dev-mode auth callback polling.
/// The dev server stores the deep-link URL here, and the frontend polls for it.
struct AuthCallbackState(Arc<Mutex<Option<String>>>);

#[tauri::command]
fn poll_auth_callback(state: State<'_, AuthCallbackState>) -> Option<String> {
    state.0.lock().ok().and_then(|mut s| s.take())
}

#[tauri::command]
fn open_url_fallback(url: String) -> Result<(), String> {
    let parsed = url::Url::parse(&url)
        .map_err(|e| format!("Invalid URL: {}", e))?;
    // Only allow http/https schemes
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return Err("Only http:// and https:// URLs are allowed".to_string());
    }
    // Reject URLs with userinfo (e.g. https://evil@legit.com)
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("URLs with credentials are not allowed".to_string());
    }
    // Must have a valid host
    if parsed.host_str().is_none() {
        return Err("URL must have a valid host".to_string());
    }
    Command::new("open")
        .arg(&url)
        .spawn()
        .map_err(|e| format!("Failed to open URL: {}", e))?;
    Ok(())
}

#[tauri::command]
fn close_browser_auth_tab() -> Result<(), String> {
    // No-op for tab closing (requires accessibility perms), but activate the app
    #[cfg(target_os = "macos")]
    {
        use cocoa::appkit::{NSApp, NSApplication};
        use cocoa::base::YES;
        unsafe { NSApp().activateIgnoringOtherApps_(YES); }
    }
    Ok(())
}

/// Bring the app to the front and activate it (macOS).
/// Called by the frontend after window.show() to ensure visibility.
#[tauri::command]
fn activate_app() {
    #[cfg(target_os = "macos")]
    {
        use cocoa::appkit::{NSApp, NSApplication};
        use cocoa::base::YES;
        unsafe {
            NSApp().setActivationPolicy_(cocoa::appkit::NSApplicationActivationPolicy::NSApplicationActivationPolicyRegular);
            NSApp().activateIgnoringOtherApps_(YES);
        }
    }
}

/// Show the window and bring it to front.
/// The window-state plugin has already restored position/size, so we
/// just make it visible. Only zoom if it isn't already maximized.
#[tauri::command]
fn show_window_gentle(window: tauri::Window) {
    #[cfg(target_os = "macos")]
    {
        use cocoa::appkit::NSWindow;
        if let Ok(hwnd) = window.ns_window() {
            unsafe {
                let ns_win = hwnd as cocoa::base::id;
                // Only zoom if not already maximized (isZoomed == NO)
                let is_zoomed: bool = objc::msg_send![ns_win, isZoomed];
                if !is_zoomed {
                    ns_win.zoom_(cocoa::base::nil);
                }
                ns_win.makeKeyAndOrderFront_(cocoa::base::nil);
            }
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = window.show();
        if !window.is_maximized().unwrap_or(true) {
            let _ = window.maximize();
        }
    }
}

/// Resize the window to exact logical dimensions using native NSWindow APIs.
/// Handles un-zooming (un-maximizing) first, which Tauri's JS API can miss
/// on overlay title bar windows.
#[tauri::command]
async fn set_window_size(window: tauri::Window, width: f64, height: f64) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "macos")]
        {
            #[allow(unused_imports)]
            use cocoa::appkit::NSWindow;
            use cocoa::base::id;
            use cocoa::foundation::{NSRect, NSPoint, NSSize};
            unsafe {
                let ns_window = window.ns_window().map_err(|e| format!("{e}"))? as id;

                // 1. Exit fullscreen if active
                const NS_FULLSCREEN_WINDOW_MASK: u64 = 1 << 14;
                let is_fullscreen: bool = {
                    let mask: u64 = msg_send![ns_window, styleMask];
                    mask & NS_FULLSCREEN_WINDOW_MASK != 0
                };
                if is_fullscreen {
                    let _: () = msg_send![ns_window, toggleFullScreen: cocoa::base::nil];
                    // Wait for animation
                    std::thread::sleep(std::time::Duration::from_millis(500));
                }

                // 2. Un-zoom if zoomed (macOS "maximize" = zoom)
                let is_zoomed: bool = msg_send![ns_window, isZoomed];
                if is_zoomed {
                    let _: () = msg_send![ns_window, zoom: cocoa::base::nil];
                    std::thread::sleep(std::time::Duration::from_millis(200));
                }

                // 3. Get current screen for centering
                let screen: id = msg_send![ns_window, screen];
                let screen_frame: NSRect = msg_send![screen, visibleFrame];

                // 4. Set the frame (logical coordinates, origin is bottom-left on macOS)
                let new_w = width;
                let new_h = height;
                let x = screen_frame.origin.x + (screen_frame.size.width - new_w) / 2.0;
                let y = screen_frame.origin.y + (screen_frame.size.height - new_h) / 2.0;
                let new_frame = NSRect::new(
                    NSPoint::new(x, y),
                    NSSize::new(new_w, new_h),
                );
                let _: () = msg_send![ns_window, setFrame: new_frame display: true animate: true];
            }
            Ok(())
        }
        #[cfg(not(target_os = "macos"))]
        {
            use tauri::LogicalSize;
            window.set_size(LogicalSize::new(width, height)).map_err(|e| format!("{e}"))?;
            window.center().map_err(|e| format!("{e}"))?;
            Ok(())
        }
    }).await.map_err(|e| format!("spawn_blocking failed: {e}"))?
}

#[tauri::command]
fn start_window_drag(window: tauri::Window) {
    let _ = window.start_dragging();
}

/// Open a native file picker for rekordbox XML or Serato database files.
#[tauri::command]
fn pick_library_file(_window: tauri::Window) -> Option<String> {
    let result = rfd::FileDialog::new()
        .set_title("Select DJ Library File")
        .add_filter("DJ Library", &["xml", "database"])
        .pick_file();
    result.map(|p| p.to_string_lossy().to_string())
}

#[tauri::command]
fn pick_directory() -> Option<String> {
    let result = rfd::FileDialog::new()
        .set_title("Select Library Directory")
        .pick_folder();
    result.map(|p| p.to_string_lossy().to_string())
}

#[tauri::command]
fn toggle_maximize(window: tauri::Window) {
    if window.is_maximized().unwrap_or(false) {
        let _ = window.unmaximize();
    } else {
        let _ = window.maximize();
    }
}

#[tauri::command]
fn do_maximize(window: tauri::Window) {
    let _ = window.maximize();
}

/// Get a stable device fingerprint using macOS IOPlatformUUID.
#[tauri::command]
fn get_device_fingerprint() -> Result<String, String> {
    #[cfg(target_os = "macos")]
    {
        let output = Command::new("/usr/sbin/ioreg")
            .args(["-rd1", "-c", "IOPlatformExpertDevice"])
            .output()
            .map_err(|e| format!("Failed to run ioreg: {}", e))?;

        let stdout = String::from_utf8_lossy(&output.stdout);
        for line in stdout.lines() {
            if line.contains("IOPlatformUUID") {
                if let Some(uuid) = line.split('"').nth(3) {
                    return Ok(uuid.to_string());
                }
            }
        }
        Err("IOPlatformUUID not found".to_string())
    }

    #[cfg(not(target_os = "macos"))]
    {
        Err("Device fingerprint not supported on this platform".to_string())
    }
}

/// Get the device display name (computer name).
#[tauri::command]
fn get_device_name() -> String {
    #[cfg(target_os = "macos")]
    {
        let output = Command::new("/usr/sbin/scutil")
            .arg("--get")
            .arg("ComputerName")
            .output();
        if let Ok(out) = output {
            let name = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !name.is_empty() {
                return name;
            }
        }
    }
    "Unknown Mac".to_string()
}

#[tauri::command]
fn play_completion_sound() {
    // macOS system sound for completion feedback
    #[cfg(target_os = "macos")]
    {
        // Fire-and-forget: spawn afplay and intentionally drop the handle
        std::process::Command::new("afplay")
            .arg("/System/Library/Sounds/Glass.aiff")
            .spawn()
            .ok();
    }
}

/// Show or toggle the tray panel window, positioning it at the right screen edge.
#[tauri::command]
fn show_tray_panel(app: tauri::AppHandle) {
    if let Some(tray_win) = app.get_webview_window("tray-panel") {
        if tray_win.is_visible().unwrap_or(false) {
            let _ = tray_win.hide();
            return;
        }
        // Reposition to right edge of primary monitor
        if let Some(monitor) = app.primary_monitor().ok().flatten() {
            let scale = monitor.scale_factor();
            let screen_w = monitor.size().width as f64 / scale;
            let screen_h = monitor.size().height as f64 / scale;
            let _ = tray_win.set_size(tauri::LogicalSize::new(TRAY_PANEL_WIDTH, screen_h));
            let _ = tray_win.set_position(tauri::LogicalPosition::new(screen_w - TRAY_PANEL_WIDTH, 0.0));
        }
        let _ = tray_win.show();
        let _ = tray_win.set_focus();
        let _ = tray_win.emit("tray-panel-open", ());
    }
}

/// Bring the main Cadence window to front (called from tray panel "Open" button).
#[tauri::command]
fn focus_main_window(app: tauri::AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.set_focus();
    }
    if let Some(tray_win) = app.get_webview_window("tray-panel") {
        let _ = tray_win.hide();
    }
}

// ─────────────────────────────────────────────────────────────
//  BACKUP SYSTEM — per-operation backups before any DB writes
// ─────────────────────────────────────────────────────────────

// timestamp_slug has been extracted to core::utils module.

// copy_dir_recursive has been extracted to core::backup module.

/// Restore Serato files from a previous backup directory
#[tauri::command]
fn restore_serato_backup(backup_dir: String, entitlements: State<'_, EntitlementState>) -> Result<serde_json::Value, String> {
    require_plan(&entitlements, "pro")?;
    let home = std::env::var("HOME").unwrap_or_default();
    let serato_root = serato_dir(&home);
    let backup_path = std::path::Path::new(&backup_dir);
    if !backup_path.exists() {
        return Err(format!("Backup dir not found: {}", backup_dir));
    }
    // Safety: canonicalize to prevent path traversal
    let expected_prefix = format!("{}/Music/Cadence/Backups", home);
    let canonical = backup_path.canonicalize().map_err(|e| format!("Cannot resolve path: {}", e))?;
    let canonical_prefix = std::path::Path::new(&expected_prefix)
        .canonicalize()
        .map_err(|e| format!("Cannot resolve Backups directory: {}", e))?;
    if !canonical.starts_with(&canonical_prefix) {
        return Err("Cannot restore from outside Backups directory".into());
    }
    let mut restored: Vec<String> = vec![];
    let mut errors: Vec<String> = vec![];

    // Restore database V2
    let db_bak = backup_path.join("database V2");
    if db_bak.exists() {
        let dst = format!("{}/database V2", serato_root);
        match std::fs::copy(&db_bak, &dst) {
            Ok(_) => restored.push("database V2".to_string()),
            Err(e) => errors.push(format!("database V2: {}", e)),
        }
    }
    // Restore neworder.pref
    let no_bak = backup_path.join("neworder.pref");
    if no_bak.exists() {
        let dst = format!("{}/neworder.pref", serato_root);
        match std::fs::copy(&no_bak, &dst) {
            Ok(_) => restored.push("neworder.pref".to_string()),
            Err(e) => errors.push(format!("neworder.pref: {}", e)),
        }
    }
    // Restore Subcrates/
    let sc_bak = backup_path.join("Subcrates");
    if sc_bak.exists() {
        let sc_dst = format!("{}/Subcrates", serato_root);
        match copy_dir_recursive(&sc_bak, std::path::Path::new(&sc_dst)) {
            Ok(_) => restored.push("Subcrates".to_string()),
            Err(e) => errors.push(format!("Subcrates: {}", e)),
        }
    }
    Ok(serde_json::json!({
        "restored": restored,
        "errors": errors,
    }))
}

// prune_backups has been extracted to core::backup module.

// backup_serato has been extracted to core::backup module.

// backup_rekordbox has been extracted to core::backup module.

// backup_cadence_snapshot has been extracted to core::backup module.

// ─────────────────────────────────────────────────────────────
//  BACKUP MANAGEMENT — list, inspect, restore, delete
// ─────────────────────────────────────────────────────────────

#[derive(serde::Serialize)]
struct BackupEntry {
    id: String,           // unique key (directory/file name)
    path: String,         // full path
    kind: String,         // "serato", "rekordbox", or "snapshot"
    date: String,         // ISO 8601 timestamp
    label: String,        // human-readable label
    size_bytes: u64,      // total size
    detail: Option<String>, // context from snapshot JSON
}

// dir_size has been extracted to core::backup module.

#[tauri::command]
fn list_backups() -> Vec<BackupEntry> {
    let home = std::env::var("HOME").unwrap_or_default();
    let backup_dir = format!("{}/Music/Cadence/Backups", home);
    let dir = std::path::Path::new(&backup_dir);
    if !dir.exists() {
        return vec![];
    }

    let mut entries: Vec<BackupEntry> = Vec::new();
    let items = match std::fs::read_dir(dir) {
        Ok(r) => r,
        Err(_) => return vec![],
    };

    for entry in items.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let path = entry.path();
        let full_path = path.to_string_lossy().to_string();

        // Parse timestamp from name: "type-YYYY-MM-DD-HHMMSS" or "cadence-backup-YYYY-MM-DD-HHMMSS.json"
        let parse_ts = |s: &str| -> String {
            // Extract YYYY-MM-DD-HHMMSS pattern safely
            if s.len() >= 17 && s.is_ascii() {
                let ts_str: String = s.chars().rev().take(17).collect::<String>().chars().rev().collect();
                if ts_str.len() == 17
                    && ts_str.as_bytes().get(4) == Some(&b'-')
                    && ts_str.as_bytes().get(7) == Some(&b'-')
                    && ts_str.as_bytes().get(10) == Some(&b'-')
                {
                    let date = &ts_str[..10];
                    let time = &ts_str[11..];
                    if time.len() == 6 && time.bytes().all(|b| b.is_ascii_digit()) {
                        return format!("{}T{}:{}:{}", date, &time[..2], &time[2..4], &time[4..6]);
                    }
                }
            }
            chrono::Local::now().to_rfc3339()
        };

        if path.is_dir() {
            if name.starts_with("serato-") {
                let ts_part = name.strip_prefix("serato-").unwrap_or(&name);
                entries.push(BackupEntry {
                    id: name.clone(),
                    path: full_path.clone(),
                    kind: "serato".into(),
                    date: parse_ts(ts_part),
                    label: "Serato Library Backup".into(),
                    size_bytes: dir_size(&path),
                    detail: None,
                });
            } else if name.starts_with("rekordbox-") {
                let ts_part = name.strip_prefix("rekordbox-").unwrap_or(&name);
                entries.push(BackupEntry {
                    id: name.clone(),
                    path: full_path.clone(),
                    kind: "rekordbox".into(),
                    date: parse_ts(ts_part),
                    label: "rekordbox Library Backup".into(),
                    size_bytes: dir_size(&path),
                    detail: None,
                });
            }
            // Skip .tmp-rb-read and other internal dirs
        } else if name.starts_with("cadence-backup-") && name.ends_with(".json") {
            let ts_part = name.strip_prefix("cadence-backup-")
                .and_then(|s| s.strip_suffix(".json"))
                .unwrap_or(&name);
            let detail = std::fs::read_to_string(&path).ok()
                .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
                .and_then(|v| {
                    let ctx = v.get("context").and_then(|c| c.as_str()).unwrap_or("unknown");
                    let count = v.get("affected_tracks").and_then(|a| a.as_array()).map(|a| a.len()).unwrap_or(0);
                    Some(format!("{} — {} track{}", ctx.replace('_', " "), count, if count != 1 { "s" } else { "" }))
                });
            let label = detail.clone().unwrap_or_else(|| "Cadence Snapshot".into());
            entries.push(BackupEntry {
                id: name.clone(),
                path: full_path.clone(),
                kind: "snapshot".into(),
                date: parse_ts(ts_part),
                label,
                size_bytes: entry.metadata().map(|m| m.len()).unwrap_or(0),
                detail,
            });
        }
    }

    // Sort newest first
    entries.sort_by(|a, b| b.date.cmp(&a.date));
    entries
}

#[tauri::command]
fn get_backup_log(path: String) -> Result<String, String> {
    // Safety: only allow reading files within the Backups directory
    let home = std::env::var("HOME").unwrap_or_default();
    let expected_prefix = format!("{}/Music/Cadence/Backups", home);
    let p = std::path::Path::new(&path);
    let canonical = p.canonicalize().map_err(|e| format!("Cannot resolve path: {}", e))?;
    let canonical_prefix = std::path::Path::new(&expected_prefix)
        .canonicalize()
        .map_err(|e| format!("Cannot resolve Backups directory: {}", e))?;
    if !canonical.starts_with(&canonical_prefix) {
        return Err("Cannot read files outside Backups directory".into());
    }
    std::fs::read_to_string(&canonical).map_err(|e| format!("Read backup log: {}", e))
}

#[tauri::command]
fn delete_backup(path: String, entitlements: State<'_, EntitlementState>) -> Result<(), String> {
    require_plan(&entitlements, "pro")?;
    let p = std::path::Path::new(&path);
    if !p.exists() {
        return Err("Backup not found".into());
    }
    // Safety: canonicalize both paths to prevent symlink traversal
    let home = std::env::var("HOME").unwrap_or_default();
    let expected_prefix = format!("{}/Music/Cadence/Backups", home);
    let canonical = p.canonicalize().map_err(|e| format!("Cannot resolve path: {}", e))?;
    let canonical_prefix = std::path::Path::new(&expected_prefix)
        .canonicalize()
        .map_err(|e| format!("Cannot resolve Backups directory: {}", e))?;
    if !canonical.starts_with(&canonical_prefix) {
        return Err("Cannot delete files outside Backups directory".into());
    }
    if p.is_dir() {
        std::fs::remove_dir_all(p).map_err(|e| format!("Delete backup: {}", e))
    } else {
        std::fs::remove_file(p).map_err(|e| format!("Delete backup: {}", e))
    }
}

// ── Cloud backup helpers ────────────────────────────────────

/// Zip a local backup directory into a temporary .zip file.
/// Returns { "zipPath": "/tmp/...", "sizeBytes": 12345 }
#[tauri::command]
async fn prepare_cloud_backup(backup_path: String, entitlements: State<'_, EntitlementState>) -> Result<serde_json::Value, String> {
    require_plan(&entitlements, "pro")?;
    // Run all blocking I/O on a background thread
    tokio::task::spawn_blocking(move || {
        let src = std::path::Path::new(&backup_path);
        if !src.exists() {
            return Err("Backup not found".into());
        }
        let home = std::env::var("HOME").unwrap_or_default();
        let expected_prefix = format!("{}/Music/Cadence/Backups", home);
        let canonical = src.canonicalize().map_err(|e| format!("Cannot resolve: {e}"))?;
        if let Ok(prefix) = std::path::Path::new(&expected_prefix).canonicalize() {
            if !canonical.starts_with(&prefix) {
                return Err("Path outside Backups directory".into());
            }
        }

        let tmp_dir = format!("{}/Music/Cadence/.cloud-tmp", home);
        let _ = std::fs::create_dir_all(&tmp_dir);
        let zip_name = format!("cloud-{}.zip", chrono::Local::now().format("%Y%m%d-%H%M%S"));
        let zip_path = format!("{}/{}", tmp_dir, zip_name);

        let file = std::fs::File::create(&zip_path)
            .map_err(|e| format!("Create zip: {e}"))?;
        let mut writer = zip::ZipWriter::new(file);
        // Use Stored (no compression) for speed — backups are already compact
        let options = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Stored);

        if src.is_dir() {
            for entry in walkdir::WalkDir::new(src).max_depth(10).follow_links(false).into_iter().flatten() {
                let path = entry.path();
                let rel = path.strip_prefix(src).unwrap_or(path);
                let rel_str = rel.to_string_lossy().to_string();
                if rel_str.is_empty() { continue; }
                if path.is_symlink() { continue; }
                if path.is_dir() {
                    writer.add_directory(&rel_str, options)
                        .map_err(|e| format!("Zip dir: {e}"))?;
                } else {
                    writer.start_file(&rel_str, options)
                        .map_err(|e| format!("Zip start: {e}"))?;
                    let data = std::fs::read(path).map_err(|e| format!("Read: {e}"))?;
                    use std::io::Write;
                    writer.write_all(&data).map_err(|e| format!("Zip write: {e}"))?;
                }
            }
        } else {
            let fname = src.file_name().unwrap_or_default().to_string_lossy().to_string();
            writer.start_file(&fname, options)
                .map_err(|e| format!("Zip start: {e}"))?;
            let data = std::fs::read(src).map_err(|e| format!("Read: {e}"))?;
            use std::io::Write;
            writer.write_all(&data).map_err(|e| format!("Zip write: {e}"))?;
        }

        writer.finish().map_err(|e| format!("Zip finish: {e}"))?;

        let size = std::fs::metadata(&zip_path)
            .map(|m| m.len())
            .unwrap_or(0);

        Ok(serde_json::json!({
            "zipPath": zip_path,
            "sizeBytes": size,
        }))
    })
    .await
    .map_err(|e| format!("Task failed: {e}"))?
}

/// Upload a file to a presigned URL (runs async, no UI freeze).
#[tauri::command]
async fn upload_file_to_url(file_path: String, upload_url: String, entitlements: State<'_, EntitlementState>) -> Result<(), String> {
    require_plan(&entitlements, "pro")?;
    // Validate upload URL using proper URL parsing to prevent SSRF
    let parsed_url = url::Url::parse(&upload_url)
        .map_err(|e| format!("Invalid upload URL: {e}"))?;

    // Must be HTTPS
    if parsed_url.scheme() != "https" {
        return Err("Upload URL must use HTTPS".into());
    }

    // Reject URLs with userinfo (credentials) — classic SSRF bypass vector
    // e.g. https://allowed.com@attacker.com/path
    if !parsed_url.username().is_empty() || parsed_url.password().is_some() {
        return Err("Upload URL must not contain credentials".into());
    }

    let url_host = parsed_url.host_str()
        .ok_or("Upload URL is missing a hostname")?;

    let allowed_hosts: &[&str] = &["cadencedj.com", "vercel-storage.com", "r2.cloudflarestorage.com"];
    let host_allowed = allowed_hosts.iter().any(|allowed| {
        if url_host == *allowed {
            return true;
        }
        // Subdomain check: host must end with ".{allowed}" — split on '.' and compare
        // the rightmost labels to prevent bypasses like "evil-cadencedj.com"
        let host_labels: Vec<&str> = url_host.rsplitn(allowed.matches('.').count() + 2, '.').collect();
        let allowed_labels: Vec<&str> = allowed.rsplitn(allowed.matches('.').count() + 2, '.').collect();
        // Must have more labels than the allowed domain (i.e., it's a subdomain)
        host_labels.len() > allowed_labels.len()
            && host_labels.iter().zip(allowed_labels.iter()).all(|(h, a)| h == a)
    });
    if !host_allowed {
        return Err(format!("Upload URL host '{}' is not in the allowed list", url_host));
    }

    let meta = tokio::fs::metadata(&file_path).await
        .map_err(|e| format!("Stat file: {e}"))?;
    const MAX_UPLOAD_BYTES: u64 = 500 * 1024 * 1024; // 500 MB
    if meta.len() > MAX_UPLOAD_BYTES {
        return Err(format!("File too large for upload ({:.0} MB, max 500 MB)", meta.len() as f64 / 1_048_576.0));
    }
    let data = tokio::fs::read(&file_path).await
        .map_err(|e| format!("Read file: {e}"))?;
    let file_len = data.len();
    // Log URL host for debugging (strip query params with signature)
    let url_base = upload_url.split('?').next().unwrap_or(&upload_url);
    eprintln!("[cloud-upload] file={file_path} size={file_len} url_base={url_base}");
    let client = reqwest::Client::new();
    let res = client.put(&upload_url)
        .header("Content-Type", "application/zip")
        .body(data)
        .send()
        .await
        .map_err(|e| format!("Upload failed: {e}"))?;
    if !res.status().is_success() {
        let status = res.status();
        let headers = format!("{:?}", res.headers());
        let body = res.text().await.unwrap_or_default();
        eprintln!("[cloud-upload] FAILED status={status} headers={headers} body={body}");
        return Err(format!("Upload rejected ({}): {}", status, body));
    }
    eprintln!("[cloud-upload] SUCCESS");
    Ok(())
}

/// Delete a temporary cloud backup zip file.
#[tauri::command]
fn delete_temp_file(path: String) -> Result<(), String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let expected_prefix = format!("{}/Music/Cadence/.cloud-tmp", home);
    let p = std::path::Path::new(&path);
    let canonical = p.canonicalize().map_err(|e| format!("Cannot resolve: {e}"))?;
    let canonical_prefix = std::path::Path::new(&expected_prefix)
        .canonicalize()
        .map_err(|e| format!("Cannot resolve cloud-tmp directory: {e}"))?;
    if !canonical.starts_with(&canonical_prefix) {
        return Err("Cannot delete files outside cloud-tmp directory".into());
    }
    std::fs::remove_file(p).map_err(|e| format!("Delete temp: {e}"))
}

#[tauri::command]
fn restore_rekordbox_backup(backup_dir: String, entitlements: State<'_, EntitlementState>) -> Result<serde_json::Value, String> {
    require_plan(&entitlements, "pro")?;
    let home = std::env::var("HOME").unwrap_or_default();
    let rb_root = rb_dir(&home);
    let backup_path = std::path::Path::new(&backup_dir);
    if !backup_path.exists() {
        return Err(format!("Backup dir not found: {}", backup_dir));
    }
    // Safety: canonicalize to prevent path traversal
    let expected_prefix = format!("{}/Music/Cadence/Backups", home);
    let canonical = backup_path.canonicalize().map_err(|e| format!("Cannot resolve path: {}", e))?;
    let canonical_prefix = std::path::Path::new(&expected_prefix)
        .canonicalize()
        .map_err(|e| format!("Cannot resolve Backups directory: {}", e))?;
    if !canonical.starts_with(&canonical_prefix) {
        return Err("Cannot restore from outside Backups directory".into());
    }
    let mut restored: Vec<String> = vec![];
    let mut errors: Vec<String> = vec![];

    for fname in &["master.db", "networkAnalyze6.db"] {
        let bak = backup_path.join(fname);
        if bak.exists() {
            let dest = format!("{}/{}", rb_root, fname);
            match std::fs::copy(&bak, &dest) {
                Ok(_) => restored.push(fname.to_string()),
                Err(e) => errors.push(format!("Restore {}: {}", fname, e)),
            }
        }
    }

    clear_rb_cache(); // Invalidate after restoring
    Ok(serde_json::json!({
        "restored": restored,
        "errors": errors,
    }))
}

// ─────────────────────────────────────────────────────────────
//  SERATO TRACK REMOVAL — remove otrk blocks from binary files
// ─────────────────────────────────────────────────────────────

// encode_utf16be has been extracted to core::serato module.

// remove_otrk_blocks has been extracted to core::serato module.

#[derive(serde::Serialize)]
struct RemovalResult {
    serato_backup_dir: Option<String>,
    rekordbox_backup_dir: Option<String>,
    cadence_snapshot: Option<String>,
    serato_db_removed: usize,
    serato_crates_modified: Vec<String>,
    rekordbox_removed: usize,
    files_trashed: Vec<String>,
    files_trash_failed: Vec<String>,
    errors: Vec<String>,
    cross_ref_warnings: Vec<String>, // tracks still in other DB
}

/// Collect all file paths currently referenced in Serato database V2
fn collect_serato_paths(home: &str) -> HashSet<String> {
    let db_path = format!("{}/database V2", serato_dir(&home));
    let track_map = parse_serato_main_db(&db_path);
    track_map.keys().map(|p| normalize_path(p)).collect()
}

/// Collect all file paths currently referenced in Rekordbox
fn collect_rekordbox_paths(home: &str) -> HashSet<String> {
    let mut paths = HashSet::new();
    let rb_db = format!("{}/networkAnalyze6.db", rb_dir(&home));
    if let Ok(conn) =
        rusqlite::Connection::open_with_flags(&rb_db, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
    {
        if let Ok(mut stmt) = conn.prepare("SELECT SongFilePath FROM manage_tbl") {
            let rows = stmt.query_map([], |row| row.get::<_, String>(0));
            if let Ok(rows) = rows {
                for row in rows.flatten() {
                    paths.insert(normalize_path(&row));
                }
            }
        }
    }
    paths
}

fn remove_serato_track_refs_inner(
    paths: Vec<String>,
    crate_ids: Option<Vec<String>>,
) -> Result<RemovalResult, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let mut result = RemovalResult {
        serato_backup_dir: None,
        rekordbox_backup_dir: None,
        cadence_snapshot: None,
        serato_db_removed: 0,
        serato_crates_modified: vec![],
        rekordbox_removed: 0,
        files_trashed: vec![],
        files_trash_failed: vec![],
        errors: vec![],
        cross_ref_warnings: vec![],
    };

    if paths.is_empty() {
        return Ok(result);
    }

    let paths_set: HashSet<String> = paths.iter().map(|p| normalize_path(p)).collect();

    // 1. Backup before any modification
    match backup_serato(&home) {
        Ok(dir) => result.serato_backup_dir = Some(dir),
        Err(e) => return Err(format!("Backup failed — aborting: {}", e)),
    }
    match backup_cadence_snapshot(&home, "remove_serato_track_refs", &paths) {
        Ok(p) => result.cadence_snapshot = Some(p),
        Err(e) => result
            .errors
            .push(format!("Cadence snapshot warning: {}", e)),
    }

    // 2. Remove from database V2 (pfil tag)
    let db_path = format!("{}/database V2", serato_dir(&home));
    if std::path::Path::new(&db_path).exists() {
        match std::fs::read(&db_path) {
            Ok(data) => {
                let (new_data, removed) = remove_otrk_blocks(&data, &paths_set, b"pfil");
                if removed > 0 {
                    let tmp_path = format!("{}.tmp", db_path);
                    if let Err(e) = std::fs::write(&tmp_path, &new_data)
                        .and_then(|_| std::fs::rename(&tmp_path, &db_path))
                    {
                        let _ = std::fs::remove_file(&tmp_path);
                        result.errors.push(format!("Write database V2: {}", e));
                    } else {
                        result.serato_db_removed = removed;
                    }
                }
            }
            Err(e) => result.errors.push(format!("Read database V2: {}", e)),
        }
    }

    // 3. Remove from Subcrates (ptrk tag)
    let subcrates_dir = format!("{}/Subcrates", serato_dir(&home));
    if std::path::Path::new(&subcrates_dir).exists() {
        if let Ok(entries) = std::fs::read_dir(&subcrates_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.extension().and_then(|e| e.to_str()) != Some("crate") {
                    continue;
                }

                // If crate_ids specified, only modify matching crates
                if let Some(ref ids) = crate_ids {
                    let fname = path.file_stem().and_then(|s| s.to_str()).unwrap_or("");
                    let crate_id = format!("sr:crate:{}", fname);
                    if !ids.contains(&crate_id) {
                        continue;
                    }
                }

                match std::fs::read(&path) {
                    Ok(data) => {
                        let (new_data, removed) = remove_otrk_blocks(&data, &paths_set, b"ptrk");
                        if removed > 0 {
                            let tmp_path = path.with_extension("crate.tmp");
                            if let Err(e) = std::fs::write(&tmp_path, &new_data)
                                .and_then(|_| std::fs::rename(&tmp_path, &path))
                            {
                                let _ = std::fs::remove_file(&tmp_path);
                                result.errors.push(format!(
                                    "Write crate {}: {}",
                                    path.display(),
                                    e
                                ));
                            } else {
                                result.serato_crates_modified.push(
                                    path.file_name()
                                        .and_then(|n| n.to_str())
                                        .unwrap_or("")
                                        .to_string(),
                                );
                            }
                        }
                    }
                    Err(e) => result
                        .errors
                        .push(format!("Read crate {}: {}", path.display(), e)),
                }
            }
        }
    }

    Ok(result)
}

// ─────────────────────────────────────────────────────────────
//  REKORDBOX TRACK REMOVAL — decrypt → modify → re-encrypt
// ─────────────────────────────────────────────────────────────

/// A single field conflict between rekordbox and Serato.
#[derive(serde::Serialize, Clone)]
struct FieldConflict {
    field: String,
    rb_value: String,
    sr_value: String,
}

/// A track with detailed sync conflict data (both rb and sr values).
#[derive(serde::Serialize, Clone)]
struct SyncConflictTrack {
    file_path: String,
    title: String,      // from rb
    artist: String,     // from rb
    source: String,
    conflicts: Vec<FieldConflict>,
}

/// Get detailed sync conflicts with both rb and sr values per field.
#[tauri::command]
fn get_sync_conflicts_detailed() -> Vec<SyncConflictTrack> {
    let home = std::env::var("HOME").unwrap_or_default();
    let mut rb_map: std::collections::HashMap<String, (String, String, String, String, String)> = std::collections::HashMap::new();
    let mut results: Vec<SyncConflictTrack> = Vec::new();

    // Build rb map: path → (title, artist, bpm, key, genre)
    if let Some(data) = get_rekordbox_data(&home) {
        for t in data.tracks {
            rb_map.insert(
                t.file_path.replace('\\', "/").to_lowercase(),
                (t.name, t.artist, t.bpm, t.tonality, t.genre),
            );
        }
    }

    // Compare with Serato
    let serato_db = format!("{}/database V2", serato_dir(&home));
    if std::path::Path::new(&serato_db).exists() {
        let track_map = parse_serato_main_db(&serato_db);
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

/// Resolve a sync conflict by writing one library's value to the other.
#[tauri::command]
fn resolve_sync_conflict(file_path: String, field: String, use_value: String, target: String) -> Result<serde_json::Value, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let mut errors: Vec<String> = Vec::new();

    if target == "rekordbox" || target == "both" {
        let master_db = format!("{}/master.db", rb_dir(&home));
        if std::path::Path::new(&master_db).exists() {
            match open_rb_master_db_readwrite(&master_db) {
                Ok(conn) => {
                    if let Err(e) = resolve_sync_field_rb(&conn, &file_path, &field, &use_value) {
                        errors.push(format!("rb: {}", e));
                    }
                }
                Err(e) => errors.push(format!("rb open: {}", e)),
            }
        }
    }

    if target == "serato" || target == "both" {
        // Serato field-level binary rewrite is not yet implemented.
        // File tags are the primary source for Serato — use batch_write_tags for full control.
        errors.push("Serato field-level sync: write file tags instead (Serato reads from tags on next scan)".into());
    }

    clear_rb_cache();
    clear_health_track_cache();

    Ok(serde_json::json!({
        "ok": errors.is_empty(),
        "errors": errors,
    }))
}

/// Inner helper: resolve a single field for a single track in rekordbox master.db.
/// Handles both direct-value fields (title, bpm) and FK-backed fields (artist, key, genre).
fn resolve_sync_field_rb(
    conn: &rusqlite::Connection,
    file_path: &str,
    field: &str,
    use_value: &str,
) -> Result<(), String> {
    match field {
        // Direct-value fields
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
        // FK-backed fields — ensure lookup row exists, then update via subquery
        "artist" => {
            if !use_value.is_empty() {
                ensure_rb_lookup_param(conn, "djmdArtist", "Name", use_value)?;
                conn.execute(
                    "UPDATE djmdContent SET ArtistID = COALESCE((SELECT ID FROM djmdArtist WHERE Name = ?1 LIMIT 1), ArtistID) WHERE FolderPath = ?2 COLLATE NOCASE",
                    rusqlite::params![use_value, file_path],
                ).map_err(|e| e.to_string())?;
            }
        }
        "key" => {
            if !use_value.is_empty() {
                ensure_rb_lookup_param(conn, "djmdKey", "ScaleName", use_value)?;
                conn.execute(
                    "UPDATE djmdContent SET KeyID = COALESCE((SELECT ID FROM djmdKey WHERE ScaleName = ?1 LIMIT 1), KeyID) WHERE FolderPath = ?2 COLLATE NOCASE",
                    rusqlite::params![use_value, file_path],
                ).map_err(|e| e.to_string())?;
            }
        }
        "genre" => {
            if !use_value.is_empty() {
                ensure_rb_lookup_param(conn, "djmdGenre", "Name", use_value)?;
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

/// Batch resolve sync conflicts: apply chosen values for multiple tracks/fields
/// in a single transaction. Each item specifies which track, which field, which
/// value to use, and which target library to write to.
#[derive(serde::Deserialize, Clone, Debug)]
struct SyncConflictResolution {
    file_path: String,
    field: String,
    use_value: String,
    target: String, // "rekordbox" | "serato" | "both"
}

#[tauri::command]
fn batch_resolve_sync_conflicts(items: Vec<SyncConflictResolution>) -> Result<serde_json::Value, String> {
    if items.is_empty() {
        return Ok(serde_json::json!({ "resolved": 0, "errors": [] }));
    }

    let home = std::env::var("HOME").unwrap_or_default();
    let mut resolved = 0usize;
    let mut errors: Vec<String> = Vec::new();

    // Collect rb-targeted items
    let rb_items: Vec<&SyncConflictResolution> = items.iter()
        .filter(|i| i.target == "rekordbox" || i.target == "both")
        .collect();

    // Process rekordbox in a single connection + transaction
    if !rb_items.is_empty() {
        let master_db = format!("{}/master.db", rb_dir(&home));
        if std::path::Path::new(&master_db).exists() {
            match open_rb_master_db_readwrite(&master_db) {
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

    // Serato field-level writes not yet supported
    let serato_items: Vec<&SyncConflictResolution> = items.iter()
        .filter(|i| i.target == "serato" || i.target == "both")
        .collect();
    if !serato_items.is_empty() {
        errors.push("Serato field-level sync: write file tags instead (Serato reads from tags on next scan)".into());
    }

    clear_rb_cache();
    clear_health_track_cache();

    Ok(serde_json::json!({
        "resolved": resolved,
        "errors": errors,
    }))
}

/// Toggle the "flagged for replacement" state on a health track.
#[tauri::command]
fn toggle_health_track_flag(file_path: String) -> Result<bool, String> {
    let path = analysis_db_path();
    if !path.exists() { return Err("No analysis data".into()); }
    let conn = rusqlite::Connection::open(&path)
        .map_err(|e| format!("open analysis db: {}", e))?;
    // Get current flag
    let current: i64 = conn.query_row(
        "SELECT COALESCE(flagged, 0) FROM health_tracks WHERE file_path = ?1 COLLATE NOCASE",
        [&file_path],
        |r| r.get(0),
    ).unwrap_or(0);
    let new_val = if current == 0 { 1 } else { 0 };
    conn.execute(
        "UPDATE health_tracks SET flagged = ?1 WHERE file_path = ?2 COLLATE NOCASE",
        rusqlite::params![new_val, file_path],
    ).ok();
    Ok(new_val == 1)
}

/// Clear a single track from the durable health cache (analysis.db).
/// Called after a track is removed/relocated so relaunch doesn't show resolved issues.
#[tauri::command]
fn clear_health_track_by_path(file_path: String) -> Result<(), String> {
    let path = analysis_db_path();
    if !path.exists() { return Ok(()); }
    let conn = rusqlite::Connection::open(&path)
        .map_err(|e| format!("open analysis db: {}", e))?;
    conn.execute(
        "DELETE FROM health_tracks WHERE file_path = ?1 COLLATE NOCASE",
        [&file_path],
    ).ok(); // best-effort
    Ok(())
}

/// Batch set the "flagged for replacement" state on multiple health tracks.
/// Replaces N individual `toggle_health_track_flag` calls with a single transaction.
#[tauri::command]
fn batch_flag_tracks(paths: Vec<String>, flag_value: bool) -> Result<serde_json::Value, String> {
    let db_path = analysis_db_path();
    if !db_path.exists() { return Err("No analysis data".into()); }
    let conn = rusqlite::Connection::open(&db_path)
        .map_err(|e| format!("open analysis db: {}", e))?;

    let flag_int: i64 = if flag_value { 1 } else { 0 };
    let mut updated = 0usize;
    let mut errors: Vec<String> = Vec::new();

    conn.execute("BEGIN", []).ok();
    for p in &paths {
        match conn.execute(
            "UPDATE health_tracks SET flagged = ?1 WHERE file_path = ?2 COLLATE NOCASE",
            rusqlite::params![flag_int, p],
        ) {
            Ok(n) => updated += n,
            Err(e) => errors.push(format!("{}: {}", p, e)),
        }
    }
    conn.execute("COMMIT", []).ok();

    Ok(serde_json::json!({
        "updated": updated,
        "flagValue": flag_value,
        "errors": errors,
    }))
}

/// Batch relocate tracks: update file paths in rekordbox DB + Serato DB.
/// Single transaction for rb, single pass for Serato. Backup-first.
/// Each entry is [old_path, new_path].
#[tauri::command]
fn batch_relocate_tracks(relocations: Vec<(String, String)>) -> Result<serde_json::Value, String> {
    if relocations.is_empty() {
        return Ok(serde_json::json!({ "rbUpdated": 0, "srUpdated": 0, "errors": [] }));
    }

    // Validate all new paths exist before modifying anything
    for (_, new_path) in &relocations {
        if !std::path::Path::new(new_path).exists() {
            return Err(format!("New path does not exist: {}", new_path));
        }
    }

    let home = std::env::var("HOME").unwrap_or_default();
    let mut rb_updated = 0usize;
    let mut sr_updated = 0usize;
    let mut errors: Vec<String> = Vec::new();

    // 1. Update rekordbox master.db in a single transaction
    let master_db = format!("{}/master.db", rb_dir(&home));
    if std::path::Path::new(&master_db).exists() {
        if let Err(e) = backup_rekordbox(&home) {
            errors.push(format!("rb backup warning: {}", e));
        }
        match open_rb_master_db_readwrite(&master_db) {
            Ok(conn) => {
                conn.execute("BEGIN", []).ok();
                let mut any_error = false;
                for (old_path, new_path) in &relocations {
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

    // 2. Update Serato database V2 (batch path map)
    let path_map: Vec<(String, String)> = relocations.iter()
        .map(|(old, new)| (old.clone(), new.clone()))
        .collect();
    sr_updated = update_serato_paths(&home, &path_map);

    // 3. Clear health cache for all relocated tracks
    let db_path = analysis_db_path();
    if let Ok(conn) = rusqlite::Connection::open(&db_path) {
        conn.execute("BEGIN", []).ok();
        for (old_path, _) in &relocations {
            conn.execute(
                "DELETE FROM health_tracks WHERE file_path = ?1 COLLATE NOCASE",
                [old_path],
            ).ok();
        }
        conn.execute("COMMIT", []).ok();
    }

    // 4. Clear caches
    clear_rb_cache();
    clear_health_track_cache();

    Ok(serde_json::json!({
        "rbUpdated": rb_updated,
        "srUpdated": sr_updated,
        "errors": errors,
    }))
}

/// Relocate a track: update its file path in rekordbox DB + Serato DB.
/// Used by the Missing Files Health drilldown to fix broken paths.
#[tauri::command]
fn relocate_track(old_path: String, new_path: String) -> Result<serde_json::Value, String> {
    if old_path.is_empty() || new_path.is_empty() {
        return Err("Both old and new paths are required".into());
    }
    if !std::path::Path::new(&new_path).exists() {
        return Err(format!("New path does not exist: {}", new_path));
    }

    let home = std::env::var("HOME").unwrap_or_default();
    let mut rb_updated = false;
    let mut sr_updated = false;
    let mut errors: Vec<String> = Vec::new();

    // Update rekordbox master.db via bundled sqlcipher
    let master_db = format!("{}/master.db", rb_dir(&home));
    if std::path::Path::new(&master_db).exists() {
        if let Err(e) = backup_rekordbox(&home) {
            errors.push(format!("rb backup warning: {}", e));
        }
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
    }

    // Update Serato database V2
    let path_map = vec![(old_path.clone(), new_path.clone())];
    let sr_count = update_serato_paths(&home, &path_map);
    if sr_count > 0 { sr_updated = true; }

    // Clear caches
    clear_rb_cache();
    clear_health_track_cache();

    Ok(serde_json::json!({
        "rekordboxUpdated": rb_updated,
        "seratoUpdated": sr_updated,
        "errors": errors,
    }))
}

/// Check if sqlcipher is available for rekordbox DB access.
/// Bundled sqlcipher is always available — no external CLI needed.
/// Preserves `available` and `rekordboxFound` keys for frontend compatibility.
///
/// NOTE: This no longer attempts to open master.db for verification.
/// The preload path (detect_libraries / list_library_tracks) already validates
/// the DB connection. Opening it again here caused SIGABRT when the diagnostic
/// call raced with the preload's cached connection lifecycle.
#[tauri::command]
fn check_sqlcipher_status() -> serde_json::Value {
    let home = std::env::var("HOME").unwrap_or_default();
    let master_path = format!("{}/master.db", rb_dir(&home));
    let rb_found = std::path::Path::new(&master_path).exists();
    serde_json::json!({
        "available": true,
        "bundled": true,
        "rekordboxFound": rb_found,
    })
}

// find_sqlcipher removed — all sqlcipher access is now bundled in-process.

// ─────────────────────────────────────────────────────────────
//  AUDIO FINGERPRINTING — chromaprint + AcoustID for metadata recovery
// ─────────────────────────────────────────────────────────────

/// Fingerprint result returned to the frontend.
#[derive(serde::Serialize)]
struct AudioFingerprintResult {
    fingerprint: String,
    duration_secs: f64,
    cached: bool,
}

/// Generate an audio fingerprint for a track file.
/// Returns the compressed chromaprint + duration. Uses a durable cache
/// in analysis.db keyed by file_path + mtime + size (skip re-fingerprint
/// for unchanged files).
#[tauri::command]
fn generate_audio_fingerprint(file_path: String) -> Result<AudioFingerprintResult, String> {
    // Validate path
    if let Err(e) = validate_file_path(&file_path) {
        return Err(format!("Invalid path: {}", e));
    }
    let real_path = std::fs::canonicalize(&file_path)
        .map_err(|e| format!("Cannot resolve path: {}", e))?;
    let real_str = real_path.to_string_lossy().to_string();

    // Get current file mtime + size for cache freshness
    let meta = std::fs::metadata(&real_path)
        .map_err(|e| format!("Cannot stat file: {}", e))?;
    let mtime = meta.modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let size = meta.len() as i64;

    // Check cache first
    let db_path = analysis_db_path();
    if let Ok(conn) = rusqlite::Connection::open(&db_path) {
        init_analysis_db(&conn);
        if let Ok((cached_fp, cached_dur)) = conn.query_row(
            "SELECT chromaprint, duration_secs FROM audio_fingerprints
             WHERE file_path = ?1 AND file_mtime = ?2 AND file_size = ?3",
            rusqlite::params![real_str, mtime, size],
            |row| Ok((row.get::<_, String>(0)?, row.get::<_, f64>(1)?)),
        ) {
            return Ok(AudioFingerprintResult {
                fingerprint: cached_fp,
                duration_secs: cached_dur,
                cached: true,
            });
        }
    }

    // Generate fingerprint
    let fp_result = core::fingerprint::generate_fingerprint(&real_str)?;

    // Cache it
    if let Ok(conn) = rusqlite::Connection::open(&db_path) {
        init_analysis_db(&conn);
        conn.execute(
            "INSERT OR REPLACE INTO audio_fingerprints (file_path, file_mtime, file_size, chromaprint, duration_secs)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            rusqlite::params![real_str, mtime, size, fp_result.fingerprint, fp_result.duration_secs],
        ).ok();
    }

    Ok(AudioFingerprintResult {
        fingerprint: fp_result.fingerprint,
        duration_secs: fp_result.duration_secs,
        cached: false,
    })
}

/// AcoustID lookup result returned to the frontend.
#[derive(serde::Serialize)]
struct AcoustIdLookupResult {
    /// MusicBrainz recording ID (null if no match).
    mbid: Option<String>,
    /// Matched track title from MusicBrainz.
    matched_title: Option<String>,
    /// Matched track artist from MusicBrainz.
    matched_artist: Option<String>,
    /// Duration of the matched recording in seconds.
    matched_duration_secs: Option<f64>,
    /// AcoustID match confidence (0.0 – 1.0).
    confidence: f64,
    /// True if result came from cache.
    cached: bool,
    /// True if derivative signals detected (duration mismatch, etc.).
    is_derivative: bool,
    /// Explanation of why derivative was flagged (empty if not derivative).
    derivative_reason: String,
}

/// Look up a fingerprint against AcoustID to identify a track.
/// Requires an AcoustID API key in the ACOUSTID_API_KEY env var or config.
/// Returns cached results when available.
#[tauri::command]
async fn lookup_acoustid(file_path: String) -> Result<AcoustIdLookupResult, String> {
    // 1. Get fingerprint (uses durable cache)
    let fp = generate_audio_fingerprint(file_path.clone())?;

    // 2. Check AcoustID result cache
    if let Some(cached) = core::acoustid::load_cached_acoustid(&fp.fingerprint) {
        let result = core::acoustid::apply_derivative_cap(cached, fp.duration_secs, &file_path);
        return Ok(AcoustIdLookupResult {
            mbid: result.mbid,
            matched_title: result.matched_title,
            matched_artist: result.matched_artist,
            matched_duration_secs: result.matched_duration_secs,
            confidence: result.confidence,
            cached: true,
            is_derivative: result.is_derivative,
            derivative_reason: result.derivative_reason,
        });
    }

    // 3. Resolve API key
    let api_key = core::acoustid::resolve_api_key()
        .ok_or_else(|| "AcoustID API key not configured. Set ACOUSTID_API_KEY or create ~/Library/Application Support/Cadence/acoustid_key.txt".to_string())?;

    // 4. Call AcoustID API
    let url = format!(
        "https://api.acoustid.org/v2/lookup?client={}&fingerprint={}&duration={}&meta=recordings+releasegroups",
        api_key,
        url::form_urlencoded::byte_serialize(fp.fingerprint.as_bytes()).collect::<String>(),
        fp.duration_secs as i64
    );

    let client = reqwest::Client::new();
    let resp = client.get(&url)
        .timeout(std::time::Duration::from_secs(10))
        .send().await
        .map_err(|e| format!("AcoustID request failed: {}", e))?;

    let body = resp.text().await
        .map_err(|e| format!("AcoustID response read failed: {}", e))?;

    // 5. Parse and cache
    let (best_mbid, best_title, best_artist, best_duration, best_confidence) =
        core::acoustid::parse_acoustid_response(&body);

    core::acoustid::cache_acoustid_result(
        &fp.fingerprint, &best_mbid, &best_title, &best_artist,
        best_duration, best_confidence, &body,
    );

    // 6. Apply derivative detection + confidence cap
    let raw_match = core::acoustid::AcoustIdMatch {
        mbid: best_mbid,
        matched_title: best_title,
        matched_artist: best_artist,
        matched_duration_secs: best_duration,
        confidence: best_confidence,
        is_derivative: false,
        derivative_reason: String::new(),
    };
    let result = core::acoustid::apply_derivative_cap(raw_match, fp.duration_secs, &file_path);

    Ok(AcoustIdLookupResult {
        mbid: result.mbid,
        matched_title: result.matched_title,
        matched_artist: result.matched_artist,
        matched_duration_secs: result.matched_duration_secs,
        confidence: result.confidence,
        cached: false,
        is_derivative: result.is_derivative,
        derivative_reason: result.derivative_reason,
    })
}

// ─────────────────────────────────────────────────────────────
//  ENRICHMENT — suggestions, apply, audit trail
// ─────────────────────────────────────────────────────────────

#[derive(serde::Serialize)]
struct EnrichmentSuggestionResult {
    suggestions: Vec<core::enrichment::EnrichmentSuggestion>,
}

/// Get cached enrichment suggestions for a track.
#[tauri::command]
fn get_enrichment_suggestions(file_path: String) -> EnrichmentSuggestionResult {
    EnrichmentSuggestionResult {
        suggestions: core::enrichment::load_suggestions(&file_path),
    }
}

/// Apply enrichment: write to file tags + optionally rekordbox DB + Serato DB.
/// Logs every change to the immutable audit trail.
#[tauri::command]
fn apply_enrichment(
    file_path: String,
    fields: HashMap<String, String>,
    targets: core::enrichment::ApplyTargets,
    source_provider: String,
    entitlements: State<'_, EntitlementState>,
) -> Result<core::enrichment::ApplyResult, String> {
    require_plan(&entitlements, "pro")?;

    let mut result = core::enrichment::ApplyResult {
        file_tags_updated: false,
        rekordbox_updated: false,
        serato_updated: false,
        errors: vec![],
    };

    if fields.is_empty() {
        return Ok(result);
    }

    // 1. Write to file tags via lofty (if requested — preserves Serato GEOB data)
    if targets.file_tags {
        let batch = BatchTagEdit {
            file_paths: vec![file_path.clone()],
            title: fields.get("title").cloned(),
            artist: fields.get("artist").cloned(),
            album: fields.get("album").cloned(),
            genre: fields.get("genre").cloned(),
            year: fields.get("year").cloned(),
            bpm: fields.get("bpm").cloned(),
            key: fields.get("key").cloned(),
            comment: fields.get("comment").cloned(),
            label: fields.get("label").cloned(),
            remixer: fields.get("remixer").cloned(),
            rating: None,
        };
        match batch_write_tags_inner(batch) {
            Ok(r) => {
                result.file_tags_updated = r.succeeded > 0;
                result.errors.extend(r.errors);
            }
            Err(e) => result.errors.push(format!("File tags: {}", e)),
        }
    }

    // 2. Publish to rekordbox DB (if requested — bundled sqlcipher, backup-first)
    //    Writes ALL enriched fields including FK-backed ones (genre, key, label,
    //    artist, album, remixer) — mirrors publish_tags_to_rekordbox logic.
    if targets.rekordbox_db {
        let home = std::env::var("HOME").unwrap_or_default();
        let master_db = format!("{}/master.db", rb_dir(&home));
        if std::path::Path::new(&master_db).exists() {
            if let Err(e) = backup_rekordbox(&home) {
                result.errors.push(format!("rb backup: {}", e));
            }
            match open_rb_master_db_readwrite(&master_db) {
                Ok(conn) => {
                    // FK lookup inserts — ensure lookup entries exist before referencing
                    if let Some(v) = fields.get("artist") {
                        if !v.is_empty() { let _ = ensure_rb_lookup_param(&conn, "djmdArtist", "Name", v); }
                    }
                    if let Some(v) = fields.get("album") {
                        if !v.is_empty() { let _ = ensure_rb_lookup_param(&conn, "djmdAlbum", "Name", v); }
                    }
                    if let Some(v) = fields.get("genre") {
                        if !v.is_empty() { let _ = ensure_rb_lookup_param(&conn, "djmdGenre", "Name", v); }
                    }
                    if let Some(v) = fields.get("key") {
                        if !v.is_empty() { let _ = ensure_rb_lookup_param(&conn, "djmdKey", "ScaleName", v); }
                    }
                    if let Some(v) = fields.get("label") {
                        if !v.is_empty() { let _ = ensure_rb_lookup_param(&conn, "djmdLabel", "Name", v); }
                    }
                    if let Some(v) = fields.get("remixer") {
                        if !v.is_empty() { let _ = ensure_rb_lookup_param(&conn, "djmdArtist", "Name", v); }
                    }

                    // Build parameterized UPDATE with dynamic SET clause
                    let mut set_parts: Vec<String> = Vec::new();
                    let mut params: Vec<Box<dyn rusqlite::types::ToSql>> = Vec::new();
                    let mut idx = 1usize;

                    // Direct-value fields
                    if let Some(v) = fields.get("title") {
                        set_parts.push(format!("Title = ?{}", idx));
                        params.push(Box::new(v.clone())); idx += 1;
                    }
                    if let Some(v) = fields.get("bpm") {
                        let bpm_val: f64 = v.parse::<f64>().unwrap_or(0.0) * 100.0;
                        set_parts.push(format!("BPM = ?{}", idx));
                        params.push(Box::new(bpm_val)); idx += 1;
                    }
                    if let Some(v) = fields.get("comment") {
                        set_parts.push(format!("Commnt = ?{}", idx));
                        params.push(Box::new(v.clone())); idx += 1;
                    }
                    if let Some(v) = fields.get("year") {
                        let yr: i64 = v.parse::<i64>().unwrap_or(0);
                        set_parts.push(format!("ReleaseYear = ?{}", idx));
                        params.push(Box::new(yr)); idx += 1;
                    }

                    // FK-backed fields — subquery with parameterized name lookup
                    if let Some(v) = fields.get("artist") {
                        if v.is_empty() { set_parts.push("ArtistID = ''".to_string()); }
                        else {
                            set_parts.push(format!("ArtistID = COALESCE((SELECT ID FROM djmdArtist WHERE Name = ?{} LIMIT 1), ArtistID)", idx));
                            params.push(Box::new(v.clone())); idx += 1;
                        }
                    }
                    if let Some(v) = fields.get("album") {
                        if v.is_empty() { set_parts.push("AlbumID = ''".to_string()); }
                        else {
                            set_parts.push(format!("AlbumID = COALESCE((SELECT ID FROM djmdAlbum WHERE Name = ?{} LIMIT 1), AlbumID)", idx));
                            params.push(Box::new(v.clone())); idx += 1;
                        }
                    }
                    if let Some(v) = fields.get("genre") {
                        if v.is_empty() { set_parts.push("GenreID = ''".to_string()); }
                        else {
                            set_parts.push(format!("GenreID = COALESCE((SELECT ID FROM djmdGenre WHERE Name = ?{} LIMIT 1), GenreID)", idx));
                            params.push(Box::new(v.clone())); idx += 1;
                        }
                    }
                    if let Some(v) = fields.get("key") {
                        if v.is_empty() { set_parts.push("KeyID = ''".to_string()); }
                        else {
                            set_parts.push(format!("KeyID = COALESCE((SELECT ID FROM djmdKey WHERE ScaleName = ?{} LIMIT 1), KeyID)", idx));
                            params.push(Box::new(v.clone())); idx += 1;
                        }
                    }
                    if let Some(v) = fields.get("label") {
                        if v.is_empty() { set_parts.push("LabelID = ''".to_string()); }
                        else {
                            set_parts.push(format!("LabelID = COALESCE((SELECT ID FROM djmdLabel WHERE Name = ?{} LIMIT 1), LabelID)", idx));
                            params.push(Box::new(v.clone())); idx += 1;
                        }
                    }
                    if let Some(v) = fields.get("remixer") {
                        if v.is_empty() { set_parts.push("RemixerID = ''".to_string()); }
                        else {
                            set_parts.push(format!("RemixerID = COALESCE((SELECT ID FROM djmdArtist WHERE Name = ?{} LIMIT 1), RemixerID)", idx));
                            params.push(Box::new(v.clone())); idx += 1;
                        }
                    }

                    if !set_parts.is_empty() {
                        // Bump updated_at
                        set_parts.push(format!("updated_at = ?{}", idx));
                        params.push(Box::new(rb_datetime_now())); idx += 1;

                        let sql = format!(
                            "UPDATE djmdContent SET {} WHERE FolderPath = ?{} COLLATE NOCASE",
                            set_parts.join(", "), idx
                        );
                        params.push(Box::new(file_path.clone()));
                        let param_refs: Vec<&dyn rusqlite::types::ToSql> = params.iter().map(|p| p.as_ref()).collect();
                        match conn.execute(&sql, param_refs.as_slice()) {
                            Ok(_) => result.rekordbox_updated = true,
                            Err(e) => result.errors.push(format!("Rekordbox: {}", e)),
                        }
                    }
                }
                Err(e) => result.errors.push(format!("Rekordbox open: {}", e)),
            }
        }
    }

    // 3. Serato DB update — file tags (step 1) are the primary source for Serato
    // Serato reads tags from the audio file on next library scan, so writing file
    // tags is sufficient. Direct binary otrk rewrite is a follow-up optimization.
    if targets.serato_db {
        // Serato picks up changes from file tags on next scan.
        // If file_tags was also requested, Serato will see the update.
        if targets.file_tags && result.file_tags_updated {
            result.serato_updated = true;
        } else {
            result.errors.push("Serato update requires file tags to be written first".into());
        }
    }

    // 4. Log to immutable audit trail
    for (field, new_value) in &fields {
        core::enrichment::log_applied_enrichment(
            &file_path, field, "", new_value, &source_provider,
        );
    }

    // 5. Clear suggestions (they've been applied)
    core::enrichment::clear_suggestions(&file_path);

    // 6. Clear caches
    clear_rb_cache();
    clear_health_track_cache();

    Ok(result)
}

// check_derivative_signals lives in core::acoustid — used directly by lookup_acoustid via apply_derivative_cap.


/// Rekordbox master.db decryption key — must be provided via env var.
/// Debug builds use the well-known public key; release builds require explicit env var.
#[cfg(debug_assertions)]
pub(crate) const RB_KEY: &str = match option_env!("RB_KEY") {
    Some(s) => s,
    None => "402fd482c38817c35ffa8ffb8c7d93143b749e7d315df7a81732a1ff43608497",
};
#[cfg(not(debug_assertions))]
pub(crate) const RB_KEY: &str = {
    match option_env!("RB_KEY") {
        Some(s) => s,
        None => panic!("RB_KEY env var must be set for release builds"),
    }
};

// detect_rb_cipher_compat removed — SC3/SC4 detection is handled by
// _open_rb_master_db_with_flags() which both read and write paths use.
// All rb write paths now use bundled sqlcipher via open_rb_master_db_readwrite().

#[tauri::command]
fn remove_serato_track_refs(
    paths: Vec<String>,
    crate_ids: Option<Vec<String>>,
    entitlements: State<'_, EntitlementState>,
) -> Result<RemovalResult, String> {
    require_plan(&entitlements, "pro")?;
    remove_serato_track_refs_inner(paths, crate_ids)
}

fn remove_rekordbox_track_refs_inner(paths: Vec<String>) -> Result<RemovalResult, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let mut result = RemovalResult {
        serato_backup_dir: None,
        rekordbox_backup_dir: None,
        cadence_snapshot: None,
        serato_db_removed: 0,
        serato_crates_modified: vec![],
        rekordbox_removed: 0,
        files_trashed: vec![],
        files_trash_failed: vec![],
        errors: vec![],
        cross_ref_warnings: vec![],
    };

    if paths.is_empty() {
        return Ok(result);
    }

    // 1. Backup before any modification
    match backup_rekordbox(&home) {
        Ok(dir) => result.rekordbox_backup_dir = Some(dir),
        Err(e) => return Err(format!("Backup failed — aborting: {}", e)),
    }
    match backup_cadence_snapshot(&home, "remove_rekordbox_track_refs", &paths) {
        Ok(p) => result.cadence_snapshot = Some(p),
        Err(e) => result
            .errors
            .push(format!("Cadence snapshot warning: {}", e)),
    }

    let paths_set: HashSet<String> = paths.iter().map(|p| normalize_path(p)).collect();

    // 2. Remove from networkAnalyze6.db (unencrypted) — transactional
    let analyze_db = format!("{}/networkAnalyze6.db", rb_dir(&home));
    if std::path::Path::new(&analyze_db).exists() {
        if let Ok(conn) = rusqlite::Connection::open(&analyze_db) {
            conn.execute("BEGIN", []).ok();
            let mut any_error = false;
            for p in &paths_set {
                match conn.execute("DELETE FROM manage_tbl WHERE SongFilePath = ?1 COLLATE NOCASE", [p]) {
                    Ok(n) => result.rekordbox_removed += n,
                    Err(e) => {
                        result.errors.push(format!("networkAnalyze6 delete {}: {}", p, e));
                        any_error = true;
                    }
                }
            }
            if any_error {
                conn.execute("ROLLBACK", []).ok();
            } else {
                conn.execute("COMMIT", []).ok();
            }
        }
    }

    // 3. Delete from master.db using bundled sqlcipher with explicit transaction
    let master_db = format!("{}/master.db", rb_dir(&home));
    if std::path::Path::new(&master_db).exists() {
        let mut conn = open_rb_master_db_readwrite(&master_db)
            .map_err(|e| format!("Cannot open master.db for write: {}", e))?;

        core::rb_conn::with_transaction(&mut conn, |tx| {
            for p in &paths_set {
                tx.execute(
                    "DELETE FROM djmdSongPlaylist WHERE ContentID IN (SELECT ID FROM djmdContent WHERE FolderPath = ?1 COLLATE NOCASE)",
                    rusqlite::params![p],
                ).map_err(|e| format!("delete playlist refs for {}: {}", p, e))?;
                tx.execute(
                    "DELETE FROM djmdCue WHERE ContentID IN (SELECT ID FROM djmdContent WHERE FolderPath = ?1 COLLATE NOCASE)",
                    rusqlite::params![p],
                ).map_err(|e| format!("delete cue refs for {}: {}", p, e))?;
                tx.execute(
                    "DELETE FROM djmdContent WHERE FolderPath = ?1 COLLATE NOCASE",
                    rusqlite::params![p],
                ).map_err(|e| format!("delete content {}: {}", p, e))?;
            }
            Ok(())
        }).map_err(|e| format!("Rekordbox track removal failed: {}", e))?;

        clear_rb_cache();
    }

    Ok(result)
}

// ─────────────────────────────────────────────────────────────
//  TRASH AUDIO FILES — move to macOS Trash with safety checks
// ─────────────────────────────────────────────────────────────

#[derive(serde::Deserialize)]
struct TrashRequest {
    paths: Vec<String>,
    source: String,         // "serato" | "rekordbox" | "both"
    also_remove_refs: bool, // whether to also remove DB refs
}

#[derive(serde::Serialize)]
struct CrossRefCheck {
    path: String,
    in_serato: bool,
    in_rekordbox: bool,
}

#[tauri::command]
fn check_cross_references(paths: Vec<String>) -> Vec<CrossRefCheck> {
    let home = std::env::var("HOME").unwrap_or_default();
    let serato_paths = collect_serato_paths(&home);
    let rb_paths = collect_rekordbox_paths(&home);

    paths
        .iter()
        .map(|p| {
            let normalized = normalize_path(p);
            CrossRefCheck {
                path: p.clone(),
                in_serato: serato_paths.contains(&normalized),
                in_rekordbox: rb_paths.contains(&normalized),
            }
        })
        .collect()
}

#[tauri::command]
fn remove_rekordbox_track_refs(paths: Vec<String>, entitlements: State<'_, EntitlementState>) -> Result<RemovalResult, String> {
    require_plan(&entitlements, "pro")?;
    let result = remove_rekordbox_track_refs_inner(paths);
    clear_rb_cache(); // Invalidate cached data after modification
    result
}

#[tauri::command]
fn trash_audio_files(request: TrashRequest, entitlements: State<'_, EntitlementState>) -> Result<RemovalResult, String> {
    if let Err(e) = require_plan(&entitlements, "pro") {
        return Err(e);
    }
    let home = std::env::var("HOME").unwrap_or_default();
    let mut result = RemovalResult {
        serato_backup_dir: None,
        rekordbox_backup_dir: None,
        cadence_snapshot: None,
        serato_db_removed: 0,
        serato_crates_modified: vec![],
        rekordbox_removed: 0,
        files_trashed: vec![],
        files_trash_failed: vec![],
        errors: vec![],
        cross_ref_warnings: vec![],
    };

    if request.paths.is_empty() {
        return Ok(result);
    }

    // Snapshot before any action
    match backup_cadence_snapshot(&home, "trash_audio_files", &request.paths) {
        Ok(p) => result.cadence_snapshot = Some(p),
        Err(e) => result.errors.push(format!("Cadence snapshot: {}", e)),
    }

    // 1. If also_remove_refs, remove DB references first
    if request.also_remove_refs {
        if request.source == "serato" || request.source == "both" {
            match remove_serato_track_refs_inner(request.paths.clone(), None) {
                Ok(sr) => {
                    result.serato_backup_dir = sr.serato_backup_dir;
                    result.serato_db_removed = sr.serato_db_removed;
                    result.serato_crates_modified = sr.serato_crates_modified;
                    result.errors.extend(sr.errors);
                }
                Err(e) => result.errors.push(format!("Serato removal: {}", e)),
            }
        }
        if request.source == "rekordbox" || request.source == "both" {
            match remove_rekordbox_track_refs_inner(request.paths.clone()) {
                Ok(rb) => {
                    result.rekordbox_backup_dir = rb.rekordbox_backup_dir;
                    result.rekordbox_removed = rb.rekordbox_removed;
                    result.errors.extend(rb.errors);
                }
                Err(e) => {
                    result.errors.push(format!("rekordbox removal: {}", e));
                }
            }
        }
    }

    // 2. Safety check: only block trash if refs were NOT requested to be removed
    //    (i.e. user is trashing from one library while track is still in the other).
    //    When also_remove_refs is true, the user explicitly wants everything gone.
    let mut to_trash: Vec<String> = Vec::new();
    if !request.also_remove_refs {
        let serato_paths = collect_serato_paths(&home);
        let rb_paths = collect_rekordbox_paths(&home);
        for p in &request.paths {
            let normalized = normalize_path(p);
            let still_in_serato = serato_paths.contains(&normalized);
            let still_in_rb = rb_paths.contains(&normalized);
            if still_in_serato || still_in_rb {
                let mut refs = vec![];
                if still_in_serato { refs.push("Serato"); }
                if still_in_rb { refs.push("rekordbox"); }
                result.cross_ref_warnings.push(format!(
                    "{} — still referenced by {}",
                    p, refs.join(" and ")
                ));
                continue;
            }
            let real_path = std::fs::canonicalize(p)
                .map(|pb| pb.to_string_lossy().into_owned())
                .ok();
            if let Some(rp) = real_path {
                to_trash.push(rp);
            } else {
                result.errors.push(format!("File not found (already removed?): {}", p));
            }
        }
    } else {
        // User requested full removal — trash all existing files
        // Resolve real paths via canonicalize (fixes lowercase paths on case-insensitive APFS)
        for p in &request.paths {
            let real_path = std::fs::canonicalize(p)
                .map(|pb| pb.to_string_lossy().into_owned())
                .ok();
            if let Some(rp) = real_path {
                to_trash.push(rp);
            } else {
                result.errors.push(format!("File not found (already removed?): {}", p));
            }
        }
    }

    // 3. Batch move to Trash (single operation = single system sound)
    if !to_trash.is_empty() {
        match trash::delete_all(&to_trash) {
            Ok(()) => {
                result.files_trashed = to_trash;
            }
            Err(e) => {
                // Batch failed — fall back to individual deletes
                for p in &to_trash {
                    match trash::delete(p) {
                        Ok(()) => result.files_trashed.push(p.clone()),
                        Err(e2) => {
                            result.files_trash_failed.push(p.clone());
                            result.errors.push(format!("Trash {}: {}", p, e2));
                        }
                    }
                }
                if result.files_trashed.is_empty() {
                    result.errors.push(format!("Batch trash failed: {}", e));
                }
            }
        }
    }

    clear_rb_cache(); // Invalidate after file operations
    Ok(result)
}

// ─────────────────────────────────────────────────────────────
//  BATCH TAG EDITING — write metadata to audio file tags
// ─────────────────────────────────────────────────────────────

#[derive(serde::Deserialize)]
struct BatchTagEdit {
    file_paths: Vec<String>,
    title: Option<String>,
    artist: Option<String>,
    album: Option<String>,
    genre: Option<String>,
    bpm: Option<String>,
    key: Option<String>,
    comment: Option<String>,
    label: Option<String>,
    remixer: Option<String>,
    year: Option<String>,
    rating: Option<u32>,   // 0-5 stars
}

#[derive(serde::Serialize)]
struct BatchTagResult {
    succeeded: usize,
    failed: Vec<String>,
    errors: Vec<String>,
}

#[tauri::command]
fn batch_write_tags(request: BatchTagEdit, entitlements: State<'_, EntitlementState>) -> Result<BatchTagResult, String> {
    require_plan(&entitlements, "pro")?;
    batch_write_tags_inner(request)
}

/// Inner implementation of batch tag writing (no entitlement check).
/// Used by both the Tauri command and the enrichment apply pipeline.
fn batch_write_tags_inner(request: BatchTagEdit) -> Result<BatchTagResult, String> {
    use lofty::prelude::*;
    use lofty::config::WriteOptions;

    let mut result = BatchTagResult {
        succeeded: 0,
        failed: vec![],
        errors: vec![],
    };

    if request.file_paths.is_empty() {
        return Ok(result);
    }

    for lowered_path in &request.file_paths {
        // Validate path is within allowed directories
        if let Err(e) = validate_file_path(lowered_path) {
            result.failed.push(lowered_path.clone());
            result.errors.push(format!("{}: {}", lowered_path, e));
            continue;
        }

        // Resolve the real-case path via canonicalize (our paths are lowercased)
        let real_path = match std::fs::canonicalize(lowered_path) {
            Ok(p) => p,
            Err(e) => {
                result.failed.push(lowered_path.clone());
                result.errors.push(format!("{}: canonicalize failed — {}", lowered_path, e));
                continue;
            }
        };

        let mut tagged_file = match lofty::read_from_path(&real_path) {
            Ok(f) => f,
            Err(e) => {
                result.failed.push(lowered_path.clone());
                result.errors.push(format!("{}: read failed — {}", real_path.display(), e));
                continue;
            }
        };

        // Get the primary tag, or create one if none exists
        let tag = match tagged_file.primary_tag_mut() {
            Some(t) => t,
            None => {
                // Insert a tag type appropriate for the file
                let tag_type = tagged_file.primary_tag_type();
                tagged_file.insert_tag(lofty::tag::Tag::new(tag_type));
                match tagged_file.primary_tag_mut() {
                    Some(t) => t,
                    None => {
                        result.failed.push(lowered_path.clone());
                        result.errors.push(format!("{}: could not create tag", real_path.display()));
                        continue;
                    }
                }
            }
        };

        // Apply only the fields that were provided (Some = set/clear, None = skip)
        if let Some(ref title) = request.title {
            if title.is_empty() {
                tag.remove_key(&lofty::tag::ItemKey::TrackTitle);
            } else {
                tag.set_title(title.clone());
            }
        }

        if let Some(ref artist) = request.artist {
            if artist.is_empty() {
                tag.remove_key(&lofty::tag::ItemKey::TrackArtist);
            } else {
                tag.set_artist(artist.clone());
            }
        }

        if let Some(ref album) = request.album {
            if album.is_empty() {
                tag.remove_key(&lofty::tag::ItemKey::AlbumTitle);
            } else {
                tag.set_album(album.clone());
            }
        }

        if let Some(ref genre) = request.genre {
            if genre.is_empty() {
                tag.remove_key(&lofty::tag::ItemKey::Genre);
            } else {
                tag.set_genre(genre.clone());
            }
        }

        if let Some(ref bpm) = request.bpm {
            if bpm.is_empty() {
                tag.remove_key(&lofty::tag::ItemKey::Bpm);
            } else {
                tag.insert(lofty::tag::TagItem::new(
                    lofty::tag::ItemKey::Bpm,
                    lofty::tag::ItemValue::Text(bpm.clone()),
                ));
            }
        }

        if let Some(ref key) = request.key {
            if key.is_empty() {
                tag.remove_key(&lofty::tag::ItemKey::InitialKey);
            } else {
                tag.insert(lofty::tag::TagItem::new(
                    lofty::tag::ItemKey::InitialKey,
                    lofty::tag::ItemValue::Text(key.clone()),
                ));
            }
        }

        if let Some(ref comment) = request.comment {
            if comment.is_empty() {
                tag.remove_key(&lofty::tag::ItemKey::Comment);
            } else {
                tag.set_comment(comment.clone());
            }
        }

        if let Some(ref label) = request.label {
            if label.is_empty() {
                tag.remove_key(&lofty::tag::ItemKey::Label);
            } else {
                tag.insert(lofty::tag::TagItem::new(
                    lofty::tag::ItemKey::Label,
                    lofty::tag::ItemValue::Text(label.clone()),
                ));
            }
        }

        if let Some(ref remixer) = request.remixer {
            if remixer.is_empty() {
                tag.remove_key(&lofty::tag::ItemKey::Remixer);
            } else {
                tag.insert(lofty::tag::TagItem::new(
                    lofty::tag::ItemKey::Remixer,
                    lofty::tag::ItemValue::Text(remixer.clone()),
                ));
            }
        }

        if let Some(ref year) = request.year {
            if year.is_empty() {
                tag.remove_key(&lofty::tag::ItemKey::Year);
            } else {
                if let Ok(y) = year.parse::<u32>() {
                    tag.set_year(y);
                } else {
                    tag.insert(lofty::tag::TagItem::new(
                        lofty::tag::ItemKey::Year,
                        lofty::tag::ItemValue::Text(year.clone()),
                    ));
                }
            }
        }

        if let Some(rating) = request.rating {
            // Map 0-5 stars to POPM rating byte: 0=0, 1=1, 2=64, 3=128, 4=196, 5=255
            // POPM is binary: null-terminated email + rating byte + 4-byte counter
            if rating == 0 {
                tag.remove_key(&lofty::tag::ItemKey::Popularimeter);
            } else {
                let popm_byte = match rating {
                    1 => 1u8, 2 => 64, 3 => 128, 4 => 196, _ => 255,
                };
                // Build POPM binary: empty email (just null terminator) + rating + 4-byte counter
                let mut popm_data = Vec::new();
                popm_data.push(0u8); // empty email, null terminated
                popm_data.push(popm_byte);
                popm_data.extend_from_slice(&[0u8; 4]); // play counter = 0
                tag.insert(lofty::tag::TagItem::new(
                    lofty::tag::ItemKey::Popularimeter,
                    lofty::tag::ItemValue::Binary(popm_data),
                ));
            }
        }

        // Write changes back to file
        match tagged_file.save_to_path(&real_path, WriteOptions::default()) {
            Ok(()) => result.succeeded += 1,
            Err(e) => {
                result.failed.push(lowered_path.clone());
                result.errors.push(format!("{}: write failed — {}", real_path.display(), e));
            }
        }
    }

    Ok(result)
}

// ─────────────────────────────────────────────────────────────
//  PUBLISH TAGS TO SERATO — update otrk metadata in database V2
// ─────────────────────────────────────────────────────────────

#[derive(serde::Deserialize)]
struct PublishTagsRequest {
    file_paths: Vec<String>,
    title: Option<String>,
    artist: Option<String>,
    album: Option<String>,
    genre: Option<String>,
    bpm: Option<String>,
    key: Option<String>,
    comment: Option<String>,
    label: Option<String>,
    remixer: Option<String>,
    year: Option<String>,
    rating: Option<u32>,
}

#[derive(serde::Serialize)]
struct PublishTagsResult {
    updated: usize,
    not_found: usize,
    errors: Vec<String>,
}

/// Rewrite metadata sub-tags inside otrk blocks for tracks matching given file paths.
/// Serato binary tags: tsng=title, tart=artist, talb=album, tgen=genre,
/// tbpm=bpm, tkey=key, tcmt=comment, tlbl=label, trmx=remixer, ttyr=year
fn rewrite_serato_tags(
    data: &[u8],
    paths_set: &HashSet<String>,
    edits: &PublishTagsRequest,
) -> (Vec<u8>, usize) {
    let mut result = Vec::with_capacity(data.len() + 4096);
    let mut updated = 0usize;

    // Build a map of tag_id -> new UTF-16BE value for each field that was provided
    let mut field_edits: Vec<(&[u8; 4], Vec<u8>)> = Vec::new();
    if let Some(ref v) = edits.title   { field_edits.push((b"tsng", encode_utf16be(v))); }
    if let Some(ref v) = edits.artist  { field_edits.push((b"tart", encode_utf16be(v))); }
    if let Some(ref v) = edits.album   { field_edits.push((b"talb", encode_utf16be(v))); }
    if let Some(ref v) = edits.genre   { field_edits.push((b"tgen", encode_utf16be(v))); }
    if let Some(ref v) = edits.bpm     { field_edits.push((b"tbpm", encode_utf16be(v))); }
    if let Some(ref v) = edits.key     { field_edits.push((b"tkey", encode_utf16be(v))); }
    if let Some(ref v) = edits.comment { field_edits.push((b"tcmt", encode_utf16be(v))); }
    if let Some(ref v) = edits.label   { field_edits.push((b"tlbl", encode_utf16be(v))); }
    if let Some(ref v) = edits.remixer { field_edits.push((b"trmx", encode_utf16be(v))); }
    if let Some(ref v) = edits.year    { field_edits.push((b"ttyr", encode_utf16be(v))); }

    if field_edits.is_empty() {
        return (data.to_vec(), 0);
    }

    // Build a set of tag IDs we want to edit for quick lookup
    let edit_tags: HashSet<[u8; 4]> = field_edits.iter().map(|(t, _)| **t).collect();

    // Find first otrk
    let mut first_otrk = None;
    {
        let mut scan = 0;
        while scan + 8 <= data.len() {
            if &data[scan..scan + 4] == b"otrk" {
                first_otrk = Some(scan);
                break;
            }
            scan += 1;
        }
    }
    let mut i = if let Some(start) = first_otrk {
        result.extend_from_slice(&data[..start]);
        start
    } else {
        return (data.to_vec(), 0);
    };

    while i + 8 <= data.len() {
        if &data[i..i + 4] != b"otrk" {
            result.push(data[i]);
            i += 1;
            continue;
        }

        let block_len =
            u32::from_be_bytes(data[i + 4..i + 8].try_into().unwrap_or([0; 4])) as usize;
        if block_len == 0 { result.extend_from_slice(&data[i..i + 8]); i += 8; continue; }
        let end = (i + 8 + block_len).min(data.len());
        let block_data = &data[i..end];

        // Extract pfil to check if this block is in our target set
        let mut file_path = String::new();
        let mut j = 8usize;
        while j + 8 <= block_data.len() {
            let tag = &block_data[j..j + 4];
            let tlen =
                u32::from_be_bytes(block_data[j + 4..j + 8].try_into().unwrap_or([0; 4])) as usize;
            if tlen == 0 { j += 8; continue; }
            if tag == b"pfil" {
                let val = &block_data[(j + 8)..(j + 8 + tlen).min(block_data.len())];
                let mut fp = decode_utf16be(val);
                if !fp.starts_with('/') {
                    fp.insert(0, '/');
                }
                file_path = fp;
                break;
            }
            j += 8 + tlen;
        }

        let normalized = normalize_path(&file_path);
        if !paths_set.contains(&normalized) {
            // Not a target track — copy as-is
            result.extend_from_slice(block_data);
            i = end;
            continue;
        }

        // This block matches — rebuild with updated sub-tags
        let mut new_block = Vec::with_capacity(block_data.len() + 512);
        new_block.extend_from_slice(b"otrk");
        new_block.extend_from_slice(&[0u8; 4]); // placeholder for length

        let mut tags_replaced: HashSet<[u8; 4]> = HashSet::new();
        let mut sj = 8usize;
        while sj + 8 <= block_data.len() {
            let stag: [u8; 4] = block_data[sj..sj + 4].try_into().unwrap_or([0; 4]);
            let stlen = u32::from_be_bytes(
                block_data[sj + 4..sj + 8].try_into().unwrap_or([0; 4]),
            ) as usize;

            if edit_tags.contains(&stag) {
                // Replace this tag with the new value
                if let Some((_, new_val)) = field_edits.iter().find(|(t, _)| **t == stag) {
                    new_block.extend_from_slice(&stag);
                    new_block.extend_from_slice(&(new_val.len() as u32).to_be_bytes());
                    new_block.extend_from_slice(new_val);
                    tags_replaced.insert(stag);
                }
            } else {
                // Copy as-is
                let tag_end = (sj + 8 + stlen).min(block_data.len());
                new_block.extend_from_slice(&block_data[sj..tag_end]);
            }
            sj += 8 + stlen;
        }

        // Append any edited tags that didn't already exist in the block
        for (tag_id, new_val) in &field_edits {
            if !tags_replaced.contains(*tag_id) {
                new_block.extend_from_slice(*tag_id);
                new_block.extend_from_slice(&(new_val.len() as u32).to_be_bytes());
                new_block.extend_from_slice(new_val);
            }
        }

        // Fix block length
        let content_len = (new_block.len() - 8) as u32;
        new_block[4..8].copy_from_slice(&content_len.to_be_bytes());

        result.extend_from_slice(&new_block);
        updated += 1;
        i = end;
    }

    if i < data.len() {
        result.extend_from_slice(&data[i..]);
    }

    (result, updated)
}

#[tauri::command]
fn publish_tags_to_serato(request: PublishTagsRequest, entitlements: State<'_, EntitlementState>) -> Result<PublishTagsResult, String> {
    require_plan(&entitlements, "pro")?;
    let home = std::env::var("HOME").unwrap_or_default();
    let db_path = format!("{}/database V2", serato_dir(&home));

    if !std::path::Path::new(&db_path).exists() {
        return Err("Serato database not found".to_string());
    }

    // Backup first
    backup_serato(&home).map_err(|e| format!("Backup failed — aborting: {}", e))?;

    let data = std::fs::read(&db_path)
        .map_err(|e| format!("Failed to read Serato database: {}", e))?;

    let paths_set: HashSet<String> = request.file_paths.iter().map(|p| normalize_path(p)).collect();

    let (new_data, updated) = rewrite_serato_tags(&data, &paths_set, &request);

    if updated > 0 {
        let tmp_path = format!("{}.tmp", db_path);
        std::fs::write(&tmp_path, &new_data)
            .and_then(|_| std::fs::rename(&tmp_path, &db_path))
            .map_err(|e| {
                let _ = std::fs::remove_file(&tmp_path);
                format!("Failed to write Serato database: {}", e)
            })?;
    }

    let not_found = paths_set.len().saturating_sub(updated);
    let mut errors: Vec<String> = Vec::new();
    if request.rating.is_some() {
        errors.push("Rating not supported in Serato database".to_string());
    }
    Ok(PublishTagsResult {
        updated,
        not_found,
        errors,
    })
}

// ─────────────────────────────────────────────────────────────
//  PUBLISH TAGS TO REKORDBOX — update djmdContent in master.db
// ─────────────────────────────────────────────────────────────

#[tauri::command]
fn publish_tags_to_rekordbox(request: PublishTagsRequest, entitlements: State<'_, EntitlementState>) -> Result<PublishTagsResult, String> {
    require_plan(&entitlements, "pro")?;
    let home = std::env::var("HOME").unwrap_or_default();
    let master_db = format!("{}/master.db", rb_dir(&home));

    if !std::path::Path::new(&master_db).exists() {
        return Err("Rekordbox master.db not found".to_string());
    }

    // Backup first
    backup_rekordbox(&home).map_err(|e| format!("Backup failed — aborting: {}", e))?;

    let paths_set: HashSet<String> = request.file_paths.iter().map(|p| normalize_path(p)).collect();
    let errors: Vec<String> = Vec::new();
    let now = rb_datetime_now();

    let conn = open_rb_master_db_readwrite(&master_db)
        .map_err(|e| format!("Cannot open master.db for write: {}", e))?;

    conn.execute("BEGIN", []).map_err(|e| format!("begin: {}", e))?;

    // FK lookup inserts — ensure lookup entries exist before referencing them.
    // Uses INSERT...SELECT clone pattern that Rekordbox accepts.
    // FK lookup inserts (ensure lookup entries exist before referencing)
    if let Some(ref v) = request.artist {
        if !v.is_empty() { ensure_rb_lookup_param(&conn, "djmdArtist", "Name", v)?; }
    }
    if let Some(ref v) = request.album {
        if !v.is_empty() { ensure_rb_lookup_param(&conn, "djmdAlbum", "Name", v)?; }
    }
    if let Some(ref v) = request.genre {
        if !v.is_empty() { ensure_rb_lookup_param(&conn, "djmdGenre", "Name", v)?; }
    }
    if let Some(ref v) = request.key {
        if !v.is_empty() { ensure_rb_lookup_param(&conn, "djmdKey", "ScaleName", v)?; }
    }
    if let Some(ref v) = request.label {
        if !v.is_empty() { ensure_rb_lookup_param(&conn, "djmdLabel", "Name", v)?; }
    }
    if let Some(ref v) = request.remixer {
        if !v.is_empty() { ensure_rb_lookup_param(&conn, "djmdArtist", "Name", v)?; }
    }

    // Build parameterized UPDATE for each path
    let mut updated_count = 0usize;
    for p in &paths_set {
        let mut set_parts: Vec<String> = Vec::new();
        let mut params: Vec<Box<dyn rusqlite::types::ToSql>> = Vec::new();
        let mut idx = 1usize;

        if let Some(ref v) = request.title {
            set_parts.push(format!("Title = ?{}", idx));
            params.push(Box::new(v.clone())); idx += 1;
        }
        if let Some(ref v) = request.bpm {
            let bpm_val: f64 = v.parse::<f64>().unwrap_or(0.0) * 100.0;
            set_parts.push(format!("BPM = ?{}", idx));
            params.push(Box::new(bpm_val)); idx += 1;
        }
        if let Some(ref v) = request.comment {
            set_parts.push(format!("Commnt = ?{}", idx));
            params.push(Box::new(v.clone())); idx += 1;
        }
        if let Some(ref v) = request.year {
            let yr: i64 = v.parse::<i64>().unwrap_or(0);
            set_parts.push(format!("ReleaseYear = ?{}", idx));
            params.push(Box::new(yr)); idx += 1;
        }
        if let Some(rating) = request.rating {
            set_parts.push(format!("Rating = ?{}", idx));
            params.push(Box::new(rating as i64)); idx += 1;
        }

        // FK fields — subquery with parameterized name lookup
        if let Some(ref v) = request.artist {
            if v.is_empty() { set_parts.push("ArtistID = ''".to_string()); }
            else {
                set_parts.push(format!("ArtistID = COALESCE((SELECT ID FROM djmdArtist WHERE Name = ?{} LIMIT 1), ArtistID)", idx));
                params.push(Box::new(v.clone())); idx += 1;
            }
        }
        if let Some(ref v) = request.album {
            if v.is_empty() { set_parts.push("AlbumID = ''".to_string()); }
            else {
                set_parts.push(format!("AlbumID = COALESCE((SELECT ID FROM djmdAlbum WHERE Name = ?{} LIMIT 1), AlbumID)", idx));
                params.push(Box::new(v.clone())); idx += 1;
            }
        }
        if let Some(ref v) = request.genre {
            if v.is_empty() { set_parts.push("GenreID = ''".to_string()); }
            else {
                set_parts.push(format!("GenreID = COALESCE((SELECT ID FROM djmdGenre WHERE Name = ?{} LIMIT 1), GenreID)", idx));
                params.push(Box::new(v.clone())); idx += 1;
            }
        }
        if let Some(ref v) = request.key {
            if v.is_empty() { set_parts.push("KeyID = ''".to_string()); }
            else {
                set_parts.push(format!("KeyID = COALESCE((SELECT ID FROM djmdKey WHERE ScaleName = ?{} LIMIT 1), KeyID)", idx));
                params.push(Box::new(v.clone())); idx += 1;
            }
        }
        if let Some(ref v) = request.label {
            if v.is_empty() { set_parts.push("LabelID = ''".to_string()); }
            else {
                set_parts.push(format!("LabelID = COALESCE((SELECT ID FROM djmdLabel WHERE Name = ?{} LIMIT 1), LabelID)", idx));
                params.push(Box::new(v.clone())); idx += 1;
            }
        }
        if let Some(ref v) = request.remixer {
            if v.is_empty() { set_parts.push("RemixerID = ''".to_string()); }
            else {
                set_parts.push(format!("RemixerID = COALESCE((SELECT ID FROM djmdArtist WHERE Name = ?{} LIMIT 1), RemixerID)", idx));
                params.push(Box::new(v.clone())); idx += 1;
            }
        }

        if set_parts.is_empty() { continue; }

        // Always bump updated_at
        set_parts.push(format!("updated_at = ?{}", idx));
        params.push(Box::new(now.clone())); idx += 1;

        let sql = format!(
            "UPDATE djmdContent SET {} WHERE FolderPath = ?{} COLLATE NOCASE",
            set_parts.join(", "), idx
        );
        params.push(Box::new(p.clone()));
        let param_refs: Vec<&dyn rusqlite::types::ToSql> = params.iter().map(|b| b.as_ref()).collect();
        match conn.execute(&sql, param_refs.as_slice()) {
            Ok(n) => updated_count += n,
            Err(e) => {
                conn.execute("ROLLBACK", []).ok();
                return Err(format!("Rekordbox publish failed: {}", e));
            }
        }
    }

    conn.execute("COMMIT", []).map_err(|e| format!("commit: {}", e))?;

    let updated = updated_count.min(paths_set.len())
        .min(paths_set.len());

    clear_rb_cache();

    let not_found = paths_set.len().saturating_sub(updated);
    Ok(PublishTagsResult {
        updated,
        not_found,
        errors,
    })
}

/// Generate a Rekordbox-compatible datetime string (e.g. "2025-07-03 18:04:32.951 +00:00")
fn rb_datetime_now() -> String {
    chrono::Utc::now().format("%Y-%m-%d %H:%M:%S%.3f +00:00").to_string()
}

/// Generate a v4-style UUID string for Rekordbox lookup records
fn rb_generate_uuid() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::time::{SystemTime, UNIX_EPOCH};
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let seq = COUNTER.fetch_add(1, Ordering::Relaxed) as u128;
    let ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
    let nanos = ts.as_nanos();
    let pid = std::process::id() as u128;
    // Mix timestamp + pid + counter to create pseudo-random bytes
    let a = ((nanos ^ (pid << 16) ^ (seq << 8)) & 0xFFFF_FFFF) as u32;
    let b = ((nanos >> 32) ^ pid ^ seq) as u16;
    let c = (((nanos >> 48) & 0x0FFF) | 0x4000) as u16; // version 4
    let d = (((nanos >> 60) & 0x3FFF) | 0x8000) as u16; // variant 1
    let e = ((nanos.wrapping_mul(6364136223846793005).wrapping_add(seq)) & 0xFFFF_FFFF_FFFF) as u64;
    format!("{:08x}-{:04x}-{:04x}-{:04x}-{:012x}", a, b, c, d, e)
}

/// Simple UUID-like ID generator for Rekordbox records
fn uuid_v4_simple() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::time::{SystemTime, UNIX_EPOCH};
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let seq = COUNTER.fetch_add(1, Ordering::Relaxed) as u128;
    let ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
    let nanos = ts.as_nanos();
    // RB IDs appear to be numeric strings, so generate a large-ish numeric ID
    // based on timestamp + counter + pid to avoid collisions
    let pid = std::process::id() as u128;
    format!("{}", (nanos % 1_000_000_000_000) * 1000 + pid % 1000 + seq)
}

// ─────────────────────────────────────────────────────────────
//  FILE CONSOLIDATION — preview + execute
// ─────────────────────────────────────────────────────────────

#[derive(serde::Serialize, Clone)]
struct ConsolidationMoveItem {
    track_id: usize,
    title: String,
    artist: String,
    current_path: String,
    dest_path: String,
    artist_folder: String,
    flagged_no_artist: bool,
    filename: String,
    current_location: String,
    has_conflict: bool,
    source: String,
}

#[derive(serde::Serialize, Clone)]
struct ConsolidationPreview {
    moves: Vec<ConsolidationMoveItem>,
    total: usize,
    flagged_count: usize,
    conflict_count: usize,
    already_organized: usize,
    missing: usize,
    dest_root: String,
    source: String,
    #[serde(skip)]
    cached_at: std::time::Instant,
}

/// Summary-only version (no moves array) to avoid serializing 20K+ items over IPC
#[derive(serde::Serialize)]
struct ConsolidationPreviewSummary {
    total: usize,
    flagged_count: usize,
    conflict_count: usize,
    already_organized: usize,
    missing: usize,
    dest_root: String,
    source: String,
}

/// Paginated slice of preview moves
#[derive(serde::Serialize)]
struct ConsolidationPreviewPage {
    rows: Vec<ConsolidationMoveItem>,
    total: usize,
    offset: usize,
}

static CONSOLIDATION_CACHE: std::sync::Mutex<Option<ConsolidationPreview>> = std::sync::Mutex::new(None);

#[derive(serde::Serialize)]
struct ConsolidationResult {
    moved: usize,
    skipped: usize,
    errors: Vec<ConsolidationError>,
    flagged_no_artist: usize,
    rekordbox_updated: usize,
    serato_updated: usize,
    backup_path: Option<String>,
}

#[derive(serde::Serialize)]
struct ConsolidationError {
    path: Option<String>,
    source: Option<String>,
    error: String,
}

/// Sanitize a string for use in file/folder names
// sanitize_filename and location_label have been extracted to core::utils module.

#[tauri::command]
async fn consolidation_preview(source: String, entitlements: State<'_, EntitlementState>) -> Result<ConsolidationPreviewSummary, String> {
    require_plan(&entitlements, "max")?;
    let preview = tokio::task::spawn_blocking(move || consolidation_preview_sync(source))
        .await
        .map_err(|e| format!("Preview task panicked: {}", e))??;

    let summary = ConsolidationPreviewSummary {
        total: preview.total,
        flagged_count: preview.flagged_count,
        conflict_count: preview.conflict_count,
        already_organized: preview.already_organized,
        missing: preview.missing,
        dest_root: preview.dest_root.clone(),
        source: preview.source.clone(),
    };

    // Cache full preview for page requests and execute
    let mut cache = CONSOLIDATION_CACHE.lock().unwrap_or_else(|e| e.into_inner());
    *cache = Some(preview);

    Ok(summary)
}

#[tauri::command]
fn consolidation_preview_page(offset: usize, limit: usize) -> Result<ConsolidationPreviewPage, String> {
    let cache = CONSOLIDATION_CACHE.lock().unwrap_or_else(|e| e.into_inner());
    let preview = cache.as_ref().ok_or("No preview cached — run consolidation_preview first")?;
    let end = (offset + limit).min(preview.moves.len());
    let rows = if offset < preview.moves.len() {
        preview.moves[offset..end].to_vec()
    } else {
        vec![]
    };
    Ok(ConsolidationPreviewPage {
        rows,
        total: preview.moves.len(),
        offset,
    })
}

fn consolidation_preview_sync(source: String) -> Result<ConsolidationPreview, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let dest_root = format!("{}/Music/Cadence/Organized", home);

    // Collect tracks from the chosen source
    struct TrackInfo {
        title: String,
        artist: String,
        file_path: String,
    }
    let mut all_tracks: Vec<TrackInfo> = Vec::new();

    if source == "rekordbox" {
        if let Some(data) = get_rekordbox_data(&home) {
            for t in data.tracks {
                if !t.file_path.is_empty() {
                    all_tracks.push(TrackInfo {
                        title: t.name,
                        artist: t.artist,
                        file_path: t.file_path,
                    });
                }
            }
        }
    } else {
        // Serato
        let db_path = format!("{}/database V2", serato_dir(&home));
        let track_map = parse_serato_main_db(&db_path);
        for (fp, t) in track_map {
            all_tracks.push(TrackInfo {
                title: t.title,
                artist: t.artist,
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
        // Skip tracks already in the organized folder
        if t.file_path.starts_with(&dest_root) {
            already_organized += 1;
            continue;
        }

        // Check if source file exists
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

        // Get the original filename
        let filename = std::path::Path::new(&t.file_path)
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("track")
            .to_string();

        let dest_path = format!("{}/{}/{}", dest_root, artist_folder, filename);

        // Check for conflict (dest already exists OR duplicate dest in this batch)
        let has_conflict = std::path::Path::new(&dest_path).exists() || dest_set.contains(&dest_path);
        if has_conflict {
            conflict_count += 1;
        }
        dest_set.insert(dest_path.clone());

        let current_location = location_label(&t.file_path);

        moves.push(ConsolidationMoveItem {
            track_id: idx,
            title: if t.title.is_empty() {
                filename.clone()
            } else {
                t.title.clone()
            },
            artist: if no_artist {
                "Unknown Artist".to_string()
            } else {
                t.artist.clone()
            },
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

#[derive(serde::Deserialize)]
struct ConsolidationExecuteRequest {
    source: String,
    conflict_resolutions: HashMap<String, String>, // track_id → "skip"|"overwrite"|"rename"
}

#[tauri::command]
async fn consolidation_execute(app: tauri::AppHandle, request: ConsolidationExecuteRequest, entitlements: State<'_, EntitlementState>) -> Result<ConsolidationResult, String> {
    require_plan(&entitlements, "max")?;
    let home = std::env::var("HOME").unwrap_or_default();
    let dest_root = format!("{}/Music/Cadence/Organized", home);

    let mut result = ConsolidationResult {
        moved: 0,
        skipped: 0,
        errors: vec![],
        flagged_no_artist: 0,
        rekordbox_updated: 0,
        serato_updated: 0,
        backup_path: None,
    };

    // 1. Get the cached preview (already computed by consolidation_preview)
    let preview = {
        let cache = CONSOLIDATION_CACHE.lock().unwrap_or_else(|e| e.into_inner());
        cache.clone().ok_or("No preview cached — run consolidation_preview first")?
    };

    // Reject stale previews (>10 minutes old) to avoid acting on outdated data
    if preview.cached_at.elapsed() > std::time::Duration::from_secs(600) {
        return Err("Preview is stale (>10 min old). Please re-run consolidation_preview.".to_string());
    }

    if preview.moves.is_empty() {
        return Ok(result);
    }

    // 2. Backup before any modifications
    let affected_paths: Vec<String> = preview.moves.iter().map(|m| m.current_path.clone()).collect();
    match backup_cadence_snapshot(&home, "file_consolidation", &affected_paths) {
        Ok(p) => result.backup_path = Some(p),
        Err(e) => result.errors.push(ConsolidationError {
            path: None,
            source: None,
            error: format!("Snapshot warning: {}", e),
        }),
    }

    if request.source == "serato" {
        let _ = backup_serato(&home);
    }

    // 3. Move files
    // old_path → new_path mapping for DB updates
    let mut path_map: Vec<(String, String)> = Vec::new();
    let total_moves = preview.moves.len();
    let emit_throttle = (total_moves / 50).max(1);

    for (idx, m) in preview.moves.iter().enumerate() {
        if idx % emit_throttle == 0 || idx == total_moves - 1 {
            let pct = if total_moves > 0 { (idx as f32 / total_moves as f32) * 90.0 + 5.0 } else { 50.0 };
            let _ = app.emit("organize-progress", ScanProgress {
                phase: format!("Moving file {} of {}", idx + 1, total_moves),
                progress: pct,
            });
        }
        let track_key = m.track_id.to_string();

        // Handle conflicts
        let final_dest = if m.has_conflict {
            let resolution = request
                .conflict_resolutions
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
                    // "rename" — add (2), (3), etc.
                    let p = std::path::Path::new(&m.dest_path);
                    let stem = p
                        .file_stem()
                        .and_then(|s| s.to_str())
                        .unwrap_or("track");
                    let ext = p
                        .extension()
                        .and_then(|e| e.to_str())
                        .unwrap_or("");
                    let parent = p.parent().unwrap_or(std::path::Path::new(&dest_root));
                    let mut n = 2u32;
                    let mut candidate = format!(
                        "{}/{} ({}).{}",
                        parent.display(),
                        stem,
                        n,
                        ext
                    );
                    while std::path::Path::new(&candidate).exists() && n < 10000 {
                        n += 1;
                        candidate = format!(
                            "{}/{} ({}).{}",
                            parent.display(),
                            stem,
                            n,
                            ext
                        );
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

        // Validate source and destination paths before any file operations
        if let Err(e) = validate_file_path(&m.current_path) {
            result.errors.push(ConsolidationError {
                path: Some(m.current_path.clone()),
                source: None,
                error: format!("Source path rejected: {}", e),
            });
            continue;
        }
        let dest_root_slash = if dest_root.ends_with('/') { dest_root.clone() } else { format!("{}/", dest_root) };
        if !final_dest.starts_with(&dest_root_slash) {
            result.errors.push(ConsolidationError {
                path: Some(m.current_path.clone()),
                source: None,
                error: format!("Destination outside organized folder: {}", final_dest),
            });
            continue;
        }

        // Ensure destination directory exists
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

        // Move (rename) the file — try rename first, fall back to copy+delete
        let move_ok = if std::fs::rename(&m.current_path, &final_dest).is_ok() {
            true
        } else {
            // Cross-device: copy then remove original
            match std::fs::copy(&m.current_path, &final_dest) {
                Ok(bytes_copied) => {
                    // Verify copy integrity before deleting original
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
    }

    // 4. Update Serato paths if source is serato
    let _ = app.emit("organize-progress", ScanProgress {
        phase: "Updating library database…".to_string(),
        progress: 95.0,
    });
    if request.source == "serato" && !path_map.is_empty() {
        result.serato_updated = update_serato_paths(&home, &path_map);
    }

    // 5. Update Rekordbox paths directly in master.db via bundled sqlcipher
    if request.source == "rekordbox" && !path_map.is_empty() {
        let master_db = format!("{}/master.db", rb_dir(&home));
        if std::path::Path::new(&master_db).exists() {
            if let Err(e) = backup_rekordbox(&home) {
                result.errors.push(ConsolidationError {
                    path: None, source: Some("rekordbox".into()),
                    error: format!("Backup failed — skipping rb path update: {}", e),
                });
            } else {
                match open_rb_master_db_readwrite(&master_db) {
                    Ok(mut conn) => {
                        match core::rb_conn::with_transaction(&mut conn, |tx| {
                            for (old_path, new_path) in &path_map {
                                tx.execute(
                                    "UPDATE djmdContent SET FolderPath = ?1 WHERE FolderPath = ?2 COLLATE NOCASE",
                                    rusqlite::params![new_path, old_path],
                                ).map_err(|e| format!("path update {}: {}", old_path, e))?;
                            }
                            Ok(())
                        }) {
                            Ok(()) => {
                                result.rekordbox_updated = path_map.len();
                            }
                            Err(e) => {
                                result.errors.push(ConsolidationError {
                                    path: None, source: Some("rekordbox".into()),
                                    error: format!("path update failed: {}", e),
                                });
                            }
                        }
                    }
                    Err(e) => {
                        result.errors.push(ConsolidationError {
                            path: None, source: Some("rekordbox".into()),
                            error: format!("Cannot open master.db: {}", e),
                        });
                    }
                }
            }
        }
    }

    clear_rb_cache(); // Invalidate after consolidation
    Ok(result)
}

/// Update Serato database V2 and crate files: replace old paths with new paths.
fn update_serato_paths(home: &str, path_map: &[(String, String)]) -> usize {
    let mut updated = 0usize;

    // Build lookup: old_normalized → new_path
    let old_to_new: HashMap<String, String> = path_map
        .iter()
        .map(|(old, new)| (old.replace('\\', "/"), new.clone()))
        .collect();

    // Update database V2
    let db_path = format!("{}/database V2", serato_dir(&home));
    if std::path::Path::new(&db_path).exists() {
        if let Ok(data) = std::fs::read(&db_path) {
            let new_data = rewrite_serato_paths(&data, &old_to_new, b"pfil");
            if new_data.1 > 0 {
                let tmp_path = format!("{}.tmp", db_path);
                if std::fs::write(&tmp_path, &new_data.0)
                    .and_then(|_| std::fs::rename(&tmp_path, &db_path))
                    .is_ok()
                {
                    updated += new_data.1;
                } else {
                    let _ = std::fs::remove_file(&tmp_path);
                    eprintln!("Failed to write Serato database V2");
                }
            }
        }
    }

    // Update Subcrates
    let subcrates_dir = format!("{}/Subcrates", serato_dir(&home));
    if std::path::Path::new(&subcrates_dir).exists() {
        if let Ok(entries) = std::fs::read_dir(&subcrates_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.extension().and_then(|e| e.to_str()) != Some("crate") {
                    continue;
                }
                if let Ok(data) = std::fs::read(&path) {
                    let new_data = rewrite_serato_paths(&data, &old_to_new, b"ptrk");
                    if new_data.1 > 0 {
                        let tmp_path = path.with_extension("crate.tmp");
                        if std::fs::write(&tmp_path, &new_data.0)
                            .and_then(|_| std::fs::rename(&tmp_path, &path))
                            .is_err()
                        {
                            let _ = std::fs::remove_file(&tmp_path);
                            eprintln!("Failed to write crate {}", path.display());
                        }
                    }
                }
            }
        }
    }

    updated
}

/// Rewrite paths inside otrk blocks: scan for path_tag, if the decoded path is in
/// old_to_new map, re-encode the new path in place.
fn rewrite_serato_paths(
    data: &[u8],
    old_to_new: &HashMap<String, String>,
    path_tag: &[u8],
) -> (Vec<u8>, usize) {
    let mut result = Vec::with_capacity(data.len() + 1024);
    let mut rewritten = 0usize;

    // Find first otrk
    let mut first_otrk = None;
    {
        let mut scan = 0;
        while scan + 8 <= data.len() {
            if &data[scan..scan + 4] == b"otrk" {
                first_otrk = Some(scan);
                break;
            }
            scan += 1;
        }
    }
    let mut i = if let Some(start) = first_otrk {
        result.extend_from_slice(&data[..start]);
        start
    } else {
        return (data.to_vec(), 0);
    };

    while i + 8 <= data.len() {
        if &data[i..i + 4] != b"otrk" {
            result.push(data[i]);
            i += 1;
            continue;
        }

        let block_len =
            u32::from_be_bytes(data[i + 4..i + 8].try_into().unwrap_or([0; 4])) as usize;
        if block_len == 0 { result.extend_from_slice(&data[i..i + 8]); i += 8; continue; }
        let end = (i + 8 + block_len).min(data.len());
        let block_data = &data[i..end];

        // Find the path in this block
        let mut file_path = String::new();
        let mut path_offset: Option<usize> = None;
        let mut j = 8usize;
        while j + 8 <= block_data.len() {
            let tag = &block_data[j..j + 4];
            let tlen =
                u32::from_be_bytes(block_data[j + 4..j + 8].try_into().unwrap_or([0; 4])) as usize;
            if tlen == 0 { j += 8; continue; }
            if tag == path_tag {
                let val = &block_data[(j + 8)..(j + 8 + tlen).min(block_data.len())];
                let mut fp = decode_utf16be(val);
                if !fp.starts_with('/') {
                    fp.insert(0, '/');
                }
                file_path = fp;
                path_offset = Some(j);
                break;
            }
            j += 8 + tlen;
        }

        let normalized = file_path.replace('\\', "/");
        if let Some(new_path) = old_to_new.get(&normalized) {
            if let Some(off) = path_offset {
                // Rebuild block with new path
                let new_path_for_serato = if new_path.starts_with('/') {
                    &new_path[1..]
                } else {
                    new_path
                };
                let new_encoded = encode_utf16be(new_path_for_serato);
                let new_tlen = new_encoded.len();

                // otrk header (tag + len placeholder)
                let mut new_block = Vec::with_capacity(block_data.len() + 256);
                new_block.extend_from_slice(b"otrk");
                new_block.extend_from_slice(&[0u8; 4]); // placeholder

                // Copy sub-tags, replacing the path tag
                let mut sj = 8usize;
                while sj + 8 <= block_data.len() {
                    let _stag = &block_data[sj..sj + 4];
                    let stlen = u32::from_be_bytes(
                        block_data[sj + 4..sj + 8].try_into().unwrap_or([0; 4]),
                    ) as usize;

                    if sj == off {
                        // Replace this tag with new path
                        new_block.extend_from_slice(path_tag);
                        new_block.extend_from_slice(&(new_tlen as u32).to_be_bytes());
                        new_block.extend_from_slice(&new_encoded);
                    } else {
                        // Copy as-is
                        let tag_end = (sj + 8 + stlen).min(block_data.len());
                        new_block.extend_from_slice(&block_data[sj..tag_end]);
                    }
                    sj += 8 + stlen;
                }

                // Fix otrk block length
                let content_len = (new_block.len() - 8) as u32;
                new_block[4..8].copy_from_slice(&content_len.to_be_bytes());

                result.extend_from_slice(&new_block);
                rewritten += 1;
            } else {
                result.extend_from_slice(block_data);
            }
        } else {
            result.extend_from_slice(block_data);
        }
        i = end;
    }

    if i < data.len() {
        result.extend_from_slice(&data[i..]);
    }

    (result, rewritten)
}

// generate_updated_rekordbox_xml removed — Alpha 0.8.0 uses master.db directly,
// path updates go through bundled sqlcipher to the encrypted DB.

// ensure_rb_lookup removed — replaced by ensure_rb_lookup_param (parameterized queries).

/// Parameterized FK lookup insert — ensures a lookup entry exists in the given table.
/// Uses INSERT...SELECT clone pattern that Rekordbox accepts.
/// `name_col` is the column to match (e.g., "Name" for djmdArtist, "ScaleName" for djmdKey).
fn ensure_rb_lookup_param(conn: &rusqlite::Connection, table: &str, name_col: &str, name: &str) -> Result<(), String> {
    if name.is_empty() { return Ok(()); }
    let id = uuid_v4_simple();
    let u = rb_generate_uuid();
    // Check if already exists (parameterized)
    let exists: bool = conn.query_row(
        &format!("SELECT COUNT(*) FROM {} WHERE {} = ?1", table, name_col),
        rusqlite::params![name],
        |row| row.get::<_, i64>(0),
    ).unwrap_or(0) > 0;
    if exists { return Ok(()); }
    // Clone from existing row to inherit rb_data_status/usn/etc fields
    let sql = format!(
        "INSERT INTO {} (ID, {}, UUID, rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, created_at, updated_at) \
         SELECT ?1, ?2, ?3, rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, created_at, updated_at \
         FROM {} LIMIT 1",
        table, name_col, table
    );
    conn.execute(&sql, rusqlite::params![id, name, u])
        .map_err(|e| format!("FK lookup insert into {}: {}", table, e))?;
    Ok(())
}

// ═══════════════════════════════════════════════════════════
//  CROSS-LIBRARY SYNC — Compare and sync tracks/playlists between Rekordbox and Serato
// ═══════════════════════════════════════════════════════════

#[derive(serde::Serialize, Clone)]
struct SyncTrackPreview {
    file_path: String,
    title: String,
    artist: String,
    bpm: String,
    key: String,
    genre: String,
    source: String,        // "rekordbox" or "serato"
    playlists: Vec<String>, // playlist names this track belongs to
    file_exists: bool,     // whether the audio file exists on disk
}

#[derive(serde::Serialize, Clone)]
struct PlaylistSyncPreview {
    source_name: String,
    source_platform: String,  // "rekordbox" or "serato"
    target_match: Option<String>, // matched name in target, or None (will create)
    track_count: usize,
    missing_in_target: usize, // tracks in this playlist missing from target library
}

#[derive(serde::Serialize)]
struct SyncPreview {
    to_add_to_rekordbox: Vec<SyncTrackPreview>,  // tracks in Serato but not RB
    to_add_to_serato: Vec<SyncTrackPreview>,     // tracks in RB but not Serato
    already_synced: usize,
    playlist_diffs: Vec<PlaylistSyncPreview>,
}

#[tauri::command]
fn cross_library_sync_preview(entitlements: State<'_, EntitlementState>) -> Result<SyncPreview, String> {
    require_plan(&entitlements, "pro")?;
    cross_library_sync_preview_inner()
}

fn cross_library_sync_preview_inner() -> Result<SyncPreview, String> {
    let home = std::env::var("HOME").unwrap_or_default();

    // 1. Load all tracks from both libraries
    let rb_data = get_rekordbox_data(&home);
    let serato_db_path = format!("{}/database V2", serato_dir(&home));
    let serato_tracks = parse_serato_main_db(&serato_db_path);

    // 2. Build normalized path → track lookup for each library
    let mut rb_by_path: HashMap<String, &RbXmlTrack> = HashMap::new();
    let mut rb_path_to_original: HashMap<String, String> = HashMap::new();
    if let Some(ref data) = rb_data {
        for t in &data.tracks {
            let norm = normalize_path(&t.file_path);
            if !norm.is_empty() {
                rb_by_path.insert(norm.clone(), t);
                rb_path_to_original.insert(norm, t.file_path.clone());
            }
        }
    }

    let mut sr_by_path: HashMap<String, &TopTrack> = HashMap::new();
    let mut sr_path_to_original: HashMap<String, String> = HashMap::new();
    for t in serato_tracks.values() {
        let norm = normalize_path(&t.file_path);
        if !norm.is_empty() {
            sr_by_path.insert(norm.clone(), t);
            sr_path_to_original.insert(norm, t.file_path.clone());
        }
    }

    // 3. Compute set differences
    let rb_paths: HashSet<String> = rb_by_path.keys().cloned().collect();
    let sr_paths: HashSet<String> = sr_by_path.keys().cloned().collect();

    let only_in_rb: Vec<&str> = rb_paths.difference(&sr_paths).map(|s| s.as_str()).collect();
    let only_in_sr: Vec<&str> = sr_paths.difference(&rb_paths).map(|s| s.as_str()).collect();
    let already_synced = rb_paths.intersection(&sr_paths).count();

    // 4. Build playlist membership maps for context
    // RB: playlist_name → set of normalized paths
    let mut rb_playlist_members: HashMap<String, Vec<String>> = HashMap::new();
    if let Some(ref data) = rb_data {
        for node in &data.playlists {
            if node.node_type == 1 && !node.track_keys.is_empty() {
                let paths: Vec<String> = node.track_keys.iter()
                    .map(|k| normalize_path(k))
                    .filter(|p| !p.is_empty())
                    .collect();
                if !paths.is_empty() {
                    rb_playlist_members.insert(node.name.clone(), paths);
                }
            }
        }
    }

    // Serato: crate_name → set of normalized paths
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
                let paths: Vec<String> = tracks.iter().map(|p| normalize_path(p)).filter(|p| !p.is_empty()).collect();
                if !paths.is_empty() {
                    sr_playlist_members.insert(crate_name, paths);
                }
            }
        }
    }

    // 5. Build track previews for tracks only in RB (to add to Serato)
    let to_add_to_serato: Vec<SyncTrackPreview> = only_in_rb.iter().filter_map(|norm| {
        let t = rb_by_path.get(*norm)?;
        let orig = rb_path_to_original.get(*norm).cloned().unwrap_or_default();
        let file_exists = std::path::Path::new(&orig).exists();
        // Find which RB playlists contain this track
        let playlists: Vec<String> = rb_playlist_members.iter()
            .filter(|(_, paths)| paths.iter().any(|p| p == *norm))
            .map(|(name, _)| name.clone())
            .collect();
        Some(SyncTrackPreview {
            file_path: orig,
            title: t.name.clone(),
            artist: t.artist.clone(),
            bpm: t.bpm.clone(),
            key: t.tonality.clone(),
            genre: t.genre.clone(),
            source: "rekordbox".into(),
            playlists,
            file_exists,
        })
    }).collect();

    // 6. Build track previews for tracks only in Serato (to add to RB)
    let to_add_to_rekordbox: Vec<SyncTrackPreview> = only_in_sr.iter().filter_map(|norm| {
        let t = sr_by_path.get(*norm)?;
        let orig = sr_path_to_original.get(*norm).cloned().unwrap_or_default();
        let file_exists = std::path::Path::new(&orig).exists();
        let playlists: Vec<String> = sr_playlist_members.iter()
            .filter(|(_, paths)| paths.iter().any(|p| p == *norm))
            .map(|(name, _)| name.clone())
            .collect();
        Some(SyncTrackPreview {
            file_path: orig,
            title: t.title.clone(),
            artist: t.artist.clone(),
            bpm: t.bpm.clone(),
            key: t.key.clone(),
            genre: t.genre.clone(),
            source: "serato".into(),
            playlists,
            file_exists,
        })
    }).collect();

    // 7. Build playlist diff previews
    let mut playlist_diffs: Vec<PlaylistSyncPreview> = Vec::new();

    // RB playlists: check if matching Serato crate exists
    for (name, members) in &rb_playlist_members {
        let target_match = sr_playlist_members.keys()
            .find(|sn| sn.to_lowercase() == name.to_lowercase())
            .cloned();
        let missing_in_target = members.iter()
            .filter(|p| !sr_paths.contains(p.as_str()))
            .count();
        if missing_in_target > 0 || target_match.is_none() {
            playlist_diffs.push(PlaylistSyncPreview {
                source_name: name.clone(),
                source_platform: "rekordbox".into(),
                target_match,
                track_count: members.len(),
                missing_in_target,
            });
        }
    }

    // Serato crates: check if matching RB playlist exists
    for (name, members) in &sr_playlist_members {
        let target_match = rb_playlist_members.keys()
            .find(|rn| rn.to_lowercase() == name.to_lowercase())
            .cloned();
        let missing_in_target = members.iter()
            .filter(|p| !rb_paths.contains(p.as_str()))
            .count();
        if missing_in_target > 0 || target_match.is_none() {
            // Avoid duplicate entry if we already have this from the RB side
            let already_listed = playlist_diffs.iter().any(|d| {
                d.source_name.to_lowercase() == name.to_lowercase()
                    && d.target_match.as_ref().map(|m| m.to_lowercase()) == Some(name.to_lowercase())
            });
            if !already_listed {
                playlist_diffs.push(PlaylistSyncPreview {
                    source_name: name.clone(),
                    source_platform: "serato".into(),
                    target_match,
                    track_count: members.len(),
                    missing_in_target,
                });
            }
        }
    }

    Ok(SyncPreview {
        to_add_to_rekordbox,
        to_add_to_serato,
        already_synced,
        playlist_diffs,
    })
}

#[derive(serde::Deserialize)]
struct SyncExecuteRequest {
    direction: String,       // "serato_to_rb", "rb_to_serato", "bidirectional"
    sync_playlists: bool,
    file_paths: Vec<String>, // optional subset; empty = sync all missing
}

#[derive(serde::Serialize)]
struct SyncExecuteResult {
    added_to_rekordbox: usize,
    added_to_serato: usize,
    playlists_synced: usize,
    skipped_no_file: usize,
    errors: Vec<String>,
    rb_backup_path: Option<String>,
    sr_backup_path: Option<String>,
}

// build_serato_otrk_block has been extracted to core::serato module.

// build_serato_crate_entry has been extracted to core::serato module.

// build_serato_crate_file has been extracted to core::serato module.

#[tauri::command]
async fn cross_library_sync_execute(app: tauri::AppHandle, request: SyncExecuteRequest, entitlements: State<'_, EntitlementState>) -> Result<SyncExecuteResult, String> {
    require_plan(&entitlements, "pro")?;
    let home = std::env::var("HOME").unwrap_or_default();

    let do_to_rb = request.direction == "serato_to_rb" || request.direction == "bidirectional";
    let do_to_sr = request.direction == "rb_to_serato" || request.direction == "bidirectional";

    // Get the preview data to know what to sync
    let preview = cross_library_sync_preview_inner()?;

    // Filter tracks if specific file_paths were provided
    let filter_set: HashSet<String> = if request.file_paths.is_empty() {
        HashSet::new()
    } else {
        request.file_paths.iter().map(|p| normalize_path(p)).collect()
    };

    let mut result = SyncExecuteResult {
        added_to_rekordbox: 0,
        added_to_serato: 0,
        playlists_synced: 0,
        skipped_no_file: 0,
        errors: Vec::new(),
        rb_backup_path: None,
        sr_backup_path: None,
    };

    let _ = app.emit("sync-progress", ScanProgress { phase: "Preparing sync…".to_string(), progress: 5.0 });

    // ── Add tracks to Serato (RB → Serato) ──────────────────────
    if do_to_sr {
        let tracks_to_add: Vec<&SyncTrackPreview> = preview.to_add_to_serato.iter()
            .filter(|t| t.file_exists)
            .filter(|t| filter_set.is_empty() || filter_set.contains(&normalize_path(&t.file_path)))
            .collect();

        let skipped = preview.to_add_to_serato.iter().filter(|t| !t.file_exists).count();
        result.skipped_no_file += skipped;

        let _ = app.emit("sync-progress", ScanProgress { phase: "Adding tracks to Serato…".to_string(), progress: 15.0 });

        if !tracks_to_add.is_empty() {
            // Backup Serato first
            match backup_serato(&home) {
                Ok(path) => result.sr_backup_path = Some(path),
                Err(e) => return Err(format!("Serato backup failed — aborting: {}", e)),
            }

            // Read existing database V2
            let db_path = format!("{}/database V2", serato_dir(&home));
            let mut db_data = std::fs::read(&db_path)
                .map_err(|e| format!("Read Serato database: {}", e))?;

            // Build and append otrk blocks
            for t in &tracks_to_add {
                let block = build_serato_otrk_block(
                    &t.file_path, &t.title, &t.artist, &t.bpm, &t.key, &t.genre
                );
                db_data.extend_from_slice(&block);
            }

            // Write atomically
            let tmp_path = format!("{}.tmp", db_path);
            std::fs::write(&tmp_path, &db_data)
                .map_err(|e| format!("Write Serato temp: {}", e))?;
            std::fs::rename(&tmp_path, &db_path)
                .map_err(|e| format!("Rename Serato temp: {}", e))?;

            result.added_to_serato = tracks_to_add.len();
        }

        // ── Playlist sync: RB playlists → Serato crates ──
        let _ = app.emit("sync-progress", ScanProgress { phase: "Syncing playlists to Serato…".to_string(), progress: 35.0 });
        if request.sync_playlists && !preview.playlist_diffs.is_empty() {
            let subcrates_dir = format!("{}/Subcrates", serato_dir(&home));
            let _ = std::fs::create_dir_all(&subcrates_dir);

            for diff in &preview.playlist_diffs {
                if diff.source_platform != "rekordbox" { continue; }
                if diff.missing_in_target == 0 && diff.target_match.is_some() { continue; }

                // Get RB playlist members
                let rb_data_ref = get_rekordbox_data(&home);
                if let Some(ref data) = rb_data_ref {
                    let node = data.playlists.iter().find(|n| n.name == diff.source_name && n.node_type == 1);
                    if let Some(node) = node {
                        let track_paths: Vec<String> = node.track_keys.iter()
                            .filter(|k| std::path::Path::new(k.as_str()).exists())
                            .cloned()
                            .collect();

                        if track_paths.is_empty() { continue; }

                        let crate_name = diff.target_match.as_ref().unwrap_or(&diff.source_name);
                        if !validate_crate_name(crate_name) { continue; }
                        let crate_path = format!("{}/{}.crate", subcrates_dir, crate_name);

                        if std::path::Path::new(&crate_path).exists() {
                            // Append to existing crate
                            let existing = parse_serato_crate(&crate_path);
                            let existing_norm: HashSet<String> = existing.iter().map(|p| normalize_path(p)).collect();
                            let new_tracks: Vec<&String> = track_paths.iter()
                                .filter(|p| !existing_norm.contains(&normalize_path(p)))
                                .collect();
                            if !new_tracks.is_empty() {
                                let mut crate_data = std::fs::read(&crate_path).unwrap_or_default();
                                for path in &new_tracks {
                                    crate_data.extend_from_slice(&build_serato_crate_entry(path));
                                }
                                let tmp = format!("{}.tmp", crate_path);
                                let _ = std::fs::write(&tmp, &crate_data);
                                let _ = std::fs::rename(&tmp, &crate_path);
                                result.playlists_synced += 1;
                            }
                        } else {
                            // Create new crate
                            let crate_data = build_serato_crate_file(&track_paths);
                            let tmp = format!("{}.tmp", crate_path);
                            let _ = std::fs::write(&tmp, &crate_data);
                            let _ = std::fs::rename(&tmp, &crate_path);
                            result.playlists_synced += 1;
                        }
                    }
                }
            }
        }
    }

    // ── Add tracks to Rekordbox (Serato → RB) ──────────────────
    let _ = app.emit("sync-progress", ScanProgress { phase: "Adding tracks to rekordbox…".to_string(), progress: 50.0 });
    if do_to_rb {
        let tracks_to_add: Vec<&SyncTrackPreview> = preview.to_add_to_rekordbox.iter()
            .filter(|t| t.file_exists)
            .filter(|t| filter_set.is_empty() || filter_set.contains(&normalize_path(&t.file_path)))
            .collect();

        let skipped = preview.to_add_to_rekordbox.iter().filter(|t| !t.file_exists).count();
        result.skipped_no_file += skipped;

        if !tracks_to_add.is_empty() {
            let master_db = format!("{}/master.db", rb_dir(&home));
            if !std::path::Path::new(&master_db).exists() {
                result.errors.push("Rekordbox master.db not found".into());
            } else {
                // Backup RB first
                match backup_rekordbox(&home) {
                    Ok(path) => result.rb_backup_path = Some(path),
                    Err(e) => return Err(format!("Rekordbox backup failed — aborting: {}", e)),
                }

                let conn = open_rb_master_db_readwrite(&master_db)
                    .map_err(|e| format!("Cannot open master.db: {}", e))?;
                let now = rb_datetime_now();

                // Add tracks in batched transactions with parameterized queries
                for chunk in tracks_to_add.chunks(100) {
                    conn.execute("BEGIN", []).ok();
                    let mut chunk_added = 0usize;

                    for t in chunk {
                        let id = uuid_v4_simple();
                        let uuid = rb_generate_uuid();
                        let bpm_val: f64 = t.bpm.parse::<f64>().unwrap_or(0.0) * 100.0;
                        let filename = std::path::Path::new(&t.file_path)
                            .file_name()
                            .and_then(|n| n.to_str())
                            .unwrap_or("")
                            .to_string();

                        // Ensure FK lookup entries exist (parameterized)
                        ensure_rb_lookup_param(&conn, "djmdArtist", "Name", &t.artist).ok();
                        ensure_rb_lookup_param(&conn, "djmdGenre", "Name", &t.genre).ok();
                        ensure_rb_lookup_param(&conn, "djmdKey", "ScaleName", &t.key).ok();

                        // Parameterized INSERT...SELECT — all user values are bound
                        let sql = "INSERT INTO djmdContent (ID, FolderPath, FileNameL, Title, ArtistID, AlbumID, GenreID, BPM, KeyID, BitRate, SampleRate, Length, FileSize, FileType, rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, UUID, created_at, updated_at, StockDate, DJPlayCount, Rating, Commnt, ReleaseYear, LabelID, RemixerID) \
                             SELECT ?1, ?2, ?3, ?4, \
                             COALESCE((SELECT ID FROM djmdArtist WHERE Name = ?5 LIMIT 1), ''), \
                             '', \
                             COALESCE((SELECT ID FROM djmdGenre WHERE Name = ?6 LIMIT 1), ''), \
                             ?7, \
                             COALESCE((SELECT ID FROM djmdKey WHERE ScaleName = ?8 LIMIT 1), ''), \
                             0, 0, 0, 0, 0, \
                             rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, \
                             ?9, ?10, ?10, ?10, 0, 0, '', 0, '', '' \
                             FROM djmdContent \
                             WHERE NOT EXISTS (SELECT 1 FROM djmdContent WHERE FolderPath = ?2 COLLATE NOCASE) \
                             LIMIT 1";
                        match conn.execute(sql, rusqlite::params![
                            id, t.file_path, filename, t.title,
                            t.artist, t.genre, bpm_val, t.key,
                            uuid, now
                        ]) {
                            Ok(n) => chunk_added += n,
                            Err(e) => result.errors.push(format!("RB add {}: {}", t.title, e)),
                        }
                    }

                    conn.execute("COMMIT", []).ok();
                    result.added_to_rekordbox += chunk_added;
                }

                clear_rb_cache();
            }
        }

        // ── Playlist sync: Serato crates → RB playlists ──
        let _ = app.emit("sync-progress", ScanProgress { phase: "Syncing playlists to rekordbox…".to_string(), progress: 75.0 });
        if request.sync_playlists && !preview.playlist_diffs.is_empty() {
            let master_db = format!("{}/master.db", rb_dir(&home));
            if std::path::Path::new(&master_db).exists() {
                match open_rb_master_db_readwrite(&master_db) {
                    Ok(conn) => {
                        let now = rb_datetime_now();

                        for diff in &preview.playlist_diffs {
                            if diff.source_platform != "serato" { continue; }
                            if diff.missing_in_target == 0 && diff.target_match.is_some() { continue; }

                            let playlist_name = diff.target_match.as_ref().unwrap_or(&diff.source_name).clone();

                            if !validate_crate_name(&diff.source_name) { continue; }
                            let subcrates_dir = format!("{}/Subcrates", serato_dir(&home));
                            let crate_path = format!("{}/{}.crate", subcrates_dir, diff.source_name);
                            let track_paths = parse_serato_crate(&crate_path);
                            if track_paths.is_empty() { continue; }

                            conn.execute("BEGIN", []).ok();

                            // Create playlist if not exists (parameterized)
                            let pl_id = uuid_v4_simple();
                            let pl_uuid = rb_generate_uuid();
                            conn.execute(
                                "INSERT INTO djmdPlaylist (ID, Name, ParentID, Seq, UUID, rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, created_at, updated_at) \
                                 SELECT ?1, ?2, 'root', \
                                 COALESCE((SELECT MAX(Seq)+1 FROM djmdPlaylist WHERE ParentID = 'root'), 1), \
                                 ?3, rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, ?4, ?4 \
                                 FROM djmdPlaylist \
                                 WHERE NOT EXISTS (SELECT 1 FROM djmdPlaylist WHERE Name = ?2) \
                                 LIMIT 1",
                                rusqlite::params![pl_id, playlist_name, pl_uuid, now],
                            ).ok();

                            // Add tracks to playlist (parameterized)
                            for path in &track_paths {
                                let sp_id = uuid_v4_simple();
                                let sp_uuid = rb_generate_uuid();
                                conn.execute(
                                    "INSERT INTO djmdSongPlaylist (ID, PlaylistID, ContentID, TrackNo, UUID, rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, created_at, updated_at) \
                                     SELECT ?1, \
                                     (SELECT ID FROM djmdPlaylist WHERE Name = ?2 LIMIT 1), \
                                     (SELECT ID FROM djmdContent WHERE FolderPath = ?3 COLLATE NOCASE LIMIT 1), \
                                     COALESCE((SELECT MAX(TrackNo)+1 FROM djmdSongPlaylist WHERE PlaylistID = (SELECT ID FROM djmdPlaylist WHERE Name = ?2 LIMIT 1)), 1), \
                                     ?4, rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, ?5, ?5 \
                                     FROM djmdSongPlaylist \
                                     WHERE (SELECT ID FROM djmdContent WHERE FolderPath = ?3 COLLATE NOCASE LIMIT 1) IS NOT NULL \
                                     AND NOT EXISTS ( \
                                         SELECT 1 FROM djmdSongPlaylist sp \
                                         JOIN djmdContent c ON sp.ContentID = c.ID \
                                         WHERE sp.PlaylistID = (SELECT ID FROM djmdPlaylist WHERE Name = ?2 LIMIT 1) \
                                         AND c.FolderPath = ?3 COLLATE NOCASE \
                                     ) \
                                     LIMIT 1",
                                    rusqlite::params![sp_id, playlist_name, path, sp_uuid, now],
                                ).ok();
                            }

                            match conn.execute("COMMIT", []) {
                                Ok(_) => { result.playlists_synced += 1; }
                                Err(e) => {
                                    result.errors.push(format!("Playlist '{}' sync error: {}", diff.source_name, e));
                                }
                            }
                        }

                        clear_rb_cache();
                    }
                    Err(e) => {
                        result.errors.push(format!("Cannot open master.db for playlist sync: {}", e));
                    }
                }
            }
        }
    }

    let _ = app.emit("sync-progress", ScanProgress { phase: "Finalizing…".to_string(), progress: 95.0 });

    // Invalidate membership cache
    {
        let mut mc = MEMBERSHIP_CACHE.lock().unwrap_or_else(|e| e.into_inner());
        *mc = None;
    }

    Ok(result)
}

/// Percent-encode a file path for a file:// URL (spaces → %20, etc.)
// percent_encode_path has been extracted to core::utils module.

/// Dev-only: evaluate arbitrary JS in the webview. Gated behind debug_assertions.
#[cfg(debug_assertions)]
#[tauri::command]
async fn dev_eval_js(window: tauri::WebviewWindow, js: String) -> Result<String, String> {
    window.eval(&js).map_err(|e| e.to_string())?;
    Ok("executed".to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
                // Focus existing window when a second instance tries to launch
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.show();
                    let _ = win.unminimize();
                    let _ = win.set_focus();
                }
            }))
        .manage(EntitlementState(Mutex::new(VerifiedPlan::default())))
        .manage(AuthCallbackState(Arc::new(Mutex::new(None))))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_window_state::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            open_url_fallback,
            poll_auth_callback,
            close_browser_auth_tab,
            keychain_store,
            keychain_load,
            keychain_delete,
            export_playlist,
            list_cadence_playlists,
            create_cadence_playlist,
            rename_cadence_playlist,
            delete_cadence_playlist,
            add_tracks_to_cadence_playlist,
            remove_tracks_from_cadence_playlist,
            create_smart_playlist,
            update_smart_playlist_rules,
            evaluate_smart_playlist,
            get_library_paths,
            set_library_paths,
            activate_app,
            show_window_gentle,
            set_window_size,
            start_window_drag,
            toggle_maximize,
            do_maximize,
            detect_libraries,
            pick_library_file,
            pick_directory,
            play_completion_sound,
            clear_cache,
            get_top_tracks,
            show_tray_panel,
            focus_main_window,
            analyze_libraries,
            get_last_analysis,
            check_sqlcipher_status,
            generate_audio_fingerprint,
            lookup_acoustid,
            get_enrichment_suggestions,
            apply_enrichment,
            get_anlz_data,
            relocate_track,
            batch_relocate_tracks,
            clear_health_track_by_path,
            toggle_health_track_flag,
            batch_flag_tracks,
            get_sync_conflicts_detailed,
            resolve_sync_conflict,
            batch_resolve_sync_conflicts,
            set_quality_threshold,
            set_active_library_filter,
            get_low_quality_tracks,
            get_missing_tags_tracks,
            get_missing_files_tracks,
            get_stale_tracks,
            get_metadata_issues,
            list_library_tracks,
            list_library_playlists,
            get_playlist_counts,
            list_playlists,
            get_playlist_membership,
            analyze_waveform,
            remove_serato_track_refs,
            remove_rekordbox_track_refs,
            check_cross_references,
            trash_audio_files,
            batch_write_tags,
            publish_tags_to_serato,
            publish_tags_to_rekordbox,
            detect_duplicates,
            export_rekordbox_cleanup_xml,
            consolidation_preview,
            consolidation_preview_page,
            consolidation_execute,
            cross_library_sync_preview,
            cross_library_sync_execute,
            restore_serato_backup,
            restore_rekordbox_backup,
            list_backups,
            get_backup_log,
            delete_backup,
            prepare_cloud_backup,
            upload_file_to_url,
            delete_temp_file,
            get_device_fingerprint,
            get_device_name,
            set_entitlement_token,
            reset_entitlement_state,
            get_verified_plan,
            get_audio_data,
            beatport_login,
            beatport_disconnect,
            beatport_search,
            beatport_status,
            batch_enrich_tracks,
            #[cfg(debug_assertions)]
            dev_eval_js,
        ])
        .menu(|app| {
            use tauri::menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu};
            let app_menu = Submenu::with_items(
                app,
                "Cadence",
                true,
                &[
                    &PredefinedMenuItem::about(app, None, Some(AboutMetadata::default()))?,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::services(app, None)?,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::hide(app, None)?,
                    &PredefinedMenuItem::hide_others(app, None)?,
                    &PredefinedMenuItem::show_all(app, None)?,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::quit(app, None)?,
                ],
            )?;
            let edit_menu = Submenu::with_items(
                app,
                "Edit",
                true,
                &[
                    &PredefinedMenuItem::undo(app, None)?,
                    &PredefinedMenuItem::redo(app, None)?,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::cut(app, None)?,
                    &PredefinedMenuItem::copy(app, None)?,
                    &PredefinedMenuItem::paste(app, None)?,
                    &PredefinedMenuItem::select_all(app, None)?,
                ],
            )?;
            let view_menu = Submenu::with_items(
                app,
                "View",
                true,
                &[&PredefinedMenuItem::fullscreen(app, None)?],
            )?;
            let window_menu = Submenu::with_items(
                app,
                "Window",
                true,
                &[
                    &PredefinedMenuItem::minimize(app, None)?,
                    &PredefinedMenuItem::maximize(app, None)?,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::close_window(app, None)?,
                ],
            )?;
            let help_item = MenuItem::with_id(app, "help-open", "Cadence Help", true, Some("F1"))?;
            let help_menu = Submenu::with_items(app, "Help", true, &[&help_item])?;
            Menu::with_items(
                app,
                &[&app_menu, &edit_menu, &view_menu, &window_menu, &help_menu],
            )
        })
        .on_menu_event(|app, event| {
            if event.id() == "help-open" {
                let _ = app.emit("open-help", ());
            }
        })
        .setup(|app| {
            // ── Initialize credential store (one keychain read, warms cache) ──
            credentials_init_and_migrate();

            // ── Main window ─────────────────────────────────────
            // NOTE: Window starts at tauri.conf.json defaults (1120×770, centered).
            // The frontend (App.tsx / Onboarding.tsx) applies the correct geometry
            // once the boot pipeline decides on a mode (onboarding → 75% centered,
            // main → maximize).  We intentionally do NOT resize here to avoid
            // setting a "restore-from-maximize" size tied to the primary display,
            // which would cause an unexpected size jump when the user later
            // unmaximizes on a different display.
            let window = match app.get_webview_window("main") {
                Some(w) => w,
                None => {
                    eprintln!("[setup] main window not found — skipping macOS setup");
                    return Ok(());
                }
            };
            #[cfg(target_os = "macos")]
            {
                use cocoa::appkit::{NSApp, NSApplication, NSWindow, NSWindowCollectionBehavior};
                use cocoa::base::{id, nil};
                use cocoa::foundation::NSString;
                unsafe {
                    // Ensure app is a regular GUI app (not accessory) — required when starting hidden
                    NSApp().setActivationPolicy_(cocoa::appkit::NSApplicationActivationPolicy::NSApplicationActivationPolicyRegular);
                    // NOTE: We intentionally do NOT call activateIgnoringOtherApps_ here.
                    // That steals keyboard/mouse focus from whatever the user is doing.
                    // The app will appear in the dock and be clickable; the frontend
                    // calls activate_app explicitly when the user interacts with it.
                    // For desktop-automation, activate_app can be invoked on demand.

                    let ns_window = match window.ns_window() {
                        Ok(w) => w as id,
                        Err(_) => { return Ok(()); }
                    };
                    ns_window.setCollectionBehavior_(
                        NSWindowCollectionBehavior::NSWindowCollectionBehaviorFullScreenPrimary
                        | NSWindowCollectionBehavior::NSWindowCollectionBehaviorManaged
                        | NSWindowCollectionBehavior::NSWindowCollectionBehaviorParticipatesInCycle,
                    );
                    // Force "Cadence" (capital C) in menu bar — dev mode uses binary name "cadence"
                    let main_menu: id = msg_send![NSApp(), mainMenu];
                    if main_menu != nil {
                        let first_item: id = msg_send![main_menu, itemAtIndex: 0i64];
                        if first_item != nil {
                            let submenu: id = msg_send![first_item, submenu];
                            if submenu != nil {
                                let title = NSString::alloc(nil).init_str("Cadence");
                                let _: () = msg_send![submenu, setTitle: title];
                            }
                        }
                    }
                }
            }

            // Safety-net: show window after a delay in case React hasn't loaded yet.
            // If React already called show(), this is a harmless no-op.
            // NOTE: We only call show() — not set_focus() — to avoid stealing
            // keyboard/mouse focus from the user's current workflow.
            let win_clone = window.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(1500));
                let _ = win_clone.show();
            });

            // ── Tray panel window (system overlay, right screen edge) ──
            let (panel_w, screen_h, screen_w) =
                if let Some(monitor) = app.primary_monitor().ok().flatten() {
                    let scale = monitor.scale_factor();
                    let sw = monitor.size().width as f64 / scale;
                    let sh = monitor.size().height as f64 / scale;
                    (360.0_f64, sh, sw)
                } else {
                    (360.0_f64, 900.0_f64, 1440.0_f64)
                };

            let tray_win = tauri::WebviewWindowBuilder::new(
                app,
                "tray-panel",
                tauri::WebviewUrl::App("/?mode=tray".into()),
            )
            .title("")
            .inner_size(panel_w, screen_h)
            .position(screen_w - panel_w, 0.0)
            .decorations(false)
            .always_on_top(true)
            .visible(false)
            .shadow(true)
            .resizable(false)
            .build()?;

            #[cfg(target_os = "macos")]
            {
                use window_vibrancy::{apply_vibrancy, NSVisualEffectMaterial};
                apply_vibrancy(
                    &tray_win,
                    NSVisualEffectMaterial::HudWindow,
                    None,
                    Some(16.0),
                )
                .unwrap_or_else(|_| {});
            }

            // Auto-hide tray panel when it loses focus
            let tray_win_clone = tray_win.clone();
            tray_win.on_window_event(move |event| {
                if let tauri::WindowEvent::Focused(false) = event {
                    let _ = tray_win_clone.hide();
                }
            });

            // ── Tray icon ────────────────────────────────────────
            let tray_image = tauri::image::Image::from_bytes(include_bytes!("../icons/tray@2x.png"))
                .or_else(|_| {
                    tauri::image::Image::from_bytes(include_bytes!("../icons/tray.png"))
                })
                .map_err(|e| format!("Failed to load tray icon: {e}"))?;

            let _tray = tauri::tray::TrayIconBuilder::new()
                .icon(tray_image)
                .icon_as_template(false)
                .tooltip("Cadence")
                .on_tray_icon_event(|tray, event| {
                    if let tauri::tray::TrayIconEvent::Click {
                        button: tauri::tray::MouseButton::Left,
                        button_state: tauri::tray::MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        // Show/toggle the dedicated tray panel window
                        if let Some(tray_win) = app.get_webview_window("tray-panel") {
                            if tray_win.is_visible().unwrap_or(false) {
                                let _ = tray_win.hide();
                            } else {
                                if let Some(monitor) = app.primary_monitor().ok().flatten() {
                                    let scale = monitor.scale_factor();
                                    let screen_w = monitor.size().width as f64 / scale;
                                    let screen_h = monitor.size().height as f64 / scale;
                                    let _ =
                                        tray_win.set_size(tauri::LogicalSize::new(TRAY_PANEL_WIDTH, screen_h));
                                    let _ = tray_win.set_position(tauri::LogicalPosition::new(
                                        screen_w - TRAY_PANEL_WIDTH,
                                        0.0,
                                    ));
                                }
                                let _ = tray_win.show();
                                let _ = tray_win.set_focus();
                                let _ = tray_win.emit("tray-panel-open", ());
                            }
                        }
                    }
                })
                .build(app)?;

            // ── Deep link handler (cadence://oauth/callback?...) ──
            {
                use tauri_plugin_deep_link::DeepLinkExt;

                let app_handle = app.handle().clone();
                app.deep_link().on_open_url(move |event| {
                    for url in event.urls() {
                        let _ = app_handle.emit("deep-link-oauth", url.to_string());
                    }
                });
            }

            // ── Dev-mode localhost OAuth callback server ──────────
            // In dev mode, macOS deep links don't reach the raw binary.
            // Spin up a tiny HTTP server on localhost:8429 that catches
            // the OAuth callback and forwards it as a Tauri event.
            // SECURITY: local-only dev server (127.0.0.1, debug_assertions only).
            // Not exposed in release builds — production uses deep links (cadence://).
            // Path is validated to /auth/callback only; all other paths return 404.
            #[cfg(debug_assertions)]
            {
                let app_handle = app.handle().clone();
                let auth_cb_state = app.state::<AuthCallbackState>().0.clone();
                std::thread::spawn(move || {
                    use std::io::{Read as _, Write as _};
                    let listener = match std::net::TcpListener::bind("127.0.0.1:8429") {
                        Ok(l) => l,
                        Err(e) => {
                            eprintln!("[deep-link-dev] Failed to bind :8429: {e}");
                            return;
                        }
                    };
                    eprintln!("[deep-link-dev] Listening on http://127.0.0.1:8429");
                    for stream in listener.incoming() {
                        let Ok(mut stream) = stream else { continue };
                        let mut buf = [0u8; 8192];
                        let n = stream.read(&mut buf).unwrap_or(0);
                        let req = String::from_utf8_lossy(&buf[..n]);
                        let method = req.split_whitespace().next().unwrap_or("");
                        let path = req.split_whitespace().nth(1).unwrap_or("");

                        // CORS headers for Private Network Access (browser HTTPS→localhost)
                        let cors = "Access-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, OPTIONS\r\nAccess-Control-Allow-Headers: *\r\nAccess-Control-Allow-Private-Network: true\r\n";

                        // Handle CORS preflight
                        if method == "OPTIONS" {
                            let resp = format!("HTTP/1.1 204 No Content\r\n{cors}Connection: close\r\n\r\n");
                            let _ = stream.write_all(resp.as_bytes());
                            continue;
                        }

                        // Validate path: /auth/callback (user login) or /oauth/{provider}/callback (service OAuth)
                        let is_oauth_provider = path.starts_with("/oauth/spotify/") || path.starts_with("/oauth/soundcloud/") || path.starts_with("/oauth/tidal/");
                        if path == "/auth/callback" || path.starts_with("/auth/callback?")
                           || is_oauth_provider {
                            let deep_url = format!("cadence:/{path}");
                            eprintln!("[deep-link-dev] Received callback: {deep_url}");
                            // Emit via Tauri event system
                            let _ = app_handle.emit_to("main", "deep-link-oauth", &deep_url);
                            let _ = app_handle.emit("deep-link-oauth", &deep_url);
                            // Also store in shared state for polling fallback
                            if let Ok(mut slot) = auth_cb_state.lock() {
                                *slot = Some(deep_url.clone());
                                eprintln!("[deep-link-dev] Stored callback URL for polling");
                            }

                            // Parse user_avatar and user_name from callback query params
                            let query = path.split('?').nth(1).unwrap_or("");
                            let get_param = |key: &str| -> String {
                                for pair in query.split('&') {
                                    if let Some(val) = pair.strip_prefix(&format!("{key}=")) {
                                        // Basic percent-decode: replace %XX sequences
                                        let decoded = val.replace('+', " ");
                                        let mut result = Vec::new();
                                        let bytes = decoded.as_bytes();
                                        let mut i = 0;
                                        while i < bytes.len() {
                                            if bytes[i] == b'%' && i + 2 < bytes.len() {
                                                if let Ok(byte) = u8::from_str_radix(
                                                    &decoded[i+1..i+3], 16
                                                ) {
                                                    result.push(byte);
                                                    i += 3;
                                                    continue;
                                                }
                                            }
                                            result.push(bytes[i]);
                                            i += 1;
                                        }
                                        return String::from_utf8(result).unwrap_or_default();
                                    }
                                }
                                String::new()
                            };
                            let user_avatar = get_param("user_avatar");
                            let user_name = get_param("user_name");

                            // Build avatar HTML: user's photo if available, else gradient ring with initial
                            let avatar_html = if !user_avatar.is_empty() {
                                format!(
                                    "<div class='avatar-ring'><img src='{}' class='avatar-img'/>\
                                     <div class='check-badge'><svg width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='#fff' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'><path d='M20 6L9 17l-5-5'/></svg></div></div>",
                                    user_avatar.replace('&', "&amp;").replace('"', "&quot;").replace('<', "&lt;")
                                )
                            } else {
                                let initial = user_name.chars().next().unwrap_or('C').to_uppercase().to_string();
                                format!(
                                    "<div class='avatar-ring'><div class='ring'><span class='initial'>{initial}</span></div>\
                                     <div class='check-badge'><svg width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='#fff' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'><path d='M20 6L9 17l-5-5'/></svg></div></div>"
                                )
                            };

                            let first_name = user_name.split_whitespace().next().unwrap_or("").to_string();
                            let greeting = if !first_name.is_empty() {
                                format!("Welcome back, {}!", first_name.replace('<', "&lt;").replace('>', "&gt;"))
                            } else {
                                "You're signed in!".to_string()
                            };

                            let body = format!(
                                "<!DOCTYPE html><html><head><meta charset=\"utf-8\">\
                                <style>\
                                @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap');\
                                *{{margin:0;padding:0;box-sizing:border-box}}\
                                body{{background:#07070d;color:#e0e0e0;font-family:'Plus Jakarta Sans',-apple-system,system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh}}\
                                .card{{border:1px solid rgba(255,255,255,0.06);border-radius:16px;padding:40px;text-align:center;max-width:420px;width:100%}}\
                                .avatar-ring{{width:72px;height:72px;margin:0 auto 20px;position:relative}}\
                                .avatar-img{{width:72px;height:72px;border-radius:50%;object-fit:cover;border:2px solid rgba(255,255,255,0.1)}}\
                                .ring{{width:72px;height:72px;border-radius:50%;background:linear-gradient(135deg,#E8A93E,#D85C74,#C47AAC,#6656B2);display:flex;align-items:center;justify-content:center}}\
                                .initial{{font-size:28px;font-weight:700;color:#fff}}\
                                .check-badge{{position:absolute;bottom:-2px;right:-2px;width:24px;height:24px;border-radius:50%;background:#22c55e;border:2px solid #07070d;display:flex;align-items:center;justify-content:center}}\
                                h1{{font-size:22px;font-weight:700;margin:0 0 8px;background:linear-gradient(135deg,#E8A93E,#D85C74,#C47AAC,#6656B2);-webkit-background-clip:text;-webkit-text-fill-color:transparent}}\
                                .sub{{color:#888;font-size:14px;line-height:1.6}}\
                                .pulse-row{{margin-top:16px;display:flex;align-items:center;justify-content:center;gap:8px;font-size:12px;color:#666}}\
                                .pulse{{width:6px;height:6px;border-radius:50%;background:#22c55e;animation:pulse 2s infinite}}\
                                @keyframes pulse{{0%,100%{{opacity:1}}50%{{opacity:0.4}}}}\
                                </style></head><body>\
                                <div class='card'>\
                                {avatar_html}\
                                <h1>{greeting}</h1>\
                                <p class='sub'>You're all set — head back to the Cadence app.</p>\
                                <div class='pulse-row'><div class='pulse'></div>Connected</div>\
                                <p class='sub' style='margin-top:12px;font-size:12px;color:#555'>You can close this tab.</p>\
                                </div>\
                                <script>setTimeout(function(){{try{{window.close()}}catch(e){{}}}},3000)</script>\
                                </body></html>"
                            );
                            let resp = format!(
                                "HTTP/1.1 200 OK\r\n{cors}Content-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                                body.len(), body
                            );
                            let _ = stream.write_all(resp.as_bytes());
                        } else {
                            let _ = stream.write_all(format!("HTTP/1.1 404 Not Found\r\n{cors}Connection: close\r\n\r\n").as_bytes());
                        }
                    }
                });
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            // On macOS, closing the window should hide it, not quit the app
            #[cfg(target_os = "macos")]
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    let _ = window.hide();
                    api.prevent_close();
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen {
                has_visible_windows,
                ..
            } = &event
            {
                if !has_visible_windows {
                    if let Some(win) = app.get_webview_window("main") {
                        let _ = win.show();
                        let _ = win.set_focus();
                    }
                }
            }
        });
}
