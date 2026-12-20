import type { ReactNode } from "react";
import { formatDateKeyLabel } from "../../lib/format";
import { type Comparison } from "../../lib/insights/insights-math";
import { formatBps, formatMoney } from "../../lib/insights/insights-facts";
import { type InsightsQuery, PERIOD_PRESETS } from "../../lib/insights/insights-params";
import { kigaliDateKey } from "../../lib/kigali-time";
import type { WalletActivity, WalletsCurrency } from "../../lib/insights/wallets-overview";
import { InsightAmount } from "./InsightAmount";

// Pieces shared by "All wallets together" and "Business cash flow".

export const card = "rounded-card border border-border-subtle bg-surface p-4";
const control = "min-h-11 w-full rounded-control border border-border-subtle bg-background px-3 py-2 text-base text-text-primary";
const label = "flex flex-col gap-1 text-xs font-medium text-text-secondary";
const th = "py-1.5 pr-3 text-left text-xs font-medium text-text-muted";
const thRight = "py-1.5 pl-3 text-right text-xs font-medium text-text-muted";
const td = "py-2 pr-3 text-sm text-text-primary";
const tdRight = "whitespace-nowrap py-2 pl-3 text-right text-sm tabular-nums";

export function PeriodForm({ action, query, customLocked }: { action: string; query: InsightsQuery; customLocked: boolean }) {
  return (
    <form method="get" action={action} aria-label="Period" className="grid grid-cols-2 gap-3 rounded-card border border-border-subtle bg-surface p-3 sm:grid-cols-4">
      <label className={`${label} col-span-2 sm:col-span-1`}>
        Period
        <select name="period" defaultValue={query.preset} className={control}>
          {PERIOD_PRESETS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
      </label>
      <label className={label}>
        From
        <input type="date" name="from" defaultValue={query.fromKey} className={control} aria-describedby="period-hint" />
      </label>
      <label className={label}>
        To
        <input type="date" name="to" defaultValue={query.toKey} className={control} aria-describedby="period-hint" />
      </label>
      <div className="flex items-end">
        <button type="submit" className="min-h-11 rounded-control bg-accent px-4 py-2.5 text-sm font-medium text-accent-foreground">Update</button>
      </div>
      <p id="period-hint" className="col-span-2 text-xs text-text-muted sm:col-span-4">
        {customLocked
          ? "Choosing your own dates is included with Personal Plus and Business. Showing this month instead."
          : "From and To apply when Period is “Custom dates” (up to one year)."}
      </p>
    </form>
  );
}

export function changeText(c: Comparison, currency: string): string {
  if (c.deltaMinor === null) return "No earlier activity to compare with";
  if (c.deltaMinor === 0n) return "Same as the period before";
  const pct = c.deltaBps === null ? "" : ` (${formatBps(c.deltaBps)})`;
  return `${formatMoney(c.deltaMinor, currency, { signed: true })}${pct} vs the period before`;
}

export function Figure({ title, amount, tone = "neutral", note }: {
  title: string;
  amount: string;
  tone?: "positive" | "negative" | "neutral";
  note?: ReactNode;
}) {
  return (
    <div className={card}>
      <h3 className="text-xs font-medium text-text-muted">{title}</h3>
      <p className="mt-1 text-xl font-semibold"><InsightAmount text={amount} tone={tone} /></p>
      {note && <p className="mt-1 text-xs text-text-muted">{note}</p>}
    </div>
  );
}

export const names = (list: readonly string[]) => new Intl.ListFormat("en", { type: "conjunction" }).format(list);

function balanceNote(w: WalletActivity): string {
  if (w.balanceMinor === null) return "Balance not known";
  const asOf = w.balanceAsOf ? ` ${formatDateKeyLabel(kigaliDateKey(w.balanceAsOf))}` : "";
  return w.balanceStatus === "stale" ? `Last known${asOf}` : w.balanceStatus === "estimated" ? "Estimated" : "Confirmed";
}

export function WalletTable({ wallets, other, currency }: { wallets: WalletActivity[]; other: WalletsCurrency["other"]; currency: string }) {
  const money = (v: bigint) => formatMoney(v, currency);
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`Wallets table, ${currency} (scrolls sideways)`}>
      <table className="w-full min-w-[30rem]">
        <caption className="sr-only">Balance, money in and money out by wallet, {currency}</caption>
        <thead>
          <tr>
            <th scope="col" className={th}>Wallet</th>
            <th scope="col" className={thRight}>Balance</th>
            <th scope="col" className={thRight}>Money in</th>
            <th scope="col" className={thRight}>Money out</th>
            <th scope="col" className={thRight}>Net</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border-subtle">
          {wallets.map((w) => (
            <tr key={w.walletId}>
              <th scope="row" className={`${td} text-left font-medium`}>
                {w.name}
                <span className="block text-xs font-normal text-text-muted">{balanceNote(w)}</span>
              </th>
              <td className={tdRight}>{w.balanceMinor === null ? "—" : <InsightAmount text={money(w.balanceMinor)} />}</td>
              <td className={tdRight}><InsightAmount text={money(w.moneyInMinor)} /></td>
              <td className={tdRight}><InsightAmount text={money(w.moneyOutMinor)} /></td>
              <td className={tdRight}><InsightAmount text={formatMoney(w.netMinor, currency, { signed: true })} /></td>
            </tr>
          ))}
          {other && (
            <tr>
              <th scope="row" className={`${td} text-left font-medium`}>
                Other activity
                <span className="block text-xs font-normal text-text-muted">Archived wallets, or no wallet recorded</span>
              </th>
              <td className={tdRight}>—</td>
              <td className={tdRight}><InsightAmount text={money(other.moneyInMinor)} /></td>
              <td className={tdRight}><InsightAmount text={money(other.moneyOutMinor)} /></td>
              <td className={tdRight}><InsightAmount text={formatMoney(other.moneyInMinor - other.moneyOutMinor, currency, { signed: true })} /></td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function TooMuchActivity() {
  return (
    <div role="alert" className={`${card} text-sm text-text-secondary`}>
      This period has too many transactions to total reliably. Choose a shorter one. Nothing is shown rather than a partial total.
    </div>
  );
}
