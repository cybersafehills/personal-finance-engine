import Feather from "@expo/vector-icons/Feather";
import { useContext } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { Button, Text } from "@/components/ds";
import { useMessages } from "@/i18n/messages";
import { fonts } from "@/theme/typography";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

import { rwf } from "./format";
import type { SaveOnOffer } from "./types";

/**
 * Minimal's Save On choice: the saving in a large green figure with the fee before and after,
 * then the parts, and the two ways forward at the bottom. Same facts as the Classic card (the effort, the
 * fee source, the limits note); only the decoration is gone. Closing changes nothing.
 */
export function MinimalSaveOnSheet({ offer, visible, busy, problem, onAccept, onSendOne, onClose, onLearnMore }: {
  offer: SaveOnOffer;
  visible: boolean;
  busy: boolean;
  problem?: string | null;
  onAccept(): void;
  onSendOne?: () => void;
  onClose(): void;
  onLearnMore(): void;
}) {
  const styles = useStyles();
  const words = useMessages().planning;
  const SAVE_ON = words.saveOn;
  const t = words.saveOnMinimal;
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0 };
  const n = offer.parts.length;
  const capacity = offer.kind === "capacity";
  const exact = offer.feeBasis === "verified_tariff";
  const first = offer.parts[0]?.feeMinor ?? null;
  const title = capacity ? t.sendIn(n) : t.save(rwf(offer.savingsMinor ?? "0"));
  const body = capacity ? SAVE_ON.capacityBody(rwf(offer.capacityMinor ?? "0"), rwf(offer.totalMinor), n) : t.body(rwf(offer.totalMinor), n);
  const saving = !capacity && !!offer.singleFeeMinor && !!offer.plannedFeeMinor;
  const close = () => { if (!busy) onClose(); };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <View style={styles.scrim}>
        <Pressable accessibilityRole="button" accessibilityLabel={SAVE_ON.sheet.back} onPress={close} style={StyleSheet.absoluteFill} />
        <View accessibilityViewIsModal style={[styles.sheet, { maxHeight: height - insets.top - 24 }]}>
          <View style={styles.head}>
            <Text variant="caption" color="textMuted">{SAVE_ON.name}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={SAVE_ON.sheet.back} disabled={busy} onPress={close} hitSlop={10} style={styles.x}>
              <Feather name="x" size={20} color={colors.textPrimary} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.content}>
            {saving ? (
              // The saving first, large and in green, so the benefit reads at a glance.
              <View style={styles.hero} accessible accessibilityRole="header" accessibilityLabel={title}>
                <Text variant="caption" style={styles.kicker}>{t.youKeep}</Text>
                <Text maxFontSizeMultiplier={1.4} style={styles.saving} tabular>{rwf(offer.savingsMinor ?? "0")}</Text>
                <Text color="textSecondary">{t.keepBody(rwf(offer.totalMinor), n)}</Text>
                {/* Before and after: the one-transfer fee struck out, the parts' fee in bold. */}
                <View style={styles.compare} accessible accessibilityLabel={SAVE_ON.compare.spoken(rwf(offer.singleFeeMinor!), n, rwf(offer.plannedFeeMinor!), rwf(offer.savingsMinor ?? "0"))}>
                  <View style={styles.side}>
                    <Text variant="caption" color="textMuted">{SAVE_ON.compare.one}</Text>
                    <Text variant="heading" color="textMuted" style={styles.struck} tabular>{rwf(offer.singleFeeMinor!)}</Text>
                  </View>
                  <Feather name="arrow-right" size={18} color={colors.textMuted} />
                  <View style={[styles.side, styles.sideNew]}>
                    <Text variant="caption" color="textSecondary">{t.instead(n)}</Text>
                    <Text variant="heading" tabular>{rwf(offer.plannedFeeMinor!)}</Text>
                  </View>
                </View>
              </View>
            ) : (
              <>
                <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={styles.title}>{title}</Text>
                <Text color="textSecondary">{body}</Text>
              </>
            )}

            <View style={styles.section}>
              <Text variant="label" color="textMuted">{t.yourTransfers(n)}</Text>
              <View style={styles.parts}>
                {offer.parts.map((p, i) => (
                  <View key={p.index} style={[styles.part, i > 0 && styles.partLine]}>
                    <View style={styles.badge}><Text variant="caption" tabular>{p.index}</Text></View>
                    <Text variant="bodyStrong" style={styles.grow} tabular>{rwf(p.amountMinor)}</Text>
                    {p.feeMinor !== null ? (
                      <Text variant="caption" color="textMuted" tabular>{capacity && !exact ? SAVE_ON.partFeeUpTo(rwf(p.feeMinor)) : t.feeEach(rwf(p.feeMinor))}</Text>
                    ) : null}
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.note}>
              <Feather name="info" size={16} color={colors.textSecondary} />
              <Text variant="label" style={styles.grow}>{SAVE_ON.effort(n)}</Text>
            </View>
            {capacity && offer.plannedFeeMinor !== null && first !== null ? (
              <Text variant="caption" color="textSecondary">{(exact ? SAVE_ON.capacityFeeExact : SAVE_ON.capacityFee)(rwf(offer.plannedFeeMinor), rwf(first))}</Text>
            ) : null}
            {capacity ? <Text variant="caption" color="textSecondary">{SAVE_ON.limitsNote}</Text> : null}
            {offer.source ? (
              <Text variant="caption" color="textMuted" style={styles.small}>{SAVE_ON.source}: {offer.source.label}{offer.source.asOf ? SAVE_ON.verified(offer.source.asOf.slice(0, 10)) : ""}</Text>
            ) : null}
            <Pressable accessibilityRole="link" onPress={onLearnMore} hitSlop={8} style={styles.learn}>
              <Text variant="caption" style={styles.underline}>{SAVE_ON.learnMore}</Text>
            </Pressable>
            {problem ? <Text variant="label" color="attention" accessibilityRole="alert">{problem}</Text> : null}
          </ScrollView>
          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <Button label={busy ? SAVE_ON.working : t.split(n)} fullWidth loading={busy} onPress={onAccept} />
            {onSendOne ? <Button label={SAVE_ON.sheet.sendOne} variant="ghost" fullWidth disabled={busy} onPress={onSendOne} /> : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => StyleSheet.create({
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: { width: "100%", maxWidth: 480, alignSelf: "center", backgroundColor: c.background, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 24, paddingTop: 18 },
  x: { width: 44, height: 44, alignItems: "flex-end", justifyContent: "center" },
  content: { paddingHorizontal: 20, paddingBottom: 12, gap: 18 },
  title: { fontFamily: fonts.semibold, fontSize: 34, lineHeight: 40, letterSpacing: -0.6, color: c.textPrimary },
  // The saving card: tinted green, lifted with a soft shadow (a border carries it in night mode).
  hero: {
    backgroundColor: c.moneyPositiveBg, borderRadius: 24, borderCurve: "continuous", padding: 20, gap: 6,
    borderWidth: StyleSheet.hairlineWidth, borderColor: c.moneyPositive,
    shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 6,
  },
  kicker: { color: c.moneyPositive, textTransform: "uppercase", letterSpacing: 0.8 },
  saving: { fontFamily: fonts.semibold, fontSize: 48, lineHeight: 56, letterSpacing: -1.4, color: c.moneyPositive },
  compare: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 },
  side: { flex: 1, gap: 2, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 14, backgroundColor: c.background },
  sideNew: { borderWidth: 1.5, borderColor: c.textPrimary },
  struck: { textDecorationLine: "line-through" },
  section: { gap: 8 },
  parts: { borderRadius: 18, borderCurve: "continuous", backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.borderSubtle, paddingHorizontal: 14 },
  part: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52 },
  partLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.borderSubtle },
  badge: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: c.accentBg },
  note: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderRadius: 16, backgroundColor: c.accentBg },
  grow: { flex: 1, minWidth: 0 },
  small: { fontSize: 12, lineHeight: 16 },
  learn: { alignSelf: "flex-start", minHeight: 32, justifyContent: "center" },
  underline: { textDecorationLine: "underline" },
  footer: { paddingHorizontal: 24, paddingTop: 12, gap: 4 },
}));
