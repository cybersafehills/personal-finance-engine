// Lender summary (credits service `specialized_report`): the pure maths. Every figure the PDF
// shows comes from computeLenderFigures; the PDF only formats the stored result. Built ONLY from
// the Space's recorded transactions: nothing is estimated, nothing comes from an AI model.
//
// Zero server imports, zero DB access: unit-tested with
// `deno test --config web/lib/deno.json web/lib web/shared` (lender_summary_math_test.ts).
//
// Rules, stated here and printed in the PDF footnotes (LENDER_RULES):
//   * Income   = money received (principal of incoming transactions).
//   * Spending = money sent (principal of outgoing transactions) plus every provider fee.
//   * Net      = income - spending, so every row of the monthly table adds up on its face.
//   * Transfers between the person's own wallets are neither income nor spending: both legs of a
//     confirmed transfer link, and transactions with a counterparty marked as "My account", are
//     excluded by the caller (excludedIds), the same set Reports and Insights exclude. The fee
//     paid on such a transfer is spending.
//   * Only the Space's main currency is counted; transactions in any other currency are left out
//     of every total and listed by currency code in the PDF.
//   * Averages divide by the number of months in the period; a month with no transactions counts
//     as zero.
//   * Regular income source: inflows from the same counterparty (or, when a transaction has no
//     counterparty, the same normalised description) received in at least two thirds of the
//     months of the period (2 of 3, 4 of 6, 8 of 12). Its average monthly amount is its total
//     over the period divided by the number of months in the period.

import {
  localMidnightUtc,
  shiftDateKey,
  zonedDateKey,
} from "./report-period.ts";
import {
  addMonthsToDateKey,
  firstOfMonthDateKey,
  statementPeriodLabel,
} from "./statement-period.ts";

export const LENDER_SUMMARY_MONTHS = [3, 6, 12] as const;
export type LenderSummaryMonths = (typeof LENDER_SUMMARY_MONTHS)[number];

export function isLenderSummaryMonths(v: unknown): v is LenderSummaryMonths {
  return v === 3 || v === 6 || v === 12;
}

/** The footnotes printed on every lender summary. Stored with the figures so a download shows exactly what was charged for. */
export const LENDER_RULES = {
  source:
    "Built only from the transactions recorded in OneLedger for this Space. It is not a bank statement and not an audited document, and nothing in it is estimated.",
  transfers:
    "Transfers between the person's own wallets and accounts are not counted as income or spending; the fees paid on them are spending.",
  definitions:
    "Income is money received. Spending is money sent plus provider fees. Net cash flow is income minus spending.",
  averages:
    "Averages divide by the number of months in the period; a month with no transactions counts as zero.",
  regularIncome:
    "A regular income source is money received from the same sender (or, when no sender is recorded, the same description) in at least two thirds of the months in the period: 2 of 3, 4 of 6 or 8 of 12. Its average monthly amount is its total divided by the number of months in the period.",
  balances:
    "Opening and closing balances add up the balances reported by the providers for every account of this Space in its main currency. When any one of them is not recorded, they are shown as not available.",
} as const;

// ---------------------------------------------------------------------------
// Period: whole calendar months ending with the last complete month
// ---------------------------------------------------------------------------

export type LenderPeriod = {
  months: LenderSummaryMonths;
  timezone: string;
  /** Inclusive first local day, "YYYY-MM-DD" (the 1st of the first month). */
  startDateKey: string;
  /** Inclusive last local day, "YYYY-MM-DD" (the last day of the last complete month). */
  endDateKey: string;
  periodStartUtc: Date;
  /** Exclusive: local midnight on the 1st of the current month. */
  periodEndUtc: Date;
  /** "YYYY-MM" for every month of the period, oldest first. */
  monthKeys: string[];
  label: string;
};

/**
 * The last `months` whole calendar months before the current month, in `timezone`.
 * Generalises lib/statement-period.ts's `last_month` preset (never "to now").
 */
export function resolveLenderPeriod(
  months: LenderSummaryMonths,
  timezone: string,
  now: Date = new Date(),
): LenderPeriod {
  const today = zonedDateKey(now, timezone);
  const firstThisMonth = firstOfMonthDateKey(today);
  const startDateKey = addMonthsToDateKey(firstThisMonth, -months);
  const endDateKey = shiftDateKey(firstThisMonth, -1);
  const monthKeys: string[] = [];
  for (let i = 0; i < months; i++) {
    monthKeys.push(addMonthsToDateKey(startDateKey, i).slice(0, 7));
  }
  return {
    months,
    timezone,
    startDateKey,
    endDateKey,
    periodStartUtc: localMidnightUtc(startDateKey, timezone),
    periodEndUtc: localMidnightUtc(firstThisMonth, timezone),
    monthKeys,
    label: statementPeriodLabel(startDateKey, endDateKey),
  };
}

/** "September 2026" for "2026-09". */
export function monthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

// ---------------------------------------------------------------------------
// Figures
// ---------------------------------------------------------------------------

export type LenderFact = {
  id: string;
  /** ISO 8601 instant. */
  occurredAt: string;
  direction: "in" | "out" | "neutral";
  /** Signed, from the accounting engine (>= 0 in, <= 0 out). */
  principalEffectMinor: number;
  /** Signed, <= 0. */
  feeEffectMinor: number;
  currency: string;
  /** Merge-resolved counterparty id, or null. */
  counterpartyId: string | null;
  /** The counterparty's display name (merge-resolved when there is an id), or the raw label. */
  counterpartyName: string | null;
};

export type LenderMonth = {
  month: string;
  label: string;
  incomeMinor: number;
  spendingMinor: number;
  netMinor: number;
};

export type LenderIncomeSource = {
  name: string;
  monthsPresent: number;
  totalMinor: number;
  averageMonthlyMinor: number;
};

export type LenderFigures = {
  version: 1;
  spaceName: string;
  months: LenderSummaryMonths;
  timezone: string;
  currency: string;
  periodStart: string;
  periodEnd: string;
  periodLabel: string;
  generatedAt: string;
  monthly: LenderMonth[];
  totals: { incomeMinor: number; spendingMinor: number; netMinor: number };
  averages: { incomeMinor: number; spendingMinor: number; netMinor: number };
  /** null = not available (never a guessed figure). */
  openingBalanceMinor: number | null;
  closingBalanceMinor: number | null;
  regularIncome: LenderIncomeSource[];
  /** Months a source must appear in to be regular (2, 4 or 8). */
  regularIncomeThreshold: number;
  /** Other currencies left out of every total. */
  excludedCurrencies: { currency: string; transactionCount: number }[];
  /** Transactions left out as transfers between the person's own wallets. */
  excludedTransferCount: number;
  /** Main-currency transactions counted. */
  transactionCount: number;
  rules: typeof LENDER_RULES;
};

/** Months a source must appear in: two thirds of the period, rounded up (2 of 3, 4 of 6, 8 of 12). */
export function regularIncomeThreshold(months: number): number {
  return Math.ceil((months * 2) / 3);
}

/** Lower-case, punctuation and repeated spaces removed: "M-Pesa  Salary." and "m pesa salary" match. */
export function normaliseDescription(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** Integer average, rounded half away from zero. */
function avg(total: number, n: number): number {
  if (n <= 0) return 0;
  const q = Math.abs(total) / n;
  return Math.sign(total) * Math.round(q);
}

export function computeLenderFigures(input: {
  facts: readonly LenderFact[];
  period: LenderPeriod;
  currency: string;
  spaceName: string;
  /** Ids of transfers between the person's own wallets (confirmed links + "My account" counterparties). */
  excludedIds: ReadonlySet<string>;
  openingBalanceMinor: number | null;
  closingBalanceMinor: number | null;
  generatedAt: Date;
}): LenderFigures {
  const { period, currency } = input;
  const byMonth = new Map<string, LenderMonth>(
    period.monthKeys.map((m) => [m, {
      month: m,
      label: monthLabel(m),
      incomeMinor: 0,
      spendingMinor: 0,
      netMinor: 0,
    }]),
  );
  const otherCurrencies = new Map<string, number>();
  type Src = { name: string; months: Set<string>; totalMinor: number; latest: string };
  const sources = new Map<string, Src>();
  let excludedTransferCount = 0;
  let transactionCount = 0;

  for (const f of input.facts) {
    const month = byMonth.get(zonedDateKey(new Date(f.occurredAt), period.timezone).slice(0, 7));
    if (!month) continue; // outside the period: the caller's query should never return one
    if (input.excludedIds.has(f.id)) {
      excludedTransferCount += 1;
      if (f.currency === currency && f.direction === "out") month.spendingMinor += Math.abs(f.feeEffectMinor);
      continue;
    }
    if (f.currency !== currency) {
      otherCurrencies.set(f.currency, (otherCurrencies.get(f.currency) ?? 0) + 1);
      continue;
    }
    transactionCount += 1;
    month.spendingMinor += Math.abs(f.feeEffectMinor);
    if (f.direction === "out") month.spendingMinor += Math.abs(f.principalEffectMinor);
    if (f.direction === "in") {
      const amount = Math.abs(f.principalEffectMinor);
      month.incomeMinor += amount;
      // Regular-income key: the counterparty when there is one, otherwise the normalised
      // description. Prefixed so an id can never collide with a name.
      const name = f.counterpartyName?.trim() ?? "";
      const norm = normaliseDescription(name);
      const key = f.counterpartyId ? `id:${f.counterpartyId}` : norm ? `name:${norm}` : null;
      if (key && amount > 0) {
        const s = sources.get(key) ?? { name, months: new Set<string>(), totalMinor: 0, latest: "" };
        s.months.add(month.month);
        s.totalMinor += amount;
        // Show the most recent label for a description-keyed group.
        if (f.occurredAt >= s.latest && name) {
          s.name = name;
          s.latest = f.occurredAt;
        }
        sources.set(key, s);
      }
    }
  }

  const monthly = period.monthKeys.map((m) => {
    const row = byMonth.get(m)!;
    row.netMinor = row.incomeMinor - row.spendingMinor;
    return row;
  });
  const incomeMinor = monthly.reduce((s, r) => s + r.incomeMinor, 0);
  const spendingMinor = monthly.reduce((s, r) => s + r.spendingMinor, 0);
  const netMinor = incomeMinor - spendingMinor;
  const n = period.months;
  const threshold = regularIncomeThreshold(n);

  const regularIncome = [...sources.values()]
    .filter((s) => s.months.size >= threshold)
    .map((s) => ({
      name: s.name || "Unnamed sender",
      monthsPresent: s.months.size,
      totalMinor: s.totalMinor,
      averageMonthlyMinor: avg(s.totalMinor, n),
    }))
    .sort((a, b) => b.totalMinor - a.totalMinor || a.name.localeCompare(b.name));

  return {
    version: 1,
    spaceName: input.spaceName,
    months: period.months,
    timezone: period.timezone,
    currency,
    periodStart: period.startDateKey,
    periodEnd: period.endDateKey,
    periodLabel: period.label,
    generatedAt: input.generatedAt.toISOString(),
    monthly,
    totals: { incomeMinor, spendingMinor, netMinor },
    averages: {
      incomeMinor: avg(incomeMinor, n),
      spendingMinor: avg(spendingMinor, n),
      netMinor: avg(netMinor, n),
    },
    openingBalanceMinor: input.openingBalanceMinor,
    closingBalanceMinor: input.closingBalanceMinor,
    regularIncome,
    regularIncomeThreshold: threshold,
    excludedCurrencies: [...otherCurrencies.entries()]
      .map(([c, count]) => ({ currency: c, transactionCount: count }))
      .sort((a, b) => a.currency.localeCompare(b.currency)),
    excludedTransferCount,
    transactionCount,
    rules: LENDER_RULES,
  };
}

/**
 * Opening/closing balance for the whole Space: the sum of every account's provider-reported
 * balance, or null when ANY account's balance is unknown (a total of some accounts would be a
 * guess). Also null when there are no accounts at all.
 */
export function totalBalance(perAccount: readonly (number | null)[]): number | null {
  if (perAccount.length === 0) return null;
  let sum = 0;
  for (const b of perAccount) {
    if (b === null || !Number.isFinite(b)) return null;
    sum += b;
  }
  return sum;
}

// ---------------------------------------------------------------------------
// Reading stored figures back (the PDF is rendered from the stored jsonb)
// ---------------------------------------------------------------------------

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const intOrNull = (v: unknown): v is number | null => v === null || isInt(v);

/**
 * Validates stored `figures`; null when the row is not a version-1 lender summary.
 * Stored rows were paid for and must keep downloading: changing the shape of LenderFigures, or
 * adding a key to LENDER_RULES, needs a new `version` (and this parser must keep accepting 1).
 */
export function parseLenderFigures(raw: unknown): LenderFigures | null {
  if (!isObj(raw) || raw.version !== 1) return null;
  if (!isStr(raw.spaceName) || !isLenderSummaryMonths(raw.months) || !isStr(raw.timezone) || !isStr(raw.currency)) return null;
  if (!isStr(raw.periodStart) || !isStr(raw.periodEnd) || !isStr(raw.periodLabel) || !isStr(raw.generatedAt)) return null;
  const triple = (v: unknown) => isObj(v) && isInt(v.incomeMinor) && isInt(v.spendingMinor) && isInt(v.netMinor);
  if (!triple(raw.totals) || !triple(raw.averages)) return null;
  if (!intOrNull(raw.openingBalanceMinor) || !intOrNull(raw.closingBalanceMinor)) return null;
  if (!Array.isArray(raw.monthly) || !raw.monthly.every((m) => triple(m) && isStr(m.month) && isStr(m.label))) return null;
  if (!Array.isArray(raw.regularIncome) || !raw.regularIncome.every((s) =>
    isObj(s) && isStr(s.name) && isInt(s.monthsPresent) && isInt(s.totalMinor) && isInt(s.averageMonthlyMinor)
  )) return null;
  if (!Array.isArray(raw.excludedCurrencies) || !raw.excludedCurrencies.every((c) => isObj(c) && isStr(c.currency) && isInt(c.transactionCount))) return null;
  if (!isInt(raw.regularIncomeThreshold) || !isInt(raw.excludedTransferCount) || !isInt(raw.transactionCount)) return null;
  if (!isObj(raw.rules) || !Object.keys(LENDER_RULES).every((k) => isStr((raw.rules as Record<string, unknown>)[k]))) return null;
  return raw as unknown as LenderFigures;
}
