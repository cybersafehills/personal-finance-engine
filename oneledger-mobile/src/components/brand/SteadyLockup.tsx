import { Image, View } from "react-native";

import { useTheme } from "@/theme/ThemeProvider";

import { SteadyMark } from "./SteadyMark";

const WORDMARK = {
  "olive-lime": require("../../../assets/brand/steady-wordmark-olive-lime.png"),
  reverse: require("../../../assets/brand/steady-wordmark-reverse.png"),
};

// The horizontal lockup, laid out in the units of the approved horizontal SVG
// (viewBox "-12 -12 676 138"): the mark's own box starts at its left edge and
// the wordmark's box (viewBox "222 8 440 107") sits where the master puts it.
// Split in two only so the mark can assemble while the name stays still.

/** The Steady mark and the OneLedger name, read out as one image. */
export function SteadyLockup({ height, animated = false }: { height: number; animated?: boolean }) {
  const { isDark } = useTheme();
  const unit = height / 138;
  return (
    <View
      style={{ width: 676 * unit, height }}
      accessible
      accessibilityRole="image"
      accessibilityLabel="OneLedger"
    >
      <SteadyMark width={236 * unit} animated={animated} />
      <Image
        source={WORDMARK[isDark ? "reverse" : "olive-lime"]}
        style={{ position: "absolute", left: 234 * unit, top: 20 * unit, width: 440 * unit, height: 107 * unit }}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
      />
    </View>
  );
}
