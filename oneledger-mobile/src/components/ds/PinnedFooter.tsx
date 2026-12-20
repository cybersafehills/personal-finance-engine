import { useContext, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { useNavigationChrome } from "@/components/shell/NavigationChromeContext";
import { payBottom, PAY_EDGE, PAY_SIZE } from "@/components/shell/dockClearance";
import { space } from "@/theme/tokens";

/**
 * A page's main action, floating on the same line as the round Pay button with the
 * page running behind both. There is no bar: whatever goes in here brings its own
 * solid surface (`<Button size="pinned">`), and everything between can be touched.
 * Anything above the last item stacks upwards, so the last one lines up with Pay.
 */
export function PinnedFooter({ children, onHeight }: { children: ReactNode; /** Space the page needs to scroll clear of it. */ onHeight(height: number): void }) {
  const { payFloating, keyboardHeight, compactProgress } = useNavigationChrome();
  const insets = useContext(SafeAreaInsetsContext);
  const inset = insets?.bottom ?? 0;
  const typing = keyboardHeight > 0;
  // Pay settles a little while the page scrolls down; this moves with it. Above the keyboard there is no Pay.
  const position = useAnimatedStyle(() => ({ bottom: typing ? space[3] : payBottom(inset, compactProgress?.get() ?? 0) }));
  return (
    <Animated.View
      testID="pinned-footer"
      pointerEvents="box-none"
      onLayout={({ nativeEvent }) => onHeight(nativeEvent.layout.height + (typing ? space[3] : payBottom(inset)))}
      style={[styles.position, position]}
    >
      <View pointerEvents="box-none" style={[styles.content, payFloating && styles.besidePay]}>{children}</View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  position: { position: "absolute", left: 0, right: 0 },
  content: { gap: space[2], paddingHorizontal: space[4], width: "100%", maxWidth: 480, alignSelf: "center" },
  besidePay: { paddingRight: PAY_EDGE + PAY_SIZE + space[3] },
});
