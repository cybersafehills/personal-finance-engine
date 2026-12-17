import {
  ActivityIndicator,
  StyleSheet,
  View,
  type PressableProps,
} from "react-native";

import { BUTTON_HEIGHT, FLOATING_SHADOW, hitSlopFor, radii, space } from "@/theme/tokens";

import { Text } from "./Text";
import { PressableScale } from "./PressableScale";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

/** Primary, accent, positive and urgent actions share the orange brand fill.
 * Destructive, secondary and ghost retain their distinct action hierarchy. */
export type ButtonVariant = "accent" | "primary" | "secondary" | "ghost" | "positive" | "destructive" | "urgent";

export type ButtonProps = Omit<PressableProps, "children" | "style"> & {
  label: string;
  variant?: ButtonVariant;
  loading?: boolean;
  fullWidth?: boolean;
  /** `sm` is for inline actions (Back, row actions); `md` is the default; `pinned` floats over the page (`Screen`'s footer). */
  size?: "md" | "sm" | "pinned";
};

/** Primary action control: a pill, 52pt (36pt `sm`); the touch area is always 44pt or more. */
export function Button({
  label,
  variant = "primary",
  loading = false,
  fullWidth = false,
  size = "md",
  disabled,
  ...rest
}: ButtonProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const inactive = disabled || loading;
  const primaryAction = variant === "primary" || variant === "accent" || variant === "positive" || variant === "urgent";
  const foreground = primaryAction ? "onAmber" : variant === "destructive" ? "danger" : "accent";

  const button = (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: loading }}
      disabled={inactive}
      hitSlop={hitSlopFor(BUTTON_HEIGHT[size])}
      {...rest}
      style={(pressed) => [
        styles.base,
        size === "sm" && styles.small,
        size === "pinned" && styles.pinned,
        fullWidth && styles.fullWidth,
        primaryAction && { backgroundColor: pressed ? colors.brandAmberPressed : colors.brandAmber },
        variant === "destructive" && [
          styles.destructive,
          pressed && { backgroundColor: colors.needsMapBg },
        ],
        variant === "secondary" && [
          styles.secondary,
          pressed && { backgroundColor: colors.background },
        ],
        variant === "ghost" && pressed && { backgroundColor: colors.background },
        inactive && styles.inactive,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={colors[foreground]} />
      ) : (
        <Text variant={size === "sm" ? "label" : "bodyStrong"} color={foreground}>
          {label}
        </Text>
      )}
    </PressableScale>
  );
  // The page scrolls behind a pinned button, so it stays solid even while it is dimmed.
  return size === "pinned" ? <View style={[styles.lift, fullWidth && styles.fullWidth]}>{button}</View> : button;
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  base: {
    minHeight: BUTTON_HEIGHT.md,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
    borderRadius: radii.pill,
    borderCurve: "continuous",
    paddingHorizontal: space[5],
    paddingVertical: space[2],
  },
  small: {
    minHeight: BUTTON_HEIGHT.sm,
    paddingHorizontal: space[3],
    paddingVertical: space[1],
  },
  pinned: { minHeight: BUTTON_HEIGHT.pinned },
  lift: { alignSelf: "flex-start", borderRadius: radii.pill, borderCurve: "continuous", backgroundColor: colors.surface, boxShadow: FLOATING_SHADOW },
  fullWidth: { alignSelf: "stretch" },
  secondary: {
    backgroundColor: colors.surface,
    borderColor: colors.borderStrong,
    borderWidth: 1,
  },
  destructive: {
    backgroundColor: colors.surface,
    borderColor: colors.danger,
    borderWidth: 1,
  },
  inactive: { opacity: 0.5 },
}));
