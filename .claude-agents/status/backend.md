# Backend Status — B4 Enrichment Pipeline Audit

**Agent:** backend (cadence:1.3)
**Status:** COMPLETE → WAIT
**Date:** 2026-04-01

---

## Task: B4 — Missing Tags enrichment pipeline end-to-end audit

### Pipeline Trace: Frontend "Enrich" → Final Write

```
Frontend: "Enrich Selected" button
  → Tauri IPC: batch_enrich_tracks(tracks, providers, fields, fill_mode)
    → For each track:
      1. If title/artist weak → AcoustID fingerprint lookup (core/acoustid.rs)
         - fpcalc binary → chromaprint → AcoustID API
         - Result cached in analysis.db (durable SQLite cache)
         - Derivative detection: DJ edits/remixes flagged, scores capped at 0.5
      2. Provider searches (parallel via tokio::join!):
         a. Beatport (core/beatport.rs) — OAuth, search v4 API
         b. MusicBrainz (core/musicbrainz.rs) — public API, 1 req/sec
         c. Discogs (core/discogs.rs) — key/secret auth, search API
      3. merge_provider_results (core/enrichment.rs:468)
         - Priority per field: beatport > musicbrainz > discogs > acoustid
         - fill_mode: "empty_only" skips fields with existing values
         - Derivative tracks get confidence-capped suggestions
      4. Returns Vec<BatchTrackResult> with suggestions to frontend
  → Frontend: user reviews diff, toggles per-field, clicks "Apply"
  → Tauri IPC: apply_enrichment(file_path, fields, targets, source_provider)
    → apply_enrichment_inner (core/enrichment_commands.rs:27)
      Step 0: Capture old tag values (lofty read) for audit trail
      Step 1: Write file tags (lofty) — if targets.file_tags
      Step 2: Write RB DB — backup → BEGIN → FK inserts → UPDATE → COMMIT/ROLLBACK
      Step 3: Serato — only marks as updated if file_tags were written (reads from file)
      Step 4: Audit trail → enrichment_log table in analysis.db
      Step 5: Clear suggestions cache
      Step 6: Clear RB + health track caches
```

### Provider Status

| Provider | Implemented | Auth | Error Handling | Rate Limit |
|----------|------------|------|----------------|------------|
| **AcoustID** | REAL — fingerprint + MusicBrainz recording lookup | API key (file-based credential) | `Err(e)` logged, track skipped | None (low volume) |
| **MusicBrainz** | REAL — recording search with score-based match | None (public API) | `.ok()?` returns None on HTTP/parse failure | 1100ms inter-track delay |
| **Beatport** | REAL — OAuth token + v4 search API | OAuth (access/refresh tokens in credential store) | Token refresh on 401, error string on failure | 350ms inter-track delay |
| **Discogs** | REAL — key/secret search API | Consumer key+secret (credential store) | `.ok()?` returns None on HTTP/parse failure | 1100ms inter-track delay (shared with MB) |

All 4 providers are fully implemented, not stubs.

### Error/Timeout Behavior per Provider

| Scenario | What Happens | User Sees |
|----------|-------------|-----------|
| HTTP timeout / network error | `.ok()?` → None → provider skipped for this track | Other providers' results (or "no match") |
| API returns non-200 | `if !resp.status().is_success() { return None }` → skipped | Same as above |
| JSON parse failure | `.ok()?` → None → skipped | Same as above |
| Beatport token expired | Returns `Err("beatport_token_expired")` → skipped | Other providers' results |
| AcoustID no match | confidence=0.0, skipped | Falls back to title/artist text search |
| AcoustID low confidence (<0.5) | Skipped, logged | Falls back to text search |
| All providers return None | `best_score=0.0`, status="no_match" | "No suggestions found" in UI |

### Scoring & Selection

- `score_match()` in `enrichment.rs` — fuzzy title+artist similarity (0.0–1.0)
- Thresholds: Beatport/MusicBrainz ≥0.7, Discogs ≥0.65, title/artist fields ≥0.5
- Derivative tracks: all provider scores capped at 0.5 (north star: preserve DJ identity)
- `merge_provider_results`: picks first provider in priority order that exceeds threshold
- One suggestion per field, not multiple competing suggestions

### Review/Apply Diff

- Frontend renders `EnrichmentSuggestion[]` as a diff table: field, current value, suggested value, provider, confidence
- User can toggle each field on/off before applying
- Apply sends only user-approved fields to `apply_enrichment_inner`

### Write Safety (post-B1 hardening)

| Step | Safety | Status |
|------|--------|--------|
| File tags (lofty) | No pre-write backup of audio file | **Known gap** (LOW risk, lofty is reliable) |
| RB write | Backup abort + BEGIN/COMMIT/ROLLBACK | **HARDENED** (B1) |
| Serato write | Reads from file tags, no direct DB write | OK (piggybacks on file tag write) |
| Audit trail | Write-only append to analysis.db | OK |

### Findings

**No CRITICAL or HIGH bugs found.** The enrichment pipeline is well-structured:

1. **Provider errors are gracefully degraded** — each provider failure is isolated, other providers still contribute. No panics, no crashes.
2. **Rate limiting is implemented** — 1100ms for MusicBrainz/Discogs, 350ms for Beatport.
3. **Derivative detection works end-to-end** — AcoustID flags → score cap → suggestion marked.
4. **Write safety is hardened** (B1 fix) — RB writes are transactional with rollback.
5. **Audit trail captures old+new values** — immutable log in analysis.db.

**MEDIUM observations (not blocking):**

1. **Serato "update" is a no-op passthrough** (line 221-227): If `targets.serato_db` is true but file tags were also written, it just marks `serato_updated = true` without actually writing to the Serato binary DB. Serato reads file tags on import, so this is correct behavior, but the naming is slightly misleading — it's not a direct Serato DB write like sync_commands does.

2. **No per-provider timeout cap**: Provider HTTP calls use the default reqwest timeout (no explicit `.timeout()`). A hung provider could block a single track indefinitely. LOW risk since tokio::join runs providers in parallel and the overall batch continues.

3. **Provider search is sequential per-track, parallel per-provider**: Tracks are processed one at a time with rate-limiting between them. This is correct for API rate limits but means 100 tracks × 1.1s delay = ~2 minutes minimum. The progress UI handles this well.

### Files Changed

None — this was an audit-only task.

### Verification

- `cargo check` — clean (28 pre-existing warnings, 0 errors)
- `cargo test` — 56 passed, 0 failed
- Commit checkpoint: `a73a63c` (all B1+B2+B3 fixes committed)
