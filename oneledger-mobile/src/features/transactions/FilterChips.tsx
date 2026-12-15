import Feather from "@expo/vector-icons/Feather";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Chip, SegmentedControl, Text } from "@/components/ds";
import { radii, space } from "@/theme/tokens";

import {
  activeFilterCount,
  DIRECTION_OPTIONS,
  NO_FILTERS,
  PERIOD_OPTIONS,
  type TransactionFilters,
} from "./filters";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

// The ledger's filters. The choice people make all the time (everything, money in,
// money out) is one large three-way switch; period and "to review" sit behind a
// Filters button, which says how many of them are on so none is hidden silently.
// All are real buttons with a selected state, announced by screen readers.
export function FilterChips({
  value,
  onChange,
  extra,
}: {
  value: TransactionFilters;
  onChange: (next: TransactionFilters) => void;
  /** More tools shown at the bottom of the opened panel. */
  extra?: ReactNode;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const hiddenCount = (value.period !== "all" ? 1 : 0) + (value.needsReview ? 1 : 0);
  return (
    <View style={{ gap: space[2] }}>
      <View style={styles.row}>
        <View style={styles.segments}>
          {DIRECTION_OPTIONS.map((o) => {
            const selected = value.direction === o.value;
            const text = o.value === "in" ? "Money in" : o.value === "out" ? "Money out" : o.label;
            return (
              <Pressable
                key={o.value}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={selected ? `${text}, selected` : text}
                onPress={() => onChange({ ...value, direction: o.value })}
                style={[styles.segment, selected && styles.segmentOn]}
              >
                <Text variant={selected ? "bodyStrong" : "label"} color={selected ? "textPrimary" : "textMuted"}>
                  {text}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={hiddenCount ? `Filters, ${hiddenCount} on` : "Filters"}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen(!open)}
          style={[styles.more, (open || hiddenCount > 0) && styles.moreOn]}
        >
          <Feather name="sliders" size={19} color={open || hiddenCount > 0 ? colors.onSolid : colors.textPrimary} />
        </Pressable>
      </View>
      {open ? (
        // The panel: one period switch, then "To review" and Clear on one line. Nothing wraps.
        <View style={{ gap: space[2] }}>
          <SegmentedControl label="Period" value={value.period} onChange={(period) => onChange({ ...value, period })} options={PERIOD_OPTIONS} />
          <View style={styles.line}>
            <Chip compact label="To review" selected={value.needsReview} onPress={() => onChange({ ...value, needsReview: !value.needsReview })} />
            {activeFilterCount(value) > 0 ? <Chip compact label="Clear" selected={false} onPress={() => onChange(NO_FILTERS)} /> : null}
          </View>
        </View>
      ) : hiddenCount > 0 ? (
        // A filter that is on stays visible with the panel closed, as one short line.
        <View style={styles.line}>
          {value.period !== "all" ? <Chip compact label={PERIOD_OPTIONS.find((o) => o.value === value.period)?.label ?? ""} selected onPress={() => onChange({ ...value, period: "all" })} /> : null}
          {value.needsReview ? <Chip compact label="To review" selected onPress={() => onChange({ ...value, needsReview: false })} /> : null}
          <Chip compact label="Clear" selected={false} onPress={() => onChange(NO_FILTERS)} />
        </View>
      ) : null}
      {open ? extra : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space[2] },
  segments: { flex: 1, flexDirection: "row", padding: 4, borderRadius: radii.pill, backgroundColor: colors.background },
  segment: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: radii.pill },
  segmentOn: { backgroundColor: colors.surface, boxShadow: "0 1px 4px rgba(0, 0, 0, 0.10)" },
  more: { width: 52, height: 52, borderRadius: radii.pill, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  moreOn: { backgroundColor: colors.accentSolid },
  line: { flexDirection: "row", alignItems: "center", gap: space[2] },
}));
