import Link from "next/link";
import { Flash } from "../../../../components/ui/Flash";
import { ghostButtonCls, Card, DataTable, EmptyState, ErrorState, KpiCard, PageHeader, Pager, StatusPill, Tabs, buttonCls, inputCls, type Tone } from "../../../../components/ui/primitives";
import { consoleRpc, requireSession } from "../../../../lib/console/access";
import { filterTickets, parseTicketFilter, quietDays, ticketFiltered } from "../../../../lib/console/support";
import { withParams } from "../../../../lib/console/filters";
import { formatDateTime, humanizeAction, timeAgo } from "../../../../lib/format";
import { createTicket, setChannel } from "./actions";
import { can } from "../../../../lib/console/permissions";
import { SubmitButton } from "../../../../components/ui/SubmitButton";

export const metadata = { title: "Customer Support" };

type Summary = { controls: Record<string, boolean>; awaiting_staff: number; oldest_awaiting_since: string | null };
type Row = { source?: string; awaiting_staff?: boolean; id: string; ref: string; subject: string; category: string; priority: string; status: string; created_at: string; updated_at: string; customer_ref: string | null; assignee_email: string | null };
type Res = { counts: Record<string, number>; rows: Row[] };
const PAGE = 25;
const PRIORITY_TONE: Record<string, Tone> = { low: "neutral", normal: "info", high: "attention", urgent: "danger" };
const STATUS_TONE: Record<string, Tone> = { open: "info", in_progress: "info", waiting: "neutral", escalated: "danger", resolved: "positive", closed: "neutral" };
const CATEGORIES = ["account_access", "subscription_billing", "payment_issue", "transaction_import", "wallet_configuration", "application_malfunction", "security_concern", "feature_assistance"];
const TABS = [{ key: "active", label: "Active" }, { key: "escalated", label: "Escalated" }, { key: "resolved", label: "Resolved" }, { key: "closed", label: "Closed" }, { key: "all", label: "All" }];

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ s?: string; before?: string; ok?: string; err?: string; q?: string; priority?: string; category?: string; who?: string; chan?: string; customer?: string }> }) {
  const session = await requireSession();
  const sp = await searchParams;
  const tab = TABS.some((t) => t.key === sp.s) ? sp.s! : "active";
  const before = sp.before && !Number.isNaN(Date.parse(sp.before)) ? new Date(sp.before).toISOString() : null;
  const filter = parseTicketFilter(sp);
  const filtered = ticketFiltered(filter);
  const prefill = /^[0-9a-f-]{36}$/i.test(sp.customer ?? "") ? sp.customer! : "";
  const res = await consoleRpc<Res>(session, "console_support_list", { p_status: tab === "all" ? null : tab, p_limit: filtered ? 100 : PAGE, p_before: before });
  const summaryRes = await consoleRpc<Summary>(session, "console_support_whatsapp_summary");
  const wa = summaryRes.ok ? summaryRes.data : null;
  const waOn = wa ? Object.entries(wa.controls).some(([k, v]) => k.startsWith("whatsapp_") && v) : false;
  const canChannels = can(session.access, "manage_support_channels");
  const counts = res.ok ? res.data.counts : {};
  const active = (counts.open ?? 0) + (counts.in_progress ?? 0) + (counts.waiting ?? 0) + (counts.escalated ?? 0);
  const loaded = res.ok ? res.data.rows : [];
  const rows = filterTickets(loaded, filter, session.email);
  const last = !filtered && loaded.length === PAGE ? loaded[loaded.length - 1].updated_at : null;
  const href = (k: string) => `/customers/support?s=${k}`;
  const unassigned = loaded.filter((r) => !r.assignee_email && ["open", "in_progress", "waiting", "escalated"].includes(r.status)).length;

  return (
    <>
      <PageHeader title="Customer Support" subtitle="Tickets logged by staff, plus WhatsApp conversations once that channel is switched on. Notes are visible to support staff only." />
      <Flash ok={sp.ok} err={sp.err} />
      {can(session.access, "handle_in_app_support") ? (
        <Link href="/customers/support/requests" className={`${ghostButtonCls} mb-4`}>Open the in-app requests queue</Link>
      ) : null}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Active tickets" value={active} href={href("active")} />
        <KpiCard label="Escalated" value={counts.escalated ?? 0} tone={(counts.escalated ?? 0) > 0 ? "danger" : undefined} href={href("escalated")} />
        {waOn || (wa?.awaiting_staff ?? 0) > 0
          ? <KpiCard label="WhatsApp awaiting reply" value={wa?.awaiting_staff ?? 0} tone={(wa?.awaiting_staff ?? 0) > 0 ? "attention" : undefined}
              hint={wa?.oldest_awaiting_since ? `oldest ${timeAgo(wa.oldest_awaiting_since)}` : "Nothing waiting"} href="/customers/support?chan=needs_reply" />
          : <KpiCard label="Waiting on customer" value={counts.waiting ?? 0} hint={unassigned ? `${unassigned} unassigned in this view` : undefined} />}
        <KpiCard label="Resolved" value={counts.resolved ?? 0} href={href("resolved")} />
      </div>

      {wa ? (
        <Card title="WhatsApp channel" subtitle="Switched off until it is configured. Nothing is received or sent while these are off." className="mb-4" padded={false}>
          <ul className="divide-y divide-border">
            {([["whatsapp_inbound", "Receive messages and create tickets"], ["whatsapp_outbound", "Send staff replies"], ["whatsapp_autoreply", "Send a one-time acknowledgement"]] as const).map(([key, label]) => (
              <li key={key} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span>{label}</span>
                <span className="flex items-center gap-3">
                  <StatusPill tone={wa.controls[key] ? "positive" : "neutral"}>{wa.controls[key] ? "On" : "Off"}</StatusPill>
                  {canChannels ? (
                    <form action={setChannel}><input type="hidden" name="key" value={key} /><input type="hidden" name="enabled" value={String(!wa.controls[key])} />
                      <SubmitButton className={ghostButtonCls}>{wa.controls[key] ? "Turn off" : "Turn on"}</SubmitButton></form>
                  ) : <span className="text-xs text-text-3">Owner or admin</span>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {wa && can(session.access, "manage_support_channels") ? (
        <Card title="In-app support release switches" subtitle="All ship off. Only a platform owner can change them; every change is audited. Replies and notifications need the first switch." className="mb-4" padded={false}>
          <ul className="divide-y divide-border">
            {([["in_app_support", "Customer intake, replies, reopens and staff replies (the release gate)"], ["support_push", "Phone push for support updates (leave off until verified on a real device)"], ["retention_purge", "Scheduled deletion of old resolved requests (leave off until approved)"]] as const).map(([key, label]) => (
              <li key={key} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span>{label}</span>
                <span className="flex items-center gap-3">
                  <StatusPill tone={wa.controls[key] ? "positive" : "neutral"}>{wa.controls[key] ? "On" : "Off"}</StatusPill>
                  <form action={setChannel}><input type="hidden" name="key" value={key} /><input type="hidden" name="enabled" value={String(!wa.controls[key])} />
                    <SubmitButton className={ghostButtonCls}>{wa.controls[key] ? "Turn off" : "Turn on"}</SubmitButton></form>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <details className="group mb-4 rounded-card border border-border bg-surface shadow-card" open={Boolean(sp.err || prefill)}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
          <span><span className="block text-sm font-semibold tracking-tight">Log a ticket</span><span className="block text-xs text-text-3">Record an issue reported to you by phone, email or in person.</span></span>
          <span className="text-xs font-medium text-accent group-open:hidden">New ticket</span>
        </summary>
        <div className="border-t border-border p-4">
        <form action={createTicket} className="grid grid-cols-1 gap-3 md:grid-cols-6">
          <label className="text-sm md:col-span-3"><span className="mb-1 block text-text-2">Subject</span>
            <input name="subject" required minLength={3} maxLength={160} className={`${inputCls} w-full`} placeholder="Short summary of the problem" /></label>
          <label className="text-sm md:col-span-2"><span className="mb-1 block text-text-2">Category</span>
            <select name="category" required className={`${inputCls} w-full`}>{CATEGORIES.map((c) => <option key={c} value={c}>{humanizeAction(c)}</option>)}</select></label>
          <label className="text-sm"><span className="mb-1 block text-text-2">Priority</span>
            <select name="priority" defaultValue="normal" className={`${inputCls} w-full`}>{["low", "normal", "high", "urgent"].map((p) => <option key={p} value={p}>{humanizeAction(p)}</option>)}</select></label>
          <label className="text-sm md:col-span-6"><span className="mb-1 block text-text-2">Details (optional, visible to support staff only)</span>
            <textarea name="body" maxLength={2000} rows={2} className={`${inputCls} h-auto w-full py-2`} placeholder="What was reported? Do not paste passwords, PINs or full card or account numbers." /></label>
          <label className="text-sm md:col-span-4"><span className="mb-1 block text-text-2">Customer ID (optional full UUID, from the Users page)</span>
            <input name="customer_id" pattern="[0-9a-fA-F-]{36}" className={`${inputCls} w-full font-mono text-xs`} placeholder="Leave blank if not tied to a customer" defaultValue={prefill} /></label>
          <div className="flex items-end md:col-span-2"><SubmitButton className={`${buttonCls} w-full`}>Log ticket</SubmitButton></div>
        </form>
        </div>
      </details>

      <form action="/customers/support" className="mb-3 flex flex-wrap items-end gap-2" role="search">
        <input type="hidden" name="s" value={tab} />
        <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-xs text-text-2">Search ticket, subject or customer
          <input name="q" defaultValue={filter.q} placeholder="e.g. T-00012 or sign in" className={inputCls} /></label>
        <label className="flex flex-col gap-1 text-xs text-text-2">Priority
          <select name="priority" defaultValue={filter.priority} className={inputCls}><option value="">Any</option>{["urgent", "high", "normal", "low"].map((p) => <option key={p} value={p}>{humanizeAction(p)}</option>)}</select></label>
        <label className="flex flex-col gap-1 text-xs text-text-2">Category
          <select name="category" defaultValue={filter.category} className={inputCls}><option value="">Any</option>{CATEGORIES.map((c) => <option key={c} value={c}>{humanizeAction(c)}</option>)}</select></label>
        <label className="flex flex-col gap-1 text-xs text-text-2">Channel
          <select name="chan" defaultValue={filter.chan} className={inputCls}><option value="">All</option><option value="whatsapp">WhatsApp</option><option value="needs_reply">Needs reply</option></select></label>
        <label className="flex flex-col gap-1 text-xs text-text-2">Assigned
          <select name="who" defaultValue={filter.who} className={inputCls}><option value="">Anyone</option><option value="me">Me</option><option value="unassigned">Unassigned</option></select></label>
        <SubmitButton native className={buttonCls}>Filter</SubmitButton>
        {filtered ? <Link href={href(tab)} className={ghostButtonCls}>Clear</Link> : null}
      </form>
      {filtered ? <p className="mb-3 text-xs text-text-2" role="status">Showing {rows.length} of the {loaded.length} most recently updated tickets in this tab. Filters narrow that window, not every ticket.</p> : null}
      <Tabs label="Ticket status" active={tab} items={TABS.map((t) => ({ ...t, href: withParams("/customers/support", { s: t.key, q: filter.q, priority: filter.priority, category: filter.category, who: filter.who, chan: filter.chan }) }))} />
      <Card padded={false}>
        {!res.ok ? <div className="p-4"><ErrorState message="Tickets could not be loaded." /></div> : rows.length === 0 ? <EmptyState message={filtered ? "No loaded ticket matches these filters." : "No tickets here."} hint={filtered ? undefined : "Log a ticket above when a customer reports a problem."} /> : (
          <div className="p-1">
            <DataTable caption="Support tickets" columns={["Ticket", "Subject", "Channel", "Category", "Priority", "Status", "Assigned", "Updated"]}>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2.5 font-mono text-xs text-text-2">{r.ref}</td>
                  <td className="px-3 py-2.5"><Link href={`/customers/support/${r.id}`} className="font-medium text-accent hover:underline">{r.subject}</Link>{r.customer_ref ? <span className="ml-2 font-mono text-[11px] text-text-3">cust {r.customer_ref}</span> : null}</td>
                  <td className="px-3 py-2.5">{r.source === "whatsapp" ? <StatusPill tone={r.awaiting_staff ? "attention" : "info"}>{r.awaiting_staff ? "WhatsApp · reply" : "WhatsApp"}</StatusPill> : <span className="text-xs text-text-3">Staff</span>}</td>
                  <td className="px-3 py-2.5 text-text-2">{humanizeAction(r.category)}</td>
                  <td className="px-3 py-2.5"><StatusPill tone={PRIORITY_TONE[r.priority]}>{r.priority}</StatusPill></td>
                  <td className="px-3 py-2.5"><StatusPill tone={STATUS_TONE[r.status]}>{r.status.replace("_", " ")}</StatusPill></td>
                  <td className="px-3 py-2.5 text-xs text-text-3">{r.assignee_email ?? "Unassigned"}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-text-2" title={formatDateTime(r.updated_at)}>{timeAgo(r.updated_at)}{quietDays(r) ? <span className="ml-2"><StatusPill tone={quietDays(r)! >= 3 ? "attention" : "neutral"}>quiet {quietDays(r)} d</StatusPill></span> : null}</td>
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
