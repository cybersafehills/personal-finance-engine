import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useCallback } from "react";
import { Pressable, View } from "react-native";

import { ProviderLogo } from "@/components/brand/ProviderLogo";
import { Button, Card, Screen, ScreenHeader, Text } from "@/components/ds";
import { loadUtilityCodes, loadUtilityIds } from "@/features/utilities/api";
import { idsFor, type SavedId } from "@/features/utilities/model";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

import { providerLogo } from "../../../../web/shared/institutions";
import { payableNetworks, UTILITY_SERVICES, utilitySlots, type UtilitySlot } from "../../../../web/shared/utility-services";

// "Utilities": every bill people pay with an ID number, each with the numbers
// saved for it. Nothing here dials; a row opens its own page.
export default function Utilities() {
  const t = useMessages().utility.services;
  const codes = useQuery(useCallback(() => loadUtilityCodes(), []));
  const saved = useQuery(useCallback(() => loadUtilityIds(), []));
  const slots = utilitySlots(codes.data ?? []);

  return (
    <Screen>
      <ScreenHeader title={t.title} subtitle={t.subtitle} />
      {codes.error || saved.error ? (
        <Card style={{ gap: space[2] }}>
          <Text color="attention" accessibilityRole="alert">{saved.error ? t.numbersFailed : t.checkFailed}</Text>
          <Button label={t.tryAgain} variant="secondary" onPress={() => { codes.refresh(); saved.refresh(); }} />
        </Card>
      ) : null}
      {UTILITY_SERVICES.map((service) => (
        <View key={service} style={{ gap: space[2] }}>
          <Text variant="bodyStrong" accessibilityRole="header">{t.sections[service]}</Text>
          <Card style={{ paddingVertical: 0 }}>
            {slots.filter((s) => s.service === service).map((slot, i) => (
              <SlotRow
                key={slot.provider}
                slot={slot}
                first={i === 0}
                ids={saved.data ? idsFor(slot, saved.data) : null}
                // Unknown until the codes are read: say nothing rather than "not yet".
                ready={codes.data ? payableNetworks(codes.data, slot).length > 0 : null}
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
      onPress={() => router.push({ pathname: "/pay-utility", params: { type: slot.service, provider: slot.provider } })}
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
