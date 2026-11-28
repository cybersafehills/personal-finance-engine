import { isRecentMonthly } from "../monthly-report";

const now = Date.parse("2026-11-28T10:00:00Z");
const row = (start: string, end: string, generated: string | null = "2026-11-02T03:00:00Z") => ({ id: "s", period_start: start, period_end: end, generated_at: generated });

it.each([
  ["a calendar month, inclusive end date", row("2026-10-01", "2026-10-31"), true],
  ["a calendar month, exclusive end instant", row("2026-09-30T22:00:00Z", "2026-10-31T22:00:00Z"), true],
  ["February", row("2026-02-01", "2026-02-28"), true],
  ["a week", row("2026-10-01", "2026-10-07"), false],
  ["a quarter", row("2026-07-01", "2026-09-30"), false],
  ["an old month", row("2026-07-01", "2026-07-31", "2026-08-02T03:00:00Z"), false],
  ["one not generated yet", row("2026-10-01", "2026-10-31", null), false],
])("%s", (_name, value, expected) => {
  expect(isRecentMonthly(value, now)).toBe(expected);
});
