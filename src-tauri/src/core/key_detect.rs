//! Musical key detection via chromagram analysis.
//!
//! Algorithm:
//! 1. Decode audio to mono f32
//! 2. Compute chromagram (12-bin pitch class energy)
//! 3. Correlate against major and minor key profiles (Krumhansl-Kessler)
//! 4. Return best-matching key in Camelot and Open Key notation
//!
//! Designed for DJ music. Returns key with confidence score.

use rustfft::num_complex::Complex;
use rustfft::FftPlanner;

/// Key detection result.
#[derive(serde::Serialize, Clone, Debug)]
pub struct KeyResult {
    /// Musical key in standard notation (e.g., "Am", "C", "F#m")
    pub key: String,
    /// Camelot notation (e.g., "8A", "1B")
    pub camelot: String,
    /// Open Key notation (e.g., "1m", "1d")
    pub open_key: String,
    /// Confidence 0.0-1.0
    pub confidence: f64,
}

// Pitch class names
const PITCH_CLASSES: [&str; 12] = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

// Krumhansl-Kessler key profiles (normalized weights for each pitch class)
const MAJOR_PROFILE: [f64; 12] = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE: [f64; 12] = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

// Camelot wheel mapping: index = pitch class (0=C), value = Camelot number
// Major keys (B suffix)
const CAMELOT_MAJOR: [&str; 12] = ["8B", "3B", "10B", "5B", "12B", "7B", "2B", "9B", "4B", "11B", "6B", "1B"];
// Minor keys (A suffix)
const CAMELOT_MINOR: [&str; 12] = ["5A", "12A", "7A", "2A", "9A", "4A", "11A", "6A", "1A", "8A", "3A", "10A"];

// Open Key mapping
const OPEN_KEY_MAJOR: [&str; 12] = ["1d", "8d", "3d", "10d", "5d", "12d", "7d", "2d", "9d", "4d", "11d", "6d"];
const OPEN_KEY_MINOR: [&str; 12] = ["10m", "5m", "12m", "7m", "2m", "9m", "4m", "11m", "6m", "1m", "8m", "3m"];

/// Detect musical key from mono f32 audio samples.
pub fn detect_key(samples: &[f32], sample_rate: u32) -> Result<KeyResult, String> {
    if samples.is_empty() {
        return Err("No audio data".into());
    }

    // Compute chromagram
    let chroma = compute_chromagram(samples, sample_rate);
    if chroma.iter().all(|&v| v == 0.0) {
        return Err("Could not detect pitch content".into());
    }

    // Correlate against all 24 keys (12 major + 12 minor)
    let mut best_corr = f64::NEG_INFINITY;
    let mut best_pitch = 0usize;
    let mut best_is_minor = false;

    for root in 0..12 {
        // Rotate chroma to align with this root
        let rotated: Vec<f64> = (0..12).map(|i| chroma[(i + root) % 12]).collect();

        let major_corr = correlation(&rotated, &MAJOR_PROFILE);
        let minor_corr = correlation(&rotated, &MINOR_PROFILE);

        if major_corr > best_corr {
            best_corr = major_corr;
            best_pitch = root;
            best_is_minor = false;
        }
        if minor_corr > best_corr {
            best_corr = minor_corr;
            best_pitch = root;
            best_is_minor = true;
        }
    }

    // Build result
    let key_name = if best_is_minor {
        format!("{}m", PITCH_CLASSES[best_pitch])
    } else {
        PITCH_CLASSES[best_pitch].to_string()
    };

    let camelot = if best_is_minor {
        CAMELOT_MINOR[best_pitch].to_string()
    } else {
        CAMELOT_MAJOR[best_pitch].to_string()
    };

    let open_key = if best_is_minor {
        OPEN_KEY_MINOR[best_pitch].to_string()
    } else {
        OPEN_KEY_MAJOR[best_pitch].to_string()
    };

    // Confidence: how much better is the best match vs average
    let confidence = ((best_corr + 1.0) / 2.0).min(1.0).max(0.0);

    Ok(KeyResult { key: key_name, camelot, open_key, confidence })
}

/// Compute 12-bin chromagram from audio samples.
fn compute_chromagram(samples: &[f32], sample_rate: u32) -> [f64; 12] {
    let sr = sample_rate as f64;
    let win_size = 4096;
    let hop_size = 2048;
    let mut chroma = [0.0f64; 12];

    let mut planner = FftPlanner::<f64>::new();
    let fft = planner.plan_fft_forward(win_size);

    // Hann window
    let window: Vec<f64> = (0..win_size)
        .map(|i| 0.5 * (1.0 - (2.0 * std::f64::consts::PI * i as f64 / (win_size - 1) as f64).cos()))
        .collect();

    let mut frame_count = 0;
    let mut pos = 0;

    // Pre-compute frequency to pitch class mapping
    let freq_to_chroma: Vec<Option<usize>> = (0..win_size / 2 + 1).map(|bin| {
        let freq = bin as f64 * sr / win_size as f64;
        if freq < 65.0 || freq > 2000.0 { return None; } // Focus on musically relevant range
        // Convert frequency to MIDI note number, then to pitch class
        let midi = 69.0 + 12.0 * (freq / 440.0).log2();
        let pitch_class = ((midi.round() as i64) % 12 + 12) % 12;
        Some(pitch_class as usize)
    }).collect();

    while pos + win_size <= samples.len() {
        let mut buf: Vec<Complex<f64>> = (0..win_size)
            .map(|i| Complex::new(samples[pos + i] as f64 * window[i], 0.0))
            .collect();

        fft.process(&mut buf);

        // Accumulate magnitude into chroma bins
        for (bin, chroma_idx) in freq_to_chroma.iter().enumerate() {
            if let Some(idx) = chroma_idx {
                let mag = (buf[bin].re * buf[bin].re + buf[bin].im * buf[bin].im).sqrt();
                chroma[*idx] += mag;
            }
        }

        frame_count += 1;
        pos += hop_size;
    }

    // Normalize
    if frame_count > 0 {
        for v in &mut chroma {
            *v /= frame_count as f64;
        }
    }

    let max_val = chroma.iter().cloned().fold(0.0f64, f64::max);
    if max_val > 0.0 {
        for v in &mut chroma {
            *v /= max_val;
        }
    }

    chroma
}

/// Pearson correlation between two vectors.
fn correlation(a: &[f64], b: &[f64]) -> f64 {
    let n = a.len().min(b.len()) as f64;
    let mean_a: f64 = a.iter().sum::<f64>() / n;
    let mean_b: f64 = b.iter().sum::<f64>() / n;

    let mut num = 0.0;
    let mut den_a = 0.0;
    let mut den_b = 0.0;

    for i in 0..a.len().min(b.len()) {
        let da = a[i] - mean_a;
        let db = b[i] - mean_b;
        num += da * db;
        den_a += da * da;
        den_b += db * db;
    }

    let den = (den_a * den_b).sqrt();
    if den < 1e-10 { 0.0 } else { num / den }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_key_detection_silence() {
        let samples = vec![0.0f32; 44100 * 5];
        let result = detect_key(&samples, 44100);
        // Silence may error or return low confidence
        assert!(result.is_err() || result.as_ref().unwrap().confidence < 0.5);
    }

    #[test]
    fn test_key_detection_a440() {
        // Generate pure A440 sine wave — should detect A major or A minor
        let sr = 44100u32;
        let duration = 5.0; // seconds
        let freq = 440.0;
        let n = (sr as f64 * duration) as usize;
        let samples: Vec<f32> = (0..n)
            .map(|i| (2.0 * std::f64::consts::PI * freq * i as f64 / sr as f64).sin() as f32)
            .collect();

        let result = detect_key(&samples, sr).unwrap();
        // A440 should detect as A-something (pitch class 9)
        assert!(result.key.starts_with("A"),
            "Expected A key for A440, got {}", result.key);
    }

    #[test]
    fn test_camelot_mapping() {
        // Verify Am = 8A
        assert_eq!(CAMELOT_MINOR[9], "8A"); // A = pitch class 9
        // Verify C major = 8B
        assert_eq!(CAMELOT_MAJOR[0], "8B"); // C = pitch class 0
    }
}
