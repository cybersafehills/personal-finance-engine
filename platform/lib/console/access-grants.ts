// Free premium access given by the Platform Owner (console_access_* functions). The database
// decides who may do this and what is in force; this file holds labels and the date choices.

/** Stored tier -> the name customers see. */
export const GRANT_PLANS = { household: "Personal Plus", personal_plus: "Personal", business: "Business" } as const;
export const grantPlanLabel = (plan: string | null): string => (plan ? GRANT_PLANS[plan as keyof typeof GRANT_PLANS] ?? "Free" : "Free");

export const PERIODS = [
  { value: "1", label: "1 month" },
  { value: "2", label: "2 months" },
  { value: "3", label: "3 months" },
  { value: "6", label: "6 months" },
  { value: "12", label: "12 months" },
  { value: "custom", label: "Choose an end date" },
  { value: "none", label: "No end date" },
] as const;

export type AccessSpace = {
  id: string; ref: string; name: string; kind: string; stored_plan: string | null; effective_plan: string | null;
  subscription: { provider: string; status: string; period_end: string | null } | null;
};
export type AccessGrant = {
  id: string; workspace_id: string; space_name: string; plan: string; reason: string;
  status: "active" | "expired" | "replaced" | "revoked";
  expires_at: string | null; created_at: string; ended_at: string | null; end_reason: string | null; granted_by_email: string | null;
};
export type AccessGrants = { spaces: AccessSpace[]; grants: AccessGrant[] };

/** Access runs to the end of the last day, Kigali time (UTC+2, no daylight saving). */
const endOfDay = (day: string): string => new Date(`${day}T23:59:59+02:00`).toISOString();
const kigaliDay = (now: Date): string => new Date(now.getTime() + 2 * 3600_000).toISOString().slice(0, 10);

/**
 * The end of the access, or null when the choice is incomplete or already past. A month from
 * 31 January ends on the last day of February, not in March.
 */
export function accessEnd(period: string, customDay: string, now: Date): { expiresAt: string | null; noExpiry: boolean } | null {
  if (period === "none") return { expiresAt: null, noExpiry: true };
  if (period === "custom") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(customDay)) return null;
    const real = new Date(`${customDay}T00:00:00Z`);
    if (Number.isNaN(real.getTime()) || real.toISOString().slice(0, 10) !== customDay || customDay < kigaliDay(now)) return null;
    return { expiresAt: endOfDay(customDay), noExpiry: false };
  }
  if (!PERIODS.some((p) => p.value === period)) return null;
  const [y, m, d] = kigaliDay(now).split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m - 1 + Number(period) + 1, 0)).getUTCDate();
  const day = new Date(Date.UTC(y, m - 1 + Number(period), Math.min(d, lastDay))).toISOString().slice(0, 10);
  return { expiresAt: endOfDay(day), noExpiry: false };
}

const STORES: Record<string, string> = { apple: "Apple", google: "Google Play", irembo: "IremboPay" };
/** A grant cannot stop a store charging someone, so staff are told before they grant. */
export function chargeWarning(space: AccessSpace): string | null {
  if (!space.subscription) return null;
  const store = STORES[space.subscription.provider] ?? space.subscription.provider;
  return `${space.name} has a subscription through ${store} (${space.subscription.status.replace("_", " ")}). Free access does not stop ${store} charging; only the customer can cancel it.`;
}
