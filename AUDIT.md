# Cadence — Code Audit Report

**Date:** 2026-03-03
**Branch:** `main`
**Baseline:** `npx tsc --noEmit` clean, `cargo check` 0 errors / 12 warnings
**Scope:** Read-only audit — no code modifications

---

## Executive Summary

Five issues ranked by user-facing impact:

| # | Sev | Issue | File : Lines |
|---|-----|-------|-------------|
| 1 | :red_circle: | `key={view}` forces full panel remount on every tab switch — destroys scroll position, deck state, selection | `AppShell.tsx:675,693,705` |
| 2 | :red_circle: | No undo for LibraryPanel delete/trash operations | `LibraryPanel.tsx:735-753, 777-792` |
| 3 | :yellow_circle: | Onboarding replays if localStorage is cleared (no file-based fallback) | `App.tsx:102` |
| 4 | :yellow_circle: | HealthPanel: 5+ button styling families, 3 fully inline-styled components | `HealthPanel.tsx` (throughout) |
| 5 | :green_circle: | Tray panel positioning logic duplicated in two places | `lib.rs:2079-2098, 3721-3752` |

---

## Phase 0 — Baseline

| Check | Result |
|-------|--------|
| `git status -sb` | 4 dirty files on `main` |
| `npx tsc --noEmit` | Clean — exit 0 |
| `cargo check` | 0 errors, 12 warnings |

### Cargo Warnings (non-blocking)

- Dead code: unused struct fields in `RbXmlTrack`, unused function `find_python3`
- Unused variable assignments
- `objc` macro `cfg` warnings

---

## Phase 1 — System Map

### Key Files & Line Counts

| File | Lines | Role |
|------|-------|------|
| `src-tauri/src/lib.rs` | 3,795 | Rust backend — all Tauri commands, window lifecycle, IPC |
| `src/panels/HealthPanel.tsx` | 1,333 | Health/quality scanning UI |
| `src/panels/LibraryPanel.tsx` | 1,147 | Track list, virtual scroll, deck, waveforms |
| `src/Onboarding.tsx` | 781 | 5-step first-run onboarding flow |
| `src/AppShell.tsx` | 760 | Main app layout — sidebar, toolbar, content routing |
| `src/App.tsx` | 318 | Boot pipeline — splash, permissions, onboarding, main |
| `src/App.css` | 202 | Global styles, border-radius clipping chain |
| `src/PermissionsGate.tsx` | 181 | Disk-access permission prompt |
| `src/Splash.tsx` | 154 | Animated splash screen |
| `index.html` | 20 | Mount point + inline transparent background |

### Architecture Overview

```
Boot Pipeline (state machine):
  !ready → null
  → showSplash → Splash (2.8s min, 15s max)
  → showPermGate → PermissionsGate (first run only)
  → !onboarded → Onboarding (5 steps, 75% of current monitor)
  → AppShell (maximize on current monitor)
```

```
Module-Level Guards (survive React remounts):
  _hasBooted          — prevents splash/onboarding replay on hide→show
  _launchModeApplied  — prevents duplicate geometry calls
  _onboardingResized  — prevents 75% resize re-fire in Onboarding
```

```
4-Layer Border-Radius Clipping Chain:
  html        → border-radius: 12px; overflow: hidden     (App.css:18-22)
  body        → border-radius: 12px; overflow: hidden      (App.css:6-16)
  #root       → border-radius: 12px; overflow: hidden;     (App.css:25-31)
                 transform: translateZ(0) ← creates containing block for fixed descendants
  .screen-transition → border-radius: 12px; overflow: hidden (App.css:34-38)
```

---

## Phase 2 — Detailed Findings

### A. Window Behavior & Rounded Corners

**Rounded corners: CONFIRMED WORKING**

The 4-layer clipping chain (`html` → `body` → `#root` → `.screen-transition`) correctly clips all content including `position: fixed` descendants. The key is `transform: translateZ(0)` on `#root` (App.css:30), which creates a new containing block so `overflow: hidden` clips fixed children — a deliberate and correct approach.

**Geometry call sites inventoried (14 total):**

| # | Where | What | Monitor Used |
|---|-------|------|-------------|
| 1 | `App.tsx:40` | `win.center()` for onboarding | current |
| 2 | `App.tsx:42` | `win.setFullscreen(false)` | — |
| 3 | `App.tsx:48-53` | Set 70% restore size before maximize | current |
| 4 | `App.tsx:54` | `win.center()` | — |
| 5 | `App.tsx:58` | `win.maximize()` | — |
| 6 | `Onboarding.tsx:112-129` | Resize to 75% of monitor | current |
| 7 | `lib.rs:2043-2045` | `start_window_drag` | OS-managed |
| 8 | `lib.rs:2053-2059` | `toggle_maximize` | — |
| 9 | `lib.rs:2062-2064` | `do_maximize` | — |
| 10 | `lib.rs:2086-2092` | `show_tray_panel` positioning | **primary** |
| 11 | `lib.rs:2102-2110` | `focus_main_window` show+focus | — |
| 12 | `lib.rs:3665-3669` | Tray panel setup sizing | **primary** |
| 13 | `lib.rs:3734-3744` | Tray icon click positioning (DUPLICATE) | **primary** |
| 14 | `lib.rs:3788-3791` | Reopen — show+focus only | — |

**Cross-display behavior:** When the user drags the window to a second monitor, macOS auto-unmaximizes. The "restore" size is the 70% size set from the *current* monitor at launch (App.tsx:48-53). This is an acceptable trade-off — the restore size will be wrong if the user launched on Monitor A then moves to Monitor B, but it's sensible for the display the window was on when maximize was applied.

**No `ScaleFactorChanged` handler:** The app does not respond to DPI changes when moving between monitors with different scale factors. This is a minor gap but non-critical since macOS handles most DPI scaling automatically.

### B. Cmd+W Close/Hide + Dock Reopen

**CONFIRMED CORRECT**

```
CloseRequested (lib.rs:3768-3776):
  if window.label() == "main" {
      window.hide();
      api.prevent_close();  // hide instead of quit
  }

Reopen (lib.rs:3780-3794):
  if !has_visible_windows {
      win.show();
      win.set_focus();
      // NO geometry changes — correct!
  }
```

The close→hide→reopen cycle is properly implemented:
- Cmd+W hides the main window without quitting
- Clicking the dock icon calls `show()` + `set_focus()` — no geometry changes
- The `_hasBooted` guard (App.tsx:18) prevents splash/onboarding from replaying on show
- Single-instance plugin (lib.rs:3531-3538) also shows+focuses without geometry changes

### C. Boot Routing & Onboarding Replay

**Boot waterfall (App.tsx:260-317):**

```
if (!ready) return null;                    // Wait for localStorage read
if (showSplash) return <Splash />;          // Always first
if (showPermGate) return <PermissionsGate />;  // First run only
if (!onboarded) return <Onboarding />;      // First run only
return <AppShell />;                        // Returning users
```

**Onboarding completion (App.tsx:288-297):**
```tsx
onComplete={(p) => {
  setPrefs(p);
  setOnboarded(true);
  _hasBooted = true;
  localStorage.setItem("cadence_onboarded", "1");     // ← sole persistence
  localStorage.setItem("cadence_prefs", JSON.stringify(p));
  localStorage.setItem("cadence_top_features", JSON.stringify(p.topFeatures ?? []));
}}
```

**Vulnerability:** The `cadence_onboarded` flag lives only in `localStorage` (App.tsx:102). If the user clears browser data, the app will replay the full onboarding flow. There is no file-based fallback (e.g., `~/.cadence/onboarded`).

**Why it replays:**
1. User clears localStorage (intentionally or via macOS "Clear Website Data")
2. `alreadyOnboarded` evaluates to `false` (App.tsx:102)
3. `_hasBooted` is `false` (fresh process)
4. Full splash → permissions → onboarding pipeline runs again

### D. Performance Hotspots

#### D1. `key={view}` — Full Panel Remount (AppShell.tsx:675,693,705)

```tsx
{isLibraryView ? (
  <div className="content-bleed" key={view}>   // ← line 675
    <LibraryPanel ... />
  </div>
) : isHealthView ? (
  <div className="content-bleed" key={view}>   // ← line 693
    <HealthPanel ... />
  </div>
) : (
  <div className="content" key={view}>          // ← line 705
    ...
  </div>
)}
```

Because `key={view}` changes on every tab switch, React **unmounts and remounts** the entire panel. This destroys:
- Scroll position in the track list
- Selected track / multi-selection state
- Deck state (loaded track, waveform, beatgrid)
- Any in-progress search filtering
- HealthPanel scan progress

**Fix:** Remove `key={view}` from the content wrappers. The conditional rendering (`isLibraryView ? ... : isHealthView ? ...`) already handles which panel is shown.

#### D2. WaveformBar Not Memoized (LibraryPanel.tsx:201-254)

```tsx
function WaveformBar({ seed, data, height = 80 }: { ... }) {
  // 400 SVG rects in fallback mode, or N rects from real data
  // NOT wrapped in React.memo
}
```

Every parent re-render recreates all 400+ SVG `<rect>` elements even when props haven't changed.

**Fix:** Wrap with `React.memo(WaveformBar)`.

#### D3. `preloadAll` — Sequential `get_top_tracks` Tail Call (App.tsx:186-212)

```tsx
const preloadAll = useCallback(async () => {
  const [libs, tracks, playlists] = await Promise.allSettled([
    invoke("detect_libraries"),       // ← parallel
    invoke("list_library_tracks"),    // ← parallel
    invoke("list_library_playlists"), // ← parallel
  ]);

  // ...then this runs AFTER the parallel batch completes:
  if (valid.length > 0) {
    const top = await invoke("get_top_tracks", { ... }); // ← sequential!
  }
});
```

The `get_top_tracks` call happens after the parallel batch settles, adding latency to the splash screen. It could be included in the `Promise.allSettled` batch.

#### D4. Inline Closures in Render (AppShell.tsx)

```tsx
onTrackSelect={() => {}}                    // line 679 — empty, dead code
playlistCount={playlists.filter(p =>        // line 688 — filter runs every render
  p.kind === "playlist" && (activeLib === "rekordbox" ? p.source === "rekordbox" : p.source === "serato")
).length}
```

These create new function/value references on every render, potentially defeating `React.memo` on child components.

#### D5. Virtual Scrolling (LibraryPanel.tsx:605-626)

```tsx
const OVERSCAN = 15;
const startIdx = Math.max(0, Math.floor(scrollTop / rowH) - OVERSCAN);
const visibleCount = Math.ceil(listHeight / rowH) + OVERSCAN * 2;
const endIdx = Math.min(filtered.length, startIdx + visibleCount);
const visibleRows = filtered.slice(startIdx, endIdx);
```

Manual virtual scroll implementation with `ResizeObserver`-based height tracking. Works but is fragile compared to a purpose-built library. The OVERSCAN of 15 rows is generous, which helps with fast scrolling but means more DOM nodes are mounted at any time.

### E. Duplicate Bottom Bars

**NO DUPLICATE BOTTOM BARS — CONFIRMED**

- AppShell.tsx does NOT render any bottom bar (comment at line 670: "Track count moved to unified bottom bar")
- LibraryPanel has its own `.lp-statusbar` (around lines 985-1028) with selection-aware actions
- HealthPanel has NO status bar
- There is no duplication — each panel owns its own footer (or lacks one)

### F. HealthPanel Styling & Quality

#### F1. Button Styling Fragmentation

HealthPanel uses **5+ distinct button styling families**:

| Class | Purpose | Style |
|-------|---------|-------|
| `hp-drill-btn` | Drill-in actions | Custom styling |
| `hp-welcome-btn` | Onboarding-style CTAs | Custom styling |
| `health-btn` | Generic health actions | Custom styling |
| `hp-restore-btn` | Undo/restore actions | Custom styling |
| `hp-bucket-btn` | Bucket manipulation | Custom styling |

These should be consolidated into 2-3 semantic variants (primary, secondary, danger) using CSS custom properties.

#### F2. Fully Inline-Styled Components

Three components use extensive inline styles instead of CSS classes:

1. **ScanRing** (~lines 140-175) — Animated SVG ring with stroke-dasharray
2. **ScoreRing** (~lines 182-211) — 110x110 SVG ring with stroke offset animation
3. **ResultsVinyl** (~lines 214-252) — Conic-gradient vinyl record with spin animation

These are isolated, self-contained SVG animations where inline styles are arguably acceptable. However, they make it harder to theme consistently and increase component size.

### G. Undo & Safety Architecture

#### Delete/Trash Operations Inventory

| Operation | File : Lines | Undo? | Mechanism |
|-----------|-------------|-------|-----------|
| Remove Serato refs | `LibraryPanel.tsx:740-741` | :x: None | `invoke("remove_serato_track_refs")` commits immediately |
| Remove rekordbox refs | `LibraryPanel.tsx:742-743` | :x: None | `invoke("remove_rekordbox_track_refs")` commits immediately |
| Trash audio files | `LibraryPanel.tsx:782-784` | :x: None | `invoke("trash_audio_files")` — files go to OS trash |
| Apply Serato health fixes | `HealthPanel.tsx:343-395` | :white_check_mark: Partial | `LastApplyRecord` in localStorage + backup files |
| Apply rekordbox health fixes | `HealthPanel.tsx:424-426` | :warning: Manual only | Shows instructions for manual XML reimport |

**Key findings:**
- LibraryPanel has **zero undo capability** for any destructive operation
- HealthPanel has partial undo for Serato only (`LastApplyRecord` saved to localStorage key `cadence_last_dup_apply`)
- Rekordbox undo is not automatic — requires manual reimport of XML backup
- Trash operations rely on the OS trash bin as the only recovery path
- Cross-reference checking exists (`check_cross_references` at line 760) and will warn before trashing files that exist in both libraries — good safety gate

#### Publish Button

```tsx
// AppShell.tsx:663-667
<button className="publish-btn" title={`Write changes back to ${activeLib === "rekordbox" ? "rekordbox" : "Serato"}`}>
  <svg ...> ... </svg>
  Publish to {activeLib === "rekordbox" ? "rekordbox" : "Serato"}
</button>
```

The publish button **renders but has no `onClick` handler** — it is dead UI. Clicking it does nothing.

Additionally, `src/components/HelpPanel.tsx` (line 93) claims "undo a Publish" is possible with 30-day history, but this is **not implemented**.

### H. Tray Panel Positioning Duplication

The tray panel positioning logic appears in **two places** with identical code:

**Location 1 — `show_tray_panel` command (lib.rs:2079-2098):**
```rust
fn show_tray_panel(app: tauri::AppHandle) {
    if let Some(tray_win) = app.get_webview_window("tray-panel") {
        if tray_win.is_visible().unwrap_or(false) { tray_win.hide(); return; }
        if let Some(monitor) = app.primary_monitor().ok().flatten() {
            let scale = monitor.scale_factor();
            let screen_w = monitor.size().width as f64 / scale;
            let screen_h = monitor.size().height as f64 / scale;
            let panel_w = 360.0_f64;
            tray_win.set_size(LogicalSize::new(panel_w, screen_h));
            tray_win.set_position(LogicalPosition::new(screen_w - panel_w, 0.0));
        }
        tray_win.show(); tray_win.set_focus();
        tray_win.emit("tray-panel-open", ());
    }
}
```

**Location 2 — Tray icon click handler (lib.rs:3721-3752):**
```rust
.on_tray_icon_event(|tray, event| {
    // ... identical positioning logic copy-pasted ...
})
```

Both use `primary_monitor()` (not current monitor), which means the tray panel always appears on the primary display regardless of where the main window or cursor is.

**Fix:** Extract into a shared helper function `fn toggle_tray_panel(app: &AppHandle)` and call it from both places.

---

## Phase 3 — Deliverables

### Recommended Patch Order

| Priority | Fix | Risk | Effort | File |
|----------|-----|------|--------|------|
| 1 | Remove `key={view}` from content wrappers | Very low | 5 min | `AppShell.tsx` |
| 2 | Wrap `WaveformBar` in `React.memo` | Very low | 2 min | `LibraryPanel.tsx` |
| 3 | Add undo for `handleRemoveRefs` (snapshot → restore) | Low | 1 hr | `LibraryPanel.tsx` |
| 4 | Add undo for `executeTrash` (track in localStorage → restore from OS trash) | Medium | 2 hr | `LibraryPanel.tsx` |
| 5 | Wire `onClick` on publish button or remove it | Low | 15 min | `AppShell.tsx` |
| 6 | Extract tray panel positioning helper in Rust | Very low | 15 min | `lib.rs` |
| 7 | Move `get_top_tracks` into `Promise.allSettled` batch | Very low | 5 min | `App.tsx` |
| 8 | Consolidate HealthPanel button styles to 2-3 variants | Low | 1 hr | `HealthPanel.tsx/css` |
| 9 | Add file-based onboarding flag fallback | Low | 30 min | `App.tsx + lib.rs` |
| 10 | Memoize inline closures (`playlistCount` filter, etc.) | Very low | 10 min | `AppShell.tsx` |

### Do NOT Touch Yet

These areas are working correctly and should not be modified without a specific bug report:

| Area | Why Leave Alone |
|------|-----------------|
| 4-layer border-radius chain | Correct, fragile — touching any layer risks breaking all rounded corners |
| `_hasBooted` / `_launchModeApplied` guards | Prevents splash replay — critical for UX |
| `_onboardingResized` guard | Prevents double-resize on StrictMode remount |
| CloseRequested → hide + Reopen → show | Correct macOS lifecycle — no geometry changes on reopen |
| `applyLaunchWindowMode` using `currentMonitor()` | Correct — avoids primary-monitor size jumping |
| Virtual scroll implementation | Works fine at current scale — replace with library only if perf issues emerge |
| Splash timing (2.8s / 15s / 600ms) | Tuned, covers preload time without feeling slow |

### CSS Duplication Note

`.stores-grid` is defined twice in `AppShell.css` (at lines ~466 and ~566). The second definition likely shadows the first. Should be deduplicated.

---

## Appendix: localStorage Keys

| Key | Set By | Purpose |
|-----|--------|---------|
| `cadence_onboarded` | `App.tsx:295` | Onboarding completion flag (`"1"`) |
| `cadence_prefs` | `App.tsx:294` | JSON `UserPreferences` object |
| `cadence_top_features` | `App.tsx:296` | JSON `string[]` of selected features |
| `cadence_last_dup_apply` | `HealthPanel.tsx` | `LastApplyRecord` for undo |

## Appendix: Geometry Constants

| Constant | Value | Source |
|----------|-------|--------|
| Default window | 1120 x 770 | `tauri.conf.json` |
| Min window | 900 x 580 | `tauri.conf.json` |
| Border radius | 12px | `App.css` (4 layers) |
| Onboarding resize | 75% of current monitor | `Onboarding.tsx` |
| Main app restore size | 70% of current monitor | `App.tsx:51-52` |
| Tray panel width | 360px | `lib.rs:2090, 3738` |
| Splash min time | 2,800ms | `Splash.tsx` |
| Splash max time | 15,000ms | `Splash.tsx` |
| Splash exit anim | 600ms | `Splash.tsx` |
| Virtual scroll overscan | 15 rows | `LibraryPanel.tsx:606` |
