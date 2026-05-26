# 0.9.9 — Manual E2E Smoke Checklist

Run on a 14" MBP at native scaling (1512×982 logical) with all four TCC categories reset. Build + sign + notarize a candidate DMG first.

Tick each box as you go. **A failed step blocks the tag** — capture screenshot / log evidence and stop.

---

## Setup

- [ ] Build a 0.9.9 candidate DMG (release config, signed + notarized + stapled).
- [ ] Install over the existing 0.9.8 build (or use a fresh user account if you want a true first-launch path).
- [ ] Reset TCC to force fresh permission prompts:
  ```bash
  tccutil reset All com.cadencedj.app
  ```
- [ ] Confirm rekordbox is **not running** (would lock master.db).
- [ ] Have a real `~/Music/Cadence/Backups/<timestamp>/` directory with `master.db` + `networkAnalyze6.db` for the restore step.

---

## 1. Branded TCC prompt — `~/Music`
**Why this matters:** Slice 3 added `NSMusicFolderUsageDescription` to `Info.plist`. Pre-0.9.9, the OS shrugged and showed its generic prompt for the most important permission.

- [ ] Launch Cadence cold.
- [ ] When the `~/Music` prompt fires, the dialog text reads:
      *"Cadence reads your Music folder to load rekordbox and Serato libraries, locate audio files, and run the safety checks before any write."*
- [ ] **Fail signal:** generic Apple text ("Cadence wants access to files in your Music folder").

## 2. Re-prompt suppression after grant
**Why this matters:** Slice 14 moved `cadence_fs_primed` from `sessionStorage` → `localStorage`. Pre-0.9.9 you got re-prompted on every launch.

- [ ] Deny the `~/Music` prompt, then grant from Settings → Library Paths → reselect your folder.
- [ ] Quit Cadence completely.
- [ ] Relaunch.
- [ ] Onboarding step 8 should **not** re-prompt for filesystem access.
- [ ] **Fail signal:** the PermissionPrimer modal reappears.

## 3. Splash + Onboarding traffic-light clicks
**Why this matters:** Slice 11 carved 80pt out of the drag region's top-left so the macOS close/min/zoom buttons aren't competing for hit events.

- [ ] During the Splash screen, click the macOS red close button (top-left).
- [ ] The app should close immediately. Drag the splash by clicking ~120pt in from the left edge of the title bar; the window should move.
- [ ] Reopen + advance to Onboarding step 1. Click the macOS yellow minimize button.
- [ ] The window should minimize. Reopen. Drag the Onboarding by clicking ~120pt in.
- [ ] **Fail signal:** the close/min/zoom click starts a drag instead of doing what it should.

## 4. Light / dark theme mid-Health-scan
**Why this matters:** Slice 13 routed 33 HealthPanel text-color rgba sites through `--text-{1..4,muted}`. Slice 15 lifted `--text-muted` to WCAG AA in both themes. Slice 14 added `--status-ok`/`--status-bad` tokens. Pre-0.9.9, light-theme HealthPanel had white-on-white bleed.

- [ ] Open Health → Library Health.
- [ ] Click Analyze Library.
- [ ] Mid-scan: toggle macOS appearance dark ↔ light (System Settings → Appearance, or `defaults write -g AppleInterfaceStyle ...`).
- [ ] Status text, queue counts, "preparing" labels remain readable on both themes.
- [ ] Granted / fixed / pending indicators in HealthPanel + Onboarding use the same green (`var(--status-ok)`) — no second neon green.
- [ ] **Fail signal:** any text disappears, washes out, or fails contrast against its background in either theme.

## 5. Track-tag write — typed error surface
**Why this matters:** Slice 8a converted three `.catch(() => {})` IPC swallows on `batch_write_tags` and `set_track_note` to typed toasts. Pre-0.9.9 the UI said "Analysis complete" even when file tags didn't actually update.

- [ ] In Library, right-click a track → Analyze Track.
- [ ] After analysis completes, toggle Wi-Fi off (or otherwise sever the file system on a network volume) — anything that makes the next write throw.
- [ ] Right-click a different track → Analyze Track.
- [ ] Toast should read **"Analysis partial — could not write tags"** with the specific failing tags listed (e.g. `BPM (…)`, `Key (…)`).
- [ ] **Fail signal:** toast says "Analysis complete" or no toast at all.

## 6. Pre-restore snapshot artifact
**Why this matters:** Slice 4 added the snapshot before overwrite in `restore_rekordbox_backup_inner`. Pre-0.9.9, restore overwrote `master.db` with no undo path.

- [ ] In Backups, select a non-current backup → Restore Rekordbox.
- [ ] Before confirming, check `~/Music/Cadence/Backups/` in Finder.
- [ ] Confirm the restore.
- [ ] After it completes, a new directory `pre-restore-<ISO>` exists with `master.db` (and `networkAnalyze6.db` if present) — copies of what was just overwritten.
- [ ] The restore receipt (Activity row or success toast) references the snapshot location.
- [ ] **Fail signal:** the directory doesn't appear, or the receipt doesn't mention it.

## 7. Panic hook → crash log
**Why this matters:** Slice 1 installed `panic::set_hook` so panicked `#[tauri::command]` functions write a crash log instead of silently leaving `await invoke(…)` unresolved. Needs a debug build + a one-line `panic!("…")` injected into any command for this test.

- [ ] In a debug build (cargo dev), patch one `#[tauri::command]` to `panic!("smoke test")` at the top of its body, behind `#[cfg(debug_assertions)]`. Pick one with a UI trigger (e.g. `set_quality_threshold` so a slider drag fires it).
- [ ] Trigger the command via the UI.
- [ ] UI does **not** hang on a spinner — error reaches the React side as a rejection.
- [ ] A new file exists at `~/Library/Application Support/Cadence/crash-<ISO>.log` with thread name, location, "smoke test" payload, and version `0.9.9`.
- [ ] Revert the injected panic before continuing.
- [ ] **Fail signal:** UI hangs, or no crash log on disk.

## 8. Keyboard sidebar resize + copyable text
**Why this matters:** Slices 16 + 17 added `role="separator"` + arrow-key support to the resize handle, plus `data-selectable` on toast bodies, version string, and Onboarding body copy.

- [ ] Tab through the UI until the sidebar resize handle is focused (look for the pink focus bar where the right edge of the sidebar meets the main area).
- [ ] Arrow Left / Right shrink / grow sidebar by 10pt per press.
- [ ] Home / End snap to 180pt / 400pt.
- [ ] Trigger any toast error (e.g. simulate one via DevTools console).
- [ ] cmd-C while hovering the toast body — text lands in clipboard.
- [ ] cmd-C the version string in the bottom status bar — text lands in clipboard.
- [ ] cmd-C any paragraph in the Welcome / Onboarding step — text lands in clipboard.
- [ ] **Fail signal:** keyboard arrow keys do nothing on the resize handle, or cmd-C copies nothing.

## 9. Display hot-unplug
**Why this matters:** Slice 23 added `WindowEvent::Moved` + `ScaleFactorChanged` handlers that re-run `constrainFrameRect:toScreen:`. Pre-0.9.9, the window stayed offscreen until the next launch.

- [ ] Connect an external display.
- [ ] Move Cadence to that display. Maximize.
- [ ] Unplug the display while Cadence is in front.
- [ ] Cadence's window snaps onto the remaining (laptop) display within its visible frame.
- [ ] **Fail signal:** window stays offscreen / partially clipped / has to be retrieved via Mission Control.

## 10. All 13 panels render at 14" MBP default scaling
**Why this matters:** Slice 9 lowered every panel @media from 1400/1800 → 1200/1600 and dropped the sidebar default from 250 → 220, so 14" MBP at 1512pt window width now has 1292pt content area — crosses the new 1200pt threshold and renders in the medium tier instead of the cramped base tier.

- [ ] At default scaling (System Settings → Displays → Built-in: Default), maximize Cadence.
- [ ] Walk through every panel: Library, Library Health (+ each Health drilldown — Duplicates, Quality, Missing Files, Missing Tags, Stale, Sync Conflicts, Organize Files), Backups, Stores, Sign In, Feedback, Settings, Practice, Insights.
- [ ] No panel has horizontal clipping or a horizontal scrollbar.
- [ ] Health card grid renders 3-wide at medium tier (was cramping 2-wide before).
- [ ] **Fail signal:** any panel shows the right edge clipped or content overflowing.

---

## Pass criteria

- [ ] All 10 sections green.
- [ ] No console errors in DevTools during the walkthrough beyond pre-existing dev-only warnings.
- [ ] `crash-<ISO>.log` from step 7 has been deleted (we don't ship a smoke artifact in support log dirs).
- [ ] Any injected debug-only `panic!("smoke test")` reverted.

When all green → version bump (5 sites) → tag `v0.9.9` → notarize → ship.

---

## If a step fails

1. **Capture evidence**: screenshot, console log, the relevant file path.
2. **Don't tag.** Roll the slice back if the failure is bounded, or hold the tag while a follow-up commit lands.
3. **Update `PICKUP.md`** with the failing step + repro.

The bug-fix slices in 0.9.9 are all single-concern (`git log --oneline a76f461..HEAD`), so a roll-back is `git revert <sha>` for that slice without affecting the others.
