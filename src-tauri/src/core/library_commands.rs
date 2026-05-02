//! Library track collection and detection — extracted from lib.rs.

use super::config::{rb_dir, serato_dir};
use super::rekordbox::count_rekordbox_tracks;
use super::serato::{count_serato_tracks, parse_serato_main_db, SeratoDb};
use super::utils::normalize_path;

// ── Types ───────────────────────────────────────────────────────

#[derive(serde::Serialize)]
pub struct DetectedLibrary {
    #[serde(rename = "type")]
    pub kind: String,
    pub path: String,
    #[serde(rename = "trackCount")]
    pub track_count: usize,
}

#[derive(serde::Serialize, Clone)]
pub struct LibraryTrack {
    pub title: String,
    pub artist: String,
    pub bpm: String,
    pub key: String,
    pub duration: String,
    pub genre: String,
    pub bitrate: Option<i64>,
    pub source: String,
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
    pub color: Option<String>,
}

/// Map rekordbox ColorID to hex color string.
fn rb_color_hex(id: Option<i64>) -> Option<String> {
    match id {
        Some(1) => Some("#FF007F".into()), // Pink
        Some(2) => Some("#FF0000".into()), // Red
        Some(3) => Some("#FFA500".into()), // Orange
        Some(4) => Some("#FFFF00".into()), // Yellow
        Some(5) => Some("#00FF00".into()), // Green
        Some(6) => Some("#00FFFF".into()), // Aqua
        Some(7) => Some("#0000FF".into()), // Blue
        Some(8) => Some("#8000FF".into()), // Purple
        _ => None,
    }
}

// ── Detect Libraries ────────────────────────────────────────────

pub fn detect_libraries_inner() -> Vec<DetectedLibrary> {
    let home = std::env::var("HOME").unwrap_or_default();
    let mut results = Vec::new();

    let rb = rb_dir(&home);
    let rb_db = format!("{}/master.db", rb);
    if std::path::Path::new(&rb_db).exists() {
        let track_count = if let Some(data) = crate::get_rekordbox_data(&home) {
            data.tracks.len()
        } else {
            count_rekordbox_tracks(&rb)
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

// ── List Library Tracks ─────────────────────────────────────────

pub fn list_library_tracks_inner(home: &str) -> Vec<LibraryTrack> {
    let mut tracks: Vec<LibraryTrack> = Vec::new();

    if let Some(result) = crate::get_rekordbox_data(home) {
        for t in result.tracks {
            let mins = t.total_time / 60;
            let secs = t.total_time % 60;
            tracks.push(LibraryTrack {
                file_path: normalize_path(&t.file_path),
                title: t.name, artist: t.artist, bpm: t.bpm, key: t.tonality,
                genre: t.genre,
                bitrate: if t.bitrate > 0 { Some(t.bitrate) } else { None },
                source: "rb".into(),
                duration: if t.total_time > 0 { format!("{}:{:02}", mins, secs) } else { String::new() },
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
                color: rb_color_hex(t.color_id),
            });
        }
    } else {
        let rb_db = format!("{}/networkAnalyze6.db", rb_dir(home));
        if std::path::Path::new(&rb_db).exists() {
            if let Ok(conn) = rusqlite::Connection::open_with_flags(
                &rb_db, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
            ) {
                if let Ok(mut stmt) = conn.prepare("SELECT SongFilePath, Duration FROM manage_tbl") {
                    let rows = stmt.query_map([], |row| {
                        let fp: String = row.get::<_, String>(0).unwrap_or_default();
                        let dur_ms: i64 = row.get::<_, i64>(1).unwrap_or(0);
                        let total_secs = dur_ms / 1000;
                        let mins = total_secs / 60;
                        let secs = total_secs % 60;
                        let filename = std::path::Path::new(&fp)
                            .file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
                        Ok(LibraryTrack {
                            file_path: normalize_path(&fp), title: filename,
                            artist: String::new(), bpm: String::new(), key: String::new(),
                            genre: String::new(), bitrate: None, source: "rb".into(),
                            duration: if total_secs > 0 { format!("{}:{:02}", mins, secs) } else { String::new() },
                            album: None, label: None, remixer: None, year: None,
                            comment: None, sample_rate: None, play_count: None,
                            rating: None, date_added: None, file_size: None,
                            color: None,
                        })
                    });
                    if let Ok(rows) = rows {
                        for row in rows.flatten() { tracks.push(row); }
                    }
                }
            }
        }
    }

    let serato_db = format!("{}/database V2", serato_dir(home));
    if std::path::Path::new(&serato_db).exists() {
        let db = SeratoDb {
            db_path: std::path::PathBuf::from(&serato_db),
            volume_root: std::path::PathBuf::from("/"),
        };
        let track_map = parse_serato_main_db(&db);
        for (fp, t) in &track_map {
            tracks.push(LibraryTrack {
                file_path: normalize_path(fp), title: t.title.clone(),
                artist: t.artist.clone(), bpm: t.bpm.clone(), key: t.key.clone(),
                genre: String::new(), bitrate: None, source: "sr".into(),
                duration: String::new(), album: None, label: None, remixer: None,
                year: None, comment: None, sample_rate: None, play_count: None,
                rating: None, date_added: None, file_size: None,
                color: None,
            });
        }
    }

    tracks
}
