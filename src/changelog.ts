/** Changelog entries — newest first. Shown in-app and on the download page. */
export interface ChangelogEntry {
  version: string;
  date: string;
  highlights: string[];
}

export const changelog: ChangelogEntry[] = [
  {
    version: "0.9.3",
    date: "2026-03-31",
    highlights: [
      "Waveform v3 — vertically separated frequency bands with 10,000+ point resolution",
      "Drum hits and transients now visible as sharp spikes in the waveform",
      "Hot cue buttons below the waveform — click to jump to any cue point",
      "Waveform overview strip uses real energy data with frequency-based coloring",
      "Smarter waveform caching — old analysis auto-refreshes to the new format",
      "Toast notifications pause when you hover over them",
      "Stronger batch delete confirmation — file preview and typed safety for large batches",
      "File conflict resolution now shows the full destination path",
      "Improved error feedback across Stores, Export, and Beatport panels",
      "USB export validates the target drive before starting",
    ],
  },
  {
    version: "0.9.2",
    date: "2026-03-30",
    highlights: [
      "Track Analysis — BPM detection, key detection, energy analysis, and smart cue generation",
      "AI Set Builder — generate DJ sets with harmonic mixing and energy flow control",
      "Practice Mode — two-track comparison with transition compatibility scoring",
      "Community — profiles, set sharing, follows, and discover feed",
      "Library Insights dashboard with collection stats and trends",
      "USB Export for CDJs with folder structure options",
      "Track Notes, Gig History, and Star Ratings",
      "Harmonic mixing helper and BPM range filter",
      "Track Color Tags and inline cell editing",
      "Playlist tree with drag-to-playlist and source headers",
      "Track artwork display and global search in Commander",
      "Keyboard shortcut overlay and Quick Preview on hover",
    ],
  },
  {
    version: "0.9.0",
    date: "2026-03-30",
    highlights: [
      "Professional multi-band waveform display — frequency-colored rendering",
      "Waveform overview strip shows full track at a glance when zoomed in",
      "Sync Conflicts now write to both rekordbox and Serato databases",
      "Missing Files undo — revert any relocate operation with one click",
      "Missing Tags undo — revert enriched metadata back to original values",
      "Replace low-quality files with better versions while keeping all library references",
      "Configurable search locations for finding missing files on disk",
      "Fuzzy search in the Command Palette with keyboard shortcut hints",
      "Feedback submissions now work reliably",
      "Improved error messages throughout — clear notifications instead of silent failures",
      "Universal build — runs on Intel and Apple Silicon Macs, macOS 10.15 and later",
    ],
  },
  {
    version: "0.8.3",
    date: "2026-03-12",
    highlights: [
      "Audio playback now works reliably on all macOS versions",
      "Full 10-point security and code quality audit — 36 items identified and tracked",
      "Deep link authentication hardened against CSRF replay attacks",
      "Admin API rate limiting added across all management endpoints",
      "JWT security hardened — proper error handling replaces unsafe defaults",
      "Path validation added to file consolidation for safer operations",
      "Silent error handling upgraded across 23 locations — no more hidden failures",
      "Website CSP tightened — removed unsafe-eval",
      "Feedback panel now shows clear timeout message instead of generic errors",
      "Architecture-specific builds — Apple Silicon and Intel downloads detected automatically",
    ],
  },
  {
    version: "0.8.2",
    date: "2026-03-11",
    highlights: [
      "Beta users now get full access to all features — no restrictions",
      "Redesigned onboarding sign-in with Apple glass card aesthetic",
      "Profile picture now displays in onboarding and account screens",
      "Verified badge redesigned as avatar overlay checkmark",
      "Fixed plan display — beta users see 'Beta' instead of 'Free'",
      "All Libraries option now unlocked for beta users",
      "Account name edits now sync properly to your web profile",
      "Improved 'You're All Set' screen centering and alignment",
      "Onboarding pricing hidden during beta — replaced with clean sign-in",
    ],
  },
  {
    version: "0.7.8",
    date: "2026-03-11",
    highlights: [
      "Security hardening: secrets are now enforced at compile time and never ship in binaries",
      "Narrowed file access scope to only music and library directories",
      "Tightened network security policy to block unauthorized external requests",
      "Improved keyboard accessibility with visible focus indicators on all inputs",
      "Better light theme contrast for text readability (WCAG AA compliance)",
      "Fixed potential memory leak during sidebar resizing",
      "Fixed account panel data loading to prevent unnecessary network calls",
      "Safer backup system: symlink protection, depth limits, and file size guards",
      "Improved timestamp parsing and error handling throughout the app",
    ],
  },
  {
    version: "0.7.7",
    date: "2026-03-11",
    highlights: [
      "App is now code-signed and notarized by Apple — no more Gatekeeper warnings",
      "Security audit fixes: compile-time secret enforcement, narrowed asset scope",
      "Tightened content security policy for images and media",
      "Cloud upload size capped at 500 MB to prevent crashes",
      "Improved filename conflict handling during file consolidation",
    ],
  },
  {
    version: "0.7.6",
    date: "2026-03-11",
    highlights: [
      "New waveform engine with higher quality analysis (4096 FFT, RMS energy)",
      "Waveform zoom: scroll to zoom in/out on the beatgrid (1x–32x)",
      "Audio playback improvements with asset protocol and data URL fallback",
      "Source code and debug symbols stripped from production builds",
      "Console logs guarded behind development mode",
    ],
  },
  {
    version: "0.7.5",
    date: "2026-03-10",
    highlights: [
      "Deck player with mirrored waveform visualization",
      "File consolidation: preview and execute with path updates",
      "Batch metadata editor for genres, artists, and titles",
      "Cloud backup support with automatic compression",
    ],
  },
];
