import Feather from "@expo/vector-icons/Feather";
import type { ComponentProps, ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { PressableScale } from "@/components/ds/PressableScale";
import { Text } from "@/components/ds/Text";
import { badgeText } from "@/features/shell/badge";
import { MIN_TOUCH_TARGET } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

/** Every round control in the top bar is this size, so none of them shifts between tabs. */
export const HEADER_CONTROL = MIN_TOUCH_TARGET;

/** A round top-bar button. The count sits on the circle's edge and never moves the icon. */
export function HeaderButton({ icon, label, hint, count = 0, selected = false, role = "button", face, onPress, onPressIn, onPressOut, onLongPress, delayLongPress }: {
  icon: ComponentProps<typeof Feather>["name"];
  /** Drawn instead of the plain icon, for a button whose icon moves. */
  face?: ReactNode;
  label: string;
  hint?: string;
  count?: number;
  /** The page this button opens is the one on screen. */
  selected?: boolean;
  role?: "button" | "link";
  onPress(): void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  /** A held press (after `delayLongPress` ms). It replaces the tap: onPress does not also fire. */
  onLongPress?: () => void;
  delayLongPress?: number;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const badge = badgeText(count);
  return (
    <PressableScale
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ selected }}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      onLongPress={onLongPress}
      delayLongPress={delayLongPress}
      style={(pressed) => [styles.button, (pressed || selected) && styles.active]}
    >
      {face ?? <Feather name={icon} size={20} color={selected ? colors.accent : colors.textPrimary} />}
      {badge ? (
        <View pointerEvents="none" style={styles.badge}>
          <Text color="onSolid" maxFontSizeMultiplier={1} style={styles.count}>{badge}</Text>
        </View>
      ) : null}
    </PressableScale>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  button: { width: HEADER_CONTROL, height: HEADER_CONTROL, borderRadius: HEADER_CONTROL / 2, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  active: { backgroundColor: colors.accentBg },
  badge: { position: "absolute", top: -2, right: -2, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: colors.notificationBadge, borderWidth: 1.5, borderColor: colors.background },
  count: { fontSize: 10, lineHeight: 13, textAlign: "center" },
}));
