use tauri::{Manager, Emitter};
use std::collections::HashMap;

// ─────────────────────────────────────────────────────────────
//  TOP TRACKS
// ─────────────────────────────────────────────────────────────

#[derive(serde::Serialize, Clone)]
pub struct TopTrack {
    pub title:      String,
    pub artist:     String,
    pub bpm:        String,
    pub key:        String,
    pub play_count: u32,
    pub file_path:  String,
}

// Decode a Serato UTF-16-BE string value (strips leading/trailing nulls)
fn decode_utf16be(bytes: &[u8]) -> String {
    let words: Vec<u16> = bytes
        .chunks_exact(2)
        .map(|b| u16::from_be_bytes([b[0], b[1]]))
        .collect();
    String::from_utf16_lossy(&words)
        .trim_matches('\0')
        .to_string()
}

// ── Parse Serato "database V2" — returns map of file_path → TopTrack ──
fn parse_serato_main_db(path: &str) -> HashMap<String, TopTrack> {
    let data = match std::fs::read(path) {
        Ok(d) => d,
        Err(_) => return HashMap::new(),
    };

    let mut tracks: HashMap<String, TopTrack> = HashMap::new();
    let mut i = 0usize;

    while i + 8 <= data.len() {
        if &data[i..i+4] != b"otrk" {
            i += 1;
            continue;
        }
        let block_len = u32::from_be_bytes(data[i+4..i+8].try_into().unwrap_or([0;4])) as usize;
        let end = (i + 8 + block_len).min(data.len());
        let mut j = i + 8;

        let mut file   = String::new();
        let mut title  = String::new();
        let mut artist = String::new();
        let mut bpm    = String::new();
        let mut key    = String::new();

        while j + 8 <= end {
            let tag  = &data[j..j+4];
            let tlen = u32::from_be_bytes(data[j+4..j+8].try_into().unwrap_or([0;4])) as usize;
            let val  = &data[(j+8)..(j+8+tlen).min(data.len())];

            match tag {
                b"pfil" => {
                    // pfil is UTF-16-BE; main DB omits the leading slash
                    let mut fp = decode_utf16be(val);
                    if !fp.starts_with('/') {
                        fp.insert(0, '/');
                    }
                    file = fp;
                }
                b"tsng" => title  = decode_utf16be(val),
                b"tart" => artist = decode_utf16be(val),
                b"tbpm" => bpm    = decode_utf16be(val),
                b"tkey" => key    = decode_utf16be(val),
                _ => {}
            }
            j += 8 + tlen;
        }

        if !file.is_empty() {
            tracks.insert(file.clone(), TopTrack {
                title,
                artist,
                bpm,
                key,
                play_count: 0,
                file_path: file,
            });
        }
        i = end;
    }
    tracks
}

// ── Parse a single Serato session file, return file paths played ──
fn parse_serato_session(path: &str) -> Vec<String> {
    let data = match std::fs::read(path) {
        Ok(d) => d,
        Err(_) => return vec![],
    };

    let mut played = Vec::new();
    let mut i = 0usize;

    while i + 8 <= data.len() {
        let tag    = &data[i..i+4];
        let length = u32::from_be_bytes(data[i+4..i+8].try_into().unwrap_or([0;4])) as usize;
        let inner  = &data[(i+8)..(i+8+length).min(data.len())];

        if tag == b"oent" {
            let mut j = 0usize;
            while j + 8 <= inner.len() {
                let t2 = &inner[j..j+4];
                let l2 = u32::from_be_bytes(inner[j+4..j+8].try_into().unwrap_or([0;4])) as usize;
                if t2 == b"adat" {
                    let adat = &inner[(j+8)..(j+8+l2).min(inner.len())];
                    // Walk adat fields (4-byte field_id + 4-byte len)
                    let mut k = 0usize;
                    while k + 8 <= adat.len() {
                        let fid  = u32::from_be_bytes(adat[k..k+4].try_into().unwrap_or([0;4]));
                        let flen = u32::from_be_bytes(adat[k+4..k+8].try_into().unwrap_or([0;4])) as usize;
                        let fval = &adat[(k+8)..(k+8+flen).min(adat.len())];
                        if fid == 0x02 {
                            // File path stored as UTF-16-BE in sessions
                            let fp = decode_utf16be(fval);
                            if !fp.is_empty() {
                                played.push(fp);
                            }
                            break; // file path is all we need per track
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

// ── Count plays across all session files ──
fn count_serato_plays(sessions_dir: &str) -> HashMap<String, u32> {
    let mut counts: HashMap<String, u32> = HashMap::new();

    let read_dir = match std::fs::read_dir(sessions_dir) {
        Ok(d) => d,
        Err(_) => return counts,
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

// ── Public Tauri command ──
#[tauri::command]
fn get_top_tracks(source: String, limit: usize) -> Vec<TopTrack> {
    let home = std::env::var("HOME").unwrap_or_default();
    let limit = if limit == 0 { 10 } else { limit };

    match source.as_str() {
        "serato" => {
            let db_path       = format!("{}/Music/_Serato_/database V2", home);
            let sessions_dir  = format!("{}/Music/_Serato_/History/Sessions", home);

            let mut track_map  = parse_serato_main_db(&db_path);
            let play_counts    = count_serato_plays(&sessions_dir);

            // Inject play counts into track metadata
            for (fp, count) in &play_counts {
                if let Some(t) = track_map.get_mut(fp) {
                    t.play_count = *count;
                }
            }

            // Sort by play count descending, take top N
            let mut sorted: Vec<TopTrack> = track_map
                .into_values()
                .filter(|t| t.play_count > 0)
                .collect();
            sorted.sort_by(|a, b| b.play_count.cmp(&a.play_count));
            sorted.truncate(limit);
            sorted
        }
        "rekordbox" => {
            // rekordbox master.db uses SQLCipher encryption (since v6).
            // Until we add decryption support, fall back to recently-analysed
            // tracks from networkAnalyze6.db ordered by Modified timestamp.
            let db_path = format!("{}/Library/Pioneer/rekordbox/networkAnalyze6.db", home);
            let conn = match rusqlite::Connection::open_with_flags(
                &db_path,
                rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
            ) {
                Ok(c) => c,
                Err(_) => return vec![],
            };

            // Derive title/artist from the file path itself (best available without decryption)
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
                                title:      filename,
                                artist:     String::new(),
                                bpm:        String::new(),
                                key:        String::new(),
                                play_count: (limit - i) as u32, // use recency as proxy
                                file_path:  fp,
                            }
                        })
                        .collect()
                })
                .unwrap_or_default()
        }
        _ => vec![],
    }
}

#[derive(serde::Serialize)]
struct DetectedLibrary {
    #[serde(rename = "type")]
    kind:        String,
    path:        String,
    #[serde(rename = "trackCount")]
    track_count: usize,
}

fn count_rekordbox_tracks(rb_dir: &str) -> usize {
    let db_path = format!("{}/networkAnalyze6.db", rb_dir);
    rusqlite::Connection::open_with_flags(
        &db_path,
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
    )
    .and_then(|conn| {
        conn.query_row("SELECT COUNT(*) FROM manage_tbl", [], |row| row.get::<_, usize>(0))
    })
    .unwrap_or(0)
}

fn count_serato_tracks(db_path: &str) -> usize {
    std::fs::read(db_path)
        .map(|bytes| bytes.windows(4).filter(|w| *w == b"otrk").count())
        .unwrap_or(0)
}

#[tauri::command]
fn detect_libraries() -> Vec<DetectedLibrary> {
    let home = std::env::var("HOME").unwrap_or_default();
    let mut results = Vec::new();
    let rb_dir = format!("{}/Library/Pioneer/rekordbox", home);
    let rb_db  = format!("{}/master.db", rb_dir);
    if std::path::Path::new(&rb_db).exists() {
        results.push(DetectedLibrary {
            kind: "rekordbox".into(), path: rb_db,
            track_count: count_rekordbox_tracks(&rb_dir),
        });
    }
    let serato_path = format!("{}/Music/_Serato_/database V2", home);
    if std::path::Path::new(&serato_path).exists() {
        results.push(DetectedLibrary {
            kind: "serato".into(),
            track_count: count_serato_tracks(&serato_path),
            path: serato_path,
        });
    }
    results
}

#[tauri::command]
fn start_window_drag(window: tauri::Window) {
    let _ = window.start_dragging();
}

#[tauri::command]
fn pick_library_file(_window: tauri::Window) -> Option<String> { None }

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

/// Play a completion sound using macOS afplay (non-blocking).
#[tauri::command]
fn play_completion_sound() {
    let path = "/Users/nadim/Splice/sounds/packs/Smart U.I./Smart_UI/One_Shots/User_Interface/Button/ESM_One_Shot_FX_Interface_Button_Clean_03_Short_Confirmed_Menu_Pressed_Cm.wav";
    #[cfg(target_os = "macos")]
    {
        let _ = std::process::Command::new("afplay")
            .arg(path)
            .spawn();
    }
    #[cfg(not(target_os = "macos"))]
    let _ = path;
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            start_window_drag,
            toggle_maximize,
            do_maximize,
            detect_libraries,
            pick_library_file,
            play_completion_sound,
            get_top_tracks,
        ])
        // ── Native menu bar (macOS) ────────────────────────────
        .menu(|app| {
            use tauri::menu::{
                Menu, Submenu, MenuItem, PredefinedMenuItem, AboutMetadata,
            };
            let app_menu = Submenu::with_items(app, "Cadence", true, &[
                &PredefinedMenuItem::about(app, None, Some(AboutMetadata::default()))?,
                &PredefinedMenuItem::separator(app)?,
                &PredefinedMenuItem::services(app, None)?,
                &PredefinedMenuItem::separator(app)?,
                &PredefinedMenuItem::hide(app, None)?,
                &PredefinedMenuItem::hide_others(app, None)?,
                &PredefinedMenuItem::show_all(app, None)?,
                &PredefinedMenuItem::separator(app)?,
                &PredefinedMenuItem::quit(app, None)?,
            ])?;
            let edit_menu = Submenu::with_items(app, "Edit", true, &[
                &PredefinedMenuItem::undo(app, None)?,
                &PredefinedMenuItem::redo(app, None)?,
                &PredefinedMenuItem::separator(app)?,
                &PredefinedMenuItem::cut(app, None)?,
                &PredefinedMenuItem::copy(app, None)?,
                &PredefinedMenuItem::paste(app, None)?,
                &PredefinedMenuItem::select_all(app, None)?,
            ])?;
            let view_menu = Submenu::with_items(app, "View", true, &[
                &PredefinedMenuItem::fullscreen(app, None)?,
            ])?;
            let window_menu = Submenu::with_items(app, "Window", true, &[
                &PredefinedMenuItem::minimize(app, None)?,
                &PredefinedMenuItem::maximize(app, None)?,
                &PredefinedMenuItem::separator(app)?,
                &PredefinedMenuItem::close_window(app, None)?,
            ])?;
            let help_item = MenuItem::with_id(app, "help-open", "Cadence Help", true, Some("F1"))?;
            let help_menu = Submenu::with_items(app, "Help", true, &[&help_item])?;
            Menu::with_items(app, &[&app_menu, &edit_menu, &view_menu, &window_menu, &help_menu])
        })
        .on_menu_event(|app, event| {
            if event.id() == "help-open" {
                let _ = app.emit("open-help", ());
            }
        })
        .setup(|app| {
            let window = app.get_webview_window("main").unwrap();

            if let Some(monitor) = window.primary_monitor().ok().flatten() {
                let screen = monitor.size();
                let scale  = monitor.scale_factor();
                let lw = (screen.width  as f64 / scale * 0.70).round() as u32;
                let lh = (screen.height as f64 / scale * 0.70).round() as u32;
                let _ = window.set_size(tauri::LogicalSize::new(lw.max(900), lh.max(580)));
                let _ = window.center();
            }

            #[cfg(target_os = "macos")]
            {
                use window_vibrancy::{apply_vibrancy, NSVisualEffectMaterial};
                use cocoa::appkit::{NSWindow, NSWindowCollectionBehavior};
                use cocoa::base::id;
                use objc::runtime::YES;
                apply_vibrancy(&window, NSVisualEffectMaterial::HudWindow, None, None)
                    .unwrap_or_else(|_| eprintln!("Vibrancy not supported"));
                unsafe {
                    let ns_window = window.ns_window().unwrap() as id;
                    ns_window.setTitlebarAppearsTransparent_(YES);
                    ns_window.setCollectionBehavior_(
                        NSWindowCollectionBehavior::NSWindowCollectionBehaviorFullScreenPrimary,
                    );
                }
            }

            // ── Tray icon ──────────────────────────────────────
            let tray_image = tauri::image::Image::from_bytes(
                include_bytes!("../icons/tray.png")
            ).unwrap_or_else(|_| tauri::image::Image::from_bytes(
                include_bytes!("../icons/32x32.png")
            ).expect("fallback icon"));

            let _tray = tauri::tray::TrayIconBuilder::new()
                .icon(tray_image)
                .icon_as_template(true)
                .tooltip("Cadence")
                .on_tray_icon_event(|tray, event| {
                    if let tauri::tray::TrayIconEvent::Click {
                        button: tauri::tray::MouseButton::Left,
                        button_state: tauri::tray::MouseButtonState::Up, ..
                    } = event {
                        let app = tray.app_handle();
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                        let _ = app.emit("tray-panel-toggle", ());
                    }
                })
                .build(app)?;

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
