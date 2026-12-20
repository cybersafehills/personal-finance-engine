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
 * Minimal's Save On choice: the saving in one large figure, a plain comparison, the parts,
 * and the two ways forward at the bottom. Same facts as the Classic card (the effort, the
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
            <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={styles.title}>{title}</Text>
            <Text color="textSecondary">{body}</Text>

            {!capacity && offer.singleFeeMinor && offer.plannedFeeMinor ? (
              <View style={styles.rows} accessible accessibilityLabel={SAVE_ON.compare.spoken(rwf(offer.singleFeeMinor), n, rwf(offer.plannedFeeMinor), rwf(offer.savingsMinor ?? "0"))}>
                <Row left={SAVE_ON.compare.one} right={t.oneFee(rwf(offer.singleFeeMinor))} muted />
                <Row left={t.transfers(n)} right={t.fees(rwf(offer.plannedFeeMinor))} />
              </View>
            ) : null}

            <View style={!capacity && offer.singleFeeMinor && offer.plannedFeeMinor ? undefined : styles.rows}>
              {offer.parts.map((p) => (
                <Row key={p.index} left={t.transferRow(p.index, rwf(p.amountMinor))} right={p.feeMinor !== null ? (capacity && !exact ? SAVE_ON.partFeeUpTo(rwf(p.feeMinor)) : rwf(p.feeMinor)) : ""} muted />
              ))}
            </View>

            <Text variant="label">{SAVE_ON.effort(n)}</Text>
            {capacity && offer.plannedFeeMinor !== null && first !== null ? (
              <Text variant="caption" color="textSecondary">{(exact ? SAVE_ON.capacityFeeExact : SAVE_ON.capacityFee)(rwf(offer.plannedFeeMinor), rwf(first))}</Text>
            ) : null}
            {capacity ? <Text variant="caption" color="textSecondary">{SAVE_ON.limitsNote}</Text> : null}
            {offer.source ? (
              <Text variant="caption" color="textMuted">{SAVE_ON.source}: {offer.source.label}{offer.source.asOf ? SAVE_ON.verified(offer.source.asOf.slice(0, 10)) : ""}</Text>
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

function Row({ left, right, muted = false }: { left: string; right: string; muted?: boolean }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <Text variant="label" color={muted ? "textSecondary" : "textPrimary"} style={styles.grow}>{left}</Text>
      <Text variant="label" color={muted ? "textSecondary" : "textPrimary"} tabular>{right}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => StyleSheet.create({
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: { width: "100%", maxWidth: 480, alignSelf: "center", backgroundColor: c.background, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 24, paddingTop: 18 },
  x: { width: 44, height: 44, alignItems: "flex-end", justifyContent: "center" },
  content: { paddingHorizontal: 24, paddingBottom: 12, gap: 14 },
  title: { fontFamily: fonts.semibold, fontSize: 34, lineHeight: 40, letterSpacing: -0.6, color: c.textPrimary },
  rows: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.borderSubtle },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.borderSubtle },
  grow: { flex: 1, minWidth: 0 },
  learn: { alignSelf: "flex-start", minHeight: 32, justifyContent: "center" },
  underline: { textDecorationLine: "underline" },
  footer: { paddingHorizontal: 24, paddingTop: 12, gap: 4 },
}));
