import { Card, DataTable, EmptyState, ErrorState, KpiCard, PageHeader, Unavailable } from "../../../../components/ui/primitives";
import { ShareBars } from "../../../../components/ui/charts";
import { LiveRefresh } from "../../../../components/LiveRefresh";
import { requireSession } from "../../../../lib/console/access";
import { formatUsd } from "../../../../../web/shared/pricing-policy";
import { productName } from "../../../../lib/console/pricing";
import { ACTIVE_STATES, listValuePerMonth, PROVIDER_LABELS } from "../../../../lib/console/revenue";
import { loadRevenue } from "../../../../lib/console/revenue-load";
import { formatCount, humanizeAction } from "../../../../lib/format";

export const metadata = { title: "Revenue Analytics" };

export default async function RevenueAnalyticsPage() {
  const data = await loadRevenue(await requireSession());
  if (!data.ok) return (<><PageHeader title="Revenue Analytics" /><ErrorState message="Revenue analytics could not be loaded, or your role does not include them." /></>);
  const { ops, products } = data;
  const total = ops.states.reduce((a, s) => a + s.subscriptions, 0);
  const active = ops.states.filter((s) => ACTIVE_STATES.includes(s.status)).reduce((a, s) => a + s.subscriptions, 0);
  const value = listValuePerMonth(ops, products);
  const by = (key: "status" | "provider") => {
    const m = new Map<string, number>();
    for (const s of ops.states) m.set(s[key], (m.get(s[key]) ?? 0) + s.subscriptions);
    return [...m].map(([k, n]) => ({ label: key === "provider" ? (PROVIDER_LABELS[k] ?? k) : humanizeAction(k), value: n })).sort((a, b) => b.value - a.value);
  };
  const byProduct = new Map<string, number>();
  for (const s of ops.states) if (ACTIVE_STATES.includes(s.status)) byProduct.set(s.product_id, (byProduct.get(s.product_id) ?? 0) + s.subscriptions);
  return (
    <>
      <PageHeader title="Revenue Analytics" subtitle="Built only from provider-verified subscriptions. A figure appears when there is data behind it; otherwise it says so. Nothing is estimated from sign-ups or plan assignments."
        actions={<LiveRefresh />} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Verified subscriptions" value={formatCount(total)} hint="All states, provider-confirmed" />
        <KpiCard label="Active or trialing" value={formatCount(active)} hint={active ? "Paying or in a verified trial" : "None yet"} />
        <KpiCard label="New USD list-price estimate" value={value ? formatUsd(value.monthlyCents) : <span className="text-xl text-text-3">No data</span>}
          hint={value ? `per month, ${value.active} qualifying subscriptions` : "Needs at least one active verified subscription"}
          help="Monthly and yearly active subscriptions at the new USD list price. Excludes legacy weekly subscriptions and does not represent collected funds." />
        <KpiCard label="Cash collected" value={<span className="text-xl text-text-3">Not connected</span>} hint="Providers settle payment; OneLedger does not see payouts"
          help="Apple, Google Play and Irembo pay out to the business. Settlement data is not fed into the console, so collected revenue is not reported." />
      </div>
      {total === 0 ? (
        <Unavailable title="No verified subscriptions yet" reason="Revenue, churn and retention charts need real subscription events. They appear here automatically once a provider is switched on and customers subscribe. See Billing & Payments for the checklist." />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card title="By state"><ShareBars total={total} items={by("status")} /></Card>
          <Card title="By provider"><ShareBars total={total} items={by("provider")} /></Card>
          <Card title="Active by product" padded={false}>
            {byProduct.size === 0 ? <EmptyState message="No active subscriptions." /> : (
              <div className="p-1"><DataTable caption="Active verified subscriptions by product" columns={["Product", "Active"]}>
                {[...byProduct].map(([id, n]) => { const p = products.find((x) => x.id === id); return (
                  <tr key={id}><td className="px-3 py-2.5">{p ? productName(p) : id}</td><td className="px-3 py-2.5 tabular-nums">{n}</td></tr>
                ); })}
              </DataTable></div>
            )}
          </Card>
        </div>
      )}
      <div className="mt-4"><Unavailable title="Churn and retention" reason="Churn needs subscription start and end history over time. Only current verified state is recorded today, so no churn rate is shown rather than a guessed one." /></div>
    </>
  );
}
