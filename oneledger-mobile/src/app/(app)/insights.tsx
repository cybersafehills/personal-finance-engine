import { SeePlans } from "@/features/plan/ActionProblem";
import { useMessages } from "@/i18n/messages";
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
  const msg = useMessages();
  const t = msg.insights.overview;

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
      <ScreenHeader title={t.title} subtitle={t.subtitle} />

      {forecastEnabled ? (
        <Button label={t.outlookButton} variant="secondary" accessibilityHint={t.outlookHint}
          onPress={() => router.push("/forecast")} />
      ) : null}

      {walletList.length > 1 ? (
        <Button label={t.allWalletsButton} variant="secondary" accessibilityHint={t.allWalletsHint}
          onPress={() => router.push("/all-wallets")} />
      ) : null}
      {active?.kind === "organization" ? (
        <Button label={t.businessButton} variant="secondary" accessibilityHint={t.businessHint}
          onPress={() => router.push("/business-cash-flow")} />
      ) : null}

      <PeriodPicker choice={choice} />

      {walletList.length > 1 ? (
        <FilterBar label={t.wallet} allLabel={t.allWallets} showLabel={false} options={walletList.map((w) => ({ value: w.id, label: w.name }))} value={walletId} onChange={setWalletId} />
      ) : null}

      {(loading && !data) || switching ? (
        <SkeletonRows count={5} label={msg.common.loading} />
      ) : result && !result.ok ? (
        <EmptyState
          title={result.message}
          action={
            result.plan ? <SeePlans /> : result.reason === "unavailable" ? undefined : (
              <Button label={msg.common.tryAgain} variant="secondary" onPress={refresh} />
            )
          }
        />
      ) : result && result.ok ? (
        result.overview.currencies.length === 0 ? (
          <EmptyState
            variant="setup"
            title={t.emptyTitle}
            description={t.emptyBody}
          />
        ) : (
          <>
            {/* Only beside a real review: there is activity and it loaded. */}
            {foldOn ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
                <FoldFigure pose="spending-review" height={80} enter />
                <Text variant="label" color="textSecondary" style={{ flex: 1 }}>
                  {t.lookBack}
                </Text>
              </View>
            ) : null}
            {result.overview.currencies.map((c) => (
              <CurrencySection key={c.currency} c={c} multi={result.overview.currencies.length > 1} />
            ))}
            {result.overview.skippedCurrencies > 0 ? (
              <Text variant="caption" color="textMuted">
                {t.skippedCurrencies}
              </Text>
            ) : null}
            {result.overview.latestTxnAt ? (
              <Text variant="caption" color="textMuted">
                {t.basedOn(formatDateTime(result.overview.latestTxnAt))}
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
  const t = useMessages().insights.overview;
  return (
    <View style={{ gap: space[3] }}>
      {multi ? <Text variant="heading">{c.currency}</Text> : null}

      <StatPair
        first={
          <Pressable
            style={{ flexGrow: 1 }}
            accessibilityRole="button"
            accessibilityLabel={t.moneyInA11y(m(c.moneyInMinor))}
            onPress={() => openDrilldown(c.drilldowns.moneyIn, t.moneyIn)}
          >
            <StatTile label={t.moneyIn} value={m(c.moneyInMinor)} hint={t.transactions(c.countIn)} />
          </Pressable>
        }
        second={
          <Pressable
            style={{ flexGrow: 1 }}
            accessibilityRole="button"
            accessibilityLabel={t.moneyOutA11y(m(c.moneyOutMinor))}
            onPress={() => openDrilldown(c.drilldowns.moneyOut, t.moneyOut)}
          >
            <StatTile label={t.moneyOut} value={m(c.moneyOutMinor)} hint={t.transactions(c.countOut)} />
          </Pressable>
        }
      />

      <Card style={{ gap: space[1] }}>
        <Text variant="caption" color="textMuted">
          {t.net}
        </Text>
        <Text variant="title" tabular>
          {c.netMinor > BigInt(0) ? "+" : ""}
          {m(c.netMinor)}
        </Text>
        <Badge variant={net}>{net === "positive" ? t.moreIn : net === "attention" ? t.moreOut : t.even}</Badge>
        {c.compare ? (
          <View style={{ gap: 2, marginTop: space[2] }}>
            <Text variant="caption" color="textSecondary">
              {t.moneyInChange(compareText(c.compare.moneyIn, c.currency))}
            </Text>
            <Text variant="caption" color="textSecondary">
              {t.moneyOutChange(compareText(c.compare.moneyOut, c.currency))}
            </Text>
          </View>
        ) : null}
      </Card>

      {c.cashOutMinor > BigInt(0) ? (
        <Text variant="label" color="textSecondary">
          {t.cashOut(m(c.cashOutMinor))}
        </Text>
      ) : null}
      {c.transfersExcluded.count > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.transfersA11y}
          onPress={() => openDrilldown(c.drilldowns.transfers, t.transfersTitle)}
        >
          <Text variant="caption" color="textMuted">
            {t.transfersNote(c.transfersExcluded.count)}
          </Text>
        </Pressable>
      ) : null}
      {c.pending.count > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.pendingA11y}
          onPress={() => openDrilldown(c.drilldowns.pending, t.pending)}
        >
          <Text variant="caption" color="textMuted">
            {t.pendingNote(c.pending.count)}
          </Text>
        </Pressable>
      ) : null}

      <Card style={{ gap: space[3] }}>
        <Text variant="bodyStrong">{t.whereItWent}</Text>
        {c.byCategory.length === 0 ? (
          <Text variant="label" color="textMuted">
            {t.noSpending}
          </Text>
        ) : (
          c.byCategory.map((row) => (
            <Pressable
              key={row.category}
              accessibilityRole="button"
              accessibilityLabel={t.categoryA11y(categorySummary(row.category, row.amountMinor, row.percentBps, row.count, c.currency))}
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
              <ProgressBar fraction={bpsFraction(row.percentBps)} label={t.shareOfOut(row.category)} />
            </Pressable>
          ))
        )}
      </Card>

      {c.topPeople.length > 0 ? (
        <Card style={{ gap: space[2] }}>
          <Text variant="bodyStrong">{t.people}</Text>
          {c.topPeople.slice(0, 5).map((p) => {
            const personId = personIdFromKey(p.key);
            const row = (
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[3] }}>
              <Text variant="label" style={{ flexShrink: 1 }}>
                {p.displayName}
              </Text>
              <Text variant="label" color="textSecondary" tabular>
                {p.sentMinor > BigInt(0) ? t.sent(m(p.sentMinor)) : ""}
                {p.sentMinor > BigInt(0) && p.receivedMinor > BigInt(0) ? " · " : ""}
                {p.receivedMinor > BigInt(0) ? t.got(m(p.receivedMinor)) : ""}
              </Text>
            </View>
            );
            return personId ? (
              <Pressable
                key={p.key}
                accessibilityRole="button"
                accessibilityLabel={t.openA11y(p.displayName)}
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
