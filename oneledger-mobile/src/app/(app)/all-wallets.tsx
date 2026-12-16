import { useCallback } from "react";
import { View } from "react-native";

import { Button, Card, EmptyState, Screen, ScreenHeader, SkeletonRows, Text } from "@/components/ds";
import { PeriodPicker, usePeriodChoice } from "@/features/insights/PeriodPicker";
import { BalanceGaps, days, FlowSummary, useMoney, WalletRows, wallets } from "@/features/insights/PlanViewParts";
import { fetchWalletsView, type CombinedForecast, type WalletsCurrency } from "@/features/insights/plan-views";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";

// Every wallet in the Space read together: total balance, combined money in and out, each wallet's
// part, and whether the money as a whole will last.
export default function AllWallets() {
  const { activeId } = useActiveSpace();
  const choice = usePeriodChoice();
  const { from, to, custom } = choice.period;
  const key = `${activeId}|${from}|${to}`;
  const load = useCallback(async () => {
    if (!activeId) throw new Error("Space is loading");
    return { key, result: await fetchWalletsView(activeId, { from, to, custom }) };
  }, [activeId, key, from, to, custom]);
  const { data, error, refresh } = useQuery(load);
  // Another period's or Space's answer never shows while the new one loads.
  const result = data?.key === key ? data.result : null;
  const shown = result?.ok ? result.currencies.filter((c) => c.wallets.length > 0 || c.other) : [];

  return (
    <Screen>
      <ScreenHeader title="All wallets together" subtitle="Your money across every wallet" />
      <PeriodPicker choice={choice} />
      {!result ? (
        error ? <EmptyState title={error} action={<Button label="Try again" variant="secondary" onPress={refresh} />} /> : <SkeletonRows count={5} label="Loading…" />
      ) : !result.ok ? (
        <EmptyState title={result.message} action={result.reason === "unavailable" ? undefined : <Button label="Try again" variant="secondary" onPress={refresh} />} />
      ) : shown.length === 0 ? (
        <EmptyState variant="setup" title="No wallets yet" description="Add a wallet to see your money together here." />
      ) : (
        <>
          {shown.map((c) => <CurrencyBlock key={c.currency} c={c} many={shown.length > 1} />)}
          {result.forecast ? <Outlook f={result.forecast} /> : null}
          {result.skippedCurrencies > 0 ? <Text variant="caption" color="textMuted">Some activity in a currency this app cannot show yet is not included.</Text> : null}
        </>
      )}
    </Screen>
  );
}

function CurrencyBlock({ c, many }: { c: WalletsCurrency; many: boolean }) {
  const m = useMoney(c.currency);
  return (
    <View style={{ gap: space[3] }}>
      {many ? <Text variant="heading">{c.currency}</Text> : null}
      <Card style={{ gap: space[1] }}>
        <Text variant="caption" color="textMuted">Total balance now</Text>
        <Text variant="title" tabular>{c.balance.total === null ? "Not known yet" : m.money(c.balance.total)}</Text>
        {c.balance.total !== null ? <Text variant="caption" color="textMuted">Across {wallets(c.balance.walletsCounted)}</Text> : null}
        <BalanceGaps balance={c.balance} />
      </Card>
      <FlowSummary {...c} />
      <WalletRows rows={c.wallets} other={c.other} currency={c.currency} />
      {c.ownTransfers > 0 ? <Text variant="caption" color="textMuted">Transfers between your own wallets are not counted as money in or out.</Text> : null}
    </View>
  );
}

function Outlook({ f }: { f: CombinedForecast }) {
  const m = useMoney(f.currency);
  return (
    <Card style={{ gap: space[2] }}>
      <Text variant="bodyStrong">The next {days(f.horizonDays)}</Text>
      <Text variant="label">
        {f.runsOutInDays === null
          ? `At your usual pace, your money lasts the next ${days(f.horizonDays)}.`
          : f.runsOutInDays === 0
            ? "Together, your wallets are already at zero or below."
            : `At your usual pace, your money across all wallets may run out in about ${days(f.runsOutInDays)}.`}
      </Text>
      <Text variant="caption" color="textSecondary" tabular>Now {m.money(f.opening)} · In {days(f.horizonDays)} about {m.money(f.estimatedEnd)}</Text>
      <Text variant="caption" color="textSecondary" tabular>If no money comes in: about {m.money(f.noIncomeEnd)}</Text>
      {f.shortWallets.map((w) => (
        <Text key={w.id} variant="label" color="attention">
          {w.inDays === 0 ? `${w.name} is already at zero or below.` : `${w.name} may run out in about ${days(w.inDays)} on its own.`}
        </Text>
      ))}
      <Text variant="caption" color="textMuted">An estimate from recent activity in {wallets(f.walletsCounted)}, not a guarantee.</Text>
    </Card>
  );
}
