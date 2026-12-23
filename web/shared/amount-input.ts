// How a typed amount of money is read, on the web and on the phone. One rule set
// for both languages, with no guessing: a reading is either certain or refused.
// Framework-free and import-free (see financial.ts); tests: web/lib/amount_input_test.ts.

export type AmountRefusal =
  /** Nothing typed. */
  | "empty"
  /** A minus sign in front of a number. */
  | "negative"
  /** Decimals, or groups that are not threes, in a currency without decimals. */
  | "fraction"
  /** "5.000" or "5,000" in a currency with cents: five thousand, or five? */
  | "unclear"
  /** Anything else that is not an amount. */
  | "format";

export type AmountReading =
  | { ok: true; minor: bigint }
  | { ok: false; reason: AmountRefusal };

/** "5 000", "5.000" or "1,234,567": exact threes, one separator throughout. */
const GROUPED = /^[1-9]\d{0,2}([ .,])\d{3}(?:\1\d{3})*$/;

/**
 * Typed text -> minor units of a currency with `decimals` decimal places.
 * Nothing is rounded. Zero is a valid reading; limits are the caller's.
 *
 * Without decimals (RWF): "5000", "5.000", "5,000" and "5 000" are 5000.
 * "12.50", "1.50" and "5.00" are refused.
 * With decimals (EUR, USD): a comma or a dot followed by one or two digits is the
 * decimal mark. A single comma or dot followed by three digits is refused as unclear.
 */
export function readAmount(text: string, decimals: number): AmountReading {
  // \s covers the no-break spaces that French formatting puts between thousands.
  const typed = text.trim().replace(/\s/g, " ");
  if (typed === "") return { ok: false, reason: "empty" };
  if (/^[-\u2212]\s?\d/.test(typed)) return { ok: false, reason: "negative" };
  if (!/^\d[\d ,.]*$/.test(typed)) return { ok: false, reason: "format" };

  let whole = typed;
  let cents = "";
  if (decimals > 0) {
    const mark = /^(.*\d)([.,])(\d+)$/.exec(typed);
    // A mark used once, or after groups made with another separator, is the decimal mark.
    if (mark && mark[3].length <= decimals && !mark[1].includes(mark[2])) {
      whole = mark[1];
      cents = mark[3];
    } else if (/^[1-9]\d{0,2}[.,]\d{3}$/.test(typed)) {
      return { ok: false, reason: "unclear" };
    }
  }
  if (!/^\d+$/.test(whole) && !GROUPED.test(whole)) {
    return { ok: false, reason: decimals === 0 ? "fraction" : "format" };
  }
  return {
    ok: true,
    minor: BigInt(whole.replace(/\D/g, "") + cents.padEnd(decimals, "0")),
  };
}
