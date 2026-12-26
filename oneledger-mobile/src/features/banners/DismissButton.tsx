import Feather from "@expo/vector-icons/Feather";
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from "react-native";

import { useTheme } from "@/theme/ThemeProvider";
import { MIN_TOUCH_TARGET } from "@/theme/tokens";

import { CountdownRing } from "./CountdownRing";

/** The "x" that closes a temporary banner: a full-size touch target around a small icon. */
export function DismissButton({ label, hint, onPress, color, style, countdown }: {
  label: string;
  hint?: string;
  onPress: () => void;
  color?: string;
  style?: StyleProp<ViewStyle>;
  /** The banner closes by itself at `endsAt`: a ring around the "x" shows the time left. */
  countdown?: { endsAt: number; durationMs: number };
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [styles.button, style, pressed && styles.pressed]}
    >
      {countdown ? <CountdownRing {...countdown} /> : null}
      <Feather name="x" size={countdown ? 18 : 20} color={color ?? colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.6 },
});
