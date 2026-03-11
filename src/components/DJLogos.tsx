import rekordboxLogo from "../assets/logos/rekordbox.png";
import seratoLogo from "../assets/logos/serato.png";

interface LogoProps {
  size?: number;
  className?: string;
  glow?: boolean;
  glowColor?: string;
}

export function RekordboxLogo({ size = 28, className, glow, glowColor = "rgba(232,169,62,0.3)" }: LogoProps) {
  return (
    <div
      className={className}
      style={{
        width: size, height: size, borderRadius: size * 0.24, overflow: "hidden",
        display: "flex", alignItems: "center", justifyContent: "center",
        background: "linear-gradient(135deg, #1a1520, #0f0d14)",
        boxShadow: glow ? `0 0 16px ${glowColor}` : undefined,
        flexShrink: 0,
      }}
    >
      <img
        src={rekordboxLogo}
        alt="rekordbox"
        width={size * 0.72}
        height={size * 0.72}
        style={{ objectFit: "contain" }}
        draggable={false}
      />
    </div>
  );
}

export function SeratoLogo({ size = 28, className, glow, glowColor = "rgba(0,212,255,0.3)" }: LogoProps) {
  return (
    <div
      className={className}
      style={{
        width: size, height: size, borderRadius: size * 0.24, overflow: "hidden",
        display: "flex", alignItems: "center", justifyContent: "center",
        background: "linear-gradient(135deg, #0a1520, #0d0f14)",
        boxShadow: glow ? `0 0 16px ${glowColor}` : undefined,
        flexShrink: 0,
      }}
    >
      <img
        src={seratoLogo}
        alt="Serato"
        width={size * 0.72}
        height={size * 0.72}
        style={{ objectFit: "contain" }}
        draggable={false}
      />
    </div>
  );
}
