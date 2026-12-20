import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useContext } from "react";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Text } from "@/components/ds";
import { lookup, useMessages } from "@/i18n/messages";
import { useMotionReduced } from "@/motion/preferences";
import { useTheme } from "@/theme/ThemeProvider";
import { formatEnds } from "./brand";
import { usePartnerPreview } from "./context";
import { OfferActions } from "./OfferActions";
import { BrandMark, OfferHero, useOfferLook } from "./OfferVisuals";
import { isExampleOffer, type PartnerOffer } from "./model";

/** The quick look: opens over whatever screen the ad was tapped on, with a small way through to the full page. */
export function PartnerOfferSheet() {
  const { activeOffer } = usePartnerPreview();
  return activeOffer ? <Sheet offer={activeOffer}/> : null;
}

function Sheet({ offer }: { offer: PartnerOffer }) {
  const { closeOffer } = usePartnerPreview();
  const { colors } = useTheme();
  const m = useMessages().growth.partners;
  const look = useOfferLook(offer);
  const insets = useContext(SafeAreaInsetsContext);
  const reduced = useMotionReduced();
  const fullPage = () => { closeOffer(); router.push({ pathname: "/partner-offer/[id]", params: { id: offer.id } }); };
  return <Modal visible transparent animationType={reduced ? "none" : "slide"} statusBarTranslucent onRequestClose={closeOffer}>
    <View style={styles.root}>
      <Pressable accessibilityRole="button" accessibilityLabel={m.closeOffer} onPress={closeOffer} style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.5)" }]}/>
      <View accessibilityViewIsModal testID="partner-offer-sheet" style={[styles.sheet, { backgroundColor: colors.surface }]}>
        <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: (insets?.bottom ?? 0) + 20 }}>
          <View>
            <OfferHero offer={offer}/>
            <Pressable accessibilityRole="button" accessibilityLabel={m.close} onPress={closeOffer} hitSlop={6} style={styles.close}><Feather name="x" size={20} color="rgb(255,255,255)"/></Pressable>
          </View>
          <View style={styles.body}>
            <View style={styles.brandRow}>
              <BrandMark offer={offer} size={32} look={look}/>
              <Text variant="label" color="textSecondary" style={{ flex: 1 }} numberOfLines={1}>{offer.brand} · {lookup(m.categories, offer.category) ?? offer.category}</Text>
            </View>
            <Text variant="title" accessibilityRole="header">{offer.title}</Text>
            <Text variant="body" color="textSecondary">{offer.benefit}</Text>
            <View style={[styles.facts, { backgroundColor: colors.background }]}>
              <View style={styles.fact}><Feather name="check-circle" size={16} color={colors.textSecondary}/><Text variant="label" color="textSecondary" style={{ flex: 1 }}>{offer.eligibility}</Text></View>
              <View style={styles.fact}><Feather name="calendar" size={16} color={colors.textSecondary}/><Text variant="label" color="textSecondary" style={{ flex: 1 }}>{isExampleOffer(offer) ? m.exampleEnds : m.validUntil} {formatEnds(offer.endsOn)}</Text></View>
            </View>
            {offer.financialDisclosure ? <View style={[styles.facts, { backgroundColor: colors.background }]}><Text variant="caption" color="textSecondary">{m.disclosure}</Text><Text variant="label" color="textSecondary">{offer.financialDisclosure}</Text></View> : null}
            <OfferActions offer={offer} look={look}/>
            <Pressable accessibilityRole="button" accessibilityLabel={m.readFull} onPress={fullPage} style={({ pressed }) => [styles.more, { borderColor: colors.borderStrong, opacity: pressed ? 0.7 : 1 }]}>
              <Text variant="label" color="textSecondary">{m.readFull}</Text><Feather name="chevron-right" size={16} color={colors.textSecondary}/>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  sheet: { maxHeight: "92%", borderTopLeftRadius: 28, borderTopRightRadius: 28, borderCurve: "continuous", overflow: "hidden" },
  close: { position: "absolute", right: 12, top: 12, width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" },
  body: { padding: 20, gap: 14 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  facts: { borderRadius: 16, padding: 14, gap: 10 },
  fact: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  more: { alignSelf: "center", minHeight: 36, borderWidth: 1, borderRadius: 18, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 4 },
});
