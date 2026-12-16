// Compares the verified_subscriptions table with what a provider reports (for
// Apple: Get All Subscription Statuses). Pure. It only reports; correction goes
// through the same toVerifiedEvent -> apply_verified_subscription_event path.
import type { Provider, VerifiedStatus } from "./lifecycle.ts";
import type { ProductKey } from "./products.ts";

export type LocalSubscription = { provider: Provider; subscriptionRef: string; status: VerifiedStatus; productKey: ProductKey; periodEnd: string | null };
export type RemoteSubscription = LocalSubscription;
export type Discrepancy = {
  provider: Provider; subscriptionRef: string;
  kind: "missing_local" | "missing_remote" | "status_mismatch" | "product_mismatch" | "period_mismatch";
  local?: string | null; remote?: string | null;
};

const key = (p: Provider, id: string) => `${p}:${id}`;
const DONE: readonly VerifiedStatus[] = ["expired", "refunded", "revoked"];

export function reconcile(local: readonly LocalSubscription[], remote: readonly RemoteSubscription[]): Discrepancy[] {
  const out: Discrepancy[] = [];
  const locals = new Map(local.map((s) => [key(s.provider, s.subscriptionRef), s]));
  const remotes = new Map(remote.map((r) => [key(r.provider, r.subscriptionRef), r]));
  for (const [k, r] of remotes) {
    const l = locals.get(k);
    const base = { provider: r.provider, subscriptionRef: r.subscriptionRef };
    if (!l) { out.push({ ...base, kind: "missing_local", remote: r.status }); continue; }
    if (l.status !== r.status) out.push({ ...base, kind: "status_mismatch", local: l.status, remote: r.status });
    if (l.productKey !== r.productKey) out.push({ ...base, kind: "product_mismatch", local: l.productKey, remote: r.productKey });
    if (l.periodEnd !== r.periodEnd) out.push({ ...base, kind: "period_mismatch", local: l.periodEnd, remote: r.periodEnd });
  }
  for (const [k, l] of locals) {
    if (!remotes.has(k) && !DONE.includes(l.status)) out.push({ provider: l.provider, subscriptionRef: l.subscriptionRef, kind: "missing_remote", local: l.status });
  }
  return out;
}
