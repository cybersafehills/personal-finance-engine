import { Image } from "react-native";
import { useTheme } from "@/theme/ThemeProvider";

const POSES = {
  welcome: { source: require("../../../assets/brand/mascots/oneledger-fold-welcome-transparent.png"), ratio: 298 / 434 },
  guide: { source: require("../../../assets/brand/mascots/oneledger-fold-guide-transparent.png"), ratio: 433 / 440 },
  "spending-review": { source: require("../../../assets/brand/mascots/oneledger-fold-spending-review-transparent.png"), ratio: 260 / 428 },
  seated: { source: require("../../../assets/brand/mascots/oneledger-fold-seated-transparent.png"), ratio: 629 / 652 },
  thinking: { source: require("../../../assets/brand/mascots/oneledger-fold-thinking-transparent.png"), ratio: 440 / 708 },
} as const;
export type FoldPose = keyof typeof POSES;

/** Decorative static art only; the accompanying interface owns all meaning. */
export function FoldMascot({ pose = "seated", height = 112 }: { pose?: FoldPose; height?: number }) {
  const artwork = POSES[pose];
  const { isDark, colors } = useTheme();
  return <Image source={artwork.source} style={{ height, width: height * artwork.ratio, alignSelf: "center", backgroundColor: isDark ? colors.onSolid : undefined, borderRadius: 16 }} resizeMode="contain" accessible={false} accessibilityIgnoresInvertColors />;
}
