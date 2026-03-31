//! BPM detection via onset strength + autocorrelation.
//!
//! Algorithm:
//! 1. Decode audio to mono f32
//! 2. Compute onset strength envelope via spectral flux
//! 3. Autocorrelate onset envelope to find dominant period
//! 4. Convert period to BPM, correct octave errors
//!
//! Designed for DJ music (70-200 BPM range). Returns BPM with confidence score.

use rustfft::num_complex::Complex;
use rustfft::FftPlanner;

/// BPM detection result.
#[derive(serde::Serialize, Clone, Debug)]
pub struct BpmResult {
    pub bpm: f64,
    pub confidence: f64, // 0.0-1.0
}

/// Detect BPM from mono f32 audio samples.
///
/// `sample_rate` is in Hz (e.g., 44100).
/// Returns the most likely BPM with a confidence score.
pub fn detect_bpm(samples: &[f32], sample_rate: u32) -> Result<BpmResult, String> {
    if samples.is_empty() {
        return Err("No audio data".into());
    }

    let sr = sample_rate as f64;

    // ── Step 1: Compute onset strength envelope via spectral flux ──
    let hop = 512;
    let win = 1024;
    let onset_env = spectral_flux_onset(samples, win, hop);

    if onset_env.len() < 16 {
        return Err("Audio too short for BPM detection".into());
    }

    // ── Step 2: Autocorrelate onset envelope ──
    // BPM range: 70-200 → period in onset frames
    let onset_sr = sr / hop as f64; // onset frames per second
    let min_lag = (onset_sr * 60.0 / 200.0).round() as usize; // 200 BPM
    let max_lag = (onset_sr * 60.0 / 70.0).round() as usize;  // 70 BPM
    let max_lag = max_lag.min(onset_env.len() / 2);

    if min_lag >= max_lag || max_lag >= onset_env.len() {
        return Err("Audio too short for reliable BPM detection".into());
    }

    let autocorr = autocorrelate(&onset_env, min_lag, max_lag);

    // ── Step 3: Find peak in autocorrelation ──
    let mut best_lag = min_lag;
    let mut best_val = f64::NEG_INFINITY;
    for (i, &val) in autocorr.iter().enumerate() {
        let lag = min_lag + i;
        if val > best_val {
            best_val = val;
            best_lag = lag;
        }
    }

    let raw_bpm = onset_sr * 60.0 / best_lag as f64;

    // ── Step 4: Octave correction ──
    // Check if half-period has a strong peak (could be double-time)
    let half_lag = best_lag / 2;
    let double_bpm = raw_bpm * 2.0;
    let corrected_bpm = if half_lag >= min_lag && half_lag < max_lag {
        let half_idx = half_lag - min_lag;
        if half_idx < autocorr.len() {
            let half_strength = autocorr[half_idx];
            // If half-lag is at least 80% as strong, prefer the double-time interpretation
            // (common in electronic music: 128 BPM often detected as 64)
            if half_strength > best_val * 0.8 && double_bpm <= 200.0 {
                double_bpm
            } else {
                raw_bpm
            }
        } else {
            raw_bpm
        }
    } else {
        raw_bpm
    };

    // Normalize to DJ-friendly range (80-180)
    let mut bpm = corrected_bpm;
    while bpm < 80.0 { bpm *= 2.0; }
    while bpm > 180.0 { bpm /= 2.0; }

    // ── Confidence: ratio of peak to mean autocorrelation ──
    let mean_ac: f64 = autocorr.iter().sum::<f64>() / autocorr.len() as f64;
    let confidence = if mean_ac > 0.0 {
        ((best_val / mean_ac - 1.0) / 10.0).min(1.0).max(0.0)
    } else {
        0.0
    };

    // Round to 2 decimal places
    let bpm = (bpm * 100.0).round() / 100.0;

    Ok(BpmResult { bpm, confidence })
}

/// Compute onset strength envelope via spectral flux.
///
/// For each hop, compute the magnitude spectrum, take the positive
/// half-wave rectified difference from the previous frame.
fn spectral_flux_onset(samples: &[f32], win_size: usize, hop_size: usize) -> Vec<f64> {
    let mut planner = FftPlanner::<f64>::new();
    let fft = planner.plan_fft_forward(win_size);
    let mut prev_mag = vec![0.0f64; win_size / 2 + 1];
    let mut onset = Vec::new();

    // Hann window
    let window: Vec<f64> = (0..win_size)
        .map(|i| 0.5 * (1.0 - (2.0 * std::f64::consts::PI * i as f64 / (win_size - 1) as f64).cos()))
        .collect();

    let mut pos = 0;
    while pos + win_size <= samples.len() {
        // Window the frame
        let mut buf: Vec<Complex<f64>> = (0..win_size)
            .map(|i| Complex::new(samples[pos + i] as f64 * window[i], 0.0))
            .collect();

        fft.process(&mut buf);

        // Magnitude spectrum (first half)
        let mag: Vec<f64> = buf[..win_size / 2 + 1]
            .iter()
            .map(|c| (c.re * c.re + c.im * c.im).sqrt())
            .collect();

        // Spectral flux: sum of positive differences
        let flux: f64 = mag.iter().zip(prev_mag.iter())
            .map(|(cur, prev)| (cur - prev).max(0.0))
            .sum();

        onset.push(flux);
        prev_mag = mag;
        pos += hop_size;
    }

    // Normalize
    let max_val = onset.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
    if max_val > 0.0 {
        for v in &mut onset {
            *v /= max_val;
        }
    }

    onset
}

/// Autocorrelation of onset envelope over a lag range.
fn autocorrelate(signal: &[f64], min_lag: usize, max_lag: usize) -> Vec<f64> {
    let n = signal.len();
    let mut result = Vec::with_capacity(max_lag - min_lag);

    for lag in min_lag..max_lag {
        let mut sum = 0.0;
        let mut count = 0;
        for i in 0..n - lag {
            sum += signal[i] * signal[i + lag];
            count += 1;
        }
        result.push(if count > 0 { sum / count as f64 } else { 0.0 });
    }

    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_bpm_detection_silence() {
        let samples = vec![0.0f32; 44100 * 10]; // 10 seconds of silence
        let result = detect_bpm(&samples, 44100);
        // Silence should still return a result (low confidence)
        assert!(result.is_ok());
        let r = result.unwrap();
        assert!(r.confidence < 0.3, "Silence should have low confidence: {}", r.confidence);
    }

    #[test]
    fn test_bpm_detection_click_track() {
        // Generate a 128 BPM click track: impulse every 60/128 seconds
        let sr = 44100u32;
        let bpm = 128.0;
        let interval = (sr as f64 * 60.0 / bpm) as usize;
        let duration = sr as usize * 30; // 30 seconds
        let mut samples = vec![0.0f32; duration];
        let mut pos = 0;
        while pos < duration {
            samples[pos] = 1.0;
            if pos + 1 < duration { samples[pos + 1] = -0.5; }
            pos += interval;
        }

        let result = detect_bpm(&samples, sr).unwrap();
        // Should detect close to 128 BPM
        assert!((result.bpm - 128.0).abs() < 3.0,
            "Expected ~128 BPM, got {:.2} BPM", result.bpm);
        assert!(result.confidence > 0.3,
            "Click track should have reasonable confidence: {}", result.confidence);
    }

    #[test]
    fn test_bpm_detection_empty() {
        let result = detect_bpm(&[], 44100);
        assert!(result.is_err());
    }
}
