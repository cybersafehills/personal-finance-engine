import Feather from "@expo/vector-icons/Feather";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Button, Text } from "@/components/ds";
import { DynamicSheet } from "@/components/motion/DynamicSheet";
import { useMessages } from "@/i18n/messages";
import { useTheme } from "@/theme/ThemeProvider";

import { rwf } from "./format";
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
  const words = useMessages().planning;
  const SAVE_ON = words.saveOn;
  const t = words.saveOnMinimal;
  const [why, setWhy] = useState(false);
  if (!offer && !status) return null;
  const capacity = offer?.kind === "capacity";
  const lead = offer ? (capacity ? t.sendAs(offer.parts.length) : t.saveInFees(rwf(offer.savingsMinor ?? "0")))
    : status === "checking" ? t.checking : status === "unavailable" ? t.unavailable : status === "off" ? t.off : t.none;
  const action = offer ? t.seeHow : status === "unavailable" ? t.retry : status === "off" ? t.turnOn : status === "none" ? t.why : null;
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
        <Text variant="heading" accessibilityRole="header">{t.noSavingTitle}</Text>
        <Text>{t.noSavingBody(amount)}</Text>
        <Text variant="caption" color="textSecondary">{t.noSavingExplain}</Text>
        <Button label={SAVE_ON.status.again} disabled={disabled} onPress={() => { setWhy(false); onRetry(); }} />
        <Button label={SAVE_ON.status.settings} variant="ghost" onPress={() => { setWhy(false); onSettings(); }} />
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
