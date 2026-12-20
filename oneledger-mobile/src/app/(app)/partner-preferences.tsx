import { router } from "expo-router";
import { View } from "react-native";
import { Button, Card, Chip, Screen, ScreenHeader, Text } from "@/components/ds";
import { MenuGroup, MenuRow } from "@/features/settings/MenuUI";
import { lookup, useMessages } from "@/i18n/messages";
import { usePartnerPreview } from "@/features/partners/PartnerPreviewProvider";
import { PARTNER_CATEGORIES } from "@/features/partners/model";
import { PartnerPreviewNotice } from "@/features/partners/PartnerOfferCard";
export default function PartnerPreferences() {
  const { state, update, unhideBrand, mode, catalog } = usePartnerPreview();
  const m = useMessages().growth.partners;
  if (mode === "off") return <Screen><ScreenHeader title={m.prefsTitle}/><Text>{m.prefsOff}</Text></Screen>;
  return <Screen><ScreenHeader title={m.prefsTitle} subtitle={m.prefsSub}/><PartnerPreviewNotice/>
    <MenuGroup><MenuRow label={m.homePromotions} hint={m.homePromotionsHint} icon="home" toggle={state.homeEnabled} onToggle={next => update({ homeEnabled: next })}/></MenuGroup>
    <Card style={{ gap: 10 }}><Text variant="heading">{m.interests}</Text><Text variant="label" color="textSecondary">{m.interestsHelp}</Text><View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{PARTNER_CATEGORIES.map(item => <Chip key={item} label={lookup(m.categories, item) ?? item} selected={state.interests.includes(item)} onPress={() => update({ interests: state.interests.includes(item) ? state.interests.filter(category => category !== item) : [...state.interests, item] })}/>)}</View></Card>
    <Card style={{ gap: 10 }}><Text variant="heading">{m.countryLanguage}</Text><Text variant="label" color="textSecondary">{m.countryLanguageHelp}</Text><View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{(["English", "Kinyarwanda"] as const).map(language => <Chip key={language} label={lookup(m.languages, language) ?? language} selected={state.language === language} onPress={() => update({ language })}/>)}</View></Card>
    <Card style={{ gap: 10 }}><Text variant="heading">{m.hiddenBrands}</Text>{!state.hiddenBrands.length ? <Text variant="label" color="textSecondary">{m.noHidden}</Text> : state.hiddenBrands.map(id => <View key={id} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}><Text variant="label" style={{ flex: 1 }}>{catalog.find(offer => offer.brandId === id)?.brand ?? m.partnerBrand}</Text><Button label={m.unhide} accessibilityLabel={m.unhideBrand(catalog.find(offer => offer.brandId === id)?.brand ?? m.brandWord)} size="sm" variant="ghost" onPress={() => unhideBrand(id)}/></View>)}</Card>
    <Text variant="caption" color="textMuted">{m.criteria}</Text>
    <Button label={m.viewOffers} variant="secondary" fullWidth onPress={() => router.navigate("/partner-offers")}/>
  </Screen>;
}
