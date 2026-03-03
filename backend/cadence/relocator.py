"""
Cadence File Relocator
───────────────────────────────────────────────────────────────
Moves scattered music files into:
  ~/Music/Cadence/Organized Collection/{Artist}/{filename}

Supports filtering by source library (rekordbox | serato | all).
After moving, patches both the Cadence SQLite DB and the
external DJ library DBs (rekordbox master.db + Serato binary)
so those apps never need to re-locate a track.
"""

import os
import re
import shutil
import struct
import sqlite3
from typing import Optional
from cadence.database import SessionLocal, Track


DEST_ROOT = os.path.expanduser("~/Music/Cadence/Organized Collection")


# ── Path helpers ──────────────────────────────────────────────

def _sanitize(name: str) -> str:
    name = (name or "").strip()
    name = re.sub(r'[/:\\*?"<>|\x00-\x1f]', "", name)
    name = re.sub(r"\s{2,}", " ", name).strip()
    return name or "Unknown Artist"


def _artist_folder(artist: Optional[str]) -> tuple[str, bool]:
    a = (artist or "").strip()
    if not a:
        return "Unknown Artist", True
    return _sanitize(a), False


def _dest_path(track: Track) -> tuple[str, bool, str]:
    """(dest_path, flagged_no_artist, folder_name)"""
    folder, flagged = _artist_folder(track.artist)
    filename = os.path.basename(track.file_path)
    dest = os.path.join(DEST_ROOT, folder, filename)
    return dest, flagged, folder


def _location_label(path: str) -> str:
    home = os.path.expanduser("~")
    labels = [
        (os.path.join(home, "Desktop"),     "Desktop"),
        (os.path.join(home, "Downloads"),   "Downloads"),
        (os.path.join(home, "Documents"),   "Documents"),
        (os.path.join(home, "Music"),       "Music"),
        (os.path.join(home, "Dropbox"),     "Dropbox"),
        (os.path.join(home, "OneDrive"),    "OneDrive"),
    ]
    for prefix, label in labels:
        if path.startswith(prefix):
            return label
    return "Other"


# ── Preview (dry run) ─────────────────────────────────────────

def preview_relocation(source: str = "all") -> dict:
    """
    Returns the list of moves that *would* happen without touching any files.
    source: "rekordbox" | "serato" | "all"
    Detects conflicts (file already exists at destination).
    """
    db = SessionLocal()
    try:
        query = db.query(Track)
        if source != "all":
            query = query.filter(Track.source == source)
        tracks = query.all()

        moves = []
        already_organized = 0
        missing = 0
        dest_norm = os.path.normpath(DEST_ROOT)
        # Track dest paths we've seen in this preview to detect within-batch collisions
        seen_dests: dict[str, int] = {}

        for t in tracks:
            if not t.file_path:
                continue
            if os.path.normpath(t.file_path).startswith(dest_norm):
                already_organized += 1
                continue
            if not os.path.exists(t.file_path):
                missing += 1
                continue

            dest, flagged, folder = _dest_path(t)

            # Conflict: file already exists at dest AND it's not this same file
            on_disk_conflict = (
                os.path.exists(dest)
                and os.path.normpath(t.file_path) != os.path.normpath(dest)
            )
            # Batch conflict: another track in this preview resolves to same dest
            batch_conflict = dest in seen_dests
            has_conflict = on_disk_conflict or batch_conflict

            moves.append({
                "track_id":          t.id,
                "title":             t.title or "",
                "artist":            t.artist or "",
                "current_path":      t.file_path,
                "dest_path":         dest,
                "artist_folder":     folder,
                "flagged_no_artist": flagged,
                "filename":          os.path.basename(t.file_path),
                "current_location":  _location_label(t.file_path),
                "has_conflict":      has_conflict,
                "source":            t.source or "rekordbox",
            })
            seen_dests[dest] = t.id

        return {
            "moves":             moves,
            "total":             len(moves),
            "flagged_count":     sum(1 for m in moves if m["flagged_no_artist"]),
            "conflict_count":    sum(1 for m in moves if m["has_conflict"]),
            "already_organized": already_organized,
            "missing":           missing,
            "dest_root":         DEST_ROOT,
            "source":            source,
        }
    finally:
        db.close()


# ── Execute ───────────────────────────────────────────────────

def execute_relocation(
    track_ids: Optional[list] = None,
    conflict_resolutions: Optional[dict] = None,
    source: str = "all",
    progress_callback=None,
) -> dict:
    """
    Move files. track_ids=None means all eligible tracks.
    conflict_resolutions: {track_id: "skip" | "overwrite" | "rename"}
    Updates Cadence DB + rekordbox master.db + Serato database V2.
    """
    db = SessionLocal()
    resolutions = conflict_resolutions or {}
    results = {
        "moved":              0,
        "skipped":            0,
        "errors":             [],
        "flagged_no_artist":  0,
        "rekordbox_updated":  0,
        "serato_updated":     0,
    }
    path_map: dict[str, str] = {}
    dest_norm = os.path.normpath(DEST_ROOT)

    try:
        query = db.query(Track)
        if track_ids:
            query = query.filter(Track.id.in_(track_ids))
        elif source != "all":
            query = query.filter(Track.source == source)

        eligible = [
            t for t in query.all()
            if t.file_path
            and os.path.exists(t.file_path)
            and not os.path.normpath(t.file_path).startswith(dest_norm)
        ]
        total = len(eligible)

        for i, t in enumerate(eligible):
            dest, flagged, _ = _dest_path(t)
            src = t.file_path

            try:
                os.makedirs(os.path.dirname(dest), exist_ok=True)

                conflict_exists = (
                    os.path.exists(dest)
                    and os.path.normpath(src) != os.path.normpath(dest)
                )

                if conflict_exists:
                    resolution = resolutions.get(str(t.id), resolutions.get("__all__", "rename"))
                    if resolution == "skip":
                        results["skipped"] += 1
                        if progress_callback:
                            progress_callback(i + 1, total)
                        continue
                    elif resolution == "overwrite":
                        final = dest
                    else:  # "rename" (default)
                        base, ext = os.path.splitext(dest)
                        n = 1
                        final = dest
                        while os.path.exists(final):
                            final = f"{base}_{n}{ext}"
                            n += 1
                else:
                    final = dest

                shutil.move(src, final)
                path_map[t.file_path] = final
                t.file_path = final

                results["moved"] += 1
                if flagged:
                    results["flagged_no_artist"] += 1

            except Exception as e:
                results["errors"].append({"path": src, "error": str(e)})
                results["skipped"] += 1

            if progress_callback:
                progress_callback(i + 1, total)

        db.commit()
    finally:
        db.close()

    if path_map:
        rb_n, rb_errs = _update_rekordbox(path_map)
        sr_n, sr_errs = _update_serato(path_map)
        results["rekordbox_updated"] = rb_n
        results["serato_updated"]    = sr_n
        for e in rb_errs:
            results["errors"].append({"source": "rekordbox", "error": e})
        for e in sr_errs:
            results["errors"].append({"source": "serato", "error": e})

    return results


# ── Rekordbox (SQLite master.db) ──────────────────────────────

def _update_rekordbox(path_map: dict[str, str]) -> tuple[int, list]:
    home = os.path.expanduser("~")
    db_path = os.path.join(home, "Library", "Pioneer", "rekordbox", "master.db")
    errors = []
    updated = 0

    if not os.path.exists(db_path):
        return 0, []

    try:
        conn = sqlite3.connect(db_path)
        cur  = conn.cursor()

        for old, new in path_map.items():
            old_dir  = os.path.dirname(old) + "/"
            old_file = os.path.basename(old)
            new_dir  = os.path.dirname(new) + "/"
            new_file = os.path.basename(new)
            try:
                # rekordbox 6/7: content(FolderPath, FileName)
                rows = cur.execute(
                    "UPDATE content SET FolderPath=?, FileName=? "
                    "WHERE FolderPath=? AND FileName=?",
                    (new_dir, new_file, old_dir, old_file)
                ).rowcount
                updated += rows
            except sqlite3.OperationalError:
                try:
                    rows = cur.execute(
                        "UPDATE content SET path=? WHERE path=?",
                        (new, old)
                    ).rowcount
                    updated += rows
                except Exception as e2:
                    errors.append(str(e2))

        conn.commit()
        conn.close()
    except Exception as e:
        errors.append(str(e))

    return updated, errors


# ── Serato (binary TLV rewrite) ───────────────────────────────

def _update_serato(path_map: dict[str, str]) -> tuple[int, list]:
    home = os.path.expanduser("~")
    db_path = os.path.join(home, "Music", "_Serato_", "database V2")

    if not os.path.exists(db_path):
        return 0, []

    # One-time backup
    backup = db_path + ".cadence_backup"
    if not os.path.exists(backup):
        try:
            shutil.copy2(db_path, backup)
        except Exception as e:
            return 0, [f"Serato backup failed: {e}"]

    try:
        with open(db_path, "rb") as f:
            raw = f.read()
    except Exception as e:
        return 0, [f"Could not read Serato DB: {e}"]

    output  = bytearray()
    updated = 0
    i       = 0

    while i < len(raw):
        if i + 8 > len(raw):
            output.extend(raw[i:])
            break

        tag = raw[i: i + 4]
        try:
            blen = struct.unpack(">I", raw[i + 4: i + 8])[0]
        except struct.error:
            output.extend(raw[i:])
            break

        bend = i + 8 + blen
        if bend > len(raw):
            output.extend(raw[i:])
            break

        if tag == b"otrk":
            new_content, n = _rewrite_otrk(raw[i + 8: bend], path_map)
            output.extend(b"otrk")
            output.extend(struct.pack(">I", len(new_content)))
            output.extend(new_content)
            updated += n
        else:
            output.extend(raw[i: bend])

        i = bend

    try:
        with open(db_path, "wb") as f:
            f.write(output)
    except Exception as e:
        try:
            shutil.copy2(backup, db_path)
        except Exception:
            pass
        return 0, [f"Could not write Serato DB (restored backup): {e}"]

    return updated, []


def _rewrite_otrk(content: bytes, path_map: dict[str, str]) -> tuple[bytes, int]:
    out     = bytearray()
    updated = 0
    j       = 0

    while j < len(content):
        if j + 8 > len(content):
            out.extend(content[j:])
            break

        ftag = content[j: j + 4]
        try:
            flen = struct.unpack(">I", content[j + 4: j + 8])[0]
        except struct.error:
            out.extend(content[j:])
            break

        fend = j + 8 + flen
        if fend > len(content):
            out.extend(content[j:])
            break

        fval = content[j + 8: fend]

        if ftag == b"pfil":
            try:
                stored = fval.decode("utf-16-be").rstrip("\x00")
                norm   = stored if stored.startswith("/") else "/" + stored
                if norm in path_map:
                    new_bytes = path_map[norm].encode("utf-16-be")
                    out.extend(b"pfil")
                    out.extend(struct.pack(">I", len(new_bytes)))
                    out.extend(new_bytes)
                    updated += 1
                else:
                    out.extend(content[j: fend])
            except Exception:
                out.extend(content[j: fend])
        else:
            out.extend(content[j: fend])

        j = fend

    return bytes(out), updated
