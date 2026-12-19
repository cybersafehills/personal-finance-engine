import { StyleSheet, View } from "react-native";

import { MIN_TOUCH_TARGET, radii, space } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

import { PressableScale } from "./PressableScale";
import { Text } from "./Text";

export type SegmentOption<T extends string> = { value: T; label: string };

/**
 * Two or three mutually exclusive choices that share one row (Money out / Money in,
 * Just now / Yesterday / Pick a date). Equal-width, so nothing wraps or ragged-edges.
 * Selection is announced and shown with fill AND bold text, never colour alone.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  disabled = false,
  inverse = false,
}: {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Names the group for assistive tech, e.g. "Direction". */
  label: string;
  disabled?: boolean;
  /** Selected segment in the text colour (white on dark, black on light), for black-and-white screens. */
  inverse?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.track}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <PressableScale
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ selected, checked: selected, disabled }}
            disabled={disabled}
            onPress={() => { if (!selected) onChange(option.value); }}
            style={(pressed) => [styles.segment, selected && styles.selected, selected && inverse && { backgroundColor: colors.textPrimary }, pressed && !selected && styles.pressed]}
          >
            <Text variant={selected ? "bodyStrong" : "label"} color={selected ? "onSolid" : "textPrimary"} numberOfLines={2} style={[styles.text, selected && inverse && { color: colors.background }]}>
              {option.label}
            </Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  track: {
    flexDirection: "row",
    gap: space[1],
    padding: space[1],
    borderRadius: radii.control + space[1],
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  segment: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space[2],
    paddingVertical: space[1],
    borderRadius: radii.control,
  },
  selected: { backgroundColor: colors.accentSolid },
  pressed: { backgroundColor: colors.surface },
  text: { textAlign: "center" },
}));
