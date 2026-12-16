import { View } from "react-native";

import { Card, StatTile, Text } from "@/components/ds";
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
  return {
    money: (v: bigint) => (hidden ? "••••••" : formatMoney(v, currency)),
    signed: (v: bigint) => (hidden ? "••••••" : `${v > 0n ? "+" : ""}${formatMoney(v, currency)}`),
    change: (c: Comparison) => (hidden ? "Change hidden" : compareText(c, currency)),
  };
}

export const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
export const wallets = (n: number) => `${n} ${n === 1 ? "wallet" : "wallets"}`;
export function names(list: readonly string[]): string {
  return list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

export function FlowSummary({ currency, moneyIn, moneyOut, net, compare }: { currency: SupportedCurrency; moneyIn: bigint; moneyOut: bigint; net: bigint; compare: FlowCompare }) {
  const m = useMoney(currency);
  return (
    <>
      <View style={{ flexDirection: "row", gap: space[3] }}>
        <View style={{ flex: 1 }}><StatTile label="Money in" value={m.money(moneyIn)} /></View>
        <View style={{ flex: 1 }}><StatTile label="Money out" value={m.money(moneyOut)} /></View>
      </View>
      <Card style={{ gap: space[1] }}>
        <Text variant="caption" color="textMuted">Net (in minus out)</Text>
        <Text variant="title" tabular>{m.signed(net)}</Text>
        <Text variant="caption" color="textSecondary">Money in: {m.change(compare.moneyIn)}</Text>
        <Text variant="caption" color="textSecondary">Money out: {m.change(compare.moneyOut)}</Text>
      </Card>
    </>
  );
}

/** Which wallets the total leaves out, and which may be old. Nothing when all are known. */
export function BalanceGaps({ balance }: { balance: BalanceTotal }) {
  return (
    <>
      {balance.unknown.length > 0 ? <Text variant="caption" color="textMuted">Not counted, balance not known: {names(balance.unknown)}.</Text> : null}
      {balance.outOfDate.length > 0 ? <Text variant="caption" color="textMuted">May be out of date: {names(balance.outOfDate)}.</Text> : null}
    </>
  );
}

const STATUS = { confirmed: "", estimated: " · estimated", stale: " · last known", unavailable: "" } as const;

export function WalletRows({ rows, other, currency }: { rows: WalletRow[]; other: OtherActivity; currency: SupportedCurrency }) {
  const m = useMoney(currency);
  return (
    <Card style={{ gap: space[3] }}>
      <Text variant="bodyStrong">Wallet by wallet</Text>
      {rows.map((w) => (
        <View key={w.id} accessible style={{ gap: 2 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[3] }}>
            <Text variant="label" style={{ flexShrink: 1 }}>{w.name}</Text>
            <Text variant="label" tabular>{w.balance === null ? "Balance not known" : `${m.money(w.balance)}${STATUS[w.status]}`}</Text>
          </View>
          <Text variant="caption" color="textMuted" tabular>In {m.money(w.moneyIn)} · Out {m.money(w.moneyOut)}</Text>
        </View>
      ))}
      {other ? (
        <View accessible style={{ gap: 2 }}>
          <Text variant="label">Other activity</Text>
          <Text variant="caption" color="textMuted" tabular>In {m.money(other.moneyIn)} · Out {m.money(other.moneyOut)}</Text>
          <Text variant="caption" color="textMuted">Archived wallets, or no wallet recorded.</Text>
        </View>
      ) : null}
    </Card>
  );
}
