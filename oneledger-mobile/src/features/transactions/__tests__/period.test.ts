import { groupByPeriod, periodLabel } from "../display";

const now = "2026-12-19T10:00:00Z";

describe("periodLabel", () => {
  it("groups the last 7 days, the rest of this month, then by month", () => {
    expect(periodLabel("2026-12-19T08:00:00Z", now)).toBe("This week");
    expect(periodLabel("2026-12-13T08:00:00Z", now)).toBe("This week");
    expect(periodLabel("2026-12-11T08:00:00Z", now)).toBe("Earlier this month");
    expect(periodLabel("2026-11-12T08:00:00Z", now)).toBe("November");
    expect(periodLabel("2025-11-12T08:00:00Z", now)).toBe("November 2025");
  });
});

describe("groupByPeriod", () => {
  it("opens each period once and marks where the first period ends", () => {
    const rows = ["2026-12-19T08:00:00Z", "2026-12-17T08:00:00Z", "2026-12-11T08:00:00Z", "2026-11-12T08:00:00Z"].map((occurred_at) => ({ occurred_at }));
    const sections = groupByPeriod(rows, now);
    expect(sections.map((s) => [s.period, s.opensPeriod, s.closesFirstPeriod])).toEqual([
      ["This week", true, false],
      ["This week", false, true],
      ["Earlier this month", true, false],
      ["November", true, false],
    ]);
  });

  it("puts the spot after the last day when there is only one period", () => {
    const sections = groupByPeriod([{ occurred_at: "2026-12-19T08:00:00Z" }, { occurred_at: "2026-12-17T08:00:00Z" }], now);
    expect(sections.map((s) => s.closesFirstPeriod)).toEqual([false, true]);
  });
});
