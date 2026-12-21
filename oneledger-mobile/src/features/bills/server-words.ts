// Display-time French for words that reach the app already written in English: the server's
// labels and sentences, and api/bearer.ts's messages. Anything not recognised stays as it is.
import { getMessages, lookup, messagesFor } from "@/i18n/messages";
import { getLocale } from "@/i18n/store";
import { formatMoney, localizeAmount, type SupportedCurrency } from "@/lib/money";
import { dayNumber, monthLong } from "@/lib/kigali-time";

import { formatAmount } from "../../../../web/shared/financial";

const english = () => messagesFor("en").planning;

/** The sentence in the chosen language, when it is exactly one of the table's English ones. */
export function knownText(table: (p: ReturnType<typeof english>) => object, text: string): string {
  const id = Object.entries(table(english())).find(([, value]) => value === text)?.[0];
  return (id && lookup(table(getMessages().planning), id)) || text;
}

export type Thing = keyof ReturnType<typeof english>["bearer"]["what"];

/** A message api/bearer.ts built about `thing` (named in English there), in the chosen language. */
export function bearerText(message: string, thing: Thing): string {
  const en = english().bearer;
  const words = getMessages().planning.bearer;
  // api/mobile-api.ts capitalises some names differently ("That statement").
  const same = (other: string) => message.toLowerCase() === other.toLowerCase();
  if (same(en.customPeriod)) return words.customPeriod;
  if (same(en.signIn)) return words.signIn;
  for (const key of ["plan", "notAvailable", "mfa", "loadFailed", "otherSpace"] as const) {
    if (same(en[key](en.what[thing]))) return words[key](words.what[thing]);
  }
  return message;
}

/** The English name to hand api/bearer.ts. */
export const thingName = (thing: Thing): string => english().bearer.what[thing];

/** Like formatAmount (unsigned); French puts the currency after the figure. */
export function amountText(value: number | string | bigint, currency: string): string {
  const plain = formatAmount(value, currency, false);
  return getLocale() === "fr" ? formatMoney(BigInt(value), currency as SupportedCurrency) : plain;
}

/** "RWF 1,250.50" or "120,000 RWF" as the server writes it, in French "1 250,50 RWF". */
export function serverMoney(text: string): string {
  if (getLocale() !== "fr") return text;
  const before = /^([-−]?)(RWF|EUR|USD|€|\$)\s?([\d,]+(?:\.\d+)?)$/.exec(text);
  const after = /^([-−]?)([\d,]+(?:\.\d+)?)\s(RWF)$/.exec(text);
  const [sign, figure, currency] = before ? [before[1], before[3], before[2]] : after ? [after[1], after[2], after[3]] : [];
  return figure ? `${sign}${localizeAmount(figure)}\u00a0${currency}` : text;
}

const ENGLISH_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SERVER_DATE = new RegExp(`\\b(\\d{1,2}) (${ENGLISH_MONTHS.join("|")}) (\\d{4})\\b`, "g");

// web/lib/format.ts formatFullDateTime (en-US): "Monday, August 24, 2026 at 02:03 PM".
const FULL_DATE = new RegExp(`^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (${ENGLISH_MONTHS.join("|")}) (\\d{1,2}), (\\d{4})(?:(?: at|,) (\\d{2}):(\\d{2})\\s(AM|PM))?$`);
const FRENCH_DAYS: Record<string, string> = { Monday: "lundi", Tuesday: "mardi", Wednesday: "mercredi", Thursday: "jeudi", Friday: "vendredi", Saturday: "samedi", Sunday: "dimanche" };

/** Dates inside a server label ("20 August 2026", or the full date above) in the chosen language. */
export function serverDates(text: string): string {
  if (getLocale() !== "fr") return text;
  const full = FULL_DATE.exec(text);
  if (full) {
    const [, weekday, month, day, year, hour, minute, half] = full;
    const time = hour ? ` à ${String((Number(hour) % 12) + (half === "PM" ? 12 : 0)).padStart(2, "0")}:${minute}` : "";
    return `${FRENCH_DAYS[weekday]} ${dayNumber(Number(day))} ${monthLong(ENGLISH_MONTHS.indexOf(month))} ${year}${time}`;
  }
  return text.replace(SERVER_DATE, (_, day: string, month: string, year: string) => `${dayNumber(Number(day))} ${monthLong(ENGLISH_MONTHS.indexOf(month))} ${year}`);
}
