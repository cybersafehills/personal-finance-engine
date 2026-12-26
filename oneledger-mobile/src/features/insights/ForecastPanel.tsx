import { serverText } from "./server-text";
import { localizeAmount } from "@/lib/money";
import { SeePlans } from "@/features/plan/ActionProblem";
import { useMessages } from "@/i18n/messages";
import { useCallback, useState } from "react";
import { View } from "react-native";

import { formatAmount } from "../../../../web/shared/financial";
import { Button, Card, FilterBar, Text } from "@/components/ds";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useQuery } from "@/hooks/useQuery";
import { formatDateTime } from "@/lib/kigali-time";
import { space } from "@/theme/tokens";
import { fetchForecast, FORECAST_DAYS, type ForecastDays, type WalletForecast } from "./forecast";

export function ForecastPanel({ workspaceId, accountId }: { workspaceId: string; accountId: string | null }) {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState<ForecastDays>(30);
  const load = useCallback(() => open ? fetchForecast({ workspaceId, accountId, days }) : Promise.resolve(null), [workspaceId, accountId, days, open]);
  const query = useQuery(load, `${workspaceId}|${accountId ?? "all"}|${days}|${open}`);
  const result = query.data;
  const messages = useMessages();
  const t = messages.insights.forecastPanel;

  return (
    <Card style={{ gap: space[2] }}>
      <Button label={open ? t.hide : t.show} variant="secondary"
        accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} />
      {open ? (
        <>
          <Text variant="caption">{t.intro}</Text>
          <FilterBar label={messages.insights.outlook.howFar} allLabel={null} showLabel={false} options={FORECAST_DAYS.map((day) => ({ value: String(day), label: t.nextDays(day) }))} value={String(days)} onChange={(v) => v && setDays(Number(v) as typeof days)} />
          {query.error || (result && !result.ok) ? (
            <>
              <Text accessibilityLiveRegion="polite">{result && !result.ok ? result.message : t.loadFailed}</Text>
              {result && !result.ok && result.plan ? <SeePlans /> : null}
              <Button label={t.retry} variant="ghost" onPress={query.refresh} />
            </>
          ) : !result ? (
            <Text accessibilityLiveRegion="polite">{t.loading}</Text>
          ) : result.wallets.length === 0 ? (
            <Text>{t.none}</Text>
          ) : (
            <>
              <Text variant="caption" color="textMuted">{t.calculated(formatDateTime(result.computedAt))}</Text>
              {result.wallets.map((wallet) => <WalletOutlook key={wallet.id} wallet={wallet} />)}
            </>
          )}
        </>
      ) : null}
    </Card>
  );
}

function WalletOutlook({ wallet }: { wallet: WalletForecast }) {
  const { amountsHidden } = usePrivacy();
  const [details, setDetails] = useState(false);
  const t = useMessages().insights.forecastPanel;
  const money = (value: bigint) => amountsHidden ? t.amountHidden : localizeAmount(formatAmount(value, "RWF", false));
  return (
    <View style={{ gap: space[2] }}>
      <Text variant="heading">{wallet.name}</Text>
      <Text>{t.starting(money(wallet.opening))}</Text>
      {wallet.balanceAsOf ? <Text variant="caption">{t.asOf(formatDateTime(wallet.balanceAsOf))}</Text> : null}
      <Text>{t.scheduledOnly(money(wallet.scheduledEnd))}</Text>
      <Text>{t.estimatedClose(money(wallet.estimatedEnd))}</Text>
      {wallet.estimatesIncome ? <Text>{t.noIncome(money(wallet.noIncomeEnd))}</Text> : null}
      {wallet.low ? (
        <Text color="attention">{t.low(wallet.low.day, money(wallet.low.amount))}</Text>
      ) : null}
      <Text variant="caption" color="textMuted">{serverText(wallet.disclaimer)}</Text>
      <Button label={details ? t.hideDetails : t.showDetails} variant="ghost"
        accessibilityState={{ expanded: details }} onPress={() => setDetails(!details)} />
      {details ? (
        <>
          {wallet.basis.map((line) => <Text key={line} variant="caption">{serverText(line)}</Text>)}
          {wallet.points.map((point) => (
            <View key={point.day} style={{ gap: 2 }}>
              <Text variant="label">{point.day === 0 ? serverText(point.label) : t.dayPoint(point.day, serverText(point.label))}</Text>
              <Text variant="caption">{t.point(money(point.scheduled), money(point.estimated))}</Text>
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}
