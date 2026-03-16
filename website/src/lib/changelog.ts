export type ChangelogEntry = {
  version: string;
  date: string; // ISO date string like "2025-03-01"
  title: string;
  highlights: string[];
  improvements?: string[];
  fixes?: string[];
};

export const changelog: ChangelogEntry[] = [
  {
    version: "0.8.4",
    date: "2026-03-16",
    title: "Security & UX Audit",
    highlights: [
      "Refresh tokens rotate on every use — stolen tokens are automatically invalidated",
      "Credentials moved to macOS Keychain for stronger protection",
      "Audio playback streams directly from disk instead of loading entire files into memory",
      "Email verification re-enabled for all new accounts",
    ],
    improvements: [
      "Account page shows clear error messages with retry when profile fails to load",
      "Command palette focus is properly trapped — no Tab escaping",
      "Country field replaced with dropdown selector",
      "Cloud backup downloads show confirmation before opening browser",
      "Screen reader support added to onboarding flow",
      "Font consistency fixed across all panels",
      "Light theme temporarily hidden until visual audit is complete",
    ],
  },
  {
    version: "0.8.3",
    date: "2026-03-12",
    title: "Security Hardening & Audio Fix",
    highlights: [
      "Audio playback fixed — track previews now work reliably on all macOS versions",
      "Architecture-specific downloads — Apple Silicon and Intel Macs get the right build automatically",
      "Full security audit completed with 36 items tracked and prioritized",
    ],
    improvements: [
      "JWT token verification hardened with proper error handling",
      "File consolidation now validates destination paths before writing",
      "23 silent error catches upgraded to surface real issues",
      "Website content security policy tightened",
      "Feedback panel shows clear timeout message instead of generic network errors",
    ],
  },
  {
    version: "0.8.2",
    date: "2026-03-11",
    title: "Reliability & Polish",
    highlights: [
      "Smoother 60fps waveform playhead powered by GPU-composited animations",
      "Sign-in success screen now shows your profile picture and name",
      "Health dashboard works on all macOS versions (improved compatibility)",
    ],
    improvements: [
      "Better error messages throughout the app — no more silent failures",
      "Feedback form now shows a clear message if the server is slow to respond",
      "Smarter download tracking — no more duplicate counts from page reloads",
      "General security and stability improvements",
    ],
  },
  {
    version: "0.8.1",
    date: "2026-03-11",
    title: "iCloud Backup Sync",
    highlights: [
      "iCloud Drive backup sync — your backups automatically sync across Macs",
      "One-tap toggle to enable iCloud backup in the Backups panel",
      "Migrate existing local backups to iCloud with a single click",
    ],
    improvements: [
      "Location badges show whether backups are local, iCloud, or synced to both",
      "Deleting a backup removes it from both local and iCloud storage",
    ],
  },
  {
    version: "0.7.3",
    date: "2026-03-10",
    title: "Update Checker, Tag Gaps & Polish",
    highlights: [
      "Automatic update detection — get notified when a new version drops",
      "Renamed 'Missing Tags' to 'Tag Gaps' for clarity",
      "Real rekordbox and Serato app logos throughout the interface",
    ],
    improvements: [
      "BackupsPanel brand polish with gradient title and light theme",
      "Library Sync and File Consolidator gated behind Max plan",
      "Settings now includes an Updates section with auto-check toggle",
      "Deck waveform viewer with premium styling",
    ],
    fixes: [
      "Fixed sidebar icons using colored emojis that looked inconsistent",
      "Fixed New Playlist / Smart Playlist font size too small",
    ],
  },
  {
    version: "0.7.1",
    date: "2025-03-01",
    title: "Bug Fixes & Performance",
    highlights: [
      "Faster library scanning for large collections (10,000+ tracks)",
      "Improved Serato crate detection on external drives",
    ],
    improvements: [
      "Better error messages when library files are locked",
      "Reduced memory usage during duplicate scanning",
    ],
    fixes: [
      "Fixed crash when rekordbox XML contains malformed unicode",
      "Fixed file consolidation not updating Serato paths on some setups",
    ],
  },
  {
    version: "0.7.0",
    date: "2025-02-15",
    title: "File Consolidation & Library Health",
    highlights: [
      "New file consolidation tool: move all tracks to one folder with automatic path updates",
      "Library health dashboard with overall score and actionable insights",
      "Batch metadata editor for fixing tags across hundreds of tracks at once",
    ],
    improvements: [
      "Redesigned duplicate finder with side-by-side comparison",
      "Added keyboard shortcuts for common actions",
    ],
    fixes: [
      "Fixed incorrect BPM display for certain rekordbox tracks",
      "Fixed missing artwork thumbnails in grid view",
    ],
  },
  {
    version: "0.6.3",
    date: "2025-01-20",
    title: "Duplicate Finder & Bug Fixes",
    highlights: [
      "Smart duplicate detection using audio fingerprinting + metadata matching",
      "Preview mode: see exactly what will change before applying",
    ],
    fixes: [
      "Fixed library not loading when rekordbox is open simultaneously",
      "Fixed export failing for playlists with special characters",
    ],
  },
  {
    version: "0.6.0",
    date: "2024-12-10",
    title: "Serato Support & Unified View",
    highlights: [
      "Full Serato library support: crates, sub-crates, and smart crates",
      "Unified library view: see rekordbox + Serato side by side",
      "Missing file recovery tool with smart path matching",
    ],
  },
  {
    version: "0.5.0",
    date: "2024-11-01",
    title: "Initial Beta Launch",
    highlights: [
      "rekordbox library browsing with playlist and folder navigation",
      "Basic health checks: missing files, incomplete metadata",
      "Account system with free tier access",
    ],
  },
];
