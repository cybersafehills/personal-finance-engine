import Feather from "@expo/vector-icons/Feather";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Button, Text } from "@/components/ds";
import { useTheme } from "@/theme/ThemeProvider";

/** Keep status compact; show the explanation on demand, away from the keypad. */
export function SaveOnStatusRow({ status, amount, disabled, onSettings, onRetry }: {
  status: "checking" | "unavailable" | "off" | "none";
  amount: string; disabled: boolean; onSettings(): void; onRetry(): void;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const label = status === "checking" ? "Save On · Checking fees…" : status === "unavailable" ? "Save On · Fees unavailable. Retry" : status === "off" ? "Save On · Off. Turn on" : "Save On · No saving suggested";
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled || status === "checking"}
      onPress={status === "off" ? onSettings : status === "unavailable" ? onRetry : () => setOpen(true)}
      style={[styles.row, { backgroundColor: colors.accentBg }]}>
      <Feather name="percent" size={14} color={colors.accent} />
      <Text variant="caption" color="textSecondary" accessibilityLiveRegion="polite" style={styles.label}>{label}</Text>
      <Feather name="chevron-right" size={14} color={colors.accent} />
    </Pressable>
    <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
      <View style={styles.scrim}><View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: colors.surface }]}>
        <ScrollView contentContainerStyle={styles.content}>
          <Text variant="heading" accessibilityRole="header">No Save On offer</Text>
          <Text>No split was suggested for {amount}.</Text>
          <Text variant="caption" color="textSecondary">Every Franc suggests a split only when the provider fee table shows a saving. Some amounts already cost less as one transfer. Offers also depend on your paying account, receiver and the available verified tariff.</Text>
          <Button label="Check again" disabled={disabled} onPress={() => { setOpen(false); onRetry(); }} />
          <Button label="Save On settings" variant="ghost" onPress={() => { setOpen(false); onSettings(); }} />
          <Button label="Back to amount" variant="ghost" onPress={() => setOpen(false)} />
        </ScrollView>
      </View></View>
    </Modal>
  </>;
}
const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8, minHeight: 36, borderRadius: 12 },
  label: { flex: 1, minWidth: 0 },
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { width: "100%", maxWidth: 480, maxHeight: "85%", alignSelf: "center", borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: "hidden" },
  content: { padding: 20, paddingBottom: 32, gap: 12 },
});
