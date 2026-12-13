// Provider-independent subscription lifecycle. Apple, IremboPay and (later)
// Google Play are translated into BillingEvent by an adapter; this reducer is
// the only place that decides what a subscription's state is. It is pure: no
// clock, no I/O. Idempotency (one event applied once) is the database's job,
// keyed on (provider, eventId); ordering is handled here via lastEventAt.
import type { ProductKey } from "./products.ts";

export type Provider = "apple" | "irembopay" | "google";
export type BillingEnvironment = "production" | "sandbox";

export type SubStatus = "trialing" | "active" | "in_grace" | "in_billing_retry" | "expired" | "revoked";

export type EventKind =
  | "purchase"             // first purchase, resubscribe, offer redeemed
  | "renewal"              // a paid or trial period began (also: extension, refund reversed)
  | "renewal_failed"       // payment failed; grace if graceEnd is in the future
  | "grace_expired"
  | "expired"
  | "auto_renew_changed"
  | "product_changed"      // immediate switch (upgrade)
  | "renewal_pref_changed" // switch at next renewal (downgrade)
  | "link"                 // attach a workspace/user to a subscription seen first via a notification
  | "refund"
  | "revoke";

export type BillingEvent = {
  provider: Provider;
  eventId: string;
  kind: EventKind;
  originalTransactionId: string;
  transactionId: string | null;
  productKey: ProductKey;
  occurredAt: string;
  periodStart: string | null;
  periodEnd: string | null;
  graceEnd: string | null;
  isTrial: boolean;
  autoRenew: boolean | null;
  environment: BillingEnvironment;
  workspaceId: string | null;
  userId: string | null;
};

export type SubState = {
  provider: Provider;
  originalTransactionId: string;
  workspaceId: string | null;
  userId: string | null;
  productKey: ProductKey;
  pendingProductKey: ProductKey | null;
  status: SubStatus;
  autoRenew: boolean;
  isTrial: boolean;
  periodStart: string | null;
  periodEnd: string | null;
  graceEnd: string | null;
  environment: BillingEnvironment;
  lastEventAt: string;
  version: number;
};

export type ReduceResult = { state: SubState; changed: boolean; note: "applied" | "stale" | "noop" };

const ms = (iso: string | null): number => (iso ? Date.parse(iso) : Number.NEGATIVE_INFINITY);
// Refunds and revocations are facts about money; they apply even if they arrive late.
const ALWAYS_APPLY: ReadonlySet<EventKind> = new Set(["refund", "revoke"]);

function fresh(ev: BillingEvent): SubState {
  return {
    provider: ev.provider, originalTransactionId: ev.originalTransactionId,
    workspaceId: ev.workspaceId, userId: ev.userId,
    productKey: ev.productKey, pendingProductKey: null,
    status: "expired", autoRenew: false, isTrial: false,
    periodStart: null, periodEnd: null, graceEnd: null,
    environment: ev.environment, lastEventAt: new Date(0).toISOString(), version: 0,
  };
}

export function reduce(prev: SubState | null, ev: BillingEvent): ReduceResult {
  const base = prev ?? fresh(ev);
  if (!ALWAYS_APPLY.has(ev.kind) && prev && ms(ev.occurredAt) < ms(prev.lastEventAt)) {
    return { state: prev, changed: false, note: "stale" };
  }
  const s: SubState = { ...base };
  // A link never overwrites an existing owner: a subscription belongs to one workspace.
  if (ev.workspaceId && !s.workspaceId) s.workspaceId = ev.workspaceId;
  if (ev.userId && !s.userId) s.userId = ev.userId;

  switch (ev.kind) {
    case "purchase":
    case "renewal":
      s.productKey = ev.productKey; s.pendingProductKey = null;
      s.status = ev.isTrial ? "trialing" : "active";
      s.isTrial = ev.isTrial; s.autoRenew = ev.autoRenew ?? true;
      s.periodStart = ev.periodStart; s.periodEnd = ev.periodEnd; s.graceEnd = null;
      break;
    case "renewal_failed":
      s.autoRenew = true; s.isTrial = false;
      if (ev.graceEnd && ms(ev.graceEnd) > ms(ev.occurredAt)) { s.status = "in_grace"; s.graceEnd = ev.graceEnd; }
      else { s.status = "in_billing_retry"; s.graceEnd = null; }
      break;
    case "grace_expired":
      s.status = "in_billing_retry"; s.graceEnd = null;
      break;
    case "expired":
      s.status = "expired"; s.autoRenew = false; s.graceEnd = null;
      break;
    case "auto_renew_changed":
      if (ev.autoRenew === null) return { state: base, changed: false, note: "noop" };
      s.autoRenew = ev.autoRenew;
      break;
    case "product_changed":
      s.productKey = ev.productKey; s.pendingProductKey = null;
      if (ev.periodEnd) { s.periodStart = ev.periodStart; s.periodEnd = ev.periodEnd; }
      break;
    case "renewal_pref_changed":
      s.pendingProductKey = ev.productKey === s.productKey ? null : ev.productKey;
      break;
    case "link":
      break;
    case "refund":
    case "revoke":
      s.status = "revoked"; s.autoRenew = false; s.graceEnd = null;
      break;
  }
  s.lastEventAt = ms(ev.occurredAt) > ms(s.lastEventAt) ? ev.occurredAt : s.lastEventAt;
  const changed = JSON.stringify({ ...s, version: 0 }) !== JSON.stringify({ ...base, version: 0 });
  if (!changed) return { state: base, changed: false, note: "noop" };
  s.version = base.version + 1;
  return { state: s, changed: true, note: "applied" };
}

/** The instant until which this subscription grants access, or null if it grants none. */
export function accessUntil(s: SubState, now: Date): string | null {
  const t = now.getTime();
  if (s.status === "trialing" || s.status === "active") return s.periodEnd && ms(s.periodEnd) > t ? s.periodEnd : null;
  if (s.status === "in_grace") return s.graceEnd && ms(s.graceEnd) > t ? s.graceEnd : null;
  return null;
}
export const hasAccess = (s: SubState, now: Date): boolean => accessUntil(s, now) !== null;
