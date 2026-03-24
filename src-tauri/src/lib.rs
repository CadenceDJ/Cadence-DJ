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

// ─────────────────────────────────────────────────────────────
//  PATH CONFIG — configurable library paths with defaults
// ─────────────────────────────────────────────────────────────

#[derive(serde::Serialize, serde::Deserialize, Clone, Default)]
struct PathConfig {
    #[serde(default)]
    rekordbox_dir: Option<String>,  // overrides ~/Library/Pioneer/rekordbox
    #[serde(default)]
    serato_dir: Option<String>,     // overrides ~/Music/_Serato_
}

fn home_dir() -> String {
    std::env::var("HOME").unwrap_or_else(|_| {
        eprintln!("[warn] HOME env var not set, falling back to /tmp");
        "/tmp".to_string()
    })
}

/// Validate that a file path is within allowed directories.
/// Returns Ok(()) if the path is allowed, Err with message otherwise.
fn validate_file_path(file_path: &str) -> Result<(), String> {
    let home = home_dir();
    let allowed_prefixes: Vec<String> = vec![
        format!("{}/Music", home),
        format!("{}/Downloads", home),
        format!("{}/Desktop", home),
        format!("{}/Documents", home),
        format!("{}/Library/Pioneer", home),
        format!("{}/Library/Serato", home),
        format!("{}/Library/Application Support/Cadence", home),
        "/Volumes".to_string(),
    ];
    let path = std::path::Path::new(file_path);
    let canonical = path.canonicalize()
        .map_err(|e| format!("Cannot resolve path '{}': {}", file_path, e))?;
    for prefix in &allowed_prefixes {
        if let Ok(canonical_prefix) = std::path::Path::new(prefix).canonicalize() {
            if canonical.starts_with(&canonical_prefix) {
                return Ok(());
            }
        } else {
            // Prefix dir doesn't exist — skip rather than raw string fallback
            continue;
        }
    }
    Err(format!("Path '{}' is outside allowed directories", file_path))
}

/// Validate a Serato crate name to prevent path traversal.
/// Rejects names containing `/`, `\`, `..`, or null bytes.
fn validate_crate_name(name: &str) -> bool {
    !name.is_empty()
        && !name.contains('/')
        && !name.contains('\\')
        && !name.contains("..")
        && !name.contains('\0')
}

fn config_path() -> std::path::PathBuf {
    let home = home_dir();
    let dir = std::path::PathBuf::from(format!("{}/Library/Application Support/Cadence", home));
    let _ = std::fs::create_dir_all(&dir);
    dir.join("config.json")
}

fn load_path_config() -> PathConfig {
    let path = config_path();
    match std::fs::read_to_string(&path) {
        Ok(data) => serde_json::from_str(&data).unwrap_or_default(),
        Err(_) => PathConfig::default(),
    }
}

fn save_path_config(config: &PathConfig) -> Result<(), String> {
    let path = config_path();
    let json = serde_json::to_string_pretty(config)
        .map_err(|e| format!("Failed to serialize config: {e}"))?;
    let tmp = format!("{}.tmp", path.display());
    std::fs::write(&tmp, &json).map_err(|e| format!("Failed to write config: {e}"))?;
    std::fs::rename(&tmp, &path).map_err(|e| format!("Failed to save config: {e}"))?;
    Ok(())
}

static PATH_CONFIG_CACHE: Mutex<Option<PathConfig>> = Mutex::new(None);

fn get_cached_path_config() -> PathConfig {
    // Cache only — recovery from poisoned mutex is acceptable here
    let guard = PATH_CONFIG_CACHE.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(config) = guard.as_ref() {
        return config.clone();
    }
    drop(guard);
    let config = load_path_config();
    let mut guard = PATH_CONFIG_CACHE.lock().unwrap_or_else(|e| {
        eprintln!("[warn] PATH_CONFIG_CACHE poisoned, recovering");
        e.into_inner()
    });
    *guard = Some(config.clone());
    drop(guard);
    config
}

fn invalidate_path_config_cache() {
    let mut guard = PATH_CONFIG_CACHE.lock().unwrap_or_else(|e| {
        eprintln!("[warn] PATH_CONFIG_CACHE poisoned, recovering");
        e.into_inner()
    });
    *guard = None;
}

/// Get the rekordbox directory path (custom or default).
fn rb_dir(home: &str) -> String {
    let config = get_cached_path_config();
    config.rekordbox_dir.unwrap_or_else(|| format!("{}/Library/Pioneer/rekordbox", home))
}

/// Get the Serato directory path (custom or default).
fn serato_dir(home: &str) -> String {
    let config = get_cached_path_config();
    config.serato_dir.unwrap_or_else(|| format!("{}/Music/_Serato_", home))
}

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

#[derive(serde::Serialize, Clone)]
pub struct TopTrack {
    pub title: String,
    pub artist: String,
    pub bpm: String,
    pub key: String,
    pub genre: String,
    pub play_count: u32,
    pub file_path: String,
}

fn decode_utf16be(bytes: &[u8]) -> String {
    let words: Vec<u16> = bytes
        .chunks_exact(2)
        .map(|b| u16::from_be_bytes([b[0], b[1]]))
        .collect();
    String::from_utf16_lossy(&words)
        .trim_matches('\0')
        .to_string()
}

fn parse_serato_main_db(path: &str) -> HashMap<String, TopTrack> {
    let data = match std::fs::read(path) {
        Ok(d) => d,
        Err(e) => {
            eprintln!("[serato] Failed to read database at {}: {}", path, e);
            return HashMap::new();
        }
    };
    let mut tracks: HashMap<String, TopTrack> = HashMap::new();
    let mut i = 0usize;
    let max_iter = data.len() + 1; // safety cap: can't iterate more times than bytes
    let mut iter_count = 0usize;
    while i + 8 <= data.len() {
        iter_count += 1;
        if iter_count > max_iter { break; }
        if &data[i..i + 4] != b"otrk" {
            i += 1;
            continue;
        }
        let block_len =
            u32::from_be_bytes(data[i + 4..i + 8].try_into().unwrap_or([0; 4])) as usize;
        if block_len == 0 { i += 8; continue; }
        let end = (i + 8 + block_len).min(data.len());
        let mut j = i + 8;
        let mut file = String::new();
        let mut title = String::new();
        let mut artist = String::new();
        let mut bpm = String::new();
        let mut key = String::new();
        let mut genre = String::new();
        while j + 8 <= end {
            let tag = &data[j..j + 4];
            let tlen = u32::from_be_bytes(data[j + 4..j + 8].try_into().unwrap_or([0; 4])) as usize;
            if tlen == 0 { j += 8; continue; }
            let val = &data[(j + 8)..(j + 8 + tlen).min(end)];
            match tag {
                b"pfil" => {
                    let mut fp = decode_utf16be(val);
                    if !fp.starts_with('/') {
                        fp.insert(0, '/');
                    }
                    file = fp;
                }
                b"tsng" => title = decode_utf16be(val),
                b"tart" => artist = decode_utf16be(val),
                b"tbpm" => bpm = decode_utf16be(val),
                b"tkey" => key = decode_utf16be(val),
                b"tgen" => genre = decode_utf16be(val),
                _ => {}
            }
            j += 8 + tlen;
        }
        if !file.is_empty() {
            tracks.insert(
                file.clone(),
                TopTrack {
                    title,
                    artist,
                    bpm,
                    key,
                    genre,
                    play_count: 0,
                    file_path: file,
                },
            );
        }
        i = end;
    }
    tracks
}

fn parse_serato_session(path: &str) -> Vec<String> {
    let data = match std::fs::read(path) {
        Ok(d) => d,
        Err(e) => {
            eprintln!("[serato] Failed to read session file at {}: {}", path, e);
            return vec![];
        }
    };
    let mut played = Vec::new();
    let mut i = 0usize;
    let max_iter = data.len() + 1;
    let mut iter_count = 0usize;
    while i + 8 <= data.len() {
        iter_count += 1;
        if iter_count > max_iter { break; }
        let tag = &data[i..i + 4];
        let length = u32::from_be_bytes(data[i + 4..i + 8].try_into().unwrap_or([0; 4])) as usize;
        if length == 0 { i += 8; continue; }
        let inner = &data[(i + 8)..(i + 8 + length).min(data.len())];
        if tag == b"oent" {
            let mut j = 0usize;
            while j + 8 <= inner.len() {
                let t2 = &inner[j..j + 4];
                let l2 =
                    u32::from_be_bytes(inner[j + 4..j + 8].try_into().unwrap_or([0; 4])) as usize;
                if l2 == 0 { j += 8; continue; }
                if t2 == b"adat" {
                    let adat = &inner[(j + 8)..(j + 8 + l2).min(inner.len())];
                    let mut k = 0usize;
                    while k + 8 <= adat.len() {
                        let fid = u32::from_be_bytes(adat[k..k + 4].try_into().unwrap_or([0; 4]));
                        let flen =
                            u32::from_be_bytes(adat[k + 4..k + 8].try_into().unwrap_or([0; 4]))
                                as usize;
                        if flen == 0 { k += 8; continue; }
                        let fval = &adat[(k + 8)..(k + 8 + flen).min(adat.len())];
                        if fid == 0x02 {
                            let fp = decode_utf16be(fval);
                            if !fp.is_empty() {
                                played.push(fp);
                            }
                            break;
                        }
                        k += 8 + flen;
                    }
                }
                j += 8 + l2;
            }
        }
        i += 8 + length;
    }
    played
}

fn count_serato_plays(sessions_dir: &str) -> HashMap<String, u32> {
    let mut counts: HashMap<String, u32> = HashMap::new();
    let read_dir = match std::fs::read_dir(sessions_dir) {
        Ok(d) => d,
        Err(e) => {
            eprintln!("[serato] Failed to read sessions directory {}: {}", sessions_dir, e);
            return counts;
        }
    };
    for entry in read_dir.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) == Some("session") {
            for fp in parse_serato_session(&path.to_string_lossy()) {
                *counts.entry(fp).or_insert(0) += 1;
            }
        }
    }
    counts
}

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

fn count_rekordbox_tracks(rb_dir: &str) -> usize {
    let db_path = format!("{}/networkAnalyze6.db", rb_dir);
    rusqlite::Connection::open_with_flags(&db_path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
        .and_then(|conn| {
            conn.query_row("SELECT COUNT(*) FROM manage_tbl", [], |row| {
                row.get::<_, usize>(0)
            })
        })
        .unwrap_or(0)
}

fn count_serato_tracks(db_path: &str) -> usize {
    std::fs::read(db_path)
        .map(|bytes| bytes.windows(4).filter(|w| *w == b"otrk").count())
        .unwrap_or(0)
}

// ─────────────────────────────────────────────────────────────
//  REKORDBOX XML PARSER  (master.db is encrypted; use XML export)
// ─────────────────────────────────────────────────────────────

/// A single track parsed from the Rekordbox XML export.
#[derive(Clone, Default)]
struct RbXmlTrack {
    track_id: String,
    name: String,
    artist: String,
    album: String,
    genre: String,
    bpm: String,
    tonality: String, // key
    bitrate: i64,
    sample_rate: i64,
    total_time: i64, // seconds
    play_count: u32,
    rating: u32,
    date_added: String,
    #[allow(dead_code)]
    location: String,  // file:// URL
    file_path: String, // decoded local path
    label: String,
    remixer: String,
    year: String,
    comment: String,
    #[allow(dead_code)]
    kind: String, // e.g. "AIFF File"
    size: i64,    // bytes
    /// Path to ANLZ files directory (from djmdContent.AnalysisDataPath)
    analysis_path: String,
}

/// Playlist node from Rekordbox XML.
#[derive(Clone)]
struct RbXmlPlaylistNode {
    db_id: Option<String>, // DB playlist ID (sqlcipher only), None for XML source
    name: String,
    node_type: u8, // 0 = folder, 1 = playlist
    parent_id: Option<String>,
    track_keys: Vec<String>,
}

/// Full parsed result from Rekordbox XML.
#[derive(Clone)]
struct RbXmlResult {
    tracks: Vec<RbXmlTrack>,
    playlists: Vec<RbXmlPlaylistNode>,
}

/// Find the Rekordbox XML export file in known locations.
fn find_rekordbox_xml(home: &str) -> Option<String> {
    let candidates = [
        format!("{}/Music/Cadence/rekordbox_collection.xml", home),
        format!("{}/Documents/rekordbox export.xml", home),
        format!("{}/Downloads/rekordbox collection.xml", home),
        format!("{}/Music/rekordbox/rekordbox.xml", home),
    ];
    candidates
        .into_iter()
        .find(|p| std::path::Path::new(p).exists())
}

// ─────────────────────────────────────────────────────────────
//  REKORDBOX DATA CACHE — sqlcipher first, XML fallback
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

/// Get rekordbox data: try master.db via sqlcipher first, fall back to XML.
/// Results are cached in memory — call `clear_rb_cache()` after writes.
fn get_rekordbox_data(home: &str) -> Option<RbXmlResult> {
    // Check cache first
    {
        let cache = RB_DATA_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
        if let Some(ref data) = *cache {
            return Some(data.clone());
        }
    }

    let result = read_rekordbox_master_db(home)
        .or_else(|| {
            // Fallback to XML
            find_rekordbox_xml(home).map(|xml_path| parse_rekordbox_xml(&xml_path))
        });

    // Cache the result
    if let Some(ref data) = result {
        let mut cache = RB_DATA_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() });
        *cache = Some(data.clone());
    }

    result
}

/// Read rekordbox master.db via sqlcipher. Returns None if sqlcipher not installed
/// or master.db not found.
/// Guard that removes a temp file (and its parent dir) on drop, including panics.
/// Guard that removes a temp file on drop. Also removes parent if it matches
/// the expected `.tmp-rb-read` directory name (never removes arbitrary parents).
struct TempFileGuard(String);
impl Drop for TempFileGuard {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
        if let Some(parent) = std::path::Path::new(&self.0).parent() {
            // Only remove parent if it's our known temp directory
            if parent.file_name().and_then(|n| n.to_str()) == Some(".tmp-rb-read") {
                let _ = std::fs::remove_dir_all(parent);
            }
        }
    }
}

fn read_rekordbox_master_db(home: &str) -> Option<RbXmlResult> {
    let sqlcipher_bin = find_sqlcipher()?;
    let master_db = format!("{}/master.db", rb_dir(&home));
    if !std::path::Path::new(&master_db).exists() {
        return None;
    }

    let t0 = std::time::Instant::now();
    let backup_dir = format!("{}/Music/Cadence/Backups/.tmp-rb-read", home);
    let _ = std::fs::create_dir_all(&backup_dir);
    let plain_path = format!("{}/master_plain_read.db", backup_dir);
    let _temp_guard = TempFileGuard(plain_path.clone());

    // Decrypt
    if let Err(e) = decrypt_master_db(&sqlcipher_bin, &master_db, &plain_path) {
        eprintln!("[rb-reader] decrypt failed: {}", e);
        let _ = std::fs::remove_file(&plain_path);
        return None;
    }
    // compat string not needed for read-only path

    let result = (|| -> Result<RbXmlResult, String> {
        let conn = rusqlite::Connection::open(&plain_path)
            .map_err(|e| format!("open plain db: {}", e))?;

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

    // Cleanup handled by _temp_guard on drop (including panics)

    match result {
        Ok(data) => {
            eprintln!("[rb-reader] loaded {} tracks, {} playlists from master.db in {:?}",
                data.tracks.len(), data.playlists.len(), t0.elapsed());
            Some(data)
        }
        Err(e) => {
            eprintln!("[rb-reader] master.db query failed: {} — falling back to XML", e);
            None
        }
    }
}

/// Decode a `file://localhost/...` URL to a local path.
fn decode_rb_location(loc: &str) -> String {
    let stripped = loc.strip_prefix("file://localhost").unwrap_or(loc);
    // Percent-decode into raw bytes, then convert to UTF-8
    let src = stripped.as_bytes();
    let mut buf: Vec<u8> = Vec::with_capacity(src.len());
    let mut i = 0;
    while i < src.len() {
        if src[i] == b'%' && i + 2 < src.len() {
            if let Some(hex) = stripped.get(i + 1..i + 3) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    buf.push(val);
                    i += 3;
                    continue;
                }
            }
        }
        buf.push(src[i]);
        i += 1;
    }
    String::from_utf8(buf).unwrap_or_else(|e| {
        eprintln!("[warn] non-UTF-8 path in rekordbox location: {:?}", loc);
        String::from_utf8_lossy(e.as_bytes()).into_owned()
    })
}

/// Extract an XML attribute value: `key="value"` → `value`
fn xml_attr<'a>(tag: &'a str, attr_name: &str) -> &'a str {
    let needle = format!("{}=\"", attr_name);
    if let Some(start) = tag.find(&needle) {
        let val_start = start + needle.len();
        if let Some(end) = tag[val_start..].find('"') {
            return &tag[val_start..val_start + end];
        }
    }
    ""
}

/// Unescape basic XML entities (&amp; &lt; &gt; &quot; &apos;)
fn xml_unescape(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
}

/// Parse the Rekordbox XML export file.
fn parse_rekordbox_xml(path: &str) -> RbXmlResult {
    let content = match std::fs::read_to_string(path) {
        Ok(c) => c,
        Err(_) => {
            return RbXmlResult {
                tracks: vec![],
                playlists: vec![],
            }
        }
    };

    let mut tracks: Vec<RbXmlTrack> = Vec::new();
    let mut playlists: Vec<RbXmlPlaylistNode> = Vec::new();

    // ── Parse <TRACK ...> elements in <COLLECTION> ──
    // Each TRACK is a single tag (may be self-closing or have children, but attrs are on the opening tag)
    let mut pos = 0;
    while let Some(idx) = content[pos..].find("<TRACK ") {
        let abs = pos + idx;
        // Find end of opening tag (could be > or />)
        let tag_end = content[abs..]
            .find('>')
            .map(|e| abs + e)
            .unwrap_or(content.len());
        let tag = &content[abs..=tag_end];

        // Only parse tracks inside COLLECTION (they have TrackID)
        let track_id = xml_attr(tag, "TrackID");
        if !track_id.is_empty() {
            let location = xml_unescape(xml_attr(tag, "Location"));
            let file_path = decode_rb_location(&location);
            if validate_file_path(&file_path).is_err() {
                continue; // Skip tracks with invalid/malicious paths
            }
            let total_time: i64 = xml_attr(tag, "TotalTime").parse().unwrap_or(0);
            let bitrate: i64 = xml_attr(tag, "BitRate").parse().unwrap_or(0);
            let sample_rate: i64 = xml_attr(tag, "SampleRate").parse().unwrap_or(0);
            let play_count: u32 = xml_attr(tag, "PlayCount").parse().unwrap_or(0);
            let rating: u32 = xml_attr(tag, "Rating").parse().unwrap_or(0);
            let size: i64 = xml_attr(tag, "Size").parse().unwrap_or(0);

            tracks.push(RbXmlTrack {
                track_id: track_id.to_string(),
                name: xml_unescape(xml_attr(tag, "Name")),
                artist: xml_unescape(xml_attr(tag, "Artist")),
                album: xml_unescape(xml_attr(tag, "Album")),
                genre: xml_unescape(xml_attr(tag, "Genre")),
                bpm: xml_attr(tag, "AverageBpm").to_string(),
                tonality: xml_attr(tag, "Tonality").to_string(),
                bitrate,
                sample_rate,
                total_time,
                play_count,
                rating,
                date_added: xml_attr(tag, "DateAdded").to_string(),
                location,
                file_path,
                label: xml_unescape(xml_attr(tag, "Label")),
                remixer: xml_unescape(xml_attr(tag, "Remixer")),
                year: xml_attr(tag, "Year").to_string(),
                comment: xml_unescape(xml_attr(tag, "Comments")),
                kind: xml_attr(tag, "Kind").to_string(),
                size,
                analysis_path: String::new(), // XML source has no ANLZ path
            });
        }
        pos = tag_end + 1;
    }

    // ── Parse <NODE ...> elements in <PLAYLISTS> ──
    // We use a simple depth-tracking approach with a parent stack
    let playlists_start = content.find("<PLAYLISTS>").unwrap_or(content.len());
    let playlists_end = content.find("</PLAYLISTS>").unwrap_or(content.len());
    if playlists_start < playlists_end {
        let pl_section = &content[playlists_start..playlists_end];
        let mut parent_stack: Vec<String> = Vec::new(); // stack of node IDs
        let mut node_counter: usize = 0;

        let mut ppos = 0;
        while ppos < pl_section.len() {
            // Check for closing NODE tag
            if pl_section[ppos..].starts_with("</NODE>") {
                parent_stack.pop();
                ppos += 7;
                continue;
            }
            // Check for opening NODE tag
            if pl_section[ppos..].starts_with("<NODE ") {
                let tag_e = pl_section[ppos..]
                    .find('>')
                    .map(|e| ppos + e)
                    .unwrap_or(pl_section.len());
                let tag = &pl_section[ppos..=tag_e];
                let name = xml_unescape(xml_attr(tag, "Name"));
                let ntype: u8 = xml_attr(tag, "Type").parse().unwrap_or(0);

                if name != "ROOT" && !name.is_empty() {
                    node_counter += 1;
                    let node_id = format!("rbxml:{}", node_counter);
                    let parent_id = parent_stack.last().cloned();

                    // Collect track keys if it's a playlist (Type=1)
                    let mut track_keys: Vec<String> = Vec::new();
                    if ntype == 1 {
                        // Scan inside this node for <TRACK Key="..."/> entries
                        // They're between current pos and the matching </NODE>
                        let inner_start = tag_e + 1;
                        let mut scan = inner_start;
                        while scan < pl_section.len() {
                            if pl_section[scan..].starts_with("</NODE>") {
                                break;
                            }
                            if pl_section[scan..].starts_with("<TRACK ") {
                                let tk_end = pl_section[scan..]
                                    .find('>')
                                    .map(|e| scan + e)
                                    .unwrap_or(pl_section.len());
                                let tk_tag = &pl_section[scan..=tk_end];
                                let key_val = xml_attr(tk_tag, "Key");
                                if !key_val.is_empty() {
                                    track_keys.push(key_val.to_string());
                                }
                                scan = tk_end + 1;
                            } else {
                                scan += 1;
                            }
                        }
                    }

                    playlists.push(RbXmlPlaylistNode {
                        db_id: None, // XML source has no DB ID
                        name,
                        node_type: ntype,
                        parent_id,
                        track_keys,
                    });

                    // Self-closing tag? Don't push to stack
                    let is_self_closing = tag.ends_with("/>");
                    if !is_self_closing {
                        parent_stack.push(node_id);
                    }
                } else if name == "ROOT" {
                    // ROOT node — push a sentinel
                    let is_self_closing = tag.ends_with("/>");
                    if !is_self_closing {
                        parent_stack.push("ROOT".to_string());
                    }
                }

                ppos = tag_e + 1;
                continue;
            }
            ppos += 1;
        }
    }

    RbXmlResult { tracks, playlists }
}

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

/// Current analysis logic version. Bump when analysis output changes semantically.
const ANALYSIS_VERSION: i64 = 1;

fn analysis_db_path() -> std::path::PathBuf {
    let home = std::env::var("HOME").unwrap_or_default();
    let dir = format!("{}/Library/Application Support/Cadence", home);
    let _ = std::fs::create_dir_all(&dir);
    std::path::PathBuf::from(dir).join("analysis.db")
}

/// Compute a fingerprint from source library file mtimes.
/// Changes when rekordbox master.db or Serato database V2 is modified.
fn source_fingerprint() -> String {
    let home = std::env::var("HOME").unwrap_or_default();
    let rb_mtime = {
        let master = format!("{}/master.db", rb_dir(&home));
        std::fs::metadata(&master).ok()
            .and_then(|m| m.modified().ok())
            .map(|t| t.duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_secs())
            .unwrap_or(0)
    };
    let sr_mtime = {
        let db = format!("{}/database V2", serato_dir(&home));
        std::fs::metadata(&db).ok()
            .and_then(|m| m.modified().ok())
            .map(|t| t.duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_secs())
            .unwrap_or(0)
    };
    format!("rb:{},sr:{}", rb_mtime, sr_mtime)
}

fn init_analysis_db(conn: &rusqlite::Connection) {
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
    ).ok(); // best-effort — tables may already exist
    // Migrations: add columns if missing (idempotent — ALTER silently fails if column exists)
    conn.execute("ALTER TABLE analysis_meta ADD COLUMN metadata_issues_json TEXT", []).ok();
    conn.execute("ALTER TABLE analysis_meta ADD COLUMN source_fingerprint TEXT", []).ok();
    conn.execute("ALTER TABLE analysis_meta ADD COLUMN duplicate_result_json TEXT", []).ok();
    conn.execute("ALTER TABLE health_tracks ADD COLUMN flagged INTEGER DEFAULT 0", []).ok();
}

fn save_analysis_summary(counts: &HealthCounts, track_count: usize) {
    let path = analysis_db_path();
    let conn = match rusqlite::Connection::open(&path) {
        Ok(c) => c,
        Err(e) => { eprintln!("[analysis] failed to open db: {e}"); return; }
    };
    init_analysis_db(&conn);

    let lib_filter = ACTIVE_LIBRARY_FILTER.lock()
        .unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned"); e.into_inner() })
        .clone();
    let scan_date = chrono::Utc::now().to_rfc3339();
    let counts_json = serde_json::to_string(counts).unwrap_or_default();

    // Serialize metadata issues from in-memory cache if available
    let meta_issues_json: Option<String> = {
        let cache = METADATA_ISSUES_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned"); e.into_inner() });
        cache.as_ref().and_then(|issues| serde_json::to_string(issues).ok())
    };

    // Serialize duplicate result from in-memory cache if available
    let dup_result_json: Option<String> = {
        let cache = DUPLICATE_RESULT_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned"); e.into_inner() });
        cache.as_ref().and_then(|result| serde_json::to_string(result).ok())
    };

    let fingerprint = source_fingerprint();

    conn.execute(
        "INSERT OR REPLACE INTO analysis_meta (id, scan_date, track_count, version, lib_filter, counts_json, metadata_issues_json, duplicate_result_json, source_fingerprint)
         VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        rusqlite::params![scan_date, track_count as i64, ANALYSIS_VERSION, lib_filter, counts_json, meta_issues_json, dup_result_json, fingerprint],
    ).ok(); // best-effort
}

fn save_health_tracks(tracks: &[HealthTrack]) {
    let path = analysis_db_path();
    let conn = match rusqlite::Connection::open(&path) {
        Ok(c) => c,
        Err(e) => { eprintln!("[analysis] failed to open db for tracks: {e}"); return; }
    };
    init_analysis_db(&conn);

    // Batch write in a single transaction — DELETE + INSERTs are atomic.
    // If anything fails mid-write, the old data is preserved (rollback).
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
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)"
    ) {
        Ok(s) => s,
        Err(e) => { eprintln!("[analysis] prepare failed: {e}"); conn.execute("ROLLBACK", []).ok(); return; }
    };
    for t in tracks {
        stmt.execute(rusqlite::params![
            t.file_path, t.title, t.artist, t.genre, t.bpm, t.key,
            t.bitrate, t.source, t.play_count, t.date_added,
        ]).ok(); // best-effort per row
    }
    conn.execute("COMMIT", []).ok();
}

/// Check that persisted analysis is fresh: version matches AND source DB mtimes haven't changed.
fn is_analysis_fresh(conn: &rusqlite::Connection) -> bool {
    let row: Option<(i64, Option<String>)> = conn.query_row(
        "SELECT version, source_fingerprint FROM analysis_meta WHERE id = 1", [],
        |r| Ok((r.get(0)?, r.get(1)?)),
    ).ok();
    match row {
        Some((v, Some(fp))) => v == ANALYSIS_VERSION && fp == source_fingerprint(),
        Some((v, None)) => v == ANALYSIS_VERSION, // legacy row without fingerprint — accept it
        None => false,
    }
}

fn load_health_tracks_from_db() -> Option<Vec<HealthTrack>> {
    let path = analysis_db_path();
    if !path.exists() { return None; }
    let conn = rusqlite::Connection::open_with_flags(
        &path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
    ).ok()?;
    if !is_analysis_fresh(&conn) { return None; }

    let mut stmt = conn.prepare(
        "SELECT file_path, title, artist, genre, bpm, key, bitrate, source, play_count, date_added FROM health_tracks"
    ).ok()?;
    let rows = stmt.query_map([], |row| {
        Ok(HealthTrack {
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
        })
    }).ok()?;

    let tracks: Vec<HealthTrack> = rows.flatten().collect();
    if tracks.is_empty() { return None; }

    // Apply active library filter (same as in-memory path)
    let lib_filter = ACTIVE_LIBRARY_FILTER.lock()
        .unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned"); e.into_inner() })
        .clone();
    let filtered = if lib_filter == "rekordbox" {
        tracks.into_iter().filter(|t| t.source == "rekordbox").collect()
    } else if lib_filter == "serato" {
        tracks.into_iter().filter(|t| t.source == "serato").collect()
    } else {
        tracks
    };

    Some(filtered)
}

fn load_metadata_issues_from_db() -> Option<Vec<HealthTrack>> {
    let path = analysis_db_path();
    if !path.exists() { return None; }
    let conn = rusqlite::Connection::open_with_flags(
        &path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
    ).ok()?;
    if !is_analysis_fresh(&conn) { return None; }

    let json: Option<String> = conn.query_row(
        "SELECT metadata_issues_json FROM analysis_meta WHERE id = 1", [],
        |r| r.get(0),
    ).ok()?;
    serde_json::from_str::<Vec<HealthTrack>>(&json?).ok()
}

fn load_duplicate_result_from_db() -> Option<DuplicateResult> {
    let path = analysis_db_path();
    if !path.exists() { return None; }
    let conn = rusqlite::Connection::open_with_flags(
        &path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
    ).ok()?;
    if !is_analysis_fresh(&conn) { return None; }

    let json: Option<String> = conn.query_row(
        "SELECT duplicate_result_json FROM analysis_meta WHERE id = 1", [],
        |r| r.get(0),
    ).ok()?;
    serde_json::from_str::<DuplicateResult>(&json?).ok()
}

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
            || t.title.trim().is_empty()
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

/// Clear the durable analysis cache (analysis.db).
/// Called from Settings → Clear Cache so persisted data doesn't survive a user-initiated reset.
fn clear_analysis_db() {
    let path = analysis_db_path();
    if path.exists() {
        std::fs::remove_file(&path).ok(); // best-effort — recreated on next Analyze
    }
}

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

#[tauri::command]
fn get_missing_tags_tracks() -> Vec<HealthTrack> {
    collect_all_health_tracks()
        .into_iter()
        .filter_map(|mut t| {
            let mut missing = Vec::new();
            if t.artist.trim().is_empty() { missing.push("artist".into()); }
            if t.title.trim().is_empty() { missing.push("title".into()); }
            if t.bpm.trim().is_empty() || t.bpm.trim() == "0" || t.bpm.trim() == "0.00" {
                missing.push("bpm".into());
            }
            if t.key.trim().is_empty() { missing.push("key".into()); }
            // Genre-only tracks are not flagged — genre is included as extra info when other fields are missing
            let has_critical = !missing.is_empty();
            if t.genre.trim().is_empty() { missing.push("genre".into()); }
            if !has_critical { None } else {
                t.missing_fields = missing;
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

/// Normalize a string for content matching: lowercase, trim, collapse whitespace
fn normalize_str(s: &str) -> String {
    s.to_lowercase()
        .trim()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

/// Round BPM to nearest integer for matching
fn round_bpm(bpm_str: &str) -> String {
    bpm_str
        .parse::<f64>()
        .map(|v| format!("{}", v.round() as i64))
        .unwrap_or_default()
}

/// Parse duration string to seconds for ±2s matching
fn parse_duration_secs(dur: &str) -> Option<i64> {
    // Handles "M:SS", "MM:SS", "H:MM:SS", or raw seconds
    let parts: Vec<&str> = dur.split(':').collect();
    match parts.len() {
        1 => parts[0].parse::<f64>().ok().map(|v| v as i64),
        2 => {
            let m = parts[0].parse::<i64>().ok()?;
            let s = parts[1].parse::<i64>().ok()?;
            Some(m * 60 + s)
        }
        3 => {
            let h = parts[0].parse::<i64>().ok()?;
            let m = parts[1].parse::<i64>().ok()?;
            let s = parts[2].parse::<i64>().ok()?;
            Some(h * 3600 + m * 60 + s)
        }
        _ => None,
    }
}

/// Bucket duration to nearest 6-second window for pre-filter grouping (allows ±3s overlap).
/// Actual duplicate comparison should verify precise duration tolerance.
fn duration_bucket(dur: &str) -> String {
    match parse_duration_secs(dur) {
        Some(s) => format!("{}", (s / 6) * 6), // 6-second buckets
        None => String::new(),
    }
}

/// Normalize musical key string for matching.
/// Maps both Camelot notation (e.g., "8A") and standard notation (e.g., "Am")
/// to a canonical lowercase form so duplicates tagged in different systems match.
fn normalize_key(s: &str) -> String {
    let trimmed = s.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    match trimmed.to_uppercase().as_str() {
        "1A" | "ABM" => "abm",
        "1B" | "B" => "b",
        "2A" | "EBM" => "ebm",
        "2B" | "F#" | "GB" => "f#",
        "3A" | "BBM" => "bbm",
        "3B" | "DB" | "C#" => "db",
        "4A" | "FM" => "fm",
        "4B" | "AB" | "G#" => "ab",
        "5A" | "CM" => "cm",
        "5B" | "EB" | "D#" => "eb",
        "6A" | "GM" => "gm",
        "6B" | "BB" | "A#" => "bb",
        "7A" | "DM" => "dm",
        "7B" | "F" => "f",
        "8A" | "AM" => "am",
        "8B" | "C" => "c",
        "9A" | "EM" => "em",
        "9B" | "G" => "g",
        "10A" | "BM" => "bm",
        "10B" | "D" => "d",
        "11A" | "F#M" | "GBM" => "f#m",
        "11B" | "A" => "a",
        "12A" | "DBM" | "C#M" => "c#m",
        "12B" | "E" => "e",
        _ => return trimmed.to_lowercase(),
    }.to_string()
}

/// Deterministic cluster ID from sorted file paths
fn cluster_id(paths: &[&str]) -> String {
    use std::collections::BTreeSet;
    let sorted: BTreeSet<&str> = paths.iter().copied().collect();
    let combined = sorted.into_iter().collect::<Vec<_>>().join("|");
    // Simple deterministic hash using the string itself (stable across runs)
    format!("dup-{:016x}", {
        let mut h: u64 = 0xcbf29ce484222325; // FNV-1a offset basis
        for b in combined.as_bytes() {
            h ^= *b as u64;
            h = h.wrapping_mul(0x100000001b3); // FNV prime
        }
        h
    })
}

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

/// Parse a Serato .crate file → list of track file paths
fn parse_serato_crate(path: &str) -> Vec<String> {
    let data = match std::fs::read(path) {
        Ok(d) => d,
        Err(_) => return vec![],
    };
    let mut tracks = Vec::new();
    let mut i = 0usize;
    let max_iter = data.len() + 1;
    let mut iter_count = 0usize;
    while i + 8 <= data.len() {
        iter_count += 1;
        if iter_count > max_iter { break; }
        if &data[i..i + 4] != b"otrk" {
            i += 1;
            continue;
        }
        let block_len =
            u32::from_be_bytes(data[i + 4..i + 8].try_into().unwrap_or([0; 4])) as usize;
        if block_len == 0 { i += 8; continue; }
        let end = (i + 8 + block_len).min(data.len());
        let mut j = i + 8;
        while j + 8 <= end {
            let tag = &data[j..j + 4];
            let tlen = u32::from_be_bytes(data[j + 4..j + 8].try_into().unwrap_or([0; 4])) as usize;
            if tlen == 0 { j += 8; continue; }
            let val = &data[(j + 8)..(j + 8 + tlen).min(end)];
            if tag == b"ptrk" {
                let mut fp = decode_utf16be(val);
                if !fp.starts_with('/') {
                    fp.insert(0, '/');
                }
                tracks.push(fp);
            }
            j += 8 + tlen;
        }
        i = end;
    }
    tracks
}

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

/// Canonical path normalization used everywhere in Cadence.
/// Handles file:// URLs, percent-encoding, backslashes, case, whitespace,
/// surrounding quotes, and repeated slashes.
/// Sanitize a string for safe interpolation into a SQLite single-quoted literal.
///
/// Threat model: all input values originate from local library files (track metadata,
/// file paths), not from network sources. This sanitizer is defense-in-depth.
///
/// SQLite string literals only require single-quote doubling (' → '').
/// We also strip null bytes and ASCII control characters (except tab/newline)
/// to prevent truncation and injection via non-printable characters.
/// Max length is capped to prevent excessively large SQL statements.
///
/// Future: migrate to rusqlite with bundled-sqlcipher for parameterized queries.
fn sanitize_sql_string(s: &str) -> String {
    const MAX_SQL_STRING_LEN: usize = 4096;
    let truncated = if s.len() > MAX_SQL_STRING_LEN { &s[..MAX_SQL_STRING_LEN] } else { s };

    // Strip control characters first
    let cleaned: String = truncated
        .chars()
        .filter(|c| {
            !c.is_control() || *c == '\t' || *c == '\n' || *c == '\r'
        })
        .collect();

    // In the sqlcipher CLI context, the full SQL string (including multiple statements)
    // is passed as a single argument. An attacker who can inject a semicolon, comment
    // marker, or dangerous keyword can break out of the quoted value and execute
    // arbitrary SQL. Block these patterns before quoting.

    // Remove statement terminators and comment markers
    let cleaned = cleaned
        .replace(';', "")
        .replace("--", "")
        .replace("/*", "")
        .replace("*/", "");

    // Block dangerous SQL keywords (case-insensitive) that could be used to
    // escalate from a value context to a command context in sqlcipher CLI.
    // We check the uppercase form and replace with empty string.
    let upper = cleaned.to_uppercase();
    let dangerous_keywords = ["ATTACH", "DETACH", "PRAGMA", "LOAD_EXTENSION", ".IMPORT", ".SHELL", ".SYSTEM"];
    for kw in &dangerous_keywords {
        if upper.contains(kw) {
            // Strip the keyword (case-insensitive) by rebuilding without it
            let mut result = cleaned.clone();
            // Remove all case variations
            while {
                let upper_check = result.to_uppercase();
                upper_check.contains(kw)
            } {
                if let Some(pos) = result.to_uppercase().find(kw) {
                    result = format!("{}{}", &result[..pos], &result[pos + kw.len()..]);
                } else {
                    break;
                }
            }
            return result.replace('\'', "''");
        }
    }

    cleaned.replace('\'', "''")
}

fn normalize_path(p: &str) -> String {
    if p.is_empty() {
        return String::new();
    }
    // 1. Trim whitespace and surrounding quotes
    let s = p.trim().trim_matches('"').trim_matches('\'');
    if s.is_empty() {
        return String::new();
    }
    // 2. Strip file:// URL scheme
    //    file://localhost/Users/… → /Users/…   (strip 16 chars)
    //    file:///Users/…          → /Users/…   (strip 7 chars, keep 3rd slash)
    let s = if let Some(rest) = s.strip_prefix("file://localhost") {
        rest
    } else if s.starts_with("file:///") {
        &s[7..] // keep the third slash as the leading /
    } else {
        s
    };
    // 3. Percent-decode into raw bytes, then convert to UTF-8
    let bytes = s.as_bytes();
    let mut buf: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(val) = u8::from_str_radix(
                std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or(""),
                16,
            ) {
                buf.push(val);
                i += 3;
                continue;
            }
        }
        buf.push(bytes[i]);
        i += 1;
    }
    let decoded = String::from_utf8(buf).unwrap_or_else(|e| String::from_utf8_lossy(e.as_bytes()).into_owned());
    // 4. Backslashes → forward slashes
    let s = decoded.replace('\\', "/");
    // 5. Collapse repeated slashes (but keep leading slash)
    let mut result = String::with_capacity(s.len());
    let mut prev_slash = false;
    for (idx, ch) in s.chars().enumerate() {
        if ch == '/' {
            if !prev_slash || idx == 0 {
                result.push('/');
            }
            prev_slash = true;
        } else {
            prev_slash = false;
            result.push(ch);
        }
    }
    // 6. Lowercase (macOS is case-insensitive)
    result.to_lowercase()
}

/// Alias kept for readability in membership context — delegates to canonical normalize_path.
#[inline]
fn normalize_membership_path(p: &str) -> String {
    normalize_path(p)
}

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

fn csv_escape(s: &str) -> String {
    if s.contains(',') || s.contains('"') || s.contains('\n') {
        format!("\"{}\"", s.replace('"', "\"\""))
    } else {
        s.to_string()
    }
}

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

/// Read Serato beat grid from a track's audio file GEOB tags.
/// Returns beat entries compatible with the ANLZ format.
fn load_serato_beats(file_path: &str) -> Option<Vec<AnlzBeatEntry>> {
    use lofty::prelude::*;
    let tagged = lofty::read_from_path(file_path).ok()?;
    let tag = tagged.primary_tag()?;

    // Find Serato BeatGrid GEOB
    for item in tag.items() {
        if let lofty::tag::ItemValue::Binary(data) = item.value() {
            // GEOB binary: encoding(1) + mime(null-term) + filename(null-term) + description(null-term) + payload
            // lofty may store just the payload or the full frame — check for "Serato BeatGrid" in the data
            let desc_needle = b"Serato BeatGrid";
            if let Some(pos) = data.windows(desc_needle.len()).position(|w| w == desc_needle) {
                // Find the null after the description
                let payload_start = data[pos..].iter().position(|&b| b == 0).map(|p| pos + p + 1)?;
                let payload = &data[payload_start..];
                if payload.len() < 6 { return None; }
                // Parse: version(2) + num_markers(4BE) + markers...
                let num_markers = u32::from_be_bytes(payload[2..6].try_into().ok()?) as usize;
                let mut beats = Vec::new();
                let mut off = 6;
                let duration_secs = 300.0f64; // estimate — will be refined by audio duration

                for _ in 0..num_markers {
                    if off + 9 > payload.len() { break; }
                    let pos_secs = f32::from_be_bytes(payload[off..off+4].try_into().ok()?) as f64;
                    let bpm = f32::from_be_bytes(payload[off+4..off+8].try_into().ok()?) as f64;
                    let _beats_till_next = payload[off+8];
                    if bpm > 0.0 {
                        // Generate beats from this marker at the given BPM until the next marker
                        let beat_sec = 60.0 / bpm;
                        let mut t = pos_secs;
                        let mut beat_num = 1u16;
                        while t < duration_secs && beats.len() < 5000 {
                            beats.push(AnlzBeatEntry {
                                beat: beat_num,
                                bpm,
                                time_ms: (t * 1000.0) as u32,
                            });
                            t += beat_sec;
                            beat_num = if beat_num >= 4 { 1 } else { beat_num + 1 };
                        }
                    }
                    off += 9;
                }
                // Terminal marker
                if off + 8 <= payload.len() {
                    let _term_pos = f32::from_be_bytes(payload[off..off+4].try_into().ok()?);
                    let term_bpm = f32::from_be_bytes(payload[off+4..off+8].try_into().ok()?) as f64;
                    if term_bpm > 0.0 && beats.is_empty() {
                        // Single-BPM track with only terminal marker
                        let beat_sec = 60.0 / term_bpm;
                        let mut t = 0.0;
                        let mut beat_num = 1u16;
                        while t < duration_secs && beats.len() < 5000 {
                            beats.push(AnlzBeatEntry { beat: beat_num, bpm: term_bpm, time_ms: (t * 1000.0) as u32 });
                            t += beat_sec;
                            beat_num = if beat_num >= 4 { 1 } else { beat_num + 1 };
                        }
                    }
                }
                if !beats.is_empty() { return Some(beats); }
            }
        }
    }
    None
}

/// Read Serato autotags (BPM, key, gain) from audio file GEOB tags.
fn load_serato_autotags(file_path: &str) -> Option<(f64, String)> {
    use lofty::prelude::*;
    let tagged = lofty::read_from_path(file_path).ok()?;
    let tag = tagged.primary_tag()?;

    for item in tag.items() {
        if let lofty::tag::ItemValue::Binary(data) = item.value() {
            let desc_needle = b"Serato Autotags";
            if let Some(pos) = data.windows(desc_needle.len()).position(|w| w == desc_needle) {
                let payload_start = data[pos..].iter().position(|&b| b == 0).map(|p| pos + p + 1)?;
                let payload = &data[payload_start..];
                if payload.len() < 4 { return None; }
                // version(2) + BPM(null-term) + key(null-term) + gain(null-term)
                let rest = &payload[2..];
                let parts: Vec<&[u8]> = rest.splitn(4, |&b| b == 0).collect();
                let bpm: f64 = std::str::from_utf8(parts.first()?).ok()?.parse().ok()?;
                let key = std::str::from_utf8(parts.get(1)?).ok()?.to_string();
                return Some((bpm, key));
            }
        }
    }
    None
}

/// Try to load waveform data from rekordbox ANLZ files for a given track.
/// Returns WaveformData in the same format as the FFT analyzer if found.
fn load_anlz_waveform(file_path: &str) -> Option<WaveformData> {
    // Look up the track's analysis_path from the cached rb data
    let analysis_path = {
        let cache = RB_DATA_CACHE.lock().unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned"); e.into_inner() });
        let data = cache.as_ref()?;
        let norm_fp = file_path.replace('\\', "/").to_lowercase();
        data.tracks.iter()
            .find(|t| t.file_path.replace('\\', "/").to_lowercase() == norm_fp)
            .map(|t| t.analysis_path.clone())
            .filter(|p| !p.is_empty())?
    };

    // Build the full path to the ANLZ EXT file
    let home = std::env::var("HOME").unwrap_or_default();
    let rb_share = format!("{}/share", rb_dir(&home));
    let ext_path = format!("{}{}/ANLZ0000.EXT", rb_share, analysis_path);

    if !std::path::Path::new(&ext_path).exists() {
        return None;
    }

    let data = std::fs::read(&ext_path).ok()?;
    if data.len() < 28 || &data[0..4] != b"PMAI" {
        return None;
    }

    // Parse ANLZ sections to find PWV5 (high-res color waveform)
    let mut offset = 28; // After PMAI header
    while offset + 12 < data.len() {
        let tag = &data[offset..offset+4];
        let hdr_len = u32::from_be_bytes(data[offset+4..offset+8].try_into().ok()?) as usize;
        let total_len = u32::from_be_bytes(data[offset+8..offset+12].try_into().ok()?) as usize;

        if total_len == 0 || total_len > data.len() - offset {
            break;
        }

        if tag == b"PWV5" && hdr_len <= total_len && offset + total_len <= data.len() {
            let wv_data = &data[offset + hdr_len..offset + total_len];
            return parse_pwv5_to_waveform(wv_data);
        }

        offset += total_len;
    }

    None
}

/// Convert PWV5 data (2 bytes per entry: height + color) into WaveformData.
/// The color byte encodes a hue that maps roughly to frequency bands:
///   red tones → bass, green tones → mid, blue/purple tones → high
fn parse_pwv5_to_waveform(wv_data: &[u8]) -> Option<WaveformData> {
    if wv_data.len() < 4 {
        return None;
    }

    let entry_count = wv_data.len() / 2;
    // Downsample to ~1200 points to match the FFT waveform size
    let target_points = 1200usize;
    let step = (entry_count as f32 / target_points as f32).max(1.0);

    let mut bass = Vec::with_capacity(target_points);
    let mut mid = Vec::with_capacity(target_points);
    let mut high = Vec::with_capacity(target_points);

    let mut i = 0.0f32;
    while (i as usize) < entry_count {
        let idx = (i as usize) * 2;
        if idx + 1 >= wv_data.len() { break; }

        let height = wv_data[idx] as f32 / 255.0;
        let color = wv_data[idx + 1];

        // Decompose the color byte into RGB-ish frequency bands.
        // rekordbox PWV5 color encoding: the byte represents a hue/intensity
        // where lower values = blue (high freq), mid values = green (mid), higher = red (bass)
        // This is a simplified mapping — rekordbox's exact encoding is more complex
        // but this gives a good visual approximation.
        let r = if color > 128 { (color as f32 - 128.0) / 127.0 } else { 0.0 };
        let g = if color > 64 && color <= 192 { (1.0 - ((color as f32 - 128.0).abs() / 64.0)).max(0.0) } else { 0.0 };
        let b = if color < 128 { (128.0 - color as f32) / 128.0 } else { 0.0 };

        bass.push(height * r.max(0.15)); // bass always has some presence when height > 0
        mid.push(height * g.max(0.1));
        high.push(height * b.max(0.1));

        i += step;
    }

    if bass.is_empty() {
        return None;
    }

    // Estimate duration from entry count (rekordbox uses ~150 entries per second for PWV5)
    let duration_secs = entry_count as f32 / 150.0;

    Some(WaveformData { bass, mid, high, duration_secs })
}

/// A cue point or loop from rekordbox ANLZ data.
#[derive(serde::Serialize, Clone)]
struct AnlzCuePoint {
    /// Hot cue number (0-7) or -1 for memory cue
    hot_cue: i32,
    /// Position in milliseconds from track start
    time_ms: u32,
    /// Loop end position (0 if not a loop)
    loop_end_ms: u32,
    /// Cue type: "cue" or "loop"
    kind: String,
    /// Color as hex (from PCO2, empty from PCOB)
    color: String,
    /// User label (from PCO2, empty from PCOB)
    label: String,
}

/// A beat grid entry from rekordbox ANLZ data.
#[derive(serde::Serialize, Clone)]
struct AnlzBeatEntry {
    /// Beat number in bar (1-4)
    beat: u16,
    /// BPM at this point (supports variable BPM tracks)
    bpm: f64,
    /// Position in milliseconds
    time_ms: u32,
}

/// All pre-analyzed data from rekordbox ANLZ files for a single track.
#[derive(serde::Serialize, Clone)]
struct AnlzData {
    cues: Vec<AnlzCuePoint>,
    beats: Vec<AnlzBeatEntry>,
    has_waveform: bool,
}

/// Read all ANLZ sections from a file, returning (tag, header_len, raw_section_bytes).
fn read_anlz_sections(path: &str) -> Vec<([u8; 4], usize, Vec<u8>)> {
    let data = match std::fs::read(path) {
        Ok(d) => d,
        Err(_) => return vec![],
    };
    if data.len() < 28 || &data[0..4] != b"PMAI" {
        return vec![];
    }
    let mut sections = Vec::new();
    let mut offset = 28;
    while offset + 12 < data.len() {
        let mut tag = [0u8; 4];
        tag.copy_from_slice(&data[offset..offset+4]);
        let hdr_len = u32::from_be_bytes(data[offset+4..offset+8].try_into().unwrap_or([0;4])) as usize;
        let total_len = u32::from_be_bytes(data[offset+8..offset+12].try_into().unwrap_or([0;4])) as usize;
        if total_len == 0 || total_len > data.len() - offset { break; }
        sections.push((tag, hdr_len, data[offset..offset+total_len].to_vec()));
        offset += total_len;
    }
    sections
}

/// Parse cue points from PCOB sections (DAT format — no colors/labels).
fn parse_pcob_cues(raw: &[u8], hdr_len: usize) -> Vec<AnlzCuePoint> {
    let mut cues = Vec::new();
    if raw.len() < hdr_len + 12 { return cues; }

    // PCOB header at bytes 12-13: type (4 bytes: 0=hot cue bank, 1=memory cue bank)
    let _cue_bank_type = if raw.len() > 15 {
        u32::from_be_bytes(raw[12..16].try_into().unwrap_or([0;4]))
    } else { 0 };

    // Parse PCPT entries after header
    let mut off = hdr_len;
    while off + 40 <= raw.len() {
        if &raw[off..off+4] != b"PCPT" { break; }
        let e_total = u32::from_be_bytes(raw[off+8..off+12].try_into().unwrap_or([0;4])) as usize;
        if e_total == 0 || off + e_total > raw.len() { break; }

        // PCPT fields
        let hot_cue = u32::from_be_bytes(raw[off+12..off+16].try_into().unwrap_or([0;4]));
        let status = u32::from_be_bytes(raw[off+16..off+20].try_into().unwrap_or([0;4]));
        let cue_type = u32::from_be_bytes(raw[off+24..off+28].try_into().unwrap_or([0;4]));
        let time_ms = if off + 40 <= raw.len() {
            u32::from_be_bytes(raw[off+36..off+40].try_into().unwrap_or([0;4]))
        } else { 0 };
        let loop_end = if off + 44 <= raw.len() {
            u32::from_be_bytes(raw[off+40..off+44].try_into().unwrap_or([0;4]))
        } else { 0 };

        if status != 0 { // status 0 = empty slot
            cues.push(AnlzCuePoint {
                hot_cue: if hot_cue == 0 { -1 } else { hot_cue as i32 - 1 }, // 0 = memory, 1-8 = hot cue 0-7
                time_ms,
                loop_end_ms: if cue_type == 2 { loop_end } else { 0 }, // type 2 = loop
                kind: if cue_type == 2 { "loop".into() } else { "cue".into() },
                color: String::new(),
                label: String::new(),
            });
        }
        off += e_total;
    }
    cues
}

/// Parse beat grid from PQTZ section.
fn parse_pqtz_beats(raw: &[u8], hdr_len: usize) -> Vec<AnlzBeatEntry> {
    let mut beats = Vec::new();
    if raw.len() < hdr_len + 8 { return beats; }

    let entry_count = if hdr_len >= 24 {
        u32::from_be_bytes(raw[20..24].try_into().unwrap_or([0;4])) as usize
    } else { 0 };

    // Each entry: beat(u16) + tempo(u16) + time(u32) = 8 bytes
    for i in 0..entry_count {
        let e_off = hdr_len + i * 8;
        if e_off + 8 > raw.len() { break; }
        let beat = u16::from_be_bytes(raw[e_off..e_off+2].try_into().unwrap_or([0;2]));
        let tempo = u16::from_be_bytes(raw[e_off+2..e_off+4].try_into().unwrap_or([0;2]));
        let time_ms = u32::from_be_bytes(raw[e_off+4..e_off+8].try_into().unwrap_or([0;4]));
        beats.push(AnlzBeatEntry {
            beat,
            bpm: tempo as f64 / 100.0,
            time_ms,
        });
    }
    beats
}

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
    let dat_path = format!("{}{}/ANLZ0000.DAT", rb_share, analysis_path);
    let ext_path = format!("{}{}/ANLZ0000.EXT", rb_share, analysis_path);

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

    // Parse EXT file (color waveform + extended cues with colors)
    if std::path::Path::new(&ext_path).exists() {
        for (tag, _hdr_len, _raw) in read_anlz_sections(&ext_path) {
            match &tag {
                b"PWV5" | b"PWV4" | b"PWV3" => has_waveform = true,
                // PCO2 extended cues could override PCOB cues here in the future
                _ => {}
            }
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
    if !beats.is_empty() {
        return Some(AnlzData { cues: vec![], beats, has_waveform: false });
    }
    None
}

// ─────────────────────────────────────────────────────────────
//  WAVEFORM ANALYSIS — ANLZ first, FFT fallback
// ─────────────────────────────────────────────────────────────

#[derive(serde::Serialize, serde::Deserialize, Clone)]
pub struct WaveformData {
    pub bass: Vec<f32>,
    pub mid: Vec<f32>,
    pub high: Vec<f32>,
    pub duration_secs: f32,
}

/// Cache dir for waveform analysis: ~/Library/Application Support/Cadence/waveforms/
fn waveform_cache_dir() -> Option<std::path::PathBuf> {
    let home = std::env::var("HOME").ok()?;
    Some(std::path::PathBuf::from(format!("{}/Library/Application Support/Cadence/waveforms", home)))
}

/// Build a cache key from file path + modification time (stable across Rust versions)
fn waveform_cache_key(file_path: &str) -> Option<(std::path::PathBuf, String)> {
    use sha2::{Sha256, Digest};

    let cache_dir = waveform_cache_dir()?;
    let meta = std::fs::metadata(file_path).ok()?;
    let mtime = meta.modified().ok()?
        .duration_since(std::time::UNIX_EPOCH).ok()?
        .as_secs();

    let mut hasher = Sha256::new();
    hasher.update(file_path.as_bytes());
    hasher.update(b":");
    hasher.update(mtime.to_le_bytes());
    let hash = hasher.finalize();
    // Use first 8 bytes (16 hex chars) for the filename
    let key = format!("{:016x}.json", u64::from_le_bytes(hash[..8].try_into().unwrap()));

    Some((cache_dir, key))
}

fn load_cached_waveform(file_path: &str) -> Option<WaveformData> {
    let (dir, key) = waveform_cache_key(file_path)?;
    let cache_path = dir.join(&key);
    let data = std::fs::read(&cache_path).ok()?;
    serde_json::from_slice(&data).ok()
}

fn save_cached_waveform(file_path: &str, wf: &WaveformData) {
    if let Some((dir, key)) = waveform_cache_key(file_path) {
        let _ = std::fs::create_dir_all(&dir);
        if let Ok(json) = serde_json::to_vec(wf) {
            let _ = std::fs::write(dir.join(&key), json);
        }
    }
}

// get_audio_data removed — frontend now uses Tauri asset protocol (convertFileSrc)
// for streaming audio directly without base64 encoding the entire file.

#[tauri::command]
async fn analyze_waveform(file_path: String) -> Result<WaveformData, String> {
    validate_file_path(&file_path)?;
    tauri::async_runtime::spawn_blocking(move || {
        // 1. Check local waveform cache
        if let Some(cached) = load_cached_waveform(&file_path) {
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

fn analyze_waveform_sync(file_path: &str) -> Result<WaveformData, String> {
    use rustfft::num_complex::Complex;
    use rustfft::FftPlanner;
    use symphonia::core::audio::SampleBuffer;
    use symphonia::core::codecs::DecoderOptions;
    use symphonia::core::formats::FormatOptions;
    use symphonia::core::io::MediaSourceStream;
    use symphonia::core::meta::MetadataOptions;
    use symphonia::core::probe::Hint;

    let file = std::fs::File::open(&file_path).map_err(|e| format!("Cannot open file: {}", e))?;
    let mss = MediaSourceStream::new(Box::new(file), Default::default());

    let mut hint = Hint::new();
    if let Some(ext) = std::path::Path::new(&file_path)
        .extension()
        .and_then(|e| e.to_str())
    {
        hint.with_extension(ext);
    }

    let probed = symphonia::default::get_probe()
        .format(
            &hint,
            mss,
            &FormatOptions::default(),
            &MetadataOptions::default(),
        )
        .map_err(|e| format!("Probe failed: {}", e))?;

    let mut format = probed.format;
    let track = format.default_track().ok_or("No audio track found")?;
    let sample_rate = track.codec_params.sample_rate.unwrap_or(44100) as f32;
    let channels = track.codec_params.channels.map(|c| c.count()).unwrap_or(2) as usize;
    let track_id = track.id;

    let mut decoder = symphonia::default::get_codecs()
        .make(&track.codec_params, &DecoderOptions::default())
        .map_err(|e| format!("Decoder error: {}", e))?;

    // Decode all samples into mono f32 (capped at ~30 minutes to prevent OOM)
    let max_samples = (sample_rate as usize) * 30 * 60; // ~30 min
    let mut mono_samples: Vec<f32> = Vec::new();
    loop {
        if mono_samples.len() >= max_samples {
            break;
        }
        let packet = match format.next_packet() {
            Ok(p) => p,
            Err(_) => break,
        };
        if packet.track_id() != track_id {
            continue;
        }
        let decoded = match decoder.decode(&packet) {
            Ok(d) => d,
            Err(_) => continue,
        };
        let spec = *decoded.spec();
        let num_frames = decoded.frames();
        let mut sample_buf = SampleBuffer::<f32>::new(num_frames as u64, spec);
        sample_buf.copy_interleaved_ref(decoded);
        let samples = sample_buf.samples();
        // Mix down to mono
        for frame in samples.chunks(channels.max(1)) {
            let sum: f32 = frame.iter().sum();
            mono_samples.push(sum / channels.max(1) as f32);
        }
    }
    mono_samples.truncate(max_samples);

    if mono_samples.is_empty() {
        return Err("No audio data decoded".into());
    }

    let duration_secs = mono_samples.len() as f32 / sample_rate;

    // High-resolution FFT analysis: ~1200 slices for detailed waveform
    let target_slices = 1200usize;
    let fft_size = 4096usize; // 4096 for superior frequency resolution
    let hop = (mono_samples.len() / target_slices).max(fft_size / 4);
    let actual_slices = (mono_samples.len() / hop).min(3000);

    let mut planner = FftPlanner::<f32>::new();
    let fft = planner.plan_fft_forward(fft_size);

    // Hann window — pre-computed for performance
    let window: Vec<f32> = (0..fft_size)
        .map(|i| 0.5 * (1.0 - (2.0 * std::f32::consts::PI * i as f32 / fft_size as f32).cos()))
        .collect();

    // Frequency bin boundaries (more precise with 4096 FFT)
    let bin_hz = sample_rate / fft_size as f32;
    let sub_end = (60.0 / bin_hz).ceil() as usize;   // 0–60 Hz (sub-bass)
    let bass_end = (250.0 / bin_hz).ceil() as usize;  // 60–250 Hz (bass)
    let mid_end = (4000.0 / bin_hz).ceil() as usize;  // 250–4000 Hz (mids)
    let nyquist = fft_size / 2;

    let mut bass_out = Vec::with_capacity(actual_slices);
    let mut mid_out = Vec::with_capacity(actual_slices);
    let mut high_out = Vec::with_capacity(actual_slices);

    for s in 0..actual_slices {
        let start = s * hop;
        let mut buf: Vec<Complex<f32>> = (0..fft_size)
            .map(|i| {
                let sample = if start + i < mono_samples.len() {
                    mono_samples[start + i]
                } else {
                    0.0
                };
                Complex {
                    re: sample * window[i],
                    im: 0.0,
                }
            })
            .collect();

        fft.process(&mut buf);

        // RMS energy per band — perceptually more accurate than mean magnitude
        let rms = |slice: &[Complex<f32>]| -> f32 {
            if slice.is_empty() { return 0.0; }
            (slice.iter().map(|c| c.norm_sqr()).sum::<f32>() / slice.len() as f32).sqrt()
        };

        // Combine sub-bass + bass into one bass band (weighted to emphasize kick drums)
        let sub_energy = rms(&buf[0..sub_end.min(nyquist)]);
        let bass_energy = rms(&buf[sub_end.min(nyquist)..bass_end.min(nyquist)]);
        let combined_bass = sub_energy * 0.6 + bass_energy * 0.4; // weight sub-bass slightly more

        let mid_energy = rms(&buf[bass_end.min(nyquist)..mid_end.min(nyquist)]);
        let high_energy = rms(&buf[mid_end.min(nyquist)..nyquist]);

        bass_out.push(combined_bass);
        mid_out.push(mid_energy);
        high_out.push(high_energy);
    }

    // Percentile normalization: use 99th percentile instead of max to avoid
    // one loud transient flattening the entire waveform
    fn normalize_percentile(v: &mut Vec<f32>) {
        let mut sorted: Vec<f32> = v.clone();
        sorted.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
        let p99_idx = ((sorted.len() as f32) * 0.99) as usize;
        let ceiling = sorted.get(p99_idx).copied().unwrap_or(1.0).max(1e-6);
        for x in v.iter_mut() {
            *x = (*x / ceiling).min(1.0);
        }
    }
    normalize_percentile(&mut bass_out);
    normalize_percentile(&mut mid_out);
    normalize_percentile(&mut high_out);

    Ok(WaveformData {
        bass: bass_out,
        mid: mid_out,
        high: high_out,
        duration_secs,
    })
}

// ─────────────────────────────────────────────────────────────
//  KEYCHAIN — secure credential storage via OS keychain
// ─────────────────────────────────────────────────────────────

const KEYCHAIN_SERVICE: &str = "com.cadencedj.app";

#[tauri::command]
async fn keychain_store(key: String, value: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let entry = keyring::Entry::new(KEYCHAIN_SERVICE, &key)
            .map_err(|e| format!("keychain init error: {e}"))?;
        entry.set_password(&value)
            .map_err(|e| format!("keychain store error: {e}"))
    }).await.map_err(|e| format!("keychain task error: {e}"))?
}

#[tauri::command]
async fn keychain_load(key: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let entry = keyring::Entry::new(KEYCHAIN_SERVICE, &key)
            .map_err(|e| format!("keychain init error: {e}"))?;
        match entry.get_password() {
            Ok(val) => Ok(Some(val)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(format!("keychain load error: {e}")),
        }
    }).await.map_err(|e| format!("keychain task error: {e}"))?
}

#[tauri::command]
async fn keychain_delete(key: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let entry = keyring::Entry::new(KEYCHAIN_SERVICE, &key)
            .map_err(|e| format!("keychain init error: {e}"))?;
        match entry.delete_credential() {
            Ok(()) => Ok(()),
            Err(keyring::Error::NoEntry) => Ok(()), // already gone
            Err(e) => Err(format!("keychain delete error: {e}")),
        }
    }).await.map_err(|e| format!("keychain task error: {e}"))?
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

fn timestamp_slug() -> String {
    chrono::Local::now().format("%Y-%m-%d-%H%M%S").to_string()
}

fn copy_dir_recursive(src: &std::path::Path, dst: &std::path::Path) -> Result<(), String> {
    std::fs::create_dir_all(dst).map_err(|e| format!("mkdir {}: {}", dst.display(), e))?;
    let entries =
        std::fs::read_dir(src).map_err(|e| format!("readdir {}: {}", src.display(), e))?;
    for entry in entries.flatten() {
        let ft = match entry.file_type() {
            Ok(ft) => ft,
            Err(_) => match std::fs::metadata(entry.path()) {
                Ok(m) => m.file_type(),
                Err(_) => continue,
            },
        };
        // Skip symlinks to prevent traversal attacks
        if ft.is_symlink() { continue; }
        let dest = dst.join(entry.file_name());
        if ft.is_dir() {
            copy_dir_recursive(&entry.path(), &dest)?;
        } else {
            std::fs::copy(entry.path(), &dest).map_err(|e| {
                format!(
                    "copy {} → {}: {}",
                    entry.path().display(),
                    dest.display(),
                    e
                )
            })?;
        }
    }
    Ok(())
}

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

/// Prune old timestamped backups, keeping the `keep` most recent.
/// `prefix` matches directory/file names that start with it (e.g. "serato-", "rekordbox-", "cadence-backup-").
fn prune_backups(backup_root: &str, prefix: &str, keep: usize) {
    let dir = std::path::Path::new(backup_root);
    if !dir.exists() {
        return;
    }
    let items = match std::fs::read_dir(dir) {
        Ok(r) => r,
        Err(_) => return,
    };
    let mut matches: Vec<(String, std::path::PathBuf)> = Vec::new();
    for entry in items.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with(prefix) {
            matches.push((name, entry.path()));
        }
    }
    // Sort by name descending — timestamp in the name ensures lexicographic = chronological
    matches.sort_by(|a, b| b.0.cmp(&a.0));
    // Remove everything past the keep threshold
    for (_name, path) in matches.into_iter().skip(keep) {
        if path.is_dir() {
            let _ = std::fs::remove_dir_all(&path);
        } else {
            let _ = std::fs::remove_file(&path);
        }
    }
}

/// Back up Serato files into ~/Music/Cadence/Backups/serato-<ts>/
fn backup_serato(home: &str) -> Result<String, String> {
    let ts = timestamp_slug();
    let backup_root = format!("{}/Music/Cadence/Backups", home);
    let backup_dir = format!("{}/serato-{}", backup_root, ts);
    std::fs::create_dir_all(&backup_dir).map_err(|e| format!("mkdir: {}", e))?;

    let serato_root = serato_dir(&home);
    // database V2
    let db_src = format!("{}/database V2", serato_root);
    if std::path::Path::new(&db_src).exists() {
        std::fs::copy(&db_src, format!("{}/database V2", backup_dir))
            .map_err(|e| format!("copy database V2: {}", e))?;
    }
    // neworder.pref
    let no_src = format!("{}/neworder.pref", serato_root);
    if std::path::Path::new(&no_src).exists() {
        std::fs::copy(&no_src, format!("{}/neworder.pref", backup_dir))
            .map_err(|e| format!("copy neworder.pref: {}", e))?;
    }
    // Subcrates/
    let sc_src = format!("{}/Subcrates", serato_root);
    if std::path::Path::new(&sc_src).exists() {
        copy_dir_recursive(
            std::path::Path::new(&sc_src),
            std::path::Path::new(&format!("{}/Subcrates", backup_dir)),
        )?;
    }
    // Auto-prune: keep 10 most recent serato backups
    prune_backups(&backup_root, "serato-", 10);
    Ok(backup_dir)
}

/// Back up Rekordbox files into ~/Music/Cadence/Backups/rekordbox-<ts>/
fn backup_rekordbox(home: &str) -> Result<String, String> {
    let ts = timestamp_slug();
    let backup_root = format!("{}/Music/Cadence/Backups", home);
    let backup_dir = format!("{}/rekordbox-{}", backup_root, ts);
    std::fs::create_dir_all(&backup_dir).map_err(|e| format!("mkdir: {}", e))?;

    let rb_root = rb_dir(&home);
    for fname in &["master.db", "networkAnalyze6.db"] {
        let src = format!("{}/{}", rb_root, fname);
        if std::path::Path::new(&src).exists() {
            std::fs::copy(&src, format!("{}/{}", backup_dir, fname))
                .map_err(|e| format!("copy {}: {}", fname, e))?;
        }
    }
    // Auto-prune: keep 10 most recent rekordbox backups
    prune_backups(&backup_root, "rekordbox-", 10);
    Ok(backup_dir)
}

/// Write a Cadence state snapshot JSON
fn backup_cadence_snapshot(
    home: &str,
    context: &str,
    affected_paths: &[String],
) -> Result<String, String> {
    let ts = timestamp_slug();
    let backup_dir = format!("{}/Music/Cadence/Backups", home);
    std::fs::create_dir_all(&backup_dir).map_err(|e| format!("mkdir: {}", e))?;

    let snapshot_path = format!("{}/cadence-backup-{}.json", backup_dir, ts);
    let snapshot = serde_json::json!({
        "timestamp": chrono::Local::now().to_rfc3339(),
        "version": env!("CARGO_PKG_VERSION"),
        "context": context,
        "affected_tracks": affected_paths,
        "serato_db": format!("{}/database V2", serato_dir(&home)),
        "rekordbox_db": format!("{}/master.db", rb_dir(&home)),
        "rekordbox_analyze": format!("{}/networkAnalyze6.db", rb_dir(&home)),
    });
    std::fs::write(
        &snapshot_path,
        serde_json::to_string_pretty(&snapshot).unwrap_or_default(),
    )
    .map_err(|e| format!("write snapshot: {}", e))?;
    // Auto-prune: keep 10 most recent cadence snapshot backups
    prune_backups(&backup_dir, "cadence-backup-", 10);
    Ok(snapshot_path)
}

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

fn dir_size(path: &std::path::Path) -> u64 {
    walkdir::WalkDir::new(path)
        .max_depth(5)
        .follow_links(false)
        .into_iter()
        .filter_map(|e| e.ok())
        .filter(|e| e.file_type().is_file())
        .filter_map(|e| e.metadata().ok())
        .map(|m| m.len())
        .sum()
}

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

/// Encode a string as UTF-16BE bytes (for matching against Serato binary format)
fn encode_utf16be(s: &str) -> Vec<u8> {
    let mut buf = Vec::new();
    for unit in s.encode_utf16() {
        buf.extend_from_slice(&unit.to_be_bytes());
    }
    buf.push(0);
    buf.push(0);
    buf
}

/// Remove otrk blocks from a Serato binary file whose pfil/ptrk path matches any in `paths_to_remove`.
/// Returns (new_data, removed_count).
fn remove_otrk_blocks(
    data: &[u8],
    paths_to_remove: &HashSet<String>,
    path_tag: &[u8],
) -> (Vec<u8>, usize) {
    let mut result = Vec::with_capacity(data.len());
    let mut removed = 0usize;
    // Copy everything before the first otrk block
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
    // If there's header data before first otrk, copy it
    let mut i = if let Some(start) = first_otrk {
        result.extend_from_slice(&data[..start]);
        start
    } else {
        // No otrk blocks at all — return as-is
        return (data.to_vec(), 0);
    };

    let max_iter = data.len() + 1;
    let mut iter_count = 0usize;
    while i + 8 <= data.len() {
        iter_count += 1;
        if iter_count > max_iter { break; }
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

        // Extract the file path from the block (pfil or ptrk tag)
        let mut file_path = String::new();
        let mut j = 8; // skip otrk header
        while j + 8 <= block_data.len() {
            let tag = &block_data[j..j + 4];
            let tlen =
                u32::from_be_bytes(block_data[j + 4..j + 8].try_into().unwrap_or([0; 4])) as usize;
            if tlen == 0 { j += 8; continue; }
            let val = &block_data[(j + 8)..(j + 8 + tlen).min(block_data.len())];
            if tag == path_tag {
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
        if paths_to_remove.contains(&normalized) {
            // Skip this block — effectively removing it
            removed += 1;
        } else {
            // Keep this block
            result.extend_from_slice(block_data);
        }
        i = end;
    }
    // Copy any trailing data after last otrk
    if i < data.len() {
        result.extend_from_slice(&data[i..]);
    }
    (result, removed)
}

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
        // Write value to rekordbox master.db
        let master_db = format!("{}/master.db", rb_dir(&home));
        if std::path::Path::new(&master_db).exists() {
            if let Some(sqlcipher_bin) = find_sqlcipher() {
                let compat = detect_rb_cipher_compat(&sqlcipher_bin, &master_db);
                let col = match field.as_str() {
                    "title" => "Title",
                    "artist" => return Err("Artist update requires FK lookup — use batch edit instead".into()),
                    "bpm" => "BPM",
                    "key" => return Err("Key update requires FK lookup — use batch edit instead".into()),
                    _ => return Err(format!("Unknown field: {}", field)),
                };
                let escaped_val = sanitize_sql_string(&use_value);
                let escaped_path = sanitize_sql_string(&file_path);
                let val_sql = if col == "BPM" {
                    // rekordbox stores BPM × 100
                    let bpm_100: f64 = use_value.parse::<f64>().unwrap_or(0.0) * 100.0;
                    format!("{:.0}", bpm_100)
                } else {
                    format!("'{}'", escaped_val)
                };
                let sql = format!(
                    "{}PRAGMA key = \"{}\"; UPDATE djmdContent SET {} = {} WHERE FolderPath = '{}' COLLATE NOCASE;",
                    compat, RB_KEY, col, val_sql, escaped_path
                );
                match std::process::Command::new(&sqlcipher_bin)
                    .arg(&master_db).arg(&sql)
                    .stdout(std::process::Stdio::piped())
                    .stderr(std::process::Stdio::piped())
                    .output()
                {
                    Ok(r) if r.status.success() => {}
                    Ok(r) => errors.push(format!("rb: {}", String::from_utf8_lossy(&r.stderr))),
                    Err(e) => errors.push(format!("rb exec: {}", e)),
                }
            } else {
                errors.push("sqlcipher not found".into());
            }
        }
    }

    if target == "serato" || target == "both" {
        // Write value to Serato database V2
        let serato_db = format!("{}/database V2", serato_dir(&home));
        if std::path::Path::new(&serato_db).exists() {
            // Serato field-level binary rewrite is complex. For full control, use Edit Tags.
            // Direct title/BPM updates could be added here in the future.
            errors.push("Serato field-level sync: use Edit Tags for full control".into());
        }
    }

    // Clear caches
    clear_rb_cache();
    clear_health_track_cache();

    Ok(serde_json::json!({
        "ok": errors.is_empty(),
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

    // Update rekordbox master.db via sqlcipher
    let master_db = format!("{}/master.db", rb_dir(&home));
    if std::path::Path::new(&master_db).exists() {
        if let Some(sqlcipher_bin) = find_sqlcipher() {
            if let Err(e) = backup_rekordbox(&home) {
                errors.push(format!("rb backup warning: {}", e));
            }
            let compat = detect_rb_cipher_compat(&sqlcipher_bin, &master_db);
            let old_esc = sanitize_sql_string(&old_path);
            let new_esc = sanitize_sql_string(&new_path);
            let sql = format!(
                "{}PRAGMA key = \"{}\"; UPDATE djmdContent SET FolderPath = '{}' WHERE FolderPath = '{}' COLLATE NOCASE;",
                compat, RB_KEY, new_esc, old_esc
            );
            match std::process::Command::new(&sqlcipher_bin)
                .arg(&master_db).arg(&sql)
                .stdout(std::process::Stdio::piped())
                .stderr(std::process::Stdio::piped())
                .output()
            {
                Ok(r) if r.status.success() => { rb_updated = true; }
                Ok(r) => { errors.push(format!("rb: {}", String::from_utf8_lossy(&r.stderr))); }
                Err(e) => { errors.push(format!("rb exec: {}", e)); }
            }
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

/// Check if sqlcipher is available for rekordbox DB writes.
/// Returns { available: bool, path: Option<String>, rekordboxFound: bool }
#[tauri::command]
fn check_sqlcipher_status() -> serde_json::Value {
    let available = find_sqlcipher();
    let home = std::env::var("HOME").unwrap_or_default();
    let rb_found = std::path::Path::new(&format!("{}/master.db", rb_dir(&home))).exists();
    serde_json::json!({
        "available": available.is_some(),
        "path": available,
        "rekordboxFound": rb_found,
    })
}

fn find_sqlcipher() -> Option<String> {
    for p in &["/opt/homebrew/bin/sqlcipher", "/usr/local/bin/sqlcipher"] {
        if std::path::Path::new(p).exists() {
            return Some(p.to_string());
        }
    }
    // fallback: which sqlcipher — validate resolved path is safe
    std::process::Command::new("which")
        .arg("sqlcipher")
        .output()
        .ok()
        .and_then(|o| {
            if o.status.success() {
                String::from_utf8(o.stdout)
                    .ok()
                    .map(|s| s.trim().to_string())
                    .filter(|s| {
                        let p = std::path::Path::new(s);
                        p.is_absolute() && p.exists() && p.is_file()
                    })
            } else {
                None
            }
        })
}


/// Rekordbox master.db decryption key — must be provided via env var.
/// Debug builds use the well-known public key; release builds require explicit env var.
#[cfg(debug_assertions)]
const RB_KEY: &str = match option_env!("RB_KEY") {
    Some(s) => s,
    None => "402fd482c38817c35ffa8ffb8c7d93143b749e7d315df7a81732a1ff43608497",
};
#[cfg(not(debug_assertions))]
const RB_KEY: &str = {
    match option_env!("RB_KEY") {
        Some(s) => s,
        None => panic!("RB_KEY env var must be set for release builds"),
    }
};

/// Detect which SQLCipher format Rekordbox master.db uses.
/// RB 6.7+/7.x = SC4 defaults, RB 6.0–6.6 = SC3 defaults.
/// Returns "" for SC4 (native) or "PRAGMA cipher_compatibility = 3; " for SC3.
fn detect_rb_cipher_compat(sqlcipher_bin: &str, encrypted_path: &str) -> String {
    // Try SC4 first (no compat pragma needed — native defaults)
    let sql_sc4 = format!(
        "PRAGMA key = \"{}\"; SELECT COUNT(*) FROM sqlite_master;",
        RB_KEY
    );
    if let Ok(r) = std::process::Command::new(sqlcipher_bin)
        .arg(encrypted_path)
        .arg(&sql_sc4)
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .output()
    {
        if r.status.success() {
            let out = String::from_utf8_lossy(&r.stdout);
            if out.lines().any(|l| l.trim().parse::<i64>().unwrap_or(0) > 0) {
                eprintln!("[rb] detected SQLCipher 4 format");
                return String::new();
            }
        }
    }
    // Fall back to SC3
    let sql_sc3 = format!(
        "PRAGMA cipher_compatibility = 3; PRAGMA key = \"{}\"; SELECT COUNT(*) FROM sqlite_master;",
        RB_KEY
    );
    if let Ok(r) = std::process::Command::new(sqlcipher_bin)
        .arg(encrypted_path)
        .arg(&sql_sc3)
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .output()
    {
        if r.status.success() {
            let out = String::from_utf8_lossy(&r.stdout);
            if out.lines().any(|l| l.trim().parse::<i64>().unwrap_or(0) > 0) {
                eprintln!("[rb] detected SQLCipher 3 format");
                return "PRAGMA cipher_compatibility = 3; ".to_string();
            }
        }
    }
    eprintln!("[rb] could not detect cipher format, defaulting to SC4");
    String::new()
}

/// Decrypt master.db → temp plain SQLite using sqlcipher CLI.
/// Auto-detects SC3 vs SC4 cipher format.
fn decrypt_master_db(
    sqlcipher_bin: &str,
    encrypted_path: &str,
    plain_path: &str,
) -> Result<String, String> {
    if std::path::Path::new(plain_path).exists() {
        let _ = std::fs::remove_file(plain_path);
    }
    let compat = detect_rb_cipher_compat(sqlcipher_bin, encrypted_path);
    let safe_plain = sanitize_sql_string(plain_path);
    let sql = format!(
        "{}PRAGMA key = \"{}\"; ATTACH DATABASE '{}' AS plaintext KEY ''; SELECT sqlcipher_export('plaintext'); DETACH DATABASE plaintext;",
        compat, RB_KEY, safe_plain
    );
    let r = std::process::Command::new(sqlcipher_bin)
        .arg(encrypted_path)
        .arg(&sql)
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .output()
        .map_err(|e| format!("sqlcipher decrypt: {}", e))?;
    if !r.status.success() {
        return Err(format!(
            "sqlcipher decrypt exit {}: {}",
            r.status,
            String::from_utf8_lossy(&r.stderr)
        ));
    }
    if !std::path::Path::new(plain_path).exists() {
        return Err("Decrypted DB not created".into());
    }
    Ok(compat)
}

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

    // 2. Remove from networkAnalyze6.db (unencrypted)
    let analyze_db = format!("{}/networkAnalyze6.db", rb_dir(&home));
    if std::path::Path::new(&analyze_db).exists() {
        if let Ok(conn) = rusqlite::Connection::open(&analyze_db) {
            for p in &paths_set {
                match conn.execute("DELETE FROM manage_tbl WHERE SongFilePath = ?1 COLLATE NOCASE", [p]) {
                    Ok(n) => result.rekordbox_removed += n,
                    Err(e) => result
                        .errors
                        .push(format!("networkAnalyze6 delete {}: {}", p, e)),
                }
            }
        }
    }

    // 3. In-place sqlcipher CLI execution on master.db (no decrypt/re-encrypt roundtrip)
    let sqlcipher_bin = find_sqlcipher()
        .ok_or_else(|| "sqlcipher not found — install: brew install sqlcipher".to_string())?;
    let master_db = format!("{}/master.db", rb_dir(&home));
    if std::path::Path::new(&master_db).exists() {
        let compat = detect_rb_cipher_compat(&sqlcipher_bin, &master_db);

        // Build DELETE statements for each path.
        // Use subqueries so cascade deletes (playlist memberships, cue points)
        // and content removal all happen in a single sqlcipher invocation.
        let mut delete_stmts: Vec<String> = Vec::new();
        for p in &paths_set {
            let escaped = sanitize_sql_string(p);
            // Remove playlist memberships for matching content
            delete_stmts.push(format!(
                "DELETE FROM djmdSongPlaylist WHERE ContentID IN (SELECT ID FROM djmdContent WHERE FolderPath = '{}' COLLATE NOCASE);",
                escaped
            ));
            // Remove cue points for matching content
            delete_stmts.push(format!(
                "DELETE FROM djmdCue WHERE ContentID IN (SELECT ID FROM djmdContent WHERE FolderPath = '{}' COLLATE NOCASE);",
                escaped
            ));
            // Remove the content entries themselves
            delete_stmts.push(format!(
                "DELETE FROM djmdContent WHERE FolderPath = '{}' COLLATE NOCASE;",
                escaped
            ));
        }

        let full_sql = format!(
            "{}PRAGMA key = \"{}\"; BEGIN TRANSACTION; {} COMMIT;",
            compat,
            RB_KEY,
            delete_stmts.join(" ")
        );

        let r = std::process::Command::new(&sqlcipher_bin)
            .arg(&master_db)
            .arg(&full_sql)
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .output()
            .map_err(|e| format!("sqlcipher exec: {}", e))?;

        if !r.status.success() {
            let stderr = String::from_utf8_lossy(&r.stderr);
            return Err(format!("Rekordbox track removal failed: {}", stderr));
        }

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

    let sqlcipher_bin = find_sqlcipher()
        .ok_or_else(|| "sqlcipher not found — install: brew install sqlcipher".to_string())?;

    // Backup first
    backup_rekordbox(&home).map_err(|e| format!("Backup failed — aborting: {}", e))?;

    // Detect cipher format
    let compat = detect_rb_cipher_compat(&sqlcipher_bin, &master_db);

    let paths_set: HashSet<String> = request.file_paths.iter().map(|p| normalize_path(p)).collect();
    let errors: Vec<String> = Vec::new();

    // Build SQL to execute directly on the encrypted DB via sqlcipher CLI.
    // This avoids the decrypt→export→re-encrypt roundtrip which corrupts the DB format.
    let mut insert_stmts: Vec<String> = Vec::new();
    let mut update_stmts: Vec<String> = Vec::new();
    let now = rb_datetime_now();

    // Collect FK lookup inserts — clone from existing rows so Rekordbox recognizes them.
    // Rekordbox rejects records created with raw INSERT VALUES but accepts INSERT...SELECT clones.
    let artist_name = request.artist.as_deref().unwrap_or("");
    let album_name = request.album.as_deref().unwrap_or("");
    let genre_name = request.genre.as_deref().unwrap_or("");
    let key_name = request.key.as_deref().unwrap_or("");
    let label_name = request.label.as_deref().unwrap_or("");
    let remixer_name = request.remixer.as_deref().unwrap_or("");

    if request.artist.is_some() { ensure_rb_lookup(&mut insert_stmts, "djmdArtist", artist_name); }
    if request.album.is_some() { ensure_rb_lookup(&mut insert_stmts, "djmdAlbum", album_name); }
    if request.genre.is_some() { ensure_rb_lookup(&mut insert_stmts, "djmdGenre", genre_name); }
    if request.key.is_some() { ensure_rb_lookup(&mut insert_stmts, "djmdKey", key_name); }
    if request.label.is_some() { ensure_rb_lookup(&mut insert_stmts, "djmdLabel", label_name); }
    if request.remixer.is_some() { ensure_rb_lookup(&mut insert_stmts, "djmdArtist", remixer_name); }

    for p in &paths_set {
        let mut set_parts: Vec<String> = Vec::new();
        let escaped_path = sanitize_sql_string(p);

        if let Some(ref v) = request.title {
            set_parts.push(format!("Title = '{}'", sanitize_sql_string(v)));
        }
        if let Some(ref v) = request.bpm {
            let bpm_val: f64 = v.parse::<f64>().unwrap_or(0.0) * 100.0;
            set_parts.push(format!("BPM = {}", bpm_val));
        }
        if let Some(ref v) = request.comment {
            set_parts.push(format!("Commnt = '{}'", sanitize_sql_string(v)));
        }
        if let Some(ref v) = request.year {
            let yr: i64 = v.parse::<i64>().unwrap_or(0);
            set_parts.push(format!("ReleaseYear = {}", yr));
        }
        if let Some(rating) = request.rating {
            set_parts.push(format!("Rating = {}", rating));
        }

        // FK fields use subqueries to resolve the correct ID.
        // COALESCE preserves existing value if lookup fails.
        if let Some(ref v) = request.artist {
            if v.is_empty() {
                set_parts.push("ArtistID = ''".to_string());
            } else {
                set_parts.push(format!(
                    "ArtistID = COALESCE((SELECT ID FROM djmdArtist WHERE Name = '{}' LIMIT 1), ArtistID)",
                    sanitize_sql_string(v)
                ));
            }
        }
        if let Some(ref v) = request.album {
            if v.is_empty() {
                set_parts.push("AlbumID = ''".to_string());
            } else {
                set_parts.push(format!(
                    "AlbumID = COALESCE((SELECT ID FROM djmdAlbum WHERE Name = '{}' LIMIT 1), AlbumID)",
                    sanitize_sql_string(v)
                ));
            }
        }
        if let Some(ref v) = request.genre {
            if v.is_empty() {
                set_parts.push("GenreID = ''".to_string());
            } else {
                set_parts.push(format!(
                    "GenreID = COALESCE((SELECT ID FROM djmdGenre WHERE Name = '{}' LIMIT 1), GenreID)",
                    sanitize_sql_string(v)
                ));
            }
        }
        if let Some(ref v) = request.key {
            if v.is_empty() {
                set_parts.push("KeyID = ''".to_string());
            } else {
                set_parts.push(format!(
                    "KeyID = COALESCE((SELECT ID FROM djmdKey WHERE ScaleName = '{}' LIMIT 1), KeyID)",
                    sanitize_sql_string(v)
                ));
            }
        }
        if let Some(ref v) = request.label {
            if v.is_empty() {
                set_parts.push("LabelID = ''".to_string());
            } else {
                set_parts.push(format!(
                    "LabelID = COALESCE((SELECT ID FROM djmdLabel WHERE Name = '{}' LIMIT 1), LabelID)",
                    sanitize_sql_string(v)
                ));
            }
        }
        if let Some(ref v) = request.remixer {
            if v.is_empty() {
                set_parts.push("RemixerID = ''".to_string());
            } else {
                set_parts.push(format!(
                    "RemixerID = COALESCE((SELECT ID FROM djmdArtist WHERE Name = '{}' LIMIT 1), RemixerID)",
                    sanitize_sql_string(v)
                ));
            }
        }

        if set_parts.is_empty() {
            continue;
        }

        // Always bump updated_at
        set_parts.push(format!("updated_at = '{}'", now));

        update_stmts.push(format!(
            "UPDATE djmdContent SET {} WHERE FolderPath = '{}' COLLATE NOCASE;",
            set_parts.join(", "),
            escaped_path
        ));
    }

    if update_stmts.is_empty() {
        return Ok(PublishTagsResult { updated: 0, not_found: paths_set.len(), errors });
    }

    // Execute: key pragma → begin → inserts → updates → commit → report total changes
    // SELECT total_changes() returns cumulative rows modified across all statements
    let full_sql = format!(
        "{}PRAGMA key = \"{}\"; BEGIN TRANSACTION; {} {} COMMIT; SELECT total_changes();",
        compat, RB_KEY,
        insert_stmts.join(" "),
        update_stmts.join(" ")
    );

    let r = std::process::Command::new(&sqlcipher_bin)
        .arg(&master_db)
        .arg(&full_sql)
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .output()
        .map_err(|e| format!("sqlcipher exec: {}", e))?;

    if !r.status.success() {
        let stderr = String::from_utf8_lossy(&r.stderr);
        return Err(format!("Rekordbox publish failed: {}", stderr));
    }

    // Parse total_changes() from stdout — includes INSERT + UPDATE row counts
    let stdout = String::from_utf8_lossy(&r.stdout);
    let total_changes: usize = stdout.lines()
        .filter_map(|l| l.trim().parse::<usize>().ok())
        .last()
        .unwrap_or(0);
    // Subtract insert statements (lookup records) to get actual content updates
    let updated = total_changes.saturating_sub(insert_stmts.len()).min(paths_set.len());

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
    xml_export_path: Option<String>,
}

#[derive(serde::Serialize)]
struct ConsolidationError {
    path: Option<String>,
    source: Option<String>,
    error: String,
}

/// Sanitize a string for use in file/folder names
fn sanitize_filename(s: &str) -> String {
    let cleaned: String = s
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            _ => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        "Unknown".to_string()
    } else {
        trimmed.to_string()
    }
}

/// Determine a human-readable location label from a path
fn location_label(path: &str) -> String {
    let home = std::env::var("HOME").unwrap_or_default();
    if path.contains("/Desktop/") || path.starts_with(&format!("{}/Desktop", home)) {
        "Desktop".to_string()
    } else if path.contains("/Downloads/") || path.starts_with(&format!("{}/Downloads", home)) {
        "Downloads".to_string()
    } else if path.contains("/Documents/") || path.starts_with(&format!("{}/Documents", home)) {
        "Documents".to_string()
    } else if path.contains("/Music/Cadence/Organized") {
        "Already Organized".to_string()
    } else if path.contains("/Music/") {
        "Music".to_string()
    } else {
        "Other".to_string()
    }
}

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
        xml_export_path: None,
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

    // 5. Update Rekordbox paths directly in master.db via sqlcipher
    if request.source == "rekordbox" && !path_map.is_empty() {
        let master_db = format!("{}/master.db", rb_dir(&home));
        if std::path::Path::new(&master_db).exists() {
            match find_sqlcipher() {
                Some(sqlcipher_bin) => {
                    // Backup before modifying
                    if let Err(e) = backup_rekordbox(&home) {
                        result.errors.push(ConsolidationError {
                            path: None, source: Some("rekordbox".into()),
                            error: format!("Backup failed — skipping rb path update: {}", e),
                        });
                    } else {
                        let compat = detect_rb_cipher_compat(&sqlcipher_bin, &master_db);
                        let mut update_stmts: Vec<String> = Vec::new();
                        for (old_path, new_path) in &path_map {
                            let old_escaped = sanitize_sql_string(old_path);
                            let new_escaped = sanitize_sql_string(new_path);
                            update_stmts.push(format!(
                                "UPDATE djmdContent SET FolderPath = '{}' WHERE FolderPath = '{}' COLLATE NOCASE;",
                                new_escaped, old_escaped
                            ));
                        }
                        let full_sql = format!(
                            "{}PRAGMA key = \"{}\"; BEGIN TRANSACTION; {} COMMIT;",
                            compat, RB_KEY, update_stmts.join(" ")
                        );
                        match std::process::Command::new(&sqlcipher_bin)
                            .arg(&master_db)
                            .arg(&full_sql)
                            .stdout(std::process::Stdio::piped())
                            .stderr(std::process::Stdio::piped())
                            .output()
                        {
                            Ok(r) if r.status.success() => {
                                result.rekordbox_updated = path_map.len();
                            }
                            Ok(r) => {
                                let stderr = String::from_utf8_lossy(&r.stderr);
                                result.errors.push(ConsolidationError {
                                    path: None, source: Some("rekordbox".into()),
                                    error: format!("sqlcipher path update failed: {}", stderr),
                                });
                            }
                            Err(e) => {
                                result.errors.push(ConsolidationError {
                                    path: None, source: Some("rekordbox".into()),
                                    error: format!("sqlcipher exec: {}", e),
                                });
                            }
                        }
                    }
                }
                None => {
                    result.errors.push(ConsolidationError {
                        path: None, source: Some("rekordbox".into()),
                        error: "sqlcipher not found — rekordbox paths not updated. Install: brew install sqlcipher".into(),
                    });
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

/// Generate an updated Rekordbox XML export with new file paths.
/// Returns (export_path, updated_count).
fn generate_updated_rekordbox_xml(
    home: &str,
    path_map: &[(String, String)],
) -> Result<(String, usize), String> {
    let xml_path = find_rekordbox_xml(home)
        .ok_or_else(|| "rekordbox XML not found".to_string())?;

    let content =
        std::fs::read_to_string(&xml_path).map_err(|e| format!("Read XML: {}", e))?;

    let old_to_new: HashMap<String, String> = path_map
        .iter()
        .map(|(old, new)| (old.clone(), new.clone()))
        .collect();

    let mut updated_content = content.clone();
    let mut count = 0usize;

    // Replace Location attributes in TRACK elements
    for (old_path, new_path) in &old_to_new {
        // Build the file:// URL for old and new paths
        let old_loc = format!("file://localhost{}", percent_encode_path(old_path));
        let new_loc = format!("file://localhost{}", percent_encode_path(new_path));

        let old_attr = format!("Location=\"{}\"", old_loc);
        let new_attr = format!("Location=\"{}\"", new_loc);

        if updated_content.contains(&old_attr) {
            updated_content = updated_content.replace(&old_attr, &new_attr);
            count += 1;
        }
    }

    // Write to exports directory
    let ts = timestamp_slug();
    let exports_dir = format!("{}/Music/Cadence/Exports", home);
    std::fs::create_dir_all(&exports_dir).map_err(|e| format!("mkdir exports: {}", e))?;
    let export_path = format!("{}/rekordbox-path-update-{}.xml", exports_dir, ts);
    std::fs::write(&export_path, &updated_content)
        .map_err(|e| format!("Write XML: {}", e))?;

    Ok((export_path, count))
}

/// Ensure a lookup row exists in a Rekordbox FK table (djmdArtist, djmdGenre, etc.).
/// Uses INSERT...SELECT clone pattern that Rekordbox accepts.
fn ensure_rb_lookup(stmts: &mut Vec<String>, table: &str, name: &str) {
    if name.is_empty() { return; }
    let n = sanitize_sql_string(name);
    let id = uuid_v4_simple();
    let u = rb_generate_uuid();
    let sql = match table {
        "djmdArtist" => format!(
            "INSERT INTO djmdArtist (ID, Name, SearchStr, UUID, rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, created_at, updated_at) \
             SELECT '{id}', '{n}', SearchStr, '{u}', rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, created_at, updated_at \
             FROM djmdArtist WHERE NOT EXISTS (SELECT 1 FROM djmdArtist WHERE Name = '{n}') LIMIT 1;"),
        "djmdAlbum" => format!(
            "INSERT INTO djmdAlbum (ID, Name, AlbumArtistID, ImagePath, Compilation, SearchStr, UUID, rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, created_at, updated_at) \
             SELECT '{id}', '{n}', '', '', 0, SearchStr, '{u}', rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, created_at, updated_at \
             FROM djmdAlbum WHERE NOT EXISTS (SELECT 1 FROM djmdAlbum WHERE Name = '{n}') LIMIT 1;"),
        "djmdGenre" => format!(
            "INSERT INTO djmdGenre (ID, Name, UUID, rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, created_at, updated_at) \
             SELECT '{id}', '{n}', '{u}', rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, created_at, updated_at \
             FROM djmdGenre WHERE NOT EXISTS (SELECT 1 FROM djmdGenre WHERE Name = '{n}') LIMIT 1;"),
        "djmdKey" => format!(
            "INSERT INTO djmdKey (ID, ScaleName, Seq, UUID, rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, created_at, updated_at) \
             SELECT '{id}', '{n}', Seq, '{u}', rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, created_at, updated_at \
             FROM djmdKey WHERE NOT EXISTS (SELECT 1 FROM djmdKey WHERE ScaleName = '{n}') LIMIT 1;"),
        "djmdLabel" => format!(
            "INSERT INTO djmdLabel (ID, Name, UUID, rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, created_at, updated_at) \
             SELECT '{id}', '{n}', '{u}', rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, created_at, updated_at \
             FROM djmdLabel WHERE NOT EXISTS (SELECT 1 FROM djmdLabel WHERE Name = '{n}') LIMIT 1;"),
        _ => return,
    };
    stmts.push(sql);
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

/// Build a Serato otrk block from metadata fields.
fn build_serato_otrk_block(file_path: &str, title: &str, artist: &str, bpm: &str, key: &str, genre: &str) -> Vec<u8> {
    let mut inner = Vec::new();

    // pfil — file path (strip leading / for Serato format)
    let pfil_path = if file_path.starts_with('/') { &file_path[1..] } else { file_path };
    let pfil_data = encode_utf16be(pfil_path);
    inner.extend_from_slice(b"pfil");
    inner.extend_from_slice(&(pfil_data.len() as u32).to_be_bytes());
    inner.extend_from_slice(&pfil_data);

    // tsng — title
    if !title.is_empty() {
        let data = encode_utf16be(title);
        inner.extend_from_slice(b"tsng");
        inner.extend_from_slice(&(data.len() as u32).to_be_bytes());
        inner.extend_from_slice(&data);
    }

    // tart — artist
    if !artist.is_empty() {
        let data = encode_utf16be(artist);
        inner.extend_from_slice(b"tart");
        inner.extend_from_slice(&(data.len() as u32).to_be_bytes());
        inner.extend_from_slice(&data);
    }

    // tbpm — bpm
    if !bpm.is_empty() {
        let data = encode_utf16be(bpm);
        inner.extend_from_slice(b"tbpm");
        inner.extend_from_slice(&(data.len() as u32).to_be_bytes());
        inner.extend_from_slice(&data);
    }

    // tkey — key
    if !key.is_empty() {
        let data = encode_utf16be(key);
        inner.extend_from_slice(b"tkey");
        inner.extend_from_slice(&(data.len() as u32).to_be_bytes());
        inner.extend_from_slice(&data);
    }

    // tgen — genre
    if !genre.is_empty() {
        let data = encode_utf16be(genre);
        inner.extend_from_slice(b"tgen");
        inner.extend_from_slice(&(data.len() as u32).to_be_bytes());
        inner.extend_from_slice(&data);
    }

    // Wrap in otrk block
    let mut block = Vec::with_capacity(8 + inner.len());
    block.extend_from_slice(b"otrk");
    block.extend_from_slice(&(inner.len() as u32).to_be_bytes());
    block.extend_from_slice(&inner);
    block
}

/// Build a Serato crate otrk block (uses ptrk instead of pfil)
fn build_serato_crate_entry(file_path: &str) -> Vec<u8> {
    let ptrk_path = if file_path.starts_with('/') { &file_path[1..] } else { file_path };
    let ptrk_data = encode_utf16be(ptrk_path);
    let inner_len = 8 + ptrk_data.len();
    let mut block = Vec::with_capacity(8 + inner_len);
    block.extend_from_slice(b"otrk");
    block.extend_from_slice(&(inner_len as u32).to_be_bytes());
    block.extend_from_slice(b"ptrk");
    block.extend_from_slice(&(ptrk_data.len() as u32).to_be_bytes());
    block.extend_from_slice(&ptrk_data);
    block
}

/// Build a new Serato .crate file with a vrsn header + track entries
fn build_serato_crate_file(track_paths: &[String]) -> Vec<u8> {
    // vrsn header: "81.0" in UTF-16BE followed by path "/Serato ScratchLive Crate"
    let version_str = "81.0";
    let path_str = "/Serato ScratchLive Crate";
    let version_data = encode_utf16be(version_str);
    let path_data = encode_utf16be(path_str);

    let mut file = Vec::new();
    file.extend_from_slice(b"vrsn");
    let vrsn_len = version_data.len() + path_data.len();
    file.extend_from_slice(&(vrsn_len as u32).to_be_bytes());
    file.extend_from_slice(&version_data);
    file.extend_from_slice(&path_data);

    // Append otrk blocks with ptrk tags
    for path in track_paths {
        file.extend_from_slice(&build_serato_crate_entry(path));
    }

    file
}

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
                let sqlcipher_bin = find_sqlcipher()
                    .ok_or_else(|| "sqlcipher not found — install: brew install sqlcipher".to_string())?;

                // Backup RB first
                match backup_rekordbox(&home) {
                    Ok(path) => result.rb_backup_path = Some(path),
                    Err(e) => return Err(format!("Rekordbox backup failed — aborting: {}", e)),
                }

                let compat = detect_rb_cipher_compat(&sqlcipher_bin, &master_db);
                let now = rb_datetime_now();

                // Batch in groups of 100 to avoid CLI arg limits
                for chunk in tracks_to_add.chunks(100) {
                    let mut stmts: Vec<String> = Vec::new();

                    for t in chunk {
                        let id = uuid_v4_simple();
                        let uuid = rb_generate_uuid();
                        let title = sanitize_sql_string(&t.title);
                        let artist = sanitize_sql_string(&t.artist);
                        let genre = sanitize_sql_string(&t.genre);
                        let key = sanitize_sql_string(&t.key);
                        let bpm_str = &t.bpm;
                        let file_path = sanitize_sql_string(&t.file_path);
                        let filename = sanitize_sql_string(
                            std::path::Path::new(&t.file_path)
                                .file_name()
                                .and_then(|n| n.to_str())
                                .unwrap_or("")
                        );

                        // Ensure lookup entries exist
                        ensure_rb_lookup(&mut stmts, "djmdArtist", &artist);
                        ensure_rb_lookup(&mut stmts, "djmdGenre", &genre);
                        ensure_rb_lookup(&mut stmts, "djmdKey", &key);

                        // BPM: Serato stores as string (e.g. "128.00"), RB stores as float * 100
                        let bpm_val: f64 = bpm_str.parse::<f64>().unwrap_or(0.0) * 100.0;

                        // INSERT new track via INSERT...SELECT clone pattern
                        let sql = format!(
                            "INSERT INTO djmdContent (ID, FolderPath, FileNameL, Title, ArtistID, AlbumID, GenreID, BPM, KeyID, BitRate, SampleRate, Length, FileSize, FileType, rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, UUID, created_at, updated_at, StockDate, DJPlayCount, Rating, Commnt, ReleaseYear, LabelID, RemixerID) \
                             SELECT '{id}', '{file_path}', '{filename}', '{title}', \
                             COALESCE((SELECT ID FROM djmdArtist WHERE Name = '{artist}' LIMIT 1), ''), \
                             '', \
                             COALESCE((SELECT ID FROM djmdGenre WHERE Name = '{genre}' LIMIT 1), ''), \
                             {bpm_val}, \
                             COALESCE((SELECT ID FROM djmdKey WHERE ScaleName = '{key}' LIMIT 1), ''), \
                             0, 0, 0, 0, 0, \
                             rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, \
                             '{uuid}', '{now}', '{now}', '{now}', 0, 0, '', 0, '', '' \
                             FROM djmdContent \
                             WHERE NOT EXISTS (SELECT 1 FROM djmdContent WHERE FolderPath = '{file_path}' COLLATE NOCASE) \
                             LIMIT 1;",
                        );
                        stmts.push(sql);
                    }

                    if !stmts.is_empty() {
                        let full_sql = format!(
                            "{}PRAGMA key = \"{}\"; BEGIN TRANSACTION; {} COMMIT; SELECT total_changes();",
                            compat, RB_KEY, stmts.join(" ")
                        );

                        let r = std::process::Command::new(&sqlcipher_bin)
                            .arg(&master_db)
                            .arg(&full_sql)
                            .stdout(std::process::Stdio::piped())
                            .stderr(std::process::Stdio::piped())
                            .output()
                            .map_err(|e| format!("sqlcipher exec: {}", e))?;

                        if !r.status.success() {
                            let stderr = String::from_utf8_lossy(&r.stderr);
                            result.errors.push(format!("RB batch error: {}", stderr));
                        } else {
                            let stdout = String::from_utf8_lossy(&r.stdout);
                            for line in stdout.lines() {
                                if let Ok(n) = line.trim().parse::<usize>() {
                                    result.added_to_rekordbox += n;
                                    break;
                                }
                            }
                        }
                    }
                }

                // Clear RB cache so next read picks up new tracks
                clear_rb_cache();
            }
        }

        // ── Playlist sync: Serato crates → RB playlists ──
        let _ = app.emit("sync-progress", ScanProgress { phase: "Syncing playlists to rekordbox…".to_string(), progress: 75.0 });
        if request.sync_playlists && !preview.playlist_diffs.is_empty() {
            let master_db = format!("{}/master.db", rb_dir(&home));
            if std::path::Path::new(&master_db).exists() {
                if let Some(ref sqlcipher_bin) = find_sqlcipher() {
                    let compat = detect_rb_cipher_compat(sqlcipher_bin, &master_db);
                    let now = rb_datetime_now();

                    for diff in &preview.playlist_diffs {
                        if diff.source_platform != "serato" { continue; }
                        if diff.missing_in_target == 0 && diff.target_match.is_some() { continue; }

                        let playlist_name = sanitize_sql_string(diff.target_match.as_ref().unwrap_or(&diff.source_name));

                        // Get Serato crate members
                        if !validate_crate_name(&diff.source_name) { continue; }
                        let subcrates_dir = format!("{}/Subcrates", serato_dir(&home));
                        let crate_path = format!("{}/{}.crate", subcrates_dir, diff.source_name);
                        let track_paths = parse_serato_crate(&crate_path);
                        if track_paths.is_empty() { continue; }

                        let mut stmts: Vec<String> = Vec::new();

                        // Create playlist if not exists
                        let pl_id = uuid_v4_simple();
                        let pl_uuid = rb_generate_uuid();
                        stmts.push(format!(
                            "INSERT INTO djmdPlaylist (ID, Name, ParentID, Seq, UUID, rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, created_at, updated_at) \
                             SELECT '{pl_id}', '{playlist_name}', 'root', \
                             COALESCE((SELECT MAX(Seq)+1 FROM djmdPlaylist WHERE ParentID = 'root'), 1), \
                             '{pl_uuid}', rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, '{now}', '{now}' \
                             FROM djmdPlaylist \
                             WHERE NOT EXISTS (SELECT 1 FROM djmdPlaylist WHERE Name = '{playlist_name}') \
                             LIMIT 1;",
                        ));

                        // Add tracks to playlist
                        for path in &track_paths {
                            let fp = sanitize_sql_string(path);
                            let sp_id = uuid_v4_simple();
                            let sp_uuid = rb_generate_uuid();
                            stmts.push(format!(
                                "INSERT INTO djmdSongPlaylist (ID, PlaylistID, ContentID, TrackNo, UUID, rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, created_at, updated_at) \
                                 SELECT '{sp_id}', \
                                 (SELECT ID FROM djmdPlaylist WHERE Name = '{playlist_name}' LIMIT 1), \
                                 (SELECT ID FROM djmdContent WHERE FolderPath = '{fp}' COLLATE NOCASE LIMIT 1), \
                                 COALESCE((SELECT MAX(TrackNo)+1 FROM djmdSongPlaylist WHERE PlaylistID = (SELECT ID FROM djmdPlaylist WHERE Name = '{playlist_name}' LIMIT 1)), 1), \
                                 '{sp_uuid}', rb_data_status, rb_local_data_status, rb_local_deleted, rb_local_synced, usn, rb_local_usn, '{now}', '{now}' \
                                 FROM djmdSongPlaylist \
                                 WHERE (SELECT ID FROM djmdContent WHERE FolderPath = '{fp}' COLLATE NOCASE LIMIT 1) IS NOT NULL \
                                 AND NOT EXISTS ( \
                                     SELECT 1 FROM djmdSongPlaylist sp \
                                     JOIN djmdContent c ON sp.ContentID = c.ID \
                                     WHERE sp.PlaylistID = (SELECT ID FROM djmdPlaylist WHERE Name = '{playlist_name}' LIMIT 1) \
                                     AND c.FolderPath = '{fp}' COLLATE NOCASE \
                                 ) \
                                 LIMIT 1;",
                            ));
                        }

                        let full_sql = format!(
                            "{}PRAGMA key = \"{}\"; BEGIN TRANSACTION; {} COMMIT;",
                            compat, RB_KEY, stmts.join(" ")
                        );

                        let r = std::process::Command::new(sqlcipher_bin)
                            .arg(&master_db)
                            .arg(&full_sql)
                            .stdout(std::process::Stdio::piped())
                            .stderr(std::process::Stdio::piped())
                            .output();

                        match r {
                            Ok(output) if output.status.success() => {
                                result.playlists_synced += 1;
                            }
                            Ok(output) => {
                                let stderr = String::from_utf8_lossy(&output.stderr);
                                result.errors.push(format!("Playlist '{}' sync error: {}", diff.source_name, stderr));
                            }
                            Err(e) => {
                                result.errors.push(format!("Playlist '{}' exec error: {}", diff.source_name, e));
                            }
                        }
                    }

                    clear_rb_cache();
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
fn percent_encode_path(path: &str) -> String {
    let mut out = String::with_capacity(path.len() * 2);
    for b in path.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'/' => {
                out.push(b as char);
            }
            _ => {
                out.push('%');
                out.push_str(&format!("{:02X}", b));
            }
        }
    }
    out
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
            get_anlz_data,
            relocate_track,
            clear_health_track_by_path,
            toggle_health_track_flag,
            get_sync_conflicts_detailed,
            resolve_sync_conflict,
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
            // get_audio_data removed — using asset protocol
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
                use cocoa::base::{id, nil, YES};
                use cocoa::foundation::NSString;
                unsafe {
                    // Ensure app is a regular GUI app (not accessory) — required when starting hidden
                    NSApp().setActivationPolicy_(cocoa::appkit::NSApplicationActivationPolicy::NSApplicationActivationPolicyRegular);
                    // Activate app (bring to front) — needed because window starts hidden
                    NSApp().activateIgnoringOtherApps_(YES);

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
            let win_clone = window.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(1500));
                let _ = win_clone.show();
                let _ = win_clone.set_focus();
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
