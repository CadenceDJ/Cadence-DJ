/**
 * CamelotWheel — Interactive harmonic mixing wheel.
 *
 * 24 segments (12 minor = inner ring A, 12 major = outer ring B).
 * Click a segment to filter the library to compatible keys.
 * Click the same segment again (or center) to clear the filter.
 * Active deck key is highlighted with a glow.
 */
import { useCallback } from "react";
import { camelotColor, toCamelot, getCompatibleKeys } from "../camelot";
import "./CamelotWheel.css";

const POSITIONS = Array.from({ length: 12 }, (_, i) => i + 1);

interface CamelotWheelProps {
  /** Currently active key filter (Camelot format like "8A"), or null */
  activeFilter: string | null;
  /** Key of the track currently in the deck (Camelot format), or null */
  deckKey?: string | null;
  /** Called when user clicks a segment */
  onFilter: (camelotKey: string | null) => void;
}

export default function CamelotWheel({ activeFilter, deckKey, onFilter }: CamelotWheelProps) {
  const compatSet = activeFilter ? getCompatibleKeys(activeFilter) : new Set<string>();
  const deckCam = deckKey ? toCamelot(deckKey) : null;

  const handleClick = useCallback((key: string) => {
    onFilter(activeFilter === key ? null : key);
  }, [activeFilter, onFilter]);

  const cx = 120, cy = 120;
  const rOuter = 110, rMid = 72, rInner = 34;

  return (
    <div className="cw-wrap">
      <svg width="240" height="240" viewBox="0 0 240 240" className="cw-svg">
        {POSITIONS.map((num, i) => {
          const angle = (i * 30 - 90) * (Math.PI / 180);
          const nextAngle = ((i + 1) * 30 - 90) * (Math.PI / 180);
          const bKey = `${num}B`;
          const aKey = `${num}A`;

          const rings = [
            { key: bKey, r1: rOuter, r2: rMid + 1 },
            { key: aKey, r1: rMid, r2: rInner },
          ];

          return rings.map(ring => {
            const isActive = activeFilter === ring.key;
            const isCompat = compatSet.has(ring.key);
            const isDeck = deckCam === ring.key;
            const color = camelotColor(ring.key);

            const x1 = cx + ring.r1 * Math.cos(angle);
            const y1 = cy + ring.r1 * Math.sin(angle);
            const x2 = cx + ring.r1 * Math.cos(nextAngle);
            const y2 = cy + ring.r1 * Math.sin(nextAngle);
            const x3 = cx + ring.r2 * Math.cos(nextAngle);
            const y3 = cy + ring.r2 * Math.sin(nextAngle);
            const x4 = cx + ring.r2 * Math.cos(angle);
            const y4 = cy + ring.r2 * Math.sin(angle);
            const d = `M${x1},${y1} A${ring.r1},${ring.r1} 0 0,1 ${x2},${y2} L${x3},${y3} A${ring.r2},${ring.r2} 0 0,0 ${x4},${y4} Z`;

            let opacity = 0.2;
            let strokeColor = "none";
            let strokeWidth = 0;
            if (isActive) { opacity = 1; strokeColor = "#fff"; strokeWidth = 2; }
            else if (isCompat) { opacity = 0.55; }
            else if (activeFilter) { opacity = 0.08; }
            if (isDeck && !isActive) { strokeColor = "#fff"; strokeWidth = 1.5; opacity = Math.max(opacity, 0.7); }

            // Label
            const midAngle = (angle + nextAngle) / 2;
            const labelR = ring.r1 === rOuter ? (rOuter + rMid) / 2 + 1 : (rMid + rInner) / 2;
            const lx = cx + labelR * Math.cos(midAngle);
            const ly = cy + labelR * Math.sin(midAngle);

            return (
              <g key={ring.key} className="cw-segment" onClick={() => handleClick(ring.key)}>
                <path d={d} fill={color} opacity={opacity} stroke={strokeColor} strokeWidth={strokeWidth}
                  className="cw-path" />
                <text x={lx} y={ly} textAnchor="middle" dominantBaseline="central"
                  className="cw-label"
                  fill={isActive || isDeck ? "#fff" : activeFilter && !isCompat ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.55)"}
                  fontSize={ring.r1 === rOuter ? 9 : 8}
                  fontWeight={isActive || isDeck ? 700 : 500}
                >
                  {ring.key}
                </text>
              </g>
            );
          });
        })}

        {/* Center — click to clear */}
        <circle cx={cx} cy={cy} r={rInner - 1} fill="rgba(10,10,20,0.8)" className="cw-center"
          onClick={() => onFilter(null)} />
        <text x={cx} y={cy - 4} textAnchor="middle" dominantBaseline="central"
          fill={activeFilter ? "#fff" : "rgba(255,255,255,0.3)"} fontSize={9} fontWeight={600}
          className="cw-center-text" onClick={() => onFilter(null)}>
          {activeFilter ? "CLEAR" : "KEY"}
        </text>
        {activeFilter && (
          <text x={cx} y={cy + 9} textAnchor="middle" dominantBaseline="central"
            fill="rgba(255,255,255,0.4)" fontSize={7} onClick={() => onFilter(null)}>
            {activeFilter}
          </text>
        )}
      </svg>
    </div>
  );
}
