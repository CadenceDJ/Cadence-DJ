from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from cadence.database import SessionLocal, Track, Playlist, PlaylistTrack, HotCue, BeatGrid
from sqlalchemy import or_
from typing import Optional
import os

app = FastAPI(title="Cadence API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:1420", "tauri://localhost"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── HEALTH ─────────────────────────────────────────────────────────────────
@app.get("/health")
def health():
    return {"status": "ok", "app": "Cadence"}


# ── LIBRARY STATS ──────────────────────────────────────────────────────────
@app.get("/library/stats")
def library_stats():
    db = SessionLocal()
    try:
        total = db.query(Track).count()
        never_played = db.query(Track).filter_by(play_count=0).count()
        no_genre = db.query(Track).filter(Track.genre == "").count()
        analyzed = db.query(Track).filter_by(analyzed=True).count()
        green = db.query(Track).filter_by(quality_grade="green").count()
        yellow = db.query(Track).filter_by(quality_grade="yellow").count()
        orange = db.query(Track).filter_by(quality_grade="orange").count()
        red = db.query(Track).filter_by(quality_grade="red").count()
        return {
            "total_tracks": total,
            "never_played": never_played,
            "no_genre": no_genre,
            "analyzed": analyzed,
            "quality": {
                "green": green,
                "yellow": yellow,
                "orange": orange,
                "red": red,
            }
        }
    finally:
        db.close()


# ── TRACKS ─────────────────────────────────────────────────────────────────
@app.get("/tracks")
def get_tracks(
    search: Optional[str] = None,
    genre: Optional[str] = None,
    quality: Optional[str] = None,
    playlist_id: Optional[int] = None,
    limit: int = Query(default=100, le=500),
    offset: int = 0,
):
    db = SessionLocal()
    try:
        query = db.query(Track)

        if search:
            like = f"%{search}%"
            query = query.filter(
                or_(
                    Track.title.ilike(like),
                    Track.artist.ilike(like),
                    Track.album.ilike(like),
                )
            )

        if genre:
            query = query.filter(Track.genre.ilike(f"%{genre}%"))

        if quality:
            query = query.filter_by(quality_grade=quality)

        if playlist_id:
            pt_ids = db.query(PlaylistTrack.track_id).filter_by(playlist_id=playlist_id).all()
            ids = [r[0] for r in pt_ids]
            query = query.filter(Track.id.in_(ids))

        total = query.count()
        tracks = query.offset(offset).limit(limit).all()

        return {
            "total": total,
            "offset": offset,
            "limit": limit,
            "tracks": [track_to_dict(t) for t in tracks]
        }
    finally:
        db.close()


@app.get("/tracks/{track_id}")
def get_track(track_id: int):
    db = SessionLocal()
    try:
        track = db.query(Track).filter_by(id=track_id).first()
        if not track:
            return {"error": "Track not found"}
        cues = db.query(HotCue).filter_by(track_id=track_id).all()
        grid = db.query(BeatGrid).filter_by(track_id=track_id).first()
        result = track_to_dict(track)
        result["hot_cues"] = [cue_to_dict(c) for c in cues]
        result["beatgrid"] = beatgrid_to_dict(grid) if grid else None
        return result
    finally:
        db.close()


# ── PLAYLISTS ──────────────────────────────────────────────────────────────
@app.get("/playlists")
def get_playlists(parent_id: Optional[int] = None):
    db = SessionLocal()
    try:
        if parent_id is None:
            # Top level — no parent
            items = db.query(Playlist).filter(Playlist.parent_id == None).order_by(Playlist.sort_order).all()
        else:
            items = db.query(Playlist).filter_by(parent_id=parent_id).order_by(Playlist.sort_order).all()
        return [playlist_to_dict(p) for p in items]
    finally:
        db.close()


@app.get("/playlists/tree")
def get_playlist_tree():
    """Return full nested playlist tree in one call."""
    db = SessionLocal()
    try:
        all_playlists = db.query(Playlist).order_by(Playlist.sort_order).all()
        return build_tree([playlist_to_dict(p) for p in all_playlists])
    finally:
        db.close()


# ── HELPERS ────────────────────────────────────────────────────────────────
def track_to_dict(t: Track) -> dict:
    return {
        "id": t.id,
        "title": t.title or "",
        "artist": t.artist or "",
        "album": t.album or "",
        "genre": t.genre or "",
        "label": t.label or "",
        "year": t.year,
        "bpm": t.bpm,
        "key": t.key or t.key_raw or "",
        "rating": t.rating or 0,
        "play_count": t.play_count or 0,
        "duration": t.duration,
        "file_format": t.file_format or "",
        "bitrate": t.bitrate,
        "quality_grade": t.quality_grade or "grey",
        "date_added": t.date_added or "",
        "comment": t.comment or "",
        "analyzed": t.analyzed or False,
        "file_path": t.file_path or "",
        "ai_genre": t.ai_genre or "",
    }


def cue_to_dict(c: HotCue) -> dict:
    return {
        "id": c.id,
        "number": c.number,
        "position": c.position,
        "name": c.name or "",
        "color": [c.color_r, c.color_g, c.color_b],
    }


def beatgrid_to_dict(g: BeatGrid) -> dict:
    return {
        "id": g.id,
        "bpm": g.bpm,
        "start_position": g.start_position,
        "locked": g.locked,
    }


def playlist_to_dict(p: Playlist) -> dict:
    return {
        "id": p.id,
        "name": p.name,
        "parent_id": p.parent_id,
        "is_folder": p.is_folder,
        "sort_order": p.sort_order,
    }


def build_tree(playlists: list, parent_id=None) -> list:
    result = []
    for p in playlists:
        if p["parent_id"] == parent_id:
            children = build_tree(playlists, parent_id=p["id"])
            if children:
                p["children"] = children
            result.append(p)
    return result
