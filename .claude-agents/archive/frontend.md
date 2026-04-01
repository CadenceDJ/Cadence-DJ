# Frontend Agent — F5: Default scan roots for Missing Files

## Status: COMPLETE

## Task
When `scanSearchRoots` is empty/unconfigured, provide sensible macOS defaults so "scan for file" has a starting point instead of always returning "Not found."

## What Changed

### HealthPanel.tsx — `handleScanForFile` (~line 906)
- **Before**: Empty `scanSearchRoots` array passed directly to backend → backend searched nowhere → always "Not found"
- **After**: When prefs array is empty, infers home directory from the track's own file path (e.g. `/Users/dj/Music/track.mp3` → `/Users/dj`), then defaults to `~/Music`, `~/Downloads`, and `/Volumes`. Falls back to `/Users` + `/Volumes` if path structure is unexpected.
- No backend changes needed — uses existing `scan_for_file` command
- User-configured roots in Settings still take full precedence

## Files Changed
1. `src/panels/HealthPanel.tsx` — default scan roots logic (8 lines changed)

## Verification
- `npx tsc --noEmit` — clean (0 errors)
- `npx vite build` — clean (built in 922ms)

## What Remains
- Runtime validation: confirm scan finds relocated files with default roots
- Settings panel still allows explicit root configuration (no change needed)
