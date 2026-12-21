import { PRICING_POLICY, PUBLIC_PLAN_IDS, formatUsd } from "../../../../../web/shared/pricing-policy";
import Link from "next/link";
import { Card, DataTable, ErrorState, KpiCard, PageHeader, StatusPill } from "../../../../components/ui/primitives";
import { LiveRefresh } from "../../../../components/LiveRefresh";
import { requireSession } from "../../../../lib/console/access";
import { currentVersion } from "../../../../lib/console/pricing";
import { PROVIDER_LABELS, readinessChecks } from "../../../../lib/console/revenue";
import { loadRevenue } from "../../../../lib/console/revenue-load";

export const metadata = { title: "Billing & Payments" };

export default async function BillingPage() {
  const data = await loadRevenue(await requireSession());
  if (!data.ok) return (<><PageHeader title="Billing & Payments" /><ErrorState message="Billing readiness could not be loaded, or your role does not include it." /></>);
  const checks = readinessChecks(data.ops, data.products);
  const done = checks.filter((c) => c.done).length;
  const live = done === checks.length;
  return (
    <>
      <PageHeader title="Billing & Payments" subtitle="Go-live readiness for subscription billing. OneLedger collects no payments itself: Apple, Google Play and Irembo take payment and report back. Nothing here moves money."
        actions={<LiveRefresh />} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Readiness" value={`${done} / ${checks.length}`} tone={live ? undefined : "attention"} hint={live ? "All checks pass" : "Billing is not live"} />
        <KpiCard label="Providers processing" value={(data.ops.controls ?? []).filter((c) => c.enabled).length} hint={`of ${(data.ops.controls ?? []).length} configured`} />
        <KpiCard label="Legacy provider prices" value={data.products.filter((p) => currentVersion(p)).length} hint={`of ${data.products.length}`} href="/revenue/pricing" />
        <KpiCard label="Verified subscriptions" value={data.ops.states.reduce((a, s) => a + s.subscriptions, 0)} href="/revenue/subscriptions" hint="Provider-confirmed only" />
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card title="Go-live checklist" subtitle="Each item is read from the database, not entered by hand" padded={false}>
          <ul className="divide-y divide-border">
            {checks.map((c) => (
              <li key={c.key} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="min-w-0"><span className="block font-medium">{c.label}</span><span className="block text-xs text-text-3">{c.detail}</span></span>
                <StatusPill tone={c.done ? "positive" : "attention"}>{c.done ? "Done" : "Pending"}</StatusPill>
              </li>
            ))}
          </ul>
        </Card>
        <div className="flex flex-col gap-4">
          <Card title="Providers" padded={false}>
            <div className="p-1"><DataTable caption="Provider processing and entitlement reconciliation" columns={["Provider", "Processing", "Entitlements"]}>
              {(data.ops.controls ?? []).map((c) => (
                <tr key={c.provider}>
                  <td className="px-3 py-2.5">{PROVIDER_LABELS[c.provider] ?? c.provider}</td>
                  <td className="px-3 py-2.5"><StatusPill tone={c.enabled ? "positive" : "neutral"}>{c.enabled ? "On" : "Off"}</StatusPill></td>
                  <td className="px-3 py-2.5"><StatusPill tone={c.reconcile_entitlements ? "positive" : "neutral"}>{c.reconcile_entitlements ? "On" : "Off"}</StatusPill></td>
                </tr>
              ))}
            </DataTable></div>
            <p className="px-4 pb-3 text-xs text-text-3">Switching a provider on is a release action done outside the console, by design.</p>
          </Card>
          <Card title="Price catalogue" subtitle="New USD list prices" padded={false}>
            <div className="p-1"><DataTable caption="New USD list prices" columns={["Plan", "Monthly", "Yearly"]}>
              {PUBLIC_PLAN_IDS.map(id => <tr key={id}><td className="px-3 py-2.5">{PRICING_POLICY[id].name}</td><td className="px-3 py-2.5 tabular-nums">{formatUsd(PRICING_POLICY[id].monthlyCents)}</td><td className="px-3 py-2.5 tabular-nums">{formatUsd(PRICING_POLICY[id].yearlyCents)}</td></tr>)}
            </DataTable></div>
            <p className="px-4 pb-3 text-xs"><Link href="/revenue/pricing" className="font-medium text-accent hover:underline">Full price history</Link></p>
          </Card>
        </div>
      </div>
    </>
  );
}
