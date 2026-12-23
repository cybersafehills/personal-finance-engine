import { howOftenFor, parseRecurringDraft, remindDays, remindValue, type RecurringDraft } from "../form";
import { matchedText, monthlyTotals, monthlyTotalText, payNowRoute, recurringAmount } from "../display";
import { sortRecurring, type RecurringPayment } from "../queries";

jest.mock("@/api/supabase", () => ({ supabase: null }));

const base: RecurringDraft = {
  name: "Rent", direction: "out", amount: "150,000", amountVaries: false, currency: "RWF", accountId: "a1",
  howOften: "month", custom: null, firstDate: "2026-12-05", endsOn: "", remindDaysBefore: 1, note: "",
};
const TODAY = "2026-12-18";

describe("the recurring payment form", () => {
  it("turns a filled form into a row, starting at the next due date from today", () => {
    const r = parseRecurringDraft(base, TODAY);
    expect(r).toEqual({ values: expect.objectContaining({
      name: "Rent", amount_minor: 150000, cadence: "monthly", interval_count: 1,
      anchor_date: "2026-12-05", next_due_date: "2027-01-05", ends_on: null, account_id: "a1",
    }) });
  });
  it("keeps a first date in the future as the first due date", () => {
    expect(parseRecurringDraft({ ...base, firstDate: "2027-02-01", howOften: "3months" }, TODAY))
      .toEqual({ values: expect.objectContaining({ next_due_date: "2027-02-01", cadence: "monthly", interval_count: 3 }) });
  });
  it("made from today's transaction, the first reminder is the next one, not today's", () => {
    expect(parseRecurringDraft({ ...base, firstDate: TODAY }, TODAY, "2026-12-19"))
      .toEqual({ values: expect.objectContaining({ anchor_date: TODAY, next_due_date: "2027-01-18" }) });
  });
  it("keeps a payment with no reminders", () => {
    expect(remindValue(null)).toBe("none");
    expect(remindDays("none")).toBeNull();
    expect(remindDays(remindValue(3))).toBe(3);
    expect(parseRecurringDraft({ ...base, remindDaysBefore: null }, TODAY))
      .toEqual({ values: expect.objectContaining({ reminder_days_before: null }) });
  });
  it("says what is wrong in plain words", () => {
    expect(parseRecurringDraft({ ...base, name: "  " }, TODAY)).toEqual({ error: expect.stringMatching(/name/) });
    expect(parseRecurringDraft({ ...base, amount: "0" }, TODAY)).toEqual({ error: expect.stringMatching(/amount/) });
    expect(parseRecurringDraft({ ...base, amount: "12.5" }, TODAY)).toEqual({ error: expect.stringMatching(/amount/) });
    expect(parseRecurringDraft({ ...base, amount: "12,50" }, TODAY)).toEqual({ error: expect.stringMatching(/whole numbers/) });
    expect(parseRecurringDraft({ ...base, amount: "5,000", currency: "EUR" }, TODAY)).toEqual({ error: expect.stringMatching(/two ways/) });
    expect(parseRecurringDraft({ ...base, amount: "12,50", currency: "EUR" }, TODAY)).toMatchObject({ values: { amount_minor: 1250 } });
    expect(parseRecurringDraft({ ...base, firstDate: "5/12/2026" }, TODAY)).toEqual({ error: expect.stringMatching(/YYYY-MM-DD/) });
    expect(parseRecurringDraft({ ...base, endsOn: "2026-11-01" }, TODAY)).toEqual({ error: expect.stringMatching(/before the first/) });
    expect(parseRecurringDraft({ ...base, endsOn: "2026-12-20" }, TODAY)).toEqual({ error: expect.stringMatching(/already passed/) });
  });
  it("keeps a schedule the phone has no preset for", () => {
    expect(howOftenFor("weekly", 3)).toBeNull();
    expect(parseRecurringDraft({ ...base, custom: { cadence: "weekly", interval: 3 } }, TODAY))
      .toEqual({ values: expect.objectContaining({ cadence: "weekly", interval_count: 3 }) });
  });
});

const p = (over: Partial<RecurringPayment>): RecurringPayment => ({
  id: "r", name: "Rent", direction: "out", amountMinor: 150000, amountVaries: false, currency: "RWF", accountId: null,
  accountName: null, counterpartyName: null, cadence: "monthly", intervalCount: 1, anchorDate: "2026-01-05",
  nextDueDate: "2027-01-05", endsOn: null, reminderDaysBefore: 1, status: "active", lastSettledOn: null,
  lastSettledAction: null, settledByMatch: false, note: null, sourceTransactionId: null, ...over,
});

describe("showing recurring payments", () => {
  it("lists active ones soonest first, then paused, then ended", () => {
    const sorted = sortRecurring([p({ id: "e", status: "ended" }), p({ id: "late", nextDueDate: "2027-03-01" }),
      p({ id: "paused", status: "paused" }), p({ id: "soon", nextDueDate: "2026-12-20" })]);
    expect(sorted.map((x) => x.id)).toEqual(["soon", "late", "paused", "e"]);
  });
  it("says 'About' when the amount varies", () => {
    expect(recurringAmount(p({ amountVaries: true, amountMinor: 9000 }))).toBe("About RWF 9,000");
  });
  it("adds up a month per currency, out and in apart, and ignores paused ones", () => {
    const totals = monthlyTotals([p({}), p({ cadence: "weekly", amountMinor: 3000 }), p({ direction: "in", amountMinor: 400000 }),
      p({ status: "paused", amountMinor: 999999 }), p({ currency: "USD", amountMinor: 1000 })]);
    expect(totals.map(monthlyTotalText)).toEqual([
      "About RWF 163,000 going out · RWF 400,000 coming in a month",
      "About $10.00 going out a month",
    ]);
  });
});

describe("Pay now", () => {
  it("goes back to the payee it was made from, with the declared amount", () => {
    expect(payNowRoute(p({ sourceTransactionId: "t1" }))).toEqual({ pathname: "/pay-again", params: { txn: "t1", amount: "150000" } });
  });
  it("opens the pay form for one set up by hand", () => {
    expect(payNowRoute(p({ counterpartyName: " Landlord " }))).toEqual({ pathname: "/pay-new", params: { type: "pay_person", amount: "150000", name: "Landlord" } });
    expect(payNowRoute(p({}))).toEqual({ pathname: "/pay-new", params: { type: "pay_person", amount: "150000" } });
  });
  it("is not offered for money coming in, paused or ended ones, or other currencies", () => {
    expect(payNowRoute(p({ direction: "in" }))).toBeNull();
    expect(payNowRoute(p({ status: "paused" }))).toBeNull();
    expect(payNowRoute(p({ status: "ended" }))).toBeNull();
    expect(payNowRoute(p({ currency: "USD" }))).toBeNull();
  });
});

describe("matchedText", () => {
  const p = { settledByMatch: true, lastSettledOn: "2026-12-19", direction: "out" as const };
  it("says an arriving payment settled it, dated without the year this year", () => {
    expect(matchedText(p, "2026-12-20")).toBe("Marked paid for 19 Dec: a matching payment went out.");
    expect(matchedText({ ...p, direction: "in" }, "2027-01-02")).toBe("Marked received for 19 Dec 2026: a matching payment came in.");
  });
  it("says nothing when a person settled it", () => {
    expect(matchedText({ ...p, settledByMatch: false }, "2026-12-20")).toBeNull();
    expect(matchedText({ ...p, lastSettledOn: null }, "2026-12-20")).toBeNull();
  });
});
