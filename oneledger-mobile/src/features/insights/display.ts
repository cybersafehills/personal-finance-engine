import { getMessages } from "@/i18n/messages";
import { formatMoney, type SupportedCurrency } from "@/lib/money";

import type { Comparison } from "./types";

/** Basis points -> "76.5%" (one decimal, truncated: 7654 -> "76.5%"). */
export function formatBps(bps: number): string {
  const negative = bps < 0;
  const abs = Math.abs(Math.trunc(bps));
  return `${negative ? "−" : ""}${getMessages().insights.display.percent(Math.floor(abs / 100), Math.floor((abs % 100) / 10))}`;
}

/** Fraction 0-1 for a bar from basis points. */
export function bpsFraction(bps: number): number {
  return Math.min(1, Math.max(0, bps / 10000));
}

/**
 * "Up 12.3% from the previous period" / "No earlier period to compare with".
 * `moreIsBad` flips the tone words for spending ("Up" is the same text either
 * way; only the caller's colour choice differs).
 */
export function compareText(c: Comparison, currency: SupportedCurrency): string {
  const words = getMessages().insights.display;
  if (c.previousMinor === null || c.deltaMinor === null) {
    return words.noEarlier;
  }
  if (c.deltaMinor === BigInt(0)) return words.sameAsPrevious;
  const pct = c.deltaBps === null ? "" : formatBps(Math.abs(c.deltaBps));
  const amount = formatMoney(c.deltaMinor < BigInt(0) ? -c.deltaMinor : c.deltaMinor, currency);
  return words.changed(c.deltaMinor > BigInt(0), amount, pct);
}

export function netTone(net: bigint): "positive" | "attention" | "neutral" {
  return net > BigInt(0) ? "positive" : net < BigInt(0) ? "attention" : "neutral";
}

/** A one-line, screen-reader friendly description of a category row. */
export function categorySummary(category: string, amount: bigint, bps: number, count: number, currency: SupportedCurrency): string {
  return getMessages().insights.display.categorySummary(category, formatMoney(amount, currency), formatBps(bps), count);
}

export const DRILLDOWN_TITLES: Record<string, string> = {
  get money_in() { return getMessages().insights.overview.moneyIn; },
  get money_out() { return getMessages().insights.overview.moneyOut; },
  get transfers() { return getMessages().insights.overview.transfersTitle; },
  get pending() { return getMessages().insights.overview.pending; },
  get cash_out() { return getMessages().activity.drilldown.cash_out; },
  get refunds() { return getMessages().activity.drilldown.refunds; },
  get account() { return getMessages().activity.drilldown.account; },
  get counterparty_sent() { return getMessages().activity.drilldown.counterparty_sent; },
  get counterparty_received() { return getMessages().activity.drilldown.counterparty_received; },
};
