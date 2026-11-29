import Image from "next/image";
import { brandAsset, type LogoTheme, type LogoVariant } from "./brand-assets";

export function OneLedgerLogo({
  variant = "horizontal",
  theme = "olive-lime",
  height = 24,
  className,
  decorative = false,
}: {
  variant?: LogoVariant;
  /** olive-lime on light surfaces, reverse on dark; black/white for one colour. */
  theme?: LogoTheme;
  /** Rendered height in pixels; width follows the artwork's aspect ratio. */
  height?: number;
  className?: string;
  /** Set when adjacent text or a labelled parent already says "OneLedger". */
  decorative?: boolean;
}) {
  const asset = brandAsset(variant, theme);
  return (
    <Image
      src={asset.src}
      alt={decorative ? "" : "OneLedger"}
      aria-hidden={decorative || undefined}
      height={height}
      width={Math.round((height * asset.width) / asset.height)}
      className={className}
      // A trusted checked-in SVG, served as is (no image optimiser, so
      // `dangerouslyAllowSVG` stays off).
      unoptimized
      priority
    />
  );
}
