// Reads an amount of money a person typed, for every web form and its action.
// The rules are web/shared/amount-input.ts, the same ones the phone uses. Never
// give typed text to toMinorUnits (lib/money.ts): it rounds "5.000" RWF to 5.
import { readAmount } from "../shared/amount-input.ts";
import { formatMoney, isSupportedCurrency, minorUnitsPerMajor, type SupportedCurrency } from "./money.ts";

export function readTypedAmount(text: string, currency: SupportedCurrency) {
  return readAmount(text, minorUnitsPerMajor(currency).toString().length - 1);
}

/** The amount in minor units, or why it was refused in plain words. `invalid` is the form's own message. */
export function typedAmount(
  text: string,
  currency: SupportedCurrency,
  invalid = "Enter a valid amount.",
): { ok: true; minor: bigint } | { ok: false; error: string } {
  const read = readTypedAmount(text, currency);
  if (read.ok) return read;
  switch (read.reason) {
    case "negative":
      return { ok: false, error: "An amount cannot be negative." };
    case "fraction":
      return { ok: false, error: `${currency} has no decimals. Enter a whole number, like 5,000.` };
    case "unclear":
      return {
        ok: false,
        error: "That can be read two ways. For thousands, type it without a comma or dot, like 5000. For cents, type two digits, like 5.00.",
      };
    default:
      return { ok: false, error: invalid };
  }
}

/** "Amount: 5,000 RWF", to show before saving; null until the text can be read. */
export function amountReading(text: string, currency: string): string | null {
  if (!isSupportedCurrency(currency)) return null;
  const read = readTypedAmount(text, currency);
  return read.ok ? `Amount: ${formatMoney(read.minor, currency)}` : null;
}
