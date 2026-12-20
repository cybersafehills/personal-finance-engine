import { PRICING_POLICY, PUBLIC_PLAN_IDS, formatUsd, CREDIT_LABELS, COUNT_LABELS } from "../../../../../web/shared/pricing-policy";
import { Card, DataTable, EmptyState, ErrorState, PageHeader, StatusPill, type Tone } from "../../../../components/ui/primitives";
import { consoleRpc, requireSession } from "../../../../lib/console/access";
import { currentVersion, formatRwf, previousVersion, productName, type PriceState, type Product } from "../../../../lib/console/pricing";
import { formatDate } from "../../../../lib/format";

export const metadata = { title: "Pricing" };

const STATE: Record<PriceState, { label: string; tone: Tone }> = {
  current: { label: "Current", tone: "positive" },
  scheduled: { label: "Scheduled", tone: "info" },
  superseded: { label: "Superseded", tone: "neutral" },
  draft: { label: "Draft", tone: "attention" },
};

const cell = "px-3 py-2.5";

export default async function PricingPage() {
  const session = await requireSession();
  const res = await consoleRpc<Product[]>(session, "console_pricing_catalogue");
  if (!res.ok) return (<><PageHeader title="Pricing" /><ErrorState message={res.reason === "denied" ? "Your role does not include the price catalogue." : "The price catalogue could not be loaded."} /></>);
  const products = res.data;
  const usage = await consoleRpc<{ enforced: boolean; usage: {kind:string; status:string; credits:number; spaces:number}[] }>(session,"console_pricing_usage");
  return (
    <>
      <PageHeader title="Pricing" subtitle="Four-plan USD policy and current provider catalogue history." />
      <Card title="Plan policy" subtitle="Monthly credit allocations and USD list prices. Provider prices must be configured separately." padded={false}>
        <DataTable caption="Current plan policy" columns={["Allowance", ...PUBLIC_PLAN_IDS.map(id => PRICING_POLICY[id].name)]}>
          <tr><td className={cell}>Monthly</td>{PUBLIC_PLAN_IDS.map(id => <td key={id} className={cell}>{formatUsd(PRICING_POLICY[id].monthlyCents)}</td>)}</tr>
          <tr><td className={cell}>Annual</td>{PUBLIC_PLAN_IDS.map(id => <td key={id} className={cell}>{formatUsd(PRICING_POLICY[id].yearlyCents)}</td>)}</tr>
          {(Object.keys(COUNT_LABELS) as (keyof typeof COUNT_LABELS)[]).map(kind => <tr key={kind}><td className={cell}>{COUNT_LABELS[kind]}</td>{PUBLIC_PLAN_IDS.map(id => <td key={id} className={cell}>{PRICING_POLICY[id].counts[kind] ?? "Unlimited"}</td>)}</tr>)}
          {(Object.keys(CREDIT_LABELS) as (keyof typeof CREDIT_LABELS)[]).map(kind => <tr key={kind}><td className={cell}>{CREDIT_LABELS[kind]} / month</td>{PUBLIC_PLAN_IDS.map(id => <td key={id} className={cell}>{PRICING_POLICY[id].credits[kind]}</td>)}</tr>)}
        </DataTable>
      </Card>
      {usage.ok && <Card title="Active credit cycles" subtitle={usage.data.enforced ? "Server enforcement is active." : "Server enforcement is awaiting activation."} padded={false}>
        <DataTable caption="Workspace credit utilization" columns={["Feature", "Status", "Credits", "Spaces"]}>
          {usage.data.usage.map(row => <tr key={`${row.kind}:${row.status}`}><td className={cell}>{CREDIT_LABELS[row.kind as keyof typeof CREDIT_LABELS] ?? row.kind}</td><td className={cell}>{row.status}</td><td className={cell}>{row.credits}</td><td className={cell}>{row.spaces}</td></tr>)}
        </DataTable>
      </Card>}
      {products.length === 0 ? <EmptyState message="No products in the catalogue." /> : (
        <div className="flex flex-col gap-4">
          <Card title="Legacy RWF provider catalogue" padded={false}>
            <div className="p-1"><DataTable caption="Legacy RWF price of each product" columns={["Product", "Price", "Since", "Previous price"]}>
              {products.map((p) => {
                const now = currentVersion(p);
                const before = previousVersion(p);
                return (
                  <tr key={p.id}>
                    <td className={cell}>{productName(p)}</td>
                    <td className={`${cell} font-medium tabular-nums`}>{now ? formatRwf(now.amount_rwf) : "Not on sale"}</td>
                    <td className={cell}>{now ? formatDate(now.effective_from) : "—"}</td>
                    <td className={`${cell} tabular-nums text-text-3`}>{before ? formatRwf(before.amount_rwf) : "—"}</td>
                  </tr>
                );
              })}
            </DataTable></div>
          </Card>
          <Card title="Price history" subtitle="Every recorded version. Dates are Kigali time." padded={false}>
            <div className="p-1"><DataTable caption="Every price version of each product" columns={["Product", "Version", "Price", "Effective from", "Recorded", "Status", "Note"]}>
              {products.flatMap((p) => p.versions.map((v) => (
                <tr key={`${p.id}-${v.version}`}>
                  <td className={cell}>{productName(p)}</td>
                  <td className={`${cell} tabular-nums`}>{v.version}</td>
                  <td className={`${cell} tabular-nums`}>{formatRwf(v.amount_rwf)}</td>
                  <td className={cell}>{formatDate(v.effective_from)}</td>
                  <td className={cell}>{formatDate(v.recorded_at)}</td>
                  <td className={cell}><StatusPill tone={STATE[v.state].tone}>{STATE[v.state].label}</StatusPill></td>
                  <td className={`${cell} text-text-3`}>{v.note ?? "—"}</td>
                </tr>
              )))}
            </DataTable></div>
          </Card>
        </div>
      )}
    </>
  );
}
