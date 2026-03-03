"""
Cadence Metadata Search
Searches external music platforms to look up and fix track metadata.

Apple Music / iTunes Search API  -- FREE, no auth required
Spotify Web API                  -- requires client_id + client_secret
SoundCloud API                   -- requires client_id
Beatport / BeatSource            -- deep-link search URLs
"""

import json
import time
import base64
import urllib.parse
import urllib.request
import urllib.error
from typing import Optional
from cadence.database import SessionLocal, Track

_spotify_token_cache: dict = {}


def search_apple_music(query: str, limit: int = 10) -> dict:
    q   = urllib.parse.quote(query.strip())
    url = f"https://itunes.apple.com/search?term={q}&media=music&limit={limit}&country=us"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Cadence/1.0"})
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode())
        results = []
        for item in data.get("results", []):
            year = None
            rd = item.get("releaseDate", "")
            if rd and len(rd) >= 4:
                try: year = int(rd[:4])
                except ValueError: pass
            artwork = item.get("artworkUrl100", "")
            if artwork:
                artwork = artwork.replace("100x100bb", "400x400bb")
            results.append({
                "source": "apple", "title": item.get("trackName", ""),
                "artist": item.get("artistName", ""), "album": item.get("collectionName", ""),
                "genre": item.get("primaryGenreName", ""), "year": year,
                "duration_ms": item.get("trackTimeMillis"), "track_number": item.get("trackNumber"),
                "artwork_url": artwork, "store_url": item.get("trackViewUrl", ""),
                "preview_url": item.get("previewUrl", ""), "isrc": None,
                "label": None, "bpm": None, "key": None, "popularity": None,
            })
        return {"results": results, "total": len(results)}
    except Exception as e:
        return {"results": [], "total": 0, "error": str(e)}


def _get_spotify_token(client_id: str, client_secret: str) -> Optional[str]:
    now = time.time()
    cached = _spotify_token_cache.get(client_id)
    if cached and now < cached[1] - 60:
        return cached[0]
    credentials = urllib.parse.urlencode({"grant_type": "client_credentials"}).encode()
    b64 = base64.b64encode(f"{client_id}:{client_secret}".encode()).decode()
    req = urllib.request.Request(
        "https://accounts.spotify.com/api/token", data=credentials,
        headers={"Authorization": f"Basic {b64}", "Content-Type": "application/x-www-form-urlencoded"},
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode())
        token = data["access_token"]
        _spotify_token_cache[client_id] = (token, now + data.get("expires_in", 3600))
        return token
    except Exception:
        return None


def search_spotify(query: str, client_id: str, client_secret: str, limit: int = 10) -> dict:
    if not client_id or not client_secret:
        return {"results": [], "total": 0, "error": "Spotify credentials not configured"}
    token = _get_spotify_token(client_id, client_secret)
    if not token:
        return {"results": [], "total": 0, "error": "Could not authenticate with Spotify"}
    q = urllib.parse.quote(query.strip())
    url = f"https://api.spotify.com/v1/search?q={q}&type=track&limit={limit}&market=US"
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}", "User-Agent": "Cadence/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode())
        results = []
        for item in data.get("tracks", {}).get("items", []):
            album = item.get("album", {})
            artists = item.get("artists", [])
            images = album.get("images", [])
            artwork = images[0]["url"] if images else ""
            year = None
            rd = album.get("release_date", "")
            if rd and len(rd) >= 4:
                try: year = int(rd[:4])
                except ValueError: pass
            results.append({
                "source": "spotify", "title": item.get("name", ""),
                "artist": ", ".join(a["name"] for a in artists),
                "album": album.get("name", ""), "genre": "", "year": year,
                "duration_ms": item.get("duration_ms"), "track_number": item.get("track_number"),
                "artwork_url": artwork, "store_url": item.get("external_urls", {}).get("spotify", ""),
                "preview_url": item.get("preview_url") or "", "isrc": item.get("external_ids", {}).get("isrc"),
                "label": None, "bpm": None, "key": None,
                "popularity": item.get("popularity"), "spotify_id": item.get("id"),
            })
        return {"results": results, "total": len(results)}
    except Exception as e:
        return {"results": [], "total": 0, "error": str(e)}


def get_spotify_audio_features(track_id: str, client_id: str, client_secret: str) -> Optional[dict]:
    if not client_id or not client_secret:
        return None
    token = _get_spotify_token(client_id, client_secret)
    if not token:
        return None
    url = f"https://api.spotify.com/v1/audio-features/{track_id}"
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}", "User-Agent": "Cadence/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode())
        key_names = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"]
        key_int = data.get("key", -1)
        mode    = data.get("mode", -1)
        key_str = None
        if 0 <= key_int <= 11 and mode in (0, 1):
            key_str = f"{key_names[key_int]} {'maj' if mode == 1 else 'min'}"
        return {
            "bpm": round(data["tempo"], 1) if data.get("tempo") else None,
            "key": key_str,
            "energy": round(data["energy"] * 100) if data.get("energy") is not None else None,
            "danceability": round(data["danceability"] * 100) if data.get("danceability") is not None else None,
            "valence": round(data["valence"] * 100) if data.get("valence") is not None else None,
        }
    except Exception:
        return None


def search_soundcloud(query: str, client_id: str, limit: int = 10) -> dict:
    if not client_id:
        return {"results": [], "total": 0, "error": "SoundCloud client ID not configured"}
    q = urllib.parse.quote(query.strip())
    url = f"https://api.soundcloud.com/tracks?q={q}&client_id={client_id}&limit={limit}&linked_partitioning=1"
    req = urllib.request.Request(url, headers={"User-Agent": "Cadence/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode())
        items = data.get("collection", data) if isinstance(data, dict) else data
        if not isinstance(items, list):
            items = []
        results = []
        for item in items[:limit]:
            artwork = item.get("artwork_url") or ""
            if artwork:
                artwork = artwork.replace("-large", "-t500x500")
            year = None
            ca = item.get("created_at", "")
            if ca and len(ca) >= 4:
                try: year = int(ca[:4])
                except ValueError: pass
            results.append({
                "source": "soundcloud", "title": item.get("title", ""),
                "artist": item.get("user", {}).get("username", ""),
                "album": "", "genre": item.get("genre", ""), "year": year,
                "duration_ms": item.get("duration"), "track_number": None,
                "artwork_url": artwork, "store_url": item.get("permalink_url", ""),
                "preview_url": "", "isrc": None, "label": item.get("label_name") or None,
                "bpm": item.get("bpm") or None, "key": None,
                "popularity": item.get("playback_count"), "sc_id": item.get("id"),
            })
        return {"results": results, "total": len(results)}
    except urllib.error.HTTPError as e:
        if e.code == 401:
            return {"results": [], "total": 0, "error": "Invalid SoundCloud client ID"}
        return {"results": [], "total": 0, "error": f"SoundCloud error: {e.code}"}
    except Exception as e:
        return {"results": [], "total": 0, "error": str(e)}


PLATFORMS = {
    "beatport":   {"name": "Beatport",    "color": "#01FF95", "url": "https://www.beatport.com/search?q={q}"},
    "beatsource": {"name": "BeatSource",  "color": "#FF6B35", "url": "https://www.beatsource.com/search?q={q}"},
    "soundcloud": {"name": "SoundCloud",  "color": "#FF5500", "url": "https://soundcloud.com/search?q={q}"},
    "spotify":    {"name": "Spotify",     "color": "#1DB954", "url": "https://open.spotify.com/search/{q}"},
}


def get_store_links(query: str) -> dict:
    q = urllib.parse.quote(query.strip())
    return {key: {**info, "search_url": info["url"].format(q=q)} for key, info in PLATFORMS.items()}


def apply_metadata_to_track(track_id: int, metadata: dict) -> dict:
    db = SessionLocal()
    try:
        track = db.query(Track).filter_by(id=track_id).first()
        if not track:
            return {"error": "Track not found"}
        ALLOWED = ["title", "artist", "album", "genre", "year", "label", "comment", "bpm", "key"]
        for field in ALLOWED:
            if field in metadata and metadata[field] is not None:
                setattr(track, field, metadata[field])
        db.commit()
        return {"ok": True, "track_id": track_id}
    finally:
        db.close()


# ── OAuth token-based search helpers ────────────────────────
# Called from api.py using the stored OAuth access tokens.

def _search_spotify_with_token(query: str, access_token: str, limit: int = 10) -> dict:
    """Search Spotify using a pre-validated OAuth access token."""
    q   = urllib.parse.quote(query.strip())
    url = f"https://api.spotify.com/v1/search?q={q}&type=track&limit={limit}&market=US"
    req = urllib.request.Request(url, headers={
        "Authorization": f"Bearer {access_token}",
        "User-Agent":    "Cadence/1.0",
    })
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode())
        results = []
        for item in data.get("tracks", {}).get("items", []):
            album   = item.get("album", {})
            artists = item.get("artists", [])
            images  = album.get("images", [])
            artwork = images[0]["url"] if images else ""
            year = None
            rd   = album.get("release_date", "")
            if rd and len(rd) >= 4:
                try: year = int(rd[:4])
                except ValueError: pass
            results.append({
                "source": "spotify", "title": item.get("name", ""),
                "artist": ", ".join(a["name"] for a in artists),
                "album": album.get("name", ""), "genre": "", "year": year,
                "duration_ms": item.get("duration_ms"), "track_number": item.get("track_number"),
                "artwork_url": artwork, "store_url": item.get("external_urls", {}).get("spotify", ""),
                "preview_url": item.get("preview_url") or "", "isrc": item.get("external_ids", {}).get("isrc"),
                "label": None, "bpm": None, "key": None,
                "popularity": item.get("popularity"), "spotify_id": item.get("id"),
            })
        return {"results": results, "total": len(results)}
    except Exception as e:
        return {"results": [], "total": 0, "error": str(e)}


def _search_soundcloud_with_token(query: str, access_token: str, limit: int = 10) -> dict:
    """Search SoundCloud using a pre-validated OAuth access token."""
    q   = urllib.parse.quote(query.strip())
    url = f"https://api.soundcloud.com/tracks?q={q}&limit={limit}&linked_partitioning=1"
    req = urllib.request.Request(url, headers={
        "Authorization": f"OAuth {access_token}",
        "Accept":        "application/json; charset=utf-8",
        "User-Agent":    "Cadence/1.0",
    })
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode())
        items = data.get("collection", data) if isinstance(data, dict) else data
        if not isinstance(items, list): items = []
        results = []
        for item in items[:limit]:
            artwork = item.get("artwork_url") or ""
            if artwork: artwork = artwork.replace("-large", "-t500x500")
            year = None
            ca = item.get("created_at", "")
            if ca and len(ca) >= 4:
                try: year = int(ca[:4])
                except ValueError: pass
            results.append({
                "source": "soundcloud", "title": item.get("title", ""),
                "artist": item.get("user", {}).get("username", ""),
                "album": "", "genre": item.get("genre", ""), "year": year,
                "duration_ms": item.get("duration"), "track_number": None,
                "artwork_url": artwork, "store_url": item.get("permalink_url", ""),
                "preview_url": "", "isrc": None, "label": item.get("label_name") or None,
                "bpm": item.get("bpm") or None, "key": None,
                "popularity": item.get("playback_count"), "sc_id": item.get("id"),
            })
        return {"results": results, "total": len(results)}
    except Exception as e:
        return {"results": [], "total": 0, "error": str(e)}
