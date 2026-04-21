/**
 * ActivityRunningBanner — thin trust banner shown above inline stage-lock UIs
 * to communicate that a long-running task is tracked in Activity and the user
 * may safely navigate away without cancelling it.
 */
import "./ActivityRunningBanner.css";

interface ActivityRunningBannerProps {
  label?: string;
  onOpenActivity?: () => void;
}

export function ActivityRunningBanner({
  label = "Running in Activity. You can keep working — this task will finish on its own.",
  onOpenActivity,
}: ActivityRunningBannerProps) {
  return (
    <div className="activity-running-banner" role="status" aria-live="polite">
      <span className="activity-running-banner-dot" aria-hidden="true" />
      <span className="activity-running-banner-text">{label}</span>
      {onOpenActivity && (
        <button
          type="button"
          className="activity-running-banner-link"
          onClick={onOpenActivity}
        >
          View
        </button>
      )}
    </div>
  );
}
