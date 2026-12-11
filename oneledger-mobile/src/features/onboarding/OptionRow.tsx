import Feather from "@expo/vector-icons/Feather";
import { Pressable, StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

/** The round marker at the right of a choice: empty until chosen, then a filled circle with a tick. */
function Radio({ on }: { on: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={[styles.radio, on && styles.radioOn]}>
      {on ? <Feather name="check" size={14} color={colors.onSolid} /> : null}
    </View>
  );
}

/** One choice in a list of choices: a full-width row, the whole row is the tap target. */
export function OptionRow({ label, help, selected, onPress, disabled = false, multiple = false }: { label: string; help?: string; selected: boolean; onPress(): void; disabled?: boolean; multiple?: boolean }) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole={multiple ? "checkbox" : "radio"}
      accessibilityState={{ selected, checked: selected, disabled }}
      disabled={disabled}
      accessibilityLabel={help ? `${label}. ${help}` : label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, selected && styles.rowOn, pressed && styles.pressed]}
    >
      <View style={styles.text}>
        <Text variant="bodyStrong">{label}</Text>
        {help ? <Text variant="label" color="textSecondary">{help}</Text> : null}
      </View>
      <Radio on={selected} />
    </Pressable>
  );
}

/** A short choice that fits several to a row (currencies): a tile with a tick when chosen. */
export function OptionTile({ label, selected, onPress, disabled = false }: { label: string; selected: boolean; onPress(): void; disabled?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected, disabled }}
      disabled={disabled}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, selected && styles.tileOn, pressed && styles.pressed]}
    >
      <Text variant="bodyStrong" color={selected ? "onSolid" : "textPrimary"}>{label}</Text>
      {selected ? <Feather name="check" size={16} color={colors.onSolid} /> : null}
    </Pressable>
  );
}

/** Two or three short choices side by side, one always chosen (language). */
export function Segmented<T extends string>({ options, value, onChange, label, disabled = false }: { options: readonly { value: T; label: string }[]; value: T; onChange(v: T): void; label: string; disabled?: boolean }) {
  const styles = useStyles();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.segmented}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ selected: on, checked: on, disabled }} disabled={disabled} accessibilityLabel={o.label} onPress={() => onChange(o.value)} style={[styles.seg, on && styles.segOn]}>
            <Text variant="bodyStrong" color={on ? "onSolid" : "textPrimary"}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 60, paddingVertical: space[3], paddingHorizontal: space[4], borderRadius: radii.card, borderWidth: 1.5, borderColor: colors.borderSubtle, backgroundColor: colors.surface },
  rowOn: { borderColor: colors.textPrimary, backgroundColor: colors.surface },
  pressed: { opacity: 0.75 },
  text: { flex: 1, gap: 2 },
  radio: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colors.borderStrong },
  radioOn: { borderColor: colors.textPrimary, backgroundColor: colors.textPrimary },
  tile: { flexGrow: 1, flexBasis: "30%", minHeight: 52, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", borderRadius: radii.card, borderWidth: 1.5, borderColor: colors.borderSubtle, backgroundColor: colors.surface },
  tileOn: { borderColor: colors.textPrimary, backgroundColor: colors.textPrimary },
  segmented: { flexDirection: "row", padding: 4, gap: 4, borderRadius: radii.card, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.borderSubtle },
  seg: { flex: 1, minHeight: 46, alignItems: "center", justifyContent: "center", borderRadius: 16 },
  segOn: { backgroundColor: colors.textPrimary },
}));
