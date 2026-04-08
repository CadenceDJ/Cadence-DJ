//! Energy and danceability analysis from audio.
//!
//! Energy: overall loudness and intensity (RMS + spectral centroid)
//! Danceability: rhythmic regularity and beat strength (onset autocorrelation + low-freq energy ratio)
//!
//! Both scores are 0-100.

/// Energy analysis result.
#[derive(serde::Serialize, Clone, Debug)]
pub struct EnergyResult {
    /// Overall energy 0-100 (loudness + intensity)
    pub energy: u32,
    /// Danceability 0-100 (rhythmic regularity + beat strength)
    pub danceability: u32,
}

/// Analyze energy and danceability from mono f32 audio.
pub fn analyze_energy(samples: &[f32], sample_rate: u32) -> Result<EnergyResult, String> {
    if samples.is_empty() {
        return Err("No audio data".into());
    }

    let sr = sample_rate as f64;

    // ── Energy: RMS + spectral content ──
    // Compute RMS in dB, then map to 0-100
    let rms = (samples.iter().map(|s| (*s as f64) * (*s as f64)).sum::<f64>() / samples.len() as f64).sqrt();
    let rms_db = if rms > 0.0 { 20.0 * rms.log10() } else { -80.0 };
    // Map -40dB to 0, 0dB to 100
    let energy_raw = ((rms_db + 40.0) / 40.0 * 100.0).max(0.0).min(100.0);

    // ── Spectral centroid as brightness modifier ──
    let win = 4096;
    let hop = 2048;
    let mut total_centroid = 0.0f64;
    let mut frame_count = 0u64;

    let mut pos = 0;
    while pos + win <= samples.len() {
        let mut sum_weighted = 0.0f64;
        let mut sum_mag = 0.0f64;

        // Simple DFT magnitude estimation using Goertzel-like approach
        // (faster than full FFT for just getting centroid)
        for bin in 1..win / 2 {
            let freq = bin as f64 * sr / win as f64;
            let mut real = 0.0f64;
            let mut imag = 0.0f64;
            let w = 2.0 * std::f64::consts::PI * bin as f64 / win as f64;
            for j in 0..win {
                let s = samples[pos + j] as f64;
                real += s * (w * j as f64).cos();
                imag -= s * (w * j as f64).sin();
            }
            let mag = (real * real + imag * imag).sqrt();
            sum_weighted += freq * mag;
            sum_mag += mag;
        }

        if sum_mag > 0.0 {
            total_centroid += sum_weighted / sum_mag;
            frame_count += 1;
        }

        pos += hop;
        // Only sample a subset for performance (every 10th frame for long tracks)
        if samples.len() > sr as usize * 60 {
            pos += hop * 9; // skip 9 frames
        }
    }

    let avg_centroid = if frame_count > 0 { total_centroid / frame_count as f64 } else { 0.0 };
    // Map centroid: 500Hz = dull (0), 4000Hz = bright (1)
    let brightness = ((avg_centroid - 500.0) / 3500.0).max(0.0).min(1.0);

    // Energy: 70% loudness + 30% brightness
    let energy = ((energy_raw * 0.7 + brightness * 30.0) as u32).min(100);

    // ── Danceability: beat strength + low-frequency ratio ──

    // Low-frequency energy ratio (bass dominance indicates danceable music)
    let mut low_energy = 0.0f64;
    let mut total_energy = 0.0f64;
    for s in samples.iter() {
        total_energy += (*s as f64) * (*s as f64);
    }

    // Simple low-pass estimate: average consecutive samples (crude but fast)
    for i in 0..samples.len() - 1 {
        let lp = (samples[i] as f64 + samples[i + 1] as f64) / 2.0;
        low_energy += lp * lp;
    }
    let low_ratio = if total_energy > 0.0 { low_energy / total_energy } else { 0.0 };
    let bass_score = (low_ratio * 100.0).min(100.0);

    // Beat regularity: onset autocorrelation peak strength (reuse from BPM detection)
    let _onset_hop = 512;
    let _onset_win = 1024;
    let onset_env = super::bpm::detect_bpm(samples, sample_rate)
        .map(|r| r.confidence)
        .unwrap_or(0.0);

    // Danceability: 50% bass dominance + 50% beat regularity
    let danceability = ((bass_score * 0.5 + onset_env * 50.0) as u32).min(100);

    Ok(EnergyResult { energy, danceability })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_energy_silence() {
        let samples = vec![0.0f32; 44100 * 5];
        let result = analyze_energy(&samples, 44100).unwrap();
        assert!(result.energy < 10, "Silence energy should be low: {}", result.energy);
    }

    #[test]
    fn test_energy_loud_sine() {
        // Full-volume sine wave should have high energy
        let sr = 44100u32;
        let n = sr as usize * 5;
        let samples: Vec<f32> = (0..n)
            .map(|i| (2.0 * std::f64::consts::PI * 440.0 * i as f64 / sr as f64).sin() as f32 * 0.9)
            .collect();
        let result = analyze_energy(&samples, sr).unwrap();
        assert!(result.energy > 50, "Loud sine should have high energy: {}", result.energy);
    }
}
