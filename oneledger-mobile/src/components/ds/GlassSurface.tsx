import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { withAlpha } from "@/theme/alpha";
import { useTheme } from "@/theme/ThemeProvider";

import { useReduceTransparency } from "./useReduceTransparency";

/**
 * How much of the surface colour is laid into the glass (0..1), per theme. Enough that the dock's 11pt
 * labels stay at 4.5:1 or more over anything that can scroll behind, from black to white. Dark needs more:
 * something white behind pale labels is its worst case, and list text ghosts through at less. Measured on a simulator; see
 * docs/design/liquid-glass.md before lowering either.
 */
export const GLASS_TINT = { light: 0.3, dark: 0.7 } as const;

/** Old iOS, some iOS 26 betas and builds without the module have no glass; asking must never crash. */
function supported(): boolean {
  if (Platform.OS !== "ios") return false;
  try {
    return isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
  } catch {
    return false;
  }
}

/** True when controls that float over content are drawn in Apple's glass on this phone, right now. */
export function useGlass(): boolean {
  const available = supported();
  const reduceTransparency = useReduceTransparency(available);
  return available && !reduceTransparency;
}

/**
 * The background of a bar or button that floats over content: Apple's Liquid Glass where the phone
 * has it, the given `solid` look everywhere else (older iOS, Android, Reduce Transparency).
 *
 * It fills its parent and sits BEHIND the labels as a sibling, never around them, so text and icons
 * keep the theme's own colours. Only for navigation and controls: cards, lists, amounts and forms stay solid.
 * Do not fade it or a parent to a resting opacity below 1: iOS stops drawing glass there.
 */
export function GlassSurface({ radius, solid, tint = GLASS_TINT, shadow, testID = "glass-surface" }: {
  radius: number;
  /** Raise it where the labels in front are paler than the dock's. */
  tint?: { light: number; dark: number };
  /** Drawn around the glass, for a page as pale as the tint, where glass has no visible edge. (iOS hides a border on glass.) */
  shadow?: string;
  /** Colour, border and shadow used without glass. */
  solid: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { colors, isDark } = useTheme();
  const glass = useGlass();
  const shape = [StyleSheet.absoluteFill, { borderRadius: radius, borderCurve: "continuous" as const }];
  if (!glass) return <View testID={testID} pointerEvents="none" style={[shape, solid]} />;
  return (
    <GlassView
      testID={testID}
      pointerEvents="none"
      glassEffectStyle="regular"
      // The app's own light/dark choice, which can differ from the phone's.
      colorScheme={isDark ? "dark" : "light"}
      tintColor={withAlpha(colors.surface, isDark ? tint.dark : tint.light)}
      style={[shape, shadow ? { boxShadow: shadow } : null]}
    />
  );
}
