// Independent rollback switches for the decorative identity layers. Both are
// on unless explicitly set to "false". NEXT_PUBLIC_ values are inlined at
// build time, so a change needs a redeploy. Neither touches data, and the
// static Steady logo is unaffected by both. See docs/brand-steady-and-fold.md.

/** The Steady assembly animation and Fold's entrances. Off = still images. */
export function isBrandMotionEnabled(): boolean {
  return process.env.NEXT_PUBLIC_BRAND_MOTION_ENABLED !== "false";
}

/** Every Fold placement, in the app and in email. Off = text only. */
export function isFoldEnabled(): boolean {
  return process.env.NEXT_PUBLIC_FOLD_ENABLED !== "false";
}
