import Image from "next/image";
import { FOLD_ASSETS, type FoldPose } from "../../lib/brand/fold";
import { isBrandMotionEnabled, isFoldEnabled } from "../../lib/brand/flags";

/**
 * One Fold still. Always decorative: the words beside it carry the message, so
 * it has empty alt text, and if the file never arrives nothing is lost. Its
 * box is reserved by width/height, so loading cannot move the page.
 */
export function FoldFigure({
  pose,
  height,
  enter = false,
  eager = false,
  className = "",
}: {
  pose: FoldPose;
  /** CSS pixels. */
  height: number;
  /** A short one-shot entrance of the whole still. Reduced motion skips it. */
  enter?: boolean;
  /** Load at once: for a figure that is the first thing on the screen. */
  eager?: boolean;
  className?: string;
}) {
  if (!isFoldEnabled()) return null;
  const asset = FOLD_ASSETS[pose];
  return (
    <Image
      src={asset.src}
      alt=""
      loading={eager ? "eager" : undefined}
      aria-hidden="true"
      data-fold={pose}
      height={height}
      width={Math.round((height * asset.width) / asset.height)}
      className={`pointer-events-none shrink-0 select-none ${enter && isBrandMotionEnabled() ? "fold-enter" : ""} ${className}`}
      unoptimized
    />
  );
}
