/**
 * Single source of truth for Cadence pricing data.
 * Consumed by:
 *  - /pricing page (website)
 *  - /api/pricing  (JSON endpoint for the desktop app)
 *
 * Update prices, features, or badges HERE — both surfaces update automatically.
 */

export interface PricingFeature {
  label: string;
  free: boolean;
  pro: boolean;
  max: boolean;
}

export interface PricingPlan {
  id: "free" | "pro" | "max";
  name: string;
  monthly: string;
  annual: string;
  period: { monthly: string; annual: string };
  savings: string | null;
  badge: string | null;
  devices: string;
  cta: { label: string; href: string };
  features: string[];
}

export interface PricingData {
  plans: PricingPlan[];
  comparisonFeatures: PricingFeature[];
  note: string;
}

export const pricingPlans: PricingPlan[] = [
  {
    id: "free",
    name: "Free",
    monthly: "$0",
    annual: "$0",
    period: { monthly: "", annual: "" },
    savings: null,
    badge: "Current beta",
    devices: "1 Mac",
    cta: { label: "Request Beta Access", href: "/signup" },
    features: [
      "Browse rekordbox & Serato libraries",
      "Edit & manage one library",
      "Health scan (view issues)",
      "Duplicate detection (view only)",
      "Playlist & crate viewer",
      "Camelot key colors",
      "Automatic backups with iCloud sync",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    monthly: "",
    annual: "",
    period: { monthly: "", annual: "" },
    savings: null,
    badge: "Most popular",
    devices: "1 active Mac",
    cta: { label: "Join Waitlist", href: "/waitlist" },
    features: [
      "Everything in Free",
      "Edit & manage both libraries",
      "Fix all health check issues",
      "Safe duplicate removal",
      "Cross-library sync",
      "Manual metadata editing",
    ],
  },
  {
    id: "max",
    name: "Max",
    monthly: "",
    annual: "",
    period: { monthly: "", annual: "" },
    savings: null,
    badge: null,
    devices: "2 active Macs",
    cta: { label: "Join Waitlist", href: "/waitlist" },
    features: [
      "Everything in Pro",
      "File consolidation",
      "Automated metadata lookup & cleanup",
      "AI-powered features",
      "Priority support",
    ],
  },
];

export const comparisonFeatures: PricingFeature[] = [
  { label: "Automatic backups & undo with iCloud sync", free: true,  pro: true,  max: true  },
  { label: "Browse rekordbox & Serato libraries",  free: true,  pro: true,  max: true  },
  { label: "Edit & manage one library",            free: true,  pro: true,  max: true  },
  { label: "Health scan",                          free: true,  pro: true,  max: true  },
  { label: "Duplicate detection",                  free: true,  pro: true,  max: true  },
  { label: "Playlist & crate viewer",              free: true,  pro: true,  max: true  },
  { label: "Camelot key colors",                   free: true,  pro: true,  max: true  },
  { label: "Edit & manage both libraries",         free: false, pro: true,  max: true  },
  { label: "Fix all health check issues",          free: false, pro: true,  max: true  },
  { label: "Safe duplicate removal",               free: false, pro: true,  max: true  },
  { label: "Cross-library sync",                   free: false, pro: true,  max: true  },
  { label: "Manual metadata editing",              free: false, pro: true,  max: true  },
  { label: "File consolidation",                   free: false, pro: false, max: true  },
  { label: "Automated metadata lookup & cleanup",  free: false, pro: false, max: true  },
  { label: "AI-powered features",                   free: false, pro: false, max: true  },
  { label: "Priority support",                     free: false, pro: false, max: true  },
];

export const pricingData: PricingData = {
  plans: pricingPlans,
  comparisonFeatures,
  note: "All features are unlocked during beta. Pro and Max plans will be available after beta. All plans include automatic backups with iCloud sync and undo for every action.",
};
