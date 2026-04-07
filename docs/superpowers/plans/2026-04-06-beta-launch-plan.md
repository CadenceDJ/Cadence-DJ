# Cadence v0.9.4 Beta Launch Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Get Cadence to beta-launch quality — every major surface functional, trustworthy, and visually premium for real DJ testers.

**Architecture:** Tauri 2 (Rust backend + React/TypeScript frontend). 107 Tauri commands, 22 views, 16 panels. Glass-based dark design system with brand accent colors.

**Tech Stack:** Tauri 2, React 18, TypeScript, Vite, Rust, SQLite (rekordbox/Serato), Plus Jakarta Sans font.

---

## Current State Summary

- 68+ commits on main, build clean, 16/16 smoke tests pass on 41K real library
- 107 backend commands, all wired and functional
- All health drilldown data pipelines return real data
- All panel BetaNote trust labels in place (13/13 surfaces)
- Glass material, borders, and surface hierarchy recently strengthened
- All ambient circular orb patterns removed
- All pixelated colored glow halos removed
- Health card hex colors fixed (all 6 cards show distinct accents)
- Library table empty-data noise cleaned

## Gap Analysis (from deep audit)

### Critical Gaps (Must Fix Before Beta)

| # | Gap | Surface | Impact | Effort |
|---|-----|---------|--------|--------|
| 1 | Visual compound verification | All surfaces | Unknown visual regression risk from 6+ CSS commits | 30 min human |
| 2 | Health Overview shows idle when scan data exists on fresh launch | Health Overview | DJ sees "Analyze Library" despite having prior scan data | 15 min |
| 3 | "Find Similar Tracks" result is toast-only — no actionable output | Library | Feature feels broken — results flash and disappear | 30 min |
| 4 | Generated cues not persisted to ANLZ | Library/Deck | DJ generates cues, reloads track, cues are gone | Complex (Rust) |
| 5 | Backup restore doesn't suggest pre-restore backup | Backups | DJ could lose current state with no recovery path | 10 min |
| 6 | Export doesn't include ANLZ analysis data | Export | CDJ can't use Cadence's analysis (waveform, cues, grid) | Complex (Rust) |

### Important Gaps (Should Fix Before Beta)

| # | Gap | Surface | Impact | Effort |
|---|-----|---------|--------|--------|
| 7 | Column picker only via right-click | Library | Feature undiscoverable for most users | 15 min |
| 8 | Batch edit only via context menu when multi-selected | Library | No toolbar button — DJ must know to right-click | 15 min |
| 9 | No way to exclude specific tracks from sync | Sync | All-or-nothing is scary for a DJ's library | Medium |
| 10 | USB size estimate hardcoded at 8MB/track | Export | Wildly inaccurate for lossless collections | 10 min |
| 11 | Cloud backup download opens browser tab | Backups | Unexpected behavior in desktop app | 15 min |
| 12 | `insights` view has panel but no sidebar nav | Insights | Orphaned — accessible only via Commander/topbar | 5 min |
| 13 | Health Overview / Library Health redundant | Health | Two sidebar items for one conceptual surface | Proposal |
| 14 | No batch "Select All" for export playlists | Export | Tedious for DJs with many playlists | 10 min |
| 15 | Notes column hidden by default, undiscoverable | Library | Useful feature invisible to users | 5 min |

### Deferred (Post-Beta)

| # | Gap | Why Defer |
|---|-----|-----------|
| 16 | Grid editor (beat grid) | Complex, not core to beta |
| 17 | Audio fingerprint duplicate detection | Requires AcoustID integration |
| 18 | Batch upgrade for low-quality tracks (find better versions) | Requires store integration |
| 19 | Sync track exclusion UI | Important but non-trivial |
| 20 | Full dual-deck practice mode | Significant new feature |
| 21 | Community discover/social features | Needs user base first |
| 22 | ANLZ export for USB (waveform/cues on CDJ) | Complex Rust work |

---

## Implementation Tasks

### Phase 1: Critical Fixes (Must-Do)

#### Task 1: Fix Health Overview stale-on-launch issue

The Health Overview shows the idle "Analyze Library" screen even when scan data exists from a prior session. The `refreshHealthCounts()` on mount calls `get_last_analysis` which returns data, but the state race between mount-time refresh and initial render can leave the overview in idle state.

**Files:**
- Modify: `src/AppShell.tsx:341-361`

- [ ] **Step 1: Add scan-state initialization from persisted analysis**

The fix: when `get_last_analysis` returns data on mount, set both `healthCounts` AND `scanState` to "done" immediately, before any render. Currently this happens in `refreshHealthCounts` callback, but there's a closure stale-reference risk.

```typescript
// In the useState initializers, check for persisted analysis synchronously
// This won't work because invoke is async. Instead, ensure refreshHealthCounts
// has no stale closure issues by moving the state check inside the then callback.
```

The real issue: `refreshHealthCounts` is a `useCallback` with `[scanState.status]` dependency. The mount-time call captures the initial "idle" version. But the `.then()` inside does check `scanState.status !== "running"` which should be true. This needs a Tauri-side investigation if it's still failing.

- [ ] **Step 2: Add diagnostic to confirm the issue**

Add a temporary `console.warn` in `refreshHealthCounts` to log whether `get_last_analysis` returns data on mount:

```typescript
// In refreshHealthCounts .then callback:
console.warn("[health] refreshHealthCounts:", result ? `${Object.values(result.counts).reduce((a,b)=>a+b,0)} issues` : "null");
```

- [ ] **Step 3: Test with fresh launch**

```bash
npx tauri dev
# Navigate to Health Overview immediately after launch
# Should show populated results if prior scan data exists
```

- [ ] **Step 4: Commit fix**

```bash
git add src/AppShell.tsx
git commit -m "fix: ensure Health Overview shows persisted scan data on fresh launch"
```

---

#### Task 2: Fix "Find Similar Tracks" — show actionable results

Currently `build_set` results appear only as a 3-track toast that disappears. The DJ has no way to act on the results.

**Files:**
- Modify: `src/panels/LibraryPanel.tsx`

- [ ] **Step 1: Add state for similar-tracks results**

```typescript
const [similarTracks, setSimilarTracks] = useState<Track[] | null>(null);
```

- [ ] **Step 2: Update the "Find Similar" handler to populate state**

Instead of showing a toast, load the results into the library view as a temporary filtered view:

```typescript
// In the context menu "Find Similar Tracks" handler:
const result = await invoke("build_set", { request: { seed_path: track.file_path, ... } });
// Map result tracks to the Track type and set as the filtered view
setSimilarTracks(mappedTracks);
toast.info(`Found ${mappedTracks.length} similar tracks`);
```

- [ ] **Step 3: Show a dismissible banner when similar-tracks filter is active**

```tsx
{similarTracks && (
  <div className="lp-similar-banner">
    <span>Showing {similarTracks.length} tracks similar to "{seedTitle}"</span>
    <button onClick={() => setSimilarTracks(null)}>Clear</button>
  </div>
)}
```

- [ ] **Step 4: Use similarTracks as the display source when active**

```typescript
const displayTracks = similarTracks ?? filteredTracks;
```

- [ ] **Step 5: Commit**

```bash
git commit -m "feat: show Find Similar Tracks results as filterable view instead of toast-only"
```

---

#### Task 3: Fix backup restore — suggest pre-restore backup

**Files:**
- Modify: `src/panels/BackupsPanel.tsx:630-637`

- [ ] **Step 1: Update restore confirmation to suggest backup first**

Change the restore confirmation text to include a "Create Backup First" button:

```tsx
// In the restore confirmation UI:
<div className="bp-restore-confirm">
  <span>Restore will replace your current {entry.kind} library. This cannot be undone.</span>
  <div className="bp-restore-actions">
    <button onClick={() => { createBackup(); }}>Create Backup First</button>
    <button onClick={() => confirmRestore(entry)}>Restore Anyway</button>
    <button onClick={() => setConfirmRestore(null)}>Cancel</button>
  </div>
</div>
```

- [ ] **Step 2: Commit**

```bash
git commit -m "fix: backup restore suggests creating a backup before restoring"
```

---

### Phase 2: Important Improvements

#### Task 4: Add column picker button to table toolbar

**Files:**
- Modify: `src/panels/LibraryPanel.tsx` (header bar area)
- Modify: `src/panels/LibraryPanel.css`

- [ ] **Step 1: Add a "Columns" button next to the table header**

```tsx
<button className="lp-columns-btn" onClick={() => setShowColumnPicker(true)} title="Customize columns">
  Columns
</button>
```

- [ ] **Step 2: Style it consistently with existing toolbar elements**

```css
.lp-columns-btn {
  font-size: var(--text-xs); font-weight: 600;
  color: var(--text-4); background: none; border: 1px solid var(--border-glass);
  border-radius: var(--radius-sm); padding: 3px 10px; cursor: pointer;
  transition: all var(--transition-fast);
}
.lp-columns-btn:hover { color: var(--text-2); border-color: var(--border-glass-strong); }
```

- [ ] **Step 3: Commit**

```bash
git commit -m "feat: add Columns button to library table toolbar for column customization"
```

---

#### Task 5: Fix USB export size estimate

**Files:**
- Modify: `src/panels/ExportPanel.tsx`

- [ ] **Step 1: Calculate actual size from track bitrate and duration**

Replace the hardcoded `totalTracks * 8 * 1024 * 1024` with a real estimate based on available metadata:

```typescript
// For each selected track, estimate: (bitrate_kbps / 8) * duration_seconds
// Fallback to 8MB if no bitrate/duration available
const estimatedBytes = selectedTracks.reduce((sum, t) => {
  if (t.bitrate && t.duration) {
    return sum + (t.bitrate * 1000 / 8) * parseDuration(t.duration);
  }
  return sum + 8 * 1024 * 1024; // fallback
}, 0);
```

- [ ] **Step 2: Commit**

```bash
git commit -m "fix: export size estimate uses track bitrate/duration instead of hardcoded 8MB"
```

---

#### Task 6: Add Insights to sidebar nav

**Files:**
- Modify: `src/AppShell.tsx` (nav items)

- [ ] **Step 1: Add Insights nav item in the Library section**

The `InsightsPanel` exists but has no sidebar entry. Add it near "All Tracks":

```typescript
// In the Library nav section, after "All Tracks" and before "Music Stores":
{ id: "insights", label: "Insights", icon: "◈", iconColor: "#a78bfa" },
```

- [ ] **Step 2: Commit**

```bash
git commit -m "feat: add Insights to sidebar navigation — was only accessible via topbar button"
```

---

### Phase 3: Cross-Surface Consistency

#### Task 7: Ensure all glass surfaces use design tokens consistently

**Files:**
- Audit and fix: all `src/panels/*.css` files

- [ ] **Step 1: Find and replace hardcoded glass values**

Search for any remaining `rgba(255,255,255,0.05)` or `rgba(255,255,255,0.08)` that should use `var(--glass-bg)` or `var(--glass-bg-hover)`.

```bash
grep -rn "rgba(255,255,255,0.0[45678])" src/panels/*.css | grep -v "var(--"
```

- [ ] **Step 2: Replace with tokens**

For each match, replace with the appropriate token:
- `rgba(255,255,255,0.04-0.06)` → `var(--glass-bg)`
- `rgba(255,255,255,0.07-0.09)` → `var(--glass-bg-hover)`

- [ ] **Step 3: Commit**

```bash
git commit -m "refactor: use glass tokens consistently across all panel CSS"
```

---

#### Task 8: Ensure all borders use design tokens

**Files:**
- Audit and fix: all `src/panels/*.css` and `src/components/*.css`

- [ ] **Step 1: Find hardcoded border values**

```bash
grep -rn "rgba(255,255,255,0.0[5-9])" src/ --include="*.css" | grep "border" | grep -v "var(--"
```

- [ ] **Step 2: Replace with tokens**

- `rgba(255,255,255,0.05-0.07)` → `var(--border)`
- `rgba(255,255,255,0.08-0.10)` → `var(--border-glass)`
- `rgba(255,255,255,0.11-0.14)` → `var(--border-glass-strong)`

- [ ] **Step 3: Commit**

```bash
git commit -m "refactor: use border tokens consistently across all CSS"
```

---

### Phase 4: Human-Gated Verification

These tasks require manual interaction and cannot be automated:

#### Task 9: Visual compound verification
- [ ] Launch app: `npx tauri dev`
- [ ] Navigate through all major surfaces and confirm visual quality
- [ ] Check: ambient background (no circles), glass surfaces (visible elevation), table rows (clear alternation), health cards (6 distinct colors)
- [ ] Note any regressions

#### Task 10: Backup restore dialog
- [ ] Navigate to Backups
- [ ] Click Restore on any backup
- [ ] Confirm: dialog appears with honest warning
- [ ] Confirm: Cancel works and returns to normal state
- [ ] Do NOT actually restore

#### Task 11: Waveform uncached track
- [ ] Load a track that has no ANLZ cache
- [ ] Confirm: loading spinner appears
- [ ] Confirm: either waveform loads (FFT success) or error + retry appears (FFT failure)

#### Task 12: MusicBrainz enrichment e2e
- [ ] Navigate to Health → Missing Tags
- [ ] Select 3-5 tracks with missing metadata
- [ ] Click "Enrich Selected"
- [ ] Confirm: provider status dots show (MB active)
- [ ] Confirm: enrichment runs and returns real metadata
- [ ] Confirm: review UI shows matched data for approval

---

### Phase 5: Polish & Ship Prep

#### Task 13: Archive stale planning docs

**Files:**
- Move to archive: `plans/V094-SESSION-HANDOFF-LATEST.md`, `plans/V094-SESSION-HANDOFF-0406B.md`, `plans/V094-DEEP-AUDIT.md`, `plans/V094-MASTER-FIX-PLAN.md`, `plans/V094-RUNTIME-VALIDATION-NOTES.md`

- [ ] **Step 1: Create archive directory and move stale files**

```bash
mkdir -p plans/archive
mv plans/V094-SESSION-HANDOFF-LATEST.md plans/V094-SESSION-HANDOFF-0406B.md plans/V094-DEEP-AUDIT.md plans/V094-MASTER-FIX-PLAN.md plans/V094-RUNTIME-VALIDATION-NOTES.md plans/archive/
```

- [ ] **Step 2: Commit**

```bash
git commit -m "chore: archive stale session handoff docs — canonical truth is current-plan.md"
```

---

#### Task 14: Update beta tester guide

**Files:**
- Modify: `plans/BETA-TESTER-GUIDE.md`

- [ ] **Step 1: Update to reflect current app state**

Ensure the guide covers:
- How to launch
- What to try first (Library → Health → Enrichment)
- Known limitations (all BetaNote surfaces)
- How to give feedback (in-app Feedback panel)
- What NOT to do (don't sync without backup)

- [ ] **Step 2: Commit**

```bash
git commit -m "docs: update beta tester guide for current app state"
```

---

## Execution Order

| Priority | Tasks | Type | Effort |
|----------|-------|------|--------|
| 1 | Task 1 (Health stale-on-launch) | Fix | 15 min |
| 2 | Task 3 (Backup pre-restore suggestion) | Fix | 10 min |
| 3 | Task 2 (Find Similar actionable) | Feature | 30 min |
| 4 | Task 5 (Export size estimate) | Fix | 10 min |
| 5 | Task 6 (Insights sidebar) | Fix | 5 min |
| 6 | Task 4 (Column picker button) | Feature | 15 min |
| 7 | Tasks 7-8 (Token consistency) | Refactor | 20 min |
| 8 | Tasks 9-12 (Human verification) | QA | 15 min |
| 9 | Tasks 13-14 (Ship prep) | Docs | 10 min |

**Total estimated effort:** ~2.5 hours of implementation + 15 min human QA
