import { lookup, useMessages } from "@/i18n/messages";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useMemo } from "react";
import { View } from "react-native";
import { PrivatePressable as Pressable } from "@/features/privacy/PrivatePressable";

import { fetchDrilldown } from "@/api/mobile-api";
import { Button, Card, EmptyState, Screen, ScreenHeader, Text } from "@/components/ds";
import type { Drilldown, DrilldownKind } from "@/features/insights/types";
import { useQuery } from "@/hooks/useQuery";
import { formatDateTime } from "@/lib/kigali-time";
import { formatMoney } from "@/lib/money";
import { space } from "@/theme/tokens";

// The transactions behind one number on the Insights screen. The list is built
// by the server with the same rules as the total, so it always adds up to it.

const KINDS: readonly DrilldownKind[] = [
  "money_in", "money_out", "category", "counterparty_sent", "counterparty_received",
  "account", "transfers", "pending", "cash_out", "refunds",
];

export default function InsightsDetail() {
  const p = useLocalSearchParams<{
    kind: string; value: string; currency: string; from: string; to: string; accounts: string; title: string;
  }>();

  const accountsKey = p.accounts ?? "";
  const msg = useMessages();
  const t = msg.insights.detail;
  const o = msg.insights.overview;
  // The fixed lists are named by kind, so they follow the language; a category keeps its own name.
  const titles: Partial<Record<string, string>> = { money_in: o.moneyIn, money_out: o.moneyOut, transfers: o.transfersTitle, pending: o.pending };
  const d: Drilldown | null = useMemo(() => {
    if (!KINDS.includes(p.kind as DrilldownKind) || !p.currency || !p.from || !p.to) return null;
    return {
      kind: p.kind as DrilldownKind,
      value: p.value ? p.value : null,
      currency: p.currency,
      from: p.from,
      to: p.to,
      accountIds: accountsKey ? accountsKey.split(",").filter(Boolean) : null,
    };
  }, [p.kind, p.value, p.currency, p.from, p.to, accountsKey]);

  const load = useCallback(() => (d ? fetchDrilldown(d) : Promise.resolve(null)), [d]);
  const { data, loading, refresh } = useQuery(load);

  return (
    <Screen>
      <ScreenHeader title={titles[p.kind] ?? (p.title || t.title)} />

      {!d ? (
        <EmptyState title={t.unavailable} />
      ) : loading && !data ? (
        <Text variant="label" color="textMuted">
          {msg.common.loading}
        </Text>
      ) : data && !data.ok ? (
        <EmptyState
          title={data.message}
          action={data.reason === "unavailable" ? undefined : <Button label={msg.common.tryAgain} variant="secondary" onPress={refresh} />}
        />
      ) : data && data.ok ? (
        data.transactions.length === 0 ? (
          <EmptyState title={t.none} />
        ) : (
          <>
            <Text variant="caption" color="textMuted">
              {o.transactions(data.total)}
              {data.total > data.transactions.length ? t.showingLatest(data.transactions.length) : ""}
            </Text>
            {data.transactions.map((row) => (
              <Pressable
                key={row.id}
                accessibilityRole="button"
                accessibilityLabel={t.rowA11y(row.counterpartyName ?? t.unknown, formatMoney(row.amountMinor, row.currency), formatDateTime(row.occurredAt))}
                onPress={() => router.push({ pathname: "/transaction/[id]", params: { id: row.id } })}
              >
                <Card style={{ gap: space[1] }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[3] }}>
                    <Text variant="bodyStrong" style={{ flexShrink: 1 }}>
                      {row.counterpartyName ?? t.unknown}
                    </Text>
                    <Text variant="bodyStrong" tabular>
                      {formatMoney(row.amountMinor, row.currency)}
                    </Text>
                  </View>
                  <Text variant="caption" color="textMuted">
                    {formatDateTime(row.occurredAt)}
                    {row.category ? ` · ${row.category}` : ""}
                    {row.status !== "settled" ? ` · ${lookup(t.status, row.status) ?? row.status}` : ""}
                  </Text>
                </Card>
              </Pressable>
            ))}
          </>
        )
      ) : null}
    </Screen>
  );
}
