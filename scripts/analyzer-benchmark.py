#!/usr/bin/env python3
"""
Cadence Analyzer Benchmark — Phase 0
Reads Lexicon DB + local file system to build a 50-track benchmark CSV.
Tracks are selected across genre buckets and must have:
- BPM, key, and local audio file that exists on disk
- Lexicon analysis data (BPM, key, energy, cues, tempo markers)

Path normalization:
  Lexicon stores paths as /Volumes/Macintosh HD/Users/nadim/...
  We normalize to /Users/nadim/... for cross-referencing with rekordbox
  and local file existence checks.

Output: docs/benchmark-baseline.csv
"""

import sqlite3
import subprocess
import csv
import os
import sys
import json
import random
from pathlib import Path

# Fixed seed for reproducible benchmark selection
random.seed(42)

# ── Config ──────────────────────────────────────────────────────

LEXICON_DB = os.path.expanduser("~/Library/Application Support/lexicon/main.db")
RB_MASTER_DB = os.path.expanduser("~/Library/Pioneer/rekordbox/master.db")
RB_KEY = "402fd482c38817c35ffa8ffb8c7d93143b749e7d315df7a81732a1ff43608497"
OUTPUT_CSV = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "docs", "benchmark-baseline.csv")

# Path normalization: strip /Volumes/Macintosh HD prefix
VOLUME_PREFIX = "/Volumes/Macintosh HD"

# Genre buckets for benchmark selection
# Each bucket: (label, genre SQL patterns, target count)
GENRE_BUCKETS = [
    ("house_techno", ["House", "Tech House", "Deep House", "Techno", "Afro House", "Bass House", "Electro House", "Melodic House"], 10),
    ("hiphop_trap", ["Hip-Hop", "Hip-Hop & RNB", "Hip Hop", "Trap", "R&B", "Rap", "Urban", "Hip-hop & Rap", "Rap/Hip Hop", "Trap / Future Bass"], 10),
    ("dnb", ["Drum & Bass", "DnB", "Jungle", "Dubstep", "Garage", "UK Garage"], 10),
    ("vocal_pop", ["Pop", "Dance", "Dance & EDM", "Electro Pop", "Vocal", "Electronic", "Indie Dance"], 10),
    ("ambient_downtempo", ["Ambient", "Downtempo", "Electronica", "Electronica / Downtempo", "Chill", "Lounge", "Minimal / Deep Tech"], 5),
    ("dj_edits", ["Edits", "Extreme Jams", "Bootleg", "Remix", "Melodic Techno", "Holiday Jams"], 5),
]


def normalize_path(lexicon_path: str) -> str:
    """Normalize Lexicon path to standard macOS path."""
    if lexicon_path.startswith(VOLUME_PREFIX):
        return lexicon_path[len(VOLUME_PREFIX):]
    return lexicon_path


def file_exists(path: str) -> bool:
    """Check if the audio file exists on disk."""
    return os.path.isfile(path)


def select_benchmark_tracks(conn: sqlite3.Connection) -> list[dict]:
    """Select 50 benchmark tracks across genre buckets."""
    selected = []

    for bucket_name, genre_patterns, target_count in GENRE_BUCKETS:
        # Build SQL WHERE clause for genre matching
        genre_clauses = " OR ".join([f"genre = '{g}'" for g in genre_patterns])
        # Also match partial genre names for flexibility
        like_clauses = " OR ".join([f"genre LIKE '%{g}%'" for g in genre_patterns])

        query = f"""
            SELECT id, title, artist, genre, bpm, key, energy, danceability,
                   happiness, popularity, duration, location, beatshiftCase
            FROM Track
            WHERE location LIKE '%/Music/%'
              AND bpm > 0
              AND key <> ''
              AND ({genre_clauses} OR {like_clauses})
            ORDER BY RANDOM()
            LIMIT {target_count * 30}
        """

        cursor = conn.execute(query)
        candidates = cursor.fetchall()
        columns = [d[0] for d in cursor.description]

        # Shuffle deterministically for variety across the genre
        random.shuffle(candidates)

        bucket_tracks = []
        for row in candidates:
            track = dict(zip(columns, row))
            norm_path = normalize_path(track["location"])

            # Must exist on disk
            if not file_exists(norm_path):
                continue

            track["normalized_path"] = norm_path
            track["bucket"] = bucket_name
            bucket_tracks.append(track)

            if len(bucket_tracks) >= target_count:
                break

        if len(bucket_tracks) < target_count:
            print(f"  WARNING: bucket '{bucket_name}' only found {len(bucket_tracks)}/{target_count} tracks with existing files")

        selected.extend(bucket_tracks)
        print(f"  {bucket_name}: {len(bucket_tracks)}/{target_count} tracks selected")

    return selected


def get_cuepoints(conn: sqlite3.Connection, track_id: int) -> list[dict]:
    """Get Lexicon cue points for a track."""
    cursor = conn.execute(
        "SELECT name, type, startTime, endTime, position, color FROM Cuepoint WHERE trackId = ? ORDER BY position",
        (track_id,)
    )
    return [dict(zip([d[0] for d in cursor.description], row)) for row in cursor.fetchall()]


def get_tempomarkers(conn: sqlite3.Connection, track_id: int) -> list[dict]:
    """Get Lexicon tempo markers for a track."""
    cursor = conn.execute(
        "SELECT startTime, bpm FROM Tempomarker WHERE trackId = ? ORDER BY startTime",
        (track_id,)
    )
    return [dict(zip([d[0] for d in cursor.description], row)) for row in cursor.fetchall()]


def load_rekordbox_data() -> dict[str, dict]:
    """Load rekordbox track data via sqlcipher CLI.
    Returns a dict keyed by normalized file path → {bpm, key, cue_count, has_beatgrid}.
    """
    if not os.path.exists(RB_MASTER_DB):
        print(f"  WARNING: rekordbox DB not found at {RB_MASTER_DB}")
        return {}

    # Use sqlcipher CLI to query encrypted DB
    # SC4 mode (rekordbox 6.7+ / 7.x): key as plain string passphrase
    # Note: rekordbox stores BPM as integer * 100 (e.g., 12800 = 128.00)
    # FolderPath IS the full file path (not just the folder)
    sql = f"""PRAGMA key = '{RB_KEY}';
.mode csv
.headers on
SELECT
    c.FolderPath as file_path,
    CAST(c.BPM AS REAL) / 100.0 as rb_bpm,
    COALESCE(k.ScaleName, '') as rb_key,
    c.Length as rb_duration,
    c.AnalysisDataPath as analysis_path
FROM djmdContent c
LEFT JOIN djmdKey k ON c.KeyID = k.ID
WHERE c.FolderPath IS NOT NULL AND c.FolderPath != '';
"""

    try:
        result = subprocess.run(
            ["sqlcipher", RB_MASTER_DB],
            input=sql,
            capture_output=True, text=True, timeout=30
        )
        if result.returncode != 0:
            print(f"  WARNING: sqlcipher failed: {result.stderr[:200]}")
            return {}
    except FileNotFoundError:
        print("  WARNING: sqlcipher not found — install via 'brew install sqlcipher'")
        return {}
    except subprocess.TimeoutExpired:
        print("  WARNING: sqlcipher timed out")
        return {}

    # Parse CSV output — skip "ok" line from PRAGMA key
    lines = result.stdout.strip().split("\n")
    # Filter out non-CSV lines (e.g., "ok" from PRAGMA)
    lines = [l for l in lines if not l.strip() == "ok"]
    if len(lines) < 2:
        print(f"  WARNING: no data from rekordbox DB (got {len(lines)} lines)")
        return {}

    reader = csv.DictReader(lines)
    rb_data = {}
    for row in reader:
        raw_path = row.get("file_path", "")
        if not raw_path:
            continue
        norm = raw_path.replace("\\", "/")
        key = norm.lower()
        rb_data[key] = {
            "rb_bpm": float(row.get("rb_bpm", "0") or "0"),
            "rb_key": row.get("rb_key", ""),
            "rb_duration": int(row.get("rb_duration", "0") or "0"),
            "has_analysis": bool(row.get("analysis_path", "")),
        }

    print(f"  Loaded {len(rb_data)} tracks from rekordbox DB")
    return rb_data


def main():
    if not os.path.exists(LEXICON_DB):
        print(f"ERROR: Lexicon DB not found at {LEXICON_DB}")
        sys.exit(1)

    print(f"Reading Lexicon DB: {LEXICON_DB}")
    conn = sqlite3.connect(LEXICON_DB)

    # Count available tracks
    total = conn.execute("SELECT COUNT(*) FROM Track WHERE location LIKE '%/Music/%' AND bpm > 0 AND key <> ''").fetchone()[0]
    print(f"  {total} tracks with BPM + key in Music folder")

    # Select benchmark tracks
    print("\nSelecting benchmark tracks:")
    tracks = select_benchmark_tracks(conn)
    print(f"\n  Total selected: {len(tracks)}")

    # Load rekordbox data
    print("\nLoading rekordbox data:")
    rb_data = load_rekordbox_data()

    # Enrich with cuepoints and tempo markers
    print("\nEnriching with cue points and tempo markers...")
    for track in tracks:
        cues = get_cuepoints(conn, track["id"])
        markers = get_tempomarkers(conn, track["id"])

        track["lexicon_cue_count"] = len(cues)
        track["lexicon_cue_names"] = "; ".join([c.get("name", "") or "" for c in cues if c.get("name")])
        track["lexicon_cue_times"] = "; ".join([f"{c['startTime']:.2f}" for c in cues])
        track["lexicon_tempo_marker_count"] = len(markers)
        track["lexicon_tempo_markers"] = "; ".join([f"{m['startTime']:.2f}@{m['bpm']:.2f}" for m in markers])

        # Check if BPM is variable (multiple distinct tempo markers)
        if markers:
            unique_bpms = set(round(m["bpm"], 1) for m in markers)
            track["variable_bpm"] = len(unique_bpms) > 1
        else:
            track["variable_bpm"] = False

        # Match against rekordbox data
        norm_path = track["normalized_path"]
        rb_key = norm_path.lower()
        rb_match = rb_data.get(rb_key)
        if rb_match:
            track["rb_bpm"] = rb_match["rb_bpm"]
            track["rb_key"] = rb_match["rb_key"]
            track["rb_has_analysis"] = rb_match["has_analysis"]
            track["rb_matched"] = True
        else:
            # Try filename-only match as fallback
            filename = os.path.basename(norm_path).lower()
            matched = False
            for rk, rv in rb_data.items():
                if os.path.basename(rk) == filename:
                    track["rb_bpm"] = rv["rb_bpm"]
                    track["rb_key"] = rv["rb_key"]
                    track["rb_has_analysis"] = rv["has_analysis"]
                    track["rb_matched"] = True
                    matched = True
                    break
            if not matched:
                track["rb_bpm"] = None
                track["rb_key"] = ""
                track["rb_has_analysis"] = False
                track["rb_matched"] = False

    conn.close()

    # Write CSV
    os.makedirs(os.path.dirname(OUTPUT_CSV), exist_ok=True)

    fieldnames = [
        "bucket", "title", "artist", "genre",
        "lexicon_bpm", "lexicon_key", "lexicon_energy",
        "lexicon_danceability", "lexicon_happiness",
        "rb_bpm", "rb_key", "rb_has_analysis", "rb_matched",
        "bpm_delta",
        "duration_sec",
        "lexicon_cue_count", "lexicon_cue_names", "lexicon_cue_times",
        "lexicon_tempo_marker_count", "lexicon_tempo_markers",
        "variable_bpm", "beatshift_case",
        "file_path", "file_exists"
    ]

    with open(OUTPUT_CSV, "w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()

        for track in tracks:
            lex_bpm = track["bpm"]
            rb_bpm = track.get("rb_bpm")
            bpm_delta = ""
            if rb_bpm and rb_bpm > 0 and lex_bpm > 0:
                bpm_delta = f"{abs(lex_bpm - rb_bpm):.2f}"

            writer.writerow({
                "bucket": track["bucket"],
                "title": track["title"],
                "artist": track["artist"],
                "genre": track["genre"],
                "lexicon_bpm": f"{lex_bpm:.2f}",
                "lexicon_key": track["key"],
                "lexicon_energy": track["energy"],
                "lexicon_danceability": track["danceability"],
                "lexicon_happiness": track["happiness"],
                "rb_bpm": f"{rb_bpm:.2f}" if rb_bpm and rb_bpm > 0 else "",
                "rb_key": track.get("rb_key", ""),
                "rb_has_analysis": track.get("rb_has_analysis", False),
                "rb_matched": track.get("rb_matched", False),
                "bpm_delta": bpm_delta,
                "duration_sec": track["duration"],
                "lexicon_cue_count": track["lexicon_cue_count"],
                "lexicon_cue_names": track["lexicon_cue_names"],
                "lexicon_cue_times": track["lexicon_cue_times"],
                "lexicon_tempo_marker_count": track["lexicon_tempo_marker_count"],
                "lexicon_tempo_markers": track["lexicon_tempo_markers"],
                "variable_bpm": track["variable_bpm"],
                "beatshift_case": track.get("beatshiftCase", ""),
                "file_path": track["normalized_path"],
                "file_exists": file_exists(track["normalized_path"]),
            })

    print(f"\nBenchmark CSV written: {OUTPUT_CSV}")
    print(f"  {len(tracks)} tracks across {len(GENRE_BUCKETS)} genre buckets")

    # Summary stats
    with_cues = sum(1 for t in tracks if t["lexicon_cue_count"] > 0)
    with_energy = sum(1 for t in tracks if t["energy"] > 0)
    with_markers = sum(1 for t in tracks if t["lexicon_tempo_marker_count"] > 0)
    variable = sum(1 for t in tracks if t["variable_bpm"])
    rb_matched = sum(1 for t in tracks if t.get("rb_matched"))
    rb_with_bpm = sum(1 for t in tracks if t.get("rb_bpm") and t["rb_bpm"] > 0)
    print(f"  Lexicon: {with_cues} with cues, {with_energy} with energy, {with_markers} with tempo markers, {variable} variable BPM")
    print(f"  Rekordbox: {rb_matched} matched, {rb_with_bpm} with BPM")
    if rb_with_bpm > 0:
        deltas = [abs(t["bpm"] - t["rb_bpm"]) for t in tracks if t.get("rb_bpm") and t["rb_bpm"] > 0]
        print(f"  BPM delta (Lexicon vs RB): avg={sum(deltas)/len(deltas):.3f}, max={max(deltas):.3f}")


if __name__ == "__main__":
    main()
