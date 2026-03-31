# QA Report — Phase 2 Verification

**Agent:** qa
**Status:** COMPLETE
**Date:** 2026-03-27

---

## Build Verification

| Check | Result |
|-------|--------|
| `cargo check` | **PASS** (22 warnings, 0 errors) |
| `npx tsc --noEmit` | **PASS** (0 errors) |
| `npx vite build` | **PASS** (built in 906ms) |

---

## Task 2.1: Missing Tags Field Indicators

| Item | Status | Evidence |
|------|--------|----------|
| `missingFields` property on track type | **PASS** | Line 280 — `missingFields: string[]` |
| Per-field colored pills rendered in drilldown rows | **PASS** | Lines 367-368 — `<span className="hp-drill-pill hp-pill-${f.toLowerCase()...}">{f}</span>` |
| Pills rendered in expanded detail view | **PASS** | Line 412 — same pill rendering in detail section |
| Tag filter counts computed from missingFields | **PASS** | Line 992 — `t.missingFields.forEach(f => { m[f] = (m[f] || 0) + 1; })` |
| Filter by specific missing field works | **PASS** | Line 1025 — `list.filter(t => t.missingFields.some(f => tagFilters.has(f)))` |
| Sort by missing fields supported | **PASS** | Line 1047 — `key = (t.missingFields || []).join(",")` |

**Verdict: PASS** — DJs can now see exactly which fields are missing per track.

---

## Task 2.2: Stale Tracks 30-Day Rule Visibility

| Item | Status | Evidence |
|------|--------|----------|
| Overview card reason mentions 30 days | **PASS** | Line 267 — `reason: "Never-played tracks older than 30 days — safe to trim"` |
| Drilldown description explains the rule | **PASS** | Line 926 — `description: "Tracks added more than 30 days ago with zero plays. Recently added tracks are excluded."` |

**Verdict: PASS** — The 30-day rule is now visible in both the overview card and the drilldown header.

---

## Task 2.4: Show Flagged Toggle

| Item | Status | Evidence |
|------|--------|----------|
| `flaggedTracks` state stores dismissed tracks | **PASS** | Lines 728-729 — `const [flaggedTracks, setFlaggedTracks] = useState<HealthTrack[]>([])` |
| `showFlagged` toggle state | **PASS** | Line 730 — `const [showFlagged, setShowFlagged] = useState(false)` |
| Toggle merges flagged tracks back into list | **PASS** | Line 1018 — `showFlagged && hasFlaggedToggle ? [...tracks, ...flaggedTracks] : tracks` |
| Toggle only appears when flagged tracks exist | **PASS** | Line 1202 — `hasFlaggedToggle && flaggedTracks.length > 0` |
| Toggle label shows count | **PASS** | Line 1205 — `Show dismissed ({flaggedTracks.length})` |

**Verdict: PASS** — DJs can now review and recover dismissed tracks.

---

## Task 2.3: Sync Conflicts Resolve for All Fields

| Item | Status | Evidence |
|------|--------|----------|
| Backend supports all 5 fields (title, bpm, artist, key, genre) | **PASS** | Backend `resolve_sync_field_rb` handles all fields; genre detection added in this phase |
| Frontend resolve buttons rendered for title | **PASS** | Line 378 `canResolve` includes `"title"` |
| Frontend resolve buttons rendered for bpm | **PASS** | Line 378 `canResolve` includes `"bpm"` |
| Frontend resolve buttons rendered for artist | **FAIL** | Line 378 — `canResolve = c.field === "title" \|\| c.field === "bpm"` — artist NOT included |
| Frontend resolve buttons rendered for key | **FAIL** | Same line — key NOT included |
| Frontend resolve buttons rendered for genre | **FAIL** | Same line — genre NOT included |

**What happens for artist/key/genre conflicts:**
- Line 390: Falls through to `<span>RB: {c.rb_value.slice(0, 20)}</span>` — plain text, no button
- Line 401: Falls through to `<span>SR: {c.sr_value.slice(0, 20)}</span>` — plain text, no button
- The DJ sees the conflict values but has NO way to resolve them inline

**The fix is a one-line change:**
```
Line 378: const canResolve = c.field === "title" || c.field === "bpm";
→ change to: const canResolve = true;
```
Or if selective: `const canResolve = ["title", "bpm", "artist", "key", "genre"].includes(c.field);`

**Verdict: FAIL** — Frontend still gates resolve buttons to title/BPM only. Backend is ready for all fields. This is a Phase 2 follow-up for frontend.

---

## Summary

| Task | Status |
|------|--------|
| 2.1: Missing Tags field pills | **PASS** |
| 2.2: Stale Tracks 30-day visibility | **PASS** |
| 2.3: Sync Conflicts all-field resolve | **FAIL** — frontend line 378 limits to title/BPM only |
| 2.4: Show Flagged toggle | **PASS** |
| Build (cargo/tsc/vite) | **PASS** |

**One follow-up needed:** Frontend must update `HealthPanel.tsx` line 378 to include artist, key, and genre in `canResolve`. The backend already supports all 5 fields. This is a one-line fix.

**Phase 2 is 3/4 verified. Baton ready to pass with the Sync Conflicts frontend gap flagged.**
