import { useState } from "react";
import { Image, View } from "react-native";
import Animated, { Easing, Keyframe, ReduceMotion } from "react-native-reanimated";

import { isBrandMotionEnabled, useFoldEnabled } from "./flags";
import { FOLD_ASSETS, type FoldPose } from "./fold";
import { useMotionReduced } from "@/motion/preferences";

// One short settle of the whole still. The art is a flat render, so no part of
// it moves on its own.
const settle = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: 6 }, { scale: 0.98 }] },
  100: {
    opacity: 1,
    transform: [{ translateY: 0 }, { scale: 1 }],
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  },
})
  .duration(340)
  .reduceMotion(ReduceMotion.System);

/**
 * One Fold still. Always decorative: the words beside it carry the message, so
 * it is hidden from screen readers, and if the image fails its box stays
 * reserved and nothing is lost.
 */
export function FoldFigure({ pose, height, enter = false }: { pose: FoldPose; height: number; enter?: boolean }) {
  const reduced = useMotionReduced();
  const [failed, setFailed] = useState(false);
  if (!useFoldEnabled()) return null;
  const asset = FOLD_ASSETS[pose];
  const size = { height, width: Math.round((height * asset.width) / asset.height) };
  const image = failed ? (
    <View style={size} />
  ) : (
    <Image
      testID={`fold-${pose}`}
      source={asset.source}
      style={size}
      resizeMode="contain"
      onError={() => setFailed(true)}
      accessibilityIgnoresInvertColors
    />
  );
  return (
    <View
      style={size}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {enter && !reduced && isBrandMotionEnabled() ? (
        <Animated.View entering={settle}>{image}</Animated.View>
      ) : (
        image
      )}
    </View>
  );
}
