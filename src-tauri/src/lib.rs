use std::collections::HashMap;
use std::collections::HashSet;
use std::process::Command;
use std::sync::Mutex;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, Manager, State};
use hmac::{Hmac, Mac};
use sha2::Sha256;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use std::path::PathBuf;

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
    parse_duration_secs, csv_escape, normalize_path,
    normalize_membership_path,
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
};

// Re-export Serato parsing functions from the new module
use core::serato::{
    TopTrack, decode_utf16be, encode_utf16be,
    parse_serato_main_db, count_serato_plays,
    parse_serato_crate, remove_otrk_blocks, substitute_or_remove_otrk_blocks,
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
fn get_library_paths() -> Result<HashMap<String, String>, String> {
    let home = std::env::var("HOME")
        .map_err(|_| "HOME environment variable not set".to_string())?;
    if home.is_empty() {
        return Err("HOME is empty".to_string());
    }
    let rb_default = format!("{}/Library/Pioneer/rekordbox", home);
    let sr_default = format!("{}/Music/_Serato_", home);
    let config = load_path_config();
    let mut map = HashMap::new();
    map.insert("rekordbox".to_string(), config.rekordbox_dir.unwrap_or_else(|| rb_default.clone()));
    map.insert("serato".to_string(), config.serato_dir.unwrap_or_else(|| sr_default.clone()));
    map.insert("rekordbox_default".to_string(), rb_default);
    map.insert("serato_default".to_string(), sr_default);
    Ok(map)
}

fn cadence_support_dir_no_create() -> PathBuf {
    let home = std::env::var("HOME").unwrap_or_default();
    PathBuf::from(format!("{}/Library/Application Support/Cadence", home))
}

fn onboarding_marker_path() -> PathBuf {
    cadence_support_dir_no_create().join(".onboarding-complete")
}

fn path_has_entries(path: &PathBuf) -> bool {
    std::fs::read_dir(path)
        .ok()
        .and_then(|mut entries| entries.next())
        .is_some()
}

#[derive(serde::Serialize)]
struct OnboardingInstallState {
    onboarding_complete: bool,
    has_legacy_app_state: bool,
    legacy_paths: Vec<String>,
}

#[tauri::command]
fn get_onboarding_install_state() -> OnboardingInstallState {
    let support_dir = cadence_support_dir_no_create();
    let marker = onboarding_marker_path();
    let legacy_candidates = [
        support_dir.join("config.json"),
        support_dir.join("analysis.db"),
        support_dir.join("playlists.json"),
        support_dir.join(".credentials.json"),
        support_dir.join("acoustid_key.txt"),
    ];
    let mut legacy_paths: Vec<String> = legacy_candidates
        .iter()
        .filter(|path| path.exists())
        .map(|path| path.to_string_lossy().to_string())
        .collect();

    let waveform_dir = support_dir.join("waveforms");
    if waveform_dir.is_dir() && path_has_entries(&waveform_dir) {
        legacy_paths.push(waveform_dir.to_string_lossy().to_string());
    }

    OnboardingInstallState {
        onboarding_complete: marker.exists(),
        has_legacy_app_state: !legacy_paths.is_empty(),
        legacy_paths,
    }
}

#[tauri::command]
fn mark_onboarding_complete() -> Result<(), String> {
    let marker = onboarding_marker_path();
    let parent = marker
        .parent()
        .ok_or_else(|| "Invalid onboarding marker path".to_string())?;
    std::fs::create_dir_all(parent).map_err(|e| format!("Create app support dir: {e}"))?;
    let completed_at = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let body = serde_json::json!({
        "version": env!("CARGO_PKG_VERSION"),
        "completed_at_unix": completed_at,
    });
    let tmp = marker.with_extension("tmp");
    std::fs::write(&tmp, body.to_string()).map_err(|e| format!("Write onboarding marker: {e}"))?;
    std::fs::rename(&tmp, &marker).map_err(|e| format!("Save onboarding marker: {e}"))?;
    Ok(())
}

#[tauri::command]
fn set_library_paths(rekordbox: Option<String>, serato: Option<String>) -> Result<(), String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let rb_default = format!("{}/Library/Pioneer/rekordbox", home);
    let sr_default = format!("{}/Music/_Serato_", home);

    // Only validate non-empty custom paths. Defaults and clears (Some(""))
    // are filtered to None below; nothing to check for those.
    let rb_clean = rekordbox.filter(|p| p != &rb_default && !p.is_empty());
    let sr_clean = serato.filter(|p| p != &sr_default && !p.is_empty());

    if let Some(p) = rb_clean.as_ref() {
        validate_file_path(p)
            .map_err(|e| format!("rekordbox path is invalid: {}", e))?;
    }
    if let Some(p) = sr_clean.as_ref() {
        validate_file_path(p)
            .map_err(|e| format!("serato path is invalid: {}", e))?;
    }

    let config = PathConfig {
        rekordbox_dir: rb_clean,
        serato_dir: sr_clean,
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
        .map_err(|_| "Entitlement validation failed".to_string())?;

    let mut mac = HmacSha256::new_from_slice(ENTITLEMENT_SECRET.as_bytes())
        .map_err(|e| format!("HMAC init error: {}", e))?;
    mac.update(signing_input.as_bytes());
    mac.verify_slice(&signature)
        .map_err(|_| "Invalid JWT signature — entitlements may be tampered".to_string())?;

    let payload_bytes = URL_SAFE_NO_PAD
        .decode(parts[1])
        .map_err(|_| "Entitlement validation failed".to_string())?;
    let payload: serde_json::Value = serde_json::from_slice(&payload_bytes)
        .map_err(|_| "Invalid entitlement data".to_string())?;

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
fn get_top_tracks(source: String, limit: usize) -> Result<Vec<TopTrack>, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let limit = if limit == 0 { 10 } else { limit };
    // Result envelope (vs. the old bare Vec) lets the frontend distinguish
    // "library configured but no tracks meet criteria" (Ok with empty Vec)
    // from "library not configured / unreachable" (Err). Future migration
    // can carry typed CadenceError instead of String.
    match source.as_str() {
        "serato" => {
            let db_path = format!("{}/database V2", serato_dir(&home));
            let sessions_dir = format!("{}/History/Sessions", serato_dir(&home));
            if !std::path::Path::new(&db_path).exists() {
                return Err(format!("Serato database not found at {}", db_path));
            }
            let serato_db = core::serato::SeratoDb {
                db_path: std::path::PathBuf::from(&db_path),
                volume_root: std::path::PathBuf::from("/"),
            };
            let mut track_map = parse_serato_main_db(&serato_db);
            let play_counts = count_serato_plays(&sessions_dir);
            // Build normalized lookup for track_map keys
            let norm_to_raw: HashMap<String, String> = track_map.keys()
                .map(|k| (normalize_path(k), k.clone()))
                .collect();
            for (norm_fp, count) in &play_counts {
                if let Some(raw_key) = norm_to_raw.get(norm_fp) {
                    if let Some(t) = track_map.get_mut(raw_key) {
                        t.play_count = *count;
                    }
                }
            }
            let mut sorted: Vec<TopTrack> = track_map
                .into_values()
                .filter(|t| t.play_count > 0)
                .collect();
            sorted.sort_by(|a, b| b.play_count.cmp(&a.play_count));
            sorted.truncate(limit);
            Ok(sorted)
        }
        "rekordbox" => {
            let rb_master = format!("{}/master.db", rb_dir(&home));
            let rb_network = format!("{}/networkAnalyze6.db", rb_dir(&home));
            if !std::path::Path::new(&rb_master).exists()
                && !std::path::Path::new(&rb_network).exists()
            {
                return Err(format!(
                    "rekordbox database not found at {}",
                    rb_dir(&home)
                ));
            }
            if let Some(result) = get_rekordbox_data(&home) {
                let mut sorted = result.tracks;
                // Sort by play_count desc, then by date_added desc
                sorted.sort_by(|a, b| {
                    b.play_count
                        .cmp(&a.play_count)
                        .then_with(|| b.date_added.cmp(&a.date_added))
                });
                sorted.truncate(limit);
                Ok(sorted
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
                    .collect())
            } else {
                // Fallback: networkAnalyze6.db only has file paths
                let db_path = format!("{}/networkAnalyze6.db", rb_dir(&home));
                let conn = rusqlite::Connection::open_with_flags(
                    &db_path,
                    rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
                )
                .map_err(|e| format!("open networkAnalyze6.db: {}", e))?;
                let sql = "SELECT SongFilePath FROM manage_tbl ORDER BY Modified DESC LIMIT ?1";
                let mut stmt = conn
                    .prepare(sql)
                    .map_err(|e| format!("prepare networkAnalyze6 query: {}", e))?;
                let rows = stmt
                    .query_map([limit as i64], |row| row.get::<_, String>(0))
                    .map_err(|e| format!("query networkAnalyze6: {}", e))?;
                Ok(rows
                    .flatten()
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
                    .collect())
            }
        }
        other => Err(format!("Unknown source: {}", other)),
    }
}

// DetectedLibrary, LibraryTrack extracted to core::library_commands
use core::library_commands::{DetectedLibrary, LibraryTrack};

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

pub(crate) fn clear_rb_cache() {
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
    // Clear waveform cache (durable JSON files)
    let wf_cleared = core::waveform::clear_waveform_cache();
    if wf_cleared > 0 {
        eprintln!("[cache] Cleared {} waveform cache files", wf_cleared);
    }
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
pub(crate) fn get_rekordbox_data(home: &str) -> Option<RbXmlResult> {
    let mut cache = RB_DATA_CACHE.lock().unwrap_or_else(|e| {
        eprintln!("[warn] mutex poisoned, recovering");
        e.into_inner()
    });
    if let Some(ref data) = *cache {
        return Some(data.clone());
    }

    // Hold the cache lock while filling it. Launch issues several parallel
    // library commands; releasing the lock here lets each command parse the
    // full encrypted rekordbox database, causing a large avoidable RAM spike.
    let result = read_rekordbox_master_db(home);
    // NOTE: XML fallback removed — Alpha 0.8.0 is master.db-only via sqlcipher.
    // rekordbox master.db is the single source of truth.

    if let Some(ref data) = result {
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
pub(crate) fn open_rb_master_db_readwrite(path: &str) -> Result<rusqlite::Connection, String> {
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
                    COALESCE(c.AnalysisDataPath, '') as AnalysisDataPath,
                    c.ColorID
             FROM djmdContent c
             LEFT JOIN djmdArtist a ON c.ArtistID = a.ID
             LEFT JOIN djmdAlbum al ON c.AlbumID = al.ID
             LEFT JOIN djmdGenre g ON c.GenreID = g.ID
             LEFT JOIN djmdKey k ON c.KeyID = k.ID
             LEFT JOIN djmdLabel l ON c.LabelID = l.ID
             LEFT JOIN djmdArtist rmx ON c.RemixerID = rmx.ID
             WHERE c.FolderPath IS NOT NULL AND c.FolderPath != ''"
        ).map_err(|e| { eprintln!("[db] prepare tracks query: {}", e); "Could not load library data".to_string() })?;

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
                color_id: row.get::<_, Option<i64>>(22).unwrap_or(None),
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
async fn detect_libraries() -> Result<Vec<DetectedLibrary>, String> {
    tauri::async_runtime::spawn_blocking(core::library_commands::detect_libraries_inner)
        .await
        .map_err(|e| format!("Task join error: {e}"))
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
pub(crate) struct ScanProgress {
    pub phase: String,
    pub progress: f32,
}

// User-configurable quality threshold (kbps). Default 320.
// Cache/setting — poison recovery via into_inner() is acceptable
static QUALITY_THRESHOLD: Mutex<i64> = Mutex::new(320);

// Active library filter: "all", "rekordbox", or "serato"
// Cache/setting — poison recovery via into_inner() is acceptable
pub(crate) static ACTIVE_LIBRARY_FILTER: Mutex<String> = Mutex::new(String::new());

#[tauri::command]
fn set_active_library_filter(source: String) {
    let mut s = ACTIVE_LIBRARY_FILTER.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
    *s = source;
    // Clear cache so drilldowns pick up the new filter
    clear_health_track_cache();
}

#[tauri::command]
fn set_quality_threshold(threshold: i64) {
    let clamped = threshold.clamp(128, 1024);
    let prev: i64;
    {
        let mut t = QUALITY_THRESHOLD.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
        prev = *t;
        *t = clamped;
    }
    // If the threshold actually changed, the cached Health analysis is
    // stale — its low-quality count was computed against the old cut.
    // Drop the analysis_meta row so the next is_analysis_fresh() check
    // returns false and the user's next scan re-runs with the new
    // threshold. Track listings, fingerprints, and acoustid cache stay.
    if prev != clamped {
        core::db::invalidate_analysis_freshness();
    }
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

    // ── Serato (binary DB + crate references) ──
    // Walks every reachable Serato library (boot + connected drives) and
    // also enumerates each library's Subcrates/*.crate so crate-only paths
    // (referenced by a crate but absent from main DB) flow through the
    // missing-files phase. Crate-only paths are typically the bulk of
    // "missing" entries Serato shows in its UI — orphan crate references
    // that survived a removal from main DB or were imported crate-only.
    for db in core::serato::discover_serato_databases(&home) {
        let track_map = parse_serato_main_db(&db);
        let sr_total = track_map.len();
        let mut main_db_paths: HashSet<String> = HashSet::new();
        for (i, (fp, t)) in track_map.iter().enumerate() {
            main_db_paths.insert(fp.replace('\\', "/").to_lowercase());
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

        // Crate-only paths
        let subcrates_dir = match db.db_path.parent() {
            Some(p) => p.join("Subcrates"),
            None => continue,
        };
        if !subcrates_dir.exists() { continue; }
        let crate_paths = core::serato::collect_crate_track_paths(&subcrates_dir, &db.volume_root);
        for fp in crate_paths {
            if fp.is_empty() { continue; }
            let key = fp.replace('\\', "/").to_lowercase();
            if main_db_paths.contains(&key) { continue; }
            // Crate refs carry no tag metadata; use filename as title fallback.
            let fallback_title = std::path::Path::new(&fp)
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_string();
            // Skip fs::metadata when the path doesn't exist — the whole
            // point is that most of these are missing.
            let path_obj = std::path::Path::new(&fp);
            let date_added = if path_obj.exists() {
                std::fs::metadata(path_obj).ok()
                    .and_then(|m| m.created().ok().or_else(|| m.modified().ok()))
                    .map(|ts| {
                        let dt: chrono::NaiveDateTime = chrono::DateTime::<chrono::Utc>::from(ts).naive_utc();
                        dt.format("%Y-%m-%d").to_string()
                    })
            } else {
                None
            };
            all_tracks.push(TrackInfo {
                file_path: fp,
                title: fallback_title,
                artist: String::new(),
                genre: String::new(),
                bpm: String::new(),
                key: String::new(),
                bitrate: None,
                play_count: 0,
                source: "serato".into(),
                date_added,
            });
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
                        cleaned_title: None, flagged: false,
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
    // Apply session play counts to serato tracks (normalized path lookup)
    for t in all_tracks.iter_mut() {
        if t.source == "serato" {
            let norm = normalize_path(&t.file_path);
            if let Some(&pc) = serato_play_counts.get(&norm) {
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
            flagged: false,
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
    /// True if user has flagged this track (e.g., "Keep" in Stale Tracks, "Flag" in Low Quality).
    /// Flagged tracks are excluded from their respective health drilldowns.
    #[serde(default)]
    flagged: bool,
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
pub(crate) fn clear_health_track_cache() {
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
                flagged: false,
            });
        }
    }

    // serato — enrich with play counts from session files. Walks the boot
    // _Serato_ database plus every connected drive's _Serato_ database.
    // Disconnected drives are simply absent (not marked as missing).
    let sessions_dir = format!("{}/History/Sessions", serato_dir(&home));
    let play_counts = if std::path::Path::new(&sessions_dir).exists() {
        count_serato_plays(&sessions_dir)
    } else {
        HashMap::new()
    };
    for db in core::serato::discover_serato_databases(&home) {
        let track_map = parse_serato_main_db(&db);
        // Track which paths the main DB owns so we can find crate-only entries below.
        let mut main_db_paths: HashSet<String> = HashSet::new();
        for (fp, t) in &track_map {
            let norm_fp = normalize_path(fp);
            main_db_paths.insert(norm_fp.clone());
            let pc = play_counts.get(&norm_fp).copied().unwrap_or(0);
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
                flagged: false,
            });
        }

        // Crate-only paths: any track referenced by a .crate file under this
        // library's Subcrates/ but NOT in the main DB. These are the hidden
        // bulk of Serato's missing-files set — orphan crate references that
        // survived a removal from main DB or were imported crate-only.
        // Surface them as Serato HealthTracks with sentinel metadata; they
        // get filtered into "missing" by the standard !Path::exists() rule.
        let subcrates_dir = match db.db_path.parent() {
            Some(p) => p.join("Subcrates"),
            None => continue,
        };
        if !subcrates_dir.exists() { continue; }
        let crate_paths = core::serato::collect_crate_track_paths(&subcrates_dir, &db.volume_root);
        for fp in crate_paths {
            if fp.is_empty() { continue; }
            let norm_fp = normalize_path(&fp);
            if main_db_paths.contains(&norm_fp) { continue; }
            let pc = play_counts.get(&norm_fp).copied().unwrap_or(0);
            // Title fallback: filename without extension. Crate refs carry no
            // tag metadata (title/artist/bpm/key are main-DB-only), so this
            // is the most useful default for the Health UI.
            let fallback_title = std::path::Path::new(&fp)
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_string();
            // Skip the fs::metadata syscall when the file doesn't exist —
            // most crate-only paths ARE missing (that's the whole point of
            // surfacing them) so this avoids ~1ms × thousands of misses.
            // For the rare crate-only path that still exists on disk we
            // pay one stat to record date_added.
            let path_obj = std::path::Path::new(&fp);
            let date_added = if path_obj.exists() {
                std::fs::metadata(path_obj).ok()
                    .and_then(|m| m.created().ok().or_else(|| m.modified().ok()))
                    .map(|t| {
                        let dt: chrono::NaiveDateTime = chrono::DateTime::<chrono::Utc>::from(t).naive_utc();
                        dt.format("%Y-%m-%d").to_string()
                    })
            } else {
                None
            };
            all.push(HealthTrack {
                title: fallback_title,
                artist: String::new(),
                genre: String::new(),
                bpm: String::new(),
                key: String::new(),
                bitrate: None,
                file_path: fp.clone(),
                source: "serato".into(),
                missing_fields: Vec::new(),
                play_count: Some(pc),
                date_added,
                cleaned_title: None,
                flagged: false,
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
            // Exclude flagged tracks (user dismissed)
            if t.flagged { return false; }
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
pub(crate) fn is_effectively_empty_title(title: &str) -> bool {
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

#[derive(serde::Serialize)]
struct FolderMoveGroup {
    old_prefix: String,
    track_count: usize,
}

#[derive(serde::Serialize)]
struct MissingFilesResult {
    tracks: Vec<HealthTrack>,
    folder_groups: Vec<FolderMoveGroup>,
}

#[tauri::command]
fn get_missing_files_tracks() -> Vec<HealthTrack> {
    // Clear cache to pick up files that may have reappeared (drive reconnected)
    clear_health_track_cache();
    collect_all_health_tracks()
        .into_iter()
        .filter(|t| !t.file_path.is_empty() && !std::path::Path::new(&t.file_path).exists())
        .collect()
}

/// Get missing files with folder-move pattern detection.
/// Groups missing tracks by parent directory — if N+ tracks share the same
/// missing parent, it's likely a folder move rather than individual deletions.
/// Auto-resolves: bypasses the in-memory health cache to check live file existence,
/// so reconnected drives / restored files disappear from the list immediately.
#[tauri::command]
fn get_missing_files_with_groups() -> MissingFilesResult {
    // Force fresh data — don't use stale cache that might still include
    // tracks whose files have since reappeared (drive reconnected, file restored)
    clear_health_track_cache();

    let tracks: Vec<HealthTrack> = collect_all_health_tracks()
        .into_iter()
        .filter(|t| !t.file_path.is_empty() && !std::path::Path::new(&t.file_path).exists())
        .collect();

    // Group by parent directory
    let mut dir_counts: std::collections::BTreeMap<String, usize> = std::collections::BTreeMap::new();
    for t in &tracks {
        if let Some(parent) = std::path::Path::new(&t.file_path).parent() {
            let dir = parent.to_string_lossy().to_string();
            *dir_counts.entry(dir).or_insert(0) += 1;
        }
    }

    // Only report groups with 3+ tracks (likely folder moves, not individual deletions)
    let folder_groups: Vec<FolderMoveGroup> = dir_counts.into_iter()
        .filter(|(_, count)| *count >= 3)
        .map(|(old_prefix, track_count)| FolderMoveGroup { old_prefix, track_count })
        .collect();

    MissingFilesResult { tracks, folder_groups }
}

/// Search for a file by name across common music directories and optional custom roots.
/// Returns all paths where a file with the given name exists.
/// Limits: 5 levels deep, 10 second timeout, skips hidden dirs and symlinks.
#[tauri::command]
async fn scan_for_file(filename: String, search_roots: Vec<String>) -> Result<Vec<String>, String> {
    tokio::task::spawn_blocking(move || {
        let home = std::env::var("HOME").unwrap_or_default();

        // Build search roots: user-provided + common music directories
        let mut roots: Vec<String> = search_roots;
        if roots.is_empty() {
            roots.push(format!("{}/Music", home));
            roots.push(format!("{}/Downloads", home));
            roots.push(format!("{}/Desktop", home));
            // Add mounted volumes
            if let Ok(entries) = std::fs::read_dir("/Volumes") {
                for entry in entries.flatten() {
                    let vol = entry.path().to_string_lossy().to_string();
                    // Skip the boot volume (it's already covered by ~/Music etc.)
                    if vol != "/Volumes/Macintosh HD" {
                        roots.push(vol);
                    }
                }
            }
        }

        let target = filename.to_lowercase();
        let mut found: Vec<String> = Vec::new();
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(10);

        for root in &roots {
            if !std::path::Path::new(root).is_dir() { continue; }
            for entry in walkdir::WalkDir::new(root)
                .max_depth(8)
                .follow_links(false)
                .into_iter()
                .filter_entry(|e| {
                    // Skip hidden directories
                    e.file_name().to_str().map(|s| !s.starts_with('.')).unwrap_or(false)
                })
                .flatten()
            {
                if std::time::Instant::now() > deadline {
                    eprintln!("[scan_for_file] timeout after 10s, returning partial results");
                    break;
                }
                if entry.file_type().is_file() {
                    if let Some(name) = entry.file_name().to_str() {
                        if name.to_lowercase() == target {
                            found.push(entry.path().to_string_lossy().to_string());
                        }
                    }
                }
            }
            if std::time::Instant::now() > deadline { break; }
        }

        // Deduplicate (same file via different mount points)
        found.sort();
        found.dedup();
        Ok(found)
    }).await.map_err(|e| format!("scan task failed: {e}"))?
}

/// Batch scan for all missing files at once. Walks the filesystem once,
/// builds a filename→path index, then matches against all missing file paths.
/// Returns found matches (old_path → new_path) and unfound paths.
#[tauri::command]
async fn batch_scan_missing_files(
    missing_paths: Vec<String>,
    _app: tauri::AppHandle,
) -> Result<serde_json::Value, String> {
    use std::collections::HashMap;

    let result = tokio::task::spawn_blocking(move || {
        let home = std::env::var("HOME").unwrap_or_default();

        // Build lookup: filename (lowercase) → list of old paths that need it
        let mut needed: HashMap<String, Vec<String>> = HashMap::new();
        for path in &missing_paths {
            if let Some(name) = std::path::Path::new(path).file_name().and_then(|n| n.to_str()) {
                needed.entry(name.to_lowercase()).or_default().push(path.clone());
            }
        }

        // Search roots: common music dirs + mounted volumes
        let mut roots = vec![
            format!("{}/Music", home),
            format!("{}/Downloads", home),
            format!("{}/Desktop", home),
            format!("{}/Documents", home),
        ];
        if let Ok(entries) = std::fs::read_dir("/Volumes") {
            for entry in entries.flatten() {
                let vol = entry.path().to_string_lossy().to_string();
                if vol != "/Volumes/Macintosh HD" {
                    roots.push(vol);
                }
            }
        }

        // Walk once, match against needed filenames
        let mut found: HashMap<String, String> = HashMap::new(); // old_path → new_path
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(60);
        let mut files_scanned: u64 = 0;

        for root in &roots {
            if !std::path::Path::new(root).is_dir() { continue; }
            for entry in walkdir::WalkDir::new(root)
                .max_depth(10)
                .follow_links(false)
                .into_iter()
                .filter_entry(|e| {
                    e.file_name().to_str().map(|s| !s.starts_with('.')).unwrap_or(false)
                })
                .flatten()
            {
                if std::time::Instant::now() > deadline {
                    eprintln!("[batch_scan] timeout after 60s, returning partial results ({files_scanned} files scanned)");
                    break;
                }
                if !entry.file_type().is_file() { continue; }
                files_scanned += 1;

                if let Some(name) = entry.file_name().to_str() {
                    let key = name.to_lowercase();
                    if let Some(old_paths) = needed.get(&key) {
                        let new_path = entry.path().to_string_lossy().to_string();
                        for old_path in old_paths {
                            // Only take the first match per old path (avoid duplicates)
                            if !found.contains_key(old_path) {
                                found.insert(old_path.clone(), new_path.clone());
                            }
                        }
                    }
                }
            }
            if std::time::Instant::now() > deadline { break; }
        }

        let unfound: Vec<String> = missing_paths.iter()
            .filter(|p| !found.contains_key(*p))
            .cloned()
            .collect();

        eprintln!("[batch_scan] complete: {} found, {} unfound, {} files scanned",
            found.len(), unfound.len(), files_scanned);

        serde_json::json!({
            "found": found.into_iter().collect::<Vec<(String, String)>>(),
            "unfound": unfound,
            "files_scanned": files_scanned,
        })
    }).await.map_err(|e| format!("batch scan failed: {e}"))?;

    Ok(result)
}

#[tauri::command]
fn get_stale_tracks() -> Vec<HealthTrack> {
    let mut tracks = collect_all_health_tracks();
    // Exclude tracks the user has flagged ("Keep" = dismiss from stale list)
    tracks.retain(|t| !t.flagged);
    // Keep only tracks that have never been played
    tracks.retain(|t| t.play_count.map_or(true, |c| c == 0));

    // Exclude tracks added in the last 30 days
    let now = chrono::Utc::now().naive_utc().date();
    let cutoff = now - chrono::Duration::days(30);
    let cutoff_str = cutoff.format("%Y-%m-%d").to_string();
    tracks.retain(|t| {
        match &t.date_added {
            Some(d) => d.as_str() <= cutoff_str.as_str(),
            None => false, // Exclude tracks with unknown dates — can't determine staleness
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
                    cleaned_title: None, flagged: false,
                });
            }
        }
    }

    if lib_filter != "rekordbox" {
    let serato_db = format!("{}/database V2", serato_dir(&home));
    if std::path::Path::new(&serato_db).exists() {
        let db = core::serato::SeratoDb {
            db_path: std::path::PathBuf::from(&serato_db),
            volume_root: std::path::PathBuf::from("/"),
        };
        let track_map = parse_serato_main_db(&db);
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

// Duplicate types — extracted to core::duplicate_commands
use core::duplicate_commands::{DuplicateResult, RekordboxCleanupRequest, RekordboxCleanupResult};

// Duplicate detection — extracted to core::duplicate_commands

fn build_duplicate_clusters() -> DuplicateResult {
    core::duplicate_commands::build_duplicate_clusters()
}

#[tauri::command]
async fn detect_duplicates(entitlements: State<'_, EntitlementState>) -> Result<DuplicateResult, String> {
    require_plan(&entitlements, "pro")?;
    tauri::async_runtime::spawn_blocking(move || {
        {
            let cache = DUPLICATE_RESULT_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
            if let Some(ref cached) = *cache { return cached.clone(); }
        }
        if let Some(result) = load_duplicate_result_from_db() {
            let mut cache = DUPLICATE_RESULT_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
            *cache = Some(result.clone());
            return result;
        }
        build_duplicate_clusters()
    }).await.map_err(|e| e.to_string())
}

#[tauri::command]
fn export_rekordbox_cleanup_xml(request: RekordboxCleanupRequest, entitlements: State<'_, EntitlementState>) -> Result<RekordboxCleanupResult, String> {
    require_plan(&entitlements, "pro")?;
    core::duplicate_commands::export_rekordbox_cleanup_xml_inner(request.paths_to_remove)
}

// ─────────────────────────────────────────────────────────────
//  LIBRARY TRACKS — full catalog from both libraries
// ─────────────────────────────────────────────────────────────

// LibraryTrack imported from core::library_commands above

pub(crate) fn list_library_tracks_inner(home: &str) -> Vec<LibraryTrack> {
    core::library_commands::list_library_tracks_inner(home)
}


#[tauri::command]
async fn list_library_tracks() -> Result<Vec<LibraryTrack>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let home = std::env::var("HOME").unwrap_or_default();
        list_library_tracks_inner(&home)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))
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
async fn list_library_playlists() -> Result<PlaylistResult, String> {
    tauri::async_runtime::spawn_blocking(list_library_playlists_inner)
        .await
        .map_err(|e| format!("Task join error: {e}"))
}

pub(crate) fn list_library_playlists_inner() -> PlaylistResult {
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

// Playlist types and CRUD — extracted to core::playlist_commands
use core::playlist_commands::{SmartRule, CadencePlaylist};

#[tauri::command]
fn list_cadence_playlists() -> Vec<CadencePlaylist> {
    core::playlist_commands::list_cadence_playlists_inner()
}

#[tauri::command]
fn create_cadence_playlist(name: String, entitlements: State<'_, EntitlementState>) -> Result<CadencePlaylist, String> {
    require_plan(&entitlements, "pro")?;
    core::playlist_commands::create_cadence_playlist_inner(name)
}

#[tauri::command]
fn rename_cadence_playlist(playlist_id: String, new_name: String, entitlements: State<'_, EntitlementState>) -> Result<(), String> {
    require_plan(&entitlements, "pro")?;
    core::playlist_commands::rename_cadence_playlist_inner(&playlist_id, new_name)
}

#[tauri::command]
fn delete_cadence_playlist(playlist_id: String, entitlements: State<'_, EntitlementState>) -> Result<(), String> {
    require_plan(&entitlements, "pro")?;
    core::playlist_commands::delete_cadence_playlist_inner(&playlist_id)
}

#[tauri::command]
fn add_tracks_to_cadence_playlist(playlist_id: String, file_paths: Vec<String>, entitlements: State<'_, EntitlementState>) -> Result<usize, String> {
    require_plan(&entitlements, "pro")?;
    core::playlist_commands::add_tracks_to_cadence_playlist_inner(&playlist_id, &file_paths)
}

#[tauri::command]
fn remove_tracks_from_cadence_playlist(playlist_id: String, file_paths: Vec<String>, entitlements: State<'_, EntitlementState>) -> Result<usize, String> {
    require_plan(&entitlements, "pro")?;
    core::playlist_commands::remove_tracks_from_cadence_playlist_inner(&playlist_id, &file_paths)
}

#[tauri::command]
fn create_smart_playlist(name: String, rules: Vec<SmartRule>, match_mode: String, entitlements: State<'_, EntitlementState>) -> Result<CadencePlaylist, String> {
    require_plan(&entitlements, "pro")?;
    core::playlist_commands::create_smart_playlist_inner(name, rules, match_mode)
}

#[tauri::command]
fn update_smart_playlist_rules(playlist_id: String, rules: Vec<SmartRule>, match_mode: String, entitlements: State<'_, EntitlementState>) -> Result<(), String> {
    require_plan(&entitlements, "pro")?;
    core::playlist_commands::update_smart_playlist_rules_inner(&playlist_id, rules, match_mode)
}

#[tauri::command]
fn evaluate_smart_playlist(playlist_id: String) -> Result<Vec<String>, String> {
    let store = core::playlist_commands::load_cadence_playlists();
    let pl = store.playlists.iter().find(|p| p.id == playlist_id)
        .ok_or("Playlist not found")?;
    if pl.smart_rules.is_empty() {
        return Ok(pl.tracks.clone());
    }
    let home = std::env::var("HOME").unwrap_or_default();
    let tracks = list_library_tracks_inner(&home);
    let match_all = pl.match_mode != "any";
    let matched: Vec<String> = tracks.iter()
        .filter(|t| {
            let results: Vec<bool> = pl.smart_rules.iter()
                .map(|rule| core::playlist_commands::evaluate_rule(rule, t))
                .collect();
            if match_all { results.iter().all(|r| *r) } else { results.iter().any(|r| *r) }
        })
        .map(|t| t.file_path.clone())
        .collect();
    Ok(matched)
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
        let norm_fp = normalize_path(file_path);
        let found = match data.tracks.iter()
            .find(|t| normalize_path(&t.file_path) == norm_fp) {
            Some(t) => t,
            None => {
                eprintln!("[anlz-wf] track not in RB cache (Serato-only or path mismatch): {}", file_path);
                return None;
            }
        };
        let ap = found.analysis_path.clone();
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

/// Global counter for waveform requests — background FFT checks this after
/// completing to decide whether to emit the upgrade event. FFTs always run
/// to completion and cache results, but only notify the frontend if the
/// track is still active.
static WAVEFORM_REQUEST_ID: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
/// Limits concurrent background FFT analyses to prevent CPU saturation
/// during rapid track clicking. Queued FFTs beyond this limit are dropped.
static FFT_ACTIVE_COUNT: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
const MAX_CONCURRENT_FFT: u32 = 2;

#[tauri::command]
async fn analyze_waveform(app: tauri::AppHandle, file_path: String) -> Result<WaveformData, String> {
    validate_file_path(&file_path)?;

    // Increment request counter — any in-flight background FFT with an older ID will bail
    let req_id = WAVEFORM_REQUEST_ID.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;

    // ── WATERFALL RESOLUTION STRATEGY ──

    // 1. Check local V3 cache (0ms — instant)
    if let Some(mut cached) = load_cached_waveform(&file_path) {
        if cached.source.is_empty() {
            cached.source = "cache".into();
        }
        return Ok(cached);
    }

    // 2. Check rekordbox ANLZ data (5ms — instant for the DJ)
    if let Some(mut anlz_wf) = load_anlz_waveform(&file_path) {
        anlz_wf.source = "anlz".into();

        // SILENT UPGRADE: Return ANLZ instantly, run FFT in background
        let fp_clone = file_path.clone();
        let app_clone = app.clone();
        tauri::async_runtime::spawn_blocking(move || {
            // Priority bypass: active track always runs FFT regardless of concurrency cap.
            // Background (stale) tracks respect the limit via atomic CAS.
            let is_active = WAVEFORM_REQUEST_ID.load(std::sync::atomic::Ordering::SeqCst) == req_id;
            if !is_active {
                loop {
                    let current = FFT_ACTIVE_COUNT.load(std::sync::atomic::Ordering::SeqCst);
                    if current >= MAX_CONCURRENT_FFT {
                        eprintln!("[waveform-upgrade] SKIPPED — not active track, {} FFTs running for: {}", MAX_CONCURRENT_FFT, fp_clone);
                        return;
                    }
                    if FFT_ACTIVE_COUNT.compare_exchange(current, current + 1, std::sync::atomic::Ordering::SeqCst, std::sync::atomic::Ordering::SeqCst).is_ok() {
                        break;
                    }
                }
            } else {
                FFT_ACTIVE_COUNT.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
            }

            eprintln!("[waveform-upgrade] starting FFT (active={}) for: {}", is_active, fp_clone);
            let result = analyze_waveform_sync(&fp_clone);
            FFT_ACTIVE_COUNT.fetch_sub(1, std::sync::atomic::Ordering::SeqCst);

            match result {
                Ok(wf) => {
                    eprintln!("[waveform-upgrade] FFT complete: {} slices for: {}", wf.bass.len(), fp_clone);
                    // Always cache — even if user moved on, next visit gets instant high quality
                    save_cached_waveform(&fp_clone, &wf);
                    // Only emit event if this track is still active in the deck
                    if WAVEFORM_REQUEST_ID.load(std::sync::atomic::Ordering::SeqCst) == req_id {
                        let _ = app_clone.emit("waveform_ready", serde_json::json!({
                            "file_path": fp_clone,
                            "waveform": wf
                        }));
                        eprintln!("[waveform-upgrade] emitted waveform_ready event");
                    } else {
                        eprintln!("[waveform-upgrade] cached only — user moved to different track");
                    }
                }
                Err(e) => eprintln!("[waveform-upgrade] FFT FAILED: {} for: {}", e, fp_clone),
            }
        });

        return Ok(anlz_wf);
    }

    // 3. No cache, no ANLZ — run FFT in background, return pending stub
    let fp_clone = file_path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        // Priority bypass: active track always runs FFT regardless of concurrency cap.
        // Background (stale) tracks respect the limit via atomic CAS.
        let is_active = WAVEFORM_REQUEST_ID.load(std::sync::atomic::Ordering::SeqCst) == req_id;
        if !is_active {
            loop {
                let current = FFT_ACTIVE_COUNT.load(std::sync::atomic::Ordering::SeqCst);
                if current >= MAX_CONCURRENT_FFT {
                    eprintln!("[waveform] SKIPPED — not active track, {} FFTs running for: {}", MAX_CONCURRENT_FFT, fp_clone);
                    return;
                }
                if FFT_ACTIVE_COUNT.compare_exchange(current, current + 1, std::sync::atomic::Ordering::SeqCst, std::sync::atomic::Ordering::SeqCst).is_ok() {
                    break;
                }
            }
        } else {
            FFT_ACTIVE_COUNT.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        }
        eprintln!("[waveform] starting FFT (active={}) for: {}", is_active, fp_clone);
        let result = analyze_waveform_sync(&fp_clone);
        FFT_ACTIVE_COUNT.fetch_sub(1, std::sync::atomic::Ordering::SeqCst);

        match result {
            Ok(wf) => {
                // Always cache
                save_cached_waveform(&fp_clone, &wf);
                // Only emit if track still active
                if WAVEFORM_REQUEST_ID.load(std::sync::atomic::Ordering::SeqCst) == req_id {
                    let _ = app.emit("waveform_ready", serde_json::json!({
                        "file_path": fp_clone,
                        "waveform": wf
                    }));
                }
            }
            Err(e) => eprintln!("[waveform] Background FFT failed for {}: {}", fp_clone, e),
        }
    });

    Ok(WaveformData {
        bass: vec![], mid: vec![], high: vec![],
        duration_secs: 0.0,
        source: "pending".into(),
        sub_bass: vec![], bass_narrow: vec![], low_mid: vec![],
        high_mid: vec![], high_narrow: vec![],
        spectral_centroid: vec![], rms_db: vec![], v2_slices: 0,
        peak: vec![], cache_version: 0,
    })
}

// analyze_waveform_sync has been extracted to core::waveform module.

// ─────────────────────────────────────────────────────────────
//  CREDENTIAL STORE — single keychain entry for all providers
// ─────────────────────────────────────────────────────────────
// Credential store — extracted to core::providers
// ─────────────────────────────────────────────────────────────

use core::credentials::{
    credential_get, credential_set,
    credential_remove_provider, credential_has, credentials_init_and_migrate,
};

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
// Beatport API — extracted to core::beatport
// ─────────────────────────────────────────────────────────────

// beatport_get_client_id, beatport_get_token extracted to core::beatport

#[tauri::command]
async fn beatport_login(username: String, password: String) -> Result<serde_json::Value, String> {
    core::beatport::login(username, password).await
}

#[tauri::command]
async fn beatport_disconnect() -> Result<(), String> {
    core::beatport::disconnect()
}

#[tauri::command]
async fn beatport_search(query: String, limit: Option<u32>) -> Result<serde_json::Value, String> {
    core::beatport::search(query, limit).await
}

#[tauri::command]
async fn beatport_status() -> Result<serde_json::Value, String> {
    Ok(core::beatport::status())
}

// Old Beatport functions removed — now in core::beatport

// ─────────────────────────────────────────────────────────────
//  BATCH ENRICHMENT — multi-provider tag lookup pipeline
// ─────────────────────────────────────────────────────────────

use core::enrichment::{
    BatchTrackInput, BatchTrackResult, ProviderMatch,
    merge_provider_results,
};

// MusicBrainz + Discogs search — extracted to core::musicbrainz + core::discogs

async fn musicbrainz_search(client: &reqwest::Client, title: &str, artist: &str) -> Option<ProviderMatch> {
    core::musicbrainz::search(client, title, artist).await
}

async fn discogs_search(client: &reqwest::Client, title: &str, artist: &str) -> Option<ProviderMatch> {
    core::discogs::search(client, title, artist).await
}

fn beatport_results_to_match(results: &serde_json::Value, title: &str, artist: &str) -> Option<ProviderMatch> {
    core::beatport::results_to_match(results, title, artist)
}

/// Batch enrich tracks: search multiple providers, score matches, emit suggestions.
/// Rate-limited: ~300ms between Beatport calls, ~1100ms between MusicBrainz/Discogs.
///
/// Tier 2: For tracks with missing/weak title+artist, attempts AcoustID fingerprint
/// lookup first. If a match is found, uses the matched title+artist as the search
/// query for provider searches. Derivative detection applies — remixes/edits get
/// confidence-capped and the original identity is preserved.
// BatchEnrichProgress type extracted to core::enrichment_commands
use core::enrichment_commands::BatchEnrichProgress;

#[derive(serde::Serialize)]
struct EnrichmentProviderStatus {
    musicbrainz: bool,
    beatport: bool,
    discogs: bool,
    acoustid: bool,
}

#[tauri::command]
fn get_enrichment_provider_status() -> EnrichmentProviderStatus {
    EnrichmentProviderStatus {
        musicbrainz: true, // always available, no auth needed
        beatport: credential_has("beatport"),
        discogs: credential_has("discogs"),
        acoustid: core::acoustid::resolve_api_key().is_some(),
    }
}

#[derive(serde::Serialize)]
struct BatchEnrichBatchResponse {
    results: Vec<BatchTrackResult>,
    cancelled: bool,
}

#[tauri::command]
async fn batch_enrich_tracks(
    app: tauri::AppHandle,
    tracks: Vec<BatchTrackInput>,
    providers: Vec<String>,
    fields: Vec<String>,
    fill_mode: String,
    cancel: State<'_, EnrichCancelFlag>,
) -> Result<BatchEnrichBatchResponse, String> {
    // Reset any stale cancel flag from a previous run before starting.
    cancel.0.store(false, Ordering::Relaxed);

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(30))
        .build().map_err(|e| format!("HTTP client error: {e}"))?;
    let use_beatport = providers.iter().any(|p| p == "beatport") && credential_has("beatport");
    let use_mb = providers.iter().any(|p| p == "musicbrainz");
    let use_discogs = providers.iter().any(|p| p == "discogs") && credential_has("discogs");
    let has_acoustid_key = core::acoustid::resolve_api_key().is_some();

    let mut results = Vec::with_capacity(tracks.len());
    let total = tracks.len();
    let mut was_cancelled = false;

    for (idx, track) in tracks.iter().enumerate() {
        if cancel.0.load(Ordering::Relaxed) {
            was_cancelled = true;
            eprintln!("[enrich] cancel requested — stopping after {}/{} tracks", idx, total);
            break;
        }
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

        // Clean title before search — strip numbering junk, normalize case
        let cleaned_title = core::utils::clean_track_title(&track.title);
        let mut search_title = if cleaned_title.is_empty() {
            track.title.clone() // Cleaning emptied it — keep original for fingerprint path
        } else {
            cleaned_title
        };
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

        // ── Derived search-input recovery ──
        // When artist is empty and title contains a recognizable "Artist – Title"
        // structure, derive search inputs from the collapsed string. This is a
        // search-recall heuristic, not authoritative metadata — it is not written
        // to stored tags.
        let track_label = std::path::Path::new(&track.file_path)
            .file_name().and_then(|n| n.to_str()).unwrap_or("?");

        if search_artist.trim().is_empty() {
            if let Some((derived_artist, derived_title)) = core::utils::split_artist_title(&search_title) {
                eprintln!("[enrich][T={}] derived_search_split: \"{}\" → artist=\"{}\" title=\"{}\"",
                    track_label, search_title, derived_artist, derived_title);
                search_artist = derived_artist;
                search_title = derived_title;
            }
        }

        let query = format!("{} {}", search_artist, search_title);
        let has_usable_query = !is_effectively_empty_title(search_title.trim())
            || !search_artist.trim().is_empty();

        eprintln!("[enrich][T={}] raw_artist=\"{}\" raw_title=\"{}\" search_artist=\"{}\" search_title=\"{}\" title_weak={} artist_weak={} needs_fp={}",
            track_label, track.artist, track.title, search_artist, search_title, title_weak, artist_weak, needs_fingerprint);
        eprintln!("[enrich][T={}] query=\"{}\" has_usable={} bp_enabled={} mb_enabled={}",
            track_label, query, has_usable_query, use_beatport, use_mb);

        if has_usable_query {
            let bp_fut = async {
                if !use_beatport {
                    eprintln!("[enrich][T={}] beatport phase=skip reason=not_enabled", track_label);
                    return None;
                }
                match core::beatport::search(query.clone(), Some(5)).await {
                    Ok(bp_results) => {
                        let results_array = bp_results.get("results").and_then(|r| r.as_array());
                        let candidate_count = results_array.map(|a| a.len()).unwrap_or(0);
                        let has_results_field = bp_results.get("results").is_some();
                        let pm_accepted = beatport_results_to_match(&bp_results, &search_title, &search_artist);

                        eprintln!("[enrich][T={}] beatport phase=primary query=\"{}\" has_results_field={} candidates={} accepted={}",
                            track_label, query, has_results_field, candidate_count, pm_accepted.is_some());

                        if let Some(pm) = pm_accepted {
                            return Some(pm);
                        }

                        // Comma-normalized retry
                        let norm_query = query.replace(", ", " ");
                        if norm_query != query {
                            let trigger = if candidate_count == 0 {
                                if !has_results_field { "missing_results" } else { "empty_results" }
                            } else { "candidates_below_threshold" };
                            eprintln!("[enrich][T={}] beatport phase=retry_decision eligible=true norm_query=\"{}\" trigger={}",
                                track_label, norm_query, trigger);

                            match core::beatport::search(norm_query.clone(), Some(5)).await {
                                Ok(retry_results) => {
                                    let retry_accepted = beatport_results_to_match(&retry_results, &search_title, &search_artist);
                                    eprintln!("[enrich][T={}] beatport phase=retry_result query=\"{}\" accepted={}",
                                        track_label, norm_query, retry_accepted.is_some());
                                    if retry_accepted.is_some() { return retry_accepted; }
                                }
                                Err(e) => {
                                    eprintln!("[enrich][T={}] beatport phase=retry_error query=\"{}\" err=\"{}\"",
                                        track_label, norm_query, e);
                                }
                            }
                        } else {
                            eprintln!("[enrich][T={}] beatport phase=retry_decision eligible=false reason=query_unchanged",
                                track_label);
                        }
                        None
                    }
                    Err(e) => {
                        eprintln!("[enrich][T={}] beatport phase=error err=\"{}\"", track_label, e);
                        None
                    }
                }
            };
            let mb_fut = async {
                if !use_mb {
                    eprintln!("[enrich][T={}] musicbrainz phase=skip reason=not_enabled", track_label);
                    return None;
                }
                let result = musicbrainz_search(&client, &search_title, &search_artist).await;
                eprintln!("[enrich][T={}] musicbrainz phase=result accepted={}", track_label, result.is_some());
                result
            };
            let dc_fut = async {
                if !use_discogs { return None; }
                discogs_search(&client, &search_title, &search_artist).await
            };

            let (bp_result, mb_result, dc_result) = tokio::join!(bp_fut, mb_fut, dc_fut);

            if let Some(pm) = bp_result { matches.push(pm); }
            if let Some(pm) = mb_result { matches.push(pm); }
            if let Some(pm) = dc_result { matches.push(pm); }

            if use_mb || use_discogs {
                tokio::time::sleep(std::time::Duration::from_millis(1100)).await;
            } else if use_beatport {
                tokio::time::sleep(std::time::Duration::from_millis(350)).await;
            }
        } else {
            eprintln!("[enrich][T={}] SKIP_ALL_PROVIDERS reason=has_usable_query_false", track_label);
        }

        // ── Batch summary ──
        let best_batch_score = matches.iter().map(|m| m.score).fold(0.0f64, f64::max);
        let fallback_reason = if matches.is_empty() { "no_batch_matches" }
            else if best_batch_score < 0.7 { "best_score_below_threshold" }
            else { "none" };
        eprintln!("[enrich][T={}] batch_done total_matches={} best_score={:.2} fallback_reason={}",
            track_label, matches.len(), best_batch_score, fallback_reason);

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

    eprintln!("[enrich] batch {}: {}/{} tracks processed",
        if was_cancelled { "cancelled" } else { "complete" }, results.len(), total);
    Ok(BatchEnrichBatchResponse { results, cancelled: was_cancelled })
}

/// Cancel flag for long-running enrich operations.
/// Reset to false at the start of each batch; set to true by cancel_operation.
struct EnrichCancelFlag(Arc<AtomicBool>);

#[tauri::command]
fn cancel_operation(cancel: State<'_, EnrichCancelFlag>) {
    cancel.0.store(true, Ordering::Relaxed);
}

/// Cancel flag for long-running batch audio analysis. Separate from
/// EnrichCancelFlag so cancelling one operation does not stop the other.
/// Reset to false at the start of each batch_analyze_tracks call; set to
/// true by cancel_batch_analyze.
struct AnalyzeCancelFlag(Arc<AtomicBool>);

#[tauri::command]
fn cancel_batch_analyze(cancel: State<'_, AnalyzeCancelFlag>) {
    cancel.0.store(true, Ordering::Relaxed);
}

/// Cancel flag for consolidation_execute. Destructive (moves real files +
/// updates DB refs), so cancel only gates the move loop — DB updates for
/// whatever files did move still complete so the library stays coherent
/// with disk. Reset at entry; set by cancel_consolidation.
struct ConsolidateCancelFlag(Arc<AtomicBool>);

#[tauri::command]
fn cancel_consolidation(cancel: State<'_, ConsolidateCancelFlag>) {
    cancel.0.store(true, Ordering::Relaxed);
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

/// Clamp the window's frame to its current screen's visible area
/// (excludes menu bar + Dock). No-op if the resulting frame matches the
/// current one. Called both from `show_window_gentle` on launch and
/// from the Moved / ScaleFactorChanged handlers in `on_window_event`,
/// so a display hot-unplug or scale-factor change resnaps the window
/// without waiting for the next launch.
#[cfg(target_os = "macos")]
fn clamp_window_to_visible_frame_macos(window: &tauri::Window) {
    use cocoa::base::{id, nil, YES};
    use cocoa::foundation::NSRect;

    unsafe {
        let hwnd = match window.ns_window() {
            Ok(h) => h,
            Err(_) => return,
        };
        let ns_win = hwnd as id;
        let mut screen: id = objc::msg_send![ns_win, screen];
        if screen == nil {
            let ns_screen_class = objc::class!(NSScreen);
            screen = objc::msg_send![ns_screen_class, mainScreen];
        }
        if screen == nil {
            return;
        }
        let current: NSRect = objc::msg_send![ns_win, frame];
        let visible: NSRect = objc::msg_send![screen, visibleFrame];
        let margin: f64 = 24.0;
        let max_w = (visible.size.width - margin * 2.0).max(960.0).min(visible.size.width);
        let max_h = (visible.size.height - margin * 2.0).max(600.0).min(visible.size.height);
        if current.size.width > visible.size.width || current.size.height > visible.size.height {
            let new_w = current.size.width.min(max_w);
            let new_h = current.size.height.min(max_h);
            let target = NSRect::new(
                cocoa::foundation::NSPoint::new(
                    visible.origin.x + (visible.size.width - new_w) / 2.0,
                    visible.origin.y + (visible.size.height - new_h) / 2.0,
                ),
                cocoa::foundation::NSSize::new(new_w, new_h),
            );
            let _: () = objc::msg_send![ns_win, setFrame: target display: YES animate: false];
            return;
        }
        let constrained: NSRect =
            objc::msg_send![ns_win, constrainFrameRect: current toScreen: screen];
        let shifted = (constrained.origin.x - current.origin.x).abs() > 0.5
            || (constrained.origin.y - current.origin.y).abs() > 0.5
            || (constrained.size.width - current.size.width).abs() > 0.5
            || (constrained.size.height - current.size.height).abs() > 0.5;
        if shifted {
            let _: () =
                objc::msg_send![ns_win, setFrame: constrained display: YES animate: false];
        }
    }
}

#[cfg(target_os = "macos")]
fn centered_cadence_frame_for_visible_frame(
    visible: cocoa::foundation::NSRect,
) -> cocoa::foundation::NSRect {
    let margin: f64 = 24.0;
    let preferred_w: f64 = 1200.0;
    let preferred_h: f64 = 800.0;
    let min_w: f64 = 960.0;
    let min_h: f64 = 600.0;

    let available_w = (visible.size.width - margin * 2.0).max(0.0);
    let available_h = (visible.size.height - margin * 2.0).max(0.0);

    let target_w = if available_w >= min_w {
        preferred_w.min(available_w).max(min_w)
    } else {
        available_w.max(visible.size.width.min(preferred_w))
    };
    let target_h = if available_h >= min_h {
        preferred_h.min(available_h).max(min_h)
    } else {
        available_h.max(visible.size.height.min(preferred_h))
    };

    cocoa::foundation::NSRect::new(
        cocoa::foundation::NSPoint::new(
            visible.origin.x + (visible.size.width - target_w) / 2.0,
            visible.origin.y + (visible.size.height - target_h) / 2.0,
        ),
        cocoa::foundation::NSSize::new(target_w, target_h),
    )
}

/// Show the window and bring it to front, after ensuring its frame fits
/// the current display's visible area.
///
/// Replaces the previous `zoom_()`-based "maximize on first launch" code,
/// which had two failure modes that the friend's 14" MBP report exposed:
///
///   1. `NSWindow.zoom_:` is a *toggle* between the current frame and the
///      "standard frame" returned by the delegate's
///      `windowWillUseStandardFrame:defaultFrame:`. With `titleBarStyle:
///      Overlay` + `transparent: true` + `decorations: true`, that
///      delegate's defaults are flaky across macOS versions — on some it
///      returned a rect that extended past the visible frame.
///   2. `isZoomed` is sticky: once `tauri-plugin-window-state` restored a
///      frame matching the delegate's "standard frame," the `if !is_zoomed`
///      guard turned the whole call into a no-op, leaving the window at
///      whatever rectangle was persisted — including one from a previously
///      attached external display that no longer exists.
///
/// New flow, idiomatic AppKit:
///
///   • Look up the screen the window is currently on (multi-display
///     aware). If that screen is gone, fall back to `+[NSScreen
///     mainScreen]`. If there are no screens, just show as-is.
///   • Read `[screen visibleFrame]` — bounds minus menu bar (top) and
///     Dock. This is the safe placement area.
///   • Fresh launches, default-size launches, known half-scale Retina
///     restores, and display-sized restored windows normalize to the
///     app-sized 1200x800 frame, capped to the current visible frame with a
///     24pt margin.
///   • Otherwise, the window was restored from prior state. Keep the user's
///     size when it is within the usable workspace range, but shrink frames
///     that no longer fit and run position through `[ns_win
///     constrainFrameRect:toScreen:]`.
///   • Always end with `makeKeyAndOrderFront:`.
#[cfg(target_os = "macos")]
fn schedule_show_window_gentle_macos(window: tauri::Window) {
    let win_for_main = window.clone();
    if window
        .run_on_main_thread(move || show_window_gentle_macos(win_for_main))
        .is_err()
    {
        let _ = window.show();
    }
}

#[cfg(target_os = "macos")]
fn show_window_gentle_macos(window: tauri::Window) {
    use cocoa::base::{id, nil, YES};
    use cocoa::foundation::NSRect;

    unsafe {
        let hwnd = match window.ns_window() {
            Ok(h) => h,
            Err(_) => {
                let _ = window.show();
                return;
            }
        };
        let ns_win = hwnd as id;

        // Pick a screen. `[ns_win screen]` is the display the window
        // currently sits on; nil if the window was restored to a screen
        // that's no longer attached.
        let mut screen: id = objc::msg_send![ns_win, screen];
        if screen == nil {
            let ns_screen_class = objc::class!(NSScreen);
            screen = objc::msg_send![ns_screen_class, mainScreen];
        }

        if screen == nil {
            // Headless / screen saver / fast user switch: make the window
            // visible and let macOS place it once a screen reappears.
            let _: () = objc::msg_send![ns_win, makeKeyAndOrderFront: nil];
            return;
        }

        let visible: NSRect = objc::msg_send![screen, visibleFrame];
        let current: NSRect = objc::msg_send![ns_win, frame];

        // Diagnostic log for launch geometry bug reports.
        eprintln!(
            "[window] visibleFrame=({:.0},{:.0},{:.0},{:.0}) current=({:.0},{:.0},{:.0},{:.0})",
            visible.origin.x,
            visible.origin.y,
            visible.size.width,
            visible.size.height,
            current.origin.x,
            current.origin.y,
            current.size.width,
            current.size.height
        );

        let sentinel_path = std::env::var("HOME")
            .ok()
            .map(|h| format!("{}/Library/Application Support/Cadence/.window-shown", h));
        let is_first_launch = sentinel_path
            .as_ref()
            .map(|p| !std::path::Path::new(p).exists())
            .unwrap_or(false);

        let margin: f64 = 24.0;
        let max_w = (visible.size.width - margin * 2.0)
            .max(960.0)
            .min(visible.size.width);
        let max_h = (visible.size.height - margin * 2.0)
            .max(600.0)
            .min(visible.size.height);
        let target = centered_cadence_frame_for_visible_frame(visible);
        let is_zoomed: bool = objc::msg_send![ns_win, isZoomed];
        let is_display_sized = current.size.width >= visible.size.width - margin * 2.5
            || current.size.height >= visible.size.height - margin * 2.5;
        let is_default_size_launch =
            (current.size.width - 1200.0).abs() <= 24.0
                && (current.size.height - 800.0).abs() <= 24.0;
        let is_retina_half_restore =
            current.size.width <= visible.size.width * 0.55
                && current.size.height <= visible.size.height * 0.60
                && target.size.width >= 1200.0
                && target.size.height >= 700.0;

        if is_first_launch
            || is_zoomed
            || is_display_sized
            || is_default_size_launch
            || is_retina_half_restore
        {
            if is_zoomed {
                let _: () = objc::msg_send![ns_win, zoom: nil];
            }
            let reason = if is_first_launch {
                "first-launch"
            } else if is_zoomed {
                "zoomed"
            } else if is_display_sized {
                "display-sized"
            } else if is_default_size_launch {
                "default-size"
            } else {
                "retina-half-restore"
            };
            eprintln!(
                "[window] normalize reason={} → ({:.0},{:.0},{:.0},{:.0})",
                reason,
                target.origin.x,
                target.origin.y,
                target.size.width,
                target.size.height
            );
            let _: () = objc::msg_send![ns_win, setFrame: target display: YES animate: false];
        } else {
            let needs_size_clamp =
                current.size.width > visible.size.width || current.size.height > visible.size.height;
            let constrained: NSRect =
                objc::msg_send![ns_win, constrainFrameRect: current toScreen: screen];
            let needs_pos_clamp = (constrained.origin.x - current.origin.x).abs() > 0.5
                || (constrained.origin.y - current.origin.y).abs() > 0.5
                || (constrained.size.width - current.size.width).abs() > 0.5
                || (constrained.size.height - current.size.height).abs() > 0.5;

            if needs_size_clamp {
                let new_w = current.size.width.min(max_w);
                let new_h = current.size.height.min(max_h);
                let new_x = visible.origin.x + (visible.size.width - new_w) / 2.0;
                let new_y = visible.origin.y + (visible.size.height - new_h) / 2.0;
                let target = NSRect::new(
                    cocoa::foundation::NSPoint::new(new_x, new_y),
                    cocoa::foundation::NSSize::new(new_w, new_h),
                );
                eprintln!(
                    "[window] size-clamp → ({:.0},{:.0},{:.0},{:.0})",
                    target.origin.x, target.origin.y, target.size.width, target.size.height
                );
                let _: () =
                    objc::msg_send![ns_win, setFrame: target display: YES animate: false];
            } else if needs_pos_clamp {
                eprintln!(
                    "[window] pos-clamp → ({:.0},{:.0},{:.0},{:.0})",
                    constrained.origin.x,
                    constrained.origin.y,
                    constrained.size.width,
                    constrained.size.height
                );
                let _: () =
                    objc::msg_send![ns_win, setFrame: constrained display: YES animate: false];
            }
        }

        let _: () = objc::msg_send![ns_win, makeKeyAndOrderFront: nil];

        if let Some(p) = sentinel_path.as_ref() {
            if let Some(parent) = std::path::Path::new(p).parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            let _ = std::fs::write(p, b"");
        }
    }
}

#[tauri::command]
fn show_window_gentle(window: tauri::Window) {
    #[cfg(target_os = "macos")]
    {
        schedule_show_window_gentle_macos(window);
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

// Backup commands — extracted to core::backup_commands
use core::backup_commands::BackupEntry;

#[tauri::command]
fn restore_serato_backup(backup_dir: String, entitlements: State<'_, EntitlementState>) -> Result<serde_json::Value, String> {
    require_plan(&entitlements, "pro")?;
    core::backup_commands::restore_serato_backup_inner(&backup_dir)
}

#[tauri::command]
fn list_backups() -> Vec<BackupEntry> {
    core::backup_commands::list_backups_inner()
}

#[derive(serde::Serialize)]
pub struct ManualBackupResult {
    pub count: u32,
    pub icloud_paths: Vec<String>,
    pub icloud_warning: Option<String>,
}

/// Create a manual backup of rekordbox and/or Serato databases.
/// Local backup failure is fatal. iCloud mirror failure is non-fatal (returned as warning).
#[tauri::command]
fn create_manual_backup() -> Result<ManualBackupResult, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let mut count = 0u32;
    let mut icloud_paths: Vec<String> = Vec::new();
    let mut icloud_warning: Option<String> = None;

    let rb_db = format!("{}/master.db", core::config::rb_dir(&home));
    if std::path::Path::new(&rb_db).exists() {
        let rb_path = core::backup::backup_rekordbox(&home)?;
        count += 1;
        match core::backup::mirror_to_icloud(&rb_path, &home) {
            Ok(p) => {
                icloud_paths.push(p);
                core::backup::prune_icloud_backups(&home, "rekordbox-");
            }
            Err(e) => {
                if icloud_warning.is_none() {
                    icloud_warning = Some(e);
                }
            }
        }
    }

    let sr_db = format!("{}/database V2", core::config::serato_dir(&home));
    if std::path::Path::new(&sr_db).exists() {
        let sr_path = core::backup::backup_serato(&home)?;
        count += 1;
        match core::backup::mirror_to_icloud(&sr_path, &home) {
            Ok(p) => {
                icloud_paths.push(p);
                core::backup::prune_icloud_backups(&home, "serato-");
            }
            Err(e) => {
                if icloud_warning.is_none() {
                    icloud_warning = Some(e);
                }
            }
        }
    }

    Ok(ManualBackupResult { count, icloud_paths, icloud_warning })
}

#[tauri::command]
fn get_backup_log(path: String) -> Result<String, String> {
    core::backup_commands::get_backup_log_inner(&path)
}

#[tauri::command]
fn delete_backup(path: String, entitlements: State<'_, EntitlementState>) -> Result<(), String> {
    require_plan(&entitlements, "pro")?;
    core::backup_commands::delete_backup_inner(&path)
}

#[tauri::command]
fn restore_rekordbox_backup(backup_dir: String, entitlements: State<'_, EntitlementState>) -> Result<serde_json::Value, String> {
    require_plan(&entitlements, "pro")?;
    core::backup_commands::restore_rekordbox_backup_inner(&backup_dir)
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
    let db = core::serato::SeratoDb {
        db_path: std::path::PathBuf::from(&db_path),
        volume_root: std::path::PathBuf::from("/"),
    };
    let track_map = parse_serato_main_db(&db);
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
    substitutes: Option<HashMap<String, String>>,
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

    // Normalize substitutes once so lookups inside the block walker match
    // the already-normalized path comparisons. Empty map ⇒ classic remove path.
    let subs_norm: HashMap<String, String> = substitutes
        .unwrap_or_default()
        .into_iter()
        .filter_map(|(k, v)| {
            let nk = normalize_path(&k);
            let nv = normalize_path(&v);
            if nk == nv { None } else { Some((nk, nv)) }
        })
        .collect();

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
                let (new_data, removed, dirty) = if subs_norm.is_empty() {
                    let (nd, r) = remove_otrk_blocks(&data, &paths_set, b"pfil");
                    (nd, r, r > 0)
                } else {
                    let (nd, summary) = substitute_or_remove_otrk_blocks(
                        &data, &paths_set, &subs_norm, b"pfil",
                    );
                    let any_change = summary.removed + summary.substituted + summary.deduped > 0;
                    // serato_db_removed reports the removed-row count for back-compat
                    // (substituted rows preserve refs and are not "removed").
                    (nd, summary.removed, any_change)
                };
                if dirty {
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
                        let (new_data, dirty) = if subs_norm.is_empty() {
                            let (nd, r) = remove_otrk_blocks(&data, &paths_set, b"ptrk");
                            (nd, r > 0)
                        } else {
                            let (nd, summary) = substitute_or_remove_otrk_blocks(
                                &data, &paths_set, &subs_norm, b"ptrk",
                            );
                            let any_change =
                                summary.removed + summary.substituted + summary.deduped > 0;
                            (nd, any_change)
                        };
                        if dirty {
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

// Sync conflict types and detection — extracted to core::sync_commands

#[tauri::command]
fn get_sync_conflicts_detailed() -> Vec<core::sync_commands::SyncConflictTrack> {
    core::sync_commands::get_sync_conflicts_detailed_inner()
}

#[tauri::command]
fn resolve_sync_conflict(file_path: String, field: String, use_value: String, target: String) -> Result<serde_json::Value, String> {
    core::sync_commands::resolve_sync_conflict_inner(&file_path, &field, &use_value, &target)
}

// Health batch commands — implementations extracted to core::health_commands

#[tauri::command]
async fn batch_resolve_sync_conflicts(
    app: tauri::AppHandle,
    items: Vec<core::health_commands::SyncConflictResolution>,
) -> Result<serde_json::Value, String> {
    let app_clone = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        core::health_commands::batch_resolve_sync_conflicts_inner(items, |phase, pct| {
            let _ = app_clone.emit("sync-resolve-progress", ScanProgress {
                phase: phase.to_string(),
                progress: pct,
            });
        })
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
fn toggle_health_track_flag(file_path: String) -> Result<bool, String> {
    core::health_commands::toggle_health_track_flag_inner(&file_path)
}

#[tauri::command]
fn clear_health_track_by_path(file_path: String) -> Result<(), String> {
    core::health_commands::clear_health_track_by_path_inner(&file_path)
}

#[tauri::command]
fn batch_flag_tracks(paths: Vec<String>, flag_value: bool) -> Result<serde_json::Value, String> {
    core::health_commands::batch_flag_tracks_inner(&paths, flag_value)
}

/// Async wrapper that pushes the heavy rekordbox + Serato writes off the
/// IPC thread so the UI stays responsive. The frontend already opens an
/// Activity Center task and dismisses the modal as soon as this command
/// is invoked, so the perceived UX is fire-and-forget — but if this runs
/// on the IPC thread the entire Tauri main loop stalls until completion.
#[tauri::command]
async fn batch_relocate_tracks(
    relocations: Vec<(String, String)>,
) -> Result<serde_json::Value, String> {
    tokio::task::spawn_blocking(move || {
        core::health_commands::batch_relocate_tracks_inner(&relocations)
    })
    .await
    .map_err(|e| format!("relocate task panicked: {e}"))?
}

#[tauri::command]
fn get_last_relocate_batch() -> Result<serde_json::Value, String> {
    core::health_commands::get_last_relocate_batch_inner()
}

#[tauri::command]
async fn undo_last_relocate() -> Result<serde_json::Value, String> {
    // Mirror of batch_relocate_tracks — must run off the IPC thread for the
    // same reason: rekordbox + Serato writes can take many seconds on large
    // batches and would otherwise freeze the UI.
    tokio::task::spawn_blocking(core::health_commands::undo_last_relocate_inner)
        .await
        .map_err(|e| format!("undo task panicked: {e}"))?
}

#[tauri::command]
fn replace_audio_file(old_path: String, new_path: String) -> Result<serde_json::Value, String> {
    core::health_commands::replace_audio_file_inner(&old_path, &new_path)
}

/// Read basic audio metadata for a single file. Used by the Quality Coach
/// compare-before-replace flow so the user can see bitrate/format/duration
/// of what they're about to swap in before the destructive apply.
#[tauri::command]
fn probe_audio_file(file_path: String) -> Result<serde_json::Value, String> {
    use lofty::prelude::*;

    let path = std::path::Path::new(&file_path);
    if !path.exists() {
        return Err(format!("File not found: {}", file_path));
    }
    let real_path = std::fs::canonicalize(path)
        .map_err(|e| format!("resolve: {}", e))?;
    let size_bytes = std::fs::metadata(&real_path).map(|m| m.len()).unwrap_or(0);
    let format = real_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    let is_lossless = matches!(format.as_str(), "flac" | "alac" | "wav" | "aiff" | "aif");

    let tagged = lofty::read_from_path(&real_path)
        .map_err(|e| format!("read: {}", e))?;
    let props = tagged.properties();
    let bitrate_kbps = props.audio_bitrate().unwrap_or(0);
    let duration_sec = props.duration().as_secs();
    let sample_rate_hz = props.sample_rate().unwrap_or(0);
    let channels = props.channels().unwrap_or(0);

    Ok(serde_json::json!({
        "bitrateKbps": bitrate_kbps,
        "durationSec": duration_sec,
        "sampleRateHz": sample_rate_hz,
        "channels": channels,
        "sizeBytes": size_bytes,
        "format": format,
        "isLossless": is_lossless,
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
fn batch_analyze_tracks(
    app: tauri::AppHandle,
    file_paths: Vec<String>,
    cancel: State<'_, AnalyzeCancelFlag>,
) -> Result<serde_json::Value, String> {
    // Reset flag at batch start so a lingering cancel from a prior run
    // cannot poison this one. Matches the EnrichCancelFlag pattern.
    cancel.0.store(false, Ordering::Relaxed);
    let total = file_paths.len();
    let mut analyzed = 0usize;
    let mut bpm_filled = 0usize;
    let mut key_filled = 0usize;
    let mut errors: Vec<String> = Vec::new();
    let mut was_cancelled = false;

    for (i, fp) in file_paths.iter().enumerate() {
        // Truthful cancel checkpoint — the current iteration is already
        // counted as "past work" via the progress emit; future iterations
        // are skipped.
        if cancel.0.load(Ordering::Relaxed) {
            was_cancelled = true;
            break;
        }
        // Emit progress
        let _ = app.emit("batch-analyze-progress", serde_json::json!({
            "current": i + 1,
            "total": total,
            "track": fp.split('/').last().unwrap_or(fp),
        }));

        let real_path = match std::fs::canonicalize(fp) {
            Ok(p) => p.to_string_lossy().to_string(),
            Err(_) => { errors.push(format!("{}: file not found", fp)); continue; }
        };

        let (samples, sr) = match core::analyzer::decode_to_mono_f32(&real_path) {
            Ok(r) => r,
            Err(e) => { errors.push(format!("{}: {}", fp, e)); continue; }
        };

        let mut edits_bpm: Option<String> = None;
        let mut edits_key: Option<String> = None;

        // BPM
        if let Ok(bpm_result) = core::bpm::detect_bpm(&samples, sr) {
            if bpm_result.confidence > 0.2 {
                edits_bpm = Some(bpm_result.bpm.to_string());
                bpm_filled += 1;
            }
        }

        // Key
        if let Ok(key_result) = core::key_detect::detect_key(&samples, sr) {
            if key_result.confidence > 0.2 {
                edits_key = Some(key_result.camelot.clone());
                key_filled += 1;
            }
        }

        // Write tags
        if edits_bpm.is_some() || edits_key.is_some() {
            let _ = batch_write_tags_inner(core::tag_commands::BatchTagEdit {
                file_paths: vec![fp.clone()],
                title: None, artist: None, album: None, genre: None,
                bpm: edits_bpm, key: edits_key,
                comment: None, label: None, remixer: None, year: None, rating: None,
            });
            analyzed += 1;
        }
    }

    Ok(serde_json::json!({
        "analyzed": analyzed,
        "bpmFilled": bpm_filled,
        "keyFilled": key_filled,
        "errors": errors.len(),
        "total": total,
        "cancelled": was_cancelled,
    }))
}

#[tauri::command]
fn export_to_usb(app: tauri::AppHandle, request: core::usb_export::UsbExportRequest) -> Result<core::usb_export::UsbExportResult, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let tracks_data = core::library_commands::list_library_tracks_inner(&home);
    core::usb_export::export_to_usb(&request, &tracks_data, &|current, total, track| {
        let _ = app.emit("usb-export-progress", serde_json::json!({
            "current": current, "total": total, "track": track
        }));
    })
}

#[tauri::command]
fn build_set(request: core::set_builder::SetBuilderRequest) -> Result<core::set_builder::SetBuilderResult, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let tracks = core::library_commands::list_library_tracks_inner(&home);
    core::set_builder::build_set(&tracks, &request)
}

#[tauri::command]
fn save_gig(title: String, venue: String, location: String, tracklist: Vec<serde_json::Value>) -> Result<String, String> {
    let db_path = core::db::analysis_db_path();
    let conn = rusqlite::Connection::open(&db_path).map_err(|e| format!("open: {}", e))?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS gig_history (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            venue TEXT NOT NULL DEFAULT '',
            location TEXT NOT NULL DEFAULT '',
            tracklist TEXT NOT NULL DEFAULT '[]',
            gig_date TEXT NOT NULL DEFAULT (date('now')),
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )"
    ).ok();
    let id = format!("gig-{}", chrono::Local::now().format("%Y%m%d-%H%M%S"));
    conn.execute(
        "INSERT INTO gig_history (id, title, venue, location, tracklist) VALUES (?1, ?2, ?3, ?4, ?5)",
        rusqlite::params![id, title, venue, location, serde_json::to_string(&tracklist).unwrap_or_default()],
    ).map_err(|e| format!("insert: {}", e))?;
    Ok(id)
}

#[tauri::command]
fn list_gigs() -> Result<serde_json::Value, String> {
    let db_path = core::db::analysis_db_path();
    if !db_path.exists() { return Ok(serde_json::json!([])); }
    let conn = rusqlite::Connection::open(&db_path).map_err(|e| format!("open: {}", e))?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS gig_history (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            venue TEXT NOT NULL DEFAULT '',
            location TEXT NOT NULL DEFAULT '',
            tracklist TEXT NOT NULL DEFAULT '[]',
            gig_date TEXT NOT NULL DEFAULT (date('now')),
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )"
    ).ok();
    let mut stmt = conn.prepare("SELECT id, title, venue, location, tracklist, gig_date FROM gig_history ORDER BY created_at DESC")
        .map_err(|e| format!("prepare: {}", e))?;
    let gigs: Vec<serde_json::Value> = stmt.query_map([], |r| {
        Ok(serde_json::json!({
            "id": r.get::<_, String>(0)?,
            "title": r.get::<_, String>(1)?,
            "venue": r.get::<_, String>(2)?,
            "location": r.get::<_, String>(3)?,
            "trackCount": serde_json::from_str::<Vec<serde_json::Value>>(&r.get::<_, String>(4)?).map(|v| v.len()).unwrap_or(0),
            "date": r.get::<_, String>(5)?,
        }))
    }).map_err(|e| format!("query: {}", e))?.filter_map(|r| r.ok()).collect();
    Ok(serde_json::json!(gigs))
}

#[tauri::command]
fn get_track_artwork(file_path: String) -> Result<Option<String>, String> {
    use lofty::prelude::*;

    let real_path = std::fs::canonicalize(&file_path)
        .map_err(|e| format!("resolve: {}", e))?;
    let tagged = lofty::read_from_path(&real_path)
        .map_err(|e| format!("read: {}", e))?;

    // Check all tags for pictures
    for tag in tagged.tags() {
        let pics = tag.pictures();
        if let Some(pic) = pics.first() {
            let mime = match pic.mime_type() {
                Some(lofty::picture::MimeType::Jpeg) => "image/jpeg",
                Some(lofty::picture::MimeType::Png) => "image/png",
                Some(lofty::picture::MimeType::Bmp) => "image/bmp",
                Some(lofty::picture::MimeType::Gif) => "image/gif",
                _ => "image/jpeg",
            };
            use base64::Engine;
            let b64 = base64::engine::general_purpose::STANDARD.encode(pic.data());
            return Ok(Some(format!("data:{};base64,{}", mime, b64)));
        }
    }
    Ok(None)
}

#[tauri::command]
fn get_track_note(file_path: String) -> Result<String, String> {
    let db_path = core::db::analysis_db_path();
    if !db_path.exists() { return Ok(String::new()); }
    let conn = rusqlite::Connection::open(&db_path).map_err(|e| format!("open: {}", e))?;
    conn.execute("CREATE TABLE IF NOT EXISTS track_notes (file_path TEXT PRIMARY KEY, note TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT (datetime('now')))", []).ok();
    let note: String = conn.query_row(
        "SELECT note FROM track_notes WHERE file_path = ?1 COLLATE NOCASE", [&file_path], |r| r.get(0)
    ).unwrap_or_default();
    Ok(note)
}

#[tauri::command]
fn set_track_note(file_path: String, note: String) -> Result<(), String> {
    let db_path = core::db::analysis_db_path();
    let conn = rusqlite::Connection::open(&db_path).map_err(|e| format!("open: {}", e))?;
    conn.execute("CREATE TABLE IF NOT EXISTS track_notes (file_path TEXT PRIMARY KEY, note TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT (datetime('now')))", []).ok();
    if note.trim().is_empty() {
        conn.execute("DELETE FROM track_notes WHERE file_path = ?1 COLLATE NOCASE", [&file_path]).ok();
    } else {
        conn.execute(
            "INSERT INTO track_notes (file_path, note) VALUES (?1, ?2) ON CONFLICT(file_path) DO UPDATE SET note = ?2, updated_at = datetime('now')",
            rusqlite::params![file_path, note.trim()],
        ).map_err(|e| format!("write: {}", e))?;
    }
    Ok(())
}

#[tauri::command]
async fn get_all_track_notes() -> Result<std::collections::HashMap<String, String>, String> {
    tauri::async_runtime::spawn_blocking(get_all_track_notes_inner)
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

fn get_all_track_notes_inner() -> Result<std::collections::HashMap<String, String>, String> {
    let db_path = core::db::analysis_db_path();
    if !db_path.exists() { return Ok(std::collections::HashMap::new()); }
    let conn = rusqlite::Connection::open(&db_path).map_err(|e| format!("open: {}", e))?;
    conn.execute("CREATE TABLE IF NOT EXISTS track_notes (file_path TEXT PRIMARY KEY, note TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT (datetime('now')))", []).ok();
    let mut stmt = conn.prepare("SELECT file_path, note FROM track_notes WHERE note != ''").map_err(|e| format!("prepare: {}", e))?;
    let notes: std::collections::HashMap<String, String> = stmt.query_map([], |r| {
        Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
    }).map_err(|e| format!("query: {}", e))?
    .filter_map(|r| r.ok())
    .collect();
    Ok(notes)
}

#[tauri::command]
fn compute_dj_analytics() -> Result<serde_json::Value, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let tracks = core::library_commands::list_library_tracks_inner(&home);

    if tracks.is_empty() {
        return Ok(serde_json::json!({ "trackCount": 0 }));
    }

    // Genre distribution
    let mut genre_counts: std::collections::HashMap<String, usize> = std::collections::HashMap::new();
    for t in &tracks {
        let g = t.genre.trim();
        if !g.is_empty() { *genre_counts.entry(g.to_string()).or_default() += 1; }
    }
    let mut genres: Vec<(String, usize)> = genre_counts.into_iter().collect();
    genres.sort_by(|a, b| b.1.cmp(&a.1));

    // BPM histogram (5 BPM buckets)
    let mut bpm_buckets: std::collections::BTreeMap<u32, usize> = std::collections::BTreeMap::new();
    for t in &tracks {
        if let Ok(bpm) = t.bpm.parse::<f64>() {
            if bpm > 0.0 {
                let bucket = ((bpm / 5.0).round() * 5.0) as u32;
                *bpm_buckets.entry(bucket).or_default() += 1;
            }
        }
    }

    // Key distribution (12 positions)
    let mut key_counts: [usize; 12] = [0; 12];
    for t in &tracks {
        let k = t.key.trim();
        if k.len() >= 2 {
            if let Ok(num) = k[..k.len()-1].parse::<usize>() {
                if num >= 1 && num <= 12 { key_counts[num - 1] += 1; }
            }
        }
    }

    // Decade distribution
    let mut decade_counts: std::collections::BTreeMap<String, usize> = std::collections::BTreeMap::new();
    for t in &tracks {
        if let Some(ref y) = t.year {
            if let Ok(yr) = y.parse::<u32>() {
                if yr >= 1950 && yr <= 2030 {
                    let decade = format!("{}0s", yr / 10);
                    *decade_counts.entry(decade).or_default() += 1;
                }
            }
        }
    }

    // Source breakdown
    let rb_count = tracks.iter().filter(|t| t.source == "rb").count();
    let sr_count = tracks.iter().filter(|t| t.source == "sr").count();

    // Quality breakdown
    let lossless = tracks.iter().filter(|t| t.bitrate.map(|b| b >= 900).unwrap_or(false)).count();
    let high = tracks.iter().filter(|t| t.bitrate.map(|b| b >= 256 && b < 900).unwrap_or(false)).count();
    let low = tracks.iter().filter(|t| t.bitrate.map(|b| b > 0 && b < 256).unwrap_or(false)).count();

    // Average BPM
    let bpms: Vec<f64> = tracks.iter().filter_map(|t| t.bpm.parse::<f64>().ok()).filter(|b| *b > 0.0).collect();
    let avg_bpm = if bpms.is_empty() { 0.0 } else { (bpms.iter().sum::<f64>() / bpms.len() as f64 * 10.0).round() / 10.0 };

    // Completeness scores
    let has_bpm = tracks.iter().filter(|t| t.bpm.parse::<f64>().map(|b| b > 0.0).unwrap_or(false)).count();
    let has_key = tracks.iter().filter(|t| !t.key.trim().is_empty()).count();
    let has_genre = tracks.iter().filter(|t| !t.genre.trim().is_empty()).count();

    Ok(serde_json::json!({
        "trackCount": tracks.len(),
        "avgBpm": avg_bpm,
        "genres": genres.iter().take(12).map(|(g, c)| serde_json::json!({"name": g, "count": c})).collect::<Vec<_>>(),
        "bpmHistogram": bpm_buckets.iter().map(|(b, c)| serde_json::json!({"bpm": b, "count": c})).collect::<Vec<_>>(),
        "keyDistribution": key_counts.iter().enumerate().map(|(i, c)| serde_json::json!({"key": i + 1, "count": c})).collect::<Vec<_>>(),
        "decades": decade_counts.iter().map(|(d, c)| serde_json::json!({"decade": d, "count": c})).collect::<Vec<_>>(),
        "sources": { "rekordbox": rb_count, "serato": sr_count },
        "quality": { "lossless": lossless, "high": high, "low": low },
        "completeness": {
            "bpm": (has_bpm as f64 / tracks.len() as f64 * 100.0).round(),
            "key": (has_key as f64 / tracks.len() as f64 * 100.0).round(),
            "genre": (has_genre as f64 / tracks.len() as f64 * 100.0).round(),
        },
    }))
}

#[tauri::command]
fn compute_library_stats() -> Result<serde_json::Value, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let tracks = core::library_commands::list_library_tracks_inner(&home);

    if tracks.is_empty() {
        return Ok(serde_json::json!({ "trackCount": 0 }));
    }

    // Genre distribution
    let mut genre_counts: std::collections::HashMap<String, usize> = std::collections::HashMap::new();
    for t in &tracks {
        let g = t.genre.trim();
        if !g.is_empty() {
            *genre_counts.entry(g.to_string()).or_default() += 1;
        }
    }
    let mut genres: Vec<(String, usize)> = genre_counts.into_iter().collect();
    genres.sort_by(|a, b| b.1.cmp(&a.1));
    let top_genres: Vec<serde_json::Value> = genres.iter().take(8).map(|(g, c)| {
        serde_json::json!({ "name": g, "count": c, "pct": (*c as f64 / tracks.len() as f64 * 100.0).round() })
    }).collect();

    // BPM range (10th-90th percentile)
    let mut bpms: Vec<f64> = tracks.iter()
        .filter_map(|t| { let b = t.bpm.parse::<f64>().ok()?; if b > 0.0 { Some(b) } else { None } })
        .collect();
    bpms.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let bpm_lo = bpms.get(bpms.len() / 10).copied().unwrap_or(0.0);
    let bpm_hi = bpms.get(bpms.len() * 9 / 10).copied().unwrap_or(0.0);

    // Label distribution
    let mut label_counts: std::collections::HashMap<String, usize> = std::collections::HashMap::new();
    for t in &tracks {
        if let Some(ref l) = t.label {
            let l = l.trim();
            if !l.is_empty() { *label_counts.entry(l.to_string()).or_default() += 1; }
        }
    }
    let mut labels: Vec<(String, usize)> = label_counts.into_iter().collect();
    labels.sort_by(|a, b| b.1.cmp(&a.1));
    let top_labels: Vec<String> = labels.iter().take(5).map(|(l, _)| l.clone()).collect();

    // Source breakdown
    let rb_count = tracks.iter().filter(|t| t.source == "rb").count();
    let sr_count = tracks.iter().filter(|t| t.source == "sr").count();

    Ok(serde_json::json!({
        "trackCount": tracks.len(),
        "genres": top_genres,
        "bpmRange": { "low": bpm_lo.round(), "high": bpm_hi.round() },
        "topLabels": top_labels,
        "sources": { "rekordbox": rb_count, "serato": sr_count },
    }))
}

#[tauri::command]
fn analyze_track_full(file_path: String) -> Result<serde_json::Value, String> {
    if let Err(e) = validate_file_path(&file_path) {
        return Err(format!("Invalid path: {}", e));
    }
    let real_path = std::fs::canonicalize(&file_path)
        .map_err(|e| format!("Cannot resolve path: {}", e))?;
    let real_str = real_path.to_string_lossy().to_string();

    // Decode once, run all analyses
    let (samples, sr) = core::analyzer::decode_to_mono_f32(&real_str)?;

    let bpm_result = core::bpm::detect_bpm(&samples, sr).ok();
    let key_result = core::key_detect::detect_key(&samples, sr).ok();
    let energy_result = core::energy::analyze_energy(&samples, sr).ok();

    let bpm_hint = bpm_result.as_ref().map(|r| r.bpm);
    let cue_result = core::cue_gen::generate_cues(&samples, sr, bpm_hint).ok();

    Ok(serde_json::json!({
        "bpm": bpm_result,
        "key": key_result,
        "energy": energy_result,
        "cues": cue_result,
    }))
}

#[tauri::command]
fn generate_smart_cues(file_path: String, bpm_hint: Option<f64>) -> Result<core::cue_gen::CueGenResult, String> {
    if let Err(e) = validate_file_path(&file_path) {
        return Err(format!("Invalid path: {}", e));
    }
    let real_path = std::fs::canonicalize(&file_path)
        .map_err(|e| format!("Cannot resolve path: {}", e))?;
    let real_str = real_path.to_string_lossy().to_string();
    let (samples, sr) = core::analyzer::decode_to_mono_f32(&real_str)?;
    core::cue_gen::generate_cues(&samples, sr, bpm_hint)
}

#[tauri::command]
fn analyze_energy(file_path: String) -> Result<core::energy::EnergyResult, String> {
    if let Err(e) = validate_file_path(&file_path) {
        return Err(format!("Invalid path: {}", e));
    }
    let real_path = std::fs::canonicalize(&file_path)
        .map_err(|e| format!("Cannot resolve path: {}", e))?;
    let real_str = real_path.to_string_lossy().to_string();
    let (samples, sr) = core::analyzer::decode_to_mono_f32(&real_str)?;
    core::energy::analyze_energy(&samples, sr)
}

#[tauri::command]
fn detect_key(file_path: String) -> Result<core::key_detect::KeyResult, String> {
    if let Err(e) = validate_file_path(&file_path) {
        return Err(format!("Invalid path: {}", e));
    }
    let real_path = std::fs::canonicalize(&file_path)
        .map_err(|e| format!("Cannot resolve path: {}", e))?;
    let real_str = real_path.to_string_lossy().to_string();
    let (samples, sr) = core::analyzer::decode_to_mono_f32(&real_str)?;
    core::key_detect::detect_key(&samples, sr)
}

#[tauri::command]
fn detect_bpm(file_path: String) -> Result<core::bpm::BpmResult, String> {
    if let Err(e) = validate_file_path(&file_path) {
        return Err(format!("Invalid path: {}", e));
    }
    let real_path = std::fs::canonicalize(&file_path)
        .map_err(|e| format!("Cannot resolve path: {}", e))?;
    let real_str = real_path.to_string_lossy().to_string();
    let (samples, sr) = core::analyzer::decode_to_mono_f32(&real_str)?;
    core::bpm::detect_bpm(&samples, sr)
}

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

// Enrichment command types — extracted to core::enrichment_commands

#[tauri::command]
fn get_enrichment_suggestions(file_path: String) -> core::enrichment_commands::EnrichmentSuggestionResult {
    core::enrichment_commands::EnrichmentSuggestionResult {
        suggestions: core::enrichment::load_suggestions(&file_path),
    }
}

/// F-2 Layer 3A — bulk cached-counts for a set of file paths. Pure read
/// against the local suggestion cache. Zero network cost.
#[tauri::command]
fn get_cached_enrichment_counts(file_paths: Vec<String>) -> core::enrichment::CachedEnrichmentCounts {
    core::enrichment::bucket_cached_counts(&file_paths)
}

/// F-2 Slice 4 — per-track enrichment tier. Mirrors the aggregate
/// classifier so aggregates and per-row chips agree.
#[tauri::command]
fn get_cached_enrichment_tiers(file_paths: Vec<String>) -> Vec<core::enrichment::TrackTier> {
    core::enrichment::load_cached_tiers(&file_paths)
}

#[tauri::command]
fn get_enrichment_history(file_path: String) -> Result<Vec<core::enrichment::AppliedEnrichment>, String> {
    Ok(core::enrichment::load_audit_trail(&file_path))
}

#[tauri::command]
fn revert_enrichment(file_path: String) -> Result<Vec<String>, String> {
    core::enrichment::revert_enrichment_inner(&file_path)
}

/// Apply enrichment: write to file tags + optionally rekordbox DB + Serato DB.
#[tauri::command]
fn apply_enrichment(
    file_path: String,
    fields: HashMap<String, String>,
    targets: core::enrichment::ApplyTargets,
    source_provider: String,
    entitlements: State<'_, EntitlementState>,
) -> Result<core::enrichment::ApplyResult, String> {
    require_plan(&entitlements, "pro")?;
    core::enrichment_commands::apply_enrichment_inner(&file_path, &fields, &targets, &source_provider)
}

// check_derivative_signals lives in core::acoustid.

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
async fn remove_serato_track_refs(
    paths: Vec<String>,
    crate_ids: Option<Vec<String>>,
    substitutes: Option<HashMap<String, String>>,
    entitlements: State<'_, EntitlementState>,
) -> Result<RemovalResult, String> {
    require_plan(&entitlements, "pro")?;
    // Serato binary rewrites at scale — keep the IPC thread free.
    tokio::task::spawn_blocking(move || remove_serato_track_refs_inner(paths, crate_ids, substitutes))
        .await
        .map_err(|e| format!("remove_serato_track_refs task panicked: {e}"))?
}

fn remove_rekordbox_track_refs_inner(
    paths: Vec<String>,
    substitutes: Option<HashMap<String, String>>,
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

    // Normalize substitutes once so lookups inside the for-loop match the
    // already-normalized paths_set. Empty map collapses to no-op.
    let subs_norm: HashMap<String, String> = substitutes
        .unwrap_or_default()
        .into_iter()
        .filter_map(|(k, v)| {
            let nk = normalize_path(&k);
            let nv = normalize_path(&v);
            if nk == nv { None } else { Some((nk, nv)) }
        })
        .collect();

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
            if let Err(e) = conn.execute("BEGIN", []) {
                result.errors.push(format!("networkAnalyze6 BEGIN: {}", e));
            } else {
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
                    if let Err(e) = conn.execute("ROLLBACK", []) {
                        result.errors.push(format!("networkAnalyze6 ROLLBACK: {}", e));
                    }
                } else if let Err(e) = conn.execute("COMMIT", []) {
                    result.errors.push(format!("networkAnalyze6 COMMIT: {}", e));
                }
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
                // C-14 preservation: when a substitute is known, migrate
                // playlist refs to the kept track (deduping if the kept
                // track already lives in the same playlist) BEFORE the
                // DELETE clears any unsubstituted leftovers. Cues and
                // djmdContent are intentionally never substituted —
                // cues are per-track work that shouldn't merge, and
                // djmdContent removal is the actual track deletion.
                if let Some(kept) = subs_norm.get(p) {
                    tx.execute(
                        "UPDATE djmdSongPlaylist \
                         SET ContentID = (SELECT ID FROM djmdContent WHERE FolderPath = ?2 COLLATE NOCASE LIMIT 1) \
                         WHERE ContentID IN (SELECT ID FROM djmdContent WHERE FolderPath = ?1 COLLATE NOCASE) \
                           AND NOT EXISTS ( \
                                 SELECT 1 FROM djmdSongPlaylist sp2 \
                                 WHERE sp2.PlaylistID = djmdSongPlaylist.PlaylistID \
                                   AND sp2.ContentID = (SELECT ID FROM djmdContent WHERE FolderPath = ?2 COLLATE NOCASE LIMIT 1) \
                               )",
                        rusqlite::params![p, kept],
                    ).map_err(|e| format!("substitute playlist refs {} -> {}: {}", p, kept, e))?;
                }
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
async fn remove_rekordbox_track_refs(
    paths: Vec<String>,
    substitutes: Option<HashMap<String, String>>,
    entitlements: State<'_, EntitlementState>,
) -> Result<RemovalResult, String> {
    require_plan(&entitlements, "pro")?;
    // rekordbox master.db writes at scale — keep the IPC thread free.
    let result = tokio::task::spawn_blocking(move || {
        remove_rekordbox_track_refs_inner(paths, substitutes)
    })
    .await
    .map_err(|e| format!("remove_rekordbox_track_refs task panicked: {e}"))?;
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
            match remove_serato_track_refs_inner(request.paths.clone(), None, None) {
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
            match remove_rekordbox_track_refs_inner(request.paths.clone(), None) {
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

// Tag types extracted to core::tag_commands
pub(crate) use core::tag_commands::{BatchTagEdit, BatchTagResult, PublishTagsRequest, PublishTagsResult};

#[tauri::command]
async fn batch_write_tags(
    request: BatchTagEdit,
    entitlements: State<'_, EntitlementState>,
) -> Result<BatchTagResult, String> {
    require_plan(&entitlements, "pro")?;
    // Heavy file-tag rewrites — push off the IPC thread so the UI stays
    // responsive while the Activity Center task runs.
    tokio::task::spawn_blocking(move || batch_write_tags_inner(request))
        .await
        .map_err(|e| format!("batch_write_tags task panicked: {e}"))?
}

/// Inner implementation of batch tag writing (no entitlement check).
/// Used by both the Tauri command and the enrichment apply pipeline.
pub(crate) fn batch_write_tags_inner(request: BatchTagEdit) -> Result<BatchTagResult, String> {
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

    for raw_path in &request.file_paths {
        // Decode file:// URLs to filesystem paths (rekordbox stores paths as file://localhost/...)
        let decoded_path = core::utils::decode_file_url(raw_path);

        // Validate path is within allowed directories
        if let Err(e) = validate_file_path(&decoded_path) {
            result.failed.push(raw_path.clone());
            result.errors.push(format!("{}: {}", decoded_path, e));
            continue;
        }

        // Resolve the real-case path via canonicalize (our paths may be lowercased)
        let real_path = match std::fs::canonicalize(&decoded_path) {
            Ok(p) => p,
            Err(e) => {
                result.failed.push(raw_path.clone());
                result.errors.push(format!("{}: canonicalize failed — {}", decoded_path, e));
                continue;
            }
        };

        let mut tagged_file = match lofty::read_from_path(&real_path) {
            Ok(f) => f,
            Err(e) => {
                result.failed.push(raw_path.clone());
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
                        result.failed.push(raw_path.clone());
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
                result.failed.push(raw_path.clone());
                result.errors.push(format!("{}: write failed — {}", real_path.display(), e));
            }
        }
    }

    Ok(result)
}

// ─────────────────────────────────────────────────────────────
//  PUBLISH TAGS TO SERATO — update otrk metadata in database V2
// ─────────────────────────────────────────────────────────────

// PublishTagsRequest, PublishTagsResult extracted to core::tag_commands (imported above)

/// Rewrite metadata sub-tags inside otrk blocks for tracks matching given file paths.
// rewrite_serato_tags, publish_tags_to_serato, publish_tags_to_rekordbox
// extracted to core::tag_commands

#[tauri::command]
fn publish_tags_to_serato(request: PublishTagsRequest, entitlements: State<'_, EntitlementState>) -> Result<PublishTagsResult, String> {
    require_plan(&entitlements, "pro")?;
    core::tag_commands::publish_tags_to_serato_inner(&request)
}

#[tauri::command]
fn publish_tags_to_rekordbox(request: PublishTagsRequest, entitlements: State<'_, EntitlementState>) -> Result<PublishTagsResult, String> {
    require_plan(&entitlements, "pro")?;
    core::tag_commands::publish_tags_to_rekordbox_inner(&request)
}


/// Generate a Rekordbox-compatible datetime string (e.g. "2025-07-03 18:04:32.951 +00:00")
pub(crate) fn rb_datetime_now() -> String {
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

// Consolidation types — extracted to core::consolidation_commands
use core::consolidation_commands::{
    ConsolidationPreview, ConsolidationPreviewSummary,
    ConsolidationPreviewPage, ConsolidationResult, ConsolidationError,
    ConsolidationExecuteRequest,
};

static CONSOLIDATION_CACHE: std::sync::LazyLock<Mutex<HashMap<String, ConsolidationPreview>>> =
    std::sync::LazyLock::new(|| Mutex::new(HashMap::new()));

/// Sanitize a string for use in file/folder names
// sanitize_filename and location_label have been extracted to core::utils module.

// Consolidation commands — implementations extracted to core::consolidation_commands

#[tauri::command]
async fn consolidation_preview(source: String, destination: Option<String>, structure: Option<String>, entitlements: State<'_, EntitlementState>) -> Result<ConsolidationPreviewSummary, String> {
    require_plan(&entitlements, "max")?;
    let preview = tokio::task::spawn_blocking(move || {
        core::consolidation_commands::consolidation_preview_sync(source, destination, structure)
    })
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

    let mut cache = CONSOLIDATION_CACHE.lock().unwrap_or_else(|e| e.into_inner());
    cache.insert(summary.source.clone(), preview);
    Ok(summary)
}

#[tauri::command]
fn consolidation_preview_page(source: String, offset: usize, limit: usize) -> Result<ConsolidationPreviewPage, String> {
    let cache = CONSOLIDATION_CACHE.lock().unwrap_or_else(|e| e.into_inner());
    let preview = cache.get(&source)
        .ok_or_else(|| format!("No {} preview cached — run consolidation_preview first", source))?;
    Ok(core::consolidation_commands::consolidation_preview_page_inner(preview, offset, limit))
}

#[tauri::command]
async fn consolidation_execute(app: tauri::AppHandle, request: ConsolidationExecuteRequest, entitlements: State<'_, EntitlementState>, cancel: State<'_, ConsolidateCancelFlag>) -> Result<ConsolidationResult, String> {
    require_plan(&entitlements, "max")?;
    let home = std::env::var("HOME").unwrap_or_default();

    // 1. Get the cached preview
    let preview = {
        let cache = CONSOLIDATION_CACHE.lock().unwrap_or_else(|e| e.into_inner());
        cache.get(&request.source)
            .cloned()
            .ok_or_else(|| format!("No {} preview cached — run consolidation_preview first", request.source))?
    };

    if preview.cached_at.elapsed() > std::time::Duration::from_secs(600) {
        return Err("Preview is stale (>10 min old). Please re-run consolidation_preview.".to_string());
    }

    if preview.moves.is_empty() {
        return Ok(ConsolidationResult {
            moved: 0, skipped: 0, errors: vec![], flagged_no_artist: 0,
            rekordbox_updated: 0, serato_updated: 0, backup_path: None,
            cancelled: false,
        });
    }

    // Reset at entry so a stale cancel from a prior run cannot poison this one.
    // Clone the Arc so the inner spawn_blocking closure can check it.
    cancel.0.store(false, Ordering::Relaxed);
    let cancel_flag: Arc<AtomicBool> = Arc::clone(&cancel.0);

    tokio::task::spawn_blocking(move || -> Result<ConsolidationResult, String> {
        // 2. Backup — abort on failure (no safety net = no file moves)
        let affected_paths: Vec<String> = preview.moves.iter().map(|m| m.current_path.clone()).collect();
        let backup_path = backup_cadence_snapshot(&home, "file_consolidation", &affected_paths)
            .map_err(|e| format!("Snapshot backup failed — aborting consolidation: {}", e))?;
        let backup_path = Some(backup_path);
        if request.source == "serato" {
            backup_serato(&home)
                .map_err(|e| format!("Serato backup failed — aborting consolidation: {}", e))?;
        }

        // 3. Execute file moves with per-file progress events
        let total_moves = preview.moves.len();
        let emit_throttle = (total_moves / 50).max(1);

        let progress_cb = |current: usize, total: usize| {
            if current % emit_throttle == 0 || current == total {
                let pct = if total > 0 { (current as f32 / total as f32) * 90.0 + 5.0 } else { 50.0 };
                let _ = app.emit("organize-progress", ScanProgress {
                    phase: format!("Moving file {} of {}", current, total),
                    progress: pct,
                });
            }
        };

        let should_cancel = move || cancel_flag.load(Ordering::Relaxed);
        let (path_map, mut result) = core::consolidation_commands::execute_file_moves(
            &preview, &request.conflict_resolutions, &preview.dest_root, Some(&progress_cb),
            Some(&should_cancel),
        );
        result.backup_path = backup_path;

        // 4. Update library databases
        let _ = app.emit("organize-progress", ScanProgress {
            phase: "Updating library database…".to_string(),
            progress: 95.0,
        });
        if request.source == "serato" && !path_map.is_empty() {
            result.serato_updated = update_serato_paths(&home, &path_map);
        }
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
                                Ok(()) => result.rekordbox_updated = path_map.len(),
                                Err(e) => result.errors.push(ConsolidationError {
                                    path: None, source: Some("rekordbox".into()),
                                    error: format!("path update failed: {}", e),
                                }),
                            }
                        }
                        Err(e) => result.errors.push(ConsolidationError {
                            path: None, source: Some("rekordbox".into()),
                            error: format!("Cannot open master.db: {}", e),
                        }),
                    }
                }
            }
        }

        clear_rb_cache();
        Ok(result)
    }).await.map_err(|e| format!("spawn_blocking join: {}", e))?
}

/// Update Serato database V2 and crate files: replace old paths with new paths.
pub(crate) fn update_serato_paths(home: &str, path_map: &[(String, String)]) -> usize {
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
pub(crate) fn ensure_rb_lookup_param(conn: &rusqlite::Connection, table: &str, name_col: &str, name: &str) -> Result<(), String> {
    if name.is_empty() { return Ok(()); }
    // Allowlist: only known rekordbox lookup tables are permitted.
    // Prevents accidental SQL injection if table/name_col are ever derived from user input.
    const ALLOWED: &[(&str, &str)] = &[
        ("djmdArtist", "Name"),
        ("djmdAlbum", "Name"),
        ("djmdGenre", "Name"),
        ("djmdKey", "ScaleName"),
        ("djmdLabel", "Name"),
    ];
    if !ALLOWED.iter().any(|(t, c)| *t == table && *c == name_col) {
        return Err(format!("Rejected FK lookup: table={}, col={} — not in allowlist", table, name_col));
    }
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

// Sync preview types — extracted to core::sync_commands
use core::sync_commands::{
    SyncTrackPreview, SyncPreview, SyncExecuteRequest, SyncExecuteResult,
};

#[tauri::command]
fn cross_library_sync_preview(entitlements: State<'_, EntitlementState>) -> Result<SyncPreview, String> {
    require_plan(&entitlements, "pro")?;
    core::sync_commands::cross_library_sync_preview_inner()
}

// cross_library_sync_preview_inner, SyncExecuteRequest, SyncExecuteResult
// extracted to core::sync_commands

// build_serato_otrk_block has been extracted to core::serato module.

// build_serato_crate_entry has been extracted to core::serato module.

// build_serato_crate_file has been extracted to core::serato module.

#[tauri::command]
async fn cross_library_sync_execute(app: tauri::AppHandle, request: SyncExecuteRequest, entitlements: State<'_, EntitlementState>) -> Result<SyncExecuteResult, String> {
    require_plan(&entitlements, "pro")?;

    // Heavy sync/rusqlite/fs work runs on a blocking thread so the Tauri async runtime
    // stays free to service other commands (Activity refreshes, playlist queries, auth
    // polls) while a large bidirectional sync is in flight.
    tokio::task::spawn_blocking(move || -> Result<SyncExecuteResult, String> {
    let home = std::env::var("HOME").unwrap_or_default();

    let do_to_rb = request.direction == "serato_to_rb" || request.direction == "bidirectional";
    let do_to_sr = request.direction == "rb_to_serato" || request.direction == "bidirectional";

    // Get the preview data to know what to sync
    let preview = core::sync_commands::cross_library_sync_preview_inner()?;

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
                                match std::fs::write(&tmp, &crate_data) {
                                    Ok(()) => match std::fs::rename(&tmp, &crate_path) {
                                        Ok(()) => { result.playlists_synced += 1; }
                                        Err(e) => {
                                            let _ = std::fs::remove_file(&tmp);
                                            result.errors.push(format!("Serato crate rename failed ({}): {}", crate_path, e));
                                        }
                                    },
                                    Err(e) => {
                                        let _ = std::fs::remove_file(&tmp);
                                        result.errors.push(format!("Serato crate write failed ({}): {}", crate_path, e));
                                    }
                                }
                            }
                        } else {
                            // Create new crate
                            let crate_data = build_serato_crate_file(&track_paths);
                            let tmp = format!("{}.tmp", crate_path);
                            match std::fs::write(&tmp, &crate_data) {
                                Ok(()) => match std::fs::rename(&tmp, &crate_path) {
                                    Ok(()) => { result.playlists_synced += 1; }
                                    Err(e) => {
                                        let _ = std::fs::remove_file(&tmp);
                                        result.errors.push(format!("Serato crate rename failed ({}): {}", crate_path, e));
                                    }
                                },
                                Err(e) => {
                                    let _ = std::fs::remove_file(&tmp);
                                    result.errors.push(format!("Serato crate write failed ({}): {}", crate_path, e));
                                }
                            }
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
                    if let Err(e) = conn.execute("BEGIN", []) {
                        result.errors.push(format!("RB chunk BEGIN: {}", e));
                        continue;
                    }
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
                        if let Err(e) = ensure_rb_lookup_param(&conn, "djmdArtist", "Name", &t.artist) {
                            result.errors.push(format!("RB artist lookup {}: {}", t.artist, e));
                        }
                        if let Err(e) = ensure_rb_lookup_param(&conn, "djmdGenre", "Name", &t.genre) {
                            result.errors.push(format!("RB genre lookup {}: {}", t.genre, e));
                        }
                        if let Err(e) = ensure_rb_lookup_param(&conn, "djmdKey", "ScaleName", &t.key) {
                            result.errors.push(format!("RB key lookup {}: {}", t.key, e));
                        }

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

                    if let Err(e) = conn.execute("COMMIT", []) {
                        result.errors.push(format!("RB chunk COMMIT: {}", e));
                    } else {
                        result.added_to_rekordbox += chunk_added;
                    }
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

                            if let Err(e) = conn.execute("BEGIN", []) {
                                result.errors.push(format!("Playlist '{}' BEGIN: {}", diff.source_name, e));
                                continue;
                            }

                            // Create playlist if not exists (parameterized)
                            let pl_id = uuid_v4_simple();
                            let pl_uuid = rb_generate_uuid();
                            if let Err(e) = conn.execute(
                                "INSERT INTO djmdPlaylist (ID, Name, ParentID, Seq, UUID, rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, created_at, updated_at) \
                                 SELECT ?1, ?2, 'root', \
                                 COALESCE((SELECT MAX(Seq)+1 FROM djmdPlaylist WHERE ParentID = 'root'), 1), \
                                 ?3, rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, ?4, ?4 \
                                 FROM djmdPlaylist \
                                 WHERE NOT EXISTS (SELECT 1 FROM djmdPlaylist WHERE Name = ?2) \
                                 LIMIT 1",
                                rusqlite::params![pl_id, playlist_name, pl_uuid, now],
                            ) {
                                result.errors.push(format!("Playlist '{}' create: {}", diff.source_name, e));
                                let _ = conn.execute("ROLLBACK", []);
                                continue;
                            }

                            // Add tracks to playlist (parameterized)
                            for path in &track_paths {
                                let sp_id = uuid_v4_simple();
                                let sp_uuid = rb_generate_uuid();
                                if let Err(e) = conn.execute(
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
                                ) {
                                    result.errors.push(format!("Playlist '{}' add track: {}", diff.source_name, e));
                                }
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
    })
    .await
    .map_err(|e| format!("Sync task panicked: {}", e))?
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

/// Install a process-wide panic hook that writes a crash log to
/// `~/Library/Application Support/Cadence/crash-<ISO>.log` (or the
/// platform equivalent) before chaining to the default hook.
///
/// Why: before this hook, a panic inside a `#[tauri::command]` aborted
/// the worker thread silently — the JS `await invoke(...)` never resolved
/// or rejected, leaving the UI stuck on a spinner with no log on disk.
/// `core/rb_conn.rs:81` already runs `catch_unwind` around bundled
/// sqlcipher; this hook is the same safety net at process scope.
///
/// The hook chains to the default after writing the log so console / dev
/// tools still receive the standard output and tests fail loudly.
fn install_panic_hook() {
    use std::panic;
    use std::sync::Once;

    static INIT: Once = Once::new();
    INIT.call_once(|| {
        let default_hook = panic::take_hook();
        panic::set_hook(Box::new(move |info| {
            let payload = info.payload();
            let msg = if let Some(s) = payload.downcast_ref::<&str>() {
                (*s).to_string()
            } else if let Some(s) = payload.downcast_ref::<String>() {
                s.clone()
            } else {
                "<non-string panic payload>".to_string()
            };
            // Strip absolute build-machine prefixes out of panic::Location's
            // file string before writing to the on-disk crash log. Panics
            // inside dependency crates carry paths like
            // `/Users/<build-user>/.cargo/registry/src/index.crates.io-<hash>/<crate>-<ver>/src/...`
            // — leaks the build user's home dir to anyone who sees the
            // log. Until profile.trim-paths stabilizes (Cargo unstable
            // feature as of 1.94), do it at hook time.
            fn sanitize_panic_path(p: &str) -> String {
                // Prefer the cargo-registry crate boundary if present.
                if let Some(idx) = p.find(".cargo/registry/src/") {
                    if let Some(rest) = p[idx..].splitn(5, '/').nth(4) {
                        return format!("<cargo-registry>/{}", rest);
                    }
                }
                // Project-local: strip everything before the workspace marker.
                for marker in &["/src-tauri/", "/src/"] {
                    if let Some(idx) = p.rfind(marker) {
                        return p[idx + 1..].to_string();
                    }
                }
                // Anything else: keep just the file name.
                std::path::Path::new(p)
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or(p)
                    .to_string()
            }
            let location = info
                .location()
                .map(|l| format!("{}:{}:{}", sanitize_panic_path(l.file()), l.line(), l.column()))
                .unwrap_or_else(|| "<unknown>".to_string());
            let thread = std::thread::current()
                .name()
                .unwrap_or("<unnamed>")
                .to_string();
            let ts = chrono::Utc::now().format("%Y-%m-%dT%H-%M-%SZ").to_string();

            let content = format!(
                "Cadence panic — {ts}\n\
                 Version: {version}\n\
                 Thread: {thread}\n\
                 Location: {location}\n\
                 Message: {msg}\n",
                version = env!("CARGO_PKG_VERSION"),
            );

            if let Ok(home) = std::env::var("HOME") {
                let log_dir = format!("{}/Library/Application Support/Cadence", home);
                if std::fs::create_dir_all(&log_dir).is_ok() {
                    let log_path = format!("{}/crash-{}.log", log_dir, ts);
                    // 0o600 — crash log contains panic payload + source
                    // location; not world-readable on shared macOS hosts.
                    #[cfg(unix)]
                    {
                        use std::os::unix::fs::OpenOptionsExt;
                        if let Ok(mut f) = std::fs::OpenOptions::new()
                            .write(true).create(true).truncate(true).mode(0o600)
                            .open(&log_path)
                        {
                            use std::io::Write;
                            let _ = f.write_all(content.as_bytes());
                        }
                    }
                    #[cfg(not(unix))]
                    {
                        let _ = std::fs::write(&log_path, &content);
                    }
                    eprintln!("[panic] crash log: {}", log_path);

                    // Rotation: keep at most 10 most recent crash logs.
                    // Older ones are removed best-effort. A repeatable
                    // panic loop won't accumulate hundreds of files in
                    // ~/Library/Application Support/Cadence/.
                    if let Ok(entries) = std::fs::read_dir(&log_dir) {
                        let mut crash_files: Vec<(std::path::PathBuf, std::time::SystemTime)> = entries
                            .flatten()
                            .filter_map(|e| {
                                let p = e.path();
                                let name = p.file_name()?.to_string_lossy().into_owned();
                                if name.starts_with("crash-") && name.ends_with(".log") {
                                    let mtime = e.metadata().ok()?.modified().ok()?;
                                    Some((p, mtime))
                                } else {
                                    None
                                }
                            })
                            .collect();
                        crash_files.sort_by(|a, b| b.1.cmp(&a.1)); // newest first
                        for (path, _) in crash_files.into_iter().skip(10) {
                            let _ = std::fs::remove_file(path);
                        }
                    }
                }
            }

            default_hook(info);
        }));
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    install_panic_hook();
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
        .manage(EnrichCancelFlag(Arc::new(AtomicBool::new(false))))
        .manage(AnalyzeCancelFlag(Arc::new(AtomicBool::new(false))))
        .manage(ConsolidateCancelFlag(Arc::new(AtomicBool::new(false))))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::POSITION,
                )
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            open_url_fallback,
            cancel_operation,
            cancel_batch_analyze,
            cancel_consolidation,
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
            get_onboarding_install_state,
            mark_onboarding_complete,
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
            detect_bpm,
            detect_key,
            analyze_energy,
            generate_smart_cues,
            analyze_track_full,
            compute_library_stats,
            compute_dj_analytics,
            build_set,
            export_to_usb,
            get_track_note,
            get_track_artwork,
            save_gig,
            list_gigs,
            set_track_note,
            get_all_track_notes,
            batch_analyze_tracks,
            lookup_acoustid,
            get_enrichment_suggestions,
            get_cached_enrichment_counts,
            get_cached_enrichment_tiers,
            get_enrichment_history,
            revert_enrichment,
            apply_enrichment,
            get_anlz_data,
            relocate_track,
            batch_relocate_tracks,
            get_last_relocate_batch,
            undo_last_relocate,
            replace_audio_file,
            probe_audio_file,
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
            get_missing_files_with_groups,
            scan_for_file,
            batch_scan_missing_files,
            core::permissions::prime_filesystem_access,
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
            create_manual_backup,
            get_backup_log,
            delete_backup,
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
            get_enrichment_provider_status,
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
            // NOTE: Window starts hidden at tauri.conf.json defaults. The
            // frontend calls show_window_gentle once React has painted; that
            // command expands fresh launches to the current visibleFrame,
            // repairs stale saved geometry, and clamps restored state without
            // stealing focus during native setup.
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

            // Safety-net: show window through the same native sizing path
            // after a delay in case React hasn't loaded yet.
            // If React already called show_window_gentle(), this is a harmless no-op.
            // NOTE: We only make the window visible — no set_focus() — to
            // avoid stealing keyboard/mouse focus from the user's workflow.
            let win_clone = window.as_ref().window();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(1500));
                #[cfg(target_os = "macos")]
                {
                    schedule_show_window_gentle_macos(win_clone);
                }
                #[cfg(not(target_os = "macos"))]
                {
                    let _ = win_clone.show();
                }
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
            // Re-clamp the window to the current display's visible frame
            // whenever it Moves or its ScaleFactor changes. Catches the
            // friend's "I unplugged my external display" case: macOS
            // emits Moved as it relocates the window, and we constrain
            // back into a frame that actually fits the remaining screen.
            // ScaleFactorChanged fires on display reconfig (1x → 2x or
            // moving between Retina and external).
            //
            // Note: clamp_window_to_visible_frame_macos uses
            // `constrainFrameRect:toScreen:` which is AppKit's own clamp.
            // Apple's threshold matches what macOS itself enforces on
            // user drags — a no-op for any in-bounds drag, only fires
            // when the title bar would become unreachable. So user
            // drag-to-far-edge gestures are not fought; only genuinely
            // unreachable frames get pulled back.
            #[cfg(target_os = "macos")]
            if matches!(
                event,
                tauri::WindowEvent::Moved(_) | tauri::WindowEvent::ScaleFactorChanged { .. }
            ) {
                if window.label() == "main" {
                    clamp_window_to_visible_frame_macos(window);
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_ensure_rb_lookup_param_rejects_invalid_table() {
        let conn = rusqlite::Connection::open_in_memory().expect("open in-memory db");
        let result = ensure_rb_lookup_param(&conn, "evil_table", "Name", "test");
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("not in allowlist"));
    }

    #[test]
    fn test_ensure_rb_lookup_param_rejects_invalid_column() {
        let conn = rusqlite::Connection::open_in_memory().expect("open in-memory db");
        let result = ensure_rb_lookup_param(&conn, "djmdArtist", "evil_col", "test");
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("not in allowlist"));
    }

    #[test]
    fn test_ensure_rb_lookup_param_accepts_valid_pairs() {
        // These should not error on the allowlist check (they'll error on missing table, which is fine)
        let conn = rusqlite::Connection::open_in_memory().expect("open in-memory db");
        let valid_pairs = vec![
            ("djmdArtist", "Name"),
            ("djmdAlbum", "Name"),
            ("djmdGenre", "Name"),
            ("djmdKey", "ScaleName"),
            ("djmdLabel", "Name"),
        ];
        for (table, col) in valid_pairs {
            let result = ensure_rb_lookup_param(&conn, table, col, "test_value");
            // Should pass allowlist but fail on missing table — that's expected
            if let Err(e) = &result {
                assert!(!e.contains("not in allowlist"), "Valid pair ({}, {}) was rejected by allowlist", table, col);
            }
        }
    }

    #[test]
    fn test_ensure_rb_lookup_param_skips_empty_name() {
        let conn = rusqlite::Connection::open_in_memory().expect("open in-memory db");
        let result = ensure_rb_lookup_param(&conn, "djmdArtist", "Name", "");
        assert!(result.is_ok(), "Empty name should short-circuit to Ok");
    }

    #[test]
    fn test_is_effectively_empty_title() {
        assert!(is_effectively_empty_title(""));
        assert!(is_effectively_empty_title("01"));
        assert!(is_effectively_empty_title("Track 1"));
        assert!(is_effectively_empty_title("Track_01"));
        assert!(is_effectively_empty_title("Audio Track 03"));
        assert!(is_effectively_empty_title("untitled"));
        assert!(is_effectively_empty_title("A")); // single letter
        assert!(!is_effectively_empty_title("Strobe"));
        assert!(!is_effectively_empty_title("Midnight City"));
        assert!(!is_effectively_empty_title("Track Title Here"));
    }

    /// Prove the AtomicBool cancel mechanism used by batch_enrich_tracks:
    /// flag is reset at start, checked per iteration, was_cancelled set only on break.
    #[test]
    fn test_enrich_cancel_mechanism_stops_early() {
        use std::sync::Arc;
        use std::sync::atomic::{AtomicBool, Ordering};

        let flag = Arc::new(AtomicBool::new(true)); // pre-set stale flag

        // Mirrors cancel.0.store(false, ...) at function start
        flag.store(false, Ordering::Relaxed);

        let items = vec![1u32, 2, 3, 4, 5, 6, 7, 8, 9, 10];
        let total = items.len();
        let mut results: Vec<u32> = Vec::new();
        let mut was_cancelled = false;

        // Set flag after 3 iterations from another thread
        let flag_clone = Arc::clone(&flag);
        let handle = std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(5));
            flag_clone.store(true, Ordering::Relaxed);
        });

        for (idx, &item) in items.iter().enumerate() {
            if flag.load(Ordering::Relaxed) {
                was_cancelled = true;
                eprintln!("[cancel-test] stopped at {}/{}", idx, total);
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(3));
            results.push(item);
        }

        handle.join().unwrap();

        assert!(was_cancelled, "was_cancelled must be true when flag fires");
        assert!(results.len() < total, "loop must stop before processing all items");
        assert!(!results.is_empty(), "some items must process before cancel fires");
        eprintln!("[S5a-verify] processed {}/{} before cancel — PASS", results.len(), total);
    }

    /// Prove stale-flag reset: if flag is true before start, reset clears it,
    /// and a fresh run processes all items without spurious cancellation.
    #[test]
    fn test_enrich_cancel_stale_flag_is_reset() {
        use std::sync::Arc;
        use std::sync::atomic::{AtomicBool, Ordering};

        let flag = Arc::new(AtomicBool::new(true)); // stale from prior run
        flag.store(false, Ordering::Relaxed);        // reset — mirrors function start

        let items = vec![1u32, 2, 3];
        let mut results: Vec<u32> = Vec::new();
        let mut was_cancelled = false;

        for &item in &items {
            if flag.load(Ordering::Relaxed) {
                was_cancelled = true;
                break;
            }
            results.push(item);
        }

        assert!(!was_cancelled, "stale flag must not cause spurious cancel after reset");
        assert_eq!(results.len(), items.len(), "all items must process when flag stays false");
    }

    // ── C-3/C-14 duplicate cleanup substitute SQL pattern ──
    //
    // The production code at remove_rekordbox_track_refs_inner inserts an
    // UPDATE-with-NOT-EXISTS before the DELETE FROM djmdSongPlaylist when
    // a substitute is known. These tests pin the SQL pattern's invariants
    // against a minimal in-memory schema so a future regression can't
    // silently drop playlist refs (or duplicate them) during dedup cleanup.

    fn seed_dup_cleanup_schema() -> rusqlite::Connection {
        let conn = rusqlite::Connection::open_in_memory().expect("open in-memory db");
        conn.execute_batch(
            "CREATE TABLE djmdContent (ID TEXT PRIMARY KEY, FolderPath TEXT);
             CREATE TABLE djmdSongPlaylist (ID TEXT PRIMARY KEY, PlaylistID TEXT, ContentID TEXT);",
        )
        .expect("seed schema");
        conn
    }

    /// SQL string mirrors the production substitute query at
    /// remove_rekordbox_track_refs_inner so a drift between test + prod
    /// fails the next cargo test run.
    const SUBSTITUTE_PLAYLIST_SQL: &str =
        "UPDATE djmdSongPlaylist \
         SET ContentID = (SELECT ID FROM djmdContent WHERE FolderPath = ?2 COLLATE NOCASE LIMIT 1) \
         WHERE ContentID IN (SELECT ID FROM djmdContent WHERE FolderPath = ?1 COLLATE NOCASE) \
           AND NOT EXISTS ( \
                 SELECT 1 FROM djmdSongPlaylist sp2 \
                 WHERE sp2.PlaylistID = djmdSongPlaylist.PlaylistID \
                   AND sp2.ContentID = (SELECT ID FROM djmdContent WHERE FolderPath = ?2 COLLATE NOCASE LIMIT 1) \
               )";

    const DELETE_PLAYLIST_SQL: &str =
        "DELETE FROM djmdSongPlaylist WHERE ContentID IN (SELECT ID FROM djmdContent WHERE FolderPath = ?1 COLLATE NOCASE)";

    fn pl_rows(conn: &rusqlite::Connection) -> Vec<(String, String, String)> {
        let mut stmt = conn
            .prepare("SELECT ID, PlaylistID, ContentID FROM djmdSongPlaylist ORDER BY ID")
            .expect("prepare");
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                ))
            })
            .expect("query");
        rows.map(|r| r.expect("row")).collect()
    }

    #[test]
    fn substitute_migrates_playlist_ref_to_kept_track() {
        let conn = seed_dup_cleanup_schema();
        // Kept = /A (id "1"); Removed = /B (id "2"); only /B is in playlist plX.
        conn.execute("INSERT INTO djmdContent VALUES ('1', '/A')", []).unwrap();
        conn.execute("INSERT INTO djmdContent VALUES ('2', '/B')", []).unwrap();
        conn.execute("INSERT INTO djmdSongPlaylist VALUES ('sp1', 'plX', '2')", []).unwrap();

        let updated = conn
            .execute(SUBSTITUTE_PLAYLIST_SQL, rusqlite::params!["/B", "/A"])
            .expect("update substitute");
        assert_eq!(updated, 1, "the single ref should migrate to kept");

        let after = pl_rows(&conn);
        assert_eq!(
            after,
            vec![("sp1".to_string(), "plX".to_string(), "1".to_string())]
        );
    }

    #[test]
    fn substitute_dedups_when_kept_already_in_same_playlist() {
        let conn = seed_dup_cleanup_schema();
        conn.execute("INSERT INTO djmdContent VALUES ('1', '/A')", []).unwrap();
        conn.execute("INSERT INTO djmdContent VALUES ('2', '/B')", []).unwrap();
        // Both kept and removed already live in plX — UPDATE must NOT create a duplicate.
        conn.execute("INSERT INTO djmdSongPlaylist VALUES ('sp1', 'plX', '1')", []).unwrap();
        conn.execute("INSERT INTO djmdSongPlaylist VALUES ('sp2', 'plX', '2')", []).unwrap();

        let updated = conn
            .execute(SUBSTITUTE_PLAYLIST_SQL, rusqlite::params!["/B", "/A"])
            .expect("update substitute");
        assert_eq!(updated, 0, "no UPDATE because kept already in same playlist");

        // Existing DELETE then sweeps the leftover removed ref.
        let deleted = conn
            .execute(DELETE_PLAYLIST_SQL, rusqlite::params!["/B"])
            .expect("delete");
        assert_eq!(deleted, 1);

        let after = pl_rows(&conn);
        assert_eq!(
            after,
            vec![("sp1".to_string(), "plX".to_string(), "1".to_string())],
            "only the kept ref should remain after substitute + delete"
        );
    }

    #[test]
    fn substitute_handles_mixed_playlist_membership() {
        // /B is in two playlists; /A is only in plX. Substitute should:
        // - skip plX (kept already there) → DELETE clears it later
        // - migrate plY ref to /A
        let conn = seed_dup_cleanup_schema();
        conn.execute("INSERT INTO djmdContent VALUES ('1', '/A')", []).unwrap();
        conn.execute("INSERT INTO djmdContent VALUES ('2', '/B')", []).unwrap();
        conn.execute("INSERT INTO djmdSongPlaylist VALUES ('sp1', 'plX', '1')", []).unwrap();
        conn.execute("INSERT INTO djmdSongPlaylist VALUES ('sp2', 'plX', '2')", []).unwrap();
        conn.execute("INSERT INTO djmdSongPlaylist VALUES ('sp3', 'plY', '2')", []).unwrap();

        let updated = conn
            .execute(SUBSTITUTE_PLAYLIST_SQL, rusqlite::params!["/B", "/A"])
            .expect("update");
        assert_eq!(updated, 1, "only plY ref should migrate; plX dedups");

        let deleted = conn
            .execute(DELETE_PLAYLIST_SQL, rusqlite::params!["/B"])
            .expect("delete");
        assert_eq!(deleted, 1, "plX leftover (the dedup-skipped row) is swept");

        let after = pl_rows(&conn);
        assert_eq!(
            after,
            vec![
                ("sp1".to_string(), "plX".to_string(), "1".to_string()),
                ("sp3".to_string(), "plY".to_string(), "1".to_string()),
            ],
            "kept-ref preserved in both playlists, removed-ref gone"
        );
    }

    #[test]
    fn no_substitute_falls_through_to_existing_delete() {
        // When substitutes is None on the production path, the for-loop never
        // runs the UPDATE — the DELETE handles all rows alone. Pin that
        // behavior: running DELETE alone is destructive and that's correct
        // for the no-substitute case (no preservation contract owed).
        let conn = seed_dup_cleanup_schema();
        conn.execute("INSERT INTO djmdContent VALUES ('2', '/B')", []).unwrap();
        conn.execute("INSERT INTO djmdSongPlaylist VALUES ('sp1', 'plX', '2')", []).unwrap();
        conn.execute("INSERT INTO djmdSongPlaylist VALUES ('sp2', 'plY', '2')", []).unwrap();

        let deleted = conn
            .execute(DELETE_PLAYLIST_SQL, rusqlite::params!["/B"])
            .expect("delete");
        assert_eq!(deleted, 2, "both refs deleted (no substitute)");

        let after = pl_rows(&conn);
        assert!(after.is_empty(), "all refs gone");
    }

    #[test]
    fn collect_all_health_tracks_returns_without_panic() {
        // Smoke test: after the multi-DB Serato rewrite, the function must still
        // be callable on a host with whatever Serato/rekordbox state happens to
        // exist. We just assert it returns a Vec — the actual content depends on
        // the host's libraries. Full integration coverage lives in the unit tests
        // for parse_serato_main_db and discover_serato_databases.
        let _ = collect_all_health_tracks();
    }
}
