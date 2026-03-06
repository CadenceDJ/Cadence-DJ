/**
 * UpgradeGate — wraps feature UI to show an upgrade prompt when locked.
 *
 * Usage:
 *   <UpgradeGate feature="duplicateRemoval" plan="pro">
 *     <button onClick={removeDuplicates}>Remove Duplicates</button>
 *   </UpgradeGate>
 */
import { openUrl } from "@tauri-apps/plugin-opener";
import { CADENCE_DOMAIN } from "../config.ts";
import type { FeatureFlags, Plan } from "../auth/entitlements";
import { useEntitlements } from "../auth/useEntitlements";
import "./UpgradeGate.css";

interface UpgradeGateProps {
  /** The feature key to check */
  feature: keyof FeatureFlags;
  /** Minimum plan required (shown in the prompt) */
  plan?: Plan;
  /** Children to render when the feature is available */
  children: React.ReactNode;
  /** Render as inline (wraps the action) vs block (overlays a section) */
  mode?: "inline" | "overlay";
}

const PLAN_LABELS: Record<Plan, string> = {
  free: "Free",
  pro: "Pro",
  max: "Max",
  friends_family: "Friends & Family",
};

export default function UpgradeGate({
  feature,
  plan = "pro",
  children,
  mode = "inline",
}: UpgradeGateProps) {
  const { has } = useEntitlements();
  const unlocked = has(feature);

  if (unlocked) return <>{children}</>;

  if (mode === "overlay") {
    return (
      <div className="upgrade-gate-overlay">
        <div className="upgrade-gate-content">{children}</div>
        <div className="upgrade-gate-barrier">
          <div className="upgrade-gate-prompt">
            <span className="upgrade-gate-lock">&#x1F512;</span>
            <span className="upgrade-gate-label">
              Upgrade to <strong>{PLAN_LABELS[plan]}</strong> to unlock this feature
            </span>
            <button
              className="upgrade-gate-btn"
              onClick={() => openUrl(`${CADENCE_DOMAIN}/pricing`)}
            >
              View Plans
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Inline mode — disabled button with tooltip
  return (
    <div className="upgrade-gate-inline" title={`Requires ${PLAN_LABELS[plan]} plan`}>
      <div className="upgrade-gate-disabled">{children}</div>
      <button
        className="upgrade-gate-badge"
        onClick={() => openUrl(`${CADENCE_DOMAIN}/pricing`)}
      >
        {PLAN_LABELS[plan]}
      </button>
    </div>
  );
}
