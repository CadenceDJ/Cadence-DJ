//! Backup management commands — extracted from lib.rs for decomposition.
//!
//! Contains backup listing, inspection, deletion, and restore logic.
//! Tauri command registration and entitlement checks remain in lib.rs.

use super::config::{rb_dir, serato_dir};
use super::backup::{copy_dir_recursive, dir_size};

// ── Types ───────────────────────────────────────────────────────

#[derive(serde::Serialize)]
pub struct BackupEntry {
    pub id: String,
    pub path: String,
    pub kind: String,
    pub date: String,
    pub label: String,
    pub size_bytes: u64,
    pub detail: Option<String>,
}

// ── List ────────────────────────────────────────────────────────

pub fn list_backups_inner() -> Vec<BackupEntry> {
    let home = std::env::var("HOME").unwrap_or_default();
    let backup_dir = format!("{}/Music/Cadence/Backups", home);
    let dir = std::path::Path::new(&backup_dir);
    if !dir.exists() { return vec![]; }

    let mut entries: Vec<BackupEntry> = Vec::new();
    let items = match std::fs::read_dir(dir) {
        Ok(r) => r,
        Err(_) => return vec![],
    };

    let parse_ts = |s: &str| -> String {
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

    for entry in items.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let path = entry.path();
        let full_path = path.to_string_lossy().to_string();

        if path.is_dir() {
            if name.starts_with("serato-") {
                let ts_part = name.strip_prefix("serato-").unwrap_or(&name);
                entries.push(BackupEntry {
                    id: name.clone(), path: full_path, kind: "serato".into(),
                    date: parse_ts(ts_part), label: "Serato Library Backup".into(),
                    size_bytes: dir_size(&path), detail: None,
                });
            } else if name.starts_with("rekordbox-") {
                let ts_part = name.strip_prefix("rekordbox-").unwrap_or(&name);
                entries.push(BackupEntry {
                    id: name.clone(), path: full_path, kind: "rekordbox".into(),
                    date: parse_ts(ts_part), label: "rekordbox Library Backup".into(),
                    size_bytes: dir_size(&path), detail: None,
                });
            }
        } else if name.starts_with("cadence-backup-") && name.ends_with(".json") {
            let ts_part = name.strip_prefix("cadence-backup-")
                .and_then(|s| s.strip_suffix(".json")).unwrap_or(&name);
            let detail = std::fs::read_to_string(&path).ok()
                .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
                .and_then(|v| {
                    let ctx = v.get("context").and_then(|c| c.as_str()).unwrap_or("unknown");
                    let count = v.get("affected_tracks").and_then(|a| a.as_array()).map(|a| a.len()).unwrap_or(0);
                    Some(format!("{} — {} track{}", ctx.replace('_', " "), count, if count != 1 { "s" } else { "" }))
                });
            let label = detail.clone().unwrap_or_else(|| "Cadence Snapshot".into());
            entries.push(BackupEntry {
                id: name.clone(), path: full_path, kind: "snapshot".into(),
                date: parse_ts(ts_part), label,
                size_bytes: entry.metadata().map(|m| m.len()).unwrap_or(0), detail,
            });
        }
    }

    entries.sort_by(|a, b| b.date.cmp(&a.date));
    entries
}

// ── Inspect ─────────────────────────────────────────────────────

pub fn get_backup_log_inner(path: &str) -> Result<String, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let expected_prefix = format!("{}/Music/Cadence/Backups", home);
    let p = std::path::Path::new(path);
    let canonical = p.canonicalize().map_err(|e| format!("Cannot resolve path: {}", e))?;
    let canonical_prefix = std::path::Path::new(&expected_prefix)
        .canonicalize().map_err(|e| format!("Cannot resolve Backups directory: {}", e))?;
    if !canonical.starts_with(&canonical_prefix) {
        return Err("Cannot read files outside Backups directory".into());
    }
    std::fs::read_to_string(&canonical).map_err(|e| format!("Read backup log: {}", e))
}

// ── Delete ──────────────────────────────────────────────────────

pub fn delete_backup_inner(path: &str) -> Result<(), String> {
    let p = std::path::Path::new(path);
    if !p.exists() { return Err("Backup not found".into()); }
    let home = std::env::var("HOME").unwrap_or_default();
    let expected_prefix = format!("{}/Music/Cadence/Backups", home);
    let canonical = p.canonicalize().map_err(|e| format!("Cannot resolve path: {}", e))?;
    let canonical_prefix = std::path::Path::new(&expected_prefix)
        .canonicalize().map_err(|e| format!("Cannot resolve Backups directory: {}", e))?;
    if !canonical.starts_with(&canonical_prefix) {
        return Err("Cannot delete files outside Backups directory".into());
    }
    if p.is_dir() {
        std::fs::remove_dir_all(p).map_err(|e| format!("Delete backup: {}", e))
    } else {
        std::fs::remove_file(p).map_err(|e| format!("Delete backup: {}", e))
    }
}

// ── Restore Serato ──────────────────────────────────────────────

pub fn restore_serato_backup_inner(backup_dir: &str) -> Result<serde_json::Value, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let serato_root = serato_dir(&home);
    let backup_path = std::path::Path::new(backup_dir);
    if !backup_path.exists() {
        return Err(format!("Backup dir not found: {}", backup_dir));
    }
    let expected_prefix = format!("{}/Music/Cadence/Backups", home);
    let canonical = backup_path.canonicalize().map_err(|e| format!("Cannot resolve path: {}", e))?;
    let canonical_prefix = std::path::Path::new(&expected_prefix)
        .canonicalize().map_err(|e| format!("Cannot resolve Backups directory: {}", e))?;
    if !canonical.starts_with(&canonical_prefix) {
        return Err("Cannot restore from outside Backups directory".into());
    }
    let mut restored: Vec<String> = vec![];
    let mut errors: Vec<String> = vec![];

    let db_bak = backup_path.join("database V2");
    if db_bak.exists() {
        let dst = format!("{}/database V2", serato_root);
        match std::fs::copy(&db_bak, &dst) {
            Ok(_) => restored.push("database V2".to_string()),
            Err(e) => errors.push(format!("database V2: {}", e)),
        }
    }
    let no_bak = backup_path.join("neworder.pref");
    if no_bak.exists() {
        let dst = format!("{}/neworder.pref", serato_root);
        match std::fs::copy(&no_bak, &dst) {
            Ok(_) => restored.push("neworder.pref".to_string()),
            Err(e) => errors.push(format!("neworder.pref: {}", e)),
        }
    }
    let sc_bak = backup_path.join("Subcrates");
    if sc_bak.exists() {
        let sc_dst = format!("{}/Subcrates", serato_root);
        match copy_dir_recursive(&sc_bak, std::path::Path::new(&sc_dst)) {
            Ok(_) => restored.push("Subcrates".to_string()),
            Err(e) => errors.push(format!("Subcrates: {}", e)),
        }
    }
    Ok(serde_json::json!({ "restored": restored, "errors": errors }))
}

// ── Restore Rekordbox ───────────────────────────────────────────

pub fn restore_rekordbox_backup_inner(backup_dir: &str) -> Result<serde_json::Value, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let rb_root = rb_dir(&home);
    let backup_path = std::path::Path::new(backup_dir);
    if !backup_path.exists() {
        return Err(format!("Backup dir not found: {}", backup_dir));
    }
    let expected_prefix = format!("{}/Music/Cadence/Backups", home);
    let canonical = backup_path.canonicalize().map_err(|e| format!("Cannot resolve path: {}", e))?;
    let canonical_prefix = std::path::Path::new(&expected_prefix)
        .canonicalize().map_err(|e| format!("Cannot resolve Backups directory: {}", e))?;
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

    crate::clear_rb_cache();
    Ok(serde_json::json!({ "restored": restored, "errors": errors }))
}
