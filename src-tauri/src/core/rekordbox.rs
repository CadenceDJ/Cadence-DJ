//! Rekordbox data parsing — XML export and master.db types.
//!
//! Pure parsing functions for rekordbox data formats.
//! XML parser kept as reference (DB-only in production).
//! The cache layer and master.db decryption remain in lib.rs.

use super::config::validate_file_path;

// ── Types ───────────────────────────────────────────────────────

/// A single track parsed from the Rekordbox XML export or master.db.
#[derive(Clone, Default)]
pub struct RbXmlTrack {
    pub track_id: String,
    pub name: String,
    pub artist: String,
    pub album: String,
    pub genre: String,
    pub bpm: String,
    pub tonality: String,
    pub bitrate: i64,
    pub sample_rate: i64,
    pub total_time: i64,
    pub play_count: u32,
    pub rating: u32,
    pub date_added: String,
    #[allow(dead_code)]
    pub location: String,
    pub file_path: String,
    pub label: String,
    pub remixer: String,
    pub year: String,
    pub comment: String,
    #[allow(dead_code)]
    pub kind: String,
    pub size: i64,
    pub analysis_path: String,
    pub color_id: Option<i64>,
}

/// Playlist node from Rekordbox XML or master.db.
#[derive(Clone)]
pub struct RbXmlPlaylistNode {
    pub db_id: Option<String>,
    pub name: String,
    pub node_type: u8,
    pub parent_id: Option<String>,
    pub track_keys: Vec<String>,
}

/// Full parsed result from Rekordbox.
#[derive(Clone)]
pub struct RbXmlResult {
    pub tracks: Vec<RbXmlTrack>,
    pub playlists: Vec<RbXmlPlaylistNode>,
}

// ── Pure helpers ────────────────────────────────────────────────

/// Decode a `file://localhost/...` URL to a local path.
pub fn decode_rb_location(loc: &str) -> String {
    let stripped = loc.strip_prefix("file://localhost").unwrap_or(loc);
    let src = stripped.as_bytes();
    let mut buf: Vec<u8> = Vec::with_capacity(src.len());
    let mut i = 0;
    while i < src.len() {
        if src[i] == b'%' && i + 2 < src.len() {
            if let Some(hex) = stripped.get(i + 1..i + 3) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    buf.push(val);
                    i += 3;
                    continue;
                }
            }
        }
        buf.push(src[i]);
        i += 1;
    }
    String::from_utf8(buf).unwrap_or_else(|e| {
        eprintln!("[warn] non-UTF-8 path in rekordbox location: {:?}", loc);
        String::from_utf8_lossy(e.as_bytes()).into_owned()
    })
}

/// Extract an XML attribute value: `key="value"` → `value`
pub fn xml_attr<'a>(tag: &'a str, attr_name: &str) -> &'a str {
    let needle = format!("{}=\"", attr_name);
    if let Some(start) = tag.find(&needle) {
        let val_start = start + needle.len();
        if let Some(end) = tag[val_start..].find('"') {
            return &tag[val_start..val_start + end];
        }
    }
    ""
}

/// Unescape basic XML entities.
#[allow(dead_code)]
pub fn xml_unescape(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
}

/// Find the Rekordbox XML export file in known locations.
pub fn find_rekordbox_xml(home: &str) -> Option<String> {
    let candidates = [
        format!("{}/Music/Cadence/rekordbox_collection.xml", home),
        format!("{}/Documents/rekordbox export.xml", home),
        format!("{}/Downloads/rekordbox collection.xml", home),
        format!("{}/Music/rekordbox/rekordbox.xml", home),
    ];
    candidates
        .into_iter()
        .find(|p| std::path::Path::new(p).exists())
}

/// Count tracks in the rekordbox networkAnalyze6.db.
pub fn count_rekordbox_tracks(rb_dir: &str) -> usize {
    let db_path = format!("{}/networkAnalyze6.db", rb_dir);
    rusqlite::Connection::open_with_flags(&db_path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
        .and_then(|conn| {
            conn.query_row("SELECT COUNT(*) FROM manage_tbl", [], |row| {
                row.get::<_, usize>(0)
            })
        })
        .unwrap_or(0)
}

/// Parse the Rekordbox XML export file (reference — DB-only in production).
#[allow(dead_code)]
pub fn parse_rekordbox_xml(path: &str) -> RbXmlResult {
    let content = match std::fs::read_to_string(path) {
        Ok(c) => c,
        Err(_) => {
            return RbXmlResult {
                tracks: vec![],
                playlists: vec![],
            }
        }
    };

    let mut tracks: Vec<RbXmlTrack> = Vec::new();
    let mut playlists: Vec<RbXmlPlaylistNode> = Vec::new();

    // Parse <TRACK ...> elements in <COLLECTION>
    let mut pos = 0;
    while let Some(idx) = content[pos..].find("<TRACK ") {
        let abs = pos + idx;
        let tag_end = content[abs..]
            .find('>')
            .map(|e| abs + e)
            .unwrap_or(content.len());
        let tag = &content[abs..=tag_end];

        let track_id = xml_attr(tag, "TrackID");
        if !track_id.is_empty() {
            let location = xml_unescape(xml_attr(tag, "Location"));
            let file_path = decode_rb_location(&location);
            if validate_file_path(&file_path).is_err() {
                pos = tag_end + 1;
                continue;
            }
            let total_time: i64 = xml_attr(tag, "TotalTime").parse().unwrap_or(0);
            let bitrate: i64 = xml_attr(tag, "BitRate").parse().unwrap_or(0);
            let sample_rate: i64 = xml_attr(tag, "SampleRate").parse().unwrap_or(0);
            let play_count: u32 = xml_attr(tag, "PlayCount").parse().unwrap_or(0);
            let rating: u32 = xml_attr(tag, "Rating").parse().unwrap_or(0);
            let size: i64 = xml_attr(tag, "Size").parse().unwrap_or(0);

            tracks.push(RbXmlTrack {
                track_id: track_id.to_string(),
                name: xml_unescape(xml_attr(tag, "Name")),
                artist: xml_unescape(xml_attr(tag, "Artist")),
                album: xml_unescape(xml_attr(tag, "Album")),
                genre: xml_unescape(xml_attr(tag, "Genre")),
                bpm: xml_attr(tag, "AverageBpm").to_string(),
                tonality: xml_attr(tag, "Tonality").to_string(),
                bitrate,
                sample_rate,
                total_time,
                play_count,
                rating,
                date_added: xml_attr(tag, "DateAdded").to_string(),
                location,
                file_path,
                label: xml_unescape(xml_attr(tag, "Label")),
                remixer: xml_unescape(xml_attr(tag, "Remixer")),
                year: xml_attr(tag, "Year").to_string(),
                comment: xml_unescape(xml_attr(tag, "Comments")),
                kind: xml_attr(tag, "Kind").to_string(),
                size,
                analysis_path: String::new(),
                color_id: None, // XML export doesn't include color
            });
        }
        pos = tag_end + 1;
    }

    // Parse <NODE ...> elements in <PLAYLISTS>
    let playlists_start = content.find("<PLAYLISTS>").unwrap_or(content.len());
    let playlists_end = content.find("</PLAYLISTS>").unwrap_or(content.len());
    if playlists_start < playlists_end {
        let pl_section = &content[playlists_start..playlists_end];
        let mut parent_stack: Vec<String> = Vec::new();
        let mut node_counter: usize = 0;

        let mut ppos = 0;
        while ppos < pl_section.len() {
            if pl_section[ppos..].starts_with("</NODE>") {
                parent_stack.pop();
                ppos += 7;
                continue;
            }
            if pl_section[ppos..].starts_with("<NODE ") {
                let tag_e = pl_section[ppos..]
                    .find('>')
                    .map(|e| ppos + e)
                    .unwrap_or(pl_section.len());
                let tag = &pl_section[ppos..=tag_e];
                let name = xml_unescape(xml_attr(tag, "Name"));
                let ntype: u8 = xml_attr(tag, "Type").parse().unwrap_or(0);

                if name != "ROOT" && !name.is_empty() {
                    node_counter += 1;
                    let node_id = format!("rbxml:{}", node_counter);
                    let parent_id = parent_stack.last().cloned();

                    let mut track_keys: Vec<String> = Vec::new();
                    if ntype == 1 {
                        // Collect TRACK Key attributes within this node
                        let inner_start = tag_e + 1;
                        let inner_end = pl_section[inner_start..]
                            .find("</NODE>")
                            .map(|e| inner_start + e)
                            .unwrap_or(pl_section.len());
                        let inner = &pl_section[inner_start..inner_end];
                        let mut tpos = 0;
                        while let Some(tidx) = inner[tpos..].find("<TRACK ") {
                            let tabs = tpos + tidx;
                            let tend = inner[tabs..]
                                .find('>')
                                .map(|e| tabs + e)
                                .unwrap_or(inner.len());
                            let ttag = &inner[tabs..=tend];
                            let key = xml_attr(ttag, "Key");
                            if !key.is_empty() {
                                track_keys.push(key.to_string());
                            }
                            tpos = tend + 1;
                        }
                    }

                    playlists.push(RbXmlPlaylistNode {
                        db_id: None,
                        name: name.clone(),
                        node_type: ntype,
                        parent_id,
                        track_keys,
                    });

                    if ntype == 0 {
                        parent_stack.push(node_id);
                    }
                } else if name == "ROOT" {
                    // ROOT node — don't add, but push as parent for children
                    parent_stack.push("root".to_string());
                }

                // Check if self-closing
                let is_self_closing = tag.ends_with("/>");
                if is_self_closing && name != "ROOT" {
                    // Self-closing node — no children
                } else if is_self_closing && name == "ROOT" {
                    parent_stack.pop();
                }

                ppos = tag_e + 1;
                continue;
            }
            ppos += 1;
        }
    }

    RbXmlResult { tracks, playlists }
}
