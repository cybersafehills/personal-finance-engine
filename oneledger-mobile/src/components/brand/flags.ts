import { useSyncExternalStore } from "react";

// Rollback switches for the decorative identity layers, all on unless
// explicitly "false". Expo inlines EXPO_PUBLIC_ values into the app and this
// app has no over-the-air updates, so those two need a new build. Fold can also
// be hidden from the server (MOBILE_FOLD_ENABLED, read from /api/mobile/config)
// with no release. See docs/brand-steady-and-fold.md.

/** The Steady assembly and Fold's entrances. Off = still images. */
export const isBrandMotionEnabled = (): boolean =>
  process.env.EXPO_PUBLIC_BRAND_MOTION_ENABLED !== "false";

let allowedByServer = true;
const listeners = new Set<() => void>();

export function setFoldAllowedByServer(allowed: boolean) {
  if (allowed === allowedByServer) return;
  allowedByServer = allowed;
  listeners.forEach((listener) => listener());
}

/** Every Fold placement. Off = text only. */
export const isFoldEnabled = (): boolean =>
  allowedByServer && process.env.EXPO_PUBLIC_FOLD_ENABLED !== "false";

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** isFoldEnabled(), re-rendering when the server's answer changes. */
export const useFoldEnabled = (): boolean => useSyncExternalStore(subscribe, isFoldEnabled, isFoldEnabled);
