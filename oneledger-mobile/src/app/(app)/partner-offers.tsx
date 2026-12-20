import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Button, Chip, EmptyState, Screen, ScreenHeader, Text, TextField } from "@/components/ds";
import { OfferViewCounter, PartnerOfferBar, PartnerPreviewNotice, PartnerSquareCard, PartnerWideCard } from "@/features/partners/PartnerOfferCard";
import { usePartnerPreview } from "@/features/partners/PartnerPreviewProvider";
import { lookup, useMessages } from "@/i18n/messages";
import { eligiblePreviewOffers, PARTNER_CATEGORIES, type PartnerCategory, type PartnerOffer } from "@/features/partners/model";
type Row = { key: string; kind: "wide" | "square" | "bar"; offers: PartnerOffer[] };
/** Lays offers out in the approved creative sizes, in a repeating rhythm: one wide banner, a pair of half-width squares, then slim bars. */
function layoutOffers(offers: PartnerOffer[]): Row[] {
  const pattern: { kind: Row["kind"]; take: number }[] = [{ kind: "wide", take: 1 }, { kind: "square", take: 2 }, { kind: "bar", take: 1 }, { kind: "bar", take: 1 }];
  const rows: Row[] = [];
  for (let i = 0, step = 0; i < offers.length; step++) {
    const { kind, take } = pattern[step % pattern.length];
    rows.push({ key: `${step}-${offers[i].id}`, kind, offers: offers.slice(i, i + take) });
    i += take;
  }
  return rows;
}
export default function PartnerOffers() {
  const { state, today, mode, catalog } = usePartnerPreview();
  const m = useMessages().growth.partners;
  const [category, setCategory] = useState<PartnerCategory | "All">("All");
  const [search, setSearch] = useState("");
  if (mode === "off") return <Screen><ScreenHeader title={m.offersTitle}/><EmptyState title={m.noneTitle} description={m.noneBody}/></Screen>;
  const query = search.trim().toLowerCase();
  const offers = eligiblePreviewOffers(state, today, catalog).filter(offer => (category === "All" || offer.category === category) && (!query || `${offer.brand} ${offer.title} ${offer.category} ${lookup(m.categories, offer.category) ?? ""}`.toLowerCase().includes(query)));
  return <Screen><ScreenHeader title={m.offersTitle} subtitle={m.offersSub} action={<Button label={m.preferences} size="sm" variant="ghost" onPress={() => router.push("/partner-preferences")}/>}/><PartnerPreviewNotice/>
    <TextField compact label={m.searchLabel} placeholder={m.searchPlaceholder} value={search} onChangeText={setSearch} autoCapitalize="none"/>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{(["All", ...PARTNER_CATEGORIES] as const).map(item => <Chip key={item} label={item === "All" ? m.all : lookup(m.categories, item) ?? item} selected={category === item} onPress={() => setCategory(item)}/>)}</View>
    {layoutOffers(offers).map(row => row.kind === "wide" ? <PartnerWideCard key={row.key} offer={row.offers[0]}/>
      : row.kind === "square" ? <View key={row.key} style={{ flexDirection: "row", gap: 10 }}>{row.offers.map(offer => <View key={offer.id} style={{ flex: 1 }}><PartnerSquareCard offer={offer}/></View>)}{row.offers.length === 1 ? <View style={{ flex: 1 }}/> : null}</View>
      : <PartnerOfferBar key={row.key} offer={row.offers[0]}/>)}
    <OfferViewCounter offerIds={offers.map(offer => offer.id)}/>
    {!offers.length ? <EmptyState title={m.noMatch} description={m.noMatchBody} action={<Button label={m.reviewPreferences} variant="secondary" onPress={() => router.push("/partner-preferences")}/>}/> : null}
    <Text variant="caption" color="textMuted">{m.paidNote}</Text>
  </Screen>;
}
