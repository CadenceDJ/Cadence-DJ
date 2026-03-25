//! Waveform FFT analysis engine.
//!
//! Decodes audio files via symphonia, runs 3-band FFT analysis (bass/mid/high),
//! and returns normalized waveform data for UI rendering.
//! This module has NO Tauri dependency and NO shared state — pure computation.

use rustfft::num_complex::Complex;
use rustfft::FftPlanner;
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::DecoderOptions;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;

/// 3-band waveform data produced by FFT analysis or ANLZ reuse.
#[derive(serde::Serialize, serde::Deserialize, Clone)]
pub struct WaveformData {
    pub bass: Vec<f32>,
    pub mid: Vec<f32>,
    pub high: Vec<f32>,
    pub duration_secs: f32,
    /// Source of waveform data: "anlz" (rekordbox PWV5 reuse), "fft" (audio analysis), "cache".
    /// Defaults to empty string for backward-compatible deserialization of cached data.
    #[serde(default)]
    pub source: String,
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
    let file =
        std::fs::File::open(file_path).map_err(|e| format!("Cannot open file: {}", e))?;
    let mss = MediaSourceStream::new(Box::new(file), Default::default());

    let mut hint = Hint::new();
    if let Some(ext) = std::path::Path::new(file_path)
        .extension()
        .and_then(|e| e.to_str())
    {
        hint.with_extension(ext);
    }

    let probed = symphonia::default::get_probe()
        .format(
            &hint,
            mss,
            &FormatOptions::default(),
            &MetadataOptions::default(),
        )
        .map_err(|e| format!("Probe failed: {}", e))?;

    let mut format = probed.format;
    let track = format.default_track().ok_or("No audio track found")?;
    let sample_rate = track.codec_params.sample_rate.unwrap_or(44100) as f32;
    let channels = track
        .codec_params
        .channels
        .map(|c| c.count())
        .unwrap_or(2) as usize;
    let track_id = track.id;

    let mut decoder = symphonia::default::get_codecs()
        .make(&track.codec_params, &DecoderOptions::default())
        .map_err(|e| format!("Decoder error: {}", e))?;

    // Decode all samples into mono f32 (capped at ~30 minutes to prevent OOM)
    let max_samples = (sample_rate as usize) * 30 * 60;
    let mut mono_samples: Vec<f32> = Vec::new();
    loop {
        if mono_samples.len() >= max_samples {
            break;
        }
        let packet = match format.next_packet() {
            Ok(p) => p,
            Err(_) => break,
        };
        if packet.track_id() != track_id {
            continue;
        }
        let decoded = match decoder.decode(&packet) {
            Ok(d) => d,
            Err(_) => continue,
        };
        let spec = *decoded.spec();
        let num_frames = decoded.frames();
        let mut sample_buf = SampleBuffer::<f32>::new(num_frames as u64, spec);
        sample_buf.copy_interleaved_ref(decoded);
        let samples = sample_buf.samples();
        for frame in samples.chunks(channels.max(1)) {
            let sum: f32 = frame.iter().sum();
            mono_samples.push(sum / channels.max(1) as f32);
        }
    }
    mono_samples.truncate(max_samples);

    if mono_samples.is_empty() {
        return Err("No audio data decoded".into());
    }

    let duration_secs = mono_samples.len() as f32 / sample_rate;

    // High-resolution FFT analysis: ~1200 slices for detailed waveform
    let target_slices = 1200usize;
    let fft_size = 4096usize;
    let hop = (mono_samples.len() / target_slices).max(fft_size / 4);
    let actual_slices = (mono_samples.len() / hop).min(3000);

    let mut planner = FftPlanner::<f32>::new();
    let fft = planner.plan_fft_forward(fft_size);

    // Hann window
    let window: Vec<f32> = (0..fft_size)
        .map(|i| {
            0.5 * (1.0 - (2.0 * std::f32::consts::PI * i as f32 / fft_size as f32).cos())
        })
        .collect();

    // Frequency bin boundaries
    let bin_hz = sample_rate / fft_size as f32;
    let sub_end = (60.0 / bin_hz).ceil() as usize;
    let bass_end = (250.0 / bin_hz).ceil() as usize;
    let mid_end = (4000.0 / bin_hz).ceil() as usize;
    let nyquist = fft_size / 2;

    let mut bass_out = Vec::with_capacity(actual_slices);
    let mut mid_out = Vec::with_capacity(actual_slices);
    let mut high_out = Vec::with_capacity(actual_slices);

    for s in 0..actual_slices {
        let start = s * hop;
        let mut buf: Vec<Complex<f32>> = (0..fft_size)
            .map(|i| {
                let sample = if start + i < mono_samples.len() {
                    mono_samples[start + i]
                } else {
                    0.0
                };
                Complex {
                    re: sample * window[i],
                    im: 0.0,
                }
            })
            .collect();

        fft.process(&mut buf);

        let rms = |slice: &[Complex<f32>]| -> f32 {
            if slice.is_empty() {
                return 0.0;
            }
            (slice.iter().map(|c| c.norm_sqr()).sum::<f32>() / slice.len() as f32).sqrt()
        };

        let sub_energy = rms(&buf[0..sub_end.min(nyquist)]);
        let bass_energy = rms(&buf[sub_end.min(nyquist)..bass_end.min(nyquist)]);
        let combined_bass = sub_energy * 0.6 + bass_energy * 0.4;

        let mid_energy = rms(&buf[bass_end.min(nyquist)..mid_end.min(nyquist)]);
        let high_energy = rms(&buf[mid_end.min(nyquist)..nyquist]);

        bass_out.push(combined_bass);
        mid_out.push(mid_energy);
        high_out.push(high_energy);
    }

    normalize_percentile(&mut bass_out);
    normalize_percentile(&mut mid_out);
    normalize_percentile(&mut high_out);

    Ok(WaveformData {
        bass: bass_out,
        mid: mid_out,
        high: high_out,
        duration_secs,
        source: "fft".into(),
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
