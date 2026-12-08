import Image from "next/image";

export const LOGO_URL = "https://eldorado-s3.s3.eu-north-1.amazonaws.com/LOGO-png.png";

// The source PNG is 1379×1297.
const RATIO = 1379 / 1297;

/** The ES Payment logo, resized and served as WebP/AVIF by next/image. `size` is the height in px. */
export function Logo({ size, alt = "Logo", className = "", priority = false }: { size: number; alt?: string; className?: string; priority?: boolean }) {
  return <Image src={LOGO_URL} alt={alt} width={Math.round(size * RATIO)} height={size} className={className} priority={priority} />;
}
