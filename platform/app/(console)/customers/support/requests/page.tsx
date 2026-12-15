import Link from "next/link";
import { Flash } from "../../../../../components/ui/Flash";
import { Card, DataTable, EmptyState, ErrorState, KpiCard, PageHeader, Pager, StatusPill, Tabs, buttonCls, ghostButtonCls, inputCls, type Tone } from "../../../../../components/ui/primitives";
import { SubmitButton } from "../../../../../components/ui/SubmitButton";
import { consoleRpc, requireSession } from "../../../../../lib/console/access";
import { withParams } from "../../../../../lib/console/filters";
import { formatDateTime, humanizeAction, timeAgo } from "../../../../../lib/format";

export const metadata = { title: "In-app requests" };

type Row = { id: string; ref: string; subject: string; category: string; priority: string; status: string; created_at: string; updated_at: string; customer_ref: string; assignee_email: string | null; awaiting_staff: boolean };
type Res = { counts: Record<string, number>; rows: Row[] };
const PAGE = 25;
const PRIORITY_TONE: Record<string, Tone> = { low: "neutral", normal: "info", high: "attention", urgent: "danger" };
const STATUS_TONE: Record<string, Tone> = { open: "info", in_progress: "info", waiting: "neutral", escalated: "danger", resolved: "positive", closed: "neutral" };
const CATEGORIES = ["account_access", "security_concern", "transaction_import", "wallet_configuration", "payment_issue", "subscription_billing", "application_malfunction", "feature_assistance", "privacy_data", "other"];
const TABS = [{ key: "active", label: "Active" }, { key: "escalated", label: "Escalated" }, { key: "resolved", label: "Resolved" }, { key: "closed", label: "Closed" }, { key: "all", label: "All" }];

export default async function InAppRequestsPage({ searchParams }: { searchParams: Promise<{ s?: string; before?: string; ok?: string; err?: string; q?: string; priority?: string; category?: string; waiting?: string }> }) {
  const session = await requireSession();
  const sp = await searchParams;
  const tab = TABS.some((t) => t.key === sp.s) ? sp.s! : "active";
  const before = sp.before && !Number.isNaN(Date.parse(sp.before)) ? new Date(sp.before).toISOString() : null;
  const category = CATEGORIES.includes(sp.category ?? "") ? sp.category! : null;
  const priority = ["low", "normal", "high", "urgent"].includes(sp.priority ?? "") ? sp.priority! : null;
  const awaiting = sp.waiting === "1";
  const q = (sp.q ?? "").trim().slice(0, 60);
  const res = await consoleRpc<Res>(session, "console_support_in_app_list", {
    p_status: tab === "all" ? null : tab, p_category: category, p_priority: priority, p_awaiting: awaiting, p_search: q || null, p_limit: PAGE, p_before: before,
  });
  const counts = res.ok ? res.data.counts : {};
  const rows = res.ok ? res.data.rows : [];
  const last = rows.length === PAGE ? rows[rows.length - 1].updated_at : null;
  const filtered = Boolean(category || priority || awaiting || q);
  const keep = { q, priority: priority ?? "", category: category ?? "", waiting: awaiting ? "1" : "" };
  const href = (k: string) => withParams("/customers/support/requests", { s: k, ...keep });
  const active = (counts.open ?? 0) + (counts.in_progress ?? 0) + (counts.waiting ?? 0) + (counts.escalated ?? 0);

  return (
    <>
      <Link href="/customers/support" className="mb-3 inline-flex text-sm text-text-3 hover:text-text">← Customer Support</Link>
      <PageHeader title="In-app requests" subtitle="Requests customers opened from the app or website. Only support staff with this permission can read them. Every read is audited." />
      <Flash ok={sp.ok} err={sp.err} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Active" value={active} href={href("active")} />
        <KpiCard label="Needs a reply" value={rows.filter((r) => r.awaiting_staff).length} hint="in this view" href={withParams("/customers/support/requests", { s: "active", waiting: "1" })} />
        <KpiCard label="Escalated" value={counts.escalated ?? 0} tone={(counts.escalated ?? 0) > 0 ? "danger" : undefined} href={href("escalated")} />
        <KpiCard label="Waiting on customer" value={counts.waiting ?? 0} />
      </div>
      <form action="/customers/support/requests" className="mb-3 flex flex-wrap items-end gap-2" role="search">
        <input type="hidden" name="s" value={tab} />
        <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-xs text-text-2">Search reference or subject
          <input name="q" defaultValue={q} maxLength={60} placeholder="e.g. T-00012" className={inputCls} /></label>
        <label className="flex flex-col gap-1 text-xs text-text-2">Priority
          <select name="priority" defaultValue={priority ?? ""} className={inputCls}><option value="">Any</option>{["urgent", "high", "normal", "low"].map((p) => <option key={p} value={p}>{humanizeAction(p)}</option>)}</select></label>
        <label className="flex flex-col gap-1 text-xs text-text-2">Category
          <select name="category" defaultValue={category ?? ""} className={inputCls}><option value="">Any</option>{CATEGORIES.map((c) => <option key={c} value={c}>{humanizeAction(c)}</option>)}</select></label>
        <label className="flex min-h-9 items-center gap-2 text-xs text-text-2"><input type="checkbox" name="waiting" value="1" defaultChecked={awaiting} /> Needs a reply</label>
        <SubmitButton native className={buttonCls}>Filter</SubmitButton>
        {filtered ? <Link href={withParams("/customers/support/requests", { s: tab })} className={ghostButtonCls}>Clear</Link> : null}
      </form>
      <Tabs label="Request status" active={tab} items={TABS.map((t) => ({ ...t, href: href(t.key) }))} />
      <Card padded={false}>
        {!res.ok ? <div className="p-4"><ErrorState message="Requests could not be loaded. You may not have access." /></div> : rows.length === 0 ? <EmptyState message={filtered ? "No request matches these filters." : "No requests here."} /> : (
          <div className="p-1">
            <DataTable caption="In-app support requests" columns={["Request", "Subject", "Category", "Priority", "Status", "Assigned", "Updated"]}>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2.5 font-mono text-xs text-text-2">{r.ref}</td>
                  <td className="px-3 py-2.5"><Link href={`/customers/support/requests/${r.id}`} className="font-medium text-accent hover:underline">{r.subject}</Link>
                    {r.awaiting_staff ? <span className="ml-2"><StatusPill tone="attention">needs reply</StatusPill></span> : null}
                    <span className="ml-2 font-mono text-[11px] text-text-3">cust {r.customer_ref}</span></td>
                  <td className="px-3 py-2.5 text-text-2">{humanizeAction(r.category)}</td>
                  <td className="px-3 py-2.5"><StatusPill tone={PRIORITY_TONE[r.priority]}>{r.priority}</StatusPill></td>
                  <td className="px-3 py-2.5"><StatusPill tone={STATUS_TONE[r.status]}>{r.status.replace("_", " ")}</StatusPill></td>
                  <td className="px-3 py-2.5 text-xs text-text-3">{r.assignee_email ?? "Unassigned"}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-text-2" title={formatDateTime(r.updated_at)}>{timeAgo(r.updated_at)}</td>
                </tr>
              ))}
            </DataTable>
            <div className="px-3 pb-3"><Pager nextHref={last ? `${href(tab)}&before=${encodeURIComponent(last)}` : null} prevHref={before ? href(tab) : null} summary={`${rows.length} shown`} /></div>
          </div>
        )}
      </Card>
    </>
  );
}
