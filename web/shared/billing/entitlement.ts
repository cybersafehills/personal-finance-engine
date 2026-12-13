// Central entitlement resolution: many provider subscriptions -> one answer per workspace.
import { accessUntil, type SubState } from "./lifecycle.ts";
import { APPLE_GROUP_LEVEL, productByKey, type BillingPlan, type ProductKey } from "./products.ts";
import type { Provider } from "./lifecycle.ts";

export type ResolvedEntitlement = {
  plan: BillingPlan | null;
  productKey: ProductKey | null;
  provider: Provider | null;
  accessUntil: string | null;
  /** Other subscriptions that also grant access: the customer may be paying twice. */
  duplicates: { provider: Provider; originalTransactionId: string; productKey: ProductKey }[];
};

const NONE: ResolvedEntitlement = { plan: null, productKey: null, provider: null, accessUntil: null, duplicates: [] };

/** Highest plan wins, then the latest end. Pure; the same input always gives the same answer. */
export function resolveWorkspaceEntitlement(subs: readonly SubState[], now: Date): ResolvedEntitlement {
  const live = subs
    .map((s) => ({ s, until: accessUntil(s, now), plan: productByKey(s.productKey)?.plan }))
    .filter((x): x is { s: SubState; until: string; plan: BillingPlan } => x.until !== null && x.plan !== undefined);
  if (!live.length) return NONE;
  live.sort((a, b) =>
    APPLE_GROUP_LEVEL[a.plan] - APPLE_GROUP_LEVEL[b.plan] || Date.parse(b.until) - Date.parse(a.until) ||
    (a.s.originalTransactionId < b.s.originalTransactionId ? -1 : 1));
  const [best, ...rest] = live;
  return {
    plan: best.plan, productKey: best.s.productKey, provider: best.s.provider, accessUntil: best.until,
    duplicates: rest.map((x) => ({ provider: x.s.provider, originalTransactionId: x.s.originalTransactionId, productKey: x.s.productKey })),
  };
}

/**
 * Commercial plan -> stored workspace tier (free / personal_plus / household / business).
 * UNDECIDED by the owner (ADR 0015, native-paywall.md): every value is null, so
 * nothing can be enforced until it is filled in and approved.
 */
export const PLAN_TIER_MAP: Record<BillingPlan, "personal_plus" | "household" | "business" | null> = {
  personal: null, vip: null, business: null,
};
