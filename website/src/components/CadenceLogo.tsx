/** Cadence waveform logomark — renders the canonical SVG from /brand/ */

type Props = {
  size?: number;
  className?: string;
};

export default function CadenceLogo({ size = 22, className = "" }: Props) {
  return (
    <img
      src="/brand/cadence-logomark.svg"
      alt=""
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
    />
  );
}
