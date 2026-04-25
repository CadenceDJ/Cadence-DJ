/**
 * LibraryEmptyState — Library Slice 2.
 *
 * Premium-pass replacement for the three bare-text empty states that
 * previously rendered as a single line of dim 13px on .lp-empty-state.
 * Each variant ships icon + title + desc + optional CTA, matching the
 * icon+title+desc hero shape used by .bp-empty / .ip-empty / .hp-drill-empty-*.
 *
 * Variants are mutually exclusive at the call site; this component
 * does not own selection logic — the host renders exactly one variant
 * per render based on its existing conditional shape.
 */
import "./LibraryEmptyState.css";

export type LibraryEmptyVariant =
  | "empty-playlist"
  | "no-search-match"
  | "failed-load"
  | "no-tracks";

interface LibraryEmptyStateProps {
  variant: LibraryEmptyVariant;
  /** Required for `no-search-match` — quoted in the description so the
   *  copy reads contextual to what the user searched. Empty string is
   *  tolerated and just elides the quoted phrase. */
  searchTerm?: string;
  /** Required for `failed-load` — wires the Retry CTA. */
  onRetry?: () => void;
}

interface VariantContent {
  icon: React.ReactNode;
  title: string;
  desc: React.ReactNode;
}

function PlaylistIcon() {
  return (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.35-4.35" />
    </svg>
  );
}

function ErrorIcon() {
  return (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  );
}

function LibraryIcon() {
  return (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </svg>
  );
}

export default function LibraryEmptyState({
  variant,
  searchTerm,
  onRetry,
}: LibraryEmptyStateProps) {
  let content: VariantContent;
  switch (variant) {
    case "empty-playlist":
      content = {
        icon: <PlaylistIcon />,
        title: "This playlist is empty",
        desc: "Drag tracks here from the library, or right-click tracks to add them.",
      };
      break;
    case "no-search-match":
      content = {
        icon: <SearchIcon />,
        title: "No tracks match your search",
        desc: searchTerm
          ? <>We searched titles, artists, and file paths for <strong>“{searchTerm}”</strong>. Clear the search or try different keywords.</>
          : "Clear the search or try different keywords.",
      };
      break;
    case "failed-load":
      content = {
        icon: <ErrorIcon />,
        title: "Couldn't load your library",
        desc: "Reading the library data failed. Try again, or check your library path in Settings if it keeps happening.",
      };
      break;
    case "no-tracks":
      content = {
        icon: <LibraryIcon />,
        title: "No tracks yet",
        desc: "Configure your rekordbox or Serato library path in Settings to see your tracks here.",
      };
      break;
  }

  return (
    <div
      className={`lp-empty lp-empty--${variant}`}
      role={variant === "failed-load" ? "alert" : "status"}
    >
      <div className="lp-empty-icon" aria-hidden="true">{content.icon}</div>
      <div className="lp-empty-title">{content.title}</div>
      <div className="lp-empty-desc">{content.desc}</div>
      {variant === "failed-load" && onRetry && (
        <button
          type="button"
          className="lp-empty-retry-btn"
          onClick={onRetry}
        >
          Retry
        </button>
      )}
    </div>
  );
}
