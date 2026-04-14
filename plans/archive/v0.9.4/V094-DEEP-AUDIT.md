# v0.9.4 Deep A-Z Audit — Full Synthesis

**Date:** 2026-04-01 | **Agents:** 8 parallel deep audits | **Scope:** Frontend, Backend, API, CSS, UX flows, Design system, Navigation, Config

---

## CRITICAL — Beta Blockers

### C1. Onboarding sign-in step silently blocks Continue
**File:** `Onboarding.tsx:175`
**Impact:** EVERY new beta tester will hit this. The Continue button does nothing at step 2 if the user isn't signed in. No error, no message, no indication. The button is just dead.
**Fix:** Either skip the sign-in step for beta, add a "Skip for now" option, or show clear messaging: "Sign in to continue, or skip to explore without an account."

### C2. Backup restore has no confirmation dialog
**File:** `BackupsPanel.tsx:329`
**Impact:** A single click overwrites the live rekordbox or Serato database. No "are you sure?" No preview of what's being restored. A misclick destroys the user's current library state.
**Fix:** Add a confirmation modal: "Restore will replace your current [rekordbox/Serato] library metadata. This cannot be undone. Continue?"

### C3. UpgradeGate background breaks brand identity
**File:** `UpgradeGate.css:29`
**Impact:** `rgba(30,30,30,0.85)` is a neutral gray that clashes with the dark navy brand. Any panel gated behind UpgradeGate looks visually broken.
**Fix:** Replace with `var(--bg-surface)` or `rgba(10,10,20,0.92)`.

---

## HIGH — Must Fix Before Beta

### H1. No HTTP timeouts on Rust reqwest clients
**Files:** `lib.rs:2835`, `beatport.rs:185`
**Impact:** If MusicBrainz, Discogs, or Beatport hangs, the batch enrichment thread blocks forever. The user sees "Enriching..." indefinitely with no way out.
**Fix:** Add `.timeout(Duration::from_secs(30))` to all `reqwest::Client::new()` calls.

### H2. Commander "Library Health" navigates to wrong view
**File:** `Commander.tsx:189`
**Impact:** User searches "Library Health" in Commander, lands on `health-overview` instead of the `library-health` landing page. Confusing mismatch between label and destination.
**Fix:** Change Commander target from `"health-overview"` to `"library-health"`.

### H3. Job Queue Commander command is non-functional
**File:** `AppShell.tsx:1369`
**Impact:** `onOpenJobQueue` is passed as `() => {}`. User clicks "Job Queue" from Commander, nothing happens.
**Fix:** Either wire it to the real job queue popover or remove the Commander entry.

### H4. Beatport password stays in React state after failed login
**File:** `StoresPanel.tsx:674-675`
**Impact:** `setBpPass("")` only clears on success. Failed login leaves plaintext password in React state and DOM input value.
**Fix:** Move `setBpPass("")` to a `finally` block.

### H5. Duplicate CSS selectors in LibraryPanel create sizing conflicts
**File:** `LibraryPanel.css` lines 70/243 (`.lp-deck-overview`), lines 206/211 (`.lp-deck-energy`)
**Impact:** Conflicting height values (28px vs 20px) and colors (#22c55e vs var(--accent-orange)). Browser picks last-declared, but behavior is fragile.
**Fix:** Remove the dead/duplicate declarations.

### H6. Missing `--accent-orchid` CSS token
**File:** `AppShell.css :root` — not defined
**Impact:** `InsightsPanel.css:103` falls back to hardcoded `#C47AAC`. Any panel referencing `var(--accent-orchid)` without a fallback gets `initial`.
**Fix:** Add `--accent-orchid: #C47AAC;` to `:root` in AppShell.css.

### H7. StoresPanel search focus renders invisible
**File:** `StoresPanel.css:75`
**Impact:** Focus state sets `background: var(--border)` which is `rgba(255,255,255,0.06)` — nearly invisible. User focuses the search input and it looks like nothing changed.
**Fix:** Change to `background: var(--bg-glass-hover)`.

### H8. Dead collapsed-section keys from old nav
**File:** `AppShell.tsx:250`
**Impact:** Default collapsed sections include `"Prep"` and `"Tools"` which no longer exist (we dissolved Tools this session). Harmless but messy — localStorage gets polluted.
**Fix:** Remove `"Prep"` and `"Tools"` from the default Set.

### H9. Sync panel "Library Sync" doesn't appear in Commander
**File:** `Commander.tsx` — missing entry
**Impact:** User searching for "sync" in the command palette finds nothing.
**Fix:** Add a Commander entry for `sync` view.

---

## MEDIUM — Should Fix for Beta Quality

### M1. Audio playback sends full file bytes over IPC
**File:** `loadAudioBlob.ts:18` → `get_audio_data`
**Impact:** A 50MB FLAC file transfers as a JSON number array through Tauri IPC. Slow for large files, could freeze UI during conversion.
**Note:** Fixing this requires a streaming or file:// URL approach. Defer to v0.9.5 unless testers report slow playback.

### M2. Three different red colors used for errors
**Files:** HealthPanel (`--red: #ff453a`), OrganizePanel/SyncPanel (`#f87171`), Toast (`#ef4444`)
**Fix:** Standardize to `var(--red)` everywhere.

### M3. `--font-mono` CSS variable missing from :root
**Impact:** 6 files define inconsistent monospace font stacks.
**Fix:** Add `--font-mono: "SF Mono", "Fira Code", ui-monospace, monospace;` to `:root`.

### M4. Utility functions duplicated across 3+ files
- `hexToRgb`: HealthPanel, StoresPanel, LibraryHealth
- `authHeaders`: enrichment.ts, StoresPanel
- `apiFetch`: AccountPanel, CommunityPanel, cloudBackup
**Fix:** Extract to shared utils. Low priority — cosmetic, not functional.

### M5. Several panels missing light theme CSS
**Files:** CommunityPanel, InsightsPanel, PrepPanel, PracticePanel, ExportPanel, UpgradeGate, TrayApp
**Impact:** These panels will look wrong in light mode. If light theme is available to beta testers, this is visible.
**Fix:** Add `[data-theme="light"]` overrides or ensure token inheritance covers all values.

### M6. No re-scan button after initial health scan
**Impact:** After scan completes, user can only re-scan via Cmd+R (undiscoverable keyboard shortcut).
**Fix:** Add a subtle "Re-scan" button to the health overview.

### M7. Playlists section collapsed by default
**File:** `AppShell.tsx:250`
**Impact:** New users don't see their playlists until they discover the section toggle.
**Fix:** Remove `"Playlists"` from default collapsed set.

### M8. Health Overview nav item disabled with no tooltip
**File:** `AppShell.tsx:957`
**Impact:** "Overview" is grayed out before a scan, but clicking shows no explanation. User thinks it's broken.
**Fix:** Add `title="Run a health scan first"` to the disabled button.

### M9. PrepPanel audio preview leaks on unmount
**File:** `PrepPanel.tsx:56-76`
**Impact:** Audio continues playing after navigating away. Memory leak.
**Fix:** Add cleanup in useEffect return.

### M10. ExportPanel USB path validation is a weak denylist
**File:** `ExportPanel.tsx:55-58`
**Impact:** Only blocks `/`, `/Users`, `/System`. User could export to `~/Desktop` accidentally.
**Fix:** Add check for `/Volumes/` prefix or at minimum warn if not an external drive.

### M11. `prefers-reduced-motion` contradicts itself
**File:** `HealthPanel.css:1814-1819`
**Impact:** Inside the reduced-motion block, animation duration is set to 0s but then a pulse animation is re-enabled with `!important`. Users requesting no motion still see pulsing.
**Fix:** Remove the pulse re-enablement.

### M12. TrayApp uses system font instead of brand font
**File:** `TrayApp.css:11`
**Impact:** The tray popover looks like a different app — uses `-apple-system` instead of Plus Jakarta Sans.
**Fix:** Change to `var(--font)`.

---

## LOW — Defer to v0.9.5

- `lib.rs` is 5900 lines (extract analysis pipeline to `core/analysis_commands.rs`)
- 70 `unwrap()`/`expect()` calls in Rust (most have safe fallbacks)
- `Onboarding.tsx` at 1002 lines (approaching limit)
- Inconsistent button styles across panels (4+ different primary button implementations)
- Nav icons use unicode characters (inconsistent rendering) — eventual SVG migration
- No screen reader support on library table rows
- No focus trapping in modal dialogs
- `systemInfo.ts` always reports `arch: "arm64"` regardless of CPU
- Commented-out NAV_PREP array
- Discogs API key in URL params instead of auth header
- ENTITLEMENT_SECRET has hardcoded debug fallback (debug builds only)

---

## Design System Summary

**Strengths:** Full token set in :root, glass material system, consistent transition curves, good dark theme foundation, brand colors properly tokenized, font bundled locally.

**Gaps:** Missing `--accent-orchid` and `--font-mono` tokens, spacing tokens defined but rarely consumed, 3 different reds, 3 different greens, button styles fragmented across panels, several panels missing light theme.

**Panel Design Quality:**
| Panel | Rating |
|-------|--------|
| Library | Good |
| Health | Premium |
| Backups | Premium |
| Account | Premium |
| Commander | Premium |
| Splash | Premium |
| Stores | Good |
| Organize | Good |
| Sync | Good |
| Settings | Good |
| Feedback | Good |
| Prep | Good |
| Practice | Acceptable |
| Insights | Acceptable |
| Export | Acceptable |
| Community | Acceptable |
| UpgradeGate | Needs Work |
| TrayApp | Needs Work |

---

## Navigation Summary (Post-Reorg)

**Current structure is sound.** Health always-open is correct. Library with Stores is logical. Perform groups gig-prep actions. Sync is properly elevated. Backups near Settings is correct.

**Issues found:**
- Commander missing Sync entry
- Commander "Library Health" goes to wrong view
- Job Queue command is dead
- Dead "Prep"/"Tools" keys in collapsed sections default
- Playlists collapsed by default (should be open)
- `insights` reachable only via Commander (no sidebar item)
- `prep-suggestions` and `prep-setlist` orphaned in ActiveView type

---

## Top 10 Fixes for v0.9.4 Beta — Priority Order

| # | Fix | Effort | Impact |
|---|-----|--------|--------|
| 1 | Onboarding sign-in step: add "Skip" or remove gate | 15 min | Unblocks every beta tester |
| 2 | Backup restore: add confirmation dialog | 20 min | Prevents accidental data loss |
| 3 | UpgradeGate background: fix to brand color | 2 min | Visual quality |
| 4 | Commander: fix Library Health target + add Sync entry | 5 min | Navigation correctness |
| 5 | Collapsed sections: remove dead keys, open Playlists | 5 min | Better first impression |
| 6 | Add `--accent-orchid` + `--font-mono` to :root | 5 min | Design system completeness |
| 7 | Fix duplicate CSS selectors in LibraryPanel | 5 min | Rendering correctness |
| 8 | StoresPanel search focus: fix background | 2 min | Interaction quality |
| 9 | Beatport password clear in finally block | 2 min | Security hygiene |
| 10 | reqwest timeout on enrichment clients | 10 min | Prevents infinite hang |
