import Feather from "@expo/vector-icons/Feather";
import { useFocusEffect } from "expo-router";
import { useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Animated, Easing, Modal, ScrollView, Share, StyleSheet, View } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { Button, Text } from "@/components/ds";
import { formatDateTime } from "@/lib/kigali-time";
import { useMotionReduced } from "@/motion/preferences";
import { haptic } from "@/motion/haptics";
import { radii, space } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

import { CategoryChips } from "./CategoryChips";
import { phaseCopy } from "./status";
import { useMessages } from "@/i18n/messages";

// A confirmation is felt once per payment, however often its screen returns.
const felt = new Set<string>();

/**
 * The pop-up for a payment that went through: a tick that springs in, who and how
 * much, and where to file it. It is only ever shown in the success phase, and it
 * keeps the difference between "Money sent" (the provider's message confirmed it)
 * and "Marked as sent" (you said so). It lists only what the payment record holds.
 */
export function SuccessSheet({ intent, amount, recipient, number, onDone, children }: {
  intent: { id: string; state: string; verified: boolean; updatedAt: string };
  amount: string;
  recipient: string | null;
  number: string | null;
  onDone(): void;
  /** Extra content, such as a Save On plan's next part. */
  children?: ReactNode;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useContext(SafeAreaInsetsContext);
  const m = useMessages().pay;
  const copy = phaseCopy("success", intent, amount, recipient);
  const [pop] = useState(() => new Animated.Value(0));
  const [halo] = useState(() => new Animated.Value(0));
  const [open, setOpen] = useState(true);
  // A native modal stays above whatever is pushed next (the "More" categories, the next
  // Save On part), so it closes when this screen is left and returns with it.
  const [dismissed, setDismissed] = useState(false);
  useFocusEffect(useCallback(() => {
    setOpen(true);
    return () => setOpen(false);
  }, []));
  const reduced = useMotionReduced();

  useEffect(() => {
    if (reduced) {
      pop.setValue(1);
      halo.setValue(1);
      return;
    }
    Animated.parallel([
      Animated.spring(pop, { toValue: 1, friction: 4, tension: 110, delay: 150, useNativeDriver: true }),
      Animated.timing(halo, { toValue: 1, duration: 900, delay: 250, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]).start();
  }, [pop, halo, reduced]);

  // Only what the provider confirmed: your own "I sent it" gets no success buzz.
  useEffect(() => {
    if (!intent.verified || felt.has(intent.id)) return;
    felt.add(intent.id);
    haptic("success");
  }, [intent.id, intent.verified]);

  const done = () => {
    setDismissed(true);
    onDone();
  };
  const rows: [string, string][] = [
    [m.success.status, intent.verified ? m.success.confirmed : m.success.marked],
    [m.success.date, formatDateTime(intent.updatedAt)],
    ...(recipient ? ([[m.success.to, recipient]] as [string, string][]) : []),
    ...(number ? ([[m.success.number, number]] as [string, string][]) : []),
  ];

  async function share() {
    // A summary in the payer's words, not a provider receipt.
    const lines = [m.success.row(copy.title, amount), ...rows.map(([k, v]) => m.success.row(k, v)), m.success.sharedFrom];
    await Share.share({ message: lines.join("\n") }).catch(() => undefined);
  }

  return (
    <Modal visible={open && !dismissed} transparent animationType={reduced ? "none" : "slide"} onRequestClose={done}>
      <View style={styles.scrim}>
        <View style={[styles.sheet, { paddingBottom: Math.max(insets?.bottom ?? 0, 16) }]} accessibilityViewIsModal>
          <View style={styles.markWrap}>
            <Animated.View style={[styles.halo, !intent.verified && styles.haloNeutral, { opacity: halo.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 0.55] }), transform: [{ scale: halo.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.25] }) }] }]} />
            <Animated.View testID={intent.verified ? "status-tick" : "status-self-confirmed"} style={[styles.mark, !intent.verified && styles.selfConfirmed, { transform: [{ scale: pop }, { rotate: pop.interpolate({ inputRange: [0, 1], outputRange: [intent.verified ? "-35deg" : "0deg", "0deg"] }) }] }]}>
              <Feather name={intent.verified ? "check" : "user"} size={44} color={intent.verified ? colors.onSolid : colors.textMuted} />
            </Animated.View>
          </View>
          <ScrollView contentContainerStyle={styles.body}>
            <View accessibilityRole="summary" accessibilityLiveRegion="polite" style={{ alignItems: "center", gap: space[1] }}>
              <Text variant="heading" accessibilityRole="header">{copy.title}</Text>
              <Text variant="hero" tabular adjustsFontSizeToFit numberOfLines={1}>{amount}</Text>
              <Text variant="label" color="textMuted" style={{ textAlign: "center" }}>{copy.body}</Text>
            </View>
            <View style={styles.rows}>
              {rows.map(([label, value]) => (
                <View key={label} style={styles.line}>
                  <Text variant="label" color="textMuted">{label}</Text>
                  <Text variant="label" style={styles.value}>{value}</Text>
                </View>
              ))}
            </View>
            <CategoryChips intentId={intent.id} onLeave={() => setOpen(false)} />
            {children}
          </ScrollView>
          <View style={styles.buttons}>
            <View style={{ flex: 1 }}><Button label={m.success.share} variant="secondary" fullWidth onPress={() => void share()} /></View>
            <View style={{ flex: 1 }}><Button label={m.common.done} fullWidth onPress={done} /></View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { maxHeight: "88%", backgroundColor: colors.surface, borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingHorizontal: 20 },
  markWrap: { alignSelf: "center", width: 96, height: 96, marginTop: -48, marginBottom: 4, alignItems: "center", justifyContent: "center" },
  halo: { position: "absolute", width: 120, height: 120, borderRadius: radii.pill, backgroundColor: colors.moneyPositiveBg },
  mark: { width: 88, height: 88, borderRadius: radii.pill, alignItems: "center", justifyContent: "center", backgroundColor: colors.moneyPositiveSolid, borderWidth: 5, borderColor: colors.surface },
  selfConfirmed: { backgroundColor: colors.surface, borderWidth: 3, borderColor: colors.borderStrong },
  haloNeutral: { backgroundColor: colors.background },
  body: { gap: space[4], paddingTop: space[2], paddingBottom: space[4] },
  rows: { gap: space[2], borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.borderSubtle, paddingVertical: space[3] },
  line: { flexDirection: "row", justifyContent: "space-between", gap: space[3] },
  value: { flexShrink: 1, textAlign: "right" },
  buttons: { flexDirection: "row", gap: space[3], paddingTop: space[2] },
}));
