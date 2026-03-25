# Cadence Analyzer Strategy — Clean-Room Competitive Plan

## A. Cadence Current Analyzer State

### What exists today (src-tauri/src/core/)

| Module | Capability | Status |
|--------|-----------|--------|
| `waveform.rs` | 3-band FFT (bass/mid/high), ~1200 slices, 4096-pt FFT, Hann window, 99th-percentile normalization | **Working** |
| `anlz.rs` | rekordbox ANLZ binary parser — PCOB cues, PCO2 extended cues (color/label), PQTZ/PQT2 beatgrid, PWV5 waveform reuse | **Working** |
| `fingerprint.rs` | Chromaprint via `rusty-chromaprint`, AcoustID-compatible compressed fingerprint | **Working** |
| `acoustid.rs` | AcoustID API lookup, result caching (SQLite), derivative detection (duration + filename markers), confidence capping | **Working** |
| `enrichment.rs` | Suggestion storage, per-field confidence, preview→apply workflow, immutable audit trail | **Working** |
| `serato.rs` | Serato GEOB tag parsing (beat grid, cues) | **Working** |
| `rekordbox.rs` | rekordbox `master.db` reader (SQLite + sqlcipher) | **Working** |

### Dependencies
- **symphonia** — audio decoding (MP3, AAC, FLAC, WAV, AIFF)
- **rustfft** — FFT analysis
- **rusty-chromaprint** — audio fingerprinting
- **lofty** — ID3/tag reading
- **rusqlite (bundled-sqlcipher)** — rekordbox DB + analysis cache

### What Cadence does NOT have yet
- **No BPM detection** — reads rekordbox/Serato BPM but cannot compute from scratch
- **No key detection** — reads existing key tags only
- **No energy/mood analysis** — no spectral energy classifier
- **No auto-cue generation** — reads rekordbox cues but doesn't create new ones
- **No beatgrid generation** — reads ANLZ beats only
- **No phrase analysis** — no structural segmentation
- **No dynamic BPM** — no variable-tempo detection

---

## B. Lexicon Feature Benchmark (from public docs + observable DB)

### Lexicon DB on this machine: 48,900 tracks

| Feature | Lexicon Behavior | Evidence |
|---------|-----------------|----------|
| **BPM** | Full BPM analysis, stored as REAL | 48,900 tracks with BPM, avg 126.3 |
| **Beatgrid** | Per-track tempo markers (`Tempomarker` table) | 207,789 entries — ~4.2 markers per track (supports variable BPM) |
| **Key** | Musical key detection (Camelot/Open Key notation) | 48,820 tracks with key values |
| **Energy** | Integer 0-10 scale | 11,724 tracks scored (24%) — likely only runs on analyzed subset |
| **Danceability** | Integer 0-10 scale | Stored per-track in `Track` table |
| **Happiness** | Integer 0-10 scale | Stored per-track |
| **Popularity** | Integer 0-10 scale | Stored per-track |
| **Cue generation** | Auto-generated structural cues: Start, Drop #1, Breakdown #1, Drop #2, End/Fade-out | 45,827 cue entries with semantic names + colors (yellow/red/blue/violet) |
| **Waveform** | Binary waveform data + `previewCues` (JSON array of [time, color] landmarks) | 44,173 tracks with waveform data |
| **Fingerprint** | Stored in `fingerprint` column | Available but sparse in sample |
| **Phrase analysis** | Not observable as separate table — may be encoded in waveform `previewCues` | previewCues = structural markers at cue positions |
| **beatshiftCase** | Letter code (B, D, etc.) — likely beatgrid correction category | Present on all sampled tracks |
| **Import source tracking** | `importSource` field + `data` JSON with provider-specific IDs (e.g., `rekordbox.trackId`) | Tracks linkage to source DJ app |

### Lexicon's observable strengths
1. **Structural cue generation** — auto-names cues as "Start", "Drop #1", "Breakdown #1", "Drop #2", "End/Fade-out" with color coding
2. **Variable BPM** via tempo marker table (not just single BPM)
3. **Multiple mood/energy dimensions** (energy, danceability, happiness, popularity)
4. **Waveform preview cues** — lightweight JSON array for quick display
5. **Source tracking** — knows which DJ app each track came from

### Lexicon's observable limitations (from public docs)
1. **No dynamic BPM analysis** — manual BPM changepoints only
2. **Analysis can conflict with rekordbox** — docs warn to "analyze only Phrase" when syncing to avoid overriding beatgrids
3. **Energy coverage is partial** — only 24% of tracks have energy scores
4. **No confidence/provenance** — no visible confidence scores on analysis results
5. **No derivative awareness** — no remix/edit/bootleg detection in analysis pipeline

---

## C. Analyzer Gaps — Where Cadence Should Win

### Tier 1: Must-have (blocks premium positioning)

| Gap | Why it matters | Cadence advantage angle |
|-----|---------------|----------------------|
| **BPM detection** | DJs need accurate BPM for every track, not just imported ones | Transparent confidence + ecosystem-aware: show "rekordbox says 128.0 (verified)" vs "analyzed: 127.8 (high confidence)" |
| **Key detection** | Harmonic mixing is core workflow | Show Camelot + Open Key + confidence; flag disagreements with existing tags |
| **Beatgrid generation** | Required for mixing precision | Generate from audio, compare against rekordbox/Serato beatgrid, flag discrepancies |
| **Auto-cue generation** | Lexicon's killer feature — structural cues (Start, Drop, Breakdown, End) | More transparent: show WHY each cue was placed (energy spike, spectral shift, transient density change) |

### Tier 2: Differentiators (Cadence beats Lexicon)

| Gap | Why it matters | Cadence advantage angle |
|-----|---------------|----------------------|
| **Confidence scoring** | No competitor shows analysis confidence | Every result shows confidence %, source, and fallback reason |
| **Ecosystem-aware reuse** | Lexicon warns about rekordbox conflicts | Smart reuse: "rekordbox BPM 128.0 matches our analysis 128.02 — keeping rekordbox value" |
| **Derivative intelligence** | Already started in acoustid.rs | Extend to analysis: don't overwrite remix cues with original-track analysis |
| **Energy/mood with transparency** | Lexicon has energy but no explanation | "Energy: 8/10 — based on RMS loudness profile, spectral centroid, and onset density" |
| **Variable BPM detection** | Lexicon has markers but docs say "no dynamic BPM" | Detect tempo changes automatically, flag transitions |

### Tier 3: Strategic moat (acquisition attractiveness)

| Gap | Competitive value |
|-----|------------------|
| **Analysis audit trail** | Already built in enrichment.rs — no competitor has this |
| **Per-field provenance** | "BPM: rekordbox, Key: analyzed, Energy: computed" |
| **Batch analysis with progress** | Premium UX: progress, pause/resume, priority queue |
| **Cross-library validation** | "Your rekordbox and Serato BPMs disagree on 47 tracks" |

---

## D. Recommended Cadence Analyzer Architecture

### Design principles
1. **Reuse first** — if rekordbox/Serato already analyzed it well, don't re-analyze
2. **Confidence always** — every value has a confidence score and source label
3. **Never auto-write** — all results shown as suggestions with per-field toggles (already built)
4. **Modular analyzers** — each domain (BPM, key, energy, cues) is an independent module
5. **Ecosystem-aware** — compare results across sources, flag disagreements

### Architecture

```
src-tauri/src/core/
├── analyzer/
│   ├── mod.rs              # AnalyzerPipeline trait + orchestrator
│   ├── bpm.rs              # BPM detection (onset, autocorrelation, spectral flux)
│   ├── key.rs              # Key detection (chromagram → key profiles)
│   ├── energy.rs           # Energy classification (RMS, spectral centroid, onset density)
│   ├── cues.rs             # Structural cue generation (segmentation → labeling)
│   ├── beatgrid.rs         # Beatgrid construction from detected beats
│   ├── phrase.rs           # Phrase/section detection (future)
│   └── confidence.rs       # Confidence scoring + cross-source comparison
├── waveform.rs             # (existing) 3-band FFT waveform
├── fingerprint.rs          # (existing) Chromaprint
├── acoustid.rs             # (existing) AcoustID + derivative detection
├── enrichment.rs           # (existing) Suggestion pipeline + audit trail
├── anlz.rs                 # (existing) rekordbox ANLZ parser
└── serato.rs               # (existing) Serato data parser
```

### AnalysisResult struct

```rust
pub struct AnalysisResult {
    pub bpm: Option<AnalyzedValue<f64>>,
    pub key: Option<AnalyzedValue<String>>,
    pub energy: Option<AnalyzedValue<u8>>,         // 0-10
    pub danceability: Option<AnalyzedValue<u8>>,    // 0-10
    pub cues: Vec<AnalyzedCue>,
    pub beatgrid: Vec<BeatEntry>,
    pub source_comparison: SourceComparison,        // cross-ecosystem report
}

pub struct AnalyzedValue<T> {
    pub value: T,
    pub confidence: f64,          // 0.0 - 1.0
    pub source: AnalysisSource,   // Computed, Rekordbox, Serato, AcoustID, Reused
    pub reasoning: String,        // "onset autocorrelation peak at 128.02 BPM, SNR 14.2dB"
}

pub struct AnalyzedCue {
    pub time_ms: u32,
    pub label: String,            // "Drop #1", "Breakdown", "Build", "Outro"
    pub cue_type: CueType,       // Structural, Energy, Manual
    pub confidence: f64,
    pub reasoning: String,        // "energy spike +8dB at bar 33, spectral width increase"
}

pub struct SourceComparison {
    pub bpm_agreement: Option<ComparisonResult>,
    pub key_agreement: Option<ComparisonResult>,
    pub beatgrid_agreement: Option<ComparisonResult>,
}
```

### Open-source analysis stack

| Domain | Recommended approach | Library |
|--------|---------------------|---------|
| **BPM** | Onset detection → autocorrelation → spectral flux confirmation | Custom Rust (using existing `rustfft`) |
| **Key** | Chromagram extraction → Krumhansl-Schmuckler key profiles | Custom Rust (using existing `rustfft` for STFT) |
| **Energy** | RMS loudness + spectral centroid + onset density → weighted composite | Custom Rust (reuse waveform FFT data) |
| **Structural cues** | Novelty function (spectral flux self-similarity) → peak detection → labeling | Custom Rust |
| **Beatgrid** | Onset detection → tempo estimation → beat tracking | Custom Rust |

**Why custom Rust over Essentia/aubio/librosa:**
- **No Python dependency** — Cadence is a native Tauri app, Python bridge adds 200MB+ and complexity
- **No C/C++ bridge** — aubio/Essentia require C compilation, fragile on macOS
- **Reuse existing FFT** — waveform.rs already decodes and runs FFT on every track
- **Performance** — Rust-native analysis will be faster than any bridge
- **Control** — custom analyzers mean custom confidence scoring and reasoning

**BUT: validate against Essentia/aubio/librosa as reference implementations during development.** Run the same tracks through Python-based tools to benchmark accuracy, then implement equivalent algorithms in Rust.

---

## E. Benchmark Plan (Local Tracks, Observable Outputs Only)

### Test set
Select 50 tracks from your rekordbox library spanning:
- 10 house/techno (steady BPM, clear structure)
- 10 hip-hop/trap (variable BPM, sparse beats)
- 10 drum & bass (fast BPM, complex rhythms)
- 10 vocal/pop (strong key, predictable structure)
- 5 ambient/downtempo (unusual structure)
- 5 DJ edits/remixes (derivative detection test)

### What to measure

| Metric | Cadence (current) | Lexicon | Cadence (target) |
|--------|-------------------|---------|------------------|
| BPM accuracy vs. rekordbox ground truth | N/A (no detector) | Read from Lexicon DB | ±0.05 BPM on steady-tempo tracks |
| Key accuracy vs. rekordbox/manual | N/A (no detector) | Read from Lexicon DB | >90% agreement with rekordbox |
| Cue placement quality | N/A (no generator) | Read from Lexicon DB previewCues | Structurally meaningful + labeled |
| Beatgrid precision | ANLZ reuse only | Tempomarker table | Phase-accurate within 10ms |
| Energy scoring correlation | N/A | Read from Lexicon DB | Correlate with manual energy assessment |
| Analysis speed (per track) | Waveform: ~2-3s | Unknown | BPM+key+energy: <5s per track |
| Derivative detection | Filename + duration only | None visible | Fingerprint + filename + duration + metadata |
| Confidence reporting | None | None | Every value has confidence + reasoning |

### Benchmark execution steps
1. Export the 50-track list with file paths
2. Query Lexicon DB for BPM, key, energy, cues, tempo markers for each track
3. Query rekordbox DB for the same tracks (ANLZ data)
4. Compare Lexicon vs. rekordbox where both exist — this reveals Lexicon's accuracy profile
5. Use this as the baseline to beat

### Benchmark script location
`scripts/analyzer-benchmark.py` — reads Lexicon DB + rekordbox DB, produces comparison CSV

---

## F. Best Next Implementation Step

### Recommended: **BPM detection module** (`src-tauri/src/core/analyzer/bpm.rs`)

**Why BPM first:**
1. Highest DJ workflow value — every track needs accurate BPM
2. Foundation for beatgrid and structural cue generation
3. Most benchmarkable — easy to compare against rekordbox/Lexicon ground truth
4. Reuses existing audio decode pipeline from `waveform.rs`
5. Enables the "ecosystem comparison" story immediately ("rekordbox says 128, Cadence analyzed 128.02")

**Approach:**
1. Reuse `symphonia` decode + mono downmix from `waveform.rs` (extract shared decode function)
2. Onset detection via spectral flux (difference between consecutive FFT frames — data already computed for waveform)
3. Autocorrelation of onset function → dominant period → BPM
4. Validate with spectral method (frequency-domain tempo estimation)
5. Return `AnalyzedValue<f64>` with confidence based on autocorrelation peak strength

**Validation:** Run on the 50-track benchmark set, compare against rekordbox BPM as ground truth. Target: ±0.1 BPM on 90%+ of steady-tempo tracks.

**Do not start coding yet.** First step is to create the benchmark script that extracts ground truth from rekordbox + Lexicon, so you have a measurement framework before writing any analyzer code.

---

## Decision Summary

| Decision | Rationale |
|----------|-----------|
| Custom Rust analyzers over library bindings | Native performance, no Python/C dependency, control over confidence |
| BPM first, then key, then energy, then cues | Dependency order + highest standalone value |
| Benchmark framework before implementation | Measure before you build — scientific approach |
| Reuse rekordbox/Serato data as default | Only re-analyze when quality is suspect or data is missing |
| Confidence + provenance on everything | No competitor does this — Cadence's unique trust signal |
| Never auto-write | Already built in enrichment.rs — extend to all analysis |

### What makes this acquisition-attractive
- **Clean IP** — all custom Rust, no GPL/LGPL analysis library dependencies
- **Trust UX** — confidence scoring is a unique selling point no competitor has
- **Ecosystem integration** — works WITH rekordbox/Serato rather than replacing them
- **Audit trail** — enterprise-grade provenance tracking already built
- **Derivative awareness** — understands DJ workflow (remixes, edits, bootlegs) in a way no competitor does
