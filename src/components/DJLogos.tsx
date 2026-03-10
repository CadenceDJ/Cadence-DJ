import rekordboxLogo from "../assets/logos/rekordbox.png";
import seratoLogo from "../assets/logos/serato.png";

interface LogoProps {
  size?: number;
  className?: string;
}

export function RekordboxLogo({ size = 28, className }: LogoProps) {
  return (
    <img
      src={rekordboxLogo}
      alt="rekordbox"
      width={size}
      height={size}
      className={className}
      style={{ borderRadius: size * 0.22, objectFit: "cover" }}
      draggable={false}
    />
  );
}

export function SeratoLogo({ size = 28, className }: LogoProps) {
  return (
    <img
      src={seratoLogo}
      alt="Serato"
      width={size}
      height={size}
      className={className}
      style={{ borderRadius: size * 0.22, objectFit: "cover" }}
      draggable={false}
    />
  );
}
