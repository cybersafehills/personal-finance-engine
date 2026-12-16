import { router } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";

import { fetchInsights, fetchWallets } from "@/api/mobile-api";
import { FoldFigure } from "@/components/brand/FoldFigure";
import { useFoldEnabled } from "@/components/brand/flags";
import { Badge, Button, Card, EmptyState, FilterBar, ProgressBar, Screen, ScreenHeader, StatPair, StatTile, Text, SkeletonRows } from "@/components/ds";
import {
  bpsFraction,
  categorySummary,
  compareText,
  formatBps,
  netTone,
} from "@/features/insights/display";
import { PeriodPicker, usePeriodChoice } from "@/features/insights/PeriodPicker";
import { useForecastEnabled } from "@/features/insights/useForecastEnabled";
import { personIdFromKey } from "@/features/people/display";
import type { CurrencyOverview, Drilldown } from "@/features/insights/types";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { formatDateTime } from "@/lib/kigali-time";
import { SaveOnSavingsCard } from "@/features/save-on/SaveOnSavingsCard";
import { formatMoney } from "@/lib/money";
import { space } from "@/theme/tokens";

// Where your money went: money in / out / net for a period, by category and by
// person, per currency (never mixed). Every number opens the transactions
// behind it. The figures come from the web's shared calculation (the app only
// displays them); confirmed transfers between your own wallets are excluded.

function openDrilldown(d: Drilldown, title: string) {
  router.push({
    pathname: "/insights-detail",
    params: {
      kind: d.kind,
      value: d.value ?? "",
      currency: d.currency,
      from: d.from,
      to: d.to,
      accounts: (d.accountIds ?? []).join(","),
      title,
    },
  });
}

export default function Insights() {
  const choice = usePeriodChoice();
  const { period } = choice;
  const { active } = useActiveSpace();
  const [walletId, setWalletId] = useState<string | null>(null);

  const loadWallets = useCallback(() => fetchWallets(), []);
  const { data: wallets } = useQuery(loadWallets);
  const walletList = wallets && wallets.ok ? wallets.wallets : [];
  const forecastEnabled = useForecastEnabled();
  const foldOn = useFoldEnabled();

  const key = `${period.from}|${period.to}|${walletId ?? "all"}`;
  const load = useCallback(
    async () => ({
      key,
      result: await fetchInsights({
        from: period.from,
        to: period.to,
        accountIds: walletId ? [walletId] : undefined,
        compare: true,
        ...(period.custom ? { custom: true } : {}),
      }),
    }),
    [key, period.from, period.to, period.custom, walletId],
  );
  const { data, loading, refresh } = useQuery(load);
  // The previous answer stays on screen while a new one loads, so say so.
  const switching = data !== null && data.key !== key;
  const result = data && !switching ? data.result : null;

  return (
    <Screen>
      <ScreenHeader title="Insights" subtitle="Where your money went" />

      {forecastEnabled ? (
        <Button label="Your money outlook" variant="secondary" accessibilityHint="Will your money last over the next 7 to 30 days, and what stands out"
          onPress={() => router.push("/forecast")} />
      ) : null}

      {walletList.length > 1 ? (
        <Button label="All wallets together" variant="secondary" accessibilityHint="Every wallet's balance, activity and outlook in one place"
          onPress={() => router.push("/all-wallets")} />
      ) : null}
      {active?.kind === "organization" ? (
        <Button label="Business cash flow" variant="secondary" accessibilityHint="Where this business's money came from, where it went, and how long it would last"
          onPress={() => router.push("/business-cash-flow")} />
      ) : null}

      <PeriodPicker choice={choice} />

      {walletList.length > 1 ? (
        <FilterBar label="Wallet" allLabel="All wallets" showLabel={false} options={walletList.map((w) => ({ value: w.id, label: w.name }))} value={walletId} onChange={setWalletId} />
      ) : null}

      {(loading && !data) || switching ? (
        <SkeletonRows count={5} label="Loading…" />
      ) : result && !result.ok ? (
        <EmptyState
          title={result.message}
          action={
            result.reason === "unavailable" ? undefined : (
              <Button label="Try again" variant="secondary" onPress={refresh} />
            )
          }
        />
      ) : result && result.ok ? (
        result.overview.currencies.length === 0 ? (
          <EmptyState
            variant="setup"
            title="Nothing recorded in this period"
            description="Transactions appear here once they have been recorded and settled."
          />
        ) : (
          <>
            {/* Only beside a real review: there is activity and it loaded. */}
            {foldOn ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
                <FoldFigure pose="spending-review" height={80} enter />
                <Text variant="label" color="textSecondary" style={{ flex: 1 }}>
                  A look back at the activity recorded for this period.
                </Text>
              </View>
            ) : null}
            {result.overview.currencies.map((c) => (
              <CurrencySection key={c.currency} c={c} multi={result.overview.currencies.length > 1} />
            ))}
            {result.overview.skippedCurrencies > 0 ? (
              <Text variant="caption" color="textMuted">
                Some activity in a currency this app cannot show yet is not included.
              </Text>
            ) : null}
            {result.overview.latestTxnAt ? (
              <Text variant="caption" color="textMuted">
                Based on transactions up to {formatDateTime(result.overview.latestTxnAt)}.
              </Text>
            ) : null}
          </>
        )
      ) : null}

      {/* Save On: fees saved by sending in parts, as its own section. Absent when Save On is off. */}
      <SaveOnSavingsCard />
    </Screen>
  );
}

function CurrencySection({ c, multi }: { c: CurrencyOverview; multi: boolean }) {
  const m = (v: bigint) => formatMoney(v, c.currency);
  const net = netTone(c.netMinor);
  return (
    <View style={{ gap: space[3] }}>
      {multi ? <Text variant="heading">{c.currency}</Text> : null}

      <StatPair
        first={
          <Pressable
            style={{ flexGrow: 1 }}
            accessibilityRole="button"
            accessibilityLabel={`Money in ${m(c.moneyInMinor)}. See the transactions.`}
            onPress={() => openDrilldown(c.drilldowns.moneyIn, "Money in")}
          >
            <StatTile label="Money in" value={m(c.moneyInMinor)} hint={`${c.countIn} ${c.countIn === 1 ? "transaction" : "transactions"}`} />
          </Pressable>
        }
        second={
          <Pressable
            style={{ flexGrow: 1 }}
            accessibilityRole="button"
            accessibilityLabel={`Money out ${m(c.moneyOutMinor)}. See the transactions.`}
            onPress={() => openDrilldown(c.drilldowns.moneyOut, "Money out")}
          >
            <StatTile label="Money out" value={m(c.moneyOutMinor)} hint={`${c.countOut} ${c.countOut === 1 ? "transaction" : "transactions"}`} />
          </Pressable>
        }
      />

      <Card style={{ gap: space[1] }}>
        <Text variant="caption" color="textMuted">
          Net
        </Text>
        <Text variant="title" tabular>
          {c.netMinor > BigInt(0) ? "+" : ""}
          {m(c.netMinor)}
        </Text>
        <Badge variant={net}>{net === "positive" ? "More came in than went out" : net === "attention" ? "More went out than came in" : "Even"}</Badge>
        {c.compare ? (
          <View style={{ gap: 2, marginTop: space[2] }}>
            <Text variant="caption" color="textSecondary">
              Money in: {compareText(c.compare.moneyIn, c.currency)}
            </Text>
            <Text variant="caption" color="textSecondary">
              Money out: {compareText(c.compare.moneyOut, c.currency)}
            </Text>
          </View>
        ) : null}
      </Card>

      {c.cashOutMinor > BigInt(0) ? (
        <Text variant="label" color="textSecondary">
          Includes {m(c.cashOutMinor)} withdrawn as cash - money you took out, not necessarily spent.
        </Text>
      ) : null}
      {c.transfersExcluded.count > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="See transfers between your own wallets, which are not counted"
          onPress={() => openDrilldown(c.drilldowns.transfers, "Transfers between your wallets")}
        >
          <Text variant="caption" color="textMuted">
            {c.transfersExcluded.count} transactions are transfers between your own wallets and are not counted. See them
          </Text>
        </Pressable>
      ) : null}
      {c.pending.count > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="See pending transactions, which are not counted yet"
          onPress={() => openDrilldown(c.drilldowns.pending, "Pending")}
        >
          <Text variant="caption" color="textMuted">
            {c.pending.count} {c.pending.count === 1 ? "transaction is" : "transactions are"} still pending and not counted yet. See {c.pending.count === 1 ? "it" : "them"}
          </Text>
        </Pressable>
      ) : null}

      <Card style={{ gap: space[3] }}>
        <Text variant="bodyStrong">Where it went</Text>
        {c.byCategory.length === 0 ? (
          <Text variant="label" color="textMuted">
            No spending in this period.
          </Text>
        ) : (
          c.byCategory.map((row) => (
            <Pressable
              key={row.category}
              accessibilityRole="button"
              accessibilityLabel={`${categorySummary(row.category, row.amountMinor, row.percentBps, row.count, c.currency)}. See the transactions.`}
              onPress={() => openDrilldown(row.drilldown, row.category)}
              style={{ gap: space[1] }}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[3] }}>
                <Text variant="label" style={{ flexShrink: 1 }}>
                  {row.category}
                </Text>
                <Text variant="label" tabular>
                  {m(row.amountMinor)} · {formatBps(row.percentBps)}
                </Text>
              </View>
              <ProgressBar fraction={bpsFraction(row.percentBps)} label={`${row.category} share of money out`} />
            </Pressable>
          ))
        )}
      </Card>

      {c.topPeople.length > 0 ? (
        <Card style={{ gap: space[2] }}>
          <Text variant="bodyStrong">People and merchants</Text>
          {c.topPeople.slice(0, 5).map((p) => {
            const personId = personIdFromKey(p.key);
            const row = (
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[3] }}>
              <Text variant="label" style={{ flexShrink: 1 }}>
                {p.displayName}
              </Text>
              <Text variant="label" color="textSecondary" tabular>
                {p.sentMinor > BigInt(0) ? `Sent ${m(p.sentMinor)}` : ""}
                {p.sentMinor > BigInt(0) && p.receivedMinor > BigInt(0) ? " · " : ""}
                {p.receivedMinor > BigInt(0) ? `Got ${m(p.receivedMinor)}` : ""}
              </Text>
            </View>
            );
            return personId ? (
              <Pressable
                key={p.key}
                accessibilityRole="button"
                accessibilityLabel={`${p.displayName}. Open.`}
                onPress={() => router.push({ pathname: "/person/[id]", params: { id: personId } })}
              >
                {row}
              </Pressable>
            ) : (
              <View key={p.key}>{row}</View>
            );
          })}
        </Card>
      ) : null}
    </View>
  );
}
