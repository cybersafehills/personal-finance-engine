import {
  ActivityIndicator,
  StyleSheet,
  type PressableProps,
} from "react-native";

import { BUTTON_HEIGHT, hitSlopFor, radii, space } from "@/theme/tokens";

import { Text } from "./Text";
import { PressableScale } from "./PressableScale";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

/** `positive` (green) is for the one action that moves money forward, such as paying someone. */
/** `destructive` is only for an action that removes something, such as deleting the account. */
/** `urgent` (orange) is for the one step a new person should not put off, such as setting up Automatic Tracking. */
export type ButtonVariant = "accent" | "primary" | "secondary" | "ghost" | "positive" | "destructive" | "urgent";

export type ButtonProps = Omit<PressableProps, "children" | "style"> & {
  label: string;
  variant?: ButtonVariant;
  loading?: boolean;
  fullWidth?: boolean;
  /** `sm` is for inline actions (Back, row actions); `md` is the default. */
  size?: "md" | "sm";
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
  const foreground = variant === "accent" ? "onAmber" : variant === "destructive" ? "danger"
    : variant === "primary" || variant === "positive" || variant === "urgent" ? "onSolid" : "accent";

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: loading }}
      disabled={inactive}
      hitSlop={hitSlopFor(BUTTON_HEIGHT[size])}
      {...rest}
      style={(pressed) => [
        styles.base,
        size === "sm" && styles.small,
        fullWidth && styles.fullWidth,
        variant === "primary" && {
          backgroundColor: pressed ? colors.accentSolidPressed : colors.accentSolid,
        },
        variant === "accent" && { backgroundColor: pressed ? colors.brandAmberPressed : colors.brandAmber },
        variant === "positive" && {
          backgroundColor: pressed ? colors.moneyPositiveSolidPressed : colors.moneyPositiveSolid,
        },
        variant === "urgent" && { backgroundColor: colors.moneyRequestSolid },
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
