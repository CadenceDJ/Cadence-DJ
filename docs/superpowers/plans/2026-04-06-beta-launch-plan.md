# Cadence v0.9.4 Beta — Launch Control Document

> **Purpose:** This document controls what must be true before Cadence ships to beta testers. Organized by surface/flow, not by backlog priority. Every item has an honest status and a concrete next action.

**Launch standard:** A real DJ with 50,000 tracks opens Cadence and within 60 seconds feels: "My library is under control. I trust what this app is telling me. This feels premium and built for me."

---

## Surface-by-Surface Launch Readiness

### 1. App Shell / Sidebar / Navigation

**Beta purpose:** Navigate all surfaces, switch libraries, see health status at a glance.

**Required:** Sidebar with library counts, health counts, playlist tree. Topbar with search, Commander, health indicator. Keyboard shortcuts.

**Design bar:** macOS-native sidebar feel. Clear active state. No visual artifacts.

**Status:** Runtime-Proven Good
- User screenshots confirmed sidebar with populated health counts, library switching, playlist tree
- 16/16 smoke tests confirm all data pipelines work
- Glass material, borders, surface hierarchy strengthened this session

**Launch risk:** LOW — most-seen surface, stable across sessions.

**Next action:** Visual confirmation of this session's CSS changes (strengthened glass/borders/topbar). No code work needed.

---

### 2. Library / All Tracks

**Beta purpose:** Browse, sort, filter, search, edit, and play the entire track collection.

**Required:** 20K+ tracks rendering, all column types, sort/filter, search, context menu, deck load, keyboard shortcuts, inline editing.

**Design bar:** Dense data table readable at monitor distance. Keyboard-driven for speed. No visual noise from empty data.

**Status:** Runtime-Proven Good
- User screenshots confirmed 23K library rendering
- 45 column types, 15+ keyboard shortcuts, full context menu — all code-verified
- Empty data "—" noise cleaned this session

**Launch risk:** LOW — deepest surface (3285 lines), heavily tested.

**Next action:** Visual confirmation of empty-data cleanup. Spot-check that blank cells don't create alignment issues.

---

### 3. Health Overview (Post-Scan Results)

**Beta purpose:** Show health score, 6 category cards, recommended repair order.

**Required:** Score ring, 6 clickable cards with real counts, re-scan button. All cards must show distinct accent colors.

**Design bar:** CleanMyMac-inspired command center. Clear hierarchy.

**Status:** Runtime-Proven Good (with caveat)
- User screenshot #1 confirmed 70% score, 6 cards, real counts
- Hex color bug fixed this session (4/6 cards were gray → now proper colors)
- Color fix is code-verified correct but the FIXED result has not been seen by user yet

**Launch risk:** MEDIUM — the hex color fix must be visually confirmed. If 4 cards still look wrong, health flagship is damaged.

**Next action:** Human visual confirmation that all 6 cards show distinct accent colors.

---

### 4. Health Drilldowns (6 surfaces)

**Beta purpose:** Show track lists for each health category with real repair actions.

**Required:** Virtualized track lists, loading/error/empty states, repair actions, BetaNote trust labels.

**Design bar:** Professional data-dense lists with clear action affordances.

**Status:** Tool-Verified (data + code proven, rendering not seen)
- 16/16 smoke tests confirm ALL drilldown data pipelines return real data:
  - Missing Files: 3,813 tracks
  - Low Quality: 2,798 tracks
  - Missing Tags: 4,062 tracks
  - Stale Tracks: 20,007 tracks
  - Sync Conflicts: 0 (libraries in sync)
  - Duplicates: 2,508 clusters
- Agent code analysis confirmed: virtualized lists, loading/error/empty states, all repair actions wired
- BetaNote trust labels added this session (4 drilldowns)
- Write safety verified: every destructive operation has backup-before-write at Rust level

**Launch risk:** MEDIUM — the data is there and the code is sound, but these 6 surfaces have NEVER been seen rendering at runtime. If any drilldown has a rendering bug with real data (e.g., 20,007 stale tracks crashing the virtualizer), it would be discovered only by the beta tester.

**Next action:** Human navigation to at least 2 drilldowns (Missing Files + Duplicates) to confirm they render with real data. This is the single highest-value human check remaining.

---

### 5. Missing Tags / Enrichment Flow

**Beta purpose:** Find tracks with incomplete metadata and enrich via MusicBrainz (no auth required).

**Required:** Track list with missing-field pills, batch enrichment, provider status dots, progress, review + apply, fallback messaging for unmatched tracks.

**Design bar:** The flagship health feature. Must feel magical — select tracks, click Enrich, get real metadata.

**Status:** Code-Complete But Not Runtime-Proven
- Provider status dots (MB/BP/DC/AID) exist with active/inactive states
- "Connect more providers" hint exists
- Post-enrichment "Sign in to unlock additional providers" messaging exists
- Full BatchEnrichUI state machine (idle → enriching → reviewing → applying → done)
- MusicBrainz batch path has NEVER been tested e2e on real tracks with real API calls

**Launch risk:** HIGH — this is the #1 no-auth feature. If MusicBrainz enrichment silently fails or returns garbage on real tracks, the flagship feature is broken. A beta tester will try this within the first 5 minutes.

**Next action:** Human e2e test: select 3-5 tracks with missing tags → Enrich → confirm real metadata returns from MusicBrainz. This is the second highest-value human check.

---

### 6. Backup / Restore

**Beta purpose:** Create, browse, and safely restore library backups.

**Required:** Create backup, history list, restore with confirmation dialog, Cancel works.

**Design bar:** Trust-critical. Honest messaging. Impossible to accidentally destroy data.

**Status:** Code-Complete But Not Runtime-Proven
- Agent analysis confirmed: inline confirmation dialog, "cannot be undone" warning, Cancel button, proper state management
- Restore calls correct Tauri commands with proper error handling
- Backend creates automatic backups before ALL destructive writes (verified in Rust audit: every write path calls backup_rekordbox/backup_serato first, aborts on backup failure)

**Launch risk:** MEDIUM — the dialog must appear and Cancel must work. If the confirmation gate is broken, a beta tester could accidentally overwrite their library.

**Next action:** Human click: Restore → confirm dialog appears → Cancel. 1 minute.

---

### 7. Export to USB

**Beta purpose:** Export tracks to USB drive in rekordbox-compatible structure.

**Required:** Playlist selection, folder structure, progress, result summary.

**Design bar:** Functional and honest. BetaNote about hardware testing.

**Status:** Runtime-Proven Good
- Prior session screenshots showed real track data in export view
- BetaNote in place

**Launch risk:** LOW

**Next action:** None critical. Known limitation: no ANLZ data export (CDJs won't have waveform/cues). This is acceptable for beta with honest labeling.

---

### 8. Sync (rekordbox ↔ Serato)

**Beta purpose:** Sync missing tracks between DJ software ecosystems.

**Required:** Direction picker, scan, preview, execute with automatic backup, safety messaging.

**Design bar:** Highest-risk operation. Must feel safe. BetaNote warning.

**Status:** Code-Complete But Not Runtime-Proven
- Full state machine verified: pick → scanning → preview → syncing → done
- Backend creates backup before any write (verified in Rust audit)
- Gated to Max plan
- BetaNote in place

**Launch risk:** HIGH (destructive) — but gated to Max plan users only. Most beta testers won't reach this surface unless they have Max entitlement.

**Next action:** Truly Human-Gated. Must be tested with real libraries before any beta tester uses it. This is destructive and cannot be automated.

---

### 9. Waveform / Playback States

**Beta purpose:** Load tracks, visualize waveform, play audio, show cues/beats.

**Required:** ANLZ cache → FFT fallback → error + retry. Audio playback works. Hot cues display.

**Design bar:** Waveform is the first thing a DJ judges quality by.

**Status:** Partially Runtime-Proven
- Audio playback: Human-verified working
- Waveform with ANLZ cache: Works (shown in screenshots)
- Waveform error → retry: Code exists (loading → 30s timeout → "Waveform analysis failed" + Retry button) but NEVER rendered at runtime

**Launch risk:** MEDIUM — if a beta tester loads a track without ANLZ cache and sees a blank waveform with no feedback, first impression is damaged. The error state code exists but is unproven.

**Next action:** Human test: load a track without ANLZ cache → verify error/retry state appears OR waveform loads from FFT.

---

### 10. Remaining Surfaces

**Organize, Stores, Set Builder, Practice, Insights, Community, Account, Settings, Feedback** — all have BetaNotes, honest limitations, and functional code. None are launch-blocking.

**Status:** Runtime-Proven Good or Acceptable With Labels

**Launch risk:** LOW for all.

**Next action:** None critical.

---

## Must Fix Before Beta

| # | Item | Surface | Why | Status |
|---|------|---------|-----|--------|
| — | *Nothing is code-broken.* All must-fix items from the V094-BETA-GATE-STRICT doc (waveform error state, provider indicators, enrichment messaging) are already implemented. | — | — | — |

**There are no code-level must-fixes remaining.** The remaining beta risks are all verification gaps — things that are built but unproven at runtime.

---

## Strongly Should Fix Before Beta

| # | Item | Why | Effort |
|---|------|-----|--------|
| 1 | Backup restore: suggest pre-restore backup | DJ could lose current state with no recovery path. Currently warns "cannot be undone" but doesn't offer to create a backup first. | 10 min |
| 2 | Export size estimate accuracy | Hardcoded 8MB/track is wrong for lossless. A DJ exporting 500 FLAC tracks would see "4 GB" when reality is ~15 GB. Misleading. | 10 min |

---

## Can Defer After Beta

| # | Item | Why Defer |
|---|------|-----------|
| 1 | "Find Similar Tracks" actionable results | Feature works (shows toast). Not broken, just modest. |
| 2 | Column picker discoverability (button) | Right-click works. Power users will find it. |
| 3 | Batch edit toolbar button | Context menu works. |
| 4 | Insights sidebar nav item | Accessible via topbar Insights button + Commander. |
| 5 | Generated cues persistence to ANLZ | Complex Rust work (days). Cues display in-session. Not a beta expectation. |
| 6 | ANLZ export for USB | Complex Rust work (days). DJs know they need rekordbox to analyze USB tracks. |
| 7 | Health Overview / Library Health merge | Proposal only. Both work independently. |
| 8 | CSS token consistency sweep | Internal quality. Not user-visible. |
| 9 | Doc archival | Housekeeping. |

---

## Truly Human-Gated Checklist

These are the remaining verification items that require manual interaction. They are listed in order of launch-risk impact.

### Critical Checks (do these before any beta tester touches the app)

| # | Check | Surface | What to do | Time | Risk if skipped |
|---|-------|---------|-----------|------|-----------------|
| 1 | **Health drilldown rendering** | Health | Navigate to Missing Files drilldown → confirm track list loads with real data. Navigate to Duplicates → confirm cluster review renders. | 3 min | 6 major surfaces never seen — any rendering bug found by tester, not you |
| 2 | **MusicBrainz enrichment e2e** | Missing Tags | Select 3-5 tracks → Enrich → confirm MusicBrainz returns real metadata → review UI shows results | 3 min | Flagship no-auth feature may silently fail |
| 3 | **Backup restore dialog** | Backups | Click Restore on any backup → confirm dialog appears → Cancel | 1 min | Accidental library overwrite possible if gate is broken |
| 4 | **Waveform uncached track** | Library/Deck | Load a track without ANLZ cache → confirm loading spinner → waveform loads or error+retry appears | 1 min | Blank waveform with no feedback destroys first impression |
| 5 | **Health Overview colors** | Health Overview | Navigate to Overview → confirm all 6 cards show distinct accent colors (not gray) | 30 sec | Hex color fix unconfirmed visually |

### Secondary Checks (important but not launch-blocking)

| # | Check | Surface | What to do | Time |
|---|-------|---------|-----------|------|
| 6 | **Visual compound effect** | All surfaces | Navigate through sidebar: Library → Health → Backups → Export. Confirm: no circular glows, glass surfaces visible, table rows readable, overall feel is premium not flat/dated. | 2 min |
| 7 | **Empty data cleanup** | Library table | View tracks with sparse metadata → confirm blank cells look clean, not broken. Check track info panel (I key) → confirm blank fields don't make it feel structurally weak. | 1 min |
| 8 | **BetaNote labels** | Health drilldowns | Navigate to Missing Files, Duplicates, Sync Conflicts, Low Quality drilldowns → confirm trust labels appear. | 1 min |

**Total human verification time: ~13 minutes.**

---

## Recommended Execution Order

1. **Now:** Implement the 2 "Strongly Should Fix" items (backup pre-restore suggestion + export size estimate). 20 minutes.
2. **Then:** Run the Critical Checks (items 1-5). 9 minutes.
3. **Then:** Run the Secondary Checks (items 6-8). 4 minutes.
4. **If any check fails:** Fix immediately and re-verify.
5. **If all pass:** Beta is ready to ship.
