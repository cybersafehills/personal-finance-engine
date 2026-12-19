import Feather from "@expo/vector-icons/Feather";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Button, Text } from "@/components/ds";
import { DynamicSheet } from "@/components/motion/DynamicSheet";
import { useTheme } from "@/theme/ThemeProvider";

import { rwf } from "./format";
import { SAVE_ON } from "./messages";
import type { SaveOnOffer } from "./types";

/**
 * Minimal's Save On: one quiet line above Send, no coloured box. With an offer it names
 * the saving and opens the full choice; otherwise it says, in a few words, where the
 * check stands. It never acts on its own.
 */
export function SaveOnLine({ offer, status, amount, disabled, onOpen, onSettings, onRetry }: {
  offer: SaveOnOffer | null;
  status: "checking" | "unavailable" | "off" | "none" | null;
  amount: string;
  disabled: boolean;
  onOpen(): void;
  onSettings(): void;
  onRetry(): void;
}) {
  const { colors } = useTheme();
  const [why, setWhy] = useState(false);
  if (!offer && !status) return null;
  const capacity = offer?.kind === "capacity";
  const lead = offer ? (capacity ? `Send as ${offer.parts.length} transfers` : `Save ${rwf(offer.savingsMinor ?? "0")} in fees`)
    : status === "checking" ? "Checking fees…" : status === "unavailable" ? "Fees unavailable" : status === "off" ? "Save On is off" : "No fee saving for this amount";
  const action = offer ? "See how" : status === "unavailable" ? "Retry" : status === "off" ? "Turn on" : status === "none" ? "Why" : null;
  const press = offer ? onOpen : status === "unavailable" ? onRetry : status === "off" ? onSettings : status === "none" ? () => setWhy(true) : undefined;
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`${SAVE_ON.name}. ${lead}${action ? `. ${action}` : ""}`} disabled={disabled || !press} onPress={press} hitSlop={6} style={styles.row}>
        <View style={[styles.mark, offer ? { backgroundColor: colors.textPrimary } : { borderWidth: 1, borderColor: colors.borderStrong }]}>
          <Feather name="percent" size={11} color={offer ? colors.background : colors.textMuted} />
        </View>
        <Text variant={offer ? "label" : "caption"} color={offer ? "textPrimary" : "textMuted"} accessibilityLiveRegion="polite" numberOfLines={1} style={styles.lead}>{lead}</Text>
        {action ? <Text variant="caption" color={offer ? "textPrimary" : "textMuted"} style={offer ? styles.link : undefined}>{action}</Text> : null}
      </Pressable>
      <DynamicSheet visible={why} onClose={() => setWhy(false)} maxWidth={480}>
        <Text variant="heading" accessibilityRole="header">No fee saving</Text>
        <Text>Sending {amount} in parts would not cost less.</Text>
        <Text variant="caption" color="textSecondary">Save On suggests parts only when the provider&apos;s fee table shows a saving. It also depends on your paying account and the receiver.</Text>
        <Button label="Check again" disabled={disabled} onPress={() => { setWhy(false); onRetry(); }} />
        <Button label="Save On settings" variant="ghost" onPress={() => { setWhy(false); onSettings(); }} />
      </DynamicSheet>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 32 },
  mark: { width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  lead: { flexShrink: 1 },
  link: { textDecorationLine: "underline" },
});
