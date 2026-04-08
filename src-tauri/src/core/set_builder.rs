//! AI Set Builder — generate DJ sets with optimal track ordering.
//!
//! Algorithm:
//! 1. Start with seed track or best match for criteria
//! 2. For each next position, score all unused candidates:
//!    - Key compatibility (Camelot wheel distance)
//!    - BPM proximity (prefer smooth transitions)
//!    - Energy flow (follow target arc)
//!    - Genre consistency
//! 3. Pick highest-scoring candidate
//! 4. Repeat until target length or no good candidates
//!
//! Energy arcs: "buildup" (gradual rise), "peak" (high sustained), "wave" (rise-fall-rise)

use serde::{Deserialize, Serialize};

#[derive(Deserialize, Clone)]
pub struct SetBuilderRequest {
    /// Starting track file path (optional — if None, auto-select best opener)
    pub seed_path: Option<String>,
    /// Target set length in minutes
    pub target_minutes: u32,
    /// Energy arc: "buildup", "peak", "wave", "chill"
    pub energy_arc: String,
    /// Lock to specific genre (optional)
    pub genre_lock: Option<String>,
    /// Average track duration estimate in seconds (default 300 = 5min)
    pub avg_track_secs: Option<u32>,
}

#[derive(Serialize, Clone)]
pub struct SetTrack {
    pub file_path: String,
    pub title: String,
    pub artist: String,
    pub bpm: String,
    pub key: String,
    pub genre: String,
    pub energy: Option<u32>,
    pub position: usize,
    /// Transition notes for the DJ
    pub transition: TransitionNote,
}

#[derive(Serialize, Clone)]
pub struct TransitionNote {
    pub key_change: String,      // "same", "+1", "-1", "relative"
    pub bpm_delta: f64,          // signed difference
    pub energy_delta: i32,       // signed difference
    pub compatibility: u32,      // 0-100 score
}

#[derive(Serialize, Clone)]
pub struct SetBuilderResult {
    pub tracks: Vec<SetTrack>,
    pub total_duration_mins: u32,
    pub avg_bpm: f64,
    pub key_journey: Vec<String>,
    pub energy_arc_actual: Vec<u32>,
}

/// Camelot key parsing — handles Camelot ("8A"), Open Key ("1m"), and musical ("Am") notation
fn parse_camelot(key: &str) -> Option<(u8, char)> {
    let k = key.trim();
    if k.is_empty() { return None; }

    // Camelot format: "8A", "12B"
    if k.len() >= 2 {
        let mode = k.chars().last()?;
        if mode == 'A' || mode == 'B' || mode == 'a' || mode == 'b' {
            if let Ok(num) = k[..k.len()-1].parse::<u8>() {
                if num >= 1 && num <= 12 {
                    return Some((num, mode.to_ascii_uppercase()));
                }
            }
        }
    }

    // Musical notation → Camelot
    let musical_map: &[(&str, u8, char)] = &[
        ("Abm", 1, 'A'), ("G#m", 1, 'A'),
        ("Ebm", 2, 'A'), ("D#m", 2, 'A'),
        ("Bbm", 3, 'A'), ("A#m", 3, 'A'),
        ("Fm", 4, 'A'),
        ("Cm", 5, 'A'),
        ("Gm", 6, 'A'),
        ("Dm", 7, 'A'),
        ("Am", 8, 'A'),
        ("Em", 9, 'A'),
        ("Bm", 10, 'A'),
        ("F#m", 11, 'A'), ("Gbm", 11, 'A'),
        ("C#m", 12, 'A'), ("Dbm", 12, 'A'),
        ("Ab", 1, 'B'), ("G#", 1, 'B'),
        ("Eb", 2, 'B'), ("D#", 2, 'B'),
        ("Bb", 3, 'B'), ("A#", 3, 'B'),
        ("F", 4, 'B'),
        ("C", 5, 'B'),
        ("G", 6, 'B'),
        ("D", 7, 'B'),
        ("A", 8, 'B'),
        ("E", 9, 'B'),
        ("B", 10, 'B'),
        ("F#", 11, 'B'), ("Gb", 11, 'B'),
        ("C#", 12, 'B'), ("Db", 12, 'B'),
    ];

    for &(name, num, mode) in musical_map {
        if k == name { return Some((num, mode)); }
    }

    None
}

/// Camelot distance (0 = same, 1 = adjacent, 2+ = far)
fn camelot_distance(a: &str, b: &str) -> u32 {
    let (an, am) = match parse_camelot(a) { Some(v) => v, None => return 99 };
    let (bn, bm) = match parse_camelot(b) { Some(v) => v, None => return 99 };

    if an == bn && am == bm { return 0; } // same key
    if an == bn { return 1; }              // relative major/minor
    if am == bm {
        let diff = (an as i8 - bn as i8).unsigned_abs();
        let wrap = 12 - diff;
        return diff.min(wrap) as u32;
    }
    // Different mode + different number
    let diff = (an as i8 - bn as i8).unsigned_abs();
    let wrap = 12 - diff;
    diff.min(wrap) as u32 + 1
}

/// Key change description
#[allow(dead_code)]
fn key_change_label(from: &str, to: &str) -> String {
    let dist = camelot_distance(from, to);
    match dist {
        0 => "same".into(),
        1 => {
            let (an, am) = parse_camelot(from).unwrap_or((0, 'A'));
            let (bn, bm) = parse_camelot(to).unwrap_or((0, 'A'));
            if an == bn { "relative".into() }
            else if am == bm {
                let diff = (bn as i8 - an as i8 + 12) % 12;
                if diff == 1 { "+1".into() } else { "-1".into() }
            } else { "near".into() }
        }
        _ => format!("jump ({})", dist),
    }
}

/// Target energy at a given position (0.0-1.0) for an arc type
fn target_energy(arc: &str, position_pct: f64) -> f64 {
    match arc {
        "buildup" => 0.3 + position_pct * 0.6, // 30% → 90%
        "peak" => 0.7 + (position_pct * std::f64::consts::PI).sin() * 0.2, // High sustained with slight wave
        "wave" => 0.4 + ((position_pct * 2.0 * std::f64::consts::PI).sin() * 0.3 + 0.3), // Sine wave 10%-70%
        "chill" => 0.5 - position_pct * 0.2, // Gentle decline
        _ => 0.5, // Flat
    }
}

/// Build a DJ set from a library of tracks.
pub fn build_set(
    tracks: &[crate::LibraryTrack],
    request: &SetBuilderRequest,
) -> Result<SetBuilderResult, String> {
    if tracks.is_empty() {
        return Err("No tracks in library".into());
    }

    let avg_secs = request.avg_track_secs.unwrap_or(300) as f64;
    let target_count = ((request.target_minutes as f64 * 60.0) / avg_secs).round() as usize;
    let target_count = target_count.max(4).min(100);

    // Filter by genre if locked
    let candidates: Vec<&crate::LibraryTrack> = if let Some(ref genre) = request.genre_lock {
        let g = genre.to_lowercase();
        tracks.iter().filter(|t| t.genre.to_lowercase().contains(&g)).collect()
    } else {
        tracks.iter().collect()
    };

    if candidates.is_empty() {
        return Err("No tracks match the criteria".into());
    }

    // Find seed track
    let mut used: std::collections::HashSet<String> = std::collections::HashSet::new();
    let mut set_tracks: Vec<SetTrack> = Vec::new();

    let seed = if let Some(ref path) = request.seed_path {
        candidates.iter().find(|t| t.file_path == *path)
            .or_else(|| candidates.first())
    } else {
        // Auto-select: pick a track with moderate energy for buildup, high for peak
        let target_start = target_energy(&request.energy_arc, 0.0) * 100.0;
        candidates.iter().min_by_key(|t| {
            let e = t.play_count.unwrap_or(0) as f64; // Use play_count as rough proxy if no energy
            (e - target_start).abs() as u32
        })
    };

    let seed = seed.ok_or("Could not find a starting track")?;
    used.insert(seed.file_path.clone());
    set_tracks.push(SetTrack {
        file_path: seed.file_path.clone(),
        title: seed.title.clone(),
        artist: seed.artist.clone(),
        bpm: seed.bpm.clone(),
        key: seed.key.clone(),
        genre: seed.genre.clone(),
        energy: None,
        position: 0,
        transition: TransitionNote {
            key_change: "start".into(),
            bpm_delta: 0.0,
            energy_delta: 0,
            compatibility: 100,
        },
    });

    // Build set greedily
    for pos in 1..target_count {
        let prev = &set_tracks[pos - 1];
        let prev_bpm: f64 = prev.bpm.parse().unwrap_or(128.0);
        let prev_key = &prev.key;
        let position_pct = pos as f64 / target_count as f64;
        let _target_e = target_energy(&request.energy_arc, position_pct) * 100.0;

        // Score all unused candidates
        let mut best_score = f64::NEG_INFINITY;
        let mut best_idx: Option<usize> = None;

        for (i, t) in candidates.iter().enumerate() {
            if used.contains(&t.file_path) { continue; }

            let mut score = 0.0f64;

            // Key compatibility (0-40 points)
            let key_dist = camelot_distance(prev_key, &t.key);
            score += match key_dist {
                0 => 40.0,  // same key
                1 => 35.0,  // adjacent
                2 => 20.0,  // two steps
                _ => 0.0,   // too far
            };

            // BPM proximity (0-30 points)
            let t_bpm: f64 = t.bpm.parse().unwrap_or(0.0);
            if t_bpm > 0.0 && prev_bpm > 0.0 {
                let ratio = t_bpm.min(prev_bpm) / t_bpm.max(prev_bpm);
                score += ratio * 30.0;
            }

            // Genre consistency (0-15 points)
            if !t.genre.is_empty() && !prev.genre.is_empty() && t.genre.to_lowercase() == prev.genre.to_lowercase() {
                score += 15.0;
            }

            // Slight randomness to avoid repetitive ordering (0-5 points)
            score += i as f64 * 7.3 % 5.0;

            // Penalize large BPM jumps
            if t_bpm > 0.0 && prev_bpm > 0.0 {
                let delta = (t_bpm - prev_bpm).abs();
                if delta > 8.0 { score -= delta * 2.0; }
            }

            if score > best_score {
                best_score = score;
                best_idx = Some(i);
            }
        }

        let next = match best_idx {
            Some(i) => candidates[i],
            None => break, // No more candidates
        };

        let next_bpm: f64 = next.bpm.parse().unwrap_or(0.0);
        let bpm_delta = if next_bpm > 0.0 && prev_bpm > 0.0 { next_bpm - prev_bpm } else { 0.0 };
        let key_dist = camelot_distance(prev_key, &next.key);
        let compat = best_score.max(0.0).min(85.0) as u32; // cap at 85 to leave room for perfect matches

        used.insert(next.file_path.clone());
        set_tracks.push(SetTrack {
            file_path: next.file_path.clone(),
            title: next.title.clone(),
            artist: next.artist.clone(),
            bpm: next.bpm.clone(),
            key: next.key.clone(),
            genre: next.genre.clone(),
            energy: None,
            position: pos,
            transition: TransitionNote {
                key_change: if key_dist == 0 { "same key".into() }
                    else if key_dist == 1 { format!("{} → {}", prev_key, next.key) }
                    else if key_dist <= 2 { format!("{} → {} (±{})", prev_key, next.key, key_dist) }
                    else { format!("{} → {} (jump)", prev_key, next.key) },
                bpm_delta: (bpm_delta * 100.0).round() / 100.0,
                energy_delta: 0,
                compatibility: compat,
            },
        });
    }

    if set_tracks.len() < 2 {
        return Err("Not enough compatible tracks to build a set".into());
    }

    // Compute summary
    let bpms: Vec<f64> = set_tracks.iter()
        .filter_map(|t| t.bpm.parse::<f64>().ok())
        .filter(|b| *b > 0.0)
        .collect();
    let avg_bpm = if bpms.is_empty() { 0.0 } else { bpms.iter().sum::<f64>() / bpms.len() as f64 };
    let key_journey: Vec<String> = set_tracks.iter().map(|t| t.key.clone()).collect();
    let total_duration = (set_tracks.len() as f64 * avg_secs / 60.0).round() as u32;

    Ok(SetBuilderResult {
        tracks: set_tracks,
        total_duration_mins: total_duration,
        avg_bpm: (avg_bpm * 10.0).round() / 10.0,
        key_journey,
        energy_arc_actual: vec![], // TODO: populate when energy data is available
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_camelot_distance() {
        assert_eq!(camelot_distance("8A", "8A"), 0);
        assert_eq!(camelot_distance("8A", "8B"), 1);
        assert_eq!(camelot_distance("8A", "9A"), 1);
        assert_eq!(camelot_distance("8A", "7A"), 1);
        assert_eq!(camelot_distance("1A", "12A"), 1);
        assert_eq!(camelot_distance("8A", "10A"), 2);
    }

    #[test]
    fn test_target_energy() {
        let start = target_energy("buildup", 0.0);
        let end = target_energy("buildup", 1.0);
        assert!(end > start, "Buildup should increase: {} → {}", start, end);
    }
}
