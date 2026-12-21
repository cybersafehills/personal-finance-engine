import { getLocale, getMessages, INTL_TAG, lookup } from "@/i18n";
import { firstOfMonth, formatDayMonth, formatFullDateTime } from "@/lib/kigali-time";

import { INTERVALS, PAYWALL_BENEFITS, type Interval, type PlanId } from "./catalog";

// Plan words in the person's language (i18n catalog: `plans` and `paid`). The shared catalogue
// (marketing/src/data/plans.ts) stays English for the website; it is named again here.
// Plan names (Free, Personal, Personal Plus, Business) are product names and are not translated.

export const intervalLabel = (i: Interval): string => lookup(getMessages().plans.intervals, i) ?? INTERVALS[i].label;
export const intervalUnit = (i: Interval): string => lookup(getMessages().plans.units, i) ?? INTERVALS[i].unit;
export const intervalNote = (i: Interval): string => lookup(getMessages().paid.intervalNotes, i) ?? INTERVALS[i].note;
/** "every month" in running text. */
export const everyInterval = (i: Interval): string => lookup(getMessages().paid.every, i) ?? `every ${INTERVALS[i].unit}`;

/** A stored tier's plan name (web/shared/growth-profile.ts commercialPlanLabel). */
export const tierLabel = (tier: string): string => {
  const t = getMessages().paid.tiers;
  return lookup(t, tier) ?? t.unknown;
};

/** The paywall's four highlights for a plan, in order. */
export const planBenefits = (plan: PlanId): string[] => {
  const words = (getMessages().plans.benefits as Record<string, readonly string[] | undefined>)[plan];
  return PAYWALL_BENEFITS[plan].map((b, i) => words?.[i] ?? b.label);
};

export const planPitch = (plan: PlanId, fallback: { headline: string; pitch: string }) =>
  (getMessages().paid.pitch as Record<string, { headline: string; pitch: string } | undefined>)[plan] ?? fallback;

export const compareTitle = (title: string): string => lookup(getMessages().paid.compare.titles, title) ?? title;
export const compareRow = (name: string): string => lookup(getMessages().paid.compare.rows, name) ?? name;
export const compareValue = (value: string): string => {
  const monthly = /^([\d,]+)\/month$/.exec(value);
  return monthly ? getMessages().paid.allowances.perMonth(Number(monthly[1].replace(/,/g, ""))) : lookup(getMessages().paid.compare.values, value) ?? value;
};

// Dates in Kigali time. English keeps the app's own formatters; other languages use Intl.
/** "20 August" / "20 août". */
export const dayMonth = (iso: string): string => getLocale() === "en" ? formatDayMonth(iso)
  : firstOfMonth(new Date(iso).toLocaleDateString(INTL_TAG[getLocale()], { day: "numeric", month: "long", timeZone: "Africa/Kigali" }));
/** "20 August 2026, 14:05" / "20 août 2026 à 14:05". */
export const fullDateTime = (iso: string): string => getLocale() === "en" ? formatFullDateTime(iso)
  : firstOfMonth(new Date(iso).toLocaleString(INTL_TAG[getLocale()], { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kigali" }));
