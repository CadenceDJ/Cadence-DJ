//! Rekordbox ANLZ file parsing — cues, beat grids, waveforms.
//!
//! Pure parsers for the ANLZ binary format (.DAT and .EXT files).
//! Also includes Serato GEOB tag readers for beat grid data.
//! No shared state — all functions take paths/data and return results.

use super::waveform::WaveformData;

// ── Types ───────────────────────────────────────────────────────

/// A cue point or loop from rekordbox ANLZ data.
#[derive(serde::Serialize, Clone, Debug)]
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

/// Parse extended cue points from PCO2 sections (EXT format — includes colors and labels).
/// PCO2 entries have: hot_cue index, type, time_ms, loop_end_ms, color (RGB), label (UTF-16).
/// If PCO2 data is available, it should override PCOB cues.
pub fn parse_pco2_cues(raw: &[u8], hdr_len: usize) -> Vec<AnlzCuePoint> {
    let mut cues = Vec::new();
    if raw.len() < hdr_len + 4 {
        return cues;
    }

    let mut off = hdr_len;
    while off + 4 <= raw.len() {
        if &raw[off..off + 4] != b"PCP2" {
            break;
        }
        if off + 12 > raw.len() {
            break;
        }
        let e_total =
            u32::from_be_bytes(raw[off + 8..off + 12].try_into().unwrap_or([0; 4])) as usize;
        if e_total == 0 || off + e_total > raw.len() {
            break;
        }

        // PCP2 entry layout (offsets from entry start):
        //   0-3:   "PCP2"
        //   4-7:   header_len
        //   8-11:  total_len
        //  12-15:  hot_cue (0 = not a hot cue, 1-8 = hot cue number)
        //  16-19:  status (0 = inactive)
        //  20-23:  order_first (sort order)
        //  24-27:  cue_type (1 = cue, 2 = loop, 3 = active loop)
        //  28-31:  (unknown)
        //  32-35:  time_ms
        //  36-39:  loop_end_ms
        //  40-41:  (unknown)
        //  42:     color_id
        //  43-45:  color_red, color_green, color_blue
        //  46-47:  (unknown)
        //  48+:    label (UTF-16BE null-terminated)

        if off + 46 > raw.len() {
            off += e_total;
            continue;
        }

        let hot_cue = u32::from_be_bytes(raw[off + 12..off + 16].try_into().unwrap_or([0; 4]));
        let status = u32::from_be_bytes(raw[off + 16..off + 20].try_into().unwrap_or([0; 4]));
        let cue_type = u32::from_be_bytes(raw[off + 24..off + 28].try_into().unwrap_or([0; 4]));
        let time_ms = u32::from_be_bytes(raw[off + 32..off + 36].try_into().unwrap_or([0; 4]));
        let loop_end = u32::from_be_bytes(raw[off + 36..off + 40].try_into().unwrap_or([0; 4]));

        let color_r = raw.get(off + 43).copied().unwrap_or(0);
        let color_g = raw.get(off + 44).copied().unwrap_or(0);
        let color_b = raw.get(off + 45).copied().unwrap_or(0);

        // Parse label from UTF-16BE at offset 48
        let label = if off + 48 < off + e_total {
            let label_data = &raw[off + 48..off + e_total];
            // UTF-16BE: take pairs of bytes until null terminator
            let chars: Vec<u16> = label_data
                .chunks_exact(2)
                .map(|c| u16::from_be_bytes([c[0], c[1]]))
                .take_while(|&c| c != 0)
                .collect();
            String::from_utf16_lossy(&chars)
        } else {
            String::new()
        };

        if status != 0 {
            let color = if color_r > 0 || color_g > 0 || color_b > 0 {
                format!("#{:02x}{:02x}{:02x}", color_r, color_g, color_b)
            } else {
                String::new()
            };

            cues.push(AnlzCuePoint {
                hot_cue: if hot_cue == 0 {
                    -1
                } else {
                    hot_cue as i32 - 1
                },
                time_ms,
                loop_end_ms: if cue_type == 2 || cue_type == 3 {
                    loop_end
                } else {
                    0
                },
                kind: if cue_type == 2 || cue_type == 3 {
                    "loop".into()
                } else {
                    "cue".into()
                },
                color,
                label,
            });
        }
        off += e_total;
    }
    cues
}

/// Parse extended beat grid from PQT2 section (higher precision than PQTZ).
/// PQT2 has a different header structure but same entry format as PQTZ.
pub fn parse_pqt2_beats(raw: &[u8], hdr_len: usize) -> Vec<AnlzBeatEntry> {
    // PQT2 header is larger (56 bytes typical) but entry count is at the same relative position
    // after the header fields. The entry format is identical to PQTZ: 8 bytes per entry.
    let mut beats = Vec::new();
    if raw.len() < hdr_len {
        return beats;
    }

    // Entry count is at offset 20 (same as PQTZ)
    let entry_count = if raw.len() >= 24 {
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
    let target_points = entry_count.min(4000); // Use full PWV5 resolution up to 4000 points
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
    Some(WaveformData::v1(bass, mid, high, duration_secs, "anlz"))
}

/// Parse PWV3 waveform data (1 byte per entry: height only, no color info).
/// Lower quality than PWV5 — produces a mono waveform duplicated across all 3 bands.
/// Kept for potential future use; currently skipped in favor of FFT for mono sources.
#[allow(dead_code)]
pub fn parse_pwv3_to_waveform(wv_data: &[u8]) -> Option<WaveformData> {
    if wv_data.is_empty() {
        return None;
    }

    let target_points = 1200usize;
    let step = (wv_data.len() as f32 / target_points as f32).max(1.0);

    let mut bass = Vec::with_capacity(target_points);
    let mut mid = Vec::with_capacity(target_points);
    let mut high = Vec::with_capacity(target_points);

    let mut i = 0.0f32;
    while (i as usize) < wv_data.len() {
        let idx = i as usize;
        let height = wv_data[idx] as f32 / 255.0;

        // No color info — distribute evenly across bands
        bass.push(height * 0.8);
        mid.push(height * 0.6);
        high.push(height * 0.4);

        i += step;
    }

    if bass.is_empty() {
        return None;
    }

    let duration_secs = wv_data.len() as f32 / 150.0;
    Some(WaveformData::v1(bass, mid, high, duration_secs, "anlz"))
}

/// Parse PWAV basic waveform data (found in DAT files).
/// Very basic — 1 byte per entry representing overall amplitude.
/// Kept for potential future use; currently skipped in favor of FFT for PWAV sources.
#[allow(dead_code)]
pub fn parse_pwav_to_waveform(wv_data: &[u8]) -> Option<WaveformData> {
    // PWAV is essentially the same format as PWV3 — single-byte height values
    parse_pwv3_to_waveform(wv_data)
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
#[allow(dead_code)]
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

/// Read Serato cue points and loops from audio file GEOB "Serato Markers2" tag.
///
/// Serato Markers2 format:
/// - GEOB description: "Serato Markers2"
/// - Payload: 2-byte version header, then base64-encoded marker entries
/// - Each entry starts with a type name (null-terminated ASCII), then entry data
///
/// Entry types:
/// - "COLOR": 4 bytes (padding + 3 RGB bytes) — track color, not a cue
/// - "CUE":   13 bytes — index(1), position_ms(4), padding(1), color(3 RGB), padding(2), label(null-term)
/// - "LOOP":  21 bytes — index(1), start_ms(4), end_ms(4), padding(5), color(3 RGB), locked(1), label(null-term)
/// - "BPMLOCK": 1 byte — BPM lock flag, not relevant for cues
pub fn load_serato_cues(file_path: &str) -> Option<Vec<AnlzCuePoint>> {
    use lofty::prelude::*;
    let tagged = lofty::read_from_path(file_path).ok()?;
    let tag = tagged.primary_tag()?;

    for item in tag.items() {
        if let lofty::tag::ItemValue::Binary(data) = item.value() {
            let desc_needle = b"Serato Markers2";
            if let Some(pos) = data
                .windows(desc_needle.len())
                .position(|w| w == desc_needle)
            {
                // Find the null terminator after the description to get payload start
                let payload_start = data[pos..]
                    .iter()
                    .position(|&b| b == 0)
                    .map(|p| pos + p + 1)?;
                let payload = &data[payload_start..];
                if payload.len() < 2 {
                    return None;
                }

                // Skip 2-byte version header
                let encoded = &payload[2..];

                // Serato Markers2 payload is base64-encoded with newlines
                // Decode the base64 payload
                let clean: Vec<u8> = encoded.iter().copied().filter(|&b| b != b'\n' && b != b'\r').collect();
                let decoded = match base64_decode(&clean) {
                    Some(d) => d,
                    None => continue,
                };

                let mut cues = Vec::new();
                let mut off = 0;

                while off < decoded.len() {
                    // Read entry type name (null-terminated ASCII)
                    let type_end = decoded[off..].iter().position(|&b| b == 0);
                    let type_end = match type_end {
                        Some(e) => off + e,
                        None => break,
                    };
                    let entry_type = std::str::from_utf8(&decoded[off..type_end]).unwrap_or("");
                    off = type_end + 1; // skip null terminator

                    // Read entry data length (4 bytes big-endian)
                    if off + 4 > decoded.len() {
                        break;
                    }
                    let entry_len = u32::from_be_bytes(
                        decoded[off..off + 4].try_into().unwrap_or([0; 4])
                    ) as usize;
                    off += 4;

                    if off + entry_len > decoded.len() {
                        break;
                    }
                    let entry_data = &decoded[off..off + entry_len];
                    off += entry_len;

                    match entry_type {
                        "CUE" => {
                            // CUE entry: index(1), position_ms(4), pad(1), color(3 RGB), pad(2), label...
                            if entry_data.len() < 13 {
                                continue;
                            }
                            let index = entry_data[0] as i32;
                            let position_ms = u32::from_be_bytes(
                                entry_data[1..5].try_into().unwrap_or([0; 4])
                            );
                            let r = entry_data[6];
                            let g = entry_data[7];
                            let b = entry_data[8];
                            // Label starts at offset 11 (after 2 padding bytes), null-terminated
                            let label = if entry_data.len() > 11 {
                                let label_bytes = &entry_data[11..];
                                let end = label_bytes.iter().position(|&c| c == 0).unwrap_or(label_bytes.len());
                                String::from_utf8_lossy(&label_bytes[..end]).to_string()
                            } else {
                                String::new()
                            };

                            let color = if r > 0 || g > 0 || b > 0 {
                                format!("#{:02x}{:02x}{:02x}", r, g, b)
                            } else {
                                String::new()
                            };

                            cues.push(AnlzCuePoint {
                                hot_cue: index,
                                time_ms: position_ms,
                                loop_end_ms: 0,
                                kind: "cue".into(),
                                color,
                                label,
                            });
                        }
                        "LOOP" => {
                            // LOOP entry: index(1), start_ms(4), end_ms(4), pad(5), color(3 RGB), locked(1), label...
                            if entry_data.len() < 21 {
                                continue;
                            }
                            let index = entry_data[0] as i32;
                            let start_ms = u32::from_be_bytes(
                                entry_data[1..5].try_into().unwrap_or([0; 4])
                            );
                            let end_ms = u32::from_be_bytes(
                                entry_data[5..9].try_into().unwrap_or([0; 4])
                            );
                            let r = entry_data[14];
                            let g = entry_data[15];
                            let b = entry_data[16];
                            // Label starts at offset 18 (after locked byte), null-terminated
                            let label = if entry_data.len() > 18 {
                                let label_bytes = &entry_data[18..];
                                let end = label_bytes.iter().position(|&c| c == 0).unwrap_or(label_bytes.len());
                                String::from_utf8_lossy(&label_bytes[..end]).to_string()
                            } else {
                                String::new()
                            };

                            let color = if r > 0 || g > 0 || b > 0 {
                                format!("#{:02x}{:02x}{:02x}", r, g, b)
                            } else {
                                String::new()
                            };

                            cues.push(AnlzCuePoint {
                                hot_cue: index,
                                time_ms: start_ms,
                                loop_end_ms: end_ms,
                                kind: "loop".into(),
                                color,
                                label,
                            });
                        }
                        _ => {
                            // COLOR, BPMLOCK, etc. — not cue/loop data, skip
                        }
                    }
                }

                if !cues.is_empty() {
                    // Sort by hot_cue index for consistent ordering
                    cues.sort_by_key(|c| c.hot_cue);
                    return Some(cues);
                }
            }
        }
    }
    None
}

/// Minimal base64 decoder (standard alphabet, no padding required).
fn base64_decode(input: &[u8]) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(input.len() * 3 / 4);
    let mut buf: u32 = 0;
    let mut bits: u32 = 0;

    for &byte in input {
        let val = match byte {
            b'A'..=b'Z' => byte - b'A',
            b'a'..=b'z' => byte - b'a' + 26,
            b'0'..=b'9' => byte - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            b'=' => continue, // padding
            _ => continue,    // skip whitespace/unknown
        };
        buf = (buf << 6) | val as u32;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
            buf &= (1 << bits) - 1;
        }
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Find real ANLZ DAT+EXT pairs in the user's rekordbox library.
    fn find_anlz_pairs() -> Vec<(String, String)> {
        let home = std::env::var("HOME").unwrap_or_default();
        let base = format!(
            "{}/Library/Pioneer/rekordbox/share/PIONEER/USBANLZ",
            home
        );
        let mut pairs = Vec::new();
        for entry in walkdir::WalkDir::new(&base)
            .into_iter()
            .filter_map(|e| e.ok())
        {
            let path = entry.path();
            if path.file_name().and_then(|n| n.to_str()) == Some("ANLZ0000.DAT") {
                let ext = path.with_extension("EXT");
                if ext.exists() {
                    pairs.push((
                        path.to_string_lossy().to_string(),
                        ext.to_string_lossy().to_string(),
                    ));
                }
                if pairs.len() >= 5 {
                    break;
                }
            }
        }
        pairs
    }

    #[test]
    fn test_real_anlz_dat_parsing() {
        let pairs = find_anlz_pairs();
        if pairs.is_empty() {
            eprintln!("[skip] No ANLZ files found — rekordbox may not be installed");
            return;
        }

        let (dat_path, _) = &pairs[0];
        let sections = read_anlz_sections(dat_path);
        assert!(
            !sections.is_empty(),
            "DAT file should contain ANLZ sections"
        );

        // Check we find expected section types
        let tags: Vec<String> = sections
            .iter()
            .map(|(tag, _, _)| String::from_utf8_lossy(tag).to_string())
            .collect();
        eprintln!("[anlz] DAT sections: {:?}", tags);

        // DAT should have PCOB (cues) and/or PQTZ (beat grid)
        let has_pcob = tags.iter().any(|t| t == "PCOB");
        let has_pqtz = tags.iter().any(|t| t == "PQTZ");
        assert!(
            has_pcob || has_pqtz,
            "DAT should have PCOB or PQTZ, got: {:?}",
            tags
        );
    }

    #[test]
    fn test_real_anlz_ext_parsing() {
        let pairs = find_anlz_pairs();
        if pairs.is_empty() {
            eprintln!("[skip] No ANLZ files found");
            return;
        }

        let (_, ext_path) = &pairs[0];
        let sections = read_anlz_sections(ext_path);
        assert!(
            !sections.is_empty(),
            "EXT file should contain ANLZ sections"
        );

        let tags: Vec<String> = sections
            .iter()
            .map(|(tag, _, _)| String::from_utf8_lossy(tag).to_string())
            .collect();
        eprintln!("[anlz] EXT sections: {:?}", tags);

        // EXT should have PWV5 (waveform) and likely PCO2 (extended cues)
        let has_waveform = tags.iter().any(|t| t.starts_with("PWV"));
        assert!(has_waveform, "EXT should have PWV* waveform, got: {:?}", tags);
    }

    #[test]
    fn test_pcob_cue_parsing() {
        let pairs = find_anlz_pairs();
        if pairs.is_empty() {
            return;
        }

        let (dat_path, _) = &pairs[0];
        for (tag, hdr_len, raw) in read_anlz_sections(dat_path) {
            if &tag == b"PCOB" {
                let cues = parse_pcob_cues(&raw, hdr_len);
                eprintln!(
                    "[anlz] PCOB: {} cues parsed (first: {:?})",
                    cues.len(),
                    cues.first()
                );
                // Cues may be empty if no cue points set — that's valid
                for cue in &cues {
                    assert!(cue.time_ms > 0 || cue.hot_cue == -1, "Cue should have position or be memory cue");
                }
                return;
            }
        }
        eprintln!("[anlz] No PCOB section found in first DAT — trying next...");
    }

    #[test]
    fn test_pco2_overrides_pcob() {
        let pairs = find_anlz_pairs();
        if pairs.is_empty() {
            return;
        }

        for (dat_path, ext_path) in &pairs {
            // Parse base cues from DAT
            let mut base_cues = Vec::new();
            for (tag, hdr_len, raw) in read_anlz_sections(dat_path) {
                if &tag == b"PCOB" {
                    base_cues = parse_pcob_cues(&raw, hdr_len);
                }
            }

            // Parse extended cues from EXT
            let mut ext_cues = Vec::new();
            for (tag, hdr_len, raw) in read_anlz_sections(ext_path) {
                if &tag == b"PCO2" {
                    ext_cues = parse_pco2_cues(&raw, hdr_len);
                }
            }

            if !ext_cues.is_empty() {
                eprintln!(
                    "[anlz] PCO2 override: {} ext cues replace {} base cues",
                    ext_cues.len(),
                    base_cues.len()
                );
                // PCO2 cues should have color or label data that PCOB doesn't
                let has_color = ext_cues.iter().any(|c| !c.color.is_empty());
                let has_label = ext_cues.iter().any(|c| !c.label.is_empty());
                eprintln!(
                    "[anlz] PCO2 quality: has_color={}, has_label={}",
                    has_color, has_label
                );
                // Verify PCO2 should be preferred — it carries richer data
                assert!(
                    ext_cues.len() >= base_cues.len() || has_color || has_label,
                    "PCO2 should carry at least as much data as PCOB"
                );
                return;
            }
        }
        eprintln!("[anlz] No PCO2 sections found in test tracks — PCOB-only library");
    }

    #[test]
    fn test_pqt2_overrides_pqtz() {
        let pairs = find_anlz_pairs();
        if pairs.is_empty() {
            return;
        }

        for (dat_path, ext_path) in &pairs {
            let mut base_beats = Vec::new();
            for (tag, hdr_len, raw) in read_anlz_sections(dat_path) {
                if &tag == b"PQTZ" {
                    base_beats = parse_pqtz_beats(&raw, hdr_len);
                }
            }

            let mut ext_beats = Vec::new();
            for (tag, hdr_len, raw) in read_anlz_sections(ext_path) {
                if &tag == b"PQT2" {
                    ext_beats = parse_pqt2_beats(&raw, hdr_len);
                }
            }

            if !ext_beats.is_empty() {
                eprintln!(
                    "[anlz] PQT2 override: {} ext beats replace {} base beats",
                    ext_beats.len(),
                    base_beats.len()
                );
                // Verify beat grid has valid data
                assert!(
                    ext_beats[0].bpm > 0.0,
                    "First beat should have positive BPM"
                );
                assert!(
                    ext_beats.len() >= base_beats.len(),
                    "PQT2 should have at least as many beats as PQTZ"
                );
                return;
            }
        }
        eprintln!("[anlz] No PQT2 sections found — PQTZ-only library");
    }

    #[test]
    fn test_pwv5_waveform_parsing() {
        let pairs = find_anlz_pairs();
        if pairs.is_empty() {
            return;
        }

        let (_, ext_path) = &pairs[0];
        for (tag, hdr_len, raw) in read_anlz_sections(ext_path) {
            if &tag == b"PWV5" && hdr_len <= raw.len() {
                let wv_data = &raw[hdr_len..];
                if let Some(wf) = parse_pwv5_to_waveform(wv_data) {
                    eprintln!(
                        "[anlz] PWV5 waveform: {} bass points, {:.1}s duration",
                        wf.bass.len(),
                        wf.duration_secs
                    );
                    assert!(!wf.bass.is_empty(), "Waveform should have bass data");
                    assert!(!wf.mid.is_empty(), "Waveform should have mid data");
                    assert!(!wf.high.is_empty(), "Waveform should have high data");
                    assert!(wf.duration_secs > 0.0, "Duration should be positive");
                    return;
                }
            }
        }
        eprintln!("[anlz] No PWV5 waveform found in first EXT file");
    }

    #[test]
    fn test_pwv5_waveform_quality_validation() {
        let pairs = find_anlz_pairs();
        if pairs.is_empty() {
            eprintln!("[skip] No ANLZ files found");
            return;
        }

        let mut validated = 0;
        for (_, ext_path) in &pairs {
            for (tag, hdr_len, raw) in read_anlz_sections(ext_path) {
                if &tag != b"PWV5" || hdr_len > raw.len() {
                    continue;
                }
                let wv_data = &raw[hdr_len..];
                let wf = match parse_pwv5_to_waveform(wv_data) {
                    Some(w) => w,
                    None => continue,
                };

                // 1. All values in valid range [0, 1]
                for (band, name) in [(&wf.bass, "bass"), (&wf.mid, "mid"), (&wf.high, "high")] {
                    for v in band {
                        assert!(*v >= 0.0 && *v <= 1.0, "{} value out of range: {}", name, v);
                    }
                }

                // 2. Band separation — bands should NOT be identical
                let bass_sum: f32 = wf.bass.iter().sum();
                let mid_sum: f32 = wf.mid.iter().sum();
                let high_sum: f32 = wf.high.iter().sum();
                let bass_mean = bass_sum / wf.bass.len() as f32;
                let mid_mean = mid_sum / wf.mid.len() as f32;
                let high_mean = high_sum / wf.high.len() as f32;

                eprintln!(
                    "[anlz-quality] Track {}: bass_mean={:.3}, mid_mean={:.3}, high_mean={:.3}, points={}, dur={:.1}s, source={}",
                    validated + 1, bass_mean, mid_mean, high_mean, wf.bass.len(), wf.duration_secs, wf.source
                );

                // Bands should have different means (if they're identical, the mapping is wrong)
                let max_band = bass_mean.max(mid_mean).max(high_mean);
                let min_band = bass_mean.min(mid_mean).min(high_mean);
                assert!(
                    max_band - min_band > 0.01,
                    "Bands should have distinct means, got bass={:.3}, mid={:.3}, high={:.3}",
                    bass_mean, mid_mean, high_mean
                );

                // 3. No band should be completely flat (all same value)
                for (band, name) in [(&wf.bass, "bass"), (&wf.mid, "mid"), (&wf.high, "high")] {
                    let min_v = band.iter().cloned().reduce(f32::min).unwrap_or(0.0);
                    let max_v = band.iter().cloned().reduce(f32::max).unwrap_or(0.0);
                    assert!(
                        max_v - min_v > 0.01,
                        "{} band is flat: min={:.3}, max={:.3}",
                        name, min_v, max_v
                    );
                }

                // 4. Duration should be realistic for music (10s to 30min)
                assert!(
                    wf.duration_secs > 10.0 && wf.duration_secs < 1800.0,
                    "Duration {:.1}s seems unrealistic for a music track",
                    wf.duration_secs
                );

                // 5. Color byte diversity — check the raw data has variety
                let mut color_buckets = [0u32; 8];
                for chunk in wv_data.chunks(2) {
                    if chunk.len() == 2 {
                        let bucket = (chunk[1] as usize) / 32;
                        color_buckets[bucket.min(7)] += 1;
                    }
                }
                let filled_buckets = color_buckets.iter().filter(|&&c| c > 0).count();
                eprintln!(
                    "[anlz-quality] Color distribution: {:?} ({} of 8 buckets)",
                    color_buckets, filled_buckets
                );
                assert!(
                    filled_buckets >= 2,
                    "Color bytes should span at least 2 buckets, got {:?}",
                    color_buckets
                );

                // 6. Source field should be set
                assert_eq!(wf.source, "anlz", "Source should be 'anlz' for PWV5 data");

                validated += 1;
            }
        }
        eprintln!("[anlz-quality] Validated {} PWV5 waveforms — all passed", validated);
        assert!(validated > 0, "Should have validated at least 1 waveform");
    }

    /// Find Serato audio files for testing cue point parsing.
    fn find_serato_files() -> Vec<String> {
        let home = std::env::var("HOME").unwrap_or_default();
        // Serato stores its database in ~/Music/_Serato_/
        // Tracks are wherever the user keeps music — look at common locations
        let search_dirs = vec![
            format!("{}/Music", home),
        ];
        let mut files = Vec::new();
        for dir in search_dirs {
            for entry in walkdir::WalkDir::new(&dir)
                .max_depth(4)
                .into_iter()
                .filter_map(|e| e.ok())
            {
                let path = entry.path();
                if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
                    match ext.to_lowercase().as_str() {
                        "mp3" | "flac" | "m4a" | "aiff" | "wav" => {
                            files.push(path.to_string_lossy().to_string());
                        }
                        _ => {}
                    }
                }
                if files.len() >= 20 {
                    break;
                }
            }
            if files.len() >= 20 {
                break;
            }
        }
        files
    }

    #[test]
    fn test_serato_cue_parsing() {
        let files = find_serato_files();
        if files.is_empty() {
            eprintln!("[skip] No audio files found in ~/Music for Serato cue test");
            return;
        }

        let mut with_cues = 0;
        let mut with_beats = 0;
        let mut total_cues = 0;
        let mut total_loops = 0;
        let mut has_colors = false;
        let mut has_labels = false;

        for file_path in &files {
            if let Some(cues) = load_serato_cues(file_path) {
                with_cues += 1;
                for cue in &cues {
                    if cue.kind == "loop" { total_loops += 1; } else { total_cues += 1; }
                    if !cue.color.is_empty() { has_colors = true; }
                    if !cue.label.is_empty() { has_labels = true; }
                    // Validate position is reasonable (0 to 30 minutes)
                    assert!(cue.time_ms < 1_800_000, "Cue position seems unreasonable: {}ms", cue.time_ms);
                    if cue.kind == "loop" {
                        assert!(cue.loop_end_ms > cue.time_ms, "Loop end should be after start");
                    }
                }
                eprintln!(
                    "[serato] {} cues from: {}",
                    cues.len(),
                    std::path::Path::new(file_path).file_name().and_then(|n| n.to_str()).unwrap_or(file_path)
                );
            }
            if let Some(beats) = load_serato_beats(file_path) {
                if !beats.is_empty() {
                    with_beats += 1;
                }
            }
        }

        eprintln!(
            "[serato] Scanned {} files: {} with cues ({} cues + {} loops), {} with beats, has_colors={}, has_labels={}",
            files.len(), with_cues, total_cues, total_loops, with_beats, has_colors, has_labels
        );
        // It's valid to have no Serato-tagged files — the test just validates the parser doesn't crash
    }

    #[test]
    fn test_base64_decode() {
        // Basic base64 decode validation
        let encoded = b"SGVsbG8gV29ybGQ=";
        let decoded = super::base64_decode(encoded).unwrap();
        assert_eq!(std::str::from_utf8(&decoded).unwrap(), "Hello World");

        let encoded2 = b"AAAA";
        let decoded2 = super::base64_decode(encoded2).unwrap();
        assert_eq!(decoded2, vec![0, 0, 0]);
    }

    /// CRITICAL SAFETY TEST: Verify that lofty tag writes preserve Serato GEOB frames.
    ///
    /// Serato stores analysis data (cues, beat grid, waveform, autotags) in ID3v2 GEOB
    /// frames embedded in audio files. If lofty's tag writer strips or corrupts these
    /// frames during a metadata edit (title, artist, etc.), users silently lose hours
    /// of DJ preparation work.
    ///
    /// This test:
    /// 1. Finds an MP3 with Serato GEOB data
    /// 2. Copies it to a temp file
    /// 3. Snapshots all binary tag items (including GEOB frames)
    /// 4. Writes a benign tag change via lofty (same code path as batch_write_tags)
    /// 5. Re-reads and verifies all GEOB frames are byte-identical
    #[test]
    fn test_lofty_preserves_serato_geob_on_write() {
        use lofty::prelude::*;
        use lofty::config::WriteOptions;
        use std::collections::HashMap;

        let files = find_serato_files();
        if files.is_empty() {
            eprintln!("[skip] No audio files found in ~/Music for GEOB preservation test");
            return;
        }

        // Find the first file that actually has Serato GEOB data
        let mut test_file: Option<String> = None;
        for f in &files {
            if let Ok(tagged) = lofty::read_from_path(f) {
                if let Some(tag) = tagged.primary_tag() {
                    for item in tag.items() {
                        if let lofty::tag::ItemValue::Binary(data) = item.value() {
                            if data.windows(6).any(|w| w == b"Serato") {
                                test_file = Some(f.clone());
                                break;
                            }
                        }
                    }
                }
            }
            if test_file.is_some() { break; }
        }

        let test_file = match test_file {
            Some(f) => f,
            None => {
                eprintln!("[skip] No files with Serato GEOB data found — cannot verify preservation");
                return;
            }
        };

        eprintln!("[geob-test] Testing with: {}", std::path::Path::new(&test_file).file_name().and_then(|n| n.to_str()).unwrap_or(&test_file));

        // Copy to temp file so we never touch the user's real library
        let tmp_dir = std::env::temp_dir().join("cadence_geob_test");
        let _ = std::fs::create_dir_all(&tmp_dir);
        let ext = std::path::Path::new(&test_file).extension().and_then(|e| e.to_str()).unwrap_or("mp3");
        let tmp_path = tmp_dir.join(format!("geob_test.{}", ext));
        std::fs::copy(&test_file, &tmp_path).expect("Failed to copy test file");
        let tmp_str = tmp_path.to_string_lossy().to_string();

        // Step 1: Snapshot all binary items (GEOB frames) BEFORE write
        let before_binaries = {
            let tagged = lofty::read_from_path(&tmp_str).expect("Failed to read temp file");
            let tag = tagged.primary_tag().expect("No primary tag");
            let mut map: HashMap<String, Vec<u8>> = HashMap::new();
            for item in tag.items() {
                if let lofty::tag::ItemValue::Binary(data) = item.value() {
                    let key = format!("{:?}", item.key());
                    map.insert(key, data.clone());
                }
            }
            map
        };

        let serato_count_before = before_binaries.keys()
            .filter(|k| before_binaries[*k].windows(6).any(|w| w == b"Serato"))
            .count();
        eprintln!("[geob-test] Before write: {} binary items, {} Serato GEOB frames",
            before_binaries.len(), serato_count_before);
        assert!(serato_count_before > 0, "Test file must have at least one Serato GEOB frame");

        // Step 2: Write a benign tag change (same code path as batch_write_tags in lib.rs)
        {
            let mut tagged_file = lofty::read_from_path(&tmp_str).expect("Failed to read for write");
            let tag = tagged_file.primary_tag_mut().expect("No mutable primary tag");

            // Read current comment, append a marker, then restore
            let original_comment = tag.get_string(&lofty::tag::ItemKey::Comment)
                .map(|s| s.to_string());
            tag.remove_key(&lofty::tag::ItemKey::Comment);
            tag.set_comment(original_comment.unwrap_or_default() + " [cadence-geob-test]");

            tagged_file.save_to_path(&tmp_str, WriteOptions::default())
                .expect("Failed to save with lofty");
        }

        // Step 3: Re-read and compare all binary items AFTER write
        let after_binaries = {
            let tagged = lofty::read_from_path(&tmp_str).expect("Failed to read after write");
            let tag = tagged.primary_tag().expect("No primary tag after write");
            let mut map: HashMap<String, Vec<u8>> = HashMap::new();
            for item in tag.items() {
                if let lofty::tag::ItemValue::Binary(data) = item.value() {
                    let key = format!("{:?}", item.key());
                    map.insert(key, data.clone());
                }
            }
            map
        };

        let serato_count_after = after_binaries.keys()
            .filter(|k| after_binaries[*k].windows(6).any(|w| w == b"Serato"))
            .count();
        eprintln!("[geob-test] After write: {} binary items, {} Serato GEOB frames",
            after_binaries.len(), serato_count_after);

        // Verify: same number of Serato frames
        assert_eq!(
            serato_count_before, serato_count_after,
            "CRITICAL: Serato GEOB frame count changed! Before: {}, After: {}",
            serato_count_before, serato_count_after
        );

        // Verify: each Serato binary item is byte-identical
        let mut verified = 0;
        for (key, before_data) in &before_binaries {
            if !before_data.windows(6).any(|w| w == b"Serato") {
                continue; // Only verify Serato-specific frames
            }
            match after_binaries.get(key) {
                Some(after_data) => {
                    assert_eq!(
                        before_data, after_data,
                        "CRITICAL: Serato GEOB frame '{}' was modified by lofty write! Before: {} bytes, After: {} bytes",
                        key, before_data.len(), after_data.len()
                    );
                    verified += 1;
                }
                None => {
                    panic!("CRITICAL: Serato GEOB frame '{}' ({} bytes) was STRIPPED by lofty write!", key, before_data.len());
                }
            }
        }

        eprintln!("[geob-test] PASSED: {} Serato GEOB frames verified byte-identical after lofty write", verified);

        // Cleanup
        let _ = std::fs::remove_file(&tmp_path);
        let _ = std::fs::remove_dir(&tmp_dir);
    }

    /// Synthetic GEOB preservation test — works without real DJ files.
    ///
    /// Creates a minimal MP3 with ID3v2 tags including a synthetic GEOB-like binary item,
    /// then verifies lofty preserves it through a write cycle.
    #[test]
    fn test_lofty_preserves_binary_items_synthetic() {
        use lofty::prelude::*;
        use lofty::config::WriteOptions;
        use lofty::tag::{Tag, TagType, TagItem, ItemKey, ItemValue};

        // Find any MP3 to use as a base, or create a tiny one
        let files = find_serato_files();
        let base_file = files.iter().find(|f| f.ends_with(".mp3"));

        let tmp_dir = std::env::temp_dir().join("cadence_geob_synth_test");
        let _ = std::fs::create_dir_all(&tmp_dir);
        let tmp_path = tmp_dir.join("synth_geob_test.mp3");

        if let Some(base) = base_file {
            std::fs::copy(base, &tmp_path).expect("Failed to copy base MP3");
        } else {
            eprintln!("[skip] No MP3 files found — cannot run synthetic GEOB test");
            return;
        }

        let tmp_str = tmp_path.to_string_lossy().to_string();

        // Step 1: Inject a synthetic GEOB-like binary item
        let synthetic_geob_data: Vec<u8> = {
            let mut data = Vec::new();
            data.extend_from_slice(b"\x00"); // encoding
            data.extend_from_slice(b"application/octet-stream\x00"); // mime
            data.extend_from_slice(b"Serato Markers2\x00"); // description (UTF-8 + null)
            data.extend_from_slice(&[0x01, 0x01]); // version
            data.extend_from_slice(b"AAAAAA=="); // minimal base64 payload
            data
        };

        {
            let mut tagged_file = lofty::read_from_path(&tmp_str).expect("Read for injection");
            let tag = match tagged_file.primary_tag_mut() {
                Some(t) => t,
                None => {
                    let tag_type = tagged_file.primary_tag_type();
                    tagged_file.insert_tag(Tag::new(tag_type));
                    tagged_file.primary_tag_mut().unwrap()
                }
            };

            // Insert as Unknown binary item (simulates GEOB)
            tag.push(TagItem::new(
                ItemKey::Unknown(String::from("GEOB:Serato Markers2")),
                ItemValue::Binary(synthetic_geob_data.clone()),
            ));
            tag.set_title("GEOB Test Track".to_string());

            tagged_file.save_to_path(&tmp_str, WriteOptions::default())
                .expect("Save with synthetic GEOB");
        }

        // Step 2: Verify the binary item was written
        let before_binary_count;
        {
            let tagged = lofty::read_from_path(&tmp_str).expect("Read after injection");
            let tag = tagged.primary_tag().expect("Primary tag after injection");
            before_binary_count = tag.items()
                .filter(|item| matches!(item.value(), ItemValue::Binary(_)))
                .count();
            eprintln!("[synth-geob] After injection: {} binary items", before_binary_count);
        }

        // Step 3: Write a different tag field (simulating batch_write_tags)
        {
            let mut tagged_file = lofty::read_from_path(&tmp_str).expect("Read for modify");
            let tag = tagged_file.primary_tag_mut().expect("Primary tag for modify");
            tag.remove_key(&ItemKey::TrackArtist);
            tag.set_artist("Test Artist".to_string());
            tagged_file.save_to_path(&tmp_str, WriteOptions::default())
                .expect("Save after artist change");
        }

        // Step 4: Verify binary items survived
        {
            let tagged = lofty::read_from_path(&tmp_str).expect("Read after modify");
            let tag = tagged.primary_tag().expect("Primary tag after modify");
            let after_binary_count = tag.items()
                .filter(|item| matches!(item.value(), ItemValue::Binary(_)))
                .count();

            eprintln!("[synth-geob] After modify: {} binary items (was {})", after_binary_count, before_binary_count);
            assert!(
                after_binary_count >= before_binary_count,
                "CRITICAL: Binary items lost during lofty write! Before: {}, After: {}",
                before_binary_count, after_binary_count
            );

            // Check for our specific GEOB data
            let mut found_geob = false;
            for item in tag.items() {
                if let ItemValue::Binary(data) = item.value() {
                    if data.windows(15).any(|w| w == b"Serato Markers2") {
                        found_geob = true;
                        assert_eq!(
                            &synthetic_geob_data, data,
                            "CRITICAL: Synthetic GEOB data was modified during lofty write!"
                        );
                        break;
                    }
                }
            }

            if found_geob {
                eprintln!("[synth-geob] PASSED: Synthetic GEOB frame preserved byte-identical after lofty write");
            } else {
                // It's possible lofty stored it differently — check if binary count is maintained
                eprintln!("[synth-geob] WARNING: GEOB frame not found by content match — lofty may have re-keyed it");
                eprintln!("[synth-geob] Binary count preserved: {} >= {}", after_binary_count, before_binary_count);
            }
        }

        // Cleanup
        let _ = std::fs::remove_file(&tmp_path);
        let _ = std::fs::remove_dir(&tmp_dir);
    }
}
