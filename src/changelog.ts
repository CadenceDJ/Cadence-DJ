/** Changelog entries — newest first. Shown in-app and on the download page. */
export interface ChangelogEntry {
  version: string;
  date: string;
  highlights: string[];
}

export const changelog: ChangelogEntry[] = [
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
