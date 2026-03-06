import Image from "next/image";

/* ═══════════════════════════════════════════════════════
   AppScreenshot — rounded frame around an app screenshot.
   The app already has its own macOS title bar, so we just
   wrap with rounded corners, border, and shadow.
   ═══════════════════════════════════════════════════════ */

type AppScreenshotProps = {
  src: string;
  alt: string;
  width: number;
  height: number;
  priority?: boolean;
  className?: string;
};

export default function AppScreenshot({
  src,
  alt,
  width,
  height,
  priority = false,
  className = "",
}: AppScreenshotProps) {
  return (
    <div
      className={`overflow-hidden rounded-xl border border-border-glass shadow-2xl shadow-black/40 ${className}`}
    >
      <Image
        src={src}
        alt={alt}
        width={width}
        height={height}
        priority={priority}
        quality={90}
        sizes="(max-width: 768px) 100vw, (max-width: 1200px) 80vw, 1200px"
        className="block w-full"
      />
    </div>
  );
}
