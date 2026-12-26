import { SeePlans } from "@/features/plan/ActionProblem";
import { useCallback } from "react";
import { View } from "react-native";

import { Button, Card, EmptyState, Screen, ScreenHeader, SkeletonRows, Text } from "@/components/ds";
import { PeriodPicker, usePeriodChoice } from "@/features/insights/PeriodPicker";
import { BalanceGaps, days, FlowSummary, useMoney, WalletRows, wallets } from "@/features/insights/PlanViewParts";
import { fetchWalletsView, type CombinedForecast, type WalletsCurrency } from "@/features/insights/plan-views";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { getMessages, useMessages } from "@/i18n/messages";
import { space } from "@/theme/tokens";

// Every wallet in the Space read together: total balance, combined money in and out, each wallet's
// part, and whether the money as a whole will last.
export default function AllWallets() {
  const { activeId } = useActiveSpace();
  const t = useMessages().spaces.wallets.all;
  const choice = usePeriodChoice();
  const { from, to, custom } = choice.period;
  const key = `${activeId}|${from}|${to}`;
  const load = useCallback(async () => {
    if (!activeId) throw new Error(getMessages().spaces.wallets.all.spaceLoading);
    return { key, result: await fetchWalletsView(activeId, { from, to, custom }) };
  }, [activeId, key, from, to, custom]);
  const { data, error, refresh } = useQuery(load);
  // Another period's or Space's answer never shows while the new one loads.
  const result = data?.key === key ? data.result : null;
  const shown = result?.ok ? result.currencies.filter((c) => c.wallets.length > 0 || c.other) : [];

  return (
    <Screen>
      <ScreenHeader title={t.title} subtitle={t.subtitle} />
      <PeriodPicker choice={choice} />
      {!result ? (
        error ? <EmptyState title={error} action={<Button label={t.tryAgain} variant="secondary" onPress={refresh} />} /> : <SkeletonRows count={5} label={t.loading} />
      ) : !result.ok ? (
        <EmptyState title={result.message} action={result.plan ? <SeePlans /> : result.reason === "unavailable" ? undefined : <Button label={t.tryAgain} variant="secondary" onPress={refresh} />} />
      ) : shown.length === 0 ? (
        <EmptyState variant="setup" title={t.noneTitle} description={t.noneBody} />
      ) : (
        <>
          {shown.map((c) => <CurrencyBlock key={c.currency} c={c} many={shown.length > 1} />)}
          {result.forecast ? <Outlook f={result.forecast} /> : null}
          {result.skippedCurrencies > 0 ? <Text variant="caption" color="textMuted">{t.skipped}</Text> : null}
        </>
      )}
    </Screen>
  );
}

function CurrencyBlock({ c, many }: { c: WalletsCurrency; many: boolean }) {
  const m = useMoney(c.currency);
  const t = useMessages().spaces.wallets.all;
  return (
    <View style={{ gap: space[3] }}>
      {many ? <Text variant="heading">{c.currency}</Text> : null}
      <Card style={{ gap: space[1] }}>
        <Text variant="caption" color="textMuted">{t.totalNow}</Text>
        <Text variant="title" tabular>{c.balance.total === null ? t.notKnown : m.money(c.balance.total)}</Text>
        {c.balance.total !== null ? <Text variant="caption" color="textMuted">{t.across(wallets(c.balance.walletsCounted))}</Text> : null}
        <BalanceGaps balance={c.balance} />
      </Card>
      <FlowSummary {...c} />
      <WalletRows rows={c.wallets} other={c.other} currency={c.currency} />
      {c.ownTransfers > 0 ? <Text variant="caption" color="textMuted">{t.ownTransfers}</Text> : null}
    </View>
  );
}

function Outlook({ f }: { f: CombinedForecast }) {
  const m = useMoney(f.currency);
  const t = useMessages().spaces.wallets.all;
  return (
    <Card style={{ gap: space[2] }}>
      <Text variant="bodyStrong">{t.next(days(f.horizonDays))}</Text>
      <Text variant="label">
        {f.runsOutInDays === null
          ? t.lasts(days(f.horizonDays))
          : f.runsOutInDays === 0
            ? t.atZero
            : t.runsOut(days(f.runsOutInDays))}
      </Text>
      <Text variant="caption" color="textSecondary" tabular>{t.nowIn(m.money(f.opening), days(f.horizonDays), m.money(f.estimatedEnd))}</Text>
      <Text variant="caption" color="textSecondary" tabular>{t.noIncome(m.money(f.noIncomeEnd))}</Text>
      {f.shortWallets.map((w) => (
        <Text key={w.id} variant="label" color="attention">
          {w.inDays === 0 ? t.walletAtZero(w.name) : t.walletRunsOut(w.name, days(w.inDays))}
        </Text>
      ))}
      <Text variant="caption" color="textMuted">{t.estimate(wallets(f.walletsCounted))}</Text>
    </Card>
  );
}
