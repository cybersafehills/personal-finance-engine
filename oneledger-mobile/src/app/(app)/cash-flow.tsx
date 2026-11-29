import { useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";

import { Button, Screen, ScreenHeader, Text } from "@/components/ds";
import { CashFlow, TodayStats } from "@/features/home/HomeCards";
import { currencyBlock, loadHomeInsights } from "@/features/home/live-data";
import { useOutlookData } from "@/features/insights/useOutlookData";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import type { SupportedCurrency } from "@/lib/money";

// Today's and this month's money in and out: the details behind Home's trend graph.
export default function CashFlowScreen() {
  const params = useLocalSearchParams<{ currency?: string }>();
  const currency: SupportedCurrency = params.currency === "USD" || params.currency === "EUR" ? params.currency : "RWF";
  const { activeId } = useActiveSpace();
  const [openedAt] = useState(() => new Date());
  const load = useCallback(() => {
    if (!activeId) throw new Error("Space is loading");
    return loadHomeInsights(openedAt);
  }, [activeId, openedAt]);
  const { data, loading, error, refresh } = useQuery(load);
  // The forecast and spending pace are RWF only on the server.
  const outlook = useOutlookData(currency === "RWF");
  const current = data?.current;
  const message = current && !current.ok ? current.message : error ?? (loading ? "Loading your monthly activity…" : "No summary is available.");
  return (
    <Screen>
      <ScreenHeader title="Cash flow" subtitle={`Money in and out · ${currency}`} />
      <TodayStats currency={currency} today={currencyBlock(data?.today, currency)} available={data?.today.ok === true} />
      <CashFlow currency={currency} pace={currency === "RWF" ? (outlook.data?.facts?.baseline ?? null) : null} current={currencyBlock(current, currency)} available={current?.ok === true} message={message} />
      {error || (current && !current.ok) ? <Button label="Try again" variant="secondary" fullWidth onPress={refresh} /> : null}
      {!current && !error ? <Text variant="caption" color="textMuted">Fetching the latest figures…</Text> : null}
    </Screen>
  );
}
