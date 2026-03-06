/** Central site configuration — edit content here, not scattered across pages */

export const siteConfig = {
  name: "Cadence",
  tagline: "Your DJ library, perfected.",
  description:
    "The DJ library manager that actually understands how you work. Organize, enrich, and sync — across every platform.",
  url: "https://cadencedj.com",
  ogImage: "/og-default.png",
  creator: "Cadence",
  keywords: [
    "DJ library management",
    "Rekordbox library cleaner",
    "Serato crate organizer",
    "DJ duplicate finder",
    "DJ file consolidation",
    "Camelot key colors",
    "DJ metadata cleanup",
    "macOS DJ app",
  ],
  links: {
    waitlist: "/waitlist",
    product: "/product",
    howItWorks: "/how-it-works",
    pricing: "/pricing",
    blog: "/guides",
    privacy: "/privacy",
    terms: "/terms",
    support: "/support",
    status: "/status",
  },
  colors: {
    rb: "#ff9f0a",
    sr: "#0a84ff",
    gradientStart: "#ff6b35",
    gradientMid: "#c850b4",
    gradientEnd: "#783cdc",
  },
} as const;

/** Feature list used on Home + Product pages */
export const features = [
  {
    slug: "unified-view",
    icon: "layers",
    title: "Unified Library View",
    tagline: "Rekordbox + Serato in one window.",
    description:
      "Switch between your Rekordbox and Serato libraries instantly. See playlists, crates, track counts, and metadata side by side without juggling apps.",
  },
  {
    slug: "duplicates",
    icon: "copy",
    title: "Safe Duplicate Finder",
    tagline: "Find doubles. Review first. Undo always.",
    description:
      "Cadence scans for duplicate tracks across your library, groups them into review buckets, and lets you preview before any action. Backups are automatic. Nothing is deleted without your explicit confirmation.",
  },
  {
    slug: "consolidation",
    icon: "folder-sync",
    title: "File Consolidation",
    tagline: "One folder. Zero broken links.",
    description:
      "Preview which files would move, then execute when ready. Cadence updates all paths in Rekordbox and Serato so your DJ apps never lose track of a file.",
  },
  {
    slug: "health",
    icon: "heart-pulse",
    title: "Library Health Checks",
    tagline: "Missing files. Bad tags. Low quality. Found.",
    description:
      "Run health scans to surface missing files, incomplete metadata, low-quality audio, and orphaned entries. Fix issues one by one or in bulk — always with preview and undo.",
  },
  {
    slug: "metadata",
    icon: "tag",
    title: "Metadata & Key Colors",
    tagline: "Camelot colors that actually match.",
    description:
      "Clean up genres, artists, and tags. See musical keys in Camelot, Open Key, or both — with color-coded indicators that match the Camelot wheel for instant harmonic mixing reference.",
  },
  {
    slug: "playlists",
    icon: "list-music",
    title: "Playlists & Crates",
    tagline: "Navigate your sets with clarity.",
    description:
      "Browse Rekordbox playlists and Serato crates in a clean tree view. See track counts, spot empty or bloated playlists, and keep your collection organized.",
  },
] as const;

/** How It Works steps */
export const howItWorksSteps = [
  {
    step: 1,
    title: "Connect Your Libraries",
    description:
      "Point Cadence at your Rekordbox and Serato library files. It reads them directly — no import, no sync, no cloud.",
  },
  {
    step: 2,
    title: "Analyze & Scan",
    description:
      "Cadence scans for duplicates, missing files, metadata issues, and audio quality problems. Everything is read-only until you say otherwise.",
  },
  {
    step: 3,
    title: "Review & Decide",
    description:
      "Browse results in a clean interface. Preview every change before it happens. Nothing is modified without your explicit confirmation.",
  },
  {
    step: 4,
    title: "Apply Safely",
    description:
      "When you're ready, apply changes with automatic backups. Every mutation can be undone. Files go to Trash, never permanently deleted.",
  },
  {
    step: 5,
    title: "Keep It Clean",
    description:
      "Run health checks periodically. Cadence helps you maintain a pristine library as your collection grows.",
  },
] as const;

/** FAQ items */
export const faqs = [
  {
    q: "Does Cadence modify my Rekordbox or Serato library directly?",
    a: "Cadence reads your library databases to display and analyze your collection. Any modifications (like removing duplicates) are done safely with automatic backups, and files are sent to Trash — never permanently deleted.",
  },
  {
    q: "Do I need both Rekordbox and Serato?",
    a: "No. Cadence works with either library individually, or both. If you only use Rekordbox or only Serato, it works great for single-library management too.",
  },
  {
    q: "Is Cadence free?",
    a: "Cadence will offer a free tier for core library browsing and health checks. Advanced features like bulk duplicate cleanup and file consolidation may be part of a paid plan. Early access pricing is coming soon.",
  },
  {
    q: "What makes Cadence different from other DJ tools?",
    a: "Most library tools treat your collection like a spreadsheet — Cadence treats it like a patient. It's a native macOS app built safety-first: every destructive action requires confirmation, includes automatic backups, and can be undone. No cloud syncing, no format conversion rabbit holes — just a clean, focused toolkit for keeping your library healthy.",
  },
  {
    q: "Does Cadence work on Windows?",
    a: "Cadence is currently macOS-only. Windows support may come in the future based on demand.",
  },
  {
    q: "Will Cadence mess up my cue points or beat grids?",
    a: "No. Cadence focuses on file-level operations (duplicates, paths, metadata) and library health. It does not modify cue points, beat grids, or loop data.",
  },
] as const;
