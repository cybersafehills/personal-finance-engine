import { Image, type ImageStyle, type StyleProp } from "react-native";

import { useTheme } from "@/theme/ThemeProvider";

// The one place a logo file is chosen. PNGs rendered from the approved Steady
// SVGs by scripts/generate-brand-assets.mjs.
const ASSETS = {
  mark: {
    aspect: 236 / 138,
    "olive-lime": require("../../../assets/brand/steady-mark-olive-lime.png"),
    reverse: require("../../../assets/brand/steady-mark-reverse.png"),
    black: require("../../../assets/brand/steady-mark-black.png"),
    white: require("../../../assets/brand/steady-mark-white.png"),
  },
  horizontal: {
    aspect: 676 / 138,
    "olive-lime": require("../../../assets/brand/steady-horizontal-olive-lime.png"),
    reverse: require("../../../assets/brand/steady-horizontal-reverse.png"),
    black: require("../../../assets/brand/steady-horizontal-black.png"),
    white: require("../../../assets/brand/steady-horizontal-white.png"),
  },
} as const;

export function BrandLogo({
  variant,
  theme,
  height,
  decorative = false,
  style,
}: {
  variant: keyof typeof ASSETS;
  /** olive-lime on light surfaces, reverse on dark. Follows the app theme. */
  theme?: "olive-lime" | "reverse" | "black" | "white";
  height: number;
  /** Set when a labelled parent or adjacent text already says "OneLedger". */
  decorative?: boolean;
  style?: StyleProp<ImageStyle>;
}) {
  const { isDark } = useTheme();
  const asset = ASSETS[variant];
  return (
    <Image
      source={asset[theme ?? (isDark ? "reverse" : "olive-lime")]}
      style={[{ height, width: Math.round(height * asset.aspect) }, style]}
      resizeMode="contain"
      accessible={!decorative}
      accessibilityRole={decorative ? undefined : "image"}
      accessibilityLabel={decorative ? undefined : "OneLedger"}
      accessibilityElementsHidden={decorative}
      importantForAccessibility={decorative ? "no" : "auto"}
      accessibilityIgnoresInvertColors
    />
  );
}
