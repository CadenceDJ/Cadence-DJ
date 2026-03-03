# Cadence — Handoff Note
_Last updated: 2026-02-24_

## What Cadence Is
A macOS DJ library manager — replaces rekordbox. Built with Tauri (Rust) + React + FastAPI + SQLite.
User: Nadim. MacBook Pro, Apple Silicon.

## Current State
- App runs via `npm run desktop` from ~/Projects/Cadence
- Backend: FastAPI on port 8765
- 17,597 tracks imported, 1,920 lossless
- Onboarding flow: 4 steps (Welcome, Export Key Format, Appearance, Display Style)
- Main screen: sidebar + track list with dual key columns (Camelot + Musical)

## Reset Onboarding (for testing)
```bash
cd ~/Projects/Cadence && ./reset.sh
```

## Locked Decisions
- **UI style:** Pure Apple — clean, invisible, gets out of the way. Dark by default, follows macOS for Auto.
- **Tagline:** "Your music. Your library. Your rules."
- **Key display:** Always show both Camelot (coloured) + Musical notation columns in app
- **Export format:** Separate from display — controls what goes to USB/rekordbox XML
- **Colour palette:** Soft, distinct from Serato. No harsh red. Keys are the only real colour in the UI.
- **Onboarding:** Full two-panel split. Left = rich dark gradient that changes per step. Right = step form.
- **Theme switching:** Live — clicking light/dark/auto instantly applies to the whole app
- **Display Style:** Live preview in left panel showing row height changing as you pick Compact/Comfortable/Spacious

## Active Issues To Fix
1. **Window dragging** — still too small a grab area. Should be full toolbar from top edge of window.
2. **Logo** — needs proper design. SVG concepts shown were too basic. Need something more crafted.
3. App performance on USB export and analysis engine not yet built.

## Logo Brief
- Name: Cadence
- Tagline: Your music. Your library. Your rules.
- Style: Minimalist, premium, Apple-adjacent. Not generic. Not music-app cliché.
- Concepts explored: Waveform C, Metronome Dot, Stacked Bars, Double Caret, Camelot C
- All rejected — too basic. Need more craft and character.
- Direction to explore: something that feels like it belongs next to Logic Pro and Final Cut in the dock.

## Key Files
- `/Users/nadim/Projects/Cadence/src/App.tsx` — main app
- `/Users/nadim/Projects/Cadence/src/App.css` — all main styles
- `/Users/nadim/Projects/Cadence/src/Onboarding.tsx` — onboarding component
- `/Users/nadim/Projects/Cadence/src/Onboarding.css` — onboarding styles
- `/Users/nadim/Projects/Cadence/src/camelot.ts` — key colours + Camelot conversion
- `/Users/nadim/Projects/Cadence/src-tauri/src/lib.rs` — Rust/Tauri window + vibrancy
- `/Users/nadim/Projects/Cadence/src-tauri/tauri.conf.json` — window config
- `/Users/nadim/Projects/Cadence/backend/main.py` — FastAPI backend

## Next Up (in order)
1. Fix window dragging properly
2. Logo design — better quality SVG or move to a proper icon
3. Analysis engine — turn grey quality dots to green (audio analysis via Essentia or similar)
4. File consolidation engine — move files to organised folder structure with confirmation UI
5. Pioneer USB export — write rekordbox XML + database
6. Settings panel — so prefs are accessible after onboarding

## Camelot Colour Palette (soft, not Serato)
```
1:  #c084fc  // soft purple
2:  #818cf8  // indigo
3:  #38bdf8  // sky blue
4:  #34d399  // mint green
5:  #4ade80  // green
6:  #a3e635  // lime
7:  #facc15  // yellow
8:  #fb923c  // orange
9:  #f472b6  // pink
10: #e879f9  // fuchsia
11: #a78bfa  // violet
12: #60a5fa  // blue
```

## Row Heights by Density
- Compact: 28px
- Comfortable: 36px  
- Spacious: 48px
