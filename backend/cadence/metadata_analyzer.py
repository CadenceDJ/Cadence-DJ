"""
Cadence Metadata Cross-Analyzer
────────────────────────────────────────────────────────────────
Queries multiple services for a track, scores confidence,
and produces a field-by-field diff against current metadata.
"""

import re
from typing import Optional
from cadence.database import SessionLocal, Track
from cadence.metadata_search import (
    search_apple_music,
    search_spotify,
    search_soundcloud,
    get_spotify_audio_features,
)


# ── Fuzzy string similarity (no external deps) ────────────────

def _normalize(s: str) -> str:
    s = (s or "").lower().strip()
    s = re.sub(r"[\(\[\{].*?[\)\]\}]", "", s)
    s = re.sub(r"[^\w\s]", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def _similarity(a: str, b: str) -> float:
    """Simple token-overlap similarity 0.0-1.0."""
    a_tokens = set(_normalize(a).split())
    b_tokens = set(_normalize(b).split())
    if not a_tokens or not b_tokens:
        return 0.0
    intersection = a_tokens & b_tokens
    union = a_tokens | b_tokens
    return len(intersection) / len(union)


def _match_score(track: Track, result: dict) -> float:
    """
    Score how well a search result matches a known track.
    Returns 0.0 – 1.0
    """
    title_score  = _similarity(track.title or "", result.get("title", ""))
    artist_score = _similarity(track.artist or "", result.get("artist", ""))

    # ISRC is a guaranteed exact match
    if result.get("isrc") and hasattr(track, "isrc") and track.isrc == result["isrc"]:
        return 1.0

    # Weight: title 55%, artist 45%
    return title_score * 0.55 + artist_score * 0.45


# ── Per-field diff ────────────────────────────────────────────

ANALYZABLE_FIELDS = ["title", "artist", "album", "genre", "year", "label", "bpm", "key"]

def _build_diff(track: Track, best: dict) -> list:
    """
    Returns list of {field, current, suggested, confidence, changed}
    """
    diffs = []
    for field in ANALYZABLE_FIELDS:
        current   = getattr(track, field, None)
        suggested = best.get(field)

        # Normalize for comparison
        cur_str  = str(current).strip()  if current   is not None else ""
        sug_str  = str(suggested).strip() if suggested is not None else ""

        changed = (sug_str != "" and cur_str != sug_str)

        # Field-level confidence: base score from match, boosted if field is populated
        confidence = 0
        if suggested is not None and sug_str:
            confidence = 85 if changed else 100

        diffs.append({
            "field":      field,
            "current":    current,
            "suggested":  suggested,
            "changed":    changed,
            "confidence": confidence,
            "apply":      changed and confidence >= 70,
        })
    return diffs


# ── Main analyzer ─────────────────────────────────────────────

def analyze_track(
    track_id: int,
    credentials: dict,
) -> dict:
    """
    Query all configured services for a track and return:
    - results per service with match scores
    - best_match (highest score across all services)
    - field diff (current vs suggested)

    credentials = {
      "spotify_client_id": "...",
      "spotify_client_secret": "...",
      "soundcloud_client_id": "...",
    }
    """
    db = SessionLocal()
    try:
        track = db.query(Track).filter_by(id=track_id).first()
        if not track:
            return {"error": "Track not found"}

        query = f"{track.artist or ''} {track.title or ''}".strip()
        if not query:
            return {"error": "Track has no title or artist to search"}

        spotify_id     = credentials.get("spotify_client_id", "")
        spotify_secret = credentials.get("spotify_client_secret", "")
        sc_id          = credentials.get("soundcloud_client_id", "")

        # ── Query all services ──────────────────────────────
        service_results = {}

        # Apple Music
        apple_resp = search_apple_music(query, limit=5)
        service_results["apple"] = apple_resp.get("results", [])

        # Spotify
        if spotify_id and spotify_secret:
            sp_resp = search_spotify(query, spotify_id, spotify_secret, limit=5)
            service_results["spotify"] = sp_resp.get("results", [])
        else:
            service_results["spotify"] = []

        # SoundCloud
        if sc_id:
            sc_resp = search_soundcloud(query, sc_id, limit=5)
            service_results["soundcloud"] = sc_resp.get("results", [])
        else:
            service_results["soundcloud"] = []

        # ── Score every result ──────────────────────────────
        scored = []
        for source, results in service_results.items():
            for r in results:
                score = _match_score(track, r)
                scored.append({**r, "_score": score, "_source": source})

        scored.sort(key=lambda x: x["_score"], reverse=True)

        # ── Best match ──────────────────────────────────────
        best = scored[0] if scored else None
        best_score = best["_score"] if best else 0.0

        # Fetch Spotify audio features for the best Spotify match
        if best and best.get("_source") == "spotify" and best.get("spotify_id") and spotify_id and spotify_secret:
            features = get_spotify_audio_features(best["spotify_id"], spotify_id, spotify_secret)
            if features:
                best["bpm"] = features.get("bpm") or best.get("bpm")
                best["key"] = features.get("key") or best.get("key")
                best["energy"]       = features.get("energy")
                best["danceability"] = features.get("danceability")
                best["valence"]      = features.get("valence")
        elif best and best.get("_source") != "spotify":
            # Try to get Spotify features from any Spotify result
            for r in scored:
                if r.get("_source") == "spotify" and r.get("spotify_id") and r["_score"] > 0.5:
                    features = get_spotify_audio_features(r["spotify_id"], spotify_id, spotify_secret)
                    if features:
                        if not best.get("bpm") and features.get("bpm"):
                            best["bpm"] = features["bpm"]
                        if not best.get("key") and features.get("key"):
                            best["key"] = features["key"]
                        best["energy"]       = features.get("energy")
                        best["danceability"] = features.get("danceability")
                        best["valence"]      = features.get("valence")
                    break

        # ── Build diff ──────────────────────────────────────
        diff = _build_diff(track, best) if best else []

        return {
            "track_id":      track_id,
            "track_title":   track.title or "",
            "track_artist":  track.artist or "",
            "best_match":    best,
            "best_score":    round(best_score * 100),
            "diff":          diff,
            "service_counts": {k: len(v) for k, v in service_results.items()},
            "top_results":   scored[:8],
        }
    finally:
        db.close()
