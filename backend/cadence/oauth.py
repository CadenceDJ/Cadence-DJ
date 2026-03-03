"""
Cadence OAuth
─────────────────────────────────────────────────────────────────
Handles OAuth 2.0 Authorization Code + PKCE for Spotify and
standard Authorization Code for SoundCloud.

The local FastAPI server acts as the OAuth callback receiver
(redirect_uri = http://localhost:8000/oauth/<provider>/callback).
Tokens are persisted to ~/Music/Cadence/tokens.json.

Setup (one-time, done by Nadim when publishing Cadence):
  Spotify:    developer.spotify.com → create app
              Redirect URI: http://localhost:8000/oauth/spotify/callback
              Copy the Client ID → SPOTIFY_CLIENT_ID below

  SoundCloud: soundcloud.com/you/apps → create app
              Redirect URI: http://localhost:8000/oauth/soundcloud/callback
              Copy the Client ID → SOUNDCLOUD_CLIENT_ID below
"""

import os
import json
import time
import hashlib
import base64
import urllib.parse
import urllib.request
import urllib.error
from pathlib import Path
from typing import Optional

# ── App credentials (public — safe to bundle) ────────────────
# Replace these once you've registered your apps:
SPOTIFY_CLIENT_ID    = "a208258a19f04af99797f6571ad4f404"
SOUNDCLOUD_CLIENT_ID     = "nHdlX3D1NYXckssLcUUy3Ym8IWKMLmJc"
SOUNDCLOUD_CLIENT_SECRET = "v6jJ8F7Y1Er6z4IY4pOArJCGipe3bCwz"  # Paste your SoundCloud client secret here

REDIRECT_BASE = "http://127.0.0.1:8000/oauth"

SPOTIFY_SCOPES = " ".join([
    "user-read-private",
    "user-read-email",
])

# ── Token storage ─────────────────────────────────────────────
TOKENS_PATH = Path.home() / "Music" / "Cadence" / "tokens.json"

def _load_tokens() -> dict:
    try:
        return json.loads(TOKENS_PATH.read_text())
    except Exception:
        return {}

def _save_tokens(tokens: dict):
    TOKENS_PATH.parent.mkdir(parents=True, exist_ok=True)
    TOKENS_PATH.write_text(json.dumps(tokens, indent=2))

def get_token(provider: str) -> Optional[dict]:
    return _load_tokens().get(provider)

def set_token(provider: str, data: dict):
    tokens = _load_tokens()
    tokens[provider] = {**data, "saved_at": time.time()}
    _save_tokens(tokens)

def delete_token(provider: str):
    tokens = _load_tokens()
    tokens.pop(provider, None)
    _save_tokens(tokens)

# ── PKCE helpers ──────────────────────────────────────────────
def _pkce_verifier() -> str:
    return base64.urlsafe_b64encode(os.urandom(32)).rstrip(b"=").decode()

def _pkce_challenge(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode()).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()

def _random_state() -> str:
    return base64.urlsafe_b64encode(os.urandom(16)).rstrip(b"=").decode()

# ── In-memory pending auth store ──────────────────────────────
# { state: { verifier, provider, expires_at } }
_pending: dict = {}

def _clean_pending():
    now = time.time()
    stale = [k for k, v in _pending.items() if v["expires_at"] < now]
    for k in stale:
        del _pending[k]


# ═══════════════════════════════════════════════════════════════
#  SPOTIFY
# ═══════════════════════════════════════════════════════════════

def spotify_auth_url() -> dict:
    """Generate Spotify Authorization Code + PKCE auth URL."""
    _clean_pending()
    verifier   = _pkce_verifier()
    challenge  = _pkce_challenge(verifier)
    state      = _random_state()

    _pending[state] = {
        "verifier":   verifier,
        "provider":   "spotify",
        "expires_at": time.time() + 600,
    }

    params = urllib.parse.urlencode({
        "client_id":             SPOTIFY_CLIENT_ID,
        "response_type":         "code",
        "redirect_uri":          f"{REDIRECT_BASE}/spotify/callback",
        "code_challenge_method": "S256",
        "code_challenge":        challenge,
        "state":                 state,
        "scope":                 SPOTIFY_SCOPES,
        "show_dialog":           "false",
    })
    return {
        "url": f"https://accounts.spotify.com/authorize?{params}",
        "state": state,
    }


def spotify_exchange(code: str, state: str) -> dict:
    """Exchange authorization code for access + refresh tokens."""
    pending = _pending.pop(state, None)
    if not pending:
        return {"error": "Invalid or expired state. Please try connecting again."}

    data = urllib.parse.urlencode({
        "client_id":     SPOTIFY_CLIENT_ID,
        "grant_type":    "authorization_code",
        "code":          code,
        "redirect_uri":  f"{REDIRECT_BASE}/spotify/callback",
        "code_verifier": pending["verifier"],
    }).encode()

    req = urllib.request.Request(
        "https://accounts.spotify.com/api/token",
        data=data,
        headers={
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent":   "Cadence/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            token_data = json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        body = e.read().decode()
        return {"error": f"Spotify token exchange failed: {body}"}
    except Exception as e:
        return {"error": str(e)}

    if "error" in token_data:
        return {"error": token_data["error_description"]}

    # Fetch user profile
    profile = _spotify_profile(token_data["access_token"])

    token_data["expires_at"] = time.time() + token_data.get("expires_in", 3600)
    token_data["profile"]    = profile

    set_token("spotify", token_data)
    return {"ok": True, "profile": profile}


def spotify_refresh() -> Optional[str]:
    """Refresh Spotify access token using the stored refresh token."""
    stored = get_token("spotify")
    if not stored or not stored.get("refresh_token"):
        return None

    # If still valid for 5+ minutes, return existing
    if stored.get("expires_at", 0) > time.time() + 300:
        return stored["access_token"]

    data = urllib.parse.urlencode({
        "client_id":     SPOTIFY_CLIENT_ID,
        "grant_type":    "refresh_token",
        "refresh_token": stored["refresh_token"],
    }).encode()

    req = urllib.request.Request(
        "https://accounts.spotify.com/api/token",
        data=data,
        headers={
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent":   "Cadence/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            new_data = json.loads(resp.read().decode())
    except Exception:
        return None

    if "error" in new_data:
        return None

    updated = {
        **stored,
        "access_token": new_data["access_token"],
        "expires_at":   time.time() + new_data.get("expires_in", 3600),
    }
    if "refresh_token" in new_data:
        updated["refresh_token"] = new_data["refresh_token"]

    set_token("spotify", updated)
    return updated["access_token"]


def _spotify_profile(access_token: str) -> dict:
    req = urllib.request.Request(
        "https://api.spotify.com/v1/me",
        headers={
            "Authorization": f"Bearer {access_token}",
            "User-Agent":    "Cadence/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode())
        images = data.get("images", [])
        return {
            "display_name": data.get("display_name") or data.get("id", ""),
            "email":        data.get("email", ""),
            "country":      data.get("country", ""),
            "avatar_url":   images[0]["url"] if images else "",
            "spotify_url":  data.get("external_urls", {}).get("spotify", ""),
            "plan":         data.get("product", ""),
        }
    except Exception:
        return {}


def spotify_status() -> dict:
    stored = get_token("spotify")
    if not stored:
        return {"connected": False}
    # Try to get a valid token (will refresh if expired)
    token = spotify_refresh()
    if not token:
        return {"connected": False}
    return {
        "connected": True,
        "profile":   stored.get("profile", {}),
    }


# ═══════════════════════════════════════════════════════════════
#  SOUNDCLOUD
# ═══════════════════════════════════════════════════════════════

def soundcloud_auth_url() -> dict:
    """Generate SoundCloud OAuth Authorization Code URL."""
    _clean_pending()
    state = _random_state()
    _pending[state] = {
        "provider":   "soundcloud",
        "expires_at": time.time() + 600,
    }

    params = urllib.parse.urlencode({
        "client_id":    SOUNDCLOUD_CLIENT_ID,
        "redirect_uri": f"{REDIRECT_BASE}/soundcloud/callback",
        "response_type":"code",
        "state":        state,
    })
    return {
        "url":   f"https://secure.soundcloud.com/connect?{params}",
        "state": state,
    }


def soundcloud_exchange(code: str, state: str) -> dict:
    """Exchange SoundCloud authorization code for tokens."""
    pending = _pending.pop(state, None)
    if not pending:
        return {"error": "Invalid or expired state. Please try connecting again."}

    data = urllib.parse.urlencode({
        "client_id":     SOUNDCLOUD_CLIENT_ID,
        "client_secret": SOUNDCLOUD_CLIENT_SECRET,
        "redirect_uri":  f"{REDIRECT_BASE}/soundcloud/callback",
        "grant_type":    "authorization_code",
        "code":          code,
    }).encode()

    req = urllib.request.Request(
        "https://api.soundcloud.com/oauth2/token",
        data=data,
        headers={
            "Content-Type": "application/x-www-form-urlencoded",
            "Accept":       "application/json",
            "User-Agent":   "Cadence/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            token_data = json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        body = e.read().decode()
        return {"error": f"SoundCloud token exchange failed: {body}"}
    except Exception as e:
        return {"error": str(e)}

    if "error" in token_data:
        return {"error": token_data.get("error_description", token_data["error"])}

    token_data["expires_at"] = time.time() + token_data.get("expires_in", 3600)
    profile = _soundcloud_profile(token_data["access_token"])
    token_data["profile"] = profile

    set_token("soundcloud", token_data)
    return {"ok": True, "profile": profile}


def _soundcloud_profile(access_token: str) -> dict:
    req = urllib.request.Request(
        f"https://api.soundcloud.com/me",
        headers={
            "Authorization": f"OAuth {access_token}",
            "Accept":        "application/json",
            "User-Agent":    "Cadence/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode())
        return {
            "display_name": data.get("full_name") or data.get("username", ""),
            "username":     data.get("username", ""),
            "avatar_url":   (data.get("avatar_url") or "").replace("-large", "-t200x200"),
            "followers":    data.get("followers_count", 0),
        }
    except Exception:
        return {}


def soundcloud_status() -> dict:
    stored = get_token("soundcloud")
    if not stored:
        return {"connected": False}
    return {
        "connected": True,
        "profile":   stored.get("profile", {}),
    }


def get_soundcloud_token() -> Optional[str]:
    stored = get_token("soundcloud")
    if not stored:
        return None
    return stored.get("access_token")
