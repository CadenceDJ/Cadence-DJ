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

    // ── V3 fields (10K resolution + peak transients) ──
    /// Raw time-domain peak amplitude per slice (max |sample|, preserves transient spikes)
    #[serde(default)]
    pub peak: Vec<f32>,
    /// Cache format version. V3 = 3 (10K resolution + peak). Older entries are re-analyzed.
    #[serde(default)]
    pub cache_version: u32,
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
            peak: vec![], cache_version: 0,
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
        u64::from_le_bytes(hash[..8].try_into().map_err(|_| ()).ok()?)
    );

    Some((cache_dir, key))
}

/// Current cache format version. Increment when analysis output changes.
const CACHE_VERSION: u32 = 3;

/// Load cached waveform data for a file, if fresh and version-compatible.
pub fn load_cached_waveform(file_path: &str) -> Option<WaveformData> {
    let (dir, key) = match waveform_cache_key(file_path) {
        Some(v) => v,
        None => {
            eprintln!("[waveform] cache key generation failed (missing HOME or file metadata): {}", file_path);
            return None;
        }
    };
    let cache_path = dir.join(&key);
    let data = match std::fs::read(&cache_path) {
        Ok(d) => d,
        Err(e) => {
            if e.kind() != std::io::ErrorKind::NotFound {
                eprintln!("[waveform] cache read failed: {} — {}", cache_path.display(), e);
            }
            return None;
        }
    };
    let wf: WaveformData = match serde_json::from_slice(&data) {
        Ok(w) => w,
        Err(e) => {
            eprintln!("[waveform] cache JSON deserialization failed: {} — {}", cache_path.display(), e);
            return None;
        }
    };
    // Reject stale cache entries (pre-V3 resolution or missing peak data)
    if wf.cache_version < CACHE_VERSION {
        eprintln!("[waveform] cache version mismatch — re-analysis required: {} (cached={}, current={})", file_path, wf.cache_version, CACHE_VERSION);
        return None;
    }
    Some(wf)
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

/// Clear waveform cache — removes all cached waveform files.
/// Returns the number of files removed.
pub fn clear_waveform_cache() -> usize {
    let Some(dir) = waveform_cache_dir() else { return 0; };
    let Ok(entries) = std::fs::read_dir(&dir) else { return 0; };
    let mut count = 0;
    for entry in entries.flatten() {
        if entry.path().extension().map_or(false, |e| e == "json") {
            if std::fs::remove_file(entry.path()).is_ok() {
                count += 1;
            }
        }
    }
    count
}

/// Purge only stale (pre-V3) waveform cache entries, keeping current ones.
/// Returns the number of files removed.
#[allow(dead_code)]
pub fn purge_stale_waveform_cache() -> usize {
    let Some(dir) = waveform_cache_dir() else { return 0; };
    let Ok(entries) = std::fs::read_dir(&dir) else { return 0; };
    let mut count = 0;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().map_or(true, |e| e != "json") { continue; }
        // Try to read and check version
        if let Ok(data) = std::fs::read(&path) {
            if let Ok(wf) = serde_json::from_slice::<WaveformData>(&data) {
                if wf.cache_version < CACHE_VERSION {
                    eprintln!("[waveform] purging stale cache entry: {} (cached={}, current={})", path.display(), wf.cache_version, CACHE_VERSION);
                    if std::fs::remove_file(&path).is_ok() {
                        count += 1;
                    }
                }
            } else {
                // Invalid JSON — remove
                eprintln!("[waveform] purging invalid cache entry (bad JSON): {}", path.display());
                if std::fs::remove_file(&path).is_ok() {
                    count += 1;
                }
            }
        }
    }
    eprintln!("[waveform] stale cache purge complete: {} entries removed", count);
    count
}

/// Perform V3 waveform analysis on an audio file.
///
/// Decodes to mono, runs windowed FFT in ~10,000 slices (2048-sample window),
/// extracts 5-band energy (sub-bass/bass/low-mid/high-mid/high), raw peak
/// amplitude per frame, spectral centroid, and RMS energy.
/// Results are percentile-normalized to [0.0, 1.0].
pub fn analyze_waveform_sync(file_path: &str) -> Result<WaveformData, String> {
    // Decode audio to mono samples via the shared pipeline
    let (mono_samples, sample_rate_u32) = decode_to_mono_f32(file_path).map_err(|e| {
        eprintln!("[waveform] analysis failed — audio decode error: {} — {}", file_path, e);
        e
    })?;
    let sample_rate = sample_rate_u32 as f32;
    let duration_secs = mono_samples.len() as f32 / sample_rate;

    if mono_samples.is_empty() {
        eprintln!("[waveform] analysis: decoded audio has zero samples: {}", file_path);
        return Err(format!("decoded audio has zero samples: {}", file_path));
    }

    // V3: high resolution — ~10000 slices for transient-level detail
    let target_slices = 10000usize;
    let fft_size = 2048usize; // Smaller FFT for better time resolution at high slice counts
    let hop = (mono_samples.len() / target_slices).max(fft_size / 4);
    let actual_slices = (mono_samples.len() / hop).min(15000);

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
    let mut peak_out = Vec::with_capacity(actual_slices);

    for s in 0..actual_slices {
        let start = s * hop;

        // Compute time-domain RMS and peak for this frame
        let mut frame_rms = 0.0f32;
        let mut frame_peak = 0.0f32;
        let mut frame_count = 0usize;

        let mut buf: Vec<Complex<f32>> = (0..fft_size)
            .map(|i| {
                let sample = if start + i < mono_samples.len() {
                    mono_samples[start + i]
                } else {
                    0.0
                };
                frame_rms += sample * sample;
                let abs_sample = sample.abs();
                if abs_sample > frame_peak { frame_peak = abs_sample; }
                frame_count += 1;
                Complex {
                    re: sample * window[i],
                    im: 0.0,
                }
            })
            .collect();

        // RMS (normalized later)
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

        // RMS and peak (raw, normalized later)
        rms_db_out.push(frame_rms);
        peak_out.push(frame_peak);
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
    // Peak: normalize to 0-1
    normalize_percentile(&mut peak_out);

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
        peak: peak_out,
        cache_version: CACHE_VERSION,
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
