import { readAmount, type AmountReading } from "../../../web/shared/amount-input";
import { getMessages } from "@/i18n/messages";

import { formatMoney, type SupportedCurrency } from "./money";

// Every place a person types money reads it here, with the rules the web uses
// (web/shared/amount-input.ts). Never feed typed text to toMinorUnits: it rounds.

const DECIMALS: Record<SupportedCurrency, number> = { RWF: 0, EUR: 2, USD: 2 };

export const readTyped = (text: string, currency: SupportedCurrency): AmountReading => readAmount(text, DECIMALS[currency]);

/** Whole francs above zero, up to nine digits (what the payment codes carry), or null. */
export function readWholeRwf(text: string): number | null {
  const read = readTyped(text, "RWF");
  return read.ok && read.minor > 0n && read.minor <= 999_999_999n ? Number(read.minor) : null;
}

/** The keypad that fits: no decimal mark for a currency that has none. */
export const amountKeyboard = (currency: string): "number-pad" | "decimal-pad" => (currency === "RWF" ? "number-pad" : "decimal-pad");

/** "Amount: RWF 5,000", shown under the field before saving; undefined until it can be read. */
export function amountReading(text: string, currency: SupportedCurrency): string | undefined {
  const read = readTyped(text, currency);
  return read.ok ? getMessages().amounts.reading(formatMoney(read.minor, currency)) : undefined;
}

/** Why a typed amount was refused; `otherwise` is the form's own message. */
export function amountRefusal(text: string, currency: SupportedCurrency, otherwise: string): string {
  const read = readTyped(text, currency);
  if (read.ok) return otherwise;
  const words = getMessages().amounts;
  return read.reason === "unclear" ? words.unclear : read.reason === "fraction" ? words.wholeOnly(currency) : otherwise;
}
