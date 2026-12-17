import { View, type StyleProp, type ViewStyle } from "react-native";

import { SteadyMark } from "./SteadyMark";

/**
 * The Steady mark on its own, without the OneLedger name, in the middle of the
 * screen: the brand at the top of sign-in, sign-up, verification and welcome.
 * Read out as "OneLedger", since the name is no longer written next to it.
 */
export function CenteredMark({ width = 64, animated = false, onDark, style }: { width?: number; animated?: boolean; onDark?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ alignSelf: "stretch", alignItems: "center" }, style]}>
      <View accessible accessibilityRole="image" accessibilityLabel="OneLedger">
        <SteadyMark width={width} animated={animated} onDark={onDark} />
      </View>
    </View>
  );
}
