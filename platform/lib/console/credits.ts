// OneLedger Credits in the owner console: reading console_credit_overview and checking what staff
// type before it reaches the database. The database re-checks everything (console_credit_* in
// migration 20270325000000); this only gives a clear message without a round trip.

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const SERVICE_LABEL: Record<string, string> = {
  pdf_statement: "PDF statement",
  specialized_report: "Specialized report",
  ai_assessment: "AI assessment",
};
export const ORIGIN_LABEL: Record<string, string> = {
  promotional: "Earned rewards",
  referral: "Referral rewards",
  subscription: "From a plan",
  purchased: "Purchased",
  administrative: "Given by OneLedger",
};
export const REWARD_LABEL: Record<string, string> = {
  welcome: "Welcome (confirmed email or phone)",
  onboarding_complete: "Finished setting up",
  referral_qualified: "A referred friend qualified",
  feedback_participation: "Took part in feedback",
  campaign: "Campaign",
};

export type CreditService = { service: string; label: string; credit_cost: number | null; enabled: boolean };
export type RewardRule = { event: string; credits: number | null; expires_days: number | null; enabled: boolean };
export type Allowance = { plan: string; service: string; monthly_included: number | null };
export type Overview = {
  enabled: boolean;
  services: CreditService[];
  allowances: Allowance[];
  reward_rules: RewardRule[];
  outstanding_by_origin: Record<string, number>;
  granted_30d_by_origin: Record<string, number>;
  redeemed_30d_by_service: { service: string; funding: string; uses: number; credits: number | null }[];
  open_holds_over_1h: number;
  reward_watch: { user_ref: string; user_id: string; rewards: number; credits: number }[];
  discrepancies: number;
};
export type CustomerCredits = {
  balance: number;
  lots: { id: string; origin: string; granted: number; remaining: number; expires_at: string | null; created_at: string; note: string | null }[];
  ledger: { id: number; created_at: string; entry_type: string; amount: number; origin: string | null; service: string | null; reservation_id: string | null; reason: string | null; actor_email: string | null }[];
};

export const sum = (r: Record<string, number> | null | undefined): number => Object.values(r ?? {}).reduce((a, b) => a + Number(b), 0);

/** "" means "not set". Whole numbers only, within [min, max]. */
export function wholeNumber(raw: string, min: number, max: number): { ok: true; value: number | null } | { ok: false } {
  const t = raw.trim();
  if (t === "") return { ok: true, value: null };
  if (!/^-?\d+$/.test(t)) return { ok: false };
  const n = Number(t);
  return n >= min && n <= max ? { ok: true, value: n } : { ok: false };
}

export type Adjustment = { user: string; amount: number; reason: string; expiresAt: string | null; requestKey: string };
/** Checks an adjustment form. Expiry is a date (yyyy-mm-dd), only for added credits, in the future. */
export function readAdjustment(f: { user: string; amount: string; reason: string; expires: string; key: string }, now = new Date()):
  { ok: true; value: Adjustment } | { ok: false; error: string } {
  if (!UUID.test(f.user)) return { ok: false, error: "Enter the customer's full user ID." };
  const amount = wholeNumber(f.amount, -10000, 10000);
  if (!amount.ok || amount.value === null || amount.value === 0) return { ok: false, error: "Enter a whole number of credits between -10,000 and 10,000, not 0." };
  const reason = f.reason.trim();
  if (reason.length < 10 || reason.length > 500) return { ok: false, error: "Give a reason of 10 to 500 characters. The customer sees it." };
  let expiresAt: string | null = null;
  if (f.expires.trim()) {
    if (amount.value < 0) return { ok: false, error: "An expiry date only applies to added credits." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.expires.trim())) return { ok: false, error: "Use a date for the expiry." };
    const d = new Date(`${f.expires.trim()}T23:59:59+02:00`);
    if (Number.isNaN(d.getTime()) || d <= now) return { ok: false, error: "The expiry date must be in the future." };
    expiresAt = d.toISOString();
  }
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(f.key)) return { ok: false, error: "This form expired. Reload the page and try again." };
  return { ok: true, value: { user: f.user.toLowerCase(), amount: amount.value, reason, expiresAt, requestKey: f.key } };
}
