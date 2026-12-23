import Feather from "@expo/vector-icons/Feather";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, Share, View } from "react-native";

import { ProviderLogo } from "@/components/brand/ProviderLogo";
import { Button, Card, EmptyState, Screen, ScreenHeader, Text } from "@/components/ds";
import { PinButton } from "@/features/my-banks/PinButton";
import { usePins } from "@/features/my-banks/pins";
import { bankProviders, functionLabel, hasMainMenu, needsDetails } from "@/features/my-banks/providers";
import { openDialer } from "@/features/ussd/dial";
import { DirectoryPreferences } from "@/features/ussd/DirectoryPreferences";
import { getDirectorySnapshot } from "@/features/ussd/queries";
import type { ServiceCodeListItem } from "@/features/ussd/types";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { formatDateTime } from "@/lib/kigali-time";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

import { providerLogo } from "../../../../../web/shared/institutions";

// One bank's USSD functions. A tap opens the phone's dialer with the code; the
// user presses call and the bank's own menu takes over. Nothing dials by itself,
// and an opened dialer is never reported as a payment.
export default function MyBank() {
  const { colors } = useTheme();
  const t = useMessages().spaces.banks;
  const { slug } = useLocalSearchParams<{ slug?: string }>();
  const { data, loading, error, refresh } = useQuery(getDirectorySnapshot);
  const { pins, toggle } = usePins();
  // The code whose dialer wouldn't open, offered for sharing instead.
  const [failed, setFailed] = useState<ServiceCodeListItem | null>(null);

  const offline = data !== null && data.cachedAt !== null && data.codes.length === 0;
  const provider = data ? bankProviders(data.codes).find((p) => p.slug === slug) : undefined;

  if (!provider) {
    return (
      <Screen>
        <ScreenHeader title={t.title} />
        {!data && loading ? (
          <Text variant="label" color="textMuted">{t.loading}</Text>
        ) : (
          <EmptyState
            title={offline ? t.offline : data ? t.notFound : (error ?? t.loadBankFailed)}
            description={offline ? t.offlineBankBody : undefined}
            action={<Button label={t.tryAgain} variant="secondary" onPress={refresh} />}
          />
        )}
      </Screen>
    );
  }

  const openDetails = (code: ServiceCodeListItem) => router.push({ pathname: "/ussd/[slug]", params: { slug: code.slug } });

  async function use(code: ServiceCodeListItem) {
    if (needsDetails(code)) return openDetails(code);
    setFailed(null);
    if (!(await openDialer(code.template, code.id))) setFailed(code);
  }

  return (
    <Screen>
      <ScreenHeader title={t.title} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
        <ProviderLogo logo={providerLogo(provider.slug)} name={provider.name} size={56} />
        <Text variant="title" accessibilityRole="header" style={{ flex: 1 }}>{provider.name}</Text>
        <PinButton name={provider.name} pinned={pins.some((p) => p.slug === provider.slug)} onPress={() => toggle(provider)} />
      </View>
      <Text variant="label" color="textSecondary">
        {t.mustBeActive(provider.kind === "mno", provider.name)}
      </Text>
      {data?.cachedAt ? <Text variant="label" color="textSecondary">{t.offlineSaved(formatDateTime(new Date(data.cachedAt).toISOString()))}</Text> : null}

      {failed ? (
        <Card style={{ gap: space[2] }}>
          <Text variant="label" color="attention" accessibilityRole="alert">{t.dialFailed(failed.template)}</Text>
          <Button label={t.share} variant="secondary" fullWidth onPress={() => void Share.share({ message: failed.template }).catch(() => undefined)} />
        </Card>
      ) : null}

      {provider.functions.map((code) => {
        const label = functionLabel(code, provider);
        const details = needsDetails(code);
        return (
          <Card key={code.id} style={{ gap: space[2] }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={details ? label : `${label}, ${code.template}`}
              accessibilityHint={details ? t.detailsHint : t.dialHint}
              onPress={() => void use(code)}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 48, opacity: pressed ? 0.6 : 1 })}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong">{label}</Text>
                <Text variant="label" color="textMuted">{details ? t.detailsFirst : code.template}</Text>
              </View>
              <Feather name={details ? "chevron-right" : "phone"} size={20} color={colors.accent} />
            </Pressable>
            {!code.verified ? <Text variant="caption" color="attention">{t.notVerified}</Text> : null}
            {code.cautionText ? <Text variant="caption" color="textMuted">{code.cautionText}</Text> : null}
            <Button label={t.about} accessibilityLabel={t.aboutName(label)} size="sm" variant="ghost" onPress={() => openDetails(code)} />
          </Card>
        );
      })}

      {!hasMainMenu(provider) ? (
        <View style={{ gap: space[1] }}>
          <Text variant="label" color="textMuted">{t.noMainMenu(provider.name)}</Text>
          <DirectoryPreferences favourites={[]} refresh={refresh} />
        </View>
      ) : null}
    </Screen>
  );
}
