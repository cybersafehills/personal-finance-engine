import { setLocale } from "@/i18n";

import { amountKeyboard, amountReading, amountRefusal, readWholeRwf } from "../amount-input";

afterEach(() => setLocale("en", { persist: false }));

test("whole francs for a payment: thousands are read, decimals are refused", () => {
  for (const locale of ["en", "fr"] as const) {
    setLocale(locale, { persist: false });
    expect(["5000", "5.000", "5,000", "5\u00a0000"].map(readWholeRwf)).toEqual([5000, 5000, 5000, 5000]);
    expect(["12.50", "12,50", "5.00", "0", "", "-5", "1.000.000.000"].map(readWholeRwf)).toEqual(Array(7).fill(null));
  }
});

test("shows the reading in the chosen language, and nothing when unsure", () => {
  expect(amountReading("5.000", "RWF")).toBe("Amount: RWF 5,000");
  expect(amountReading("5.000", "EUR")).toBeUndefined();
  setLocale("fr", { persist: false });
  expect(amountReading("12,50", "EUR")).toBe("Montant : 12,50\u00a0€");
});

test("explains a refusal in both languages, else uses the form's own words", () => {
  expect(amountRefusal("12.50", "RWF", "own")).toMatch(/no decimals/);
  expect(amountRefusal("abc", "RWF", "own")).toBe("own");
  setLocale("fr", { persist: false });
  expect(amountRefusal("5.000", "EUR", "own")).toMatch(/deux façons/);
  expect(amountRefusal("12.50", "RWF", "own")).toMatch(/Pas de décimales/);
  expect([amountKeyboard("RWF"), amountKeyboard("EUR")]).toEqual(["number-pad", "decimal-pad"]);
});
