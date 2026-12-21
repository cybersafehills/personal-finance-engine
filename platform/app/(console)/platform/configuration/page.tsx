import Link from "next/link";
import { Card, DataTable, ErrorState, KpiCard, PageHeader, StatusPill } from "../../../../components/ui/primitives";
import { LiveRefresh } from "../../../../components/LiveRefresh";
import { consoleRpc, requireSession } from "../../../../lib/console/access";
import { limitMatrix, type Controls } from "../../../../lib/console/controls";
import { formatCount, formatDateTime, PLAN_LABELS } from "../../../../lib/format";

export const metadata = { title: "Configuration" };

const cell = "px-3 py-2.5 tabular-nums";
const limit = (n: number | null) => (n === null ? <span className="text-text-3">Not decided</span> : n);

export default async function ConfigurationPage() {
  const res = await consoleRpc<Controls>(await requireSession(), "console_platform_controls");
  if (!res.ok) return (<><PageHeader title="Configuration" /><ErrorState message={res.reason === "denied" ? "Your role does not include configuration." : "Configuration could not be loaded."} /></>);
  const c = res.data;
  const rows = limitMatrix(c);
  const cap = c.notification_controls.find((n) => n.key === "engagement_weekly_cap");
  return (
    <>
      <PageHeader title="Configuration" subtitle="Settings that shape what customers can do. Read-only: changing a limit or a price is a reviewed release, not a console edit, so it cannot be changed by one click."
        actions={<LiveRefresh />} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Plan enforcement" value={<StatusPill tone={c.plan_enforcement ? "positive" : "neutral"}>{c.plan_enforcement ? "On" : "Off"}</StatusPill>} hint={c.plan_enforcement ? "Limits are refused at creation" : "Limits are recorded, not enforced"} />
        <KpiCard label="Limit rules" value={c.plan_limit_rules.length} hint="Plan × wallets / budgets / goals" />
        <KpiCard label="Workspaces" value={formatCount(c.plan_assignments.reduce((a, p) => a + p.workspaces, 0))} hint="Across all plans" />
        <KpiCard label="Weekly notification cap" value={cap ? cap.limit ?? "—" : "—"} hint="Per customer, optional messages" href="/platform/notifications" />
      </div>
      <Card title="Plan limits" subtitle="Maximum active wallets, budgets and savings goals per plan" padded={false}>
        <div className="p-1"><DataTable caption="Plan limit rules" columns={["Plan", "Workspaces", "Wallets", "Budgets", "Goals"]}>
          {rows.map((r) => (
            <tr key={r.plan}>
              <td className="px-3 py-2.5 font-medium">{PLAN_LABELS[r.plan] ?? r.plan}</td>
              <td className={cell}>{formatCount(r.workspaces)}</td><td className={cell}>{limit(r.wallets)}</td><td className={cell}>{limit(r.budgets)}</td><td className={cell}>{limit(r.goals)}</td>
            </tr>
          ))}
        </DataTable></div>
        <p className="px-4 pb-3 text-xs text-text-3">“Not decided” means no rule exists. It does not mean unlimited. Enforcement stays off until every plan has the rules the owner has decided on.</p>
      </Card>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Where other settings live">
          <ul className="space-y-2 text-sm">
            <li><Link href="/revenue/pricing" className="font-medium text-accent hover:underline">Subscription prices</Link> <span className="text-text-3">· append-only history</span></li>
            <li><Link href="/platform/features" className="font-medium text-accent hover:underline">Feature switches</Link> <span className="text-text-3">· what is on, and who can change it</span></li>
            <li><Link href="/security/access" className="font-medium text-accent hover:underline">Staff roles and permissions</Link></li>
          </ul>
        </Card>
        <Card title="Snapshot"><p className="text-sm text-text-2">Read {formatDateTime(c.generated_at)} (Kigali). Opening this page is recorded in the audit log.</p></Card>
      </div>
    </>
  );
}
