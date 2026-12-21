import Feather from "@expo/vector-icons/Feather";
import { Pressable, StyleSheet } from "react-native";
import Animated, { FadeIn, FadeOut, ReduceMotion } from "react-native-reanimated";
import { useTheme } from "@/theme/ThemeProvider";
import { useMessages } from "@/i18n/messages";

/** Same-sized clear control; a recovered draft has an explicit discard action. */
export function PaymentClearButton({ restored, disabled, onDelete, onDiscard, binLabel, onBin }: {
  restored: boolean; disabled: boolean; onDelete(): void; onDiscard(): void; binLabel?: string; onBin?(): void;
}) {
  const { colors } = useTheme();
  const m = useMessages().pay;
  return <Pressable accessibilityRole="button" accessibilityLabel={restored ? binLabel ?? m.keypad.discardDraft : m.keypad.deleteDigit}
    accessibilityHint={restored ? (binLabel ? undefined : m.keypad.discardDraftHint) : m.keypad.discardHint}
    disabled={disabled} hitSlop={8} onPress={restored ? onBin ?? onDiscard : onDelete} onLongPress={onDiscard}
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
