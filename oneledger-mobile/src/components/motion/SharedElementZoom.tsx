import { Link, type Href } from "expo-router";
import type { ReactElement, ReactNode } from "react";
import { Platform, Pressable } from "react-native";

import { useMotionReduced } from "@/motion/preferences";

// expo-router's native zoom (alpha, iOS 18+ only). Everywhere else, and with
// reduced motion, this is a plain link and the stack's usual transition. A
// direct deep link to the destination needs no source. Expo advises against
// zooming into a screen with a native header, and the destination must not
// show anything the source was hiding.

export const zoomSupported = () => Platform.OS === "ios" && parseInt(String(Platform.Version), 10) >= 18;

export function ZoomSource({ href, label, children }: { href: Href; label: string; children: ReactElement }) {
  const reduced = useMotionReduced();
  const body = zoomSupported() && !reduced ? <Link.AppleZoom>{children}</Link.AppleZoom> : children;
  return (
    <Link href={href} asChild>
      <Pressable accessibilityRole="button" accessibilityLabel={label}>{body}</Pressable>
    </Link>
  );
}

export function ZoomTarget({ children }: { children: ReactNode }) {
  const reduced = useMotionReduced();
  if (!zoomSupported() || reduced) return <>{children}</>;
  return <Link.AppleZoomTarget>{children}</Link.AppleZoomTarget>;
}
