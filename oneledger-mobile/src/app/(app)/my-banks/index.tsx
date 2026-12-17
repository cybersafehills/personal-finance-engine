import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";

import { ProviderLogo } from "@/components/brand/ProviderLogo";
import { Button, Card, EmptyState, Screen, ScreenHeader, Text, TextField } from "@/components/ds";
import { PinButton } from "@/features/my-banks/PinButton";
import { usePins, type Pin } from "@/features/my-banks/pins";
import { BANK_KINDS, bankProviders, KIND_TITLES, searchProviders } from "@/features/my-banks/providers";
import { getDirectorySnapshot } from "@/features/ussd/queries";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

import { providerLogo } from "../../../../../web/shared/institutions";

// "My Banks": choose the bank or wallet you are paying with, then one of its USSD
// functions. Nothing here dials; a bank opens its own page.
export default function MyBanks() {
  const { data, loading, error, refresh } = useQuery(getDirectorySnapshot);
  const { pins, toggle } = usePins();
  const [query, setQuery] = useState("");

  const header = <ScreenHeader title="My Banks" subtitle="Choose your bank or Mobile Money to open its USSD menu." />;

  // Codes must be current before they are dialed, so without a connection the
  // pinned banks are only named.
  if (!data || data.cachedAt !== null) {
    return (
      <Screen>
        {header}
        {!data && loading ? (
          <Text variant="label" color="textMuted">Loading…</Text>
        ) : (
          <>
            <EmptyState
              title={data ? "You're offline" : (error ?? "Couldn't load your banks")}
              description={data ? "Connect to the internet to load your banks' USSD menus." : undefined}
              action={<Button label="Try again" variant="secondary" onPress={refresh} />}
            />
            {pins.length > 0 ? (
              <Section title="Pinned">
                {pins.map((p, i) => (
                  <Row key={p.slug} pin={p} first={i === 0} />
                ))}
              </Section>
            ) : null}
          </>
        )}
      </Screen>
    );
  }

  const all = bankProviders(data.codes);
  const found = searchProviders(all, query);
  const searching = query.trim() !== "";
  const pinned = (slug: string) => pins.some((p) => p.slug === slug);
  const mine = searching ? [] : pins.flatMap((p) => all.find((x) => x.slug === p.slug) ?? []);
  const sections = [
    { title: "Pinned", items: mine },
    // A pinned bank is listed once, at the top; a search looks through everything.
    ...BANK_KINDS.map((kind) => ({
      title: KIND_TITLES[kind],
      items: found.filter((p) => p.kind === kind && (searching || !pinned(p.slug))),
    })),
  ].filter((s) => s.items.length > 0);

  return (
    <Screen>
      {header}
      <TextField label="Search" value={query} onChangeText={setQuery} placeholder="Bank name or code" autoCapitalize="none" autoCorrect={false} returnKeyType="search" />
      {mine.length === 0 && !searching && all.length > 0 ? (
        <Text variant="label" color="textMuted">Tap the star next to the banks you use to keep them at the top.</Text>
      ) : null}
      {sections.length === 0 ? (
        <EmptyState
          title={searching ? "No matching bank" : "No banks yet"}
          description={searching ? "Try another name, or the code you usually dial." : "No bank codes are published yet. Check back soon."}
        />
      ) : null}
      {sections.map((section) => (
        <Section key={section.title} title={section.title}>
          {section.items.map((p, i) => (
            <Row
              key={p.slug}
              pin={p}
              first={i === 0}
              pinned={pinned(p.slug)}
              onPin={() => toggle(p)}
              onPress={() => router.push({ pathname: "/my-banks/[slug]", params: { slug: p.slug } })}
            />
          ))}
        </Section>
      ))}
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: space[2] }}>
      <Text variant="bodyStrong" accessibilityRole="header">{title}</Text>
      <Card style={{ paddingVertical: 0 }}>{children}</Card>
    </View>
  );
}

function Row({ pin, first, pinned = false, onPin, onPress }: { pin: Pin; first: boolean; pinned?: boolean; onPin?: () => void; onPress?: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", borderTopWidth: first ? 0 : 1, borderTopColor: colors.borderSubtle }}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={pin.name}
        accessibilityState={{ disabled: !onPress }}
        disabled={!onPress}
        onPress={onPress}
        style={{ flex: 1, minHeight: 64, flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[2] }}
      >
        <ProviderLogo logo={providerLogo(pin.slug)} name={pin.name} size={44} />
        <Text variant="bodyStrong" style={{ flex: 1 }}>{pin.name}</Text>
        {onPress ? <Feather name="chevron-right" size={18} color={colors.textMuted} /> : null}
      </Pressable>
      {onPin ? <PinButton name={pin.name} pinned={pinned} onPress={onPin} /> : null}
    </View>
  );
}
