# Cadence Analyzer — Full Game Plan

## Context for executor

You are working in `/Users/nadim/Projects/Cadence-Rust/`. This is a Tauri 2 desktop app (Rust backend + TypeScript/React frontend). The DJ library management app "Cadence" currently reads analysis data from rekordbox and Serato but cannot perform its own audio analysis. We are building a premium in-app analyzer that beats the competitor Lexicon on accuracy, trust, and workflow quality.

Read `docs/analyzer-strategy.md` first — it contains the full competitive analysis, current state audit, Lexicon DB benchmark data, and architecture design.

---

## Mindset

Think as:
- **CTO** — clean architecture, no tech debt, acquisition-clean IP, no GPL dependencies
- **Chief Designer** — calm, premium, trustworthy UX; confidence is visible, never auto-write
- **CEO** — this analyzer is the product differentiator; it must feel better than Lexicon on day one
- **CMO** — every analysis result tells a story: "we analyzed it, here's why we trust this value"
- **Head of Product** — ecosystem-aware reuse is the killer feature; we work WITH rekordbox/Serato, not against them

---

## Strategic rules

- **Reuse first** — if rekordbox/Serato already analyzed a track well, show that value with a "verified" badge, don't re-analyze
- **Confidence always** — every analysis value has: confidence (0-1), source (Computed/Rekordbox/Serato/AcoustID/Reused), and reasoning (plain text explaining WHY)
- **Never auto-write** — all results are suggestions shown as diffs with per-field toggles (enrichment.rs pattern already built)
- **Derivative-aware** — remixes, edits, bootlegs get special handling; don't overwrite remix cues with original-track analysis
- **Clean-room only** — no decompiling, no copying Lexicon code, no GPL/LGPL analysis libraries; all custom Rust
- **Benchmark before build** — measure against ground truth before writing analyzer code

---

## Technical constraints

- All analyzer code goes in `src-tauri/src/core/analyzer/` (new module)
- Reuse the existing `symphonia` decode pipeline from `waveform.rs` — extract shared decode helpers
- Reuse the existing `rustfft` FFT from `waveform.rs` — share FFT infrastructure
- No Python dependencies, no C/C++ bridges, no Essentia/aubio runtime deps
- DO use Essentia/aubio/librosa as offline reference implementations to validate accuracy
- All analysis results flow through the existing `enrichment.rs` suggestion pipeline
- Analysis cache uses the existing `analysis.db` SQLite database (see `db.rs`)
- Keep each analyzer module under 500 lines
- Every analyzer module must have unit tests with real tracks from `~/Music/rekordbox_bak/`

---

## Architecture

```
src-tauri/src/core/
├── analyzer/
│   ├── mod.rs              # AnalyzerPipeline trait, orchestrator, shared decode
│   ├── bpm.rs              # BPM detection (onset → autocorrelation → spectral flux)
│   ├── key.rs              # Key detection (chromagram → Krumhansl-Schmuckler profiles)
│   ├── energy.rs           # Energy classification (RMS + spectral centroid + onset density)
│   ├── cues.rs             # Structural cue generation (novelty → segmentation → labeling)
│   ├── beatgrid.rs         # Beatgrid construction from detected beats
│   └── confidence.rs       # Cross-source comparison + confidence scoring
├── waveform.rs             # (existing — extract shared decode into analyzer/mod.rs)
├── fingerprint.rs          # (existing)
├── acoustid.rs             # (existing)
├── enrichment.rs           # (existing — all analysis feeds into this)
├── anlz.rs                 # (existing)
└── serato.rs               # (existing)
```

### Core types (define in analyzer/mod.rs)

```rust
pub struct AnalyzedValue<T> {
    pub value: T,
    pub confidence: f64,          // 0.0-1.0
    pub source: AnalysisSource,
    pub reasoning: String,
}

pub enum AnalysisSource {
    Computed,       // Cadence analyzed from audio
    Rekordbox,      // Read from rekordbox ANLZ/DB
    Serato,         // Read from Serato tags
    AcoustID,       // From AcoustID lookup
    Reused,         // Verified match between sources
    Manual,         // User-set value
}

pub struct AnalysisResult {
    pub bpm: Option<AnalyzedValue<f64>>,
    pub key: Option<AnalyzedValue<String>>,
    pub energy: Option<AnalyzedValue<u8>>,
    pub cues: Vec<AnalyzedCue>,
    pub beatgrid: Vec<BeatEntry>,
    pub source_comparison: SourceComparison,
}

pub struct AnalyzedCue {
    pub time_ms: u32,
    pub label: String,           // "Start", "Drop #1", "Breakdown", "Build", "Outro"
    pub cue_type: CueType,
    pub confidence: f64,
    pub reasoning: String,       // "energy spike +8dB, spectral width increase"
}

pub struct SourceComparison {
    pub bpm_agreement: Option<ComparisonResult>,
    pub key_agreement: Option<ComparisonResult>,
    pub cue_overlap: Option<ComparisonResult>,
}
```

---

## Execution order

### Phase 0: Benchmark framework (do this FIRST)
**Goal:** Measurement before implementation.

1. Create `scripts/analyzer-benchmark.py`
2. Read Lexicon DB (`~/Library/Application Support/lexicon/main.db`) — extract BPM, key, energy, cues, tempo markers for benchmark tracks
3. Read rekordbox DB (via existing sqlcipher path) — extract BPM, key, cues, beatgrid for same tracks
4. Select 50 benchmark tracks spanning: house/techno (10), hip-hop/trap (10), DnB (10), vocal/pop (10), ambient (5), DJ edits (5)
5. Output comparison CSV: `docs/benchmark-baseline.csv`
6. This CSV becomes the ground truth for all subsequent analyzer accuracy testing

**Deliverable:** `scripts/analyzer-benchmark.py` + `docs/benchmark-baseline.csv`
**Verify:** CSV has 50 rows with Lexicon BPM, rekordbox BPM, key, energy, cue count for each track

### Phase 1: Shared decode + analyzer scaffold
**Goal:** Extract shared audio decode from waveform.rs, create analyzer module structure.

1. Extract `decode_to_mono_f32(file_path) -> (Vec<f32>, u32 sample_rate)` from `waveform.rs` into `analyzer/mod.rs`
2. Refactor `waveform.rs` to call the shared decode function
3. Define core types: `AnalyzedValue<T>`, `AnalysisSource`, `AnalysisResult`, `AnalyzedCue`
4. Create `AnalyzerPipeline` trait with `fn analyze(file_path: &str, existing: &ExistingData) -> AnalysisResult`
5. Stub out `bpm.rs`, `key.rs`, `energy.rs`, `cues.rs`, `beatgrid.rs`, `confidence.rs`
6. Wire `mod.rs` into `src-tauri/src/core/mod.rs`

**Deliverable:** Compiling analyzer module scaffold, waveform.rs still works identically
**Verify:** `cargo build`, `cargo test` — all existing tests pass, waveform analysis unchanged

### Phase 1.5: Waveform V2 upgrade
**Goal:** Upgrade waveform analysis to beat Lexicon's resolution, spectral color, and rendering performance.

**Backend (waveform.rs):**
1. Increase target slices from 1200 → 3200 (match Lexicon minimum)
2. Split from 3 bands to 5: sub (0-60Hz), bass (60-250Hz), low-mid (250-1kHz), high-mid (1-4kHz), high (4kHz+)
3. Add spectral centroid computation per slice (weighted average of bin frequencies by magnitude)
4. Add RMS dB per slice for perceptual loudness
5. Return `WaveformDataV2` while maintaining backward compat with `WaveformData`
6. Update cache format — version-tag new caches so old caches are automatically re-analyzed

**Frontend (LibraryPanel.tsx WaveformBar):**
1. Switch color mapping from amplitude-based → spectral-centroid-based
   - Low centroid (bass-heavy) = red/orange
   - Mid centroid (melodic) = green/yellow
   - High centroid (bright) = cyan/blue
2. Keep the bar height = amplitude (unchanged)
3. The result: color tells WHAT frequencies are playing, height tells HOW LOUD
4. This matches how rekordbox, Serato, and Lexicon color their waveforms — DJs expect it

**Do NOT change in this phase:**
- Zoom behavior (already works)
- ANLZ reuse path (keep as-is, just map old 3-band data to new colors)
- Contour lines and mirrored rendering (keep)

**Deliverable:** Waveform now displays 3200 slices with spectral color. Side-by-side comparison with Lexicon screenshot should show comparable quality.
**Verify:** Load the same track in both Cadence and Lexicon. Visually compare waveform shape, color transitions, and resolution. The colors should roughly correspond (bass-heavy drops = warm, breakdowns with melody = cooler).

### Phase 2: BPM detection
**Goal:** Detect BPM from audio with confidence scoring.

Algorithm:
1. Decode to mono (shared function)
2. Compute onset strength function via spectral flux (diff between consecutive STFT frames)
3. Autocorrelation of onset function → find dominant period
4. Convert period to BPM, search 60-200 BPM range
5. Validate with spectral method (FFT of onset function → dominant frequency)
6. If both methods agree within ±0.5 BPM → high confidence
7. Compare against rekordbox/Serato BPM if available → agreement boosts confidence
8. Return `AnalyzedValue<f64>` with confidence and reasoning

**Deliverable:** `analyzer/bpm.rs` with `detect_bpm(samples: &[f32], sample_rate: u32) -> AnalyzedValue<f64>`
**Verify:** Run on 50 benchmark tracks, compare against ground truth. Target: ±0.1 BPM on 90%+ of steady-tempo tracks.
**Test:** Unit tests with real tracks from `~/Music/rekordbox_bak/`

### Phase 3: Key detection
**Goal:** Detect musical key with Camelot notation.

Algorithm:
1. Compute chromagram (12-bin pitch class profile) from STFT
2. Correlate against Krumhansl-Schmuckler major/minor key profiles (24 profiles total)
3. Best match = detected key, correlation strength = confidence
4. Convert to Camelot wheel notation (e.g., "8A" = Am)
5. Compare against existing tag/rekordbox key → agreement boosts confidence
6. Flag when sources disagree: "rekordbox says Am, analyzed as Cm — review recommended"

**Deliverable:** `analyzer/key.rs` with `detect_key(samples: &[f32], sample_rate: u32) -> AnalyzedValue<String>`
**Verify:** Run on benchmark set. Target: >85% agreement with rekordbox keys.

### Phase 4: Energy analysis
**Goal:** Multi-dimensional energy/mood scoring.

Algorithm:
1. Compute from existing FFT data (reuse waveform analysis):
   - **RMS loudness** — overall energy level
   - **Spectral centroid** — brightness/darkness
   - **Onset density** — rhythmic activity (onsets per second)
   - **Dynamic range** — loudness variation
2. Weighted composite → energy score 0-10
3. Compare against Lexicon's energy scores from benchmark CSV

**Deliverable:** `analyzer/energy.rs`
**Verify:** Correlation with Lexicon energy scores on benchmark set

### Phase 5: Structural cue generation
**Goal:** Auto-generate meaningful cues (Start, Drop, Breakdown, Build, Outro).

Algorithm:
1. Compute novelty function (self-similarity matrix → diagonal novelty)
2. Peak detection on novelty → segment boundaries
3. Classify each segment by energy profile:
   - Low→High transition = "Build"
   - Energy peak = "Drop"
   - Energy dip = "Breakdown"
   - First significant onset = "Start"
   - Final energy decline = "Outro / Fade-out"
4. Compare against rekordbox/Lexicon cue positions from ANLZ/DB
5. Generate `AnalyzedCue` with label, confidence, and reasoning

**Deliverable:** `analyzer/cues.rs`
**Verify:** Compare generated cue positions against Lexicon's previewCues. Target: cue positions within ±2 seconds of Lexicon equivalent.

### Phase 6: Beatgrid generation
**Goal:** Construct phase-accurate beatgrid from audio.

Algorithm:
1. Use BPM from Phase 2
2. Onset detection → find downbeat candidates
3. Track beats forward/backward from strongest onset
4. Handle tempo changes: detect when autocorrelation period shifts
5. Compare against rekordbox ANLZ beatgrid (already parsed in anlz.rs)

**Deliverable:** `analyzer/beatgrid.rs`
**Verify:** Phase accuracy within ±10ms vs rekordbox beatgrid on benchmark set

### Phase 7: Ecosystem comparison + confidence engine
**Goal:** Cross-reference all sources, produce final trust report.

1. `confidence.rs` — compare Cadence analysis vs rekordbox vs Serato vs AcoustID
2. Agreement = boost confidence, disagreement = flag for review
3. Smart reuse: if rekordbox BPM matches Cadence within ±0.1, keep rekordbox value (preserves user's existing beatgrid)
4. Generate `SourceComparison` for UI display

**Deliverable:** `analyzer/confidence.rs`

### Phase 8: Tauri command integration + UI
**Goal:** Wire analyzers to frontend.

1. Add Tauri commands: `analyze_track`, `analyze_batch`, `get_analysis_status`
2. Analysis queue with progress reporting
3. Results flow through `enrichment.rs` as suggestions
4. Frontend: analysis panel showing per-field values with confidence badges and source labels
5. "Analyze" button on track detail, bulk "Analyze All" in library toolbar

---

## What NOT to do

- Do not touch UI until Phase 7+ is complete
- Do not refactor unrelated code
- Do not add Python/C dependencies
- Do not auto-write any analysis results — always go through enrichment suggestion pipeline
- Do not override rekordbox/Serato data without user confirmation
- Do not build a separate analysis database — use existing `analysis.db`
- Do not start coding analyzers before the benchmark framework exists (Phase 0)

---

## Lexicon competitive intelligence (from their DB on this machine)

Already captured in `docs/analyzer-strategy.md`. Key numbers:
- 48,900 tracks, BPM on all, key on 99.8%
- Auto-cues: Start/Drop #1/Breakdown #1/Drop #2/End with color coding (yellow/red/blue/violet)
- 207,789 tempo markers (~4.2 per track, supporting variable BPM)
- Energy on 24% of tracks (0-10 scale)
- Waveform previewCues: JSON array of [time, color] landmarks
- Track.data stores import source linkage (e.g., `{"rekordbox": {"trackId": 263458554}}`)

---

## Waveform Deep-Dive: Lexicon's Build vs Cadence's Current vs Target

### How Lexicon does it (reverse-engineered from their DB + screenshot)

**Storage format:** Pre-rendered **WebP images** stored as BLOBs in the `Waveform` table.
- Dimensions: **3200 x 30 pixels**, RGBA
- Average size: ~26KB per track (WebP compression)
- 44,173 of 48,900 tracks have waveform data
- `iteration` column tracks analysis version (0 = original, 1 = re-analyzed)

**Encoding scheme:**
- **X axis** = timeline: 3200 pixels across the full track duration (~2.7 pixels per second for a 20min track, ~10px/sec for a 5min track)
- **Y axis** = amplitude: 30 pixels, bottom-up (y=29 = base, y=0 = peak). The waveform fills from bottom up — louder sections have content reaching higher rows
- **Alpha channel** = amplitude envelope: 0 = silent, 255 = full amplitude. This is the waveform "shape" — rows with higher alpha are louder
- **RGB channels** = spectral color: encodes the dominant frequency character at each time slice
  - **Red/Orange** (R>200, G<100): bass-heavy, kick-dominant sections (most of the waveform for electronic music)
  - **Green** (G>200, R<150): mid-range dominant, vocal/melodic sections, breakdowns
  - **Yellow/Amber** (R>200, G>200): bright, full-spectrum sections
  - **Violet** mentioned in previewCues but rare in pixel data

**previewCues field:** JSON array of `[time_seconds, color_name]` — these are the structural landmark cues:
```json
[[0.081, "yellow"], [108.468, "red"], [265.242, "blue"], [336.855, "red"], [414.274, "violet"]]
```
Maps to: Start (yellow) → Drop #1 (red) → Breakdown #1 (blue) → Drop #2 (red) → End (violet)

**What this means architecturally:**
- Lexicon pre-renders the waveform as an image at analysis time, not at display time
- The UI just stretches/scrolls the WebP — zero compute at render time
- Color is baked in — no real-time spectral calculation
- Resolution is fixed at 3200 samples — adequate for overview but not for zoomed-in editing
- 1,512 unique color clusters observed — smooth continuous color mapping, not discrete bands

### How Cadence does it currently (waveform.rs + LibraryPanel.tsx)

**Backend (Rust):**
- Decodes to mono f32 via `symphonia`
- 4096-pt FFT with Hann window, ~1200 time slices
- 3-band energy extraction: bass (0-250Hz with 60Hz sub-bass weighted 60/40), mid (250-4000Hz), high (4000Hz+)
- 99th-percentile normalization per band
- Returns `WaveformData { bass: Vec<f32>, mid: Vec<f32>, high: Vec<f32>, duration_secs, source }`
- Caches to JSON on disk (`~/Library/Application Support/Cadence/waveforms/`)
- Can reuse rekordbox ANLZ PWV5 waveform data (source="anlz")

**Frontend (Canvas):**
- Canvas-based rendering with ResizeObserver
- DPR-aware (retina support)
- Centered mirrored waveform — bars extend up and down from center line
- Combined amplitude envelope: `bass + mid*0.65 + high*0.4`
- Energy-based color mapping:
  - amp < 0.33 → green (40,170,35) → (150,220,20)
  - amp 0.33-0.6 → yellow/amber (150,220,20) → (230,150,20)
  - amp > 0.6 → orange/red (230,150,20) → (255,50,45)
- Smoothing: 3-point weighted average (0.2, 0.6, 0.2)
- Contour line along top edge for definition
- Supports zoom with center tracking

**Current limitations:**
1. **Only 1200 time slices** — Lexicon has 3200. Noticeable at high zoom.
2. **3 bands only** — bass/mid/high is coarse. No sub-bass isolation, no upper-mid detail.
3. **Color from amplitude only** — Cadence colors by loudness (green=quiet, red=loud). Lexicon colors by frequency content (red=bassy, green=melodic). Lexicon's approach is more useful for DJs because a quiet bass section still shows as warm-colored.
4. **No structural landmarks** — Lexicon's previewCues give instant section navigation. Cadence has nothing.
5. **JSON cache is heavy** — 1200 floats × 3 bands × 4 bytes ≈ 14.4KB per track as JSON (~5KB compressed). Lexicon's WebP is ~26KB but contains visual-ready data.
6. **Re-renders every frame** — Cadence redraws the canvas on every React re-render cycle. Lexicon just blits a pre-rendered image.
7. **No waveform in zoomed detail view** — Cadence has one overview waveform. Lexicon has both overview and detailed zoomed strip.

### How Cadence's waveform should beat Lexicon

| Dimension | Lexicon | Cadence Target | Why better |
|-----------|---------|---------------|------------|
| **Resolution** | 3200 fixed | 3200 overview + dynamic detail (up to 44100/hop for zoomed) | Infinite zoom without pixelation |
| **Bands** | Single color channel (spectral average) | 5-band: sub (0-60Hz), bass (60-250Hz), low-mid (250-1kHz), high-mid (1-4kHz), high (4kHz+) | Richer spectral information, better for genre identification |
| **Color mapping** | Spectral content → RGB (baked) | Spectral content → RGB (real-time from band data) | Can change color scheme, highlight specific bands, show "bass-only" or "vocal-only" views |
| **Rendering** | Pre-rendered WebP, stretched | Hybrid: pre-rendered overview strip + real-time detail canvas | Best of both: fast overview + detailed zoom |
| **Structural cues** | previewCues JSON array | Full AnalyzedCue objects with labels, confidence, reasoning | Not just "where" but "why" — "Drop #1: energy spike +8dB at bar 33" |
| **Zoom** | Fixed resolution, pixelates | Multi-resolution: overview (3200), medium (6400), detail (hop-level) | Smooth zoom transitions, no pixel artifacts |
| **Stereo** | Mono only | Optional L/R split view | Pro DJs can see stereo field |
| **Cache** | WebP blob in SQLite | Binary format: `[u8; bands × slices]` + metadata header | Smaller, faster to parse, band-separable |
| **Source indicator** | None | "ANLZ" / "FFT" / "CACHE" badge (already built in dev mode) | Trust: user knows where the waveform came from |

### Waveform architecture upgrade

**Backend changes (waveform.rs):**

```rust
pub struct WaveformDataV2 {
    // 5-band spectral data at 3200 time slices
    pub sub_bass: Vec<f32>,    // 0-60 Hz
    pub bass: Vec<f32>,        // 60-250 Hz
    pub low_mid: Vec<f32>,     // 250-1000 Hz
    pub high_mid: Vec<f32>,    // 1000-4000 Hz
    pub high: Vec<f32>,        // 4000+ Hz
    pub duration_secs: f32,
    pub source: String,
    pub sample_rate: u32,
    // Pre-computed derived data
    pub amplitude_envelope: Vec<f32>,       // combined energy per slice
    pub spectral_centroid: Vec<f32>,        // dominant frequency per slice (for color)
    pub rms_db: Vec<f32>,                   // loudness in dB per slice
}
```

**Key algorithm changes:**
1. **Increase to 3200 slices** (match Lexicon's resolution minimum)
2. **5-band split** instead of 3: sub (0-60), bass (60-250), low-mid (250-1k), high-mid (1-4k), high (4k+)
3. **Spectral centroid per slice** — weighted average frequency, used for color mapping (low centroid = warm/red, high centroid = cool/blue)
4. **RMS in dB** — logarithmic loudness for more perceptually accurate display
5. **Multi-resolution cache** — store 3200-slice overview + keep ability to re-analyze at higher resolution for zoom

**Frontend color mapping (spectral, not amplitude):**
```typescript
// Color by spectral centroid (dominant frequency), NOT by loudness
// This is how Lexicon does it and it's more useful for DJs
function spectralColor(centroid: number, bands: BandValues): [number, number, number] {
  // centroid is normalized 0-1 (0 = pure sub-bass, 1 = pure high)
  if (centroid < 0.15) {
    // Sub-bass dominant → deep red/orange
    return [220, 50 + centroid * 200, 10];
  } else if (centroid < 0.35) {
    // Bass/low-mid → orange/amber
    const t = (centroid - 0.15) / 0.2;
    return [240, 100 + t * 120, 10 + t * 20];
  } else if (centroid < 0.55) {
    // Mid-range → green/yellow (vocals, melodic content)
    const t = (centroid - 0.35) / 0.2;
    return [150 - t * 100, 200 + t * 40, 30 + t * 30];
  } else if (centroid < 0.75) {
    // High-mid → cyan/teal
    const t = (centroid - 0.55) / 0.2;
    return [40, 180 + t * 40, 100 + t * 100];
  } else {
    // High → blue/white
    const t = (centroid - 0.75) / 0.25;
    return [60 + t * 140, 160 + t * 80, 200 + t * 55];
  }
}
```

**Why spectral color > amplitude color:**
- A quiet breakdown with a bassline still looks warm/red (useful: DJ sees "bass is still there")
- A loud hi-hat section looks cool/blue (useful: DJ sees "energy is in the highs")
- Lexicon uses this approach and DJs are accustomed to it from rekordbox/Serato
- Cadence's current "green = quiet, red = loud" is less informative — you already see loudness from the bar height

### Waveform rendering modes (future, Phase 8+)

| Mode | Description | When |
|------|-------------|------|
| **Overview** | Full-track strip, 3200 slices, spectral color | Default in deck |
| **Detail** | Zoomed section, higher resolution, beat-aligned | When user zooms or scrubs |
| **Stacked** | 5 separate band lanes (sub/bass/low-mid/high-mid/high) | Analysis view |
| **Stereo** | L/R split waveform | Pro mode toggle |
| **Energy** | Amplitude-colored (current style) | Toggle option |
| **Spectrogram** | Full STFT spectrogram (time × frequency × energy) | Power user / analysis view |

---

## Success criteria

| Metric | Target |
|--------|--------|
| BPM accuracy | ±0.1 BPM on 90%+ of steady-tempo tracks |
| Key accuracy | >85% agreement with rekordbox ground truth |
| Cue placement | Within ±2s of Lexicon equivalent positions |
| Beatgrid phase | Within ±10ms of rekordbox beatgrid |
| Analysis speed | <5s per track (BPM + key + energy) |
| Confidence coverage | 100% of results have confidence + source + reasoning |
| Zero auto-writes | All results go through enrichment suggestion pipeline |

---

## Primary task: Phase 0

Start with Phase 0 (benchmark framework). Do not proceed to Phase 1 until Phase 0 is complete and the benchmark CSV exists.

Shadow task: While building the benchmark script, also create the `analyzer/mod.rs` scaffold with the core type definitions (no implementation, just types and traits). This is safe because it touches zero existing files.
