# Cadence — Current Plan

**Version target:** v0.9.4 beta
**Last updated:** 2026-04-01 (reset session)

## What v0.9.4 Is
The beta-candidate build. Broad, real, and strong enough that beta testers evaluate the true product. All major surfaces visible and testable. Incomplete areas honestly labeled. Activity Center in scope for beta.

## Completed Work (25+ commits across two sessions)

### Critical Fixes (all verified in code)
- Waveform: pending state spinner, FFT error+retry, asset protocol playback
- Onboarding: "Continue without signing in" for beta
- Backup restore: confirmation dialog
- Consolidator "Both" mode: cache bug fixed
- All 10 deep-audit critical/high items resolved (C1-C3, H1-H9)

### Trust & Safety
- Batch write confirmation gate (enrichment apply)
- Serato GEOB frame preservation test
- HTTP timeouts on all reqwest clients (30s/120s)
- Beatport password security (clear on failure)

### Missing Tags
- Provider availability dots (MusicBrainz/Beatport/Discogs/AcoustID)
- Auth-limited messaging for unmatched tracks
- Enrichment diff preview: fill vs replace, color-coded confidence badges

### Session 2 — Enrichment Quality + Sidebar + Settings
- **Enrichment file path fix:** `decode_file_url()` for `file://localhost` paths
- **Lucene escaping:** `escape_lucene()` for MusicBrainz queries with `&`/special chars
- **Website API trust filter:** Sub-60% fallback results suppressed
- **Beatport comma retry:** Option B (retry on no accepted match with comma-normalized query)
- **Provider-path instrumentation:** 10 structured decision-point logs
- **Malformed metadata recovery:** `split_artist_title()` for collapsed artist/title when artist is empty. Runtime-verified at 97% on known failing case.
- **Waveform:** ANLZ path fix, active-track priority, resolution bump, zoom fix (PAUSED — improved but not fully premium)
- **Sidebar:** Source tabs [All | rekordbox | Serato], "My Playlists", "New" dropdown, auto-scroll (RUNTIME VERIFIED)
- **Settings:** Light theme re-enabled, source preference sync init

### Activity Center (in progress)
- useTaskCenter.ts: task model, 9 types, localStorage persistence, 6 event listeners
- TaskCenter.tsx: "Activity" dropdown with studio-monitor aesthetic
- TaskCenterContext.tsx: React context for panel access
- AppShell: icon, badge, dropdown, context provider
- Health scan wired (create → progress → needs_review/completed/failed)
- Activity Center 8/8 workflows wired (from session 1)

### Navigation & UX
- Tools section dissolved into workflow-natural locations
- Commander: Library Health fixed, Sync added, Job Queue removed
- Sections open by default
- Beta limitation labels on all panels
- Error boundaries on 15 panels
- .btn-cta canonical CTA class + UpgradeGate pill radius

### Architecture
- HealthPanel: 2939 → 2464 lines (modals + drill components extracted)
- LibraryColumns.tsx: reusable module (not yet consumed by LibraryPanel)
- Design system: --font-mono, --accent-orchid, error color standardization
- Reduced-motion fix, TrayApp brand font

### Infrastructure
- Version 0.9.4 across all 4 locations
- Changelog updated (user-facing)
- Deep audit documented (plans/V094-DEEP-AUDIT.md)
- Brain cleanup: 34 stale files archived, canonical guidance consolidated
- Localhost/release audit: desktop app clean

## What Remains for v0.9.4

### Must Do Now
- [ ] Wire Activity integrations for 7 remaining workflows (enrich, analyze, dup, export, organize, sync, backup)
- [ ] Light theme for 3 panels (Insights, Prep, Practice)

### Should Improve
- [ ] Health drilldown inline labels (Missing Files relocate, Duplicates orientation)
- [ ] Toast message audit for silent failures
- [ ] Complete LibraryPanel→LibraryColumns migration (remove inline duplicates)

### Manual / Runtime Validation (human action required)
- [ ] `npx tauri dev` with real library — nothing has been runtime-tested
- [ ] Full walkthrough: onboarding → library → scan → enrichment → Activity
- [ ] Organize preview + Sync preview with real data
- [ ] Verify Activity panel shows progress during health scan
- [ ] Verify Activity "Review" navigates correctly
- [ ] Verify all beta labels, Commander, nav

### Production Input Needed
- [ ] Confirm `NEXT_PUBLIC_APP_URL=https://cadencedj.com` on Vercel

## v0.9.5 — Beta Feedback Release
- Fixes driven by beta feedback
- Sync write safety hardening
- Low Quality → store upgrade flow
- Additional enrichment providers
- Performance at scale (10K+ libraries)
- Practice dual-deck mode
- Task cancellation support
- Task queue serialization

## Priority Queue
1. Wire Activity integrations (biggest product impact remaining)
2. Light theme for 3 panels
3. Runtime validation (human)
4. Beta ship
