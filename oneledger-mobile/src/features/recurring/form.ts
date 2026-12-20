// The "add / edit a recurring payment" form: presets, and turning what was typed
// into a row. Pure, so it is tested without a screen.
import { CURRENCY_SCALE, isCurrency } from "../../../../web/shared/financial";
import { isIsoDate, startingDueDate, type Cadence } from "../../../../web/shared/recurrence";
import { parseBalanceInput } from "@/features/wallets/display";
import { getMessages } from "@/i18n/messages";
import { cleanAmountText } from "@/lib/money";

/** The schedules people actually pick. Anything else stays editable on the web. Labels: howOftenLabel. */
export const HOW_OFTEN = [
  { value: "week", cadence: "weekly", interval: 1 },
  { value: "2weeks", cadence: "weekly", interval: 2 },
  { value: "month", cadence: "monthly", interval: 1 },
  { value: "3months", cadence: "monthly", interval: 3 },
  { value: "year", cadence: "yearly", interval: 1 },
] as const;
export type HowOften = (typeof HOW_OFTEN)[number]["value"];

export function howOftenFor(cadence: Cadence, interval: number): HowOften | null {
  return HOW_OFTEN.find((h) => h.cadence === cadence && h.interval === interval)?.value ?? null;
}

/** Reminder choices. Labels: remindLabel. */
export const REMIND_OPTIONS = ["0", "1", "2", "3", "7", "none"] as const;

/** Read when drawn, so they follow the chosen language. */
export const howOftenLabel = (value: HowOften): string => getMessages().recurring.form.howOftenOptions[value];
export const remindLabel = (value: (typeof REMIND_OPTIONS)[number]): string => getMessages().recurring.form.remindOptions[value];

/** The picker's value for a stored setting (null = no reminders). */
export function remindValue(days: number | null): string {
  return days === null ? "none" : String(days);
}

/** The stored setting for a picker value. */
export function remindDays(value: string): number | null {
  return value === "none" ? null : Number(value);
}

export type RecurringDraft = {
  name: string;
  direction: "out" | "in";
  amount: string;
  amountVaries: boolean;
  currency: string;
  accountId: string | null;
  howOften: HowOften;
  /** Keeps a schedule the phone has no preset for (set on the web) when editing. */
  custom?: { cadence: Cadence; interval: number } | null;
  firstDate: string;
  endsOn: string;
  /** null = "Don't remind me". */
  remindDaysBefore: number | null;
  note: string;
};

export type RecurringValues = {
  name: string;
  direction: "out" | "in";
  amount_minor: number;
  amount_varies: boolean;
  currency: string;
  account_id: string | null;
  cadence: Cadence;
  interval_count: number;
  anchor_date: string;
  next_due_date: string;
  ends_on: string | null;
  reminder_days_before: number | null;
  note: string | null;
};

/**
 * Checks the form; `today` is Kigali's date. `notBefore` is the first day a new due
 * date may fall on (the day after the transaction it was made from, or after the
 * last "Paid"), so one already covered is not asked for again. Returns the row to
 * write, or the first problem in words.
 */
export function parseRecurringDraft(
  d: RecurringDraft,
  today: string,
  notBefore?: string | null,
  editing = false,
): { values: RecurringValues } | { error: string } {
  const e = getMessages().recurring.errors;
  const name = d.name.trim();
  if (!name) return { error: e.nameRequired };
  if (name.length > 80) return { error: e.nameTooLong };
  if (!isCurrency(d.currency)) return { error: e.currency };
  const minor = parseBalanceInput(d.amount, CURRENCY_SCALE[d.currency]);
  if (minor === null || minor <= 0n) {
    // "12,50" in French (or "12.50") for a currency without cents, like RWF: say why, never read it as 1250.
    if (CURRENCY_SCALE[d.currency] === 0 && /^\d+\.\d+$/.test(cleanAmountText(d.amount))) return { error: e.wholeAmount(d.currency) };
    return { error: e.amount };
  }
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) return { error: e.amountTooLarge };
  const preset = HOW_OFTEN.find((h) => h.value === d.howOften);
  const cadence = d.custom?.cadence ?? preset?.cadence;
  const interval = d.custom?.interval ?? preset?.interval;
  if (!cadence || !interval) return { error: e.howOften };
  if (!isIsoDate(d.firstDate)) return { error: e.firstDate };
  const endsOn = d.endsOn.trim();
  if (endsOn && !isIsoDate(endsOn)) return { error: e.endDate };
  if (endsOn && endsOn < d.firstDate) return { error: e.endBeforeFirst };
  const schedule = { anchorDate: d.firstDate, cadence, intervalCount: interval };
  const next = startingDueDate(schedule, today, notBefore);
  // On an edit the saved due date stands (updateRecurring decides), so this is for new ones only.
  if (!editing && endsOn && next > endsOn) return { error: e.endPassed };
  const note = d.note.trim();
  if (note.length > 500) return { error: e.noteTooLong };
  return {
    values: {
      name,
      direction: d.direction,
      amount_minor: Number(minor),
      amount_varies: d.amountVaries,
      currency: d.currency,
      account_id: d.accountId,
      cadence,
      interval_count: interval,
      anchor_date: d.firstDate,
      next_due_date: next,
      ends_on: endsOn || null,
      reminder_days_before: d.remindDaysBefore,
      note: note || null,
    },
  };
}
