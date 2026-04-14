# Cadence v0.9.4 Beta Launch Matrix

Last updated: 2026-04-06 23:30
> **2026-04-14 addendum:** body below reflects v0.9.4 surface-by-surface
> status. For current-version canonical truth see `plans/current-plan.md`.
> A new Must-Fix-Before-Beta item has been added at the end of this file:
> "Non-blocking remediation via Activity / Task Center".

## Legend
- **RP** = Runtime-Proven (user screenshot or human-verified)
- **CC** = Code-Complete, not runtime-verified
- **FW** = Functionally Works, design weak
- **HG** = Human-Gated (can't verify without user)
- **BL** = Below the line for beta

---

## 1. App Shell / Sidebar / Navigation
**Purpose:** Primary navigation, library switching, health counts, account tray
**Beta functionality:** Navigate all surfaces, show health counts, switch libraries
**Design quality:** macOS glass sidebar, brand colors, clear hierarchy
**Status:** RP — user screenshots confirmed sidebar with populated health counts, library switching, playlist tree
**Launch risk:** LOW — this is the most-seen surface and has been stable
**Visual changes this session:** Glow cleanup (feedback dot, health dot, plan badge). Ambient background rethink (orbs → container gradients). Both CC not RP.
**Next action:** Visual confirmation of ambient background change

## 2. Library / All Tracks
**Purpose:** Core track table — browse, sort, filter, search, inline edit, load to deck
**Beta functionality:** Display 20K+ tracks, all columns, sort, search, context menu, deck load, waveform, audio
**Design quality:** Dense data table, readable at distance, keyboard-driven
**Status:** RP — user screenshots #11, #14 showed real 23K library. Audio human-verified.
**Launch risk:** LOW — deepest surface (3285 lines), heavily tested
**Visual changes this session:** Empty data "—" cleanup (~40 cells → blank). Rating stars hide when 0. "Unknown Artist" → blank. CC not RP at full resolution.
**Next action:** Visual confirmation of empty data cleanup. Risk: info panel may feel weak without placeholders.

## 3. Health Overview (post-scan results)
**Purpose:** Show health score, 6 category cards with issue counts, repair order
**Beta functionality:** Score ring, 6 cards clickable to drilldowns, re-scan button
**Design quality:** CleanMyMac-inspired command center
**Status:** RP — user screenshot #1 showed 70% score, 6 cards with real counts. BUT 4/6 cards were gray (hex color bug, now fixed CC).
**Launch risk:** MEDIUM — hex color fix is mechanically correct but visual result with all 6 proper colors not yet seen
**Visual changes this session:** Hex color fix (4 cards). Glow cleanup (icon shadows removed). Ambient background rethink.
**Next action:** Visual confirmation with proper colors

## 4. Library Health (idle/scan page)
**Purpose:** Entry point for health scan — "Analyze Library" CTA, scanning animation
**Beta functionality:** Start scan, see progress, auto-navigate to overview on completion
**Design quality:** Vinyl turntable animation, glass cards, brand gradient CTA
**Status:** RP — multiple screenshots showed idle state rendering correctly
**Launch risk:** LOW
**Visual changes this session:** Hex color fix on MODULES. Vinyl glow cleanup. Ambient background rethink.
**Next action:** None critical. Design overlap with Health Overview is a deferred proposal.

## 5. Health Drilldown — Missing Files
**Purpose:** Show tracks with broken file paths, relocate/scan/remove actions
**Beta functionality:** Track list, batch scan, individual relocate, folder-move detection
**Design quality:** Virtualized list, loading/error/empty states, BetaNote trust label
**Status:** CC — agent analysis confirmed structure. Never seen with real data at runtime.
**Launch risk:** MEDIUM — this is the #1 repair step. If it renders broken with real data, trust is damaged.
**Next action:** Runtime verification with real data (requires navigating there after scan)

## 6. Health Drilldown — Duplicates
**Purpose:** Detect and resolve duplicate tracks across libraries
**Beta functionality:** Cluster scanning, sidebar review, per-cluster keep/remove, batch apply, restore previous
**Design quality:** Complex multi-panel layout, 2610 lines shared with other health surfaces
**Status:** CC — agent analysis confirmed structure. BetaNote added this session.
**Launch risk:** MEDIUM — the cluster review UI is dense and may confuse first-time users
**Next action:** Runtime verification. BetaNote should help orientation.

## 7. Health Drilldown — Low Quality
**Purpose:** Flag tracks below bitrate threshold
**Beta functionality:** Track list with bitrate badges, remove/replace actions
**Design quality:** Color-coded bitrate indicators, BetaNote added
**Status:** CC — structurally sound per agent analysis
**Launch risk:** LOW — straightforward list surface
**Next action:** Runtime verification

## 8. Health Drilldown — Missing Tags
**Purpose:** Find tracks with incomplete metadata, enrich via providers
**Beta functionality:** Track list with missing field pills, batch enrichment via MusicBrainz/Beatport
**Design quality:** Provider status indicators, enrichment progress, auth-limited fallback messaging
**Status:** CC — provider indicator and fallback messaging exist. BatchEnrichUI is 500+ lines with full state machine.
**Launch risk:** MEDIUM — the enrichment flow is the most complex user journey. MusicBrainz batch path never tested e2e.
**Next action:** E2e verification of enrichment flow on real tracks

## 9. Health Drilldown — Stale Tracks
**Purpose:** Show unplayed tracks (zero software plays)
**Beta functionality:** Track list, CDJ disclaimer, remove actions
**Design quality:** Honest messaging about hardware plays
**Status:** CC
**Launch risk:** LOW — simple list with honest disclaimers
**Next action:** Runtime verification

## 10. Health Drilldown — Sync Conflicts
**Purpose:** Resolve metadata conflicts between rekordbox and Serato
**Beta functionality:** Per-field conflict cards (RB vs SR), resolution buttons, batch resolve with confirmation
**Design quality:** Dual-value cards, BetaNote safety warning
**Status:** CC — BetaNote added. This is the highest-risk write operation.
**Launch risk:** HIGH — writes to both ecosystems. If resolution corrupts data, trust is destroyed.
**Next action:** Runtime verification. Confirmation gate must work correctly.

## 11. Waveform / Deck / Playback
**Purpose:** Load tracks, visualize waveform, play audio, show cues/beats
**Beta functionality:** ANLZ cache → FFT fallback → error + retry. Audio playback via Rust.
**Design quality:** Waveform renderer, hot cues, beat grid, zoom, elapsed time
**Status:** RP (audio) + CC (waveform error state). Audio human-verified. Error state code exists but never rendered.
**Launch risk:** LOW for playback, MEDIUM for waveform on uncached tracks
**Next action:** Load a track without ANLZ cache to verify error → retry renders

## 12. Backups
**Purpose:** Create, browse, restore library backups
**Beta functionality:** Manual backup, history list, restore with confirmation, iCloud sync
**Design quality:** BetaNote, honest restore warning, row-level restore button
**Status:** CC — agent analysis confirmed restore dialog is properly implemented. Never clicked.
**Launch risk:** MEDIUM — restore is destructive. Dialog must appear and Cancel must work.
**Next action:** HG — human click on Restore → Cancel

## 13. Export to USB
**Purpose:** Export tracks to USB drive in rekordbox-compatible format
**Beta functionality:** Playlist selection, folder structure, progress bar
**Design quality:** BetaNote with hardware testing advice
**Status:** RP — prior session screenshots showed real track data in export view
**Launch risk:** LOW
**Next action:** None critical

## 14. Stores / Beatport
**Purpose:** Search and preview tracks from Beatport
**Beta functionality:** Auth, search, preview, genre suggestions
**Design quality:** BetaNote, auth-gated experience
**Status:** RP — prior screenshots showed store panel rendering
**Launch risk:** LOW (auth-gated, not core to beta)
**Next action:** None critical

## 15. Set Builder / Prep
**Purpose:** Generate DJ sets based on BPM, key, genre
**Beta functionality:** Form inputs, generate set, track list output
**Design quality:** BetaNote, centered layout
**Status:** RP — prior screenshots showed form rendering
**Launch risk:** LOW
**Next action:** None critical

## 16. Practice Mode
**Purpose:** BPM transition challenges, mix compatibility
**Beta functionality:** Track suggestions, crossfader, BPM matching
**Design quality:** BetaNote, centered layout
**Status:** RP — prior screenshots showed rendering
**Launch risk:** LOW
**Next action:** None critical

## 17. Sync
**Purpose:** Sync tracks between rekordbox and Serato
**Beta functionality:** Direction picker, scanning, preview, sync execution
**Design quality:** BetaNote with safety warning, state machine
**Status:** RP — prior screenshots showed direction picker
**Launch risk:** HIGH — writes to both ecosystems. Same risk profile as sync conflicts.
**Next action:** HG — requires careful human testing of actual sync execution

## 18. Organize / File Consolidation
**Purpose:** Manage playlists, consolidate files
**Beta functionality:** Playlist management, file move + reference update
**Design quality:** BetaNote with backup advice
**Status:** CC
**Launch risk:** MEDIUM — file consolidation is destructive
**Next action:** HG for file consolidation. Playlist management is lower risk.

## 19. Insights / Analytics
**Purpose:** Library statistics — BPM distribution, genre breakdown, key distribution
**Beta functionality:** Charts and stats from real library data
**Design quality:** BetaNote
**Status:** RP — prior screenshots showed analytics rendering with real data
**Launch risk:** LOW
**Next action:** None critical

## 20. Account / Settings / Feedback / Community
**Purpose:** User account, app settings, feedback, community features
**Beta functionality:** OAuth, preferences, feedback form, community profile
**Design quality:** BetaNotes on Community
**Status:** RP — prior screenshots showed all rendering
**Launch risk:** LOW
**Next action:** None critical

---

## Summary (Updated after deep analysis)

| Risk Level | Screens | Notes |
|-----------|---------|-------|
| HIGH | Sync execution (human-gated) | Writes to both DBs. Confirmation + backup verified in code. |
| MEDIUM-LOW | Sync Conflicts resolution | 3-layer protection verified: modal + auto-backup + BetaNote. Human-gated for runtime click. |
| MEDIUM-LOW | Health drilldowns (all 6) | Code-verified: virtualized lists, loading/error/empty states, repair actions. Never seen at runtime. |
| MEDIUM-LOW | Missing Tags enrichment | Provider indicators + fallback messaging exist. MusicBrainz batch e2e untested. |
| MEDIUM-LOW | Backup restore | Agent-verified: dialog + Cancel + honest messaging. Human-gated for click. |
| LOW | All compound CSS changes | Ambient/glow/empty-data changes need visual confirmation but are low functional risk. |
| LOW | Everything else | Runtime-proven or structurally low-risk. |

## Deep Verification Status

### Write Safety (the highest-risk operations)
- **Sync conflict resolution**: 3-layer protection verified (frontend modal with preview/Cancel, backend auto-backup-or-abort, BetaNote warning)
- **Batch track removal**: Requires typed "REMOVE" confirmation for >10 tracks
- **File consolidation**: Requires human-gated testing
- **Sync execution**: Requires human-gated testing

### Data Pipeline Verification
- **Missing Files**: `get_missing_files_tracks()` filters by `!Path::exists()` — returns real file paths
- **Duplicates**: `detect_duplicates()` returns 2,508 clusters from 41K tracks — proven via smoke test
- **Low Quality**: `get_low_quality_tracks()` — bitrate-based filtering
- **Missing Tags**: `get_missing_tags_tracks()` — metadata completeness check
- **Stale Tracks**: `get_stale_tracks()` — zero play count filter with 30-day grace
- **Sync Conflicts**: `get_sync_conflicts_detailed()` — per-field RB vs SR comparison

### Frontend Component Verification (agent analysis)
- Virtualized lists (34px rows, 12 overscan) handle 3,000+ tracks
- Loading skeleton (8 rows, staggered animation)
- Error state with retry button and cache clear
- Empty state with "Next" repair step guidance
- Drilldown cache prevents redundant loads
- All repair actions wired with confirmation gates

---

## Non-blocking remediation via Activity / Task Center

**Purpose:** every long-running, user-committed health/cleanup/remediation
action must run through the top-right Activity flow so the app stays usable
under load and never appears hung.

**Beta functionality:** user triggers a remediation → task appears in
Activity with progress → app remains fully usable → completion surfaces in
Activity with `needs_review` / `completed` / `failed` state.

**Status:** **FW — partially supported.** Architecture exists
(`useTaskCenter`, `TaskCenterContext`, `TaskCenter.tsx`). Scans route through
it today (`health-scan`, `dup-scan`, `analyze`, `enrich`, `consolidate`,
`sync`, `export`, `backup`). Remediation actions do **not**:
- Duplicate cleanup apply (`HealthPanel.tsx` ~L1830/L1909) — inline, freezes
  panel during processing.
- `batch_relocate_tracks` (`HealthPanel.tsx:331`) — inline.
- `relocate_track` (`HealthPanel.tsx:497`, `:560`) — inline.
- `export_rekordbox_cleanup_xml` (`HealthPanel.tsx:2049`) — inline.
- Missing Tags writes — not seen in addTask caller set; needs verification.
- Dead type: `missing-scan` defined but never called — adopt or remove.

**Launch risk:** **HIGH.** Remediation actions touch real DJ libraries and
are the highest-anxiety moments in the app. UI freeze during "Apply cleanup
for 187 duplicates" is the exact trust failure the beta cannot ship with.

**Classification:** **Must Fix Before Beta.**

**Next action:** add `addTask(...)` + Rust-side progress event emission at
each bypassing call site; extend `TaskType` union; verify Missing Tags;
delete or adopt the dead `missing-scan` type.
