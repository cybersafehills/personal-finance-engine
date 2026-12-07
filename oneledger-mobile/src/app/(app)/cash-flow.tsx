import { useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";

import { fetchInsights } from "@/api/mobile-api";
import { Button, Screen, ScreenHeader, Text } from "@/components/ds";
import { CashFlow, TodayStats } from "@/features/home/HomeCards";
import { currencyBlock, loadHomeInsights } from "@/features/home/live-data";
import { MonthlyBars } from "@/features/home/MonthlyBars";
import { fillTrendWindow, trendWindow } from "@/features/home/trend-range";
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
  // The server's own six monthly buckets (the same request the trends section makes).
  const loadMonths = useCallback(async () => {
    if (!activeId) throw new Error("Space is loading");
    const window = trendWindow({ kind: "months", months: 6 }, openedAt);
    return { space: activeId, window, result: await fetchInsights(window) };
  }, [activeId, openedAt]);
  const months = useQuery(loadMonths);
  // Another Space's answer never shows while the new one loads.
  const monthly = months.data?.space === activeId ? months.data : null;
  const monthlyBlock = currencyBlock(monthly?.result, currency);
  const monthlyPoints = monthly?.result.ok && monthlyBlock?.trend ? fillTrendWindow(monthlyBlock.trend, monthly.window) : null;
  const current = data?.current;
  const message = current && !current.ok ? current.message : error ?? (loading ? "Loading your monthly activity…" : "No summary is available.");
  return (
    <Screen>
      <ScreenHeader title="Cash flow" subtitle={`Money in and out · ${currency}`} />
      <TodayStats currency={currency} today={currencyBlock(data?.today, currency)} available={data?.today.ok === true} />
      <CashFlow currency={currency} pace={currency === "RWF" ? (outlook.data?.facts?.baseline ?? null) : null} current={currencyBlock(current, currency)} available={current?.ok === true} message={message}
        chart={<MonthlyBars key={`months.${activeId}.${currency}`} points={monthlyPoints} currency={currency} message={months.loading ? "Loading the last 6 months…" : "The monthly chart is unavailable."} />} />
      {error || (current && !current.ok) ? <Button label="Try again" variant="secondary" fullWidth onPress={refresh} /> : null}
      {!current && !error ? <Text variant="caption" color="textMuted">Fetching the latest figures…</Text> : null}
    </Screen>
  );
}
