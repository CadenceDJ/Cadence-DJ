# v0.9.4 Beta Gate — Beta-Candidate Release Plan

**Goal:** Broad, usable, safe enough, polished enough for real beta testers.
**v0.9.5** = beta feedback release.

---

## v0.9.4 Beta Gate — Every Major Surface

### 1. Library Panel
**Ship as-is.**
3,233 lines of mature, feature-rich library browsing. 50+ columns, sort, filter, search, inline editing, keyboard shortcuts, Commander palette, Camelot wheel. This is the strongest surface in the app. Beta testers will spend most time here.

### 2. Health — Missing Files
**Ship as-is.**
Real scanning, group-by-root detection, batch relocate, undo, search-root fallback (improved in working tree). Solid UX for a critical workflow.

### 3. Health — Duplicates
**Ship as-is.**
Real detection, clustering, review buckets, auto-clean modes, per-cluster keep/remove decisions. The review UX works.

### 4. Health — Low Quality
**Ship with limitation label.**
Bitrate-based detection works. Missing: "find better version" upgrade flow. Label the limitation: "Quality scan identifies low-bitrate files. Upgrade-from-store coming in a future update." Beta testers can still use it to find and remove weak files.

### 5. Health — Missing Tags
**Must fix before beta.**
This is the most important health workflow. Current state:
- Batch enrichment via Rust (MusicBrainz) works WITHOUT auth — this is the primary path
- API fallback for unmatched tracks requires auth — fails silently for logged-out users
- Confirmation gate just added (working tree)
- MusicBrainz fix already committed (c6d46f0)
- No provider status indicator — user doesn't know what's working

**Fixes needed:**
1. Provider availability dots (which providers are active/configured)
2. Clear messaging when API fallback fails due to no auth ("Sign in to unlock more providers")
3. Verify MusicBrainz-only batch path works end-to-end

### 6. Health — Stale Tracks / Unplayed
**Ship as-is.**
Renamed to "Unplayed in Software," CDJ disclaimer added, date_added exclusion, Serato path normalization. Honest and useful.

### 7. Health — Sync Conflicts
**Ship with limitation label.**
Cross-reference detection is real. Resolution workflow exists but write-safety is the highest-risk surface. Label: "Cross-reference scan is available. Conflict resolution is in early access — please back up before applying changes."

### 8. Organize / File Consolidator
**Ship as-is.**
OrganizePanel (699 lines) has playlist management, gig/setlist mode, drag-drop. Consolidation commands exist in Rust backend. Real functionality.

### 9. Waveform / Playback
**Must fix before beta.**
Waveform renderer is excellent when it works. Current state:
- Pending→empty fix in working tree (not committed)
- No FFT failure error state — permanent blank if analysis fails
- No retry button

**Fixes needed:**
1. Commit pending fix
2. Add FFT failure → error state with retry

### 10. Prep / Set Builder
**Ship as-is.**
PrepPanel (316 lines) has track suggestions, BPM matching, metadata display. Set builder backend (348 lines Rust) has energy arc and key compatibility. Functional for beta evaluation.

### 11. Practice Mode
**Ship as-is.**
PracticePanel (406 lines) has BPM transition challenges, mixing exercises, audio playback. Functional enough for beta testers to evaluate the concept.

### 12. Stores / Enrichment
**Ship with limitation label.**
StoresPanel (1,226 lines) has Beatport auth, search, preview. Requires store credentials. Label: "Store integration requires a Beatport account. More stores coming soon."

### 13. Backups
**Ship as-is.**
BackupsPanel (661 lines) with create, browse, restore, iCloud sync, cloud backup. Comprehensive.

### 14. Sync
**Ship with limitation label.**
SyncPanel (489 lines) is NOT a skeleton — it has real types, state machine (pick → scanning → preview → syncing → done), bidirectional/directional modes, preview with track diffs. But sync writes are the highest-risk operation. Label: "Sync preview is available. Apply with caution — please back up first. Full sync safety hardening coming in v0.9.5."

### 15. Export
**Ship as-is.**
ExportPanel (191 lines) has real USB export with playlist selection, folder structure options, progress tracking. Functional.

### 16. Insights
**Ship as-is.**
InsightsPanel (219 lines) calls `compute_dj_analytics` — real data. Shows track count, BPM histogram, genre distribution, key distribution, quality breakdown, decade distribution, source split, completeness scores. Not a skeleton — it's a real analytics dashboard.

### 17. Community
**Ship with limitation label.**
CommunityPanel (498 lines) has profile editing, set sharing concept, genre tags. Requires API auth. Most beta testers won't have community peers yet. Label: "Community features are in preview. Create your DJ profile and share sets as the community grows."

### 18. Rekordbox / Serato Write Integrity
**Must verify before beta.**
Tag writes via lofty, RB transaction wrapping, Serato crate format. GEOB preservation test exists in working tree but uncommitted. This is the deepest trust layer — if writes corrupt DJ prep work, beta trust is permanently destroyed.

**Fixes needed:**
1. Commit GEOB preservation test
2. Ensure confirmation gate is in all destructive write paths

---

## v0.9.4 Must-Fix List

Ordered by build sequence (dependencies first):

### 1. Commit working tree improvements
- Waveform pending→empty fix (LibraryPanel.tsx)
- Serato GEOB preservation test (anlz.rs)
- HealthPanel search root defaults
- Batch write confirmation gate (BatchEnrichUI.tsx + HealthPanel.css)
**Files:** Already modified, just needs commit.

### 2. Waveform FFT failure → error state with retry
When background FFT analysis fails, show "Waveform analysis failed — click to retry" instead of permanent blank. Also handle the 30s timeout from the pending fix with an actionable message.
**Files:** LibraryPanel.tsx (~20 lines), LibraryPanel.css (~15 lines)

### 3. Provider availability indicator for Missing Tags
Before batch enrichment starts, check which providers are available:
- MusicBrainz: always available (no auth needed)
- Beatport: check `credential_has("beatport")`
- Discogs: check `credential_has("discogs")`
- AcoustID: check if API key configured
- API enrichment: check if user has auth token
Show green/gray dots. When enrichment completes with limited providers, explain: "More providers available when signed in."
**Files:** BatchEnrichUI.tsx (~40 lines), HealthPanel.css (~20 lines)

### 4. Clear enrichment fallback messaging
When the API fallback fails for unmatched tracks due to no auth, show "Sign in to unlock additional metadata providers" instead of silent failure. Don't block the flow — just surface the limitation.
**Files:** BatchEnrichUI.tsx (~10 lines)

### 5. Limitation labels for surfaces that need them
Add clear, honest labels to:
- Low Quality: "Upgrade-from-store coming in a future update"
- Sync Conflicts / Sync: "Back up before applying. Safety hardening in progress."
- Community: "Preview — community features growing"
- Stores: credential requirement messaging
**Files:** HealthPanel.tsx, SyncPanel.tsx, CommunityPanel.tsx, StoresPanel.tsx (~5-10 lines each)

### 6. Panel error boundaries
Wrap each panel in AppShell with a React ErrorBoundary so a crash in one panel doesn't white-screen the app.
**Files:** New ErrorBoundary component (~30 lines), AppShell.tsx (~20 lines)

---

## v0.9.4 Nice-to-Have But Not Blocking

- Waveform loading shimmer CSS (premium feel, ~10 lines CSS)
- Stronger enrichment diff preview (old→new with color coding in review phase)
- Persist tag undo log to disk before batch writes (extend existing old_values capture)
- Toast message clarity audit
- Better empty states across panels
- Enrichment confidence explanation tooltips

---

## v0.9.5 Feedback Bucket

- Missing Tags: additional provider integration based on which providers testers actually want
- Sync write safety hardening (based on beta feedback about sync usage)
- Low Quality → store-based upgrade/replace flow
- Set Builder energy arc visualization
- Community features expansion (if testers want it)
- Performance optimization for 10K+ track libraries (if reported)
- Monolith split of LibraryPanel (if maintenance becomes a problem)
- Any edge-case write integrity issues surfaced by testers
- UX tuning based on real usage patterns
- Practice mode depth (if testers engage with it)

---

## Recommended Build Order

```
1. Commit working tree          ← 5 min, unblocks everything
2. Waveform FFT error + retry   ← 30 min, fixes critical regression
3. Provider availability dots    ← 30 min, fixes Missing Tags confusion
4. Enrichment fallback messaging ← 15 min, completes Missing Tags UX
5. Limitation labels             ← 20 min, honest beta framing
6. Panel error boundaries        ← 30 min, crash protection
7. Build verification            ← 10 min, tsc + vite + cargo check
```

Total: ~2.5 hours of focused work for a beta-candidate build.
