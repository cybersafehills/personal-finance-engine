import { useState } from "react";
import { ScrollView, View } from "react-native";

import { LogoChoice } from "@/components/brand/LogoChoice";
import { ProviderLogo } from "@/components/brand/ProviderLogo";
import { Button, Card, Text } from "@/components/ds";
import { space } from "@/theme/tokens";

import { groupProviders, providerLogo, shortProviderName } from "../../../../web/shared/institutions";

export type DirectoryProvider = { slug: string; name: string };

/**
 * "Who do you want to use?" by logo. A single sideways row to start with, so the
 * services below stay in view; "See all" opens every provider under headings.
 */
export function ProviderPicker({ providers, onPick }: { providers: DirectoryProvider[]; onPick(slug: string): void }) {
  const [all, setAll] = useState(false);
  if (providers.length === 0) return null;
  const groups = groupProviders(providers, (p) => p.slug);
  const tile = (p: DirectoryProvider) => (
    <LogoChoice key={p.slug} logo={providerLogo(p.slug)} name={shortProviderName(p.name)} label={p.name} onPress={() => onPick(p.slug)} />
  );
  return (
    <View style={{ gap: space[1] }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text variant="bodyStrong" accessibilityRole="header">Choose a provider</Text>
        <Button label={all ? "Show less" : "See all"} accessibilityLabel={all ? "Show fewer providers" : "See all providers"} accessibilityState={{ expanded: all }} size="sm" variant="ghost" onPress={() => setAll(!all)} />
      </View>
      {all ? groups.map((g) => (
        <View key={g.id} style={{ gap: space[1] }}>
          <Text variant="caption" color="textMuted">{g.label}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>{g.providers.map(tile)}</View>
        </View>
      )) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>{groups.flatMap((g) => g.providers).map(tile)}</ScrollView>
      )}
    </View>
  );
}

/** The provider being browsed, with how many services it has and a way back to all of them. */
export function ChosenProvider({ provider, count, onClear }: { provider: DirectoryProvider; count: number; onClear(): void }) {
  return (
    <Card style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
      <ProviderLogo logo={providerLogo(provider.slug)} name={provider.name} size={56} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="bodyStrong" accessibilityLiveRegion="polite">{provider.name}</Text>
        <Text variant="caption" color="textMuted">{`${count} ${count === 1 ? "service" : "services"}`}</Text>
      </View>
      {/* The button pins itself to the top of a row; the wrapper centres it. */}
      <View><Button label="All providers" size="sm" variant="ghost" onPress={onClear} /></View>
    </Card>
  );
}
