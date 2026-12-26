import { Pressable, ScrollView, StyleSheet } from "react-native";

import { Text } from "@/components/ds";
import { useAppContent } from "@/features/app-content/content";
import { useMessages } from "@/i18n/messages";
import { formatRwf, localizeAmount } from "@/lib/money";
import { makeStyles } from "@/theme/ThemeProvider";

/** One row of quick amounts, the same in Classic and Minimal. The amounts are set in the platform console. It slides when the phone is narrow or its text is large. */
export function AmountPresets({ amount, disabled = false, onPick }: { amount: number | null; disabled?: boolean; onPick: (amount: number) => void }) {
  const styles = useStyles();
  const m = useMessages().pay;
  const { amounts } = useAppContent().settings;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" testID="amount-presets" style={styles.scroll} contentContainerStyle={styles.row}>
      {amounts.map((value) => {
        const chosen = amount === value;
        return (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityLabel={m.newPayment.setAmount(formatRwf(value))}
            accessibilityState={{ selected: chosen, disabled }}
            disabled={disabled}
            hitSlop={{ top: 4, bottom: 4 }}
            onPress={() => onPick(value)}
            style={({ pressed }) => [styles.chip, chosen && styles.chosen, pressed && { opacity: 0.6 }]}
          >
            <Text variant="label" color={chosen ? "onSolid" : "textPrimary"}>{localizeAmount(value.toLocaleString("en-US"))}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  scroll: { flexGrow: 0, marginHorizontal: -20 },
  row: { flexGrow: 1, justifyContent: "space-between", gap: 6, paddingHorizontal: 20 },
  chip: { minHeight: 36, paddingHorizontal: 11, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: colors.accentBg },
  chosen: { backgroundColor: colors.accentSolid },
}));
