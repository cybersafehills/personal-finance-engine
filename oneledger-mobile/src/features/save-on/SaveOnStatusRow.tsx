import Feather from "@expo/vector-icons/Feather";
import { useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import { Button, Text } from "@/components/ds";
import { DynamicSheet } from "@/components/motion/DynamicSheet";
import { useTheme } from "@/theme/ThemeProvider";
import { useMessages } from "@/i18n/messages";

/** Keep status compact; show the explanation on demand, away from the keypad. */
export function SaveOnStatusRow({ status, amount, disabled, onSettings, onRetry }: {
  status: "checking" | "unavailable" | "off" | "none";
  amount: string; disabled: boolean; onSettings(): void; onRetry(): void;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const words = useMessages().planning.saveOn;
  const label = words.status[status];
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled || status === "checking"}
      onPress={status === "off" ? onSettings : status === "unavailable" ? onRetry : () => setOpen(true)}
      style={[styles.row, { backgroundColor: colors.accentBg }]}>
      <Feather name="percent" size={14} color={colors.accent} />
      <Text variant="caption" color="textSecondary" accessibilityLiveRegion="polite" style={styles.label}>{label}</Text>
      <Feather name="chevron-right" size={14} color={colors.accent} />
    </Pressable>
    <DynamicSheet visible={open} onClose={() => setOpen(false)} maxWidth={480}>
      <Text variant="heading" accessibilityRole="header">{words.status.title}</Text>
      <Text>{words.status.noSplit(amount)}</Text>
      <Text variant="caption" color="textSecondary">{words.status.explain}</Text>
      <Button label={words.status.again} disabled={disabled} onPress={() => { setOpen(false); onRetry(); }} />
      <Button label={words.status.settings} variant="ghost" onPress={() => { setOpen(false); onSettings(); }} />
      <Button label={words.sheet.back} variant="ghost" onPress={() => setOpen(false)} />
    </DynamicSheet>
  </>;
}
const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8, minHeight: 36, borderRadius: 12 },
  label: { flex: 1, minWidth: 0 },
});
