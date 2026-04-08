//! Cadence audio analyzer — BPM, key, energy, cues, beatgrid.
//!
//! Design principles:
//! - Reuse first: prefer rekordbox/Serato data when available and trusted
//! - Confidence always: every result has confidence + source + reasoning
//! - Never auto-write: results flow through enrichment.rs as suggestions
//! - Derivative-aware: remixes/edits get special handling
//! - Clean-room: all custom Rust, no GPL/LGPL dependencies

// ── Shared audio decode ─────────────────────────────────────────

use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::DecoderOptions;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;

/// Decode an audio file to mono f32 samples.
///
/// Returns `(mono_samples, sample_rate)`. Capped at 30 minutes to prevent OOM.
/// This is the shared decode pipeline used by both the waveform analyzer and
/// the analysis modules (BPM, key, energy, etc.).
pub fn decode_to_mono_f32(file_path: &str) -> Result<(Vec<f32>, u32), String> {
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

    Ok((mono_samples, sample_rate))
}

// Sub-modules will be added in later phases:
// pub mod bpm;         // Phase 2
// pub mod key;         // Phase 3
// pub mod energy;      // Phase 4
// pub mod cues;        // Phase 5
// pub mod beatgrid;    // Phase 6
// pub mod confidence;  // Phase 7

// ── Core types (used by planned multi-source analysis) ──────────

/// The source of an analysis value.
#[allow(dead_code)]
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub enum AnalysisSource {
    /// Computed by Cadence's own analyzer
    Computed,
    /// Read from rekordbox ANLZ/DB
    Rekordbox,
    /// Read from Serato tags
    Serato,
    /// Matched via AcoustID fingerprint
    AcoustID,
    /// Reused from a trusted existing source (verified match)
    Reused,
    /// Manually entered by the user
    Manual,
}

/// A single analyzed value with confidence, source, and reasoning.
#[allow(dead_code)]
#[derive(Debug, Clone, serde::Serialize)]
pub struct AnalyzedValue<T: Clone + std::fmt::Debug + serde::Serialize> {
    pub value: T,
    /// Confidence score: 0.0 (no confidence) to 1.0 (certain)
    pub confidence: f64,
    /// Where this value came from
    pub source: AnalysisSource,
    /// Plain-text explanation of WHY this value was chosen
    pub reasoning: String,
}

/// Type of cue point.
#[allow(dead_code)]
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub enum CueType {
    /// Structural landmark (Start, Drop, Breakdown, Outro)
    Structural,
    /// Energy-based marker (energy spike, build-up)
    Energy,
    /// User-placed manual cue
    Manual,
    /// Loop region
    Loop,
}

/// A single analyzed cue point with confidence and reasoning.
#[allow(dead_code)]
#[derive(Debug, Clone, serde::Serialize)]
pub struct AnalyzedCue {
    pub time_ms: u32,
    pub label: String,
    pub cue_type: CueType,
    pub confidence: f64,
    pub reasoning: String,
}

/// Result of comparing a value across multiple sources.
#[allow(dead_code)]
#[derive(Debug, Clone, serde::Serialize)]
pub struct ComparisonResult {
    /// Do the sources agree?
    pub agreement: bool,
    /// How close are the values? (0.0 = identical, higher = more divergent)
    pub divergence: f64,
    /// Details per source
    pub details: String,
}

/// Cross-source comparison report.
#[allow(dead_code)]
#[derive(Debug, Clone, Default, serde::Serialize)]
pub struct SourceComparison {
    pub bpm_agreement: Option<ComparisonResult>,
    pub key_agreement: Option<ComparisonResult>,
    pub beatgrid_agreement: Option<ComparisonResult>,
}

/// Complete analysis result for a single track.
#[allow(dead_code)]
#[derive(Debug, Clone, serde::Serialize)]
pub struct AnalysisResult {
    pub bpm: Option<AnalyzedValue<f64>>,
    pub key: Option<AnalyzedValue<String>>,
    pub energy: Option<AnalyzedValue<u8>>,
    pub danceability: Option<AnalyzedValue<u8>>,
    pub cues: Vec<AnalyzedCue>,
    pub beatgrid: Vec<AnalyzedBeat>,
    pub source_comparison: SourceComparison,
}

/// A beat position in the analyzed beatgrid.
#[allow(dead_code)]
#[derive(Debug, Clone, serde::Serialize)]
pub struct AnalyzedBeat {
    pub time_ms: u32,
    pub beat: u16,
    pub bpm: f64,
}

/// Existing analysis data from rekordbox/Serato/tags — passed to analyzers
/// so they can compare, reuse, or override intelligently.
#[allow(dead_code)]
#[derive(Debug, Clone, Default)]
pub struct ExistingData {
    pub rekordbox_bpm: Option<f64>,
    pub rekordbox_key: Option<String>,
    pub serato_bpm: Option<f64>,
    pub serato_key: Option<String>,
    pub tag_bpm: Option<f64>,
    pub tag_key: Option<String>,
    pub is_derivative: bool,
}
