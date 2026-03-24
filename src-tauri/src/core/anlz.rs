//! Rekordbox ANLZ file parsing — cues, beat grids, waveforms.
//!
//! Pure parsers for the ANLZ binary format (.DAT and .EXT files).
//! Also includes Serato GEOB tag readers for beat grid data.
//! No shared state — all functions take paths/data and return results.

use super::waveform::WaveformData;

// ── Types ───────────────────────────────────────────────────────

/// A cue point or loop from rekordbox ANLZ data.
#[derive(serde::Serialize, Clone)]
pub struct AnlzCuePoint {
    pub hot_cue: i32,
    pub time_ms: u32,
    pub loop_end_ms: u32,
    pub kind: String,
    pub color: String,
    pub label: String,
}

/// A beat grid entry from rekordbox ANLZ data.
#[derive(serde::Serialize, Clone)]
pub struct AnlzBeatEntry {
    pub beat: u16,
    pub bpm: f64,
    pub time_ms: u32,
}

/// All pre-analyzed data from rekordbox ANLZ files for a single track.
#[derive(serde::Serialize, Clone)]
pub struct AnlzData {
    pub cues: Vec<AnlzCuePoint>,
    pub beats: Vec<AnlzBeatEntry>,
    pub has_waveform: bool,
}

// ── ANLZ file parsing ───────────────────────────────────────────

/// Read all ANLZ sections from a file, returning (tag, header_len, raw_section_bytes).
pub fn read_anlz_sections(path: &str) -> Vec<([u8; 4], usize, Vec<u8>)> {
    let data = match std::fs::read(path) {
        Ok(d) => d,
        Err(_) => return vec![],
    };
    if data.len() < 28 || &data[0..4] != b"PMAI" {
        return vec![];
    }
    let mut sections = Vec::new();
    let mut offset = 28;
    while offset + 12 < data.len() {
        let mut tag = [0u8; 4];
        tag.copy_from_slice(&data[offset..offset + 4]);
        let hdr_len =
            u32::from_be_bytes(data[offset + 4..offset + 8].try_into().unwrap_or([0; 4]))
                as usize;
        let total_len =
            u32::from_be_bytes(data[offset + 8..offset + 12].try_into().unwrap_or([0; 4]))
                as usize;
        if total_len == 0 || total_len > data.len() - offset {
            break;
        }
        sections.push((tag, hdr_len, data[offset..offset + total_len].to_vec()));
        offset += total_len;
    }
    sections
}

/// Parse cue points from PCOB sections (DAT format — no colors/labels).
pub fn parse_pcob_cues(raw: &[u8], hdr_len: usize) -> Vec<AnlzCuePoint> {
    let mut cues = Vec::new();
    if raw.len() < hdr_len + 12 {
        return cues;
    }

    let mut off = hdr_len;
    while off + 40 <= raw.len() {
        if &raw[off..off + 4] != b"PCPT" {
            break;
        }
        let e_total =
            u32::from_be_bytes(raw[off + 8..off + 12].try_into().unwrap_or([0; 4])) as usize;
        if e_total == 0 || off + e_total > raw.len() {
            break;
        }

        let hot_cue = u32::from_be_bytes(raw[off + 12..off + 16].try_into().unwrap_or([0; 4]));
        let status = u32::from_be_bytes(raw[off + 16..off + 20].try_into().unwrap_or([0; 4]));
        let cue_type = u32::from_be_bytes(raw[off + 24..off + 28].try_into().unwrap_or([0; 4]));
        let time_ms = if off + 40 <= raw.len() {
            u32::from_be_bytes(raw[off + 36..off + 40].try_into().unwrap_or([0; 4]))
        } else {
            0
        };
        let loop_end = if off + 44 <= raw.len() {
            u32::from_be_bytes(raw[off + 40..off + 44].try_into().unwrap_or([0; 4]))
        } else {
            0
        };

        if status != 0 {
            cues.push(AnlzCuePoint {
                hot_cue: if hot_cue == 0 {
                    -1
                } else {
                    hot_cue as i32 - 1
                },
                time_ms,
                loop_end_ms: if cue_type == 2 { loop_end } else { 0 },
                kind: if cue_type == 2 {
                    "loop".into()
                } else {
                    "cue".into()
                },
                color: String::new(),
                label: String::new(),
            });
        }
        off += e_total;
    }
    cues
}

/// Parse beat grid from PQTZ section.
pub fn parse_pqtz_beats(raw: &[u8], hdr_len: usize) -> Vec<AnlzBeatEntry> {
    let mut beats = Vec::new();
    if raw.len() < hdr_len + 8 {
        return beats;
    }

    let entry_count = if hdr_len >= 24 {
        u32::from_be_bytes(raw[20..24].try_into().unwrap_or([0; 4])) as usize
    } else {
        0
    };

    for i in 0..entry_count {
        let e_off = hdr_len + i * 8;
        if e_off + 8 > raw.len() {
            break;
        }
        let beat = u16::from_be_bytes(raw[e_off..e_off + 2].try_into().unwrap_or([0; 2]));
        let tempo = u16::from_be_bytes(raw[e_off + 2..e_off + 4].try_into().unwrap_or([0; 2]));
        let time_ms = u32::from_be_bytes(raw[e_off + 4..e_off + 8].try_into().unwrap_or([0; 4]));
        beats.push(AnlzBeatEntry {
            beat,
            bpm: tempo as f64 / 100.0,
            time_ms,
        });
    }
    beats
}

/// Convert PWV5 waveform data (2 bytes per entry: height + color) into WaveformData.
pub fn parse_pwv5_to_waveform(wv_data: &[u8]) -> Option<WaveformData> {
    if wv_data.len() < 4 {
        return None;
    }

    let entry_count = wv_data.len() / 2;
    let target_points = 1200usize;
    let step = (entry_count as f32 / target_points as f32).max(1.0);

    let mut bass = Vec::with_capacity(target_points);
    let mut mid = Vec::with_capacity(target_points);
    let mut high = Vec::with_capacity(target_points);

    let mut i = 0.0f32;
    while (i as usize) < entry_count {
        let idx = (i as usize) * 2;
        if idx + 1 >= wv_data.len() {
            break;
        }

        let height = wv_data[idx] as f32 / 255.0;
        let color = wv_data[idx + 1];

        let r = if color > 128 {
            (color as f32 - 128.0) / 127.0
        } else {
            0.0
        };
        let g = if color > 64 && color <= 192 {
            (1.0 - ((color as f32 - 128.0).abs() / 64.0)).max(0.0)
        } else {
            0.0
        };
        let b = if color < 128 {
            (128.0 - color as f32) / 128.0
        } else {
            0.0
        };

        bass.push(height * r.max(0.15));
        mid.push(height * g.max(0.1));
        high.push(height * b.max(0.1));

        i += step;
    }

    if bass.is_empty() {
        return None;
    }

    let duration_secs = entry_count as f32 / 150.0;
    Some(WaveformData {
        bass,
        mid,
        high,
        duration_secs,
    })
}

// ── Serato GEOB readers ─────────────────────────────────────────

/// Read Serato beat grid from audio file GEOB tags.
pub fn load_serato_beats(file_path: &str) -> Option<Vec<AnlzBeatEntry>> {
    use lofty::prelude::*;
    let tagged = lofty::read_from_path(file_path).ok()?;
    let tag = tagged.primary_tag()?;

    for item in tag.items() {
        if let lofty::tag::ItemValue::Binary(data) = item.value() {
            let desc_needle = b"Serato BeatGrid";
            if let Some(pos) = data
                .windows(desc_needle.len())
                .position(|w| w == desc_needle)
            {
                let payload_start = data[pos..]
                    .iter()
                    .position(|&b| b == 0)
                    .map(|p| pos + p + 1)?;
                let payload = &data[payload_start..];
                if payload.len() < 6 {
                    return None;
                }
                let num_markers =
                    u32::from_be_bytes(payload[2..6].try_into().ok()?) as usize;
                let mut beats = Vec::new();
                let mut off = 6;
                let duration_secs = 300.0f64;

                for _ in 0..num_markers {
                    if off + 9 > payload.len() {
                        break;
                    }
                    let pos_secs =
                        f32::from_be_bytes(payload[off..off + 4].try_into().ok()?) as f64;
                    let bpm =
                        f32::from_be_bytes(payload[off + 4..off + 8].try_into().ok()?) as f64;
                    let _beats_till_next = payload[off + 8];
                    if bpm > 0.0 {
                        let beat_sec = 60.0 / bpm;
                        let mut t = pos_secs;
                        let mut beat_num = 1u16;
                        while t < duration_secs && beats.len() < 5000 {
                            beats.push(AnlzBeatEntry {
                                beat: beat_num,
                                bpm,
                                time_ms: (t * 1000.0) as u32,
                            });
                            t += beat_sec;
                            beat_num = if beat_num >= 4 { 1 } else { beat_num + 1 };
                        }
                    }
                    off += 9;
                }
                // Terminal marker
                if off + 8 <= payload.len() {
                    let _term_pos =
                        f32::from_be_bytes(payload[off..off + 4].try_into().ok()?);
                    let term_bpm =
                        f32::from_be_bytes(payload[off + 4..off + 8].try_into().ok()?) as f64;
                    if term_bpm > 0.0 && beats.is_empty() {
                        let beat_sec = 60.0 / term_bpm;
                        let mut t = 0.0;
                        let mut beat_num = 1u16;
                        while t < duration_secs && beats.len() < 5000 {
                            beats.push(AnlzBeatEntry {
                                beat: beat_num,
                                bpm: term_bpm,
                                time_ms: (t * 1000.0) as u32,
                            });
                            t += beat_sec;
                            beat_num = if beat_num >= 4 { 1 } else { beat_num + 1 };
                        }
                    }
                }
                if !beats.is_empty() {
                    return Some(beats);
                }
            }
        }
    }
    None
}

/// Read Serato autotags (BPM, key) from audio file GEOB tags.
pub fn load_serato_autotags(file_path: &str) -> Option<(f64, String)> {
    use lofty::prelude::*;
    let tagged = lofty::read_from_path(file_path).ok()?;
    let tag = tagged.primary_tag()?;

    for item in tag.items() {
        if let lofty::tag::ItemValue::Binary(data) = item.value() {
            let desc_needle = b"Serato Autotags";
            if let Some(pos) = data
                .windows(desc_needle.len())
                .position(|w| w == desc_needle)
            {
                let payload_start = data[pos..]
                    .iter()
                    .position(|&b| b == 0)
                    .map(|p| pos + p + 1)?;
                let payload = &data[payload_start..];
                if payload.len() < 4 {
                    return None;
                }
                let rest = &payload[2..];
                let parts: Vec<&[u8]> = rest.splitn(4, |&b| b == 0).collect();
                let bpm: f64 = std::str::from_utf8(parts.first()?)
                    .ok()?
                    .parse()
                    .ok()?;
                let key = std::str::from_utf8(parts.get(1)?).ok()?.to_string();
                return Some((bpm, key));
            }
        }
    }
    None
}
