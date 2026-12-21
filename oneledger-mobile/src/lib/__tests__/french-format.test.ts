import { setLocale } from "@/i18n";

import { dateGroupLabel, dayNumber, firstOfMonth, formatDateTime, formatDayMonth, formatFullDateTime } from "../kigali-time";
import { cleanAmountText, formatMoney, formatSignedRwf, localizeAmount } from "../money";

test("writes money and dates the French way in French", () => {
  setLocale("fr", { persist: false });
  expect(formatSignedRwf(-12500)).toBe("−12\u00a0500 RWF");
  expect(formatMoney(125050n, "EUR")).toBe("1\u00a0250,50\u00a0€");
  expect(localizeAmount("1,250.50")).toBe("1\u00a0250,50");
  expect(formatDateTime("2026-08-20T12:03:00Z")).toBe("20 août, 14:03");
  expect(formatFullDateTime("2026-08-20T12:03:00Z")).toBe("20 août 2026, 14:03");
  expect(dateGroupLabel("2026-08-18T12:00:00Z", "2026-08-20T12:00:00Z")).toBe("18 août");
});

test("writes the first of the month as 1er in French only", () => {
  setLocale("fr", { persist: false });
  expect(formatDayMonth("2026-08-01T12:00:00Z")).toBe("1er août");
  expect(formatDayMonth("2026-08-11T12:00:00Z")).toBe("11 août");
  expect(dateGroupLabel("2026-08-01T12:00:00Z", "2026-08-20T12:00:00Z")).toBe("1er août");
  expect(firstOfMonth("1 août 2026")).toBe("1er août 2026");
  expect(firstOfMonth("21 août 2026")).toBe("21 août 2026");
  setLocale("en", { persist: false });
  expect(dayNumber(1)).toBe("1");
  expect(firstOfMonth("1 August 2026")).toBe("1 August 2026");
});

test("reads a typed French decimal comma as a decimal, not as a thousands separator", () => {
  setLocale("fr", { persist: false });
  expect(cleanAmountText("12,50")).toBe("12.50");
  expect(cleanAmountText("12\u00a0500")).toBe("12500");
  expect(cleanAmountText("12,500")).toBe("12500");
  setLocale("en", { persist: false });
  expect(cleanAmountText("12,500")).toBe("12500");
});
