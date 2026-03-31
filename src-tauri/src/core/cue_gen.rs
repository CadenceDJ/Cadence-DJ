//! Smart cue point generation via structural analysis.
//!
//! Detects: Intro, Drop 1, Breakdown 1, Drop 2, Outro
//! Uses energy envelope segmentation + transient detection.

/// Generated cue point.
#[derive(serde::Serialize, Clone, Debug)]
pub struct GeneratedCue {
    /// Cue name (e.g., "Intro", "Drop 1", "Breakdown", "Drop 2", "Outro")
    pub name: String,
    /// Time position in milliseconds
    pub time_ms: u64,
    /// Color hex (matches rekordbox color scheme)
    pub color: String,
    /// Confidence 0.0-1.0
    pub confidence: f64,
}

/// Result of structural analysis.
#[derive(serde::Serialize, Clone, Debug)]
pub struct CueGenResult {
    pub cues: Vec<GeneratedCue>,
    /// Detected BPM used for segment sizing
    pub bpm: f64,
}

/// Generate structural cue points from audio.
pub fn generate_cues(samples: &[f32], sample_rate: u32, bpm_hint: Option<f64>) -> Result<CueGenResult, String> {
    if samples.is_empty() {
        return Err("No audio data".into());
    }

    let sr = sample_rate as f64;
    let duration_secs = samples.len() as f64 / sr;

    if duration_secs < 30.0 {
        return Err("Track too short for structural analysis (need 30s+)".into());
    }

    // Get BPM (from hint or detect)
    let bpm = match bpm_hint {
        Some(b) if b > 60.0 && b < 200.0 => b,
        _ => super::bpm::detect_bpm(samples, sample_rate)
            .map(|r| r.bpm)
            .unwrap_or(128.0),
    };

    // Segment size: 8 beats (2 bars of 4/4)
    let beats_per_sec = bpm / 60.0;
    let segment_secs = 8.0 / beats_per_sec; // 8 beats in seconds
    let segment_samples = (segment_secs * sr) as usize;

    if segment_samples == 0 {
        return Err("Invalid BPM for segmentation".into());
    }

    // Compute energy per segment (RMS)
    let mut segments: Vec<f64> = Vec::new();
    let mut pos = 0;
    while pos + segment_samples <= samples.len() {
        let rms = (samples[pos..pos + segment_samples].iter()
            .map(|s| (*s as f64) * (*s as f64))
            .sum::<f64>() / segment_samples as f64)
            .sqrt();
        segments.push(rms);
        pos += segment_samples;
    }

    if segments.len() < 4 {
        return Err("Track too short for structural analysis".into());
    }

    // Normalize segments
    let max_energy = segments.iter().cloned().fold(0.0f64, f64::max);
    if max_energy > 0.0 {
        for s in &mut segments {
            *s /= max_energy;
        }
    }

    // Smooth with 3-point moving average
    let smoothed: Vec<f64> = segments.iter().enumerate().map(|(i, _)| {
        let prev = if i > 0 { segments[i - 1] } else { segments[i] };
        let next = if i + 1 < segments.len() { segments[i + 1] } else { segments[i] };
        (prev + segments[i] * 2.0 + next) / 4.0
    }).collect();

    // Compute energy differences
    let diffs: Vec<f64> = smoothed.windows(2).map(|w| w[1] - w[0]).collect();

    let mut cues: Vec<GeneratedCue> = Vec::new();

    // ── Find Intro: first point where energy exceeds 30% of max ──
    let intro_idx = smoothed.iter().position(|&e| e > 0.3).unwrap_or(0);
    if intro_idx > 0 {
        cues.push(GeneratedCue {
            name: "Intro".into(),
            time_ms: 0, // Start of track
            color: "#28c840".into(), // Green
            confidence: 0.9,
        });
    }

    // ── Find Drops: largest positive energy jumps ──
    let mut drop_candidates: Vec<(usize, f64)> = diffs.iter().enumerate()
        .filter(|(_, &d)| d > 0.15) // significant energy increase
        .map(|(i, &d)| (i, d))
        .collect();
    drop_candidates.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));

    // Take top 2 drops (minimum 20% of track apart)
    let min_gap = segments.len() / 5;
    let mut drops: Vec<usize> = Vec::new();
    for (idx, _) in &drop_candidates {
        if drops.iter().all(|&d| (*idx as isize - d as isize).unsigned_abs() > min_gap) {
            drops.push(*idx);
            if drops.len() >= 2 { break; }
        }
    }
    drops.sort();

    for (i, &seg_idx) in drops.iter().enumerate() {
        let time_ms = ((seg_idx as f64 + 1.0) * segment_secs * 1000.0) as u64;
        let confidence = if i == 0 { 0.85 } else { 0.7 };
        cues.push(GeneratedCue {
            name: format!("Drop {}", i + 1),
            time_ms,
            color: "#ff2800".into(), // Red
            confidence,
        });
    }

    // ── Find Breakdowns: largest negative energy drops between/before drops ──
    let mut breakdown_candidates: Vec<(usize, f64)> = diffs.iter().enumerate()
        .filter(|(_, &d)| d < -0.12) // significant energy decrease
        .map(|(i, &d)| (i, -d)) // positive magnitude
        .collect();
    breakdown_candidates.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));

    let mut breakdowns: Vec<usize> = Vec::new();
    for (idx, _) in &breakdown_candidates {
        // Must be at least 10% into the track and before 90%
        if *idx < segments.len() / 10 || *idx > segments.len() * 9 / 10 { continue; }
        if breakdowns.iter().all(|&b| (*idx as isize - b as isize).unsigned_abs() > min_gap) {
            breakdowns.push(*idx);
            if breakdowns.len() >= 2 { break; }
        }
    }
    breakdowns.sort();

    for (i, &seg_idx) in breakdowns.iter().enumerate() {
        let time_ms = ((seg_idx as f64 + 1.0) * segment_secs * 1000.0) as u64;
        cues.push(GeneratedCue {
            name: if i == 0 { "Breakdown".into() } else { format!("Breakdown {}", i + 1) },
            time_ms,
            color: "#ffa500".into(), // Orange
            confidence: 0.65,
        });
    }

    // ── Find Outro: point where energy drops below 30% near end ──
    let last_quarter = segments.len() * 3 / 4;
    if let Some(outro_offset) = smoothed[last_quarter..].iter().position(|&e| e < 0.3) {
        let outro_idx = last_quarter + outro_offset;
        let time_ms = (outro_idx as f64 * segment_secs * 1000.0) as u64;
        cues.push(GeneratedCue {
            name: "Outro".into(),
            time_ms,
            color: "#c800ff".into(), // Purple
            confidence: 0.75,
        });
    }

    // Sort by time
    cues.sort_by_key(|c| c.time_ms);

    Ok(CueGenResult { cues, bpm })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_cue_gen_short_track() {
        let samples = vec![0.0f32; 44100 * 10]; // 10 seconds
        let result = generate_cues(&samples, 44100, Some(128.0));
        assert!(result.is_err()); // Too short
    }

    #[test]
    fn test_cue_gen_with_structure() {
        // Simulate a track with intro (quiet), drop (loud), breakdown (quiet), drop 2 (loud), outro (quiet)
        let sr = 44100u32;
        let bpm = 128.0;
        let total_secs = 180; // 3 minutes
        let n = sr as usize * total_secs;
        let mut samples = vec![0.0f32; n];

        // Intro: 0-30s (quiet)
        // Drop 1: 30-75s (loud)
        for i in (sr as usize * 30)..(sr as usize * 75) {
            samples[i] = ((i as f64 / sr as f64 * 440.0 * 2.0 * std::f64::consts::PI).sin() * 0.8) as f32;
        }
        // Breakdown: 75-105s (quiet)
        // Drop 2: 105-150s (loud)
        for i in (sr as usize * 105)..(sr as usize * 150) {
            samples[i] = ((i as f64 / sr as f64 * 440.0 * 2.0 * std::f64::consts::PI).sin() * 0.8) as f32;
        }
        // Outro: 150-180s (quiet)

        let result = generate_cues(&samples, sr, Some(bpm)).unwrap();
        assert!(!result.cues.is_empty(), "Should detect at least one cue point");
        // Should detect at least an intro and a drop
        let names: Vec<&str> = result.cues.iter().map(|c| c.name.as_str()).collect();
        assert!(names.iter().any(|n| n.contains("Drop")), "Should detect a drop: {:?}", names);
    }
}
