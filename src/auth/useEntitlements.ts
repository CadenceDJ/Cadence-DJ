import { useState, useEffect, useCallback, useMemo } from "react";
import {
  getEntitlements,
  subscribeEntitlements,
  fetchEntitlements,
  hasFeature,
  canEditBothLibraries,
  isDeviceActive,
} from "./entitlements";
import type { Entitlements, Plan, FeatureFlags } from "./entitlements";

export interface UseEntitlementsReturn {
  entitlements: Readonly<Entitlements>;
  plan: Plan;
  features: FeatureFlags;
  /** Whether this device has an active seat (always true for free) */
  deviceActive: boolean;
  /** Refresh entitlements from server */
  refresh: () => Promise<void>;
  /** Check a specific feature flag */
  has: (key: keyof FeatureFlags) => boolean;
  /** Whether user can edit both libraries */
  canEditBoth: boolean;
  /** Whether user is on a paid plan */
  isPaid: boolean;
}

export function useEntitlements(): UseEntitlementsReturn {
  const [entitlements, setEntitlements] = useState<Entitlements>(getEntitlements);

  useEffect(() => {
    setEntitlements(getEntitlements());
    return subscribeEntitlements(setEntitlements);
  }, []);

  const refresh = useCallback(async () => {
    await fetchEntitlements();
  }, []);

  return useMemo(() => ({
    entitlements,
    plan: entitlements.plan,
    features: entitlements.features,
    deviceActive: isDeviceActive(),
    refresh,
    has: hasFeature,
    canEditBoth: canEditBothLibraries(),
    isPaid: entitlements.plan !== "free",
  }), [entitlements, refresh]);
}
