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

const ICLOUD_MIRROR_KEEP: usize = 5;

/// Returns the iCloud Drive Cadence/Backups path if iCloud Drive is available.
pub fn icloud_backup_root(home: &str) -> Option<std::path::PathBuf> {
    let cloud_docs = std::path::PathBuf::from(format!(
        "{}/Library/Mobile Documents/com~apple~CloudDocs",
        home
    ));
    if cloud_docs.exists() {
        Some(cloud_docs.join("Cadence/Backups"))
    } else {
        None
    }
}

/// Mirror a local backup directory into iCloud Drive.
/// Returns the iCloud destination path on success.
/// Non-fatal by design — caller must not propagate as a local backup failure.
pub fn mirror_to_icloud(local_path: &str, home: &str) -> Result<String, String> {
    let icloud_root = icloud_backup_root(home)
        .ok_or_else(|| "iCloud Drive not available".to_string())?;

    let local = std::path::Path::new(local_path);
    let backup_name = local
        .file_name()
        .ok_or_else(|| format!("invalid backup path: {}", local_path))?;

    std::fs::create_dir_all(&icloud_root)
        .map_err(|e| format!("mkdir iCloud Backups: {}", e))?;

    let dest = icloud_root.join(backup_name);
    copy_dir_recursive(local, &dest)?;
    Ok(dest.to_string_lossy().to_string())
}

/// Prune old iCloud backups for a given prefix, keeping ICLOUD_MIRROR_KEEP most recent.
pub fn prune_icloud_backups(home: &str, prefix: &str) {
    if let Some(icloud_root) = icloud_backup_root(home) {
        if let Some(root_str) = icloud_root.to_str() {
            prune_backups(root_str, prefix, ICLOUD_MIRROR_KEEP);
        }
    }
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn icloud_backup_root_returns_none_for_missing_home() {
        let result = icloud_backup_root("/nonexistent/home/path");
        assert!(result.is_none());
    }

    #[test]
    fn mirror_to_icloud_errors_when_icloud_unavailable() {
        let result = mirror_to_icloud("/some/local/path", "/nonexistent/home/path");
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("iCloud Drive not available"));
    }

    #[test]
    fn mirror_to_icloud_copies_directory_contents() {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let tmp = std::env::temp_dir().join(format!("cadence_icloud_test_{}", nanos));

        // Simulate iCloud Drive being present
        let cloud_docs =
            tmp.join("Library/Mobile Documents/com~apple~CloudDocs");
        std::fs::create_dir_all(&cloud_docs).unwrap();

        // Create a local backup dir with a file inside
        let local_backup = tmp.join("local/serato-20260423-120000");
        std::fs::create_dir_all(&local_backup).unwrap();
        std::fs::write(local_backup.join("database V2"), b"test data").unwrap();

        let home = tmp.to_string_lossy().to_string();
        let local_str = local_backup.to_string_lossy().to_string();

        let result = mirror_to_icloud(&local_str, &home);
        assert!(result.is_ok(), "mirror failed: {:?}", result);

        let dest = std::path::PathBuf::from(result.unwrap());
        assert!(dest.join("database V2").exists());

        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn prune_icloud_backups_silent_when_no_icloud() {
        prune_icloud_backups("/nonexistent/home", "serato-");
    }

    /// Real iCloud roundtrip: mirrors a temp local dir into the actual iCloud path and cleans up.
    #[test]
    #[ignore]
    fn mirror_to_icloud_real_home_roundtrip() {
        let home = std::env::var("HOME").expect("HOME must be set");
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();

        // Create a temp local backup dir
        let local_backup = std::env::temp_dir()
            .join(format!("cadence_real_roundtrip_{}", nanos))
            .join(format!("serato-real-{}", nanos));
        std::fs::create_dir_all(&local_backup).unwrap();
        std::fs::write(local_backup.join("probe_file.txt"), b"roundtrip_ok").unwrap();

        let local_str = local_backup.to_string_lossy().to_string();
        let result = mirror_to_icloud(&local_str, &home);
        assert!(result.is_ok(), "real mirror failed: {:?}", result);

        let icloud_dest = std::path::PathBuf::from(result.unwrap());
        assert!(icloud_dest.exists(), "iCloud dest dir missing");
        assert!(
            icloud_dest.join("probe_file.txt").exists(),
            "probe file not found in iCloud dest"
        );

        // Cleanup: remove iCloud copy and temp local dir
        let _ = std::fs::remove_dir_all(&icloud_dest);
        let _ = std::fs::remove_dir_all(local_backup.parent().unwrap());
    }

    /// Real iCloud prune: creates 6 test dirs with a unique prefix, prunes to 5, verifies, cleans up.
    #[test]
    #[ignore]
    fn prune_icloud_backups_real_keeps_five() {
        let home = std::env::var("HOME").expect("HOME must be set");
        let icloud_root = icloud_backup_root(&home).expect("iCloud not available");
        std::fs::create_dir_all(&icloud_root).unwrap();

        let prefix = "zzz_cadence_prune_test_";
        // Create 6 dirs with sequential names (lexicographic sort determines age)
        for i in 1..=6u8 {
            let dir = icloud_root.join(format!("{}00{}", prefix, i));
            std::fs::create_dir_all(&dir).unwrap();
        }

        // Prune — should keep 5, removing the lexicographically smallest
        prune_backups(icloud_root.to_str().unwrap(), prefix, 5);

        let remaining: Vec<_> = std::fs::read_dir(&icloud_root)
            .unwrap()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().starts_with(prefix))
            .collect();
        assert_eq!(remaining.len(), 5, "expected 5 after prune, got {}", remaining.len());

        // Cleanup
        for e in remaining {
            let _ = std::fs::remove_dir_all(e.path());
        }
    }

    /// Real end-to-end: backup_rekordbox → mirror_to_icloud → confirm iCloud file exists.
    /// Mirrors exactly what create_manual_backup does for the rekordbox leg.
    #[test]
    #[ignore]
    fn create_backup_then_mirror_real_end_to_end() {
        let home = std::env::var("HOME").expect("HOME must be set");

        let rb_db = format!("{}/master.db", rb_dir(&home));
        if !std::path::Path::new(&rb_db).exists() {
            eprintln!("[skip] rekordbox master.db not found at {}; skipping", rb_db);
            return;
        }

        // Step 1: create the local backup (same call as create_manual_backup)
        let local_path = backup_rekordbox(&home).expect("backup_rekordbox failed");
        let local_dir = std::path::Path::new(&local_path);
        assert!(local_dir.exists(), "local backup dir not created");
        assert!(local_dir.join("master.db").exists(), "master.db missing from local backup");

        // Step 2: mirror to iCloud (same call as create_manual_backup)
        let icloud_path = mirror_to_icloud(&local_path, &home).expect("mirror_to_icloud failed");
        let icloud_dir = std::path::Path::new(&icloud_path);
        assert!(icloud_dir.exists(), "iCloud backup dir not created");
        assert!(icloud_dir.join("master.db").exists(), "master.db missing from iCloud backup");

        // Step 3: prune (same call as create_manual_backup)
        prune_icloud_backups(&home, "rekordbox-");

        eprintln!("[A2-verify] local: {}", local_path);
        eprintln!("[A2-verify] iCloud: {}", icloud_path);
        eprintln!("[A2-verify] PASS — full backup→mirror chain confirmed");
    }
}
