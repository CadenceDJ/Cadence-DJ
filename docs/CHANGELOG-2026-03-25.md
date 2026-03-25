# Cadence Alpha — What's New (2026-03-25)

## Bulk Enrichment

- **Enrich Selected** — select tracks in Missing Tags, click one button, get metadata suggestions from Beatport, MusicBrainz, and AcoustID
- **Per-track review** — see exactly what will change before you apply. Every field shows current vs suggested with confidence scores
- **Apply, Skip, or Apply All** — full control over what gets written. Nothing changes without your approval
- **Fingerprint fallback** — tracks with no title or artist get identified via audio fingerprint (AcoustID) automatically
- **Derivative protection** — edits, remixes, bootlegs, and VIPs are flagged with a warning. Suggestions default to unchecked so your custom versions stay safe
- **Per-track progress** — see which track is being analyzed and whether it matched, in real time

## Health Repair

Every Health category now has **multi-select + batch actions**:

- **Missing Tags** — Enrich Selected, Edit Tags
- **Low Quality** — Flag Selected, Remove Selected
- **Stale Tracks** — Keep (dismiss from future scans), Remove Selected
- **Missing Files** — Relocate Selected (pick new folder), Remove Selected
- **Sync Conflicts** — Use Rekordbox for Selected, Use Serato for Selected

All destructive actions are visually distinct (red buttons) and require confirmation.

## Rekordbox Write Completeness

Enrichment now writes **all fields** to rekordbox — not just title and BPM. Genre, key, label, year, album, artist, and remixer all update in the rekordbox database with proper foreign key lookups.

## UX Improvements

- **Right-click menus in Health** — every Health drilldown now has context menus (Reveal in Finder, Copy Title, Track Info, Edit Tags, plus view-specific actions)
- **Health → Library round-trip** — when you leave Health to edit tags, a "Back to Health" banner returns you to exactly where you were
- **Sort improvements** — cleaner sort toggle on column headers
- **5 new columns** — Track Number, Date Modified, Analysis Status, Disc Number, Encoder (38 columns total across 7 groups)

## Under the Hood

- **Dev-mode keychain fix** — no more repeated macOS keychain prompts during development
- **Focus steal fix** — app no longer steals keyboard focus when it launches
- **Serato safety verified** — tag writes preserve all Serato analysis data (cues, beatgrid, markers)
- **Consolidation verified** — file consolidation updates rekordbox paths directly in the database
- **Architecture cleanup** — extracted 6 command modules from the monolith (health, consolidation, sync, duplicates, playlists, backups)
