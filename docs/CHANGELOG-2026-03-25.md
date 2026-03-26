# Cadence Alpha — What's New (2026-03-25)

## Bulk Enrichment

- **Enrich Selected** — select tracks in Missing Tags, click one button, get metadata suggestions from Beatport and MusicBrainz
- **Per-track review** — see exactly what will change before you apply. Every field shows current vs suggested with confidence scores
- **Apply, Skip, or Apply All** — full control over what gets written. Nothing changes without your approval
- **Fingerprint fallback** — tracks with no title or artist get identified via audio fingerprint (AcoustID) automatically
- **Derivative protection** — edits, remixes, bootlegs, and VIPs are flagged with a warning. Suggestions default to unchecked so your custom versions stay safe
- **Per-track progress** — see which track is being analyzed and whether it matched, in real time
- **Accept High-Confidence** — one click to auto-apply all suggestions above 80% confidence. Low-confidence and derivative matches stay for manual review
- **Title cleaning** — junk numbering ("03 - ", "A1 ") is stripped before searching, so "03 - Strobe DJ Edit" finds "Strobe DJ Edit" correctly
- **Confidence tooltips** — hover any confidence score to understand what drives it and whether to trust the match
- **No-match guidance** — when no match is found, a "Search in Music Stores →" link helps you try a manual search
- **Post-apply refresh** — enriched tracks immediately disappear from the Missing Tags list after applying
- **Parallel enrichment** — batch enrichment now queries providers concurrently for faster results

## Health Repair

Every Health category now has **multi-select + batch actions**:

- **Missing Tags** — Enrich Selected, Edit Tags
- **Low Quality** — Flag Selected, Remove Selected
- **Stale Tracks** — Keep (dismiss from future scans), Remove Selected
- **Missing Files** — Relocate Selected (with path preview), Remove Selected, Scan for File on disk
- **Sync Conflicts** — Use Rekordbox for Selected, Use Serato for Selected

All destructive actions are visually distinct (red buttons) and require confirmation.

### Missing Files — Smarter Recovery

- **Folder-move detection** — if many tracks share a missing folder (e.g., an external drive was renamed), Cadence detects the pattern and offers "Pick new location" to fix them all at once
- **Scan for file** — per-track 🔍 button searches ~/Music, ~/Downloads, ~/Desktop, and mounted volumes for the filename. Click a found path to relocate instantly
- **Batch relocate preview** — see the old → new path mapping before executing. Warning shown when paths come from scattered locations
- **Auto-clear on re-scan** — if a file reappears at its original path, it's automatically removed from Missing Files on next scan
- **Flag = immediate dismiss** — flagging a track in Low Quality or Stale Tracks immediately removes it from the list (persists across sessions)

### Low Quality — Find Better Versions

- **Find HQ Version** — per-track ↑ button navigates to Music Stores with the track's title and artist pre-filled, so you can search for a higher-quality version

## Rekordbox Write Completeness

Enrichment now writes **all fields** to rekordbox — not just title and BPM. Genre, key, label, year, album, artist, and remixer all update in the rekordbox database with proper foreign key lookups.

## File Consolidation

- **Custom destination folder** — choose any folder instead of the default. "Change…" button opens a native folder picker
- **Folder structure options** — organize by Artist (default), Artist/Album, Genre/Artist, or Flat. Live path preview shows the exact structure
- **Consolidate Both** — new "Both" option organizes rekordbox and Serato libraries in one pass

## Waveform

- **Keyboard shortcuts** — spacebar play/pause, ← → seek ±5 seconds, +/- zoom in/out
- **Overview strip** — thin mini-waveform below the zoomed view shows the full track at a glance. Click to seek. Shows visible region and playhead position
- **Persistent zoom** — zoom level persists across track changes and app restarts

## UX Improvements

- **Right-click menus in Health** — every Health drilldown now has context menus (Reveal in Finder, Copy Title, Track Info, Edit Tags, plus view-specific actions)
- **Health → Library round-trip** — when you leave Health to edit tags, a "Back to Health" banner returns you to exactly where you were
- **Multi-column sort** — shift+click column headers to add secondary/tertiary sort. Sort level indicators (1↑ 2↓) shown when multiple sorts are active
- **5 new columns** — Track Number, Date Modified, Analysis Status, Disc Number, Encoder (38 columns total across 7 groups)

## Under the Hood

- **Dev-mode keychain fix** — no more repeated macOS keychain prompts during development
- **Focus steal fix** — app no longer steals keyboard focus when it launches
- **Serato safety verified** — tag writes preserve all Serato analysis data (cues, beatgrid, markers)
- **Consolidation verified** — file consolidation updates rekordbox paths directly in the database
- **Architecture cleanup** — extracted 6 backend modules + 2 frontend components (BatchEnrichUI, HealthContextMenu) from monoliths
- **Test foundation** — Vitest setup with 10 enrichment unit tests; 25 Rust backend tests
- **14 visual polish fixes** — from the UI/UX audit: drilldown readability, nav active state, topbar glass, toggle visibility, brand identity on error/update screens, and more
- **Entitlement gates** — batch actions now check plan entitlements before executing
