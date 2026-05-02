//! Duplicate detection and cleanup commands — extracted from lib.rs.
//!
//! Contains types, keep-score ranking, cluster building, and XML cleanup logic.
//! Tauri command registration and caching remain in lib.rs.

use std::collections::{BTreeMap, BTreeSet, HashSet};
use super::config::serato_dir;
use super::utils::{normalize_str, round_bpm, normalize_key, duration_bucket, cluster_id, normalize_path, timestamp_slug};
use super::rekordbox::{find_rekordbox_xml, xml_attr, decode_rb_location};

// ── Types ───────────────────────────────────────────────────────

#[derive(serde::Serialize, serde::Deserialize, Clone)]
pub struct DuplicateTrack {
    pub title: String,
    pub artist: String,
    pub bpm: String,
    pub key: String,
    pub duration: String,
    pub genre: String,
    pub bitrate: Option<i64>,
    pub file_path: String,
    pub sources: Vec<String>,
    #[serde(rename = "sampleRate")]
    pub sample_rate: Option<i64>,
    #[serde(rename = "dateAdded")]
    pub date_added: String,
    #[serde(rename = "fileSize")]
    pub file_size: Option<u64>,
    #[serde(rename = "pathDepth")]
    pub path_depth: usize,
}

#[derive(serde::Serialize, serde::Deserialize, Clone)]
pub struct DuplicateCluster {
    pub id: String,
    pub match_type: String,
    pub tracks: Vec<DuplicateTrack>,
    #[serde(rename = "recommendedKeepIdx")]
    pub recommended_keep_idx: usize,
}

#[derive(serde::Serialize, serde::Deserialize, Clone)]
pub struct DuplicateResult {
    pub clusters: Vec<DuplicateCluster>,
    #[serde(rename = "totalScanned")]
    pub total_scanned: usize,
}

#[derive(serde::Deserialize)]
pub struct RekordboxCleanupRequest {
    pub paths_to_remove: Vec<String>,
}

#[derive(serde::Serialize)]
pub struct RekordboxCleanupResult {
    pub export_path: String,
    pub tracks_removed: usize,
    pub backup_path: Option<String>,
    pub errors: Vec<String>,
}

// ── Keep Score ──────────────────────────────────────────────────

pub fn keep_score(t: &DuplicateTrack) -> (i64, i64, i64, i64) {
    let quality = t.bitrate.unwrap_or(0);
    let both_libs = if t.sources.len() > 1 { 1i64 } else { 0i64 };
    let date_score: i64 = if t.date_added.len() >= 10 {
        let s = &t.date_added[..10];
        let parts: Vec<&str> = s.split('-').collect();
        if parts.len() == 3 {
            parts[0].parse::<i64>().unwrap_or(0) * 10000
            + parts[1].parse::<i64>().unwrap_or(0) * 100
            + parts[2].parse::<i64>().unwrap_or(0)
        } else { 0 }
    } else { 0 };
    let depth_score = -(t.path_depth as i64);
    (quality, both_libs, date_score, depth_score)
}

// ── Cluster Building ────────────────────────────────────────────

pub fn build_duplicate_clusters() -> DuplicateResult {
    let t0 = std::time::Instant::now();
    let home = std::env::var("HOME").unwrap_or_default();
    let lib_filter = crate::ACTIVE_LIBRARY_FILTER.lock()
        .unwrap_or_else(|e| { eprintln!("[warn] mutex poisoned, recovering"); e.into_inner() })
        .clone();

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

    if lib_filter != "serato" {
        if let Some(result) = crate::get_rekordbox_data(&home) {
            for t in result.tracks {
                all_tracks.push(RawTrack {
                    file_path: t.file_path, title: t.name, artist: t.artist,
                    bpm: t.bpm, key: t.tonality,
                    duration: format!("{}:{:02}", t.total_time / 60, t.total_time % 60),
                    genre: t.genre,
                    bitrate: if t.bitrate > 0 { Some(t.bitrate) } else { None },
                    sample_rate: if t.sample_rate > 0 { Some(t.sample_rate) } else { None },
                    date_added: t.date_added.clone(),
                    file_size: None, source: "rb".into(),
                });
            }
        }
    }

    if lib_filter != "rekordbox" {
        let serato_db = format!("{}/database V2", serato_dir(&home));
        if std::path::Path::new(&serato_db).exists() {
            let db = crate::core::serato::SeratoDb {
                db_path: std::path::PathBuf::from(&serato_db),
                volume_root: std::path::PathBuf::from("/"),
            };
            let track_map = crate::core::serato::parse_serato_main_db(&db);
            for (fp, t) in &track_map {
                all_tracks.push(RawTrack {
                    file_path: fp.clone(), title: t.title.clone(), artist: t.artist.clone(),
                    bpm: t.bpm.clone(), key: t.key.clone(), duration: String::new(),
                    genre: String::new(), bitrate: None, sample_rate: None,
                    date_added: String::new(), file_size: None, source: "sr".into(),
                });
            }
        }
    }

    let total_scanned = all_tracks.len();
    eprintln!("[detect_duplicates] collected {} tracks in {:?}", total_scanned, t0.elapsed());

    // Step 1: Merge same file_path entries
    struct MergedTrack {
        file_path: String, title: String, artist: String, bpm: String, key: String,
        duration: String, genre: String, bitrate: Option<i64>, sample_rate: Option<i64>,
        date_added: String, file_size: Option<u64>, sources: Vec<String>,
    }
    let mut by_path: BTreeMap<String, MergedTrack> = BTreeMap::new();
    for t in &all_tracks {
        let norm_path = normalize_path(&t.file_path);
        let entry = by_path.entry(norm_path.clone()).or_insert_with(|| MergedTrack {
            file_path: norm_path, title: t.title.clone(), artist: t.artist.clone(),
            bpm: t.bpm.clone(), key: t.key.clone(), duration: t.duration.clone(),
            genre: t.genre.clone(), bitrate: t.bitrate, sample_rate: t.sample_rate,
            date_added: t.date_added.clone(), file_size: t.file_size, sources: vec![],
        });
        if !entry.sources.contains(&t.source) { entry.sources.push(t.source.clone()); }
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

    // Step 2: Group by content key
    let mut content_groups: BTreeMap<String, Vec<&MergedTrack>> = BTreeMap::new();
    for t in &merged {
        if t.title.is_empty() && t.artist.is_empty() { continue; }
        let content_key = format!("{}|{}|{}|{}|{}",
            normalize_str(&t.title), normalize_str(&t.artist),
            round_bpm(&t.bpm), normalize_key(&t.key), duration_bucket(&t.duration),
        );
        content_groups.entry(content_key).or_default().push(t);
    }

    // Step 3: Build clusters
    let mut clusters: Vec<DuplicateCluster> = Vec::new();
    for (_key, group) in &content_groups {
        if group.len() < 2 { continue; }
        let unique_paths: BTreeSet<&str> = group.iter().map(|t| t.file_path.as_str()).collect();
        if unique_paths.len() < 2 { continue; }

        let path_refs: Vec<&str> = unique_paths.iter().copied().collect();
        let cid = cluster_id(&path_refs);

        let dup_tracks: Vec<DuplicateTrack> = group.iter().map(|t| {
            let depth = t.file_path.matches('/').count();
            DuplicateTrack {
                title: t.title.clone(), artist: t.artist.clone(), bpm: t.bpm.clone(),
                key: t.key.clone(), duration: t.duration.clone(), genre: t.genre.clone(),
                bitrate: t.bitrate, file_path: t.file_path.clone(),
                sources: { let mut s = t.sources.clone(); s.sort(); s },
                sample_rate: t.sample_rate, date_added: t.date_added.clone(),
                file_size: std::path::Path::new(&t.file_path).metadata().ok().map(|m| m.len()),
                path_depth: depth,
            }
        }).collect();

        let best_idx = dup_tracks.iter().enumerate()
            .max_by_key(|(_, t)| keep_score(t))
            .map(|(i, _)| i).unwrap_or(0);

        clusters.push(DuplicateCluster {
            id: cid, match_type: "content".into(), tracks: dup_tracks,
            recommended_keep_idx: best_idx,
        });
    }

    clusters.sort_by(|a, b| a.id.cmp(&b.id));
    eprintln!("[detect_duplicates] {} clusters from {} merged tracks, total {:?}", clusters.len(), total_scanned, t0.elapsed());

    DuplicateResult { clusters, total_scanned }
}

// ── Rekordbox XML Cleanup ───────────────────────────────────────

pub fn export_rekordbox_cleanup_xml_inner(paths_to_remove: Vec<String>) -> Result<RekordboxCleanupResult, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let mut result = RekordboxCleanupResult {
        export_path: String::new(), tracks_removed: 0,
        backup_path: None, errors: vec![],
    };

    let xml_path = find_rekordbox_xml(&home)
        .ok_or_else(|| "No rekordbox XML export found".to_string())?;

    match crate::core::backup::backup_rekordbox(&home) {
        Ok(dir) => result.backup_path = Some(dir),
        Err(e) => {
            result.errors.push(format!("RB backup failed — aborting: {}", e));
            return Ok(result);
        }
    }

    let content = std::fs::read_to_string(&xml_path)
        .map_err(|e| format!("Read XML: {}", e))?;

    let remove_set: HashSet<String> = paths_to_remove.iter()
        .map(|p| p.replace('\\', "/").to_lowercase())
        .collect();

    let mut output_lines: Vec<String> = Vec::new();
    let mut removed = 0usize;
    let mut inside_removed_track = false;

    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("<TRACK ") && trimmed.ends_with("/>") {
            let location = xml_attr(trimmed, "Location");
            let normalized = normalize_path(&decode_rb_location(location));
            if remove_set.contains(&normalized) { removed += 1; continue; }
            output_lines.push(line.to_string());
            continue;
        }
        if trimmed.starts_with("<TRACK ") && !trimmed.ends_with("/>") {
            let location = xml_attr(trimmed, "Location");
            let normalized = normalize_path(&decode_rb_location(location));
            if remove_set.contains(&normalized) { removed += 1; inside_removed_track = true; continue; }
            output_lines.push(line.to_string());
            continue;
        }
        if inside_removed_track {
            if trimmed == "</TRACK>" || trimmed.starts_with("</TRACK>") { inside_removed_track = false; }
            continue;
        }
        output_lines.push(line.to_string());
    }

    let ts = timestamp_slug();
    let exports_dir = format!("{}/Music/Cadence/Exports", home);
    std::fs::create_dir_all(&exports_dir).map_err(|e| format!("mkdir exports: {}", e))?;
    let export_path = format!("{}/rekordbox-cleanup-{}.xml", exports_dir, ts);
    std::fs::write(&export_path, output_lines.join("\n"))
        .map_err(|e| format!("Write XML: {}", e))?;

    result.export_path = export_path;
    result.tracks_removed = removed;
    crate::clear_rb_cache();

    Ok(result)
}
