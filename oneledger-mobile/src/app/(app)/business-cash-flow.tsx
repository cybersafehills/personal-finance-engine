import { SeePlans } from "@/features/plan/ActionProblem";
import { getMessages, useMessages } from "@/i18n/messages";
import { useCallback } from "react";
import { View } from "react-native";

import { Button, Card, EmptyState, ProgressBar, Screen, ScreenHeader, SkeletonRows, Text } from "@/components/ds";
import { bpsFraction, formatBps } from "@/features/insights/display";
import { PeriodPicker, usePeriodChoice } from "@/features/insights/PeriodPicker";
import { BalanceGaps, days, FlowSummary, names, useMoney, WalletRows, wallets } from "@/features/insights/PlanViewParts";
import { fetchBusinessView, type BusinessCurrency, type CashFlowCategory } from "@/features/insights/plan-views";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import type { SupportedCurrency } from "@/lib/money";
import { space } from "@/theme/tokens";

// An organisation's money in and out: where it came from, where it went, and how long the cash on
// hand would cover spending if nothing came in.
export default function BusinessCashFlow() {
  const { active, activeId } = useActiveSpace();
  const msg = useMessages();
  const t = msg.activity.business;
  const choice = usePeriodChoice();
  const { from, to, custom } = choice.period;
  const isBusiness = active?.kind === "organization";
  const key = `${activeId}|${from}|${to}`;
  const load = useCallback(async () => {
    if (!activeId) throw new Error(getMessages().activity.home.spaceLoading);
    return { key, result: isBusiness ? await fetchBusinessView(activeId, { from, to, custom }) : null };
  }, [activeId, isBusiness, key, from, to, custom]);
  const { data, error, refresh } = useQuery(load);
  const result = data?.key === key ? data.result : null;

  if (active && !isBusiness) {
    return (
      <Screen>
        <ScreenHeader title={t.title} />
        <EmptyState title={t.orgOnly} description={t.orgOnlyDetail} />
      </Screen>
    );
  }
  return (
    <Screen>
      <ScreenHeader title={t.title} subtitle={active?.name ?? t.subtitle} />
      <PeriodPicker choice={choice} />
      {!result ? (
        error ? <EmptyState title={error} action={<Button label={msg.common.tryAgain} variant="secondary" onPress={refresh} />} /> : <SkeletonRows count={5} label={msg.common.loading} />
      ) : !result.ok ? (
        <EmptyState title={result.message} action={result.plan ? <SeePlans /> : result.reason === "unavailable" ? undefined : <Button label={msg.common.tryAgain} variant="secondary" onPress={refresh} />} />
      ) : result.currencies.length === 0 ? (
        <EmptyState title={t.noActivity} description={t.noActivityDetail} />
      ) : (
        <>
          {result.currencies.map((b) => <Block key={b.currency} b={b} many={result.currencies.length > 1} />)}
          {result.skippedCurrencies > 0 ? <Text variant="caption" color="textMuted">{t.skipped}</Text> : null}
          <Text variant="caption" color="textMuted">
            {t.workedOut}
          </Text>
        </>
      )}
    </Screen>
  );
}

function Block({ b, many }: { b: BusinessCurrency; many: boolean }) {
  const m = useMoney(b.currency);
  const t = useMessages().activity.business;
  const { balance, days: lasts, moreThanAYear } = b.cashLeft;
  return (
    <View style={{ gap: space[3] }}>
      {many ? <Text variant="heading">{b.currency}</Text> : null}
      <FlowSummary {...b} />
      <Card style={{ gap: space[2] }}>
        <Text variant="bodyStrong">{t.cashOnHand}</Text>
        {balance.total === null ? (
          <Text variant="label" color="textSecondary">{t.noKnownBalance}</Text>
        ) : (
          <>
            <Text variant="title" tabular>{m.money(balance.total)}</Text>
            <Text variant="caption" color="textMuted">{t.inWallets(wallets(balance.walletsCounted))}</Text>
            <Text variant="label">
              {lasts === null
                ? t.notEnoughSpending
                : moreThanAYear
                  ? t.moreThanYear
                  : t.wouldCover(days(lasts))}
            </Text>
          </>
        )}
        <BalanceGaps balance={balance} />
        {b.weekly ? <Text variant="caption" color="textSecondary" tabular>{t.averageWeek(m.money(b.weekly.moneyIn), m.money(b.weekly.moneyOut))}</Text> : null}
        {b.balances ? (
          <Text variant="caption" color="textSecondary" tabular>
            {t.balances(m.money(b.balances.opening), m.money(b.balances.closing))}
            {b.balances.leftOut.length > 0 ? t.notCounted(names(b.balances.leftOut)) : ""}
          </Text>
        ) : null}
      </Card>
      <Categories title={t.cameFrom} rows={b.inByCategory} currency={b.currency} />
      <Categories title={t.went} rows={b.outByCategory} currency={b.currency} />
      {b.wallets.length > 0 || b.other ? <WalletRows rows={b.wallets} other={b.other} currency={b.currency} /> : null}
    </View>
  );
}

function Categories({ title, rows, currency }: { title: string; rows: CashFlowCategory[]; currency: SupportedCurrency }) {
  const m = useMoney(currency);
  const msg = useMessages().activity;
  const t = msg.business;
  return (
    <Card style={{ gap: space[3] }}>
      <Text variant="bodyStrong">{title}</Text>
      {rows.length === 0 ? <Text variant="label" color="textMuted">{t.nothing}</Text> : rows.map((c) => (
        <View key={c.category} style={{ gap: space[1] }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[3] }}>
            <Text variant="label" style={{ flexShrink: 1 }}>{msg.categoryName(c.category)}</Text>
            <Text variant="label" tabular>{m.money(c.amount)} · {formatBps(c.shareBps)}</Text>
          </View>
          <ProgressBar fraction={bpsFraction(c.shareBps)} label={t.share(msg.categoryName(c.category))} />
          <Text variant="caption" color="textMuted">{m.change(c.comparison)}</Text>
        </View>
      ))}
    </Card>
  );
}
