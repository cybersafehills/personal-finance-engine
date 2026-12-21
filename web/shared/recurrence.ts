// Recurring payments: the schedule rule, shared by web and the phone. No
// imports, so web (Next and Deno) and native (Jest/Metro) can all load it.
//
// SAME RULE AS THE DATABASE (supabase/migrations/20270320000000_recurring_payments.sql,
// recurring_occurrence / recurring_next_due): occurrence k is measured from the
// ANCHOR, never from the previous date, so the 31st is the 28th in February
// and the 31st again in March. Months and years clamp to the month's last day.
// The migration tests and oneledger-mobile/src/features/recurring/__tests__
// check the same cases.
//
// Dates are calendar days, "YYYY-MM-DD", with no time zone: "today" is passed in
// by the caller (Kigali's date), so nothing here depends on the device clock.

export type Cadence = "weekly" | "monthly" | "yearly";
export const CADENCES: readonly Cadence[] = ["weekly", "monthly", "yearly"];

export type Schedule = {
  /** The first due date; every later one is counted from it. */
  anchorDate: string;
  cadence: Cadence;
  /** Every 1..12 weeks / months / years. */
  intervalCount: number;
};

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "YYYY-MM-DD" -> [y, m (1-12), d]; throws on anything else. */
function parts(date: string): [number, number, number] {
  const m = ISO.exec(date);
  if (!m) throw new RangeError("invalid_date");
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) throw new RangeError("invalid_date");
  return [y, mo, d];
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function fmt(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function isIsoDate(date: string): boolean {
  try { parts(date); return true; } catch { return false; }
}

/** Calendar days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = parts(a), [by, bm, bd] = parts(b);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = parts(date);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return fmt(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** Month arithmetic that clamps to the last day, like Postgres `date + interval 'n months'`. */
function addMonths(date: string, n: number): string {
  const [y, m, d] = parts(date);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12), nm = (total % 12) + 1;
  return fmt(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

function validate(s: Schedule): void {
  parts(s.anchorDate);
  if (!CADENCES.includes(s.cadence)) throw new RangeError("invalid_schedule");
  if (!Number.isInteger(s.intervalCount) || s.intervalCount < 1 || s.intervalCount > 12) {
    throw new RangeError("invalid_schedule");
  }
}

/** Occurrence k (k >= 0), always counted from the anchor. */
export function occurrence(s: Schedule, k: number): string {
  validate(s);
  if (s.cadence === "weekly") return addDays(s.anchorDate, 7 * s.intervalCount * k);
  if (s.cadence === "monthly") return addMonths(s.anchorDate, s.intervalCount * k);
  return addMonths(s.anchorDate, 12 * s.intervalCount * k);
}

/** The first occurrence strictly after `after` (the anchor when `after` is before it). */
export function nextDueAfter(s: Schedule, after: string): string {
  validate(s);
  parts(after);
  if (after < s.anchorDate) return s.anchorDate;
  const [ay, am] = parts(s.anchorDate), [by, bm] = parts(after);
  const estimate = s.cadence === "weekly"
    ? Math.floor(daysBetween(s.anchorDate, after) / (7 * s.intervalCount))
    : s.cadence === "monthly"
    ? Math.floor(((by - ay) * 12 + (bm - am)) / s.intervalCount)
    : Math.floor((by - ay) / s.intervalCount);
  let k = Math.max(0, estimate - 1);
  let d = occurrence(s, k);
  while (d <= after) d = occurrence(s, ++k);
  return d;
}

/** The first due date on or after `today`: what a new payment's next_due_date starts at. */
export function firstDueOnOrAfter(s: Schedule, today: string): string {
  return s.anchorDate >= today ? s.anchorDate : nextDueAfter(s, addDays(today, -1));
}

/**
 * Where a new (or re-scheduled) payment's next due date starts: the first date on
 * or after today, or on or after `notBefore` when that is later (the day after a
 * transaction or a "Paid" that already covered one). Web and phone both use this.
 */
export function startingDueDate(s: Schedule, today: string, notBefore?: string | null): string {
  const from = notBefore && notBefore > today ? notBefore : today;
  return firstDueOnOrAfter(s, from);
}

/** The next `count` due dates starting with `from` (itself a due date). */
export function upcomingDates(s: Schedule, from: string, count: number): string[] {
  const out: string[] = [];
  let d = from;
  for (let i = 0; i < count; i++) {
    out.push(d);
    d = nextDueAfter(s, d);
  }
  return out;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function ordinal(n: number): string {
  const tail = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th";
  return `${n}${tail}`;
}

/** "Every month on the 31st", "Every 2 weeks on Monday", "Every year on 29 Feb". */
export function scheduleLabel(s: Schedule): string {
  const [y, m, d] = parts(s.anchorDate);
  const n = s.intervalCount;
  if (s.cadence === "weekly") {
    const day = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
    return n === 1 ? `Every week on ${day}` : `Every ${n} weeks on ${day}`;
  }
  if (s.cadence === "monthly") {
    const on = d >= 29 ? (d === 31 ? "on the last day" : `on the ${ordinal(d)} (or the last day)`) : `on the ${ordinal(d)}`;
    if (n === 1) return `Every month ${on}`;
    if (n === 3) return `Every 3 months ${on}`;
    return `Every ${n} months ${on}`;
  }
  return n === 1 ? `Every year on ${d} ${MONTHS[m - 1]}` : `Every ${n} years on ${d} ${MONTHS[m - 1]}`;
}

export type DueState = "overdue" | "today" | "tomorrow" | "soon" | "later";

/** How close a due date is, from `today`. "soon" = within a week. */
export function dueState(nextDue: string, today: string): { state: DueState; days: number } {
  const days = daysBetween(today, nextDue);
  if (days < 0) return { state: "overdue", days };
  if (days === 0) return { state: "today", days };
  if (days === 1) return { state: "tomorrow", days };
  return { state: days <= 7 ? "soon" : "later", days };
}

/** "Due today", "Due tomorrow", "Due in 5 days", "Due 12 Mar", "3 days late". Income says "Expected". */
export function dueText(nextDue: string, today: string, direction: "out" | "in" = "out"): string {
  const { state, days } = dueState(nextDue, today);
  const word = direction === "in" ? "Expected" : "Due";
  if (state === "overdue") return days === -1 ? "1 day late" : `${-days} days late`;
  if (state === "today") return `${word} today`;
  if (state === "tomorrow") return `${word} tomorrow`;
  if (state === "soon") return `${word} in ${days} days`;
  const [, m, d] = parts(nextDue);
  return `${word} ${d} ${MONTHS[m - 1]}`;
}

/**
 * About how much a payment comes to in a month, for "RWF X a month" totals.
 * Weekly ones count 52 weeks a year; rounded down to the minor unit.
 */
export function monthlyEquivalentMinor(amountMinor: bigint, s: Pick<Schedule, "cadence" | "intervalCount">): bigint {
  const n = BigInt(s.intervalCount);
  if (s.cadence === "weekly") return (amountMinor * 52n) / (12n * n);
  if (s.cadence === "monthly") return amountMinor / n;
  return amountMinor / (12n * n);
}
