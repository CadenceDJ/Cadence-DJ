from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from cadence.database import SessionLocal, Track, Playlist, PlaylistTrack, HotCue, BeatGrid
from sqlalchemy import or_
from typing import Optional
import os

app = FastAPI(title="Cadence API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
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


# ── FILE RELOCATOR ──────────────────────────────────────────────────────────
from cadence.relocator import preview_relocation, execute_relocation

@app.get("/relocate/preview")
def relocate_preview(source: str = "all"):
    """
    Dry-run: returns all moves that would happen.
    source: "rekordbox" | "serato" | "all"
    """
    return preview_relocation(source=source)

@app.post("/relocate/execute")
def relocate_execute(body: dict):
    """
    Execute file relocation.
    Body: {
      track_ids?: number[],          // None = all eligible
      conflict_resolutions?: {       // keyed by track_id (string) or "__all__"
        "123": "skip"|"overwrite"|"rename",
        "__all__": "rename"          // fallback for any unresolved
      },
      source?: "rekordbox"|"serato"|"all"
    }
    """
    track_ids            = body.get("track_ids")
    conflict_resolutions = body.get("conflict_resolutions", {})
    source               = body.get("source", "all")
    return execute_relocation(
        track_ids=track_ids,
        conflict_resolutions=conflict_resolutions,
        source=source,
    )


# ── METADATA / MULTI-SERVICE ───────────────────────────────────────────────
from cadence.metadata_search import (
    search_apple_music, get_store_links, apply_metadata_to_track,
    search_spotify, search_soundcloud, get_spotify_audio_features,
)
from cadence.metadata_analyzer import analyze_track
from cadence import oauth as _oauth

@app.get("/metadata/store-links")
def store_links(q: str):
    return get_store_links(q)

@app.patch("/tracks/{track_id}/metadata")
def patch_track_metadata(track_id: int, body: dict):
    return apply_metadata_to_track(track_id, body)

@app.get("/metadata/search")
def metadata_search_override(q: str, source: str = "apple", limit: int = 10):
    """Search a specific service. source = apple | spotify | soundcloud
    Tokens come from stored OAuth — no credentials needed in the request."""
    if source == "apple":
        return search_apple_music(q, limit=limit)
    if source == "spotify":
        token = _oauth.spotify_refresh()
        if not token:
            return {"results": [], "total": 0, "error": "not_connected"}
        from cadence.metadata_search import _search_spotify_with_token
        return _search_spotify_with_token(q, token, limit=limit)
    if source == "soundcloud":
        token = _oauth.get_soundcloud_token()
        if not token:
            return {"results": [], "total": 0, "error": "not_connected"}
        from cadence.metadata_search import _search_soundcloud_with_token
        return _search_soundcloud_with_token(q, token, limit=limit)
    return {"results": [], "total": 0, "error": f"Unknown source: {source}"}

@app.get("/metadata/audio-features/{spotify_track_id}")
def spotify_audio_features(spotify_track_id: str,
    spotify_client_id: str = "", spotify_client_secret: str = ""):
    """Fetch BPM, key, energy, danceability from Spotify audio features."""
    features = get_spotify_audio_features(spotify_track_id, spotify_client_id, spotify_client_secret)
    if features is None:
        return {"error": "Could not fetch audio features"}
    return features

@app.post("/metadata/analyze/{track_id}")
def metadata_analyze(track_id: int, body: dict = {}):
    """
    Cross-analyze a library track against all configured services.
    Body: { spotify_client_id, spotify_client_secret, soundcloud_client_id }
    """
    return analyze_track(track_id, credentials=body)

@app.post("/metadata/apply/{track_id}")
def metadata_apply(track_id: int, body: dict):
    """Apply a subset of metadata fields to a library track."""
    from cadence.metadata_search import apply_metadata_to_track
    return apply_metadata_to_track(track_id, body)


@app.get("/metadata/candidates")
def metadata_candidates(limit: int = Query(default=200, le=500)):
    """
    Return tracks that are good candidates for metadata fixing.
    Criteria: missing genre, missing album, missing year, empty artist,
    or generic artist names.
    """
    db = SessionLocal()
    try:
        candidates = []
        tracks = db.query(Track).limit(limit + 200).all()  # overfetch to filter
        for t in tracks:
            issues = []
            if not t.genre or t.genre.strip() == "":
                issues.append("no_genre")
            if not t.album or t.album.strip() == "":
                issues.append("no_album")
            if not t.year:
                issues.append("no_year")
            if not t.artist or t.artist.strip() == "" or t.artist.strip().lower() in ("unknown artist", "unknown", "various", "n/a"):
                issues.append("no_artist")
            if not t.label or t.label.strip() == "":
                issues.append("no_label")
            if not t.key and not t.key_raw:
                issues.append("no_key")
            if issues:
                candidates.append({
                    "id": t.id,
                    "title": t.title or "",
                    "artist": t.artist or "",
                    "album": t.album or "",
                    "genre": t.genre or "",
                    "year": t.year,
                    "issues": issues,
                })
            if len(candidates) >= limit:
                break
        return {"candidates": candidates, "total": len(candidates)}
    finally:
        db.close()


@app.post("/metadata/analyze-batch")
def metadata_analyze_batch(body: dict):
    """
    Analyze a batch of tracks against music services.
    Body: { track_ids: number[] }
    Returns results one-by-one style (all at once, but frontend can stream).
    """
    track_ids = body.get("track_ids", [])
    if not track_ids:
        return {"results": [], "error": "No track_ids provided"}

    # Build credentials from stored OAuth tokens
    credentials = {}
    sp_token = _oauth.spotify_refresh()
    if sp_token:
        # Use a special key so analyzer knows to use token-based search
        credentials["spotify_access_token"] = sp_token

    results = []
    for tid in track_ids[:50]:  # cap at 50 per batch
        try:
            result = analyze_track(tid, credentials=credentials)
            if "error" not in result:
                changed_count = sum(1 for d in result.get("diff", []) if d.get("changed"))
                results.append({
                    "track_id": tid,
                    "title": result.get("track_title", ""),
                    "artist": result.get("track_artist", ""),
                    "best_score": result.get("best_score", 0),
                    "best_source": result.get("best_match", {}).get("_source", "") if result.get("best_match") else "",
                    "diff": result.get("diff", []),
                    "changed_count": changed_count,
                    "artwork_url": result.get("best_match", {}).get("artwork_url", "") if result.get("best_match") else "",
                })
            else:
                results.append({
                    "track_id": tid,
                    "title": result.get("track_title", ""),
                    "artist": result.get("track_artist", ""),
                    "best_score": 0,
                    "diff": [],
                    "changed_count": 0,
                    "error": result["error"],
                })
        except Exception as e:
            results.append({"track_id": tid, "error": str(e), "best_score": 0, "diff": [], "changed_count": 0})
    return {"results": results, "total": len(results)}


# ══════════════════════════════════════════════════════════════
#  OAUTH ROUTES
# ══════════════════════════════════════════════════════════════
from fastapi.responses import HTMLResponse

def _success_page(service: str, display_name: str) -> str:
    """Tiny browser page shown after a successful OAuth callback."""
    return f"""<!DOCTYPE html><html><head>
<title>Connected to {service}</title>
<meta charset="utf-8"/>
<style>
  * {{ margin:0; padding:0; box-sizing:border-box; }}
  body {{ font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text",sans-serif;
         background:#0b0b14; color:#fff; display:flex; align-items:center;
         justify-content:center; min-height:100vh; flex-direction:column; gap:16px; }}
  .icon {{ font-size:48px; }}
  h1 {{ font-size:22px; font-weight:800; letter-spacing:-.03em; }}
  p  {{ font-size:14px; color:rgba(255,255,255,.48); }}
  .pill {{ margin-top:8px; background:rgba(48,209,88,.14); border:1px solid rgba(48,209,88,.28);
           border-radius:100px; padding:6px 18px; font-size:13px; font-weight:600; color:#30d158; }}
</style>
</head><body>
<div class="icon">✅</div>
<h1>Connected to {service}!</h1>
<p>Signed in as <strong>{display_name}</strong></p>
<div class="pill">You can close this tab and return to Cadence</div>
<script>setTimeout(()=>window.close(),3000);</script>
</body></html>"""

def _error_page(service: str, message: str) -> str:
    return f"""<!DOCTYPE html><html><head>
<title>Connection failed</title>
<meta charset="utf-8"/>
<style>
  * {{ margin:0; padding:0; box-sizing:border-box; }}
  body {{ font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text",sans-serif;
         background:#0b0b14; color:#fff; display:flex; align-items:center;
         justify-content:center; min-height:100vh; flex-direction:column; gap:12px; }}
  h1 {{ font-size:20px; font-weight:800; color:#ff453a; }}
  p  {{ font-size:13px; color:rgba(255,255,255,.48); max-width:360px; text-align:center; }}
</style>
</head><body>
<div style="font-size:48px">❌</div>
<h1>Could not connect to {service}</h1>
<p>{message}</p>
<p>Close this tab and try again in Cadence.</p>
</body></html>"""


# ── Spotify ──────────────────────────────────────────────────

@app.get("/oauth/spotify/start")
def oauth_spotify_start():
    return _oauth.spotify_auth_url()

@app.get("/oauth/spotify/callback", response_class=HTMLResponse)
def oauth_spotify_callback(code: str = "", state: str = "", error: str = ""):
    if error:
        return HTMLResponse(_error_page("Spotify", error))
    if not code or not state:
        return HTMLResponse(_error_page("Spotify", "Missing code or state."))
    result = _oauth.spotify_exchange(code, state)
    if "error" in result:
        return HTMLResponse(_error_page("Spotify", result["error"]))
    name = result.get("profile", {}).get("display_name", "")
    return HTMLResponse(_success_page("Spotify", name))

@app.get("/oauth/spotify/status")
def oauth_spotify_status():
    return _oauth.spotify_status()

@app.delete("/oauth/spotify")
def oauth_spotify_disconnect():
    _oauth.delete_token("spotify")
    return {"ok": True}


# ── SoundCloud ───────────────────────────────────────────────

@app.get("/oauth/soundcloud/start")
def oauth_soundcloud_start():
    return _oauth.soundcloud_auth_url()

@app.get("/oauth/soundcloud/callback", response_class=HTMLResponse)
def oauth_soundcloud_callback(code: str = "", state: str = "", error: str = ""):
    if error:
        return HTMLResponse(_error_page("SoundCloud", error))
    if not code or not state:
        return HTMLResponse(_error_page("SoundCloud", "Missing code or state."))
    result = _oauth.soundcloud_exchange(code, state)
    if "error" in result:
        return HTMLResponse(_error_page("SoundCloud", result["error"]))
    name = result.get("profile", {}).get("display_name", "")
    return HTMLResponse(_success_page("SoundCloud", name))

@app.get("/oauth/soundcloud/status")
def oauth_soundcloud_status():
    return _oauth.soundcloud_status()

@app.delete("/oauth/soundcloud")
def oauth_soundcloud_disconnect():
    _oauth.delete_token("soundcloud")
    return {"ok": True}


# ── Combined status (one call to get all) ────────────────────

@app.get("/oauth/status")
def oauth_status():
    return {
        "spotify":    _oauth.spotify_status(),
        "soundcloud": _oauth.soundcloud_status(),
        "apple":      {"connected": True},   # iTunes API — always available
    }
