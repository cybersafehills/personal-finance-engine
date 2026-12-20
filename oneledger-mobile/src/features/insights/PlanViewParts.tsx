import { getMessages, useMessages } from "@/i18n/messages";
import { View } from "react-native";

import { Card, StatPair, StatTile, Text } from "@/components/ds";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { formatMoney, type SupportedCurrency } from "@/lib/money";
import { space } from "@/theme/tokens";

import { compareText } from "./display";
import type { BalanceTotal, FlowCompare, OtherActivity, WalletRow } from "./plan-views";
import type { Comparison } from "./types";

// Pieces shared by "All wallets together" and "Business cash flow". Every amount honours hidden mode.

export function useMoney(currency: SupportedCurrency) {
  const { amountsHidden, fullPrivacy } = usePrivacy();
  const hidden = amountsHidden || fullPrivacy;
  const w = useMessages().insights.planViews;
  return {
    money: (v: bigint) => (hidden ? "••••••" : formatMoney(v, currency)),
    signed: (v: bigint) => (hidden ? "••••••" : `${v > 0n ? "+" : ""}${formatMoney(v, currency)}`),
    change: (c: Comparison) => (hidden ? w.changeHidden : compareText(c, currency)),
  };
}

export const days = (n: number) => getMessages().insights.planViews.days(n);
export const wallets = (n: number) => getMessages().insights.planViews.wallets(n);
export function names(list: readonly string[]): string {
  return list.length < 2 ? list.join("") : getMessages().insights.planViews.and(list.slice(0, -1).join(", "), list[list.length - 1]);
}

export function FlowSummary({ currency, moneyIn, moneyOut, net, compare }: { currency: SupportedCurrency; moneyIn: bigint; moneyOut: bigint; net: bigint; compare: FlowCompare }) {
  const m = useMoney(currency);
  const t = useMessages().insights;
  return (
    <>
      <StatPair
        first={<StatTile label={t.overview.moneyIn} value={m.money(moneyIn)} />}
        second={<StatTile label={t.overview.moneyOut} value={m.money(moneyOut)} />}
      />
      <Card style={{ gap: space[1] }}>
        <Text variant="caption" color="textMuted">{t.planViews.netInOut}</Text>
        <Text variant="title" tabular>{m.signed(net)}</Text>
        <Text variant="caption" color="textSecondary">{t.overview.moneyInChange(m.change(compare.moneyIn))}</Text>
        <Text variant="caption" color="textSecondary">{t.overview.moneyOutChange(m.change(compare.moneyOut))}</Text>
      </Card>
    </>
  );
}

/** Which wallets the total leaves out, and which may be old. Nothing when all are known. */
export function BalanceGaps({ balance }: { balance: BalanceTotal }) {
  const t = useMessages().insights.planViews;
  return (
    <>
      {balance.unknown.length > 0 ? <Text variant="caption" color="textMuted">{t.notCounted(names(balance.unknown))}</Text> : null}
      {balance.outOfDate.length > 0 ? <Text variant="caption" color="textMuted">{t.outOfDate(names(balance.outOfDate))}</Text> : null}
    </>
  );
}

export function WalletRows({ rows, other, currency }: { rows: WalletRow[]; other: OtherActivity; currency: SupportedCurrency }) {
  const m = useMoney(currency);
  const t = useMessages().insights.planViews;
  const status = { confirmed: "", estimated: t.estimated, stale: t.lastKnown, unavailable: "" };
  return (
    <Card style={{ gap: space[3] }}>
      <Text variant="bodyStrong">{t.walletByWallet}</Text>
      {rows.map((w) => (
        <View key={w.id} accessible style={{ gap: 2 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[3] }}>
            <Text variant="label" style={{ flexShrink: 1 }}>{w.name}</Text>
            <Text variant="label" tabular>{w.balance === null ? t.balanceUnknown : `${m.money(w.balance)}${status[w.status]}`}</Text>
          </View>
          <Text variant="caption" color="textMuted" tabular>{t.inOut(m.money(w.moneyIn), m.money(w.moneyOut))}</Text>
        </View>
      ))}
      {other ? (
        <View accessible style={{ gap: 2 }}>
          <Text variant="label">{t.other}</Text>
          <Text variant="caption" color="textMuted" tabular>{t.inOut(m.money(other.moneyIn), m.money(other.moneyOut))}</Text>
          <Text variant="caption" color="textMuted">{t.otherNote}</Text>
        </View>
      ) : null}
    </Card>
  );
}
