import { getMessages } from "@/i18n/messages";
import { bearerGet, failureForOutcome, failureForStatus, type BearerFailure } from "@/api/bearer";
import type { SupportedCurrency } from "@/lib/money";

import { comparison, minor } from "./parse";
import type { ChosenPeriod } from "./PeriodPicker";
import type { Comparison } from "./types";

// GET /api/mobile/insights/wallets and /business (docs/mobile-api.md). The server does all the sums;
// the app only shows them. An answer that does not parse, or is for another Space, is refused whole.

export type FlowCompare = { moneyIn: Comparison; moneyOut: Comparison; net: Comparison };
export type BalanceTotal = { total: bigint | null; walletsCounted: number; unknown: string[]; outOfDate: string[] };
export type WalletRow = {
  id: string;
  name: string;
  balance: bigint | null;
  status: "confirmed" | "estimated" | "stale" | "unavailable";
  moneyIn: bigint;
  moneyOut: bigint;
  net: bigint;
  outShareBps: number;
};
export type OtherActivity = { moneyIn: bigint; moneyOut: bigint } | null;
type Flow = { currency: SupportedCurrency; moneyIn: bigint; moneyOut: bigint; net: bigint; compare: FlowCompare; wallets: WalletRow[]; other: OtherActivity };
export type WalletsCurrency = Flow & { balance: BalanceTotal; ownTransfers: number };
export type CombinedForecast = {
  currency: SupportedCurrency;
  horizonDays: number;
  walletsCounted: number;
  opening: bigint;
  estimatedEnd: bigint;
  noIncomeEnd: bigint;
  runsOutInDays: number | null;
  shortWallets: { id: string; name: string; inDays: number }[];
};
export type CashFlowCategory = { category: string; amount: bigint; shareBps: number; comparison: Comparison };
export type BusinessCurrency = Flow & {
  inByCategory: CashFlowCategory[];
  outByCategory: CashFlowCategory[];
  balances: { opening: bigint; closing: bigint; walletsCounted: number; leftOut: string[] } | null;
  weekly: { days: number; moneyIn: bigint; moneyOut: bigint } | null;
  cashLeft: { balance: BalanceTotal; days: number | null; moreThanAYear: boolean };
};
export type ViewResult<T> = ({ ok: true; skippedCurrencies: number } & T) | ({ ok: false } & BearerFailure);

type Raw = Record<string, unknown>;
const CURRENCIES: readonly unknown[] = ["RWF", "EUR", "USD"];
const STATUSES: readonly unknown[] = ["confirmed", "estimated", "stale", "unavailable"];

/** Thrown inside the parsers and turned into one failure at the edge. */
class Malformed extends Error {}
function need<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Malformed();
  return value;
}
const rec = (v: unknown): Raw => need(typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Raw) : null);
const list = <T,>(v: unknown, item: (x: unknown) => T): T[] => need(Array.isArray(v) ? v : null).map(item);
const text = (v: unknown): string => need(typeof v === "string" && v.length > 0 ? v : null);
const whole = (v: unknown): number => need(typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);
const money = (v: unknown): bigint => need(minor(v));
const orNull = <T,>(v: unknown, parse: (x: unknown) => T): T | null => (v === null ? null : parse(v));
const currency = (v: unknown) => need(CURRENCIES.includes(v) ? (v as SupportedCurrency) : null);

function balanceTotal(v: unknown): BalanceTotal {
  const r = rec(v);
  return { total: orNull(r.total_minor, money), walletsCounted: whole(r.wallets_counted), unknown: list(r.unknown, text), outOfDate: list(r.out_of_date, text) };
}
function walletRow(v: unknown): WalletRow {
  const r = rec(v);
  return {
    id: text(r.wallet_id),
    name: text(r.name),
    balance: orNull(r.balance_minor, money),
    status: need(STATUSES.includes(r.balance_status) ? (r.balance_status as WalletRow["status"]) : null),
    moneyIn: money(r.money_in_minor),
    moneyOut: money(r.money_out_minor),
    net: money(r.net_minor),
    outShareBps: whole(r.out_share_bps),
  };
}
function flow(r: Raw): Flow {
  const c = rec(r.compare);
  return {
    currency: currency(r.currency),
    moneyIn: money(r.money_in_minor),
    moneyOut: money(r.money_out_minor),
    net: money(r.net_minor),
    compare: { moneyIn: need(comparison(c.money_in)), moneyOut: need(comparison(c.money_out)), net: need(comparison(c.net)) },
    wallets: list(r.wallets, walletRow),
    other: orNull(r.other, (o) => ({ moneyIn: money(rec(o).money_in_minor), moneyOut: money(rec(o).money_out_minor) })),
  };
}
function walletsCurrency(r: Raw): WalletsCurrency {
  return { ...flow(r), balance: balanceTotal(r.balance), ownTransfers: whole(rec(r.own_transfers).count) };
}
function forecast(v: unknown): CombinedForecast {
  const r = rec(v);
  return {
    currency: currency(r.currency),
    horizonDays: whole(r.horizon_days),
    walletsCounted: whole(r.wallets_counted),
    opening: money(r.opening_minor),
    estimatedEnd: money(r.estimated_end_minor),
    noIncomeEnd: money(r.no_income_end_minor),
    runsOutInDays: orNull(r.runs_out_in_days, whole),
    shortWallets: list(r.short_wallets, (w) => ({ id: text(rec(w).wallet_id), name: text(rec(w).name), inDays: whole(rec(w).in_days) })),
  };
}
function category(v: unknown): CashFlowCategory {
  const r = rec(v);
  return { category: text(r.category), amount: money(r.amount_minor), shareBps: whole(r.share_bps), comparison: need(comparison(r.comparison)) };
}
function businessCurrency(r: Raw): BusinessCurrency {
  const left = rec(r.cash_left);
  return {
    ...flow(r),
    inByCategory: list(r.in_by_category, category),
    outByCategory: list(r.out_by_category, category),
    balances: orNull(r.balances, (b) => ({
      opening: money(rec(b).opening_minor),
      closing: money(rec(b).closing_minor),
      walletsCounted: whole(rec(b).wallets_counted),
      leftOut: list(rec(b).left_out, text),
    })),
    weekly: orNull(r.weekly, (w) => ({ days: whole(rec(w).days), moneyIn: money(rec(w).money_in_minor), moneyOut: money(rec(w).money_out_minor) })),
    cashLeft: { balance: balanceTotal(left.balance), days: orNull(left.days, whole), moreThanAYear: left.more_than_a_year === true },
  };
}

function parseView<T>(what: string, status: number, body: unknown, workspaceId: string, read: (body: Raw, shown: Raw[]) => T): ViewResult<T> {
  if (status === 422) return { ok: false, reason: "error", message: getMessages().insights.errors.tooManyPeriod };
  if (status !== 200) return { ok: false, ...failureForStatus(status, what, body) };
  try {
    const b = rec(body);
    if (b.ok !== true || b.workspace_id !== workspaceId) throw new Malformed();
    const all = list(b.currencies, rec);
    // A currency the app cannot format is counted, so the screen can say something is missing.
    const shown = all.filter((c) => CURRENCIES.includes(c.currency));
    return { ok: true, skippedCurrencies: all.length - shown.length, ...read(b, shown) };
  } catch {
    return { ok: false, ...failureForStatus(500, what) };
  }
}

export const parseWalletsView = (status: number, body: unknown, workspaceId: string) =>
  parseView(getMessages().insights.errors.whatAllWallets, status, body, workspaceId, (b, shown) => ({
    currencies: shown.map(walletsCurrency),
    forecast: orNull(b.forecast, forecast),
  }));
export const parseBusinessView = (status: number, body: unknown, workspaceId: string) =>
  parseView(getMessages().insights.errors.whatBusiness, status, body, workspaceId, (_b, shown) => ({ currencies: shown.map(businessCurrency) }));

const query = (p: ChosenPeriod) => {
  const q = new URLSearchParams({ from: p.from, to: p.to, tz: "Africa/Kigali" });
  if (p.custom) q.set("period", "custom");
  return q.toString();
};

export async function fetchWalletsView(workspaceId: string, period: ChosenPeriod) {
  const r = await bearerGet(`/api/mobile/insights/wallets?${query(period)}`);
  return r.kind === "response"
    ? parseWalletsView(r.status, r.body, workspaceId)
    : { ok: false as const, ...failureForOutcome(r, getMessages().insights.errors.whatAllWallets) };
}
export async function fetchBusinessView(workspaceId: string, period: ChosenPeriod) {
  const r = await bearerGet(`/api/mobile/insights/business?${query(period)}`);
  return r.kind === "response"
    ? parseBusinessView(r.status, r.body, workspaceId)
    : { ok: false as const, ...failureForOutcome(r, getMessages().insights.errors.whatBusiness) };
}
