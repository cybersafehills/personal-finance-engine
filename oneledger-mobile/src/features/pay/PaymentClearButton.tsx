import Feather from "@expo/vector-icons/Feather";
import { Pressable, StyleSheet } from "react-native";
import Animated, { FadeIn, FadeOut, ReduceMotion } from "react-native-reanimated";
import { useTheme } from "@/theme/ThemeProvider";

/** Same-sized clear control; a recovered draft has an explicit discard action. */
export function PaymentClearButton({ restored, disabled, onDelete, onDiscard }: {
  restored: boolean; disabled: boolean; onDelete(): void; onDiscard(): void;
}) {
  const { colors } = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={restored ? "Discard payment draft" : "Delete last digit"}
    accessibilityHint={restored ? "Clears this unfinished payment from the form and your phone" : "Hold to discard this payment and clear the form"}
    disabled={disabled} hitSlop={8} onPress={restored ? onDiscard : onDelete} onLongPress={onDiscard}
    style={({ pressed }) => [styles.button, { backgroundColor: colors.background }, pressed && { opacity: 0.6 }]}>
    <Animated.View key={restored ? "draft" : "digit"} entering={FadeIn.duration(140).reduceMotion(ReduceMotion.System)} exiting={FadeOut.duration(140).reduceMotion(ReduceMotion.System)} style={styles.icon}>
      <Feather name={restored ? "trash-2" : "delete"} size={24} color={colors.textPrimary} />
    </Animated.View>
  </Pressable>;
}
const styles = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  icon: { position: "absolute", width: 24, height: 24 },
});
