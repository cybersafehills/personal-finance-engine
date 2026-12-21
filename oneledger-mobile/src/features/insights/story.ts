import { getLocale } from "@/i18n/store";
import { getMessages } from "@/i18n/messages";
import { formatMoney } from "@/lib/money";
import { dayNumber, kigaliDateKey, monthShort } from "@/lib/kigali-time";

import type { ForecastPoint, WalletForecast } from "./forecast";
import type { Baseline, RecurringPayment, UnusualPayment } from "./intelligence";

// Plain-words storytelling for the Insights card and the outlook page. Everything here is
// pure and deterministic: the same numbers always give the same sentence, and every
// sentence says only what the numbers support. Written to be read by anyone from a
// teenager to a grandparent: short sentences, no jargon ("counterparty", "baseline",
// "scheduled"), money always as a plain positive amount with a word saying which way it went.

const rwf = (value: bigint) => formatMoney(value < 0n ? -value : value, "RWF");
const signed = (value: bigint) => (value < 0n ? `−${rwf(value)}` : value > 0n ? `+${rwf(value)}` : rwf(0n));
const words = () => getMessages().insights.story;

// ---------------------------------------------------------------------------
// When does the money run out?
// ---------------------------------------------------------------------------

type Shape = { days: number; netExpected: number; netCautious: number; checkpoints: { day: number; scheduled: number }[] };

/** The forecast's own numbers, reduced to what is needed to walk the balance day by day. */
export function shapeOf(wallet: WalletForecast): Shape {
  const last = wallet.points[wallet.points.length - 1];
  const days = Math.max(1, last?.day ?? 1);
  return {
    days,
    netExpected: Number(wallet.estimatedEnd - wallet.scheduledEnd) / days,
    netCautious: Number(wallet.noIncomeEnd - wallet.scheduledEnd) / days,
    checkpoints: wallet.points.map((p) => ({ day: p.day, scheduled: Number(p.scheduled) })),
  };
}

/**
 * The first day the balance goes below zero, or null if it never does. Between dated items the
 * balance falls in a straight line, and at each dated item it jumps; both are checked, so the
 * answer is the day the money really runs out, not the day of the lowest point.
 */
export function firstDayBelowZero(shape: Shape, netPerDay: number): number | null {
  const { checkpoints } = shape;
  for (let i = 0; i < checkpoints.length; i++) {
    const { day, scheduled } = checkpoints[i];
    if (scheduled + netPerDay * day < 0) return day; // below zero as soon as this dated item lands
    const nextDay = i + 1 < checkpoints.length ? checkpoints[i + 1].day : day;
    if (netPerDay < 0 && nextDay > day) {
      const hitsZeroAt = -scheduled / netPerDay;
      if (hitsZeroAt < nextDay) return hitsZeroAt;
    }
  }
  return null;
}

/** "26 Nov" for `offsetDays` after `fromIso`, on the Kigali calendar. */
export function dayLabel(fromIso: string, offsetDays: number): string {
  const [y, m, d] = kigaliDateKey(fromIso).split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + Math.max(0, Math.round(offsetDays))));
  return `${dayNumber(date.getUTCDate())} ${monthShort(date.getUTCMonth())}`;
}

// ---------------------------------------------------------------------------
// The one-sentence verdict
// ---------------------------------------------------------------------------

export type OutlookTone = "good" | "watch" | "alert";
export type Outlook = {
  tone: OutlookTone;
  title: string;
  message: string;
  /** Whole days until the money runs out at the usual pace, or null. */
  runsOutInDays: number | null;
  /** Same, if no new money arrives. */
  cautiousRunsOutInDays: number | null;
};

const wholeDays = (d: number) => Math.max(0, Math.ceil(d));
const aboutDays = (n: number) => (n <= 0 ? words().rightAway : words().inAboutDays(n));

export function outlookFor(wallet: WalletForecast, days: number, hidden: boolean, nowIso: string): Outlook {
  const shape = shapeOf(wallet);
  const expected = firstDayBelowZero(shape, shape.netExpected);
  const cautious = wallet.estimatesIncome ? firstDayBelowZero(shape, shape.netCautious) : expected;
  const expectedDays = expected === null ? null : wholeDays(expected);
  const cautiousDays = cautious === null ? null : wholeDays(cautious);
  const w = words();
  const asOf = wallet.balanceAsOf ? w.lastRecorded(dayLabel(wallet.balanceAsOf, 0)) : "";

  if (expectedDays !== null) {
    const title = expectedDays <= 0 ? w.belowZero : w.mayRunOut(aboutDays(expectedDays));
    const message = hidden
      ? w.alertHidden
      : w.alert(rwf(wallet.opening), wallet.name, asOf, dayLabel(nowIso, expectedDays));
    return { tone: "alert", title, message, runsOutInDays: expectedDays, cautiousRunsOutInDays: cautiousDays };
  }
  if (cautiousDays !== null) {
    const message = hidden
      ? w.watchHidden
      : w.watch(rwf(wallet.estimatedEnd), days, aboutDays(cautiousDays));
    return { tone: "watch", title: w.watchTitle, message, runsOutInDays: null, cautiousRunsOutInDays: cautiousDays };
  }
  const message = hidden
    ? w.goodHidden(days)
    : w.good(rwf(wallet.estimatedEnd), days, wallet.estimatesIncome ? rwf(wallet.noIncomeEnd) : null);
  return { tone: "good", title: w.goodTitle, message, runsOutInDays: null, cautiousRunsOutInDays: null };
}

// ---------------------------------------------------------------------------
// "How do we get from today's balance to that number?"
// ---------------------------------------------------------------------------

export type WalkRow = { key: "start" | "bills" | "spending" | "income" | "end"; label: string; hint: string; amount: bigint; text: string };

export function walkRows(wallet: WalletForecast, days: number, hidden: boolean): WalkRow[] {
  const billsAndRepeats = wallet.scheduledEnd - wallet.opening;
  const everyday = wallet.noIncomeEnd - wallet.scheduledEnd;
  const income = wallet.estimatedEnd - wallet.noIncomeEnd;
  const w = words();
  const money = (v: bigint, signedValue: boolean) => (hidden ? w.hidden : signedValue ? signed(v) : rwf(v));
  const rows: WalkRow[] = [
    { key: "start", label: w.startLabel, hint: wallet.balanceAsOf ? w.recorded(dayLabel(wallet.balanceAsOf, 0)) : w.lastBalance, amount: wallet.opening, text: money(wallet.opening, false) },
    { key: "bills", label: w.billsLabel, hint: billsAndRepeats === 0n ? w.noneComing : w.regularDate, amount: billsAndRepeats, text: billsAndRepeats === 0n ? money(0n, false) : money(billsAndRepeats, true) },
    { key: "spending", label: w.spendingLabel, hint: w.spendingHint, amount: everyday, text: money(everyday, true) },
  ];
  if (wallet.estimatesIncome) rows.push({ key: "income", label: w.incomeLabel, hint: w.incomeHint, amount: income, text: money(income, true) });
  rows.push({ key: "end", label: w.leftAfter(days), hint: wallet.estimatesIncome ? w.asUsual : w.recentPace, amount: wallet.estimatedEnd, text: money(wallet.estimatedEnd, false) });
  return rows;
}

// ---------------------------------------------------------------------------
// The chart's two lines, with the real jumps on dated payments
// ---------------------------------------------------------------------------

export type OutlookPoint = { day: number; expected: number; cautious: number };

/** Expected (usual income) and cautious (no new money) balances; each dated payment is a drop, not a slope. */
export function outlookSeries(wallet: WalletForecast): OutlookPoint[] {
  const shape = shapeOf(wallet);
  const out: OutlookPoint[] = [];
  shape.checkpoints.forEach((cp, i) => {
    if (i > 0) {
      const before = shape.checkpoints[i - 1].scheduled;
      out.push({ day: cp.day, expected: before + shape.netExpected * cp.day, cautious: before + shape.netCautious * cp.day });
    }
    out.push({ day: cp.day, expected: cp.scheduled + shape.netExpected * cp.day, cautious: cp.scheduled + shape.netCautious * cp.day });
  });
  return out;
}

// ---------------------------------------------------------------------------
// The three fact sections, in plain words
// ---------------------------------------------------------------------------

export type PaceStory = { tone: "good" | "watch" | "neutral"; title: string; sentence: string; spent: bigint; usual: bigint; fraction: number };

export function paceStory(b: Baseline, hidden: boolean): PaceStory {
  const pct = Math.abs(b.changePercent);
  const w = words();
  const title = b.direction === "in_line" ? w.aboutSame : b.direction === "below" ? w.lessThanUsual(pct) : w.moreThanUsual(pct);
  const sentence = hidden
    ? w.paceHidden(b.direction)
    : w.pace(rwf(b.thisMonth), rwf(b.usual));
  const fraction = b.usual > 0n ? Number((b.thisMonth * 1000n) / b.usual) / 1000 : 0;
  return { tone: b.direction === "above" ? "watch" : b.direction === "below" ? "good" : "neutral", title, sentence, spent: b.thisMonth, usual: b.usual, fraction };
}

export const largePaymentsTitle = (n: number) => words().largeTitle(n);
export function largePaymentLine(a: UnusualPayment, hidden: boolean): { who: string; detail: string } {
  const plain = Number.isInteger(a.timesTypical) ? String(a.timesTypical) : a.timesTypical.toFixed(1);
  const times = getLocale() === "en" ? plain : plain.replace(".", ",");
  return { who: a.counterparty, detail: hidden ? words().timesHidden(times) : words().times(rwf(a.amount), times, rwf(a.typical)) };
}

export const repeatingTitle = (n: number) => words().repeatTitle(n);
export function repeatingLine(p: RecurringPayment, hidden: boolean): { who: string; detail: string } {
  const when = words().when(p.typicalDay, p.monthsSeen);
  return { who: p.counterparty, detail: hidden ? `${p.category ? `${p.category} · ` : ""}${when}` : `${words().about(rwf(p.typicalAmount))}${p.category ? ` · ${p.category}` : ""} · ${when}` };
}
export const repeatingMonthlyTotal = (items: readonly RecurringPayment[]) => items.reduce((sum, p) => sum + p.typicalAmount, 0n);
export const formatPlain = rwf;

// ---------------------------------------------------------------------------
// Home summary rows and small phrases shared by Home and the outlook page
// ---------------------------------------------------------------------------

/** What is left (or missing) at the end, said as a plain sentence instead of a signed number. */
export function endLine(wallet: WalletForecast, days: number, hidden: boolean): string {
  if (hidden) return words().balanceHidden(days);
  const end = wallet.estimatedEnd;
  return end < 0n ? words().short(rwf(end), days) : words().left(rwf(end), days);
}

/** A dated payment: which way the money moves, in words. */
export function commitmentLine(delta: bigint, hidden: boolean): string {
  const w = words();
  if (hidden) return delta === 0n ? w.noChange : delta < 0n ? w.paysOut : w.comesIn;
  return delta < 0n ? w.paysOutAmount(rwf(delta)) : delta > 0n ? w.comesInAmount(rwf(delta)) : w.noChange;
}

export type SummaryRow = { key: "outlook" | "pace" | "large" | "repeat"; icon: "calendar" | "bar-chart-2" | "alert-circle" | "repeat"; title: string; detail: string };

type SummarySource = { baseline: Baseline | null; anomalies: readonly UnusualPayment[]; anomaliesTotal: number; recurring: readonly RecurringPayment[]; recurringTotal: number };

/** At most four one-line rows for Home, however much activity there is: the full page holds the detail. */
export function summaryRows(source: SummarySource | null, wallet: WalletForecast | null, days: number, hidden: boolean): SummaryRow[] {
  const rows: SummaryRow[] = [];
  if (wallet) rows.push({ key: "outlook", icon: "calendar", title: getMessages().insights.outlook.nextDays(days), detail: endLine(wallet, days, hidden) });
  if (source?.baseline) rows.push({ key: "pace", icon: "bar-chart-2", title: getMessages().insights.outlook.spendingTitle, detail: paceStory(source.baseline, hidden).title });
  if (source && source.anomaliesTotal > 0) {
    rows.push({ key: "large", icon: "alert-circle", title: largePaymentsTitle(source.anomaliesTotal), detail: source.anomalies[0] ? words().including(source.anomalies[0].counterparty) : words().worthALook });
  }
  if (source && source.recurringTotal > 0) {
    const monthly = repeatingMonthlyTotal(source.recurring);
    rows.push({ key: "repeat", icon: "repeat", title: repeatingTitle(source.recurringTotal), detail: hidden || source.recurring.length < source.recurringTotal ? words().seeAll : words().monthlyTotal(rwf(monthly)) });
  }
  return rows;
}

export type ScheduledItem = { day: number; label: string; delta: bigint; balance: bigint };

/** Dated payments: every point after today, with its change from the one before. */
export function scheduledItems(f: WalletForecast): ScheduledItem[] {
  const items: ScheduledItem[] = [];
  let previous: bigint = f.opening;
  for (const point of f.points as ForecastPoint[]) {
    if (point.day <= 0) continue;
    items.push({ day: point.day, label: point.label, delta: point.scheduled - previous, balance: point.scheduled });
    previous = point.scheduled;
  }
  return items;
}

// ---------------------------------------------------------------------------
// Which section matters most? (order and colour of the outlook page)
// ---------------------------------------------------------------------------

export type SectionId = "outlook" | "pace" | "large" | "repeat";
/** urgent = act now (red) · check = worth a look (amber) · info = good to know (blue) · good = all fine (green). */
export type SectionTone = "urgent" | "check" | "info" | "good";
export type SectionPlan = { id: SectionId; tone: SectionTone; status: string };

export const TONE_STATUS: Record<SectionTone, string> = {
  get urgent() { return words().status.urgent; },
  get check() { return words().status.check; },
  get info() { return words().status.info; },
  get good() { return words().status.good; },
};
const RANK: Record<SectionTone, number> = { urgent: 0, check: 1, info: 2, good: 3 };
const DEFAULT_ORDER: SectionId[] = ["outlook", "pace", "large", "repeat"];

/**
 * The sections that have something to say, most important first: what needs attention now, then what is
 * worth a look, then what is good to know, then what is fine. Equal importance keeps the usual order
 * (outlook, spending, large payments, repeating payments), so the page never reshuffles for no reason.
 */
export function sectionPlan(input: { outlook: Outlook | null; pace: PaceStory | null; largeCount: number; repeatCount: number }): SectionPlan[] {
  const tones: Partial<Record<SectionId, SectionTone>> = {};
  if (input.outlook) tones.outlook = input.outlook.tone === "alert" ? "urgent" : input.outlook.tone === "watch" ? "check" : "good";
  if (input.pace) tones.pace = input.pace.tone === "watch" ? "check" : "good";
  if (input.largeCount > 0) tones.large = "check";
  if (input.repeatCount > 0) tones.repeat = "info";
  return DEFAULT_ORDER
    .filter((id) => tones[id] !== undefined)
    .map((id) => ({ id, tone: tones[id]!, status: TONE_STATUS[tones[id]!] }))
    .sort((a, b) => RANK[a.tone] - RANK[b.tone] || DEFAULT_ORDER.indexOf(a.id) - DEFAULT_ORDER.indexOf(b.id));
}

/** The most serious verdict across wallets (several wallets share one "next days" section). */
export function worstOutlook(outlooks: readonly Outlook[]): Outlook | null {
  const rank = { alert: 0, watch: 1, good: 2 } as const;
  return [...outlooks].sort((a, b) => rank[a.tone] - rank[b.tone])[0] ?? null;
}

/** Real dated payments only: the forecast's closing checkpoint is not a payment. */
export function datedPayments(f: WalletForecast): ScheduledItem[] {
  return scheduledItems(f).filter((item) => item.delta !== 0n);
}
