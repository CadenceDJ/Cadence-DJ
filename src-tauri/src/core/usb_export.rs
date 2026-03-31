//! USB Export — prepare a USB drive for CDJ playback.
//!
//! Copies selected tracks to a USB drive with proper folder structure
//! and generates a rekordbox-compatible XML export file.

use std::path::{Path, PathBuf};
use std::collections::HashMap;

#[derive(serde::Deserialize)]
pub struct UsbExportRequest {
    /// Target USB root path (e.g., "/Volumes/DJ-USB")
    pub target_path: String,
    /// Track file paths to export
    pub tracks: Vec<String>,
    /// Folder structure: "flat", "artist", "genre"
    pub structure: String,
    /// Playlist name (optional — creates a playlist in the export)
    pub playlist_name: Option<String>,
}

#[derive(serde::Serialize)]
pub struct UsbExportResult {
    pub copied: usize,
    pub skipped: usize,
    pub errors: Vec<String>,
    pub total_size_mb: f64,
    pub xml_path: String,
}

/// Export tracks to a USB drive with rekordbox-compatible structure.
pub fn export_to_usb(
    request: &UsbExportRequest,
    tracks_data: &[crate::LibraryTrack],
    on_progress: &dyn Fn(usize, usize, &str),
) -> Result<UsbExportResult, String> {
    let target = Path::new(&request.target_path);
    if !target.exists() || !target.is_dir() {
        return Err(format!("Target path does not exist: {}", request.target_path));
    }

    // Create music folder
    let music_dir = target.join("Music");
    std::fs::create_dir_all(&music_dir)
        .map_err(|e| format!("Cannot create Music folder: {}", e))?;

    let mut copied = 0usize;
    let mut skipped = 0usize;
    let mut errors: Vec<String> = Vec::new();
    let mut total_bytes = 0u64;
    let mut export_paths: Vec<(String, PathBuf)> = Vec::new(); // original → USB path

    // Build a lookup for track metadata
    let track_map: HashMap<String, &crate::LibraryTrack> = tracks_data.iter()
        .map(|t| (t.file_path.clone(), t))
        .collect();

    let total = request.tracks.len();

    for (i, src_path) in request.tracks.iter().enumerate() {
        on_progress(i + 1, total, src_path.split('/').last().unwrap_or(src_path));

        let src = Path::new(src_path);
        if !src.exists() {
            errors.push(format!("File not found: {}", src_path));
            skipped += 1;
            continue;
        }

        // Determine destination path based on structure
        let filename = src.file_name().and_then(|f| f.to_str()).unwrap_or("unknown.mp3");
        let track = track_map.get(src_path);

        let subfolder = match request.structure.as_str() {
            "artist" => {
                let artist = track.map(|t| t.artist.trim()).unwrap_or("Unknown Artist");
                if artist.is_empty() { "Unknown Artist" } else { artist }
            }
            "genre" => {
                let genre = track.map(|t| t.genre.trim()).unwrap_or("Unknown Genre");
                if genre.is_empty() { "Unknown Genre" } else { genre }
            }
            _ => "", // flat
        };

        let dest_dir = if subfolder.is_empty() {
            music_dir.clone()
        } else {
            // Sanitize folder name
            let safe_name: String = subfolder.chars()
                .map(|c| if c.is_alphanumeric() || c == ' ' || c == '-' || c == '_' { c } else { '_' })
                .collect();
            music_dir.join(safe_name)
        };

        std::fs::create_dir_all(&dest_dir).ok();

        let dest_path = dest_dir.join(filename);

        // Skip if already exists with same size
        if dest_path.exists() {
            let src_size = std::fs::metadata(src).map(|m| m.len()).unwrap_or(0);
            let dst_size = std::fs::metadata(&dest_path).map(|m| m.len()).unwrap_or(0);
            if src_size == dst_size {
                skipped += 1;
                export_paths.push((src_path.clone(), dest_path));
                continue;
            }
        }

        match std::fs::copy(src, &dest_path) {
            Ok(bytes) => {
                total_bytes += bytes;
                copied += 1;
                export_paths.push((src_path.clone(), dest_path));
            }
            Err(e) => {
                errors.push(format!("{}: {}", filename, e));
            }
        }
    }

    // Generate rekordbox XML
    on_progress(total, total, "Generating rekordbox XML...");
    let xml_path = generate_rekordbox_xml(target, &export_paths, tracks_data, &request.playlist_name)?;

    Ok(UsbExportResult {
        copied,
        skipped,
        errors,
        total_size_mb: (total_bytes as f64 / 1_048_576.0 * 10.0).round() / 10.0,
        xml_path,
    })
}

/// Generate a rekordbox-compatible XML file for the exported tracks.
fn generate_rekordbox_xml(
    usb_root: &Path,
    export_paths: &[(String, PathBuf)],
    tracks_data: &[crate::LibraryTrack],
    playlist_name: &Option<String>,
) -> Result<String, String> {
    let track_map: HashMap<String, &crate::LibraryTrack> = tracks_data.iter()
        .map(|t| (t.file_path.clone(), t))
        .collect();

    let mut xml = String::from("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
    xml.push_str("<DJ_PLAYLISTS Version=\"1.0.0\">\n");
    xml.push_str("  <PRODUCT Name=\"Cadence\" Version=\"0.9.2\" Company=\"Cadence DJ\"/>\n");
    xml.push_str("  <COLLECTION>\n");

    for (i, (src_path, dest_path)) in export_paths.iter().enumerate() {
        let track = track_map.get(src_path);
        let rel_path = dest_path.strip_prefix(usb_root)
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_else(|_| dest_path.to_string_lossy().to_string());

        let title = track.map(|t| xml_escape(&t.title)).unwrap_or_default();
        let artist = track.map(|t| xml_escape(&t.artist)).unwrap_or_default();
        let bpm = track.map(|t| t.bpm.as_str()).unwrap_or("0");
        let key = track.map(|t| xml_escape(&t.key)).unwrap_or_default();
        let genre = track.map(|t| xml_escape(&t.genre)).unwrap_or_default();
        let bitrate = track.and_then(|t| t.bitrate).unwrap_or(0);

        xml.push_str(&format!(
            "    <TRACK TrackID=\"{}\" Name=\"{}\" Artist=\"{}\" Genre=\"{}\" \
             AverageBpm=\"{}\" Tonality=\"{}\" BitRate=\"{}\" \
             Location=\"file://localhost/{}\" />\n",
            i + 1, title, artist, genre, bpm, key, bitrate,
            xml_escape(&rel_path),
        ));
    }

    xml.push_str("  </COLLECTION>\n");

    // Playlist
    if let Some(name) = playlist_name {
        xml.push_str("  <PLAYLISTS>\n");
        xml.push_str(&format!(
            "    <NODE Type=\"0\" Name=\"ROOT\" Count=\"1\">\n      <NODE Name=\"{}\" Type=\"1\" KeyType=\"0\" Entries=\"{}\">\n",
            xml_escape(name), export_paths.len()
        ));
        for (i, _) in export_paths.iter().enumerate() {
            xml.push_str(&format!("        <TRACK Key=\"{}\"/>\n", i + 1));
        }
        xml.push_str("      </NODE>\n    </NODE>\n");
        xml.push_str("  </PLAYLISTS>\n");
    }

    xml.push_str("</DJ_PLAYLISTS>\n");

    let xml_dir = usb_root.join("PIONEER").join("rekordbox");
    std::fs::create_dir_all(&xml_dir).map_err(|e| format!("mkdir: {}", e))?;
    let xml_path = xml_dir.join("export.xml");
    std::fs::write(&xml_path, &xml).map_err(|e| format!("write xml: {}", e))?;

    Ok(xml_path.to_string_lossy().to_string())
}

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
     .replace('"', "&quot;").replace('\'', "&apos;")
}
