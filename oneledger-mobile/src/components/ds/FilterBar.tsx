import { ScrollView, StyleSheet, View } from "react-native";

import { space } from "@/theme/tokens";

import { Chip } from "./Chip";
import { SelectField, type SelectOption } from "./SelectField";
import { Text } from "./Text";

/** More options than this stop fitting one tidy row: they move into a picker sheet. */
export const MAX_INLINE_FILTER_OPTIONS = 6;

/**
 * The one way to filter a list by a single facet. A short list (<= 6 options) is one
 * compact, horizontally scrolling row of chips that never wraps; a longer list becomes
 * a single "Label: All" selector that opens a searchable sheet. `value === null` is
 * "everything" and is always reachable (the "All" chip, or Reset in the sheet).
 */
export function FilterBar({
  label,
  options,
  value,
  onChange,
  allLabel = "All",
  maxInline = MAX_INLINE_FILTER_OPTIONS,
  showLabel = true,
}: {
  label: string;
  options: readonly SelectOption[];
  value: string | null;
  onChange: (value: string | null) => void;
  /** The "no filter" choice. `null` makes this a required choice (a period, a wallet) with no "All". */
  allLabel?: string | null;
  maxInline?: number;
  showLabel?: boolean;
}) {
  if (options.length > maxInline) {
    return <SelectField label={label} options={options} value={value} onChange={onChange} allLabel={allLabel ?? undefined} />;
  }
  return (
    <View style={styles.wrap}>
      {showLabel ? <Text variant="caption" color="textMuted" accessibilityRole="header">{label}</Text> : null}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityLabel={`${label} filter`}
        contentContainerStyle={styles.row}
        keyboardShouldPersistTaps="handled"
      >
        {allLabel !== null ? <Chip compact label={allLabel} selected={value === null} onPress={() => onChange(null)} /> : null}
        {options.map((o) => (
          <Chip compact key={o.value} label={o.label} selected={value === o.value} onPress={() => onChange(allLabel === null ? o.value : value === o.value ? null : o.value)} />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space[1] },
  row: { gap: space[2], alignItems: "center", paddingVertical: space[1], paddingEnd: space[4] },
});
