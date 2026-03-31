//! Cadence playlist commands — extracted from lib.rs for decomposition.
//!
//! Contains types, JSON store management, and CRUD operations for user-created playlists.
//! Smart playlist evaluation and export (which depend on library track data) have thin
//! wrappers in lib.rs.

use super::utils::normalize_path;

// ── Types ───────────────────────────────────────────────────────

#[derive(serde::Serialize, serde::Deserialize, Clone)]
pub struct SmartRule {
    pub field: String,
    pub op: String,
    pub value: String,
}

#[derive(serde::Serialize, serde::Deserialize, Clone)]
pub struct CadencePlaylist {
    pub id: String,
    pub name: String,
    pub tracks: Vec<String>,
    pub created_at: String,
    #[serde(default)]
    pub smart_rules: Vec<SmartRule>,
    #[serde(default = "default_match_all")]
    pub match_mode: String,
}

fn default_match_all() -> String { "all".to_string() }

#[derive(serde::Serialize, serde::Deserialize, Clone, Default)]
pub struct CadencePlaylistStore {
    pub playlists: Vec<CadencePlaylist>,
}

// ── Store ───────────────────────────────────────────────────────

pub fn cadence_playlists_path() -> std::path::PathBuf {
    let home = std::env::var("HOME").unwrap_or_default();
    let dir = std::path::PathBuf::from(format!(
        "{}/Library/Application Support/Cadence", home
    ));
    let _ = std::fs::create_dir_all(&dir);
    dir.join("playlists.json")
}

pub fn load_cadence_playlists() -> CadencePlaylistStore {
    let path = cadence_playlists_path();
    match std::fs::read_to_string(&path) {
        Ok(data) => serde_json::from_str(&data).unwrap_or_default(),
        Err(_) => CadencePlaylistStore::default(),
    }
}

pub fn save_cadence_playlists(store: &CadencePlaylistStore) -> Result<(), String> {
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

// ── CRUD ────────────────────────────────────────────────────────

pub fn list_cadence_playlists_inner() -> Vec<CadencePlaylist> {
    load_cadence_playlists().playlists
}

pub fn create_cadence_playlist_inner(name: String) -> Result<CadencePlaylist, String> {
    let mut store = load_cadence_playlists();
    let id = format!("cd:{}", chrono::Utc::now().timestamp_millis());
    let pl = CadencePlaylist {
        id, name, tracks: vec![],
        created_at: chrono::Utc::now().to_rfc3339(),
        smart_rules: vec![], match_mode: "all".to_string(),
    };
    store.playlists.push(pl.clone());
    save_cadence_playlists(&store)?;
    Ok(pl)
}

pub fn rename_cadence_playlist_inner(playlist_id: &str, new_name: String) -> Result<(), String> {
    let mut store = load_cadence_playlists();
    let pl = store.playlists.iter_mut().find(|p| p.id == playlist_id)
        .ok_or("Playlist not found")?;
    pl.name = new_name;
    save_cadence_playlists(&store)
}

pub fn delete_cadence_playlist_inner(playlist_id: &str) -> Result<(), String> {
    let mut store = load_cadence_playlists();
    store.playlists.retain(|p| p.id != playlist_id);
    save_cadence_playlists(&store)
}

pub fn add_tracks_to_cadence_playlist_inner(playlist_id: &str, file_paths: &[String]) -> Result<usize, String> {
    let mut store = load_cadence_playlists();
    let pl = store.playlists.iter_mut().find(|p| p.id == playlist_id)
        .ok_or("Playlist not found")?;
    let mut added = 0usize;
    for fp in file_paths {
        let norm = normalize_path(fp);
        if !pl.tracks.contains(&norm) {
            pl.tracks.push(norm);
            added += 1;
        }
    }
    save_cadence_playlists(&store)?;
    Ok(added)
}

pub fn remove_tracks_from_cadence_playlist_inner(playlist_id: &str, file_paths: &[String]) -> Result<usize, String> {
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

pub fn create_smart_playlist_inner(name: String, rules: Vec<SmartRule>, match_mode: String) -> Result<CadencePlaylist, String> {
    let mut store = load_cadence_playlists();
    let id = format!("cd:smart:{}", chrono::Utc::now().timestamp_millis());
    let pl = CadencePlaylist {
        id, name, tracks: vec![],
        created_at: chrono::Utc::now().to_rfc3339(),
        smart_rules: rules, match_mode,
    };
    store.playlists.push(pl.clone());
    save_cadence_playlists(&store)?;
    Ok(pl)
}

pub fn update_smart_playlist_rules_inner(playlist_id: &str, rules: Vec<SmartRule>, match_mode: String) -> Result<(), String> {
    let mut store = load_cadence_playlists();
    let pl = store.playlists.iter_mut().find(|p| p.id == playlist_id)
        .ok_or("Playlist not found")?;
    pl.smart_rules = rules;
    pl.match_mode = match_mode;
    save_cadence_playlists(&store)
}

// ── Smart Rule Evaluation ───────────────────────────────────────

pub fn evaluate_rule(rule: &SmartRule, track: &crate::LibraryTrack) -> bool {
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
        "bitrate" => track.bitrate.map(|b| b.to_string()).unwrap_or_default(),
        "comment" => track.comment.clone().unwrap_or_default(),
        _ => String::new(),
    };

    match rule.op.as_str() {
        "eq" => field_val.to_lowercase() == rule.value.to_lowercase(),
        "contains" => field_val.to_lowercase().contains(&rule.value.to_lowercase()),
        "gte" => parse_bpm_or_num(&field_val) >= parse_bpm_or_num(&rule.value),
        "lte" => parse_bpm_or_num(&field_val) <= parse_bpm_or_num(&rule.value),
        "range" => {
            let parts: Vec<&str> = rule.value.split('-').collect();
            if parts.len() == 2 {
                let v = parse_bpm_or_num(&field_val);
                v >= parse_bpm_or_num(parts[0]) && v <= parse_bpm_or_num(parts[1])
            } else { false }
        }
        _ => false,
    }
}

fn parse_bpm_or_num(s: &str) -> f64 {
    s.trim().parse::<f64>().unwrap_or(0.0)
}
