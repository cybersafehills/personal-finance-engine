import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  blankForm,
  formFromRow,
  formFromTransaction,
  frequencyOptions,
  minorToInput,
  monthlyTotals,
  parseFrequencyKey,
  type RecurringRow,
  payNowHref,
  reminderOptions,
  scheduleChanged,
  shortDate,
  sortRecurring,
  startingDueDate,
  validateRecurringInput,
} from "./recurring-display.ts";

const TODAY = "2026-12-18";

function row(over: Partial<RecurringRow>): RecurringRow {
  return {
    id: "id",
    name: "Rent",
    direction: "out",
    amountMinor: "150000",
    currency: "RWF",
    amountVaries: false,
    counterpartyName: null,
    category: null,
    cadence: "monthly",
    intervalCount: 1,
    anchorDate: "2026-01-05",
    nextDueDate: "2027-01-05",
    endsOn: null,
    reminderDaysBefore: 1,
    status: "active",
    accountId: null,
    note: null,
    lastSettledOn: null,
    settledByMatch: false,
    payFrom: null,
    ...over,
  };
}

Deno.test("frequency keys round-trip and refuse out-of-range values", () => {
  assertEquals(parseFrequencyKey("weekly:2"), { cadence: "weekly", intervalCount: 2 });
  assertEquals(parseFrequencyKey("monthly:12"), { cadence: "monthly", intervalCount: 12 });
  assertEquals(parseFrequencyKey("monthly:0"), null);
  assertEquals(parseFrequencyKey("monthly:13"), null);
  assertEquals(parseFrequencyKey("daily:1"), null);
  assertEquals(parseFrequencyKey(""), null);
});

Deno.test("a schedule saved on the phone that is not a preset stays selectable", () => {
  assertEquals(frequencyOptions().length, 5);
  const opts = frequencyOptions({ cadence: "monthly", intervalCount: 6 });
  assertEquals(opts.length, 6);
  assertEquals(opts[5], { key: "monthly:6", label: "Every 6 months" });
  // A preset is not added twice.
  assertEquals(frequencyOptions({ cadence: "weekly", intervalCount: 2 }).length, 5);
});

Deno.test("reminder options keep a non-preset value, in order", () => {
  assertEquals(reminderOptions().map((o) => o.value), [0, 1, 2, 3, 7, null]);
  assertEquals(reminderOptions(5).map((o) => o.value), [0, 1, 2, 3, 5, 7, null]);
  assertEquals(reminderOptions(null).at(-1)?.label, "Don't remind me");
  assertEquals(reminderOptions(0)[0].label, "On the day");
  assertEquals(reminderOptions(7)[4].label, "7 days before");
});

Deno.test("sort: active by next due date, then paused, then ended", () => {
  const out = sortRecurring([
    row({ id: "e", status: "ended" }),
    row({ id: "a2", nextDueDate: "2027-02-01" }),
    row({ id: "p", status: "paused" }),
    row({ id: "a1", nextDueDate: "2026-12-20" }),
  ]);
  assertEquals(out.map((r) => r.id), ["a1", "a2", "p", "e"]);
});

Deno.test("monthly totals: active only, out and in apart, per currency, RWF first", () => {
  const totals = monthlyTotals([
    row({ amountMinor: "150000" }), // rent, monthly
    row({ amountMinor: "10000", cadence: "weekly" }), // 10,000 a week -> 43,333
    row({ amountMinor: "600000", direction: "in" }),
    row({ amountMinor: "999999", status: "paused" }),
    row({ amountMinor: "1200", currency: "USD", cadence: "yearly" }),
  ]);
  assertEquals(totals, [
    { currency: "RWF", outMinor: 150000n + 43333n, inMinor: 600000n },
    { currency: "USD", outMinor: 100n, inMinor: 0n },
  ]);
});

Deno.test("monthly totals drop a currency that rounds to nothing", () => {
  assertEquals(monthlyTotals([row({ amountMinor: "5", cadence: "yearly" })]), []);
});

Deno.test("minorToInput writes what the amount box shows", () => {
  assertEquals(minorToInput(150000n, "RWF"), "150000");
  assertEquals(minorToInput(1250n, "USD"), "12.50");
  assertEquals(minorToInput(5n, "EUR"), "0.05");
});

Deno.test("shortDate adds the year only when it is not this year", () => {
  assertEquals(shortDate("2026-12-25", TODAY), "25 Dec");
  assertEquals(shortDate("2027-01-05", TODAY), "5 Jan 2027");
});

Deno.test("startingDueDate: today, or the day after the transaction that already paid one", () => {
  const s = { anchorDate: "2026-12-18", cadence: "monthly" as const, intervalCount: 1 };
  assertEquals(startingDueDate(s, TODAY), "2026-12-18");
  // Made from today's transaction: that one is paid, the next is a month on.
  assertEquals(startingDueDate(s, TODAY, "2026-12-19"), "2027-01-18");
  // From an older transaction: the next date on or after today.
  const older = { ...s, anchorDate: "2026-11-30" };
  assertEquals(startingDueDate(older, TODAY, "2026-12-01"), "2026-12-30");
});

Deno.test("scheduleChanged only looks at the schedule", () => {
  const a = { anchorDate: "2026-01-05", cadence: "monthly" as const, intervalCount: 1 };
  assert(!scheduleChanged(a, { ...a }));
  assert(scheduleChanged(a, { ...a, intervalCount: 3 }));
  assert(scheduleChanged(a, { ...a, anchorDate: "2026-01-06" }));
});

Deno.test("validate: a good form", () => {
  const res = validateRecurringInput({
    ...blankForm(TODAY),
    name: "  School   fees ",
    amountText: "250,000",
    frequency: "monthly:3",
    endsOn: "2027-12-31",
    note: "  ",
  }, "RWF");
  assert(res.ok);
  assertEquals(res.value.name, "School fees");
  assertEquals(res.value.amountMinor, 250000n);
  assertEquals(res.value.cadence, "monthly");
  assertEquals(res.value.intervalCount, 3);
  assertEquals(res.value.endsOn, "2027-12-31");
  assertEquals(res.value.note, null);
});

Deno.test("validate: refuses what the database would", () => {
  const base = { ...blankForm(TODAY), name: "Rent", amountText: "1000" };
  assert(!validateRecurringInput({ ...base, name: "  " }, "RWF").ok);
  assert(!validateRecurringInput({ ...base, name: "x".repeat(81) }, "RWF").ok);
  assert(!validateRecurringInput({ ...base, amountText: "0" }, "RWF").ok);
  assert(!validateRecurringInput({ ...base, amountText: "10.5" }, "RWF").ok);
  assert(validateRecurringInput({ ...base, amountText: "10.50" }, "USD").ok);
  assert(!validateRecurringInput({ ...base }, "KES").ok);
  assert(!validateRecurringInput({ ...base, frequency: "monthly:13" }, "RWF").ok);
  assert(!validateRecurringInput({ ...base, anchorDate: "2026-02-30" }, "RWF").ok);
  assert(!validateRecurringInput({ ...base, endsOn: "2026-12-17" }, "RWF").ok);
  assert(!validateRecurringInput({ ...base, reminderDaysBefore: 8 }, "RWF").ok);
  const quiet = validateRecurringInput({ ...base, reminderDaysBefore: null }, "RWF");
  assert(quiet.ok && quiet.value.reminderDaysBefore === null, "Don't remind me is a valid choice");
  assert(!validateRecurringInput({ ...base, note: "n".repeat(501) }, "RWF").ok);
});

Deno.test("formFromRow keeps the saved schedule and amount", () => {
  const f = formFromRow(row({ cadence: "monthly", intervalCount: 6, amountMinor: "1250", currency: "USD", endsOn: null }));
  assertEquals(f.frequency, "monthly:6");
  assertEquals(f.amountText, "12.50");
  assertEquals(f.endsOn, "");
});

Deno.test("formFromTransaction: name, amount, direction, wallet and day from the transaction", () => {
  const f = formFromTransaction({
    counterpartyName: "  CANAL+   Rwanda ",
    amountMinor: "15000",
    currency: "RWF",
    direction: "out",
    date: "2026-12-03",
    accountId: "acc",
  }, TODAY);
  assertEquals(f.name, "CANAL+ Rwanda");
  assertEquals(f.amountText, "15000");
  assertEquals(f.direction, "out");
  assertEquals(f.accountId, "acc");
  assertEquals(f.anchorDate, "2026-12-03");
  assertEquals(f.frequency, "monthly:1");
});

Deno.test("formFromTransaction: neutral, zero and long names are made safe", () => {
  const f = formFromTransaction({
    counterpartyName: "x".repeat(200),
    amountMinor: "0",
    currency: "XYZ",
    direction: "neutral",
    date: "not a date",
    accountId: null,
  }, TODAY);
  assertEquals(f.name.length, 80);
  assertEquals(f.amountText, "");
  assertEquals(f.direction, "out");
  assertEquals(f.currency, "RWF");
  assertEquals(f.anchorDate, TODAY);
  assertEquals(f.accountId, "");
});

Deno.test("Pay now pays the payee it was made from, with the declared amount", () => {
  assertEquals(
    payNowHref(row({ payFrom: { transactionId: "t1", type: "pay_merchant" } })),
    "/pay/new/pay_merchant?from=t1&amount=150000",
  );
  // Set up by hand: the pay form, with who it's for and the amount.
  assertEquals(payNowHref(row({ counterpartyName: " Landlord " })), "/pay/new/pay_person?name=Landlord&amount=150000");
  assertEquals(payNowHref(row({})), "/pay/new/pay_person?amount=150000");
});

Deno.test("Pay now is not offered for money coming in, paused or ended ones, or other currencies", () => {
  for (const over of [{ direction: "in" as const }, { status: "paused" as const }, { status: "ended" as const }, { currency: "USD" }]) {
    assertEquals(payNowHref(row(over)), null);
  }
});
