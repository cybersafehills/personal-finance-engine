import { useMessages } from "@/i18n/messages";
import { router } from "expo-router";
import { useCallback } from "react";
import { View } from "react-native";

import { Text } from "@/components/ds";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import { loadQuickContacts } from "@/features/pay/quick-contacts";
import { QuickRow } from "@/features/pay/QuickRow";
import { useQuery } from "@/hooks/useQuery";

/**
 * Home's Quick Transfer: tap a person to open the amount pad with them filled in.
 * The first tile records a transaction (it moved here from the balance card).
 * Nothing is sent from Home.
 */
export function QuickTransfer({ spaceId, accountId, accountName }: { spaceId: string; accountId?: string; accountName?: string }) {
  const load = useCallback(async () => ({ spaceId, contacts: await loadQuickContacts() }), [spaceId]);
  const { data } = useQuery(load, { refreshIntervalMs: 60000 });
  const t = useMessages().activity.home;
  // Never show the previous Space's people while the next one loads.
  const contacts = data && data.spaceId === spaceId ? data.contacts : [];
  return (
    <View style={{ gap: 10 }}>
      <Text variant="heading" accessibilityRole="header">{t.quickTransfer}</Text>
      <QuickRow
        contacts={contacts}
        onSelect={(c) => router.push({ pathname: "/pay-new", params: { type: c.kind, contact: c.key } })}
        first={{
          label: t.record,
          accessibilityLabel: accountName ? t.addTransactionTo(accountName) : t.addTransaction,
          onPress: () => router.push(accountId ? { pathname: "/add-transaction", params: { accountId } } : "/add-transaction"),
          wrap: (tile) => <GuideAnchor id="add-transaction">{tile}</GuideAnchor>,
        }}
      />
    </View>
  );
}
