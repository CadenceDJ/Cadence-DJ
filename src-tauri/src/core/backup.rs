//! Backup system — create, prune, and manage library backups.
//!
//! Creates timestamped backups of Serato, rekordbox, and Cadence data
//! before any destructive operations. Pure helper functions with no Tauri state.

use super::config::{rb_dir, serato_dir};
use super::utils::timestamp_slug;

/// Recursively copy a directory, skipping symlinks.
pub fn copy_dir_recursive(src: &std::path::Path, dst: &std::path::Path) -> Result<(), String> {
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
        if ft.is_symlink() {
            continue;
        }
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

/// Prune old timestamped backups, keeping the `keep` most recent.
pub fn prune_backups(backup_root: &str, prefix: &str, keep: usize) {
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
    matches.sort_by(|a, b| b.0.cmp(&a.0));
    for (_name, path) in matches.into_iter().skip(keep) {
        if path.is_dir() {
            let _ = std::fs::remove_dir_all(&path);
        } else {
            let _ = std::fs::remove_file(&path);
        }
    }
}

/// Calculate total size of a directory tree in bytes.
pub fn dir_size(path: &std::path::Path) -> u64 {
    walkdir::WalkDir::new(path)
        .into_iter()
        .filter_map(|e| e.ok())
        .filter(|e| e.file_type().is_file())
        .map(|e| e.metadata().map(|m| m.len()).unwrap_or(0))
        .sum()
}

/// Back up Serato files into ~/Music/Cadence/Backups/serato-<ts>/
pub fn backup_serato(home: &str) -> Result<String, String> {
    let ts = timestamp_slug();
    let backup_root = format!("{}/Music/Cadence/Backups", home);
    let backup_dir = format!("{}/serato-{}", backup_root, ts);
    std::fs::create_dir_all(&backup_dir).map_err(|e| format!("mkdir: {}", e))?;

    let serato_root = serato_dir(home);
    let db_src = format!("{}/database V2", serato_root);
    if std::path::Path::new(&db_src).exists() {
        std::fs::copy(&db_src, format!("{}/database V2", backup_dir))
            .map_err(|e| format!("copy database V2: {}", e))?;
    }
    let no_src = format!("{}/neworder.pref", serato_root);
    if std::path::Path::new(&no_src).exists() {
        std::fs::copy(&no_src, format!("{}/neworder.pref", backup_dir))
            .map_err(|e| format!("copy neworder.pref: {}", e))?;
    }
    let sc_src = format!("{}/Subcrates", serato_root);
    if std::path::Path::new(&sc_src).exists() {
        copy_dir_recursive(
            std::path::Path::new(&sc_src),
            std::path::Path::new(&format!("{}/Subcrates", backup_dir)),
        )?;
    }
    prune_backups(&backup_root, "serato-", 10);
    Ok(backup_dir)
}

/// Back up Rekordbox files into ~/Music/Cadence/Backups/rekordbox-<ts>/
pub fn backup_rekordbox(home: &str) -> Result<String, String> {
    let ts = timestamp_slug();
    let backup_root = format!("{}/Music/Cadence/Backups", home);
    let backup_dir = format!("{}/rekordbox-{}", backup_root, ts);
    std::fs::create_dir_all(&backup_dir).map_err(|e| format!("mkdir: {}", e))?;

    let rb_root = rb_dir(home);
    for fname in &["master.db", "networkAnalyze6.db"] {
        let src = format!("{}/{}", rb_root, fname);
        if std::path::Path::new(&src).exists() {
            std::fs::copy(&src, format!("{}/{}", backup_dir, fname))
                .map_err(|e| format!("copy {}: {}", fname, e))?;
        }
    }
    prune_backups(&backup_root, "rekordbox-", 10);
    Ok(backup_dir)
}

/// Write a Cadence state snapshot JSON.
pub fn backup_cadence_snapshot(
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
        "serato_db": format!("{}/database V2", serato_dir(home)),
        "rekordbox_db": format!("{}/master.db", rb_dir(home)),
        "rekordbox_analyze": format!("{}/networkAnalyze6.db", rb_dir(home)),
    });
    std::fs::write(
        &snapshot_path,
        serde_json::to_string_pretty(&snapshot).unwrap_or_default(),
    )
    .map_err(|e| format!("write snapshot: {}", e))?;
    prune_backups(&backup_dir, "cadence-backup-", 10);
    Ok(snapshot_path)
}
