import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useCallback } from "react";
import { Pressable, View } from "react-native";

import { ProviderLogo } from "@/components/brand/ProviderLogo";
import { Button, Card, EmptyState, Screen, ScreenHeader, Text } from "@/components/ds";
import { loadUtilities } from "@/features/utilities/api";
import { idsFor, offeredSlots, type SavedId } from "@/features/utilities/model";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

import { providerLogo } from "../../../../web/shared/institutions";
import { payableNetworks, UTILITY_SERVICES, UTILITY_SLOTS, type UtilitySlot } from "../../../../web/shared/utility-services";

// "Utilities": the bills that can be paid with an ID number today, and any with
// a number saved, code or not. Nothing here dials; a row opens its own page.
export default function Utilities() {
  const t = useMessages().utility.services;
  const { data, error, refresh } = useQuery(useCallback(() => loadUtilities(), []), { cacheKey: "utilities" });
  // Not read (offline, failed) is not "no code": then every service stays, with nothing claimed about it.
  const slots = data ? offeredSlots(data) : error ? UTILITY_SLOTS : [];

  return (
    <Screen>
      <ScreenHeader title={t.title} subtitle={t.subtitle} />
      {error ? (
        <Card style={{ gap: space[2] }}>
          <Text color="attention" accessibilityRole="alert">{t.checkFailed}</Text>
          <Button label={t.tryAgain} variant="secondary" onPress={refresh} />
        </Card>
      ) : null}
      {!data && !error ? <Text variant="caption" color="textMuted">{t.checking}</Text> : null}
      {data && slots.length === 0 ? <EmptyState title={t.nothingTitle} description={t.nothingBody} /> : null}
      {UTILITY_SERVICES.filter((service) => slots.some((s) => s.service === service)).map((service) => (
        <View key={service} style={{ gap: space[2] }}>
          <Text variant="bodyStrong" accessibilityRole="header">{t.sections[service]}</Text>
          <Card style={{ paddingVertical: 0 }}>
            {slots.filter((s) => s.service === service).map((slot, i) => (
              <SlotRow
                key={slot.provider}
                slot={slot}
                first={i === 0}
                ids={data ? idsFor(slot, data.ids) : null}
                // Unknown until the codes are read: say nothing rather than "not yet".
                ready={data ? payableNetworks(data.codes, slot).length > 0 : null}
              />
            ))}
          </Card>
        </View>
      ))}
    </Screen>
  );
}

function SlotRow({ slot, first, ids, ready }: { slot: UtilitySlot; first: boolean; ids: SavedId[] | null; ready: boolean | null }) {
  const { colors } = useTheme();
  const t = useMessages().utility.services;
  const detail = ids === null ? null : ids.length > 0 ? ids.map((i) => i.name).join(", ") : t.addYour[slot.idLabel];
  const state = ready === null ? null : ready ? t.ready : t.notYetShort;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={[slot.name, detail, state].filter(Boolean).join(", ")}
      onPress={() => router.push({ pathname: "/pay-utility", params: { type: slot.service, provider: slot.provider, name: slot.name } })}
      style={{ minHeight: 64, flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[3], borderTopWidth: first ? 0 : 1, borderTopColor: colors.borderSubtle }}
    >
      <ProviderLogo logo={providerLogo(slot.provider)} name={slot.name} size={44} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong">{slot.name}</Text>
        {detail ? <Text variant="label" color="textSecondary" numberOfLines={1}>{detail}</Text> : null}
        {state ? <Text variant="caption" color="textMuted">{state}</Text> : null}
      </View>
      <Feather name="chevron-right" size={18} color={colors.textMuted} />
    </Pressable>
  );
}
