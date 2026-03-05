/** Cadence waveform logo — 4 rounded bars, each with its own color
 *  Proportions measured from the 512×512 app icon:
 *  Bar widths: 49px each, gaps: 29px (ratio 1.69:1)
 *  Heights: 75%, 44%, 100%, 63% of tallest
 */

type Props = {
  size?: number;
  className?: string;
};

/* Individual bar colors (amber → coral → rose → indigo) */
const BAR_COLORS = ["#E8A93E", "#D85C74", "#C47AAC", "#6656B2"] as const;

export default function CadenceLogo({ size = 22, className = "" }: Props) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Bar 1 — 75% */}
      <rect x="2" y="5.6" width="3.5" height="12.8" rx="1.7" fill={BAR_COLORS[0]} />
      {/* Bar 2 — 44% (short) */}
      <rect x="7.5" y="8.3" width="3.5" height="7.5" rx="1.7" fill={BAR_COLORS[1]} />
      {/* Bar 3 — 100% (tallest) */}
      <rect x="13" y="3.5" width="3.5" height="17" rx="1.7" fill={BAR_COLORS[2]} />
      {/* Bar 4 — 63% */}
      <rect x="18.5" y="6.7" width="3.5" height="10.7" rx="1.7" fill={BAR_COLORS[3]} />
    </svg>
  );
}
