// Pure helpers for the Revenue pages. Everything here is derived from the two
// read-only RPCs (console_subscription_operations, console_pricing_catalogue);
// nothing is estimated unless the page says so, and nothing implies money moved.
import { currentVersion, type Product } from "./pricing.ts";

export type Operations = {
  controls: { provider: string; enabled: boolean; reconcile_entitlements: boolean }[] | null;
  states: { provider: string; status: string; product_id: string; subscriptions: number }[];
  events: { provider: string; outcome: string; events: number }[];
};

export type Check = { key: string; label: string; done: boolean; detail: string };

export const PROVIDER_LABELS: Record<string, string> = { apple: "Apple", google: "Google Play", irembo: "Irembo" };
export const ACTIVE_STATES = ["active", "trialing"];

const sum = (rows: { n: number }[]) => rows.reduce((a, r) => a + r.n, 0);

export function readinessChecks(ops: Operations, products: Product[]): Check[] {
  const controls = ops.controls ?? [];
  const priced = products.filter((p) => currentVersion(p)).length;
  const enabled = controls.filter((c) => c.enabled);
  const reconciling = controls.filter((c) => c.enabled && c.reconcile_entitlements);
  const subs = sum(ops.states.map((s) => ({ n: s.subscriptions })));
  const events = sum(ops.events.map((e) => ({ n: e.events })));
  return [
    { key: "catalogue", label: "Price catalogue published", done: products.length > 0 && priced === products.length,
      detail: `${priced} of ${products.length} products have a current price` },
    { key: "provider", label: "A provider is processing", done: enabled.length > 0,
      detail: enabled.length ? enabled.map((c) => PROVIDER_LABELS[c.provider] ?? c.provider).join(", ") : "Apple, Google Play and Irembo are all switched off" },
    { key: "entitlements", label: "Entitlements follow verified payments", done: reconciling.length > 0,
      detail: reconciling.length ? "Enabled for at least one processing provider" : "Reconciliation is off, so a verified payment does not change a plan" },
    { key: "events", label: "Provider events are arriving", done: events > 0, detail: `${events} recorded` },
    { key: "subscriptions", label: "Verified subscriptions exist", done: subs > 0, detail: `${subs} recorded` },
  ];
}

/** Recurring value of ACTIVE verified subscriptions at today's list price, per month. */
export function listValuePerMonth(ops: Operations, products: Product[]): { monthly: number; active: number } | null {
  let monthly = 0;
  let active = 0;
  for (const s of ops.states) {
    if (!ACTIVE_STATES.includes(s.status)) continue;
    const p = products.find((x) => x.id === s.product_id);
    const price = p ? currentVersion(p)?.amount_rwf : undefined;
    if (!p || price === undefined) continue;
    const perMonth = p.billing_interval === "yearly" ? price / 12 : p.billing_interval === "weekly" ? (price * 52) / 12 : price;
    monthly += perMonth * s.subscriptions;
    active += s.subscriptions;
  }
  return active > 0 ? { monthly: Math.round(monthly), active } : null;
}
