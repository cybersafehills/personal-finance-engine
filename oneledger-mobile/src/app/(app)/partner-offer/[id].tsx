import Feather from "@expo/vector-icons/Feather";
import { router, useLocalSearchParams } from "expo-router";
import { useState, type ComponentProps } from "react";
import { Pressable, View } from "react-native";
import { Button, Card, EmptyState, Screen, ScreenHeader, Text } from "@/components/ds";
import { formatEnds } from "@/features/partners/brand";
import { OfferActions } from "@/features/partners/OfferActions";
import { BrandMark, OfferHero, useOfferLook } from "@/features/partners/OfferVisuals";
import { PartnerPreviewNotice } from "@/features/partners/PartnerOfferCard";
import { usePartnerPreview } from "@/features/partners/PartnerPreviewProvider";
import { eligiblePreviewOffers, isExampleOffer, sponsorLabel, type PartnerOffer } from "@/features/partners/model";
import { useTheme } from "@/theme/ThemeProvider";

type Icon = ComponentProps<typeof Feather>["name"];
function Fact({ icon, label, value }: { icon: Icon; label: string; value: string }) {
  const { colors } = useTheme();
  return <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
    <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" }}><Feather name={icon} size={18} color={colors.textSecondary}/></View>
    <View style={{ flex: 1, gap: 2 }}><Text variant="caption" color="textMuted">{label}</Text><Text variant="body">{value}</Text></View>
  </View>;
}

function OfferPage({ offer }: { offer: PartnerOffer }) {
  const { state, hideBrand } = usePartnerPreview();
  const { colors } = useTheme();
  const look = useOfferLook(offer);
  const [termsOpen, setTermsOpen] = useState(false);
  const example = isExampleOffer(offer);
  return <Screen><ScreenHeader title="Offer"/><PartnerPreviewNotice/>
    <View style={{ borderRadius: 24, overflow: "hidden", borderCurve: "continuous" }}><OfferHero offer={offer}/></View>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <BrandMark offer={offer} size={44} look={look}/>
      <View style={{ flex: 1 }}><Text variant="heading" numberOfLines={1}>{offer.brand}</Text><Text variant="caption" color="textMuted">{sponsorLabel(offer)} · {offer.category}</Text></View>
    </View>
    <View style={{ gap: 8 }}>
      <Text variant="title" accessibilityRole="header" style={{ fontSize: 26, lineHeight: 32 }}>{offer.title}</Text>
      <Text variant="body" color="textSecondary" style={{ fontSize: 17, lineHeight: 25 }}>{offer.benefit}</Text>
    </View>
    <OfferActions offer={offer} look={look}/>
    <Card style={{ gap: 16, paddingVertical: 16 }}>
      <Text variant="heading">At a glance</Text>
      <Fact icon="check-circle" label="Who it is for" value={offer.eligibility}/>
      <Fact icon="calendar" label={example ? "Example offer ends" : "Valid until"} value={formatEnds(offer.endsOn)}/>
      <Fact icon="map-pin" label="Available in" value={`${offer.country} · ${offer.language}`}/>
    </Card>
    {offer.financialDisclosure ? <Card style={{ gap: 6, backgroundColor: colors.background }}>
      <Text variant="bodyStrong">Financial promotion disclosure</Text>
      <Text variant="label" color="textSecondary">{offer.financialDisclosure}</Text>
    </Card> : null}
    <Card style={{ gap: 8 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: termsOpen }} accessibilityLabel="Offer terms" onPress={() => setTermsOpen(open => !open)} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 }}>
        <Text variant="heading">Offer terms</Text><Feather name={termsOpen ? "chevron-up" : "chevron-down"} size={20} color={colors.textSecondary}/>
      </Pressable>
      <Text variant="label" color="textSecondary" numberOfLines={termsOpen ? undefined : 3}>{offer.terms}</Text>
      {termsOpen ? null : <Text variant="caption" color="textMuted">Tap Offer terms to read them in full.</Text>}
    </Card>
    <Card style={{ gap: 8 }}>
      <Text variant="heading">Why this offer?</Text>
      <Text variant="label" color="textSecondary">{state.interests.includes(offer.category) ? `You selected ${offer.category} as an interest.` : example ? "The chosen country and language match this example." : "It matches your country and language."} Your balance and financial records were not used.</Text>
      <Button label="Change preferences" variant="ghost" size="sm" onPress={() => router.push("/partner-preferences")}/>
    </Card>
    <Text variant="caption" color="textMuted">A paid placement is not a OneLedger recommendation or a product guarantee.</Text>
    <Button label="Hide this brand" variant="ghost" onPress={() => { hideBrand(offer.brandId); router.replace("/partner-offers"); }}/>
  </Screen>;
}

export default function PartnerOfferDetail() {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const offerId = Array.isArray(id) ? id[0] : id;
  const { state, today, mode, catalog } = usePartnerPreview();
  const offer = eligiblePreviewOffers(state, today, catalog).find(item => item.id === offerId);
  if (mode === "off" || !offer) return <Screen><ScreenHeader title="Partner offer"/><EmptyState title="This offer is unavailable" description="It may have ended, been hidden, or no longer match your context." action={<Button label="Browse offers" variant="secondary" onPress={() => router.replace("/partner-offers")}/>}/></Screen>;
  return <OfferPage offer={offer}/>;
}
