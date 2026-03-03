import xml.etree.ElementTree as ET
from sqlalchemy.orm import Session
from cadence.database import SessionLocal, Track, Playlist, PlaylistTrack, HotCue, BeatGrid, init_db
from datetime import datetime
import os
import urllib.parse


def decode_location(location: str) -> str:
    """Convert rekordbox file:// URL to a regular file path."""
    path = location.replace("file://localhost", "")
    path = urllib.parse.unquote(path)
    return path


def quality_grade(bitrate: int, fmt: str) -> str:
    """Assign a quality grade based on format and bitrate."""
    fmt = (fmt or "").upper()
    if any(x in fmt for x in ["WAV", "AIFF", "FLAC", "ALAC"]):
        return "green"
    if bitrate is None:
        return "grey"
    if bitrate >= 320:
        return "yellow"
    if bitrate >= 256:
        return "orange"
    return "red"


def import_rekordbox_xml(xml_path: str, progress_callback=None):
    """
    Import a rekordbox XML export into the Cadence database.
    Preserves full nested folder/playlist hierarchy.
    """
    init_db()
    db: Session = SessionLocal()

    print(f"Parsing {xml_path}...")
    tree = ET.parse(xml_path)
    root = tree.getroot()

    collection = root.find("COLLECTION")
    tracks_xml = collection.findall("TRACK")
    total = len(tracks_xml)
    print(f"Found {total} tracks")

    # ── STEP 1: Import all tracks ──────────────────────────────────────────
    rekordbox_id_to_db_id = {}
    imported = 0
    skipped = 0

    for i, t in enumerate(tracks_xml):
        rb_id = t.get("TrackID")
        location = t.get("Location", "")
        file_path = decode_location(location)

        # Skip if already in DB
        existing = db.query(Track).filter_by(file_path=file_path).first()
        if existing:
            rekordbox_id_to_db_id[rb_id] = existing.id
            skipped += 1
            continue

        # Parse bitrate
        try:
            bitrate = int(t.get("BitRate", 0)) // 1000
            if bitrate == 0:
                bitrate = None
        except:
            bitrate = None

        # Parse year
        try:
            year = int(t.get("Year", 0)) or None
        except:
            year = None

        # Parse BPM
        try:
            bpm = float(t.get("AverageBpm", 0)) or None
        except:
            bpm = None

        # Parse play count
        try:
            play_count = int(t.get("PlayCount", 0))
        except:
            play_count = 0

        # Parse rating (rekordbox uses 0-255, map to 0-5)
        try:
            rb_rating = int(t.get("Rating", 0))
            rating = round(rb_rating / 51) if rb_rating > 0 else 0
        except:
            rating = 0

        fmt = t.get("Kind", "").replace(" File", "")
        key_raw = t.get("Tonality", "")

        track = Track(
            rekordbox_id=rb_id,
            file_path=file_path,
            file_size=int(t.get("Size", 0)) or None,
            file_format=fmt,
            bitrate=bitrate,
            sample_rate=int(t.get("SampleRate", 0)) or None,
            title=t.get("Name", ""),
            artist=t.get("Artist", ""),
            album=t.get("Album", ""),
            genre=t.get("Genre", ""),
            label=t.get("Label", ""),
            year=year,
            comment=t.get("Comments", ""),
            grouping=t.get("Grouping", ""),
            remixer=t.get("Remixer", ""),
            bpm=bpm,
            key_raw=key_raw,
            rating=rating,
            play_count=play_count,
            date_added=t.get("DateAdded", ""),
            duration=int(t.get("TotalTime", 0)) or None,
            quality_grade=quality_grade(bitrate, fmt),
            created_at=datetime.now(),
            updated_at=datetime.now(),
        )
        db.add(track)
        db.flush()  # get the ID

        rekordbox_id_to_db_id[rb_id] = track.id

        # Import hot cues
        for mark in t.findall("POSITION_MARK"):
            try:
                cue_num = int(mark.get("Num", -1))
                if cue_num < 0:
                    continue
                cue = HotCue(
                    track_id=track.id,
                    number=cue_num,
                    position=float(mark.get("Start", 0)),
                    name=mark.get("Name", ""),
                    color_r=int(mark.get("Red", 255)),
                    color_g=int(mark.get("Green", 255)),
                    color_b=int(mark.get("Blue", 255)),
                )
                db.add(cue)
            except:
                pass

        # Import beatgrid
        tempo = t.find("TEMPO")
        if tempo is not None:
            try:
                grid = BeatGrid(
                    track_id=track.id,
                    bpm=float(tempo.get("Bpm", 0)),
                    start_position=float(tempo.get("Inizio", 0)),
                    locked=False,
                )
                db.add(grid)
            except:
                pass

        imported += 1

        if progress_callback and i % 100 == 0:
            progress_callback(i, total)

    db.commit()
    print(f"Tracks: {imported} imported, {skipped} already existed")

    # ── STEP 2: Import playlist/folder hierarchy ───────────────────────────
    playlists_root = root.find("PLAYLISTS")
    if playlists_root is None:
        print("No PLAYLISTS section found")
        db.close()
        return

    root_node = playlists_root.find("NODE")
    if root_node is None:
        db.close()
        return

    playlist_count = [0]

    def import_node(node, parent_db_id=None, depth=0):
        name = node.get("Name", "Untitled")
        node_type = node.get("Type", "1")
        rb_id = node.get("Id", "")

        is_folder = (node_type == "0")

        # Skip the root node itself
        if name == "ROOT" and depth == 0:
            for child in node:
                import_node(child, parent_db_id=None, depth=depth+1)
            return

        playlist = Playlist(
            rekordbox_id=rb_id,
            name=name,
            parent_id=parent_db_id,
            is_folder=is_folder,
            sort_order=playlist_count[0],
        )
        db.add(playlist)
        db.flush()
        playlist_count[0] += 1

        if is_folder:
            # Recurse into children
            for child in node:
                import_node(child, parent_db_id=playlist.id, depth=depth+1)
        else:
            # Import tracks in this playlist
            sort = 0
            for track_ref in node.findall("TRACK"):
                rb_track_id = track_ref.get("Key")
                db_track_id = rekordbox_id_to_db_id.get(rb_track_id)
                if db_track_id:
                    pt = PlaylistTrack(
                        playlist_id=playlist.id,
                        track_id=db_track_id,
                        sort_order=sort,
                    )
                    db.add(pt)
                    sort += 1

    import_node(root_node, parent_db_id=None, depth=0)
    db.commit()
    print(f"Playlists/folders imported: {playlist_count[0]}")
    db.close()
    print("Import complete.")


if __name__ == "__main__":
    import sys
    if len(sys.argv) < 2:
        print("Usage: python importer.py /path/to/rekordbox_collection.xml")
        sys.exit(1)

    def progress(current, total):
        pct = int((current / total) * 100)
        print(f"  {pct}% ({current}/{total} tracks)...", end="\r")

    import_rekordbox_xml(sys.argv[1], progress_callback=progress)
