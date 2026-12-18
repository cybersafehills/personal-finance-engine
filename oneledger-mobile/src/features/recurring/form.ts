// The "add / edit a recurring payment" form: presets, and turning what was typed
// into a row. Pure, so it is tested without a screen.
import { CURRENCY_SCALE, isCurrency } from "../../../../web/shared/financial";
import { isIsoDate, startingDueDate, type Cadence } from "../../../../web/shared/recurrence";
import { parseBalanceInput } from "@/features/wallets/display";

/** The schedules people actually pick. Anything else stays editable on the web. */
export const HOW_OFTEN = [
  { value: "week", label: "Every week", cadence: "weekly", interval: 1 },
  { value: "2weeks", label: "Every 2 weeks", cadence: "weekly", interval: 2 },
  { value: "month", label: "Every month", cadence: "monthly", interval: 1 },
  { value: "3months", label: "Every 3 months", cadence: "monthly", interval: 3 },
  { value: "year", label: "Every year", cadence: "yearly", interval: 1 },
] as const;
export type HowOften = (typeof HOW_OFTEN)[number]["value"];

export function howOftenFor(cadence: Cadence, interval: number): HowOften | null {
  return HOW_OFTEN.find((h) => h.cadence === cadence && h.interval === interval)?.value ?? null;
}

export const REMIND_OPTIONS = [
  { value: "0", label: "On the day" },
  { value: "1", label: "1 day before" },
  { value: "2", label: "2 days before" },
  { value: "3", label: "3 days before" },
  { value: "7", label: "A week before" },
  { value: "none", label: "Don't remind me" },
] as const;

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
  const name = d.name.trim();
  if (!name) return { error: "Give it a name, like Rent or School fees." };
  if (name.length > 80) return { error: "Keep the name to 80 characters." };
  if (!isCurrency(d.currency)) return { error: "Pick a wallet with a currency OneLedger supports." };
  const minor = parseBalanceInput(d.amount, CURRENCY_SCALE[d.currency]);
  if (minor === null || minor <= 0n) return { error: "Enter the amount as a number, like 150,000." };
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) return { error: "That amount is too large." };
  const preset = HOW_OFTEN.find((h) => h.value === d.howOften);
  const cadence = d.custom?.cadence ?? preset?.cadence;
  const interval = d.custom?.interval ?? preset?.interval;
  if (!cadence || !interval) return { error: "Choose how often it comes round." };
  if (!isIsoDate(d.firstDate)) return { error: "Enter the date as YYYY-MM-DD, like 2027-01-05." };
  const endsOn = d.endsOn.trim();
  if (endsOn && !isIsoDate(endsOn)) return { error: "Enter the end date as YYYY-MM-DD, or leave it empty." };
  if (endsOn && endsOn < d.firstDate) return { error: "The end date can't be before the first date." };
  const schedule = { anchorDate: d.firstDate, cadence, intervalCount: interval };
  const next = startingDueDate(schedule, today, notBefore);
  // On an edit the saved due date stands (updateRecurring decides), so this is for new ones only.
  if (!editing && endsOn && next > endsOn) return { error: "That end date has already passed." };
  const note = d.note.trim();
  if (note.length > 500) return { error: "Keep the note to 500 characters." };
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
