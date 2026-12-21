import { firstOfMonth } from "@/lib/kigali-time";
import { getLocale, getMessages, INTL_TAG, lookup } from "@/i18n";

import type { CreditQuote } from "../../../../web/shared/credits";

// Credits words in the person's language (i18n catalog, block `paid`). The server sends codes
// (origin, entry type, service, funding); they are named here, never from the server's English.

export const creditAmount = (n: number): string => getMessages().paid.credits.amount(n);

export const originName = (origin: string): string => {
  const o = getMessages().paid.credits.origins;
  return lookup(o, origin) ?? o.other;
};

export const entryName = (entryType: string): string => {
  const e = getMessages().paid.credits.entries;
  return lookup(e, entryType) ?? e.other;
};

type RewardName = "welcome" | "setup" | "referral" | "feedback" | "other";
const REWARD_NOTES: Record<string, RewardName> = {
  "Welcome credits": "welcome",
  "Setup complete reward": "setup",
  "Referral reward": "referral",
  "Feedback reward": "feedback",
  Reward: "other",
};

/** A ledger note: the server's fixed reward names are translated, a note written by staff is kept. */
export const noteName = (note: string): string => {
  const code = lookup(REWARD_NOTES, note) as RewardName | undefined;
  return code ? getMessages().paid.credits.rewardNames[code] : note;
};

/** Has the joining reward already been added? */
export const hasWelcome = (notes: (string | null)[]): boolean => notes.includes("Welcome credits");

/** A service's name by its code; the server's label only for a code the catalog doesn't know. */
export const serviceName = (code: string, fallback?: string): string =>
  lookup(getMessages().paid.credits.services, code) ?? fallback ?? getMessages().paid.credits.someService;

/** The price line before Confirm (web/shared/credits.ts describeQuote, translated). */
export function quoteLine(q: CreditQuote): string {
  const w = getMessages().paid.credits.quote;
  switch (q.funding) {
    case "included": return w.included;
    case "allowance": return w.allowance((q.allowanceIncluded ?? 0) - q.allowanceUsed, q.creditCost ?? 1);
    case "credits": return w.credits(creditAmount(q.creditCost ?? 0), creditAmount(q.balance));
    case "insufficient": return w.insufficient(creditAmount(q.creditCost ?? 0), creditAmount(q.balance));
    default: return w.unavailable;
  }
}

/** "17 December 2026" / "17 décembre 2026", in Kigali time. */
export const longDate = (iso: string): string =>
  firstOfMonth(new Date(iso).toLocaleDateString(INTL_TAG[getLocale()], { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Kigali" }));

/** Short month name for a 1-based month number. */
export const shortMonth = (month: number): string | undefined => getMessages().paid.monthsShort[month - 1];
