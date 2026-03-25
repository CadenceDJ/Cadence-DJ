//! Cadence audio analyzer — BPM, key, energy, cues, beatgrid.
//!
//! Design principles:
//! - Reuse first: prefer rekordbox/Serato data when available and trusted
//! - Confidence always: every result has confidence + source + reasoning
//! - Never auto-write: results flow through enrichment.rs as suggestions
//! - Derivative-aware: remixes/edits get special handling
//! - Clean-room: all custom Rust, no GPL/LGPL dependencies

// Sub-modules will be added in later phases:
// pub mod bpm;         // Phase 2
// pub mod key;         // Phase 3
// pub mod energy;      // Phase 4
// pub mod cues;        // Phase 5
// pub mod beatgrid;    // Phase 6
// pub mod confidence;  // Phase 7

// ── Core types ──────────────────────────────────────────────────

/// The source of an analysis value.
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
#[derive(Debug, Clone, serde::Serialize)]
pub struct AnalyzedCue {
    pub time_ms: u32,
    pub label: String,
    pub cue_type: CueType,
    pub confidence: f64,
    pub reasoning: String,
}

/// Result of comparing a value across multiple sources.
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
#[derive(Debug, Clone, Default, serde::Serialize)]
pub struct SourceComparison {
    pub bpm_agreement: Option<ComparisonResult>,
    pub key_agreement: Option<ComparisonResult>,
    pub beatgrid_agreement: Option<ComparisonResult>,
}

/// Complete analysis result for a single track.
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
#[derive(Debug, Clone, serde::Serialize)]
pub struct AnalyzedBeat {
    pub time_ms: u32,
    pub beat: u16,
    pub bpm: f64,
}

/// Existing analysis data from rekordbox/Serato/tags — passed to analyzers
/// so they can compare, reuse, or override intelligently.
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
