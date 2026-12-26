// Africa/Kigali day boundaries and display formatting. Port of
// web/lib/kigali-time.ts and the date helpers in web/lib/format.ts.
// Rwanda is UTC+2 with no daylight saving. Formatting is done by hand (no
// Intl) so every phone renders identically regardless of its locale data.

import { getLocale } from "@/i18n/store";

const KIGALI_OFFSET_MS = 2 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const MONTHS = {
  en: {
    short: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    long: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  },
  fr: {
    short: ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."],
    long: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
  },
};
const french = () => getLocale() === "fr";
const months = () => MONTHS[french() ? "fr" : "en"];

/** Month names in the chosen language, January = 0. */
export const monthShort = (index: number): string => months().short[index] ?? "";
export const monthLong = (index: number): string => months().long[index] ?? "";

/** Day of the month as written before a month name: French says "1er janvier", then "2 janvier". */
export const dayNumber = (day: number): string => (day === 1 && french() ? "1er" : String(day));
/** The same rule for a date written by Intl, which gives "1 janvier" in French. */
export const firstOfMonth = (text: string): string => (french() ? text.replace(/^1(?=[\s\u00a0\u202f]\p{L})/u, "1er") : text);

function shifted(instantIso: string): Date {
  const instant = new Date(instantIso);
  if (Number.isNaN(instant.getTime())) {
    throw new RangeError(`Invalid ISO instant: ${instantIso}`);
  }
  return new Date(instant.getTime() + KIGALI_OFFSET_MS);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** The Kigali calendar day of an instant, as YYYY-MM-DD. */
export function kigaliDateKey(instantIso: string): string {
  const d = shifted(instantIso);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** UTC instants bounding a Kigali calendar day (inclusive). */
export function kigaliDayBoundsUtc(dateKey: string): { startUtc: Date; endUtc: Date } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    throw new RangeError(`Invalid date key: ${dateKey}`);
  }
  const [year, month, day] = dateKey.split("-").map(Number);
  const startUtc = new Date(Date.UTC(year, month - 1, day) - KIGALI_OFFSET_MS);
  return { startUtc, endUtc: new Date(startUtc.getTime() + DAY_MS - 1) };
}

/** Kigali time of day, 24-hour: "14:03". */
export function formatTime(instantIso: string): string {
  const d = shifted(instantIso);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** "Aug 20, 14:03" */
export function formatDateTime(instantIso: string): string {
  const d = shifted(instantIso);
  const day = french() ? `${dayNumber(d.getUTCDate())} ${monthShort(d.getUTCMonth())}` : `${monthShort(d.getUTCMonth())} ${d.getUTCDate()}`;
  return `${day}, ${formatTime(instantIso)}`;
}

/** "20 August 2026, 14:03" */
export function formatFullDateTime(instantIso: string): string {
  const d = shifted(instantIso);
  return `${dayNumber(d.getUTCDate())} ${monthLong(d.getUTCMonth())} ${d.getUTCFullYear()}, ${formatTime(instantIso)}`;
}

/** "20 August" */
export function formatDayMonth(instantIso: string): string {
  const d = shifted(instantIso);
  return `${dayNumber(d.getUTCDate())} ${monthLong(d.getUTCMonth())}`;
}

/** "20 August 2026" */
export function formatFullDate(instantIso: string): string {
  return `${formatDayMonth(instantIso)} ${shifted(instantIso).getUTCFullYear()}`;
}

/** "Today" / "Yesterday" / "August 18" (with the year when it isn't this year). */
export function dateGroupLabel(instantIso: string, nowIso: string): string {
  const key = kigaliDateKey(instantIso);
  if (key === kigaliDateKey(nowIso)) return french() ? "Aujourd'hui" : "Today";
  const yesterday = new Date(new Date(nowIso).getTime() - DAY_MS).toISOString();
  if (key === kigaliDateKey(yesterday)) return french() ? "Hier" : "Yesterday";
  const d = shifted(instantIso);
  const sameYear = d.getUTCFullYear() === shifted(nowIso).getUTCFullYear();
  if (french()) return `${dayNumber(d.getUTCDate())} ${monthLong(d.getUTCMonth())}${sameYear ? "" : ` ${d.getUTCFullYear()}`}`;
  return `${monthLong(d.getUTCMonth())} ${d.getUTCDate()}${sameYear ? "" : `, ${d.getUTCFullYear()}`}`;
}
