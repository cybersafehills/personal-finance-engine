import Feather from "@expo/vector-icons/Feather";
import { useContext, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { Button, Text } from "@/components/ds";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

import { rwf } from "./format";
import { SAVE_ON } from "./messages";
import { SaveOnOfferCard } from "./SaveOnOfferCard";
import type { SaveOnOffer } from "./types";

/** One readable line above the keypad. It opens the full choice and never acts on its own. */
export function SaveOnBanner({ offer, onOpen }: { offer: SaveOnOffer; onOpen(): void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const capacity = offer.kind === "capacity";
  const title = capacity ? SAVE_ON.capacityTitle : SAVE_ON.savingTitle;
  const detail = capacity ? SAVE_ON.sheet.capacityDetail(offer.parts.length) : SAVE_ON.sheet.savingDetail(rwf(offer.savingsMinor ?? "0"));
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${detail}`} onPress={onOpen} style={({ pressed }) => [styles.banner, pressed && { opacity: 0.8 }]}>
      <View style={styles.grow}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="label" color="textSecondary">{detail}</Text>
      </View>
      <Feather name="chevron-up" size={20} color={colors.accent} />
    </Pressable>
  );
}

/**
 * The whole suggestion, over the keypad, with room to read it. Scrolls on short phones
 * and with large text. Closing it changes nothing about the payment.
 */
export function SaveOnSheet({
  offer,
  visible,
  busy,
  problem,
  onAccept,
  onSendOne,
  onClose,
  onLearnMore,
  variant,
  header,
}: {
  variant?: "bars" | "numbers";
  /** Pinned above the suggestion; used by the design comparison. */
  header?: ReactNode;
  offer: SaveOnOffer;
  visible: boolean;
  busy: boolean;
  problem?: string | null;
  onAccept(): void;
  /** Only where one transfer is possible; never offered above the network's limit. */
  onSendOne?: () => void;
  onClose(): void;
  onLearnMore(): void;
}) {
  const styles = useStyles();
  const { height } = useWindowDimensions();
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0 };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => { if (!busy) onClose(); }}>
      <View style={styles.scrim}>
        <View accessibilityViewIsModal style={[styles.sheet, { maxHeight: height - insets.top - 24 }]}>
          {header ? <View style={styles.header}>{header}</View> : null}
          <ScrollView contentContainerStyle={styles.content}>
            <SaveOnOfferCard variant={variant} offer={offer} busy={busy} onAccept={onAccept} onLearnMore={onLearnMore} />
            {problem ? <Text variant="label" color="attention" accessibilityRole="alert">{problem}</Text> : null}
          </ScrollView>
          {/* Pinned, so the way out is always in reach. */}
          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space[3]) }]}>
            {onSendOne ? <Button label={SAVE_ON.sheet.sendOne} variant="secondary" fullWidth disabled={busy} onPress={onSendOne} /> : null}
            <Button label={SAVE_ON.sheet.back} variant="ghost" fullWidth disabled={busy} onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  banner: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 56, paddingHorizontal: space[4], paddingVertical: space[2], borderRadius: radii.card, borderWidth: 1.5, borderColor: c.accent, backgroundColor: c.accentBg },
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { width: "100%", maxWidth: 480, alignSelf: "center", backgroundColor: c.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: "hidden" },
  content: { padding: space[4] },
  header: { paddingHorizontal: space[4], paddingTop: space[3] },
  footer: { paddingHorizontal: space[4], paddingTop: space[2], gap: space[2], borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.borderSubtle },
}));
