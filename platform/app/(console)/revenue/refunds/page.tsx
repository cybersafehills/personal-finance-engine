import { Card, DataTable, EmptyState, ErrorState, KpiCard, PageHeader, Unavailable } from "../../../../components/ui/primitives";
import { LiveRefresh } from "../../../../components/LiveRefresh";
import { requireSession } from "../../../../lib/console/access";
import { PROVIDER_LABELS } from "../../../../lib/console/revenue";
import { loadRevenue } from "../../../../lib/console/revenue-load";
import { formatCount, humanizeAction } from "../../../../lib/format";

export const metadata = { title: "Refunds & Reconciliation" };

export default async function RefundsPage() {
  const data = await loadRevenue(await requireSession());
  if (!data.ok) return (<><PageHeader title="Refunds & Reconciliation" /><ErrorState message="Reconciliation could not be loaded, or your role does not include it." /></>);
  const events = data.ops.events;
  const total = events.reduce((a, e) => a + e.events, 0);
  const stale = events.filter((e) => e.outcome === "stale").reduce((a, e) => a + e.events, 0);
  return (
    <>
      <PageHeader title="Refunds & Reconciliation" subtitle="How provider notifications were applied. Refunds are issued by the provider (Apple, Google Play, Irembo); the console records none and can issue none."
        actions={<LiveRefresh />} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <KpiCard label="Provider events" value={formatCount(total)} hint="Each event is applied once" />
        <KpiCard label="Applied" value={formatCount(total - stale)} hint="Changed a subscription's state" />
        <KpiCard label="Ignored as stale" value={formatCount(stale)} tone={stale > 0 ? "attention" : undefined} hint="Older than the state already held" help="A notification that arrives late, or out of order, never overwrites newer verified state." />
      </div>
      <Card title="Events by provider and outcome" padded={false}>
        {events.length === 0 ? <EmptyState message="No provider events yet." hint="Events appear when a provider is switched on and starts sending notifications." /> : (
          <div className="p-1"><DataTable caption="Provider events by outcome" columns={["Provider", "Outcome", "Events"]}>
            {events.map((e) => (<tr key={`${e.provider}-${e.outcome}`}><td className="px-3 py-2.5">{PROVIDER_LABELS[e.provider] ?? e.provider}</td><td className="px-3 py-2.5">{humanizeAction(e.outcome)}</td><td className="px-3 py-2.5 tabular-nums">{e.events}</td></tr>))}
          </DataTable></div>
        )}
      </Card>
      <div className="mt-4"><Unavailable title="Refund requests and payout matching" reason="No refund or payout data is fed into the console, and refunds are not issued from here. When a provider reports a refund or revocation it will appear as a state change above." /></div>
    </>
  );
}
