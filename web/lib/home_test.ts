// Run: deno test lib/home_test.ts
import { mergeQuickContacts, quickContactHref } from "./home/quick-contacts.ts";
import {
  customWindow,
  fillTrendWindow,
  monthsWindow,
  retainedPercent,
  spendingSlices,
} from "./home/home-math.ts";

function equal(actual: unknown, expected: unknown, label: string) {
  const show = (v: unknown) => JSON.stringify(v, (_k, x) => typeof x === "bigint" ? `${x}n` : x);
  if (show(actual) !== show(expected)) {
    throw new Error(`${label}: expected ${show(expected)}, got ${show(actual)}`);
  }
}

const past = (id: string, type: string, ref: string | null, name: string | null) => ({
  id,
  transaction_type: type,
  counterparty_reference: ref,
  counterparty_name: name,
});

Deno.test("quick contacts: newest first, one tile per number, saved name wins", () => {
  const out = mergeQuickContacts(
    [
      past("t1", "send_money", "0781234567", "ALINE"),
      past("t2", "send_money", "250781234567", "Aline again"),
      past("t3", "merchant_payment", "123456", null),
      past("t4", "airtime", "0781111111", "Airtime"),
      past("t5", "send_money", "not a number", "X"),
    ],
    [
      { id: "s1", display_name: "Aline", normalized_msisdn: "250781234567", merchant_code: null, trust_status: "trusted_by_user" },
      { id: "s2", display_name: "Shop", normalized_msisdn: null, merchant_code: "999999", trust_status: "saved" },
    ],
  );
  equal(out.map((c) => c.name), ["Aline", "123456", "Shop"], "names");
  equal(quickContactHref(out[0]), "/pay/new/pay_person?recipient=s1", "saved link");
  equal(quickContactHref(out[1]), "/pay/new/pay_merchant?from=t3", "past link");
});

Deno.test("quick contacts: no link carries a phone number", () => {
  const out = mergeQuickContacts([past("t1", "send_money", "0781234567", null)], []);
  equal(quickContactHref(out[0]).includes("781234567"), false, "number in link");
});

const NOW = new Date("2026-12-01T08:00:00Z");

Deno.test("month windows start on the 1st in Kigali time", () => {
  equal(monthsWindow(1, NOW).from, "2026-11-30T22:00:00.000Z", "this month");
  equal(monthsWindow(6, NOW).from, "2026-06-30T22:00:00.000Z", "six months");
  equal(monthsWindow(6, NOW).granularity, "month", "granularity");
});

Deno.test("trend buckets are zero filled", () => {
  const point = { bucketStart: "2026-10-01", moneyInMinor: 5n, moneyOutMinor: 2n, netMinor: 3n };
  const rows = fillTrendWindow([point], monthsWindow(6, NOW));
  equal(
    rows.map((r) => r.bucketStart),
    ["2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01", "2026-12-01"],
    "months",
  );
  equal(rows.reduce((s, r) => s + r.moneyInMinor, 0n), 5n, "sum kept");
  equal(monthsWindow(3, NOW).granularity, "week", "about two months groups by week");
});

Deno.test("custom dates are validated", () => {
  equal(customWindow("2026-11-02", "2026-11-01", NOW).ok, false, "reversed");
  equal(customWindow("2026-11-01", "2026-12-02", NOW).ok, false, "future");
  equal(customWindow("2025-01-01", "2026-11-01", NOW).ok, false, "too long");
  equal(customWindow("2026-02-30", "2026-11-01", NOW).ok, false, "not a date");
  equal(customWindow("2026-11-01", "2026-12-01", NOW).ok, true, "good");
});

Deno.test("retained share", () => {
  equal(retainedPercent(0n, 10n), null, "no income");
  equal(retainedPercent(1000n, 250n), 75, "kept");
  equal(retainedPercent(1000n, 1500n), -50, "overspent");
});

Deno.test("spending slices fold small categories into Other", () => {
  const { slices, negative } = spendingSlices(
    [["A", 40n], ["B", 30n], ["C", 20n], ["D", 6n], ["E", 4n], ["Zero", 0n]]
      .map(([category, amountMinor]) => ({ category: category as string, amountMinor: amountMinor as bigint })),
  );
  equal(negative, false, "negative");
  equal(slices.map((s) => [s.label, s.share]), [["A", 40], ["B", 30], ["C", 20], ["Other", 10]], "slices");
});

Deno.test("refund-negative categories are listed, not charted", () => {
  const out = spendingSlices([{ category: "A", amountMinor: 10n }, { category: "B", amountMinor: -3n }]);
  equal(out.negative, true, "negative");
  equal(out.slices.length, 2, "all rows");
});
