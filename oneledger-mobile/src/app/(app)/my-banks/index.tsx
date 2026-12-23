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
import { useMessages } from "@/i18n/messages";
import { formatDateTime } from "@/lib/kigali-time";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

import { providerLogo } from "../../../../../web/shared/institutions";

// "My Banks": choose the bank or wallet you are paying with, then one of its USSD
// functions. Nothing here dials; a bank opens its own page.
export default function MyBanks() {
  const { data, loading, error, refresh } = useQuery(getDirectorySnapshot);
  const { pins, toggle } = usePins();
  const [query, setQuery] = useState("");
  const t = useMessages().spaces.banks;

  const header = <ScreenHeader title={t.title} subtitle={t.subtitle} />;

  // Offline with nothing saved (or a copy older than seven days): the pinned banks are only named.
  if (!data || (data.cachedAt !== null && data.codes.length === 0)) {
    return (
      <Screen>
        {header}
        {!data && loading ? (
          <Text variant="label" color="textMuted">{t.loading}</Text>
        ) : (
          <>
            <EmptyState
              title={data ? t.offline : (error ?? t.loadFailed)}
              description={data ? t.offlineBody : undefined}
              action={<Button label={t.tryAgain} variant="secondary" onPress={refresh} />}
            />
            {pins.length > 0 ? (
              <Section title={t.pinned}>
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
    { title: t.pinned, items: mine },
    // A pinned bank is listed once, at the top; a search looks through everything.
    ...BANK_KINDS.map((kind) => ({
      title: KIND_TITLES[kind],
      items: found.filter((p) => p.kind === kind && (searching || !pinned(p.slug))),
    })),
  ].filter((s) => s.items.length > 0);

  return (
    <Screen>
      {header}
      {data.cachedAt !== null ? <Text variant="label" color="textSecondary">{t.offlineSaved(formatDateTime(new Date(data.cachedAt).toISOString()))}</Text> : null}
      <TextField label={t.search} value={query} onChangeText={setQuery} placeholder={t.searchPlaceholder} autoCapitalize="none" autoCorrect={false} returnKeyType="search" />
      {mine.length === 0 && !searching && all.length > 0 ? (
        <Text variant="label" color="textMuted">{t.starHint}</Text>
      ) : null}
      {sections.length === 0 ? (
        <EmptyState
          title={searching ? t.noMatch : t.noBanks}
          description={searching ? t.tryAnother : t.noneYet}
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
