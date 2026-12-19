import { setLocale } from "@/i18n";

import { dateGroupLabel, formatDateTime, formatFullDateTime } from "../kigali-time";
import { formatMoney, formatSignedRwf, localizeAmount } from "../money";

test("writes money and dates the French way in French", () => {
  setLocale("fr", { persist: false });
  expect(formatSignedRwf(-12500)).toBe("−12\u00a0500 RWF");
  expect(formatMoney(125050n, "EUR")).toBe("1\u00a0250,50\u00a0€");
  expect(localizeAmount("1,250.50")).toBe("1\u00a0250,50");
  expect(formatDateTime("2026-08-20T12:03:00Z")).toBe("20 août, 14:03");
  expect(formatFullDateTime("2026-08-20T12:03:00Z")).toBe("20 août 2026, 14:03");
  expect(dateGroupLabel("2026-08-18T12:00:00Z", "2026-08-20T12:00:00Z")).toBe("18 août");
});
