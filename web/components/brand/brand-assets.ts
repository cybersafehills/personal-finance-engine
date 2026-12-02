// The one place a logo file is chosen. The SVGs are the approved Steady masters,
// copied byte for byte by scripts/generate-brand-assets.mjs.

export type LogoVariant = "mark" | "horizontal" | "wordmark";
export type LogoTheme = "olive-lime" | "reverse" | "black" | "white";

/** Each file's viewBox size. */
const SIZES: Record<LogoVariant, { width: number; height: number }> = {
  mark: { width: 236, height: 138 },
  horizontal: { width: 676, height: 138 },
  wordmark: { width: 440, height: 107 },
};

export function brandAsset(variant: LogoVariant, theme: LogoTheme) {
  return { src: `/brand/oneledger/steady/${variant}-${theme}.svg`, ...SIZES[variant] };
}
