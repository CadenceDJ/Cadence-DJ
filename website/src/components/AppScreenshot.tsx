import Image from "next/image";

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
      className={`overflow-hidden rounded-xl border border-border-default shadow-[0_16px_48px_rgba(0,0,0,0.35)] ${className}`}
    >
      <Image
        src={src}
        alt={alt}
        width={width}
        height={height}
        quality={90}
        priority={priority}
        sizes="(max-width: 768px) 100vw, (max-width: 1200px) 80vw, 1200px"
        className="block w-full"
      />
    </div>
  );
}
