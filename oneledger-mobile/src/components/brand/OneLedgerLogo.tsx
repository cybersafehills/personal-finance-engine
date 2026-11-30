import { Image } from "react-native";
import { useTheme } from "@/theme/ThemeProvider";

/** Approved Steady art; use supplied white artwork in the dark theme. */
export function OneLedgerLogo({ height = 32, mark = false, decorative = false }: {
  height?: number;
  mark?: boolean;
  decorative?: boolean;
}) {
  const { isDark } = useTheme();
  const source = mark
    ? isDark ? require("../../../assets/brand/oneledger-mark-white.png") : require("../../../assets/brand/oneledger-mark.png")
    : isDark ? require("../../../assets/brand/oneledger-horizontal-white.png") : require("../../../assets/brand/oneledger-horizontal-black.png");
  return <Image source={source} style={{ height, width: height * (mark ? 800 / 468 : 1600 / 327) }} resizeMode="contain" accessible={!decorative} accessibilityLabel={decorative ? undefined : "OneLedger"} accessibilityIgnoresInvertColors />;
}
