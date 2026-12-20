export const TRIAL_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** When a trial starting now turns into the first payment. */
export const firstPaymentDate = (now: number, days: number): string => new Date(now + days * DAY_MS).toISOString();

/** Whole days left, and days used when the end date fits a 7-day trial. */
export function trialProgress(endsAt: string, now: number) {
  const daysLeft = Math.max(0, Math.ceil((Date.parse(endsAt) - now) / DAY_MS));
  return { daysLeft, daysUsed: daysLeft <= TRIAL_DAYS ? TRIAL_DAYS - daysLeft : null };
}
