# v0.9.4 Beta Gate — Strict Reassessment

**Standard:** A surface is "Ship as-is" ONLY if a beta tester would evaluate it positively without apology, confusion, or obvious trust concern. "Code exists" is insufficient.

---

## v0.9.4 Beta Gate

### 1. Library Panel
**Ship as-is.**
This genuinely earns it. 3.2K lines of real, dense functionality. 50+ columns, sort, filter, search, inline editing, Commander palette, Camelot wheel, deck with waveform, keyboard-driven workflows. A beta tester would immediately feel this is a real product. The one risk (waveform blank) is being fixed separately.

### 2. Health — Missing Files
**Ship with limitation label.**
Scanning and detection are real. Batch relocate works. But the UX has friction: "Relocate" isn't explained (does Cadence move files, or just update references?). Scan-for-file is per-track only — no batch search-and-match. A beta tester could figure it out but would wonder "what exactly happens when I click this?" Add a one-line explanation: "Updates the library reference to point to the file's new location."

### 3. Health — Duplicates
**Ship with limitation label.**
Detection, clustering, sidebar review, per-cluster keep/remove decisions, auto-clean modes, and batch apply all exist. But the UX is dense — a beta tester encountering the cluster sidebar + decision toggles (remove from RB, remove from Serato, move to trash) for the first time would need a moment to orient. The review flow works but isn't self-evident. Label: "Review each group carefully. Use the sidebar to step through duplicates."

### 4. Health — Low Quality
**Ship with limitation label.**
Bitrate-based detection works. Individual tracks can be removed or replaced (file picker). No batch upgrade, no "find better version from stores." A tester would see the list, understand the problem, but not see a clear resolution path beyond deletion. Label: "Low-quality tracks are identified by bitrate. Batch upgrade coming in a future release."

### 5. Health — Missing Tags
**Must fix before beta.**
This is the flagship health feature. Current state:
- Scan shows tracks with missing field pills (BPM, Key, Genre, etc.) — good
- BatchEnrichUI has a real state machine — good
- MusicBrainz works without auth — good
- Confirmation gate added — good
- BUT: No provider status indicator. A user with only MusicBrainz (no auth, no AcoustID key) doesn't know what's active vs. unavailable
- API fallback for unmatched tracks fails silently for logged-out users
- A beta tester who is not signed in will get partial results with no explanation of WHY some tracks got no match

**Fixes needed:**
1. Provider availability dots (MusicBrainz ✓, others need config)
2. Post-enrichment message: "X tracks unmatched. Sign in to unlock more providers."
3. Verify MusicBrainz batch path works with real tracks

### 6. Health — Stale / Unplayed
**Ship as-is.**
Honest naming ("Unplayed in Software"), CDJ disclaimer, date_added exclusion, Serato path normalization. The list is useful. Individual remove is available. It is what it says it is — no false promises. A beta tester would understand it immediately.

### 7. Health — Sync Conflicts
**Ship with limitation label.**
Per-field conflict resolution is real (RB value vs Serato value with pick buttons). Batch resolve goes through confirmation gate. But this is a write-to-both-ecosystems surface — the highest-risk operation in the app. A beta tester who resolves 50 conflicts at once could damage their library if something goes wrong. Label: "Sync conflict resolution writes to both rekordbox and Serato databases. Please create a backup first."

### 8. Organize / File Consolidator
**Ship with limitation label.**
Playlist management, gig/setlist mode, drag-drop — all real. But file consolidation (physically moving files + updating references) is the risky part. If a tester consolidates files and references break, trust is destroyed. Label: "File consolidation moves audio files and updates library references. Back up your library before consolidating."

### 9. Waveform / Playback
**Must fix before beta.**
The renderer is excellent when it has data. But:
- Pending→empty fix is uncommitted
- No FFT failure error state — if analysis fails, waveform stays permanently blank
- No retry mechanism
A beta tester loading any track without an ANLZ cache will see a blank waveform with no explanation. This destroys first impression.

**Fixes needed:**
1. Commit pending fix
2. FFT failure → error state + retry button

### 10. Prep / Set Builder
**Ship with limitation label.**
PrepPanel has track suggestions via `generate_dj_set` backend command, BPM matching, metadata display. But the UX is modest — it's functional, not exciting. A beta tester would see it works but might not find it compelling yet. Label: "Set building is in early access. Suggestions improve as your library metadata improves."

### 11. Practice Mode
**Ship with limitation label.**
BPM transition challenges and mixing exercises exist. Audio plays via AudioPreviewManager. But the concept may confuse testers who expect a DJ practice tool to have decks/crossfaders, not BPM quizzes. Label: "Practice mode helps develop ear training and transition awareness. Full dual-deck practice coming in a future update."

### 12. Stores / Enrichment
**Ship with limitation label.**
Beatport auth, search, preview are real. But a tester without store credentials sees an auth prompt with no way forward. No free/demo browsing. Label: "Store integration requires a Beatport account. Connect your account in Settings to enable search and preview."

### 13. Backups
**Ship with limitation label.**
Create, browse history, restore, iCloud sync, cloud backup — all real. But restore lacks "what's in this backup?" preview. A beta tester restoring a backup is taking a leap of faith about what it will overwrite. Label: "Restore replaces your current library state. We recommend exporting your current library before restoring an older backup."

### 14. Sync
**Ship with limitation label.**
This is NOT a skeleton — it has pick → scanning → preview → syncing → done state machine, bidirectional/directional modes, track preview with diffs. But sync writes are the highest-risk operation. Label: "Library sync is in beta. Always create a backup before syncing. Report any issues."

### 15. Export
**Ship with limitation label.**
Real USB export with playlist selection, folder structure options, progress bar. But no estimated size, no space check, no compatibility verification. A tester could export and find out at the venue it doesn't work. Label: "USB export creates a rekordbox-compatible folder structure. Test with your hardware before a live set."

### 16. Insights
**Ship with limitation label.**
Calls `compute_dj_analytics` — real data. Shows track count, BPM histogram, genre distribution, key distribution, quality breakdown. But it's numbers and basic bars, not premium visualization. A tester expecting "Spotify Wrapped for DJs" would be underwhelmed. Label: "Library analytics are in early access. More visualizations coming soon."

### 17. Community
**Ship with limitation label.**
Profile editing, set sharing concept exist. But requires auth, and there are no other community members yet. A beta tester would create a profile and then see... nothing. Label: "Community features are in preview. Profile and set sharing will grow as more DJs join the beta."

### 18. Rekordbox / Serato Write Integrity
**Must verify before beta.**
Tag writes via lofty, RB transaction wrapping, Serato crate read/write. GEOB preservation test in working tree but uncommitted. Confirmation gate just added for batch writes. The existing `pendingBatchAction` pattern also gates batch removes and sync resolves.

**Fixes needed:**
1. Commit GEOB preservation test
2. Verify confirmation gate covers all destructive paths

---

## v0.9.4 Must-Fix List

| # | Task | Why | Files | Effort |
|---|------|-----|-------|--------|
| 1 | Commit working tree | Unblocks everything — waveform fix, GEOB test, search roots, confirmation gate | Multiple (already done) | 5 min |
| 2 | Waveform FFT failure → error + retry | Blank waveform destroys first impression | LibraryPanel.tsx, .css | 30 min |
| 3 | Provider availability indicator | Fixes "Missing Tags feels broken" | BatchEnrichUI.tsx, HealthPanel.css | 30 min |
| 4 | Enrichment fallback messaging | "Sign in for more providers" instead of silent failure | BatchEnrichUI.tsx | 15 min |
| 5 | Verify MusicBrainz batch path e2e | Must confirm the no-auth enrichment path actually works | Runtime test | 15 min |

## v0.9.4 Must-Label List

Every labeled surface needs a short, honest, non-apologetic message.

| Surface | Label | Where |
|---------|-------|-------|
| Missing Files | "Updates library reference to the file's new location" | HealthPanel drilldown toolbar |
| Duplicates | "Review each group carefully" + brief orientation hint | Dup review header |
| Low Quality | "Identified by bitrate. Batch upgrade in a future release." | Quality drilldown header |
| Sync Conflicts | "Writes to both RB and Serato. Back up first." | Sync conflict toolbar |
| Organize / Consolidation | "Back up before consolidating files." | OrganizePanel consolidation area |
| Prep / Set Builder | "Suggestions improve as library metadata improves." | PrepPanel header |
| Practice | "Ear training and transition awareness." | PracticePanel header |
| Stores | "Requires a Beatport account. Connect in Settings." | StoresPanel unauthenticated state |
| Backups | "Restore replaces current state. Export first." | BackupsPanel restore flow |
| Sync | "Beta feature. Always back up before syncing." | SyncPanel header |
| Export | "Test with your hardware before a live set." | ExportPanel pre-export |
| Insights | "More visualizations coming soon." | InsightsPanel footer |
| Community | "Preview — growing as more DJs join beta." | CommunityPanel header |

## v0.9.4 Hide From Beta

**Nothing needs to be hidden.** Every surface has real functionality. The correct approach is honest limitation labels, not hiding. Hiding working features from beta testers prevents feedback on those features.

## v0.9.4 Nice-to-Have But Not Blocking

- Waveform loading shimmer CSS (premium feel)
- Stronger enrichment diff preview (old→new coloring)
- Persist tag undo log to disk before batch writes
- Panel-level React error boundaries
- Toast message clarity audit
- Missing Tags: show which fields will be filled per-track in the diff
- Better empty states across panels

## v0.9.5 Feedback Bucket

- Additional enrichment providers based on tester demand
- Sync write safety hardening
- Low Quality → store-based upgrade/replace flow
- Set Builder energy arc visualization
- Backup restore preview ("what's in this backup?")
- Export: estimated size + device space check
- Insights: richer visualizations
- Community: populated feed once testers join
- Performance at scale (10K+ libraries)
- LibraryPanel component extraction
- Practice: dual-deck mode
- Edge-case write integrity issues from testers
- UX tuning from real usage patterns
- Missing Files: batch search-and-match across all missing files
- Duplicates: simpler first-time review onboarding

## Recommended Build Order

```
1. Commit working tree (5 min)
   - waveform pending fix
   - GEOB preservation test  
   - search root defaults
   - batch write confirmation gate

2. Waveform FFT error + retry (30 min)
   - error state when background FFT fails
   - retry button
   - timeout message at 30s

3. Provider availability indicator (30 min)
   - check MusicBrainz (always green)
   - check Beatport/Discogs credentials
   - check AcoustID key
   - check API auth token
   - render dots in BatchEnrichUI header

4. Enrichment fallback messaging (15 min)
   - "X tracks unmatched" after batch
   - "Sign in to unlock more providers" when API fails
   - never silent failure

5. Limitation labels across surfaces (45 min)
   - 13 surfaces need brief, honest labels
   - one-liners in headers/toolbars
   - no apology — just clarity

6. Panel error boundaries (30 min)
   - ErrorBoundary component
   - wrap each panel in AppShell
   - "Something went wrong — click to reload"

7. Build verification (10 min)
   - tsc --noEmit
   - npm run build
   - cargo check (if Rust files changed)

8. Runtime verification (manual)
   - load library
   - scan health
   - try Missing Tags enrichment (no auth)
   - load track (verify waveform)
   - test backup create
```
