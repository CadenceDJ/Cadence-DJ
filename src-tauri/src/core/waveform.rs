//! Waveform FFT analysis engine.
//!
//! Decodes audio files via symphonia, runs 3-band FFT analysis (bass/mid/high),
//! and returns normalized waveform data for UI rendering.
//! This module has NO Tauri dependency and NO shared state — pure computation.

use rustfft::num_complex::Complex;
use rustfft::FftPlanner;

use super::analyzer::decode_to_mono_f32;

/// Waveform data produced by FFT analysis or ANLZ reuse.
///
/// V1 fields (bass/mid/high) are always populated for backward compatibility.
/// V2 fields (5-band, spectral centroid, rms_db) are populated by FFT analysis
/// but default to empty/zero when deserialized from old cache or ANLZ sources.
#[derive(serde::Serialize, serde::Deserialize, Clone)]
pub struct WaveformData {
    // ── V1 fields (always present) ──
    pub bass: Vec<f32>,
    pub mid: Vec<f32>,
    pub high: Vec<f32>,
    pub duration_secs: f32,
    /// Source: "anlz", "fft", "cache". Defaults to "" for old cached data.
    #[serde(default)]
    pub source: String,

    // ── V2 fields (populated by FFT, default-empty for ANLZ/old cache) ──
    /// Sub-bass band: 0-60 Hz
    #[serde(default)]
    pub sub_bass: Vec<f32>,
    /// Bass band (narrow): 60-250 Hz
    #[serde(default)]
    pub bass_narrow: Vec<f32>,
    /// Low-mid band: 250-1000 Hz
    #[serde(default)]
    pub low_mid: Vec<f32>,
    /// High-mid band: 1000-4000 Hz
    #[serde(default)]
    pub high_mid: Vec<f32>,
    /// High band (narrow): 4000+ Hz
    #[serde(default)]
    pub high_narrow: Vec<f32>,
    /// Spectral centroid per slice (Hz, normalized to 0-1 where 1 = Nyquist)
    #[serde(default)]
    pub spectral_centroid: Vec<f32>,
    /// RMS energy per slice in dB (normalized to 0-1)
    #[serde(default)]
    pub rms_db: Vec<f32>,
    /// Number of analysis slices (for V2 detection: >0 means V2 data present)
    #[serde(default)]
    pub v2_slices: u32,
}

impl WaveformData {
    /// Create a V1-compatible WaveformData (3-band only, no V2 fields).
    /// Used by ANLZ reuse paths that only have bass/mid/high data.
    pub fn v1(bass: Vec<f32>, mid: Vec<f32>, high: Vec<f32>, duration_secs: f32, source: &str) -> Self {
        Self {
            bass, mid, high, duration_secs,
            source: source.into(),
            sub_bass: vec![], bass_narrow: vec![], low_mid: vec![],
            high_mid: vec![], high_narrow: vec![],
            spectral_centroid: vec![], rms_db: vec![], v2_slices: 0,
        }
    }
}

/// Cache directory for waveform analysis results.
pub fn waveform_cache_dir() -> Option<std::path::PathBuf> {
    let home = std::env::var("HOME").ok()?;
    Some(std::path::PathBuf::from(format!(
        "{}/Library/Application Support/Cadence/waveforms",
        home
    )))
}

/// Build a cache key from file path + modification time.
pub fn waveform_cache_key(file_path: &str) -> Option<(std::path::PathBuf, String)> {
    use sha2::{Digest, Sha256};

    let cache_dir = waveform_cache_dir()?;
    let meta = std::fs::metadata(file_path).ok()?;
    let mtime = meta
        .modified()
        .ok()?
        .duration_since(std::time::UNIX_EPOCH)
        .ok()?
        .as_secs();

    let mut hasher = Sha256::new();
    hasher.update(file_path.as_bytes());
    hasher.update(b":");
    hasher.update(mtime.to_le_bytes());
    let hash = hasher.finalize();
    let key = format!(
        "{:016x}.json",
        u64::from_le_bytes(hash[..8].try_into().unwrap())
    );

    Some((cache_dir, key))
}

/// Load cached waveform data for a file, if fresh.
pub fn load_cached_waveform(file_path: &str) -> Option<WaveformData> {
    let (dir, key) = waveform_cache_key(file_path)?;
    let cache_path = dir.join(&key);
    let data = std::fs::read(&cache_path).ok()?;
    serde_json::from_slice(&data).ok()
}

/// Save waveform data to the cache directory.
pub fn save_cached_waveform(file_path: &str, wf: &WaveformData) {
    if let Some((dir, key)) = waveform_cache_key(file_path) {
        let _ = std::fs::create_dir_all(&dir);
        if let Ok(json) = serde_json::to_vec(wf) {
            let _ = std::fs::write(dir.join(&key), json);
        }
    }
}

/// Perform 3-band FFT waveform analysis on an audio file.
///
/// Decodes to mono, runs windowed FFT in ~1200 slices, extracts
/// bass (0-250 Hz), mid (250-4000 Hz), and high (4000+ Hz) energy.
/// Results are percentile-normalized to [0.0, 1.0].
pub fn analyze_waveform_sync(file_path: &str) -> Result<WaveformData, String> {
    // Decode audio to mono samples via the shared pipeline
    let (mono_samples, sample_rate_u32) = decode_to_mono_f32(file_path)?;
    let sample_rate = sample_rate_u32 as f32;
    let duration_secs = mono_samples.len() as f32 / sample_rate;

    // V2: higher resolution — ~3200 slices for detailed waveform
    let target_slices = 3200usize;
    let fft_size = 4096usize;
    let hop = (mono_samples.len() / target_slices).max(fft_size / 4);
    let actual_slices = (mono_samples.len() / hop).min(6000);

    let mut planner = FftPlanner::<f32>::new();
    let fft = planner.plan_fft_forward(fft_size);

    // Hann window
    let window: Vec<f32> = (0..fft_size)
        .map(|i| {
            0.5 * (1.0 - (2.0 * std::f32::consts::PI * i as f32 / fft_size as f32).cos())
        })
        .collect();

    // Frequency bin boundaries — 5 bands for V2
    let bin_hz = sample_rate / fft_size as f32;
    let sub_end = (60.0 / bin_hz).ceil() as usize;
    let bass_end = (250.0 / bin_hz).ceil() as usize;
    let low_mid_end = (1000.0 / bin_hz).ceil() as usize;
    let high_mid_end = (4000.0 / bin_hz).ceil() as usize;
    let nyquist = fft_size / 2;

    // V1 outputs (3-band, backward compat)
    let mut bass_out = Vec::with_capacity(actual_slices);
    let mut mid_out = Vec::with_capacity(actual_slices);
    let mut high_out = Vec::with_capacity(actual_slices);
    // V2 outputs (5-band + spectral centroid + RMS)
    let mut sub_bass_out = Vec::with_capacity(actual_slices);
    let mut bass_narrow_out = Vec::with_capacity(actual_slices);
    let mut low_mid_out = Vec::with_capacity(actual_slices);
    let mut high_mid_out = Vec::with_capacity(actual_slices);
    let mut high_narrow_out = Vec::with_capacity(actual_slices);
    let mut centroid_out = Vec::with_capacity(actual_slices);
    let mut rms_db_out = Vec::with_capacity(actual_slices);

    for s in 0..actual_slices {
        let start = s * hop;

        // Compute time-domain RMS for this frame
        let mut frame_rms = 0.0f32;
        let mut frame_count = 0usize;

        let mut buf: Vec<Complex<f32>> = (0..fft_size)
            .map(|i| {
                let sample = if start + i < mono_samples.len() {
                    mono_samples[start + i]
                } else {
                    0.0
                };
                frame_rms += sample * sample;
                frame_count += 1;
                Complex {
                    re: sample * window[i],
                    im: 0.0,
                }
            })
            .collect();

        // RMS in dB (normalized later)
        frame_rms = (frame_rms / frame_count.max(1) as f32).sqrt();

        fft.process(&mut buf);

        let band_rms = |lo: usize, hi: usize| -> f32 {
            let lo = lo.min(nyquist);
            let hi = hi.min(nyquist);
            if lo >= hi { return 0.0; }
            (buf[lo..hi].iter().map(|c| c.norm_sqr()).sum::<f32>() / (hi - lo) as f32).sqrt()
        };

        // 5-band energy
        let sub = band_rms(0, sub_end);
        let bass = band_rms(sub_end, bass_end);
        let low_mid = band_rms(bass_end, low_mid_end);
        let high_mid = band_rms(low_mid_end, high_mid_end);
        let high = band_rms(high_mid_end, nyquist);

        // V1 backward-compat: combine sub+bass → bass, low_mid+high_mid → mid
        bass_out.push(sub * 0.6 + bass * 0.4);
        mid_out.push(low_mid * 0.5 + high_mid * 0.5);
        high_out.push(high);

        // V2 bands
        sub_bass_out.push(sub);
        bass_narrow_out.push(bass);
        low_mid_out.push(low_mid);
        high_mid_out.push(high_mid);
        high_narrow_out.push(high);

        // Spectral centroid: weighted mean frequency / nyquist
        let mut sum_mag = 0.0f32;
        let mut sum_weighted = 0.0f32;
        for bin in 1..nyquist {
            let mag = buf[bin].norm_sqr().sqrt();
            sum_mag += mag;
            sum_weighted += mag * (bin as f32 * bin_hz);
        }
        let centroid = if sum_mag > 1e-10 {
            (sum_weighted / sum_mag) / (sample_rate / 2.0) // normalize to 0-1
        } else {
            0.0
        };
        centroid_out.push(centroid);

        // RMS dB (raw, normalized later)
        rms_db_out.push(frame_rms);
    }

    // Normalize all bands with percentile normalization
    normalize_percentile(&mut bass_out);
    normalize_percentile(&mut mid_out);
    normalize_percentile(&mut high_out);
    normalize_percentile(&mut sub_bass_out);
    normalize_percentile(&mut bass_narrow_out);
    normalize_percentile(&mut low_mid_out);
    normalize_percentile(&mut high_mid_out);
    normalize_percentile(&mut high_narrow_out);
    // Centroid is already 0-1 (normalized to nyquist)
    // RMS dB: normalize to 0-1 range
    normalize_percentile(&mut rms_db_out);

    Ok(WaveformData {
        bass: bass_out,
        mid: mid_out,
        high: high_out,
        duration_secs,
        source: "fft".into(),
        sub_bass: sub_bass_out,
        bass_narrow: bass_narrow_out,
        low_mid: low_mid_out,
        high_mid: high_mid_out,
        high_narrow: high_narrow_out,
        spectral_centroid: centroid_out,
        rms_db: rms_db_out,
        v2_slices: actual_slices as u32,
    })
}

/// Percentile normalization: use 99th percentile to avoid one loud transient
/// flattening the entire waveform.
fn normalize_percentile(v: &mut Vec<f32>) {
    let mut sorted: Vec<f32> = v.clone();
    sorted.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let p99_idx = ((sorted.len() as f32) * 0.99) as usize;
    let ceiling = sorted.get(p99_idx).copied().unwrap_or(1.0).max(1e-6);
    for x in v.iter_mut() {
        *x = (*x / ceiling).min(1.0);
    }
}
