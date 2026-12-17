import { Card, DataTable, EmptyState, ErrorState, PageHeader } from "../../../../components/ui/primitives";
import { consoleRpc, requireSession } from "../../../../lib/console/access";
type Operations = { controls: { provider: string; enabled: boolean; reconcile_entitlements: boolean }[]; states: { provider: string; status: string; product_id: string; subscriptions: number }[]; events: { provider: string; outcome: string; events: number }[] };
export default async function Subscriptions() {
  const result = await consoleRpc<Operations>(await requireSession(), "console_subscription_operations");
  if (!result.ok) return <ErrorState message="Subscription operations are unavailable or your role does not permit this view." />;
  const data = result.data;
  return <>
    <PageHeader title="Subscription operations" subtitle="Verified provider states only. No checkout, manual entitlement override, or payment processing is available here." />
    <Card title="Provider readiness" padded={false}><DataTable caption="Provider controls, read only" columns={["Provider", "Processing", "Entitlement reconciliation"]}>{data.controls.map(c => <tr key={c.provider}><td className="p-3">{c.provider}</td><td className="p-3">{c.enabled ? "Enabled" : "Disabled"}</td><td className="p-3">{c.reconcile_entitlements ? "Enabled" : "Disabled"}</td></tr>)}</DataTable></Card>
    {data.states.length ? <Card title="Verified subscription states" padded={false}><DataTable caption="Provider-confirmed state counts" columns={["Provider", "Product", "State", "Subscriptions"]}>{data.states.map(s => <tr key={`${s.provider}-${s.product_id}-${s.status}`}><td className="p-3">{s.provider}</td><td className="p-3">{s.product_id}</td><td className="p-3">{s.status}</td><td className="p-3">{s.subscriptions}</td></tr>)}</DataTable></Card> : <EmptyState message="No verified subscriptions. Provider integration remains disabled." />}
    <Card title="Reconciliation"><p>{data.events.reduce((n,e) => n+e.events,0)} recorded provider events. This count is not collected revenue. Event ordering uses provider timestamps; equal or older snapshots do not replace newer state.</p></Card>
  </>;
}
