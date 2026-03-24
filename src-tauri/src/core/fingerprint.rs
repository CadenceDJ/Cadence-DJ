//! Audio fingerprinting via rusty-chromaprint (pure Rust, no external deps).
//!
//! Decodes audio via symphonia (same decoder used for waveform analysis),
//! feeds mono i16 PCM to chromaprint, returns a compressed fingerprint string
//! compatible with AcoustID lookup.
//!
//! This module has NO Tauri dependency and NO shared state — pure computation.

use base64::Engine;
use rusty_chromaprint::{Configuration, FingerprintCompressor, Fingerprinter};
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::DecoderOptions;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;

/// Result of fingerprinting a single audio file.
#[derive(Clone, Debug)]
pub struct FingerprintResult {
    /// Compressed fingerprint as base64 string (AcoustID-compatible).
    pub fingerprint: String,
    /// Raw fingerprint as u32 subfingerprints (for local matching).
    #[allow(dead_code)]
    pub raw: Vec<u32>,
    /// Duration of the decoded audio in seconds.
    pub duration_secs: f64,
}

/// Generate an audio fingerprint for the given file.
///
/// Decodes the first 120 seconds of audio (AcoustID standard) to mono i16 at
/// the file's native sample rate, then feeds it to chromaprint.
///
/// Returns `Err` if the file cannot be decoded.
pub fn generate_fingerprint(file_path: &str) -> Result<FingerprintResult, String> {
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
    let sample_rate = track.codec_params.sample_rate.unwrap_or(44100);
    let channels = track
        .codec_params
        .channels
        .map(|c| c.count())
        .unwrap_or(2) as usize;
    let track_id = track.id;

    let mut decoder = symphonia::default::get_codecs()
        .make(&track.codec_params, &DecoderOptions::default())
        .map_err(|e| format!("Decoder error: {}", e))?;

    // AcoustID uses max 120 seconds of audio for fingerprinting
    let max_samples = (sample_rate as usize) * 120;
    let mut mono_i16: Vec<i16> = Vec::new();

    loop {
        if mono_i16.len() >= max_samples {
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

        // Down-mix to mono and convert f32 → i16
        let ch = channels.max(1);
        for frame in samples.chunks(ch) {
            let sum: f32 = frame.iter().sum();
            let mono = sum / ch as f32;
            // Clamp and convert to i16 range
            let clamped = mono.max(-1.0).min(1.0);
            mono_i16.push((clamped * 32767.0) as i16);
        }
    }

    if mono_i16.len() < sample_rate as usize {
        return Err("Audio too short to fingerprint (< 1 second)".into());
    }

    let duration_secs = mono_i16.len() as f64 / sample_rate as f64;

    // Generate chromaprint fingerprint (preset_test2 = default, AcoustID-compatible)
    let config = Configuration::preset_test2();
    let mut printer = Fingerprinter::new(&config);
    printer
        .start(sample_rate, 1)
        .map_err(|e| format!("Fingerprinter start failed: {:?}", e))?;
    printer.consume(&mono_i16);
    printer.finish();

    let raw = printer.fingerprint().to_vec();
    if raw.is_empty() {
        return Err("Fingerprint generation produced empty result".into());
    }

    // Compress to base64 for AcoustID submission
    let compressor: FingerprintCompressor = (&config).into();
    let compressed = compressor.compress(&raw);
    let fingerprint = base64::engine::general_purpose::STANDARD.encode(&compressed);

    Ok(FingerprintResult {
        fingerprint,
        raw,
        duration_secs,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_fingerprint_normal_track() {
        let path = "/Users/nadim/Music/rekordbox_bak/AirTrafficController/UnknownAlbum/0E4D3C86_0989A5E8_You Know Me.mp3";
        if !std::path::Path::new(path).exists() {
            eprintln!("SKIP: test file not found");
            return;
        }
        let result = generate_fingerprint(path).expect("Fingerprint should succeed");
        assert!(!result.fingerprint.is_empty(), "Fingerprint should not be empty");
        assert!(result.duration_secs > 1.0, "Duration should be > 1s");
        assert!(!result.raw.is_empty(), "Raw subfingerprints should exist");
        eprintln!("PASS: Normal track — {:.1}s, {} chars, {} subfingerprints",
            result.duration_secs, result.fingerprint.len(), result.raw.len());
    }

    #[test]
    fn test_fingerprint_remix() {
        let path = "/Users/nadim/Music/rekordbox_bak/Slay&Sigma/EXTREMEJAMS(LDS244)/0A63941A_Slay & Sigma - Kenny (Skepsis Remix.mp3";
        if !std::path::Path::new(path).exists() {
            eprintln!("SKIP: remix test file not found");
            return;
        }
        let result = generate_fingerprint(path).expect("Remix fingerprint should succeed");
        assert!(!result.fingerprint.is_empty());
        assert!(result.duration_secs > 1.0);
        eprintln!("PASS: Remix — {:.1}s, {} chars", result.duration_secs, result.fingerprint.len());
    }

    #[test]
    fn test_fingerprint_two_tracks_differ() {
        let path_a = "/Users/nadim/Music/rekordbox_bak/AirTrafficController/UnknownAlbum/0E4D3C86_0989A5E8_You Know Me.mp3";
        let path_b = "/Users/nadim/Music/rekordbox_bak/AirTrafficController/UnknownAlbum/087213E9_0370B0A9_Hurry Hurry-1.mp3";
        if !std::path::Path::new(path_a).exists() || !std::path::Path::new(path_b).exists() {
            eprintln!("SKIP: test files not found");
            return;
        }
        let fp_a = generate_fingerprint(path_a).expect("FP A");
        let fp_b = generate_fingerprint(path_b).expect("FP B");
        assert_ne!(fp_a.fingerprint, fp_b.fingerprint, "Different tracks should have different fingerprints");
        eprintln!("PASS: Two different tracks produce different fingerprints");
    }
}
