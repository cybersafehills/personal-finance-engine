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
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

import { providerLogo } from "../../../../../web/shared/institutions";

// One bank's USSD functions. A tap opens the phone's dialer with the code; the
// user presses call and the bank's own menu takes over. Nothing dials by itself,
// and an opened dialer is never reported as a payment.
export default function MyBank() {
  const { colors } = useTheme();
  const { slug } = useLocalSearchParams<{ slug?: string }>();
  const { data, loading, error, refresh } = useQuery(getDirectorySnapshot);
  const { pins, toggle } = usePins();
  // The code whose dialer wouldn't open, offered for sharing instead.
  const [failed, setFailed] = useState<ServiceCodeListItem | null>(null);

  const offline = data !== null && data.cachedAt !== null;
  const provider = data && !offline ? bankProviders(data.codes).find((p) => p.slug === slug) : undefined;

  if (!provider) {
    return (
      <Screen>
        <ScreenHeader title="My Banks" />
        {!data && loading ? (
          <Text variant="label" color="textMuted">Loading…</Text>
        ) : (
          <EmptyState
            title={offline ? "You're offline" : data ? "We couldn't find that bank" : (error ?? "Couldn't load this bank")}
            description={offline ? "Connect to the internet to load this bank's USSD menu." : undefined}
            action={<Button label="Try again" variant="secondary" onPress={refresh} />}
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
      <ScreenHeader title="My Banks" />
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
        <ProviderLogo logo={providerLogo(provider.slug)} name={provider.name} size={56} />
        <Text variant="title" accessibilityRole="header" style={{ flex: 1 }}>{provider.name}</Text>
        <PinButton name={provider.name} pinned={pins.some((p) => p.slug === provider.slug)} onPress={() => toggle(provider)} />
      </View>
      <Text variant="label" color="textSecondary">
        {`${provider.kind === "mno" ? "Mobile Money" : "Mobile banking"} must already be active with ${provider.name}. Enter your PIN only on your phone's own screen, never in OneLedger.`}
      </Text>

      {failed ? (
        <Card style={{ gap: space[2] }}>
          <Text variant="label" color="attention" accessibilityRole="alert">{`Couldn't open the dialer. Dial ${failed.template} yourself.`}</Text>
          <Button label="Share or copy code" variant="secondary" fullWidth onPress={() => void Share.share({ message: failed.template }).catch(() => undefined)} />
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
              accessibilityHint={details ? "Asks for the details this code needs" : "Opens your phone's dialer with this code"}
              onPress={() => void use(code)}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 48, opacity: pressed ? 0.6 : 1 })}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong">{label}</Text>
                <Text variant="label" color="textMuted">{details ? "Asks for a few details first" : code.template}</Text>
              </View>
              <Feather name={details ? "chevron-right" : "phone"} size={20} color={colors.accent} />
            </Pressable>
            {!code.verified ? <Text variant="caption" color="attention">Not officially verified</Text> : null}
            {code.cautionText ? <Text variant="caption" color="textMuted">{code.cautionText}</Text> : null}
            <Button label="About this code" accessibilityLabel={`About ${label}`} size="sm" variant="ghost" onPress={() => openDetails(code)} />
          </Card>
        );
      })}

      {!hasMainMenu(provider) ? (
        <View style={{ gap: space[1] }}>
          <Text variant="label" color="textMuted">{`We don't have the main menu code for ${provider.name} yet.`}</Text>
          <DirectoryPreferences favourites={[]} refresh={refresh} />
        </View>
      ) : null}
    </Screen>
  );
}
