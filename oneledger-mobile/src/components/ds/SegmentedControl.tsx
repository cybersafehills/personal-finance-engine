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
  compact = false,
}: {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Names the group for assistive tech, e.g. "Direction". */
  label: string;
  disabled?: boolean;
  /** Selected segment in the text colour (white on dark, black on light), for black-and-white screens. */
  inverse?: boolean;
  /** A shorter, tighter switch for a secondary choice. The touch area stays full size. */
  compact?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.track, compact && styles.compactTrack]}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <PressableScale
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ selected, checked: selected, disabled }}
            disabled={disabled}
            hitSlop={compact ? { top: space[2], bottom: space[2] } : undefined}
            onPress={() => { if (!selected) onChange(option.value); }}
            style={(pressed) => [styles.segment, compact && styles.compactSegment, selected && styles.selected, selected && inverse && { backgroundColor: colors.textPrimary }, pressed && !selected && styles.pressed]}
          >
            <Text variant={selected && !compact ? "bodyStrong" : "label"} color={selected ? "onSolid" : "textPrimary"} numberOfLines={2} style={[styles.text, selected && inverse && { color: colors.background }]}>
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
  compactTrack: { padding: 2, gap: 2 },
  compactSegment: { minHeight: 30, paddingVertical: 0 },
  selected: { backgroundColor: colors.accentSolid },
  pressed: { backgroundColor: colors.surface },
  text: { textAlign: "center" },
}));
