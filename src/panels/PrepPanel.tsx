import { useState, useEffect } from "react";
import { ActiveView } from "../AppShell";
import { useToast } from "../components/Toast";
import "./PrepPanel.css";

interface Props { activeView: ActiveView; onNavigate?: (v: ActiveView) => void; }

/* ── SVG icons for feature cards ── */

function KeyIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
      <path d="M10 3v14M6 7l4-4 4 4M6 13l4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}

function EnergyIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
      <path d="M3 14l3-4 3 2 4-6 4 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}

function SetlistIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
      <rect x="3" y="4" width="14" height="2.5" rx="1" stroke="currentColor" strokeWidth="1.4"/>
      <rect x="3" y="8.75" width="14" height="2.5" rx="1" stroke="currentColor" strokeWidth="1.4"/>
      <rect x="3" y="13.5" width="14" height="2.5" rx="1" stroke="currentColor" strokeWidth="1.4"/>
    </svg>
  );
}

function PrepIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
      <path d="M13 4v7l4 3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="13" cy="13" r="9" stroke="currentColor" strokeWidth="1.8"/>
      <path d="M19.5 19.5l2.5 2.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
    </svg>
  );
}

/* ── Feature data ── */

const FEATURES = [
  {
    icon: <KeyIcon />,
    iconClass: "pp-feature-icon--key",
    name: "Key Compatibility",
    desc: "Auto-detect harmonic matches and flag key clashes across your set.",
  },
  {
    icon: <EnergyIcon />,
    iconClass: "pp-feature-icon--energy",
    name: "Energy Arcs",
    desc: "Visualize and shape the energy flow of your set from open to close.",
  },
  {
    icon: <SetlistIcon />,
    iconClass: "pp-feature-icon--setlist",
    name: "Smart Setlists",
    desc: "Generate gig-ready playlists based on venue, genre, and time slot.",
  },
];

/* ── Plan check ── */

function getUserPlan(): string | null {
  try {
    const raw = localStorage.getItem("cadence_prefs");
    if (!raw) return null;
    const prefs = JSON.parse(raw);
    return prefs?.plan ?? null;
  } catch {
    return null;
  }
}

/* ── Component ── */

export default function PrepPanel({ activeView: _ }: Props) {
  const toast = useToast();
  const [isMax, setIsMax] = useState(false);

  useEffect(() => {
    setIsMax(getUserPlan() === "max");
  }, []);

  return (
    <div className="pp-root">

      <div className="pp-coming-soon">
        {/* Icon */}
        <div className="pp-icon">
          <PrepIcon />
        </div>

        {/* Title */}
        <div className="pp-title">AI-Powered Prep</div>

        {/* Subtitle */}
        <div className="pp-subtitle">
          Intelligent set building is on its way. AI Set Builder, AI Suggestions,
          and Gig Prep will help you craft seamless sets with harmonic awareness,
          energy shaping, and venue-matched playlists.
        </div>

        {/* Feature cards */}
        <div className="pp-features">
          {FEATURES.map((f) => (
            <div key={f.name} className="pp-feature-card">
              <div className={`pp-feature-icon ${f.iconClass}`}>{f.icon}</div>
              <div className="pp-feature-name">{f.name}</div>
              <div className="pp-feature-desc">{f.desc}</div>
            </div>
          ))}
        </div>

        {/* CTA */}
        <div className="pp-cta-area">
          {isMax ? (
            <button className="pp-cta" onClick={() => toast.success("You've been added to the waitlist!")}>
              Join Waitlist
            </button>
          ) : (
            <span className="pp-plan-note">Available on Max plan</span>
          )}
        </div>
      </div>
    </div>
  );
}
