// Recurring payments (20270320000000_recurring_payments.sql): the wording,
// form options and input rules the web page, its form and its server actions
// share. PURE: no I/O, no "server-only", .ts imports - deno-tested in
// recurring_display_test.ts and safe to load in a client component.
//
// The schedule itself (dates, labels, monthly equivalents) lives in
// web/shared/recurrence.ts, the rule shared with the phone and the database.

import { type Cadence, CADENCES, isIsoDate, monthlyEquivalentMinor, type Schedule } from "../../shared/recurrence.ts";
import { isSupportedCurrency, minorUnitsPerMajor } from "../money.ts";
import { parseBalanceInput } from "../wallets/wallets-display.ts";

export type Direction = "out" | "in";
export type RecurringStatus = "active" | "paused" | "ended";

/** A stored recurring payment, safe to pass to a client component (no bigint). */
export type RecurringRow = {
  id: string;
  name: string;
  direction: Direction;
  /** Minor units of `currency`, as a decimal string. */
  amountMinor: string;
  currency: string;
  amountVaries: boolean;
  counterpartyName: string | null;
  category: string | null;
  cadence: Cadence;
  intervalCount: number;
  anchorDate: string;
  nextDueDate: string;
  endsOn: string | null;
  /** null = "Don't remind me". */
  reminderDaysBefore: number | null;
  status: RecurringStatus;
  accountId: string | null;
  note: string | null;
  /** The last due date marked Paid or skipped. */
  lastSettledOn: string | null;
  /** That last due date was settled by a payment that arrived, not by a person (it can be undone). */
  settledByMatch: boolean;
  /**
   * The payment it was made from, when that payee can be paid again from here
   * (a send-money or merchant payment with a usable number or code).
   */
  payFrom: { transactionId: string; type: "pay_person" | "pay_merchant" } | null;
};

// ---------------------------------------------------------------------------
// Pay now
// ---------------------------------------------------------------------------

/**
 * Where "Pay now" goes, or null when there is nothing to pay from here (money
 * coming in, a paused or ended one, a currency mobile money can't send). Made
 * from a payment: that payee again, which the pay page re-reads from the
 * transaction under RLS, so the number never travels in the link. Set up by
 * hand: the pay form with the amount and who it's for, the number left to type.
 * The amount stays editable, and nothing moves until the person sends it.
 */
export function payNowHref(
  r: Pick<RecurringRow, "status" | "direction" | "currency" | "amountMinor" | "counterpartyName" | "payFrom">,
): string | null {
  if (r.status !== "active" || r.direction !== "out" || r.currency !== "RWF") return null;
  const q = new URLSearchParams();
  if (r.payFrom) q.set("from", r.payFrom.transactionId);
  else if (r.counterpartyName?.trim()) q.set("name", r.counterpartyName.trim());
  if (/^[1-9]\d{0,11}$/.test(r.amountMinor)) q.set("amount", r.amountMinor);
  const query = q.toString();
  return `/pay/new/${r.payFrom?.type ?? "pay_person"}${query ? `?${query}` : ""}`;
}

// ---------------------------------------------------------------------------
// How often
// ---------------------------------------------------------------------------

export type FrequencyOption = { key: string; label: string };

/** The five choices the form offers. Key = "<cadence>:<interval>". */
export const FREQUENCY_PRESETS: readonly FrequencyOption[] = [
  { key: "weekly:1", label: "Every week" },
  { key: "weekly:2", label: "Every 2 weeks" },
  { key: "monthly:1", label: "Every month" },
  { key: "monthly:3", label: "Every 3 months" },
  { key: "yearly:1", label: "Every year" },
];

export function frequencyKey(cadence: Cadence, intervalCount: number): string {
  return `${cadence}:${intervalCount}`;
}

/** "weekly:2" -> { cadence, intervalCount }; null for anything out of range. */
export function parseFrequencyKey(key: string): { cadence: Cadence; intervalCount: number } | null {
  const m = /^(weekly|monthly|yearly):(\d{1,2})$/.exec(key);
  if (!m) return null;
  const intervalCount = Number(m[2]);
  if (!CADENCES.includes(m[1] as Cadence) || intervalCount < 1 || intervalCount > 12) return null;
  return { cadence: m[1] as Cadence, intervalCount };
}

const UNIT: Record<Cadence, [string, string]> = {
  weekly: ["week", "weeks"],
  monthly: ["month", "months"],
  yearly: ["year", "years"],
};

/**
 * The presets, plus the payment's own schedule when it is not one of them
 * (the phone can save "every 6 months"), so editing never rewrites it.
 */
export function frequencyOptions(current?: { cadence: Cadence; intervalCount: number }): FrequencyOption[] {
  const out = [...FREQUENCY_PRESETS];
  if (current) {
    const key = frequencyKey(current.cadence, current.intervalCount);
    if (!out.some((o) => o.key === key)) {
      const [one, many] = UNIT[current.cadence];
      out.push({ key, label: current.intervalCount === 1 ? `Every ${one}` : `Every ${current.intervalCount} ${many}` });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Remind me
// ---------------------------------------------------------------------------

export function reminderLabel(days: number | null): string {
  if (days === null) return "Don't remind me";
  if (days === 0) return "On the day";
  return days === 1 ? "1 day before" : `${days} days before`;
}

export const REMINDER_PRESETS: readonly number[] = [0, 1, 2, 3, 7];

/** The presets, plus the payment's own setting when it is not one of them. */
export function reminderOptions(current?: number | null): { value: number | null; label: string }[] {
  const values: number[] = [...REMINDER_PRESETS];
  if (typeof current === "number" && Number.isInteger(current) && current >= 0 && current <= 7 && !values.includes(current)) {
    values.push(current);
    values.sort((a, b) => a - b);
  }
  return [...values, null].map((value) => ({ value, label: reminderLabel(value) }));
}

// ---------------------------------------------------------------------------
// Lists and totals
// ---------------------------------------------------------------------------

const STATUS_ORDER: Record<RecurringStatus, number> = { active: 0, paused: 1, ended: 2 };

/** Active first by next due date, then paused, then ended; name breaks ties. */
export function sortRecurring<T extends Pick<RecurringRow, "status" | "nextDueDate" | "name">>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) =>
    STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
    (a.status === "active" ? a.nextDueDate.localeCompare(b.nextDueDate) : 0) ||
    a.name.localeCompare(b.name)
  );
}

export type MonthlyTotal = { currency: string; outMinor: bigint; inMinor: bigint };

/**
 * About how much the ACTIVE payments come to in a month, one line per
 * currency (never added together or converted). RWF first, then A-Z.
 */
export function monthlyTotals(
  rows: readonly Pick<RecurringRow, "status" | "direction" | "amountMinor" | "currency" | "cadence" | "intervalCount">[],
): MonthlyTotal[] {
  const by = new Map<string, MonthlyTotal>();
  for (const r of rows) {
    if (r.status !== "active") continue;
    let minor: bigint;
    try {
      minor = BigInt(r.amountMinor);
    } catch {
      continue;
    }
    const t = by.get(r.currency) ?? { currency: r.currency, outMinor: 0n, inMinor: 0n };
    const monthly = monthlyEquivalentMinor(minor, r);
    if (r.direction === "in") t.inMinor += monthly;
    else t.outMinor += monthly;
    by.set(r.currency, t);
  }
  return [...by.values()].filter((t) => t.outMinor > 0n || t.inMinor > 0n).sort((a, b) =>
    a.currency === "RWF" ? -1 : b.currency === "RWF" ? 1 : a.currency.localeCompare(b.currency)
  );
}

// ---------------------------------------------------------------------------
// Amounts and dates
// ---------------------------------------------------------------------------

/** Minor units -> what the amount box shows when editing: "15000", "12.50". */
export function minorToInput(amountMinor: bigint, currency: string): string {
  const per = isSupportedCurrency(currency) ? BigInt(minorUnitsPerMajor(currency)) : 1n;
  const abs = amountMinor < 0n ? -amountMinor : amountMinor;
  if (per === 1n) return abs.toString();
  const places = per.toString().length - 1;
  return `${abs / per}.${(abs % per).toString().padStart(places, "0")}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "12 Jan", or "12 Jan 2028" when it is not this year. */
export function shortDate(date: string, today: string): string {
  if (!isIsoDate(date)) return date;
  const [y, m, d] = date.split("-").map(Number);
  const sameYear = today.slice(0, 4) === date.slice(0, 4);
  return sameYear ? `${d} ${MONTHS[m - 1]}` : `${d} ${MONTHS[m - 1]} ${y}`;
}

// startingDueDate lives in shared/recurrence.ts so the phone uses the same rule.
export { startingDueDate } from "../../shared/recurrence.ts";

export function scheduleChanged(
  a: Pick<Schedule, "anchorDate" | "cadence" | "intervalCount">,
  b: Pick<Schedule, "anchorDate" | "cadence" | "intervalCount">,
): boolean {
  return a.anchorDate !== b.anchorDate || a.cadence !== b.cadence || a.intervalCount !== b.intervalCount;
}

// ---------------------------------------------------------------------------
// The form
// ---------------------------------------------------------------------------

/** What the form sends (all text, as typed) and what it starts from. */
export type RecurringFormInput = {
  name: string;
  direction: Direction;
  amountText: string;
  amountVaries: boolean;
  /** "" = no wallet. */
  accountId: string;
  /** Used only when no wallet is chosen; otherwise the wallet's currency wins. */
  currency: string;
  /** "<cadence>:<interval>", see FREQUENCY_PRESETS. */
  frequency: string;
  anchorDate: string;
  /** "" = no end. */
  endsOn: string;
  /** null = "Don't remind me". */
  reminderDaysBefore: number | null;
  note: string;
};

export type ValidRecurring = {
  name: string;
  direction: Direction;
  amountMinor: bigint;
  currency: string;
  amountVaries: boolean;
  cadence: Cadence;
  intervalCount: number;
  anchorDate: string;
  endsOn: string | null;
  /** null = "Don't remind me". */
  reminderDaysBefore: number | null;
  note: string | null;
};

export type Validated = { ok: true; value: ValidRecurring } | { ok: false; error: string };

/**
 * Checks everything that does not need the database. `currency` is the one
 * already resolved by the caller (the wallet's, or a supported one typed in).
 */
export function validateRecurringInput(input: RecurringFormInput, currency: string): Validated {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name.length === 0) return { ok: false, error: "Give it a name, like Rent or School fees." };
  if (name.length > 80) return { ok: false, error: "Keep the name under 80 characters." };
  if (input.direction !== "out" && input.direction !== "in") {
    return { ok: false, error: "Choose money going out or coming in." };
  }
  if (!isSupportedCurrency(currency)) return { ok: false, error: `Amounts in ${currency} can't be entered yet.` };
  const parsed = parseBalanceInput(input.amountText, currency);
  if (!parsed.ok) return parsed;
  if (parsed.amountMinor <= 0n) return { ok: false, error: "Enter an amount above zero." };
  const freq = parseFrequencyKey(input.frequency);
  if (!freq) return { ok: false, error: "Choose how often it comes round." };
  if (!isIsoDate(input.anchorDate)) return { ok: false, error: "Choose the date of the first payment." };
  let endsOn: string | null = null;
  if (input.endsOn.trim() !== "") {
    if (!isIsoDate(input.endsOn)) return { ok: false, error: "That end date isn't a real date." };
    if (input.endsOn < input.anchorDate) {
      return { ok: false, error: "The end date can't be before the first payment." };
    }
    endsOn = input.endsOn;
  }
  const reminder = input.reminderDaysBefore;
  if (reminder !== null && (!Number.isInteger(reminder) || reminder < 0 || reminder > 7)) {
    return { ok: false, error: "Choose when to be reminded." };
  }
  const note = input.note.trim();
  if (note.length > 500) return { ok: false, error: "Keep the note under 500 characters." };
  return {
    ok: true,
    value: {
      name,
      direction: input.direction,
      amountMinor: parsed.amountMinor,
      currency,
      amountVaries: Boolean(input.amountVaries),
      cadence: freq.cadence,
      intervalCount: freq.intervalCount,
      anchorDate: input.anchorDate,
      endsOn,
      reminderDaysBefore: reminder,
      note: note === "" ? null : note,
    },
  };
}

/** The form's starting values for a new payment. */
export function blankForm(today: string): RecurringFormInput {
  return {
    name: "",
    direction: "out",
    amountText: "",
    amountVaries: false,
    accountId: "",
    currency: "RWF",
    frequency: "monthly:1",
    anchorDate: today,
    endsOn: "",
    reminderDaysBefore: 1,
    note: "",
  };
}

/** The form's starting values when editing a stored payment. */
export function formFromRow(r: RecurringRow): RecurringFormInput {
  let amountText = "";
  try {
    amountText = minorToInput(BigInt(r.amountMinor), r.currency);
  } catch { /* leave it empty */ }
  return {
    name: r.name,
    direction: r.direction,
    amountText,
    amountVaries: r.amountVaries,
    accountId: r.accountId ?? "",
    currency: r.currency,
    frequency: frequencyKey(r.cadence, r.intervalCount),
    anchorDate: r.anchorDate,
    endsOn: r.endsOn ?? "",
    reminderDaysBefore: r.reminderDaysBefore,
    note: r.note ?? "",
  };
}

/** A transaction, as far as "Make this repeat" needs it. */
export type PrefillTransaction = {
  counterpartyName: string | null;
  /** Minor units of `currency`, as a decimal string. */
  amountMinor: string;
  currency: string;
  direction: string;
  /** The transaction's Kigali calendar day. */
  date: string;
  /** Only when it is one of the Space's live wallets. */
  accountId: string | null;
};

/**
 * "Make this repeat": every month from the transaction's day, same amount,
 * same wallet. The person can change any of it before saving.
 */
export function formFromTransaction(t: PrefillTransaction, today: string): RecurringFormInput {
  const base = blankForm(today);
  const name = (t.counterpartyName ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  let amountText = "";
  try {
    const minor = BigInt(t.amountMinor);
    if (minor !== 0n) amountText = minorToInput(minor, t.currency);
  } catch { /* leave it empty */ }
  return {
    ...base,
    name,
    direction: t.direction === "in" ? "in" : "out",
    amountText,
    accountId: t.accountId ?? "",
    currency: isSupportedCurrency(t.currency) ? t.currency : base.currency,
    anchorDate: isIsoDate(t.date) ? t.date : today,
  };
}
