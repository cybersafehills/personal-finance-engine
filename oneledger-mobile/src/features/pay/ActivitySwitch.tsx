import { Pressable, StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { radii } from "@/theme/tokens";
import { makeStyles } from "@/theme/ThemeProvider";

import type { PayKind } from "./new-form";

export type Activity = PayKind | "service";
const OPTIONS: { value: Activity; label: string }[] = [
  { value: "pay_person", label: "Person" },
  { value: "pay_merchant", label: "Merchant" },
  { value: "service", label: "Service" },
];

/** What the payment is for: one large three-way switch. */
export function ActivitySwitch({ value, onChange, disabled = false }: { value: Activity; onChange(next: Activity): void; disabled?: boolean }) {
  const styles = useStyles();
  return (
    <View accessibilityRole="tablist" style={styles.track}>
      {OPTIONS.map((o) => {
        const selected = value === o.value;
        return (
          <Pressable key={o.value} accessibilityRole="tab" accessibilityLabel={o.label} accessibilityState={{ selected, disabled }} disabled={disabled}
            onPress={() => { if (!selected) onChange(o.value); }} style={[styles.item, selected && styles.on]}>
            <Text variant="bodyStrong" color={selected ? "onSolid" : "textMuted"}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  track: { flexDirection: "row", padding: 4, borderRadius: radii.pill, backgroundColor: colors.background },
  item: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: radii.pill },
  on: { backgroundColor: colors.accentSolid },
}));
