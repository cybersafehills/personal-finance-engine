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
  const choice = usePeriodChoice();
  const { from, to, custom } = choice.period;
  const isBusiness = active?.kind === "organization";
  const key = `${activeId}|${from}|${to}`;
  const load = useCallback(async () => {
    if (!activeId) throw new Error("Space is loading");
    return { key, result: isBusiness ? await fetchBusinessView(activeId, { from, to, custom }) : null };
  }, [activeId, isBusiness, key, from, to, custom]);
  const { data, error, refresh } = useQuery(load);
  const result = data?.key === key ? data.result : null;

  if (active && !isBusiness) {
    return (
      <Screen>
        <ScreenHeader title="Business cash flow" />
        <EmptyState title="This is for organisation Spaces" description="Switch to your business's Space to see its cash flow." />
      </Screen>
    );
  }
  return (
    <Screen>
      <ScreenHeader title="Business cash flow" subtitle={active?.name ?? "Money in and out of your business"} />
      <PeriodPicker choice={choice} />
      {!result ? (
        error ? <EmptyState title={error} action={<Button label="Try again" variant="secondary" onPress={refresh} />} /> : <SkeletonRows count={5} label="Loading…" />
      ) : !result.ok ? (
        <EmptyState title={result.message} action={result.reason === "unavailable" ? undefined : <Button label="Try again" variant="secondary" onPress={refresh} />} />
      ) : result.currencies.length === 0 ? (
        <EmptyState title="No activity in this period" description="Money in and out of this business appears here once transactions are recorded." />
      ) : (
        <>
          {result.currencies.map((b) => <Block key={b.currency} b={b} many={result.currencies.length > 1} />)}
          {result.skippedCurrencies > 0 ? <Text variant="caption" color="textMuted">Some activity in a currency this app cannot show yet is not included.</Text> : null}
          <Text variant="caption" color="textMuted">
            Worked out from transactions recorded in this Space. Transfers between your own wallets are not counted. This is not an accounting statement.
          </Text>
        </>
      )}
    </Screen>
  );
}

function Block({ b, many }: { b: BusinessCurrency; many: boolean }) {
  const m = useMoney(b.currency);
  const { balance, days: lasts, moreThanAYear } = b.cashLeft;
  return (
    <View style={{ gap: space[3] }}>
      {many ? <Text variant="heading">{b.currency}</Text> : null}
      <FlowSummary {...b} />
      <Card style={{ gap: space[2] }}>
        <Text variant="bodyStrong">Cash on hand</Text>
        {balance.total === null ? (
          <Text variant="label" color="textSecondary">No wallet has a known balance, so this can’t be worked out.</Text>
        ) : (
          <>
            <Text variant="title" tabular>{m.money(balance.total)}</Text>
            <Text variant="caption" color="textMuted">In {wallets(balance.walletsCounted)} now</Text>
            <Text variant="label">
              {lasts === null
                ? "There isn’t enough recent spending to say how long it would last."
                : moreThanAYear
                  ? "If no money came in, it would cover more than a year of spending at this period’s pace."
                  : `If no money came in, it would cover about ${days(lasts)} of spending at this period’s pace.`}
            </Text>
          </>
        )}
        <BalanceGaps balance={balance} />
        {b.weekly ? <Text variant="caption" color="textSecondary" tabular>An average week: {m.money(b.weekly.moneyIn)} in, {m.money(b.weekly.moneyOut)} out.</Text> : null}
        {b.balances ? (
          <Text variant="caption" color="textSecondary" tabular>
            Balance at the start {m.money(b.balances.opening)}, at the end {m.money(b.balances.closing)}.
            {b.balances.leftOut.length > 0 ? ` Not counted, no recorded balance: ${names(b.balances.leftOut)}.` : ""}
          </Text>
        ) : null}
      </Card>
      <Categories title="Where money came from" rows={b.inByCategory} currency={b.currency} />
      <Categories title="Where money went" rows={b.outByCategory} currency={b.currency} />
      {b.wallets.length > 0 || b.other ? <WalletRows rows={b.wallets} other={b.other} currency={b.currency} /> : null}
    </View>
  );
}

function Categories({ title, rows, currency }: { title: string; rows: CashFlowCategory[]; currency: SupportedCurrency }) {
  const m = useMoney(currency);
  return (
    <Card style={{ gap: space[3] }}>
      <Text variant="bodyStrong">{title}</Text>
      {rows.length === 0 ? <Text variant="label" color="textMuted">Nothing in this period.</Text> : rows.map((c) => (
        <View key={c.category} style={{ gap: space[1] }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[3] }}>
            <Text variant="label" style={{ flexShrink: 1 }}>{c.category}</Text>
            <Text variant="label" tabular>{m.money(c.amount)} · {formatBps(c.shareBps)}</Text>
          </View>
          <ProgressBar fraction={bpsFraction(c.shareBps)} label={`${c.category} share`} />
          <Text variant="caption" color="textMuted">{m.change(c.comparison)}</Text>
        </View>
      ))}
    </Card>
  );
}
