// The shared schedule rule (web/shared/recurrence.ts). The first block repeats
// the database's cases in supabase/migrations/tests/recurring_payments.sh word
// for word: the app and the database must agree on every due date.
import {
  dueText, firstDueOnOrAfter, startingDueDate, monthlyEquivalentMinor, nextDueAfter, occurrence, scheduleLabel, upcomingDates,
  type Schedule,
} from "../../../../../web/shared/recurrence";

const monthly = (anchorDate: string, intervalCount = 1): Schedule => ({ anchorDate, cadence: "monthly", intervalCount });

describe("same dates as the database", () => {
  it("the 31st falls on the last day of February, then returns to the 31st", () => {
    expect(occurrence(monthly("2027-01-31"), 1)).toBe("2027-02-28");
    expect(occurrence(monthly("2027-01-31"), 2)).toBe("2027-03-31");
    expect(nextDueAfter(monthly("2027-01-31"), "2027-02-28")).toBe("2027-03-31");
  });
  it("a leap day falls on 28 February in other years", () => {
    expect(occurrence({ anchorDate: "2028-02-29", cadence: "yearly", intervalCount: 1 }, 1)).toBe("2029-02-28");
  });
  it("every two weeks steps fourteen days; quarterly steps three months", () => {
    expect(nextDueAfter({ anchorDate: "2027-01-04", cadence: "weekly", intervalCount: 2 }, "2027-01-05")).toBe("2027-01-18");
    expect(nextDueAfter(monthly("2027-01-15", 3), "2027-01-15")).toBe("2027-04-15");
  });
  it("before the first date, the first date is next; far from it, still on schedule", () => {
    expect(nextDueAfter(monthly("2027-05-10"), "2027-01-01")).toBe("2027-05-10");
    expect(nextDueAfter(monthly("2020-01-31"), "2027-06-15")).toBe("2027-06-30");
  });
  it("refuses a schedule it does not know", () => {
    expect(() => nextDueAfter({ anchorDate: "2027-01-01", cadence: "daily" as never, intervalCount: 1 }, "2027-01-01")).toThrow();
    expect(() => occurrence(monthly("2027-02-30"), 0)).toThrow();
    expect(() => occurrence(monthly("2027-01-01", 13), 0)).toThrow();
  });
});

describe("walking a schedule", () => {
  it("never drifts across a year of short months", () => {
    expect(upcomingDates(monthly("2027-01-31"), "2027-01-31", 6)).toEqual([
      "2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31", "2027-06-30",
    ]);
  });
  it("crosses a year end", () => {
    expect(nextDueAfter(monthly("2026-11-30"), "2026-12-30")).toBe("2027-01-30");
    expect(nextDueAfter({ anchorDate: "2026-12-28", cadence: "weekly", intervalCount: 1 }, "2026-12-31")).toBe("2027-01-04");
  });
  it("starts a new payment on the first due date from today", () => {
    expect(firstDueOnOrAfter(monthly("2026-12-05"), "2026-12-18")).toBe("2027-01-05");
    expect(firstDueOnOrAfter(monthly("2026-12-18"), "2026-12-18")).toBe("2026-12-18");
    expect(firstDueOnOrAfter(monthly("2027-02-01"), "2026-12-18")).toBe("2027-02-01");
  });
});

describe("where a new schedule starts", () => {
  it("is today's due date, or the one after a date already covered", () => {
    expect(startingDueDate(monthly("2026-11-18"), "2026-12-18")).toBe("2026-12-18");
    expect(startingDueDate(monthly("2026-11-18"), "2026-12-18", "2026-12-19")).toBe("2027-01-18");
    expect(startingDueDate(monthly("2026-11-30"), "2026-12-18", "2026-12-01")).toBe("2026-12-30");
  });
});

describe("words", () => {
  it("says the schedule plainly", () => {
    expect(scheduleLabel(monthly("2027-01-05"))).toBe("Every month on the 5th");
    expect(scheduleLabel(monthly("2027-01-31"))).toBe("Every month on the last day");
    expect(scheduleLabel(monthly("2027-01-30"))).toBe("Every month on the 30th (or the last day)");
    expect(scheduleLabel(monthly("2027-01-22", 3))).toBe("Every 3 months on the 22nd");
    expect(scheduleLabel({ anchorDate: "2027-01-04", cadence: "weekly", intervalCount: 2 })).toBe("Every 2 weeks on Monday");
    expect(scheduleLabel({ anchorDate: "2028-02-29", cadence: "yearly", intervalCount: 1 })).toBe("Every year on 29 Feb");
    expect(scheduleLabel(monthly("2027-01-11"))).toBe("Every month on the 11th");
    expect(scheduleLabel(monthly("2027-01-23"))).toBe("Every month on the 23rd");
  });
  it("says how close it is, and says 'Expected' for money coming in", () => {
    expect(dueText("2026-12-18", "2026-12-18")).toBe("Due today");
    expect(dueText("2026-12-19", "2026-12-18")).toBe("Due tomorrow");
    expect(dueText("2026-12-23", "2026-12-18", "in")).toBe("Expected in 5 days");
    expect(dueText("2027-01-05", "2026-12-18")).toBe("Due 5 Jan");
    expect(dueText("2026-12-15", "2026-12-18")).toBe("3 days late");
    expect(dueText("2026-12-17", "2026-12-18")).toBe("1 day late");
  });
  it("adds up what a month costs", () => {
    expect(monthlyEquivalentMinor(150000n, { cadence: "monthly", intervalCount: 1 })).toBe(150000n);
    expect(monthlyEquivalentMinor(12000n, { cadence: "weekly", intervalCount: 1 })).toBe(52000n);
    expect(monthlyEquivalentMinor(120000n, { cadence: "yearly", intervalCount: 1 })).toBe(10000n);
    expect(monthlyEquivalentMinor(90000n, { cadence: "monthly", intervalCount: 3 })).toBe(30000n);
  });
});
