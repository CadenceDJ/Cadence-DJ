# Cadence 0.9.4 Beta — Tester Guide

## What is Cadence?
Cadence is a library management tool for DJs who use rekordbox and/or Serato. It helps you find and fix problems in your library, keep your metadata clean, sync between platforms, and prepare for gigs.

## Getting Started

1. **Launch Cadence** — you'll see a splash screen, then the app loads your library automatically
2. **Your tracks load instantly** — Cadence reads your rekordbox and/or Serato databases
3. **Press Cmd+K anytime** to search for any feature, track, or command

## What to Try

### Library Health (the core feature)
- Click **Library Health** in the sidebar
- Click **Analyze Library** to scan for issues
- Review the 6 health categories in repair order:
  1. Missing Files — tracks whose audio files can't be found
  2. Sync Conflicts — where rekordbox and Serato disagree
  3. Missing Tags — incomplete metadata (BPM, key, genre)
  4. Duplicates — multiple copies of the same track
  5. Low Quality — below your bitrate threshold
  6. Stale Tracks — zero software plays after 30+ days
- Fix issues directly in each view — sidebar counts update in real time

### Browsing Your Library
- **All Tracks** — your full library with 35+ sortable columns
- **Recently Added** — newest additions
- **Double-click a track** to load it in the deck with waveform
- **Right-click a track** for context menu (enrich, track info, add to playlist)

### Sync Between Platforms
- Click **Library Sync** in the sidebar
- Choose direction (Both Ways, Serato→rekordbox, or rekordbox→Serato)
- Preview what will change before syncing
- A backup is created automatically before every sync

### Set Builder
- Click **Set Builder** in the sidebar
- Choose set length, energy arc, and optional genre lock
- Click **Build Set** — Cadence generates a DJ set with harmonic mixing
- Drag to reorder, click × to remove tracks
- Save as playlist or export directly to USB

### Backups
- Click **Backups** — see all automatic backups
- Click **Create Backup Now** anytime
- Restore any previous backup if something goes wrong

## Features Labeled "Early Preview"
These features are functional but will grow in future updates:
- **Practice Mode** — compare two tracks for mix compatibility
- **Set Builder** — generates sets but doesn't yet support seed tracks or AI prompts

## Keyboard Shortcuts
- **Cmd+K** — search anything
- **Cmd+L** — jump to All Tracks
- **Cmd+Shift+H** — jump to Health
- **Cmd+1/2/3** — switch library source (All/rekordbox/Serato)
- Hold **Cmd for 1.5s** — see all shortcuts

## Reporting Issues
- Click **Feedback** in the sidebar
- Choose a category (Bug Report, Feature Request, Design Feedback, Other)
- Attach a screenshot if helpful
- Or press **Cmd+Shift+F** for quick bug report
