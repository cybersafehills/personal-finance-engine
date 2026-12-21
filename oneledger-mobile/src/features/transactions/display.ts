import { getMessages, lookup } from "@/i18n/messages";
import { dateGroupLabel, kigaliDateKey, monthLong } from "@/lib/kigali-time";
import { formatRwf, localizeAmount } from "@/lib/money";

import { formatAmount, isCurrency } from "../../../../web/shared/financial";

import type { TransactionRow } from "./queries";

// Presentation rules for a transaction, ported from the web
// (lib/display-name.ts, components/TransactionItem.tsx,
// components/TransactionList.tsx). Never changes stored data.

/** Human-readable counterparty label. */
export function displayName(
  transaction: Pick<TransactionRow, "counterparty_name" | "transaction_type">,
): string {
  const raw = transaction.counterparty_name;
  if (!raw) {
    return transaction.transaction_type === "airtime" ? "MTN Airtime" : getMessages().activity.unknownName;
  }
  // MTN's airtime SMS sometimes renders the counterparty as "Airtime with
  // token and ET Id: ..."; show one consistent label instead. Airtel's keeps its own name.
  if ((transaction.transaction_type === "airtime" && !/\bairtel\b/i.test(raw)) || raw.startsWith("Airtime with token")) {
    return "MTN Airtime";
  }
  return raw;
}

/** Paid to a company rather than a person, so its logo may stand for it. */
export function isBusinessPayment(transaction: Pick<TransactionRow, "transaction_type" | "counterparty_name">): boolean {
  return ["airtime", "merchant_payment", "bill_payment"].includes(transaction.transaction_type) || displayName(transaction) === "MTN Airtime";
}

export function isFailed(transaction: Pick<TransactionRow, "status" | "settlement_state">): boolean {
  return ["failed", "reversed", "cancelled"].includes(transaction.settlement_state ?? transaction.status);
}

export function isPending(transaction: Pick<TransactionRow, "status" | "settlement_state">): boolean {
  return !isFailed(transaction) && (transaction.settlement_state != null ? transaction.settlement_state !== "settled" : transaction.status !== "success");
}

const REVIEW_STATUSES = ["provisional", "suggested", "conflict"];

/**
 * A list-friendly name. Mobile-money messages write people as "Anselme MVUKIYEHE";
 * shouting surnames make a list hard to scan, so a name that mixes normal and
 * all-capital words has the capital ones softened. A name written entirely in
 * capitals (usually a business) is left exactly as recorded.
 */
export function rowName(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  if (!words.some((w) => /\p{Ll}/u.test(w))) return name;
  return words
    .map((w) => (w.length > 3 && /\p{Lu}/u.test(w) && !/\p{Ll}|\d/u.test(w) ? w.charAt(0) + w.slice(1).toLowerCase() : w))
    .join(" ");
}

export function needsReview(
  transaction: Pick<TransactionRow, "category_decision_status">,
): boolean {
  return REVIEW_STATUSES.includes(transaction.category_decision_status);
}

export type ReviewPrompt = {
  /** One line explaining why OneLedger wants a look. */
  message: string;
  /** Null when there is nothing safe to confirm (e.g. rules disagree). */
  confirmLabel: string | null;
  dismissLabel: string;
};

/**
 * What the review card says and which actions it offers. Mirrors the web's
 * review queue: a suggestion can be accepted, an auto-applied category can
 * be confirmed, and a conflict can only be cleared (nothing is applied on
 * the user's behalf when rules disagree).
 */
export function reviewPrompt(
  transaction: Pick<
    TransactionRow,
    "category_decision_status" | "category" | "suggested_category"
  >,
): ReviewPrompt {
  const status = transaction.category_decision_status;
  const { activity } = getMessages();
  const t = activity.txn;
  if (status === "suggested" && transaction.suggested_category) {
    return {
      message: t.suggested(activity.categoryName(transaction.suggested_category)),
      confirmLabel: t.useIt,
      dismissLabel: t.notRight,
    };
  }
  if (status === "provisional" && transaction.category) {
    return {
      message: t.filedUnder(activity.categoryName(transaction.category)),
      confirmLabel: t.looksRight,
      dismissLabel: t.notRight,
    };
  }
  if (status === "conflict") {
    return {
      message: t.conflict,
      confirmLabel: null,
      dismissLabel: t.clear,
    };
  }
  return { message: t.needsCategory, confirmLabel: null, dismissLabel: t.clear };
}

/**
 * A stored amount in the row's own currency, unsigned for RWF. The legacy
 * `*_rwf` columns hold minor units of that currency, so never assume RWF.
 */
export function formatRowAmount(value: number, currency: string): string {
  const code = currency.trim();
  if (!Number.isSafeInteger(value) || !isCurrency(code)) return getMessages().activity.txn.amountUnavailable;
  return code === "RWF" ? formatRwf(value) : localizeAmount(formatAmount(value, code, false));
}

/** What happened to a row that moved no money or hasn't settled; null once settled. */
export function settlementLabel(
  transaction: Pick<TransactionRow, "status" | "settlement_state">,
): string | null {
  const state = transaction.settlement_state ?? transaction.status;
  const t = getMessages().activity.txn;
  if (isFailed(transaction)) {
    if (state === "reversed") return t.reversed;
    return state === "cancelled" ? t.cancelled : t.failedNoMoney;
  }
  if (!isPending(transaction)) return null;
  return state === "unknown" || transaction.status === "unknown" ? t.unconfirmed : t.pending;
}

/** Signed effect (not for showing a row's amount on its own): + in, − out, 0 for neutral or unsettled. */
export function signedAmountRwf(
  transaction: Pick<TransactionRow, "direction" | "amount_rwf" | "status">,
): number {
  if (isFailed(transaction) || isPending(transaction)) return 0;
  if (transaction.direction === "in") return transaction.amount_rwf;
  if (transaction.direction === "out") return -transaction.amount_rwf;
  return 0;
}

/** "merchant_payment" -> "Payment to a business"; unknown types are tidied. */
export function transactionTypeLabel(type: string): string {
  const t = getMessages().activity.txn;
  const known = lookup(t.types, type);
  if (known) return known;
  const words = type.replace(/_/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : t.typeFallback;
}

export type TransactionSection<T> = { title: string; data: T[] };

/** Groups newest-first rows into Today / Yesterday / "August 18" sections. */
export function groupByDay<T extends Pick<TransactionRow, "occurred_at">>(
  transactions: T[],
  nowIso: string,
): TransactionSection<T>[] {
  const sections: TransactionSection<T>[] = [];
  for (const transaction of transactions) {
    const title = dateGroupLabel(transaction.occurred_at, nowIso);
    const last = sections[sections.length - 1];
    if (last && last.title === title) last.data.push(transaction);
    else sections.push({ title, data: [transaction] });
  }
  return sections;
}

type BalanceRow = {
  balance_after_rwf: number;
  occurred_at: string;
  direction: string;
  principal_effect_rwf: number | null;
};

/**
 * The newest internally-consistent balance snapshot. MTN occasionally sends
 * a "received" SMS whose Balance: line hasn't caught up with the credit it
 * reports; a wallet can't go negative, so receiving money can never leave
 * the balance below the amount just credited. Such a row is skipped.
 * (Same rule as web getCurrentBalance, PR #173.)
 */
export function pickPlausibleBalance(
  rows: BalanceRow[],
): { amountRwf: number; asOfIso: string } | null {
  const plausible = rows.find(
    (row) =>
      row.direction !== "in" ||
      row.principal_effect_rwf === null ||
      row.balance_after_rwf >= row.principal_effect_rwf,
  );
  return plausible
    ? { amountRwf: plausible.balance_after_rwf, asOfIso: plausible.occurred_at }
    : null;
}

/** Today's settled money in / out (principal + fees), as positive numbers. */
export function sumTodayTotals(
  rows: { direction: string; principal_effect_rwf: number | null; fee_effect_rwf: number | null }[],
): { spentRwf: number; receivedRwf: number } {
  let spentRwf = 0;
  let receivedRwf = 0;
  for (const row of rows) {
    const effect = Number(row.principal_effect_rwf ?? 0) + Number(row.fee_effect_rwf ?? 0);
    if (row.direction === "out") spentRwf += Math.abs(effect);
    else if (row.direction === "in") receivedRwf += effect;
  }
  return { spentRwf, receivedRwf };
}

/** Escapes what a user might type that PostgREST's `or` filter treats as syntax. */
export function safeSearchTerm(q: string): string {
  return q.trim().replace(/[%,()]/g, " ").trim();
}

/**
 * The wider period a day belongs to, for Minimal's Activity: "This week" (the last 7 days),
 * "Earlier this month", then one heading per older month ("November", or "November 2025"
 * in another year). Kigali dates, like the day headings.
 */
export function periodLabel(instantIso: string, nowIso: string): string {
  const day = kigaliDateKey(instantIso);
  const today = kigaliDateKey(nowIso);
  const [y, m, d] = day.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  const daysAgo = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(y, m - 1, d)) / 86400000);
  const t = getMessages().activity.periods;
  if (daysAgo < 7) return t.thisWeek;
  if (y === ty && m === tm) return t.earlierThisMonth;
  // A heading on its own line: capitalised in every language (French month names are lower case).
  const month = monthLong(m - 1).replace(/^./, (c) => c.toUpperCase());
  return y === ty ? month : t.monthYear(month, y);
}

export type PeriodSection<T> = TransactionSection<T> & {
  period: string;
  /** The first day section of its period: draws the period heading. */
  opensPeriod: boolean;
  /** The last day section of the first period: the sponsored spot goes after it (before the next period, or at the end when there is only one). */
  closesFirstPeriod: boolean;
};

/** Day sections, each tagged with its period (see periodLabel). */
export function groupByPeriod<T extends Pick<TransactionRow, "occurred_at">>(transactions: T[], nowIso: string): PeriodSection<T>[] {
  const days = groupByDay(transactions, nowIso);
  const periods = days.map((s) => periodLabel(s.data[0].occurred_at, nowIso));
  return days.map((s, i) => ({
    ...s,
    period: periods[i],
    opensPeriod: i === 0 || periods[i - 1] !== periods[i],
    closesFirstPeriod: periods[i] === periods[0] && (i + 1 === days.length || periods[i + 1] !== periods[i]),
  }));
}
