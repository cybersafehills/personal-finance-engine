import { ColumnChart } from "../../../../components/ui/charts";
import { Flash } from "../../../../components/ui/Flash";
import { Card, DataTable, EmptyState, ErrorState, KpiCard, PageHeader, Pager, buttonCls, ghostButtonCls, inputCls } from "../../../../components/ui/primitives";
import { consoleRpc, requireSession } from "../../../../lib/console/access";
import { can } from "../../../../lib/console/permissions";
import { describeDelta, formatCount, formatDateTime } from "../../../../lib/format";
import { daysToLaunch, HEARD_FROM, LAUNCH_AT, MAIN_GOAL, PHONE } from "../../../../lib/waitlist";
import { removeSignup } from "./actions";
import { SubmitButton } from "../../../../components/ui/SubmitButton";

export const metadata = { title: "Waitlist" };

type Count = { key: string; count: number; last_7?: number };
type Overview = {
  total: number; today: number; last_7: number; previous_7: number; before_window: number;
  daily: { day: string; count: number }[];
  heard_from: Count[]; main_goal: Count[]; phone: Count[]; campaigns: Count[];
};
type Row = { id: string; email: string; heard_from: string; main_goal: string; phone: string; campaign: string | null; created_at: string };
const PAGE = 25;

function Breakdown({ items, labels, total, empty }: { items: Count[]; labels?: Record<string, string>; total: number; empty: string }) {
  if (items.length === 0) return <EmptyState message={empty} />;
  return (
    <ul className="space-y-3">
      {items.map((i) => {
        const pct = total ? Math.round((i.count / total) * 100) : 0;
        return (
          <li key={i.key}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium">{labels?.[i.key] ?? i.key}</span>
              <span className="tabular-nums text-text-2">
                {formatCount(i.count)} <span className="text-text-3">· {pct}%{i.last_7 !== undefined ? ` · ${formatCount(i.last_7)} in 7 days` : ""}</span>
              </span>
            </div>
            <div aria-hidden className="mt-1 h-2 overflow-hidden rounded-full bg-surface-muted ring-1 ring-inset ring-border">
              <div className="h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${pct}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export default async function WaitlistPage({ searchParams }: { searchParams: Promise<{ from?: string; q?: string; bc?: string; bid?: string; ok?: string; err?: string }> }) {
  const session = await requireSession();
  const sp = await searchParams;
  const from = sp.from && sp.from in HEARD_FROM ? sp.from : "";
  const q = (sp.q ?? "").trim().slice(0, 100);
  const bc = sp.bc && !Number.isNaN(Date.parse(sp.bc)) ? sp.bc : null;
  const bid = sp.bid && /^[0-9a-f-]{36}$/i.test(sp.bid) ? sp.bid : null;
  const manage = can(session.access, "manage_waitlist");

  const [overview, list] = await Promise.all([
    consoleRpc<Overview>(session, "console_waitlist_overview", { p_days: 30 }),
    // The raw timestamp goes back unchanged: rounding to milliseconds would
    // repeat or skip rows at a page edge.
    consoleRpc<Row[]>(session, "console_waitlist_list", { p_heard_from: from || null, p_search: q || null, p_limit: PAGE, p_before_created: bc && bid ? bc : null, p_before_id: bc && bid ? bid : null }),
  ]);

  if (!overview.ok) {
    return (<><PageHeader title="Waitlist" /><ErrorState message="The waitlist could not be loaded. Check that your role includes waitlist access." /></>);
  }
  const o = overview.data;
  const rows = list.ok ? list.data : [];
  const filters = { ...(from ? { from } : {}), ...(q ? { q } : {}) };
  const href = (params: Record<string, string>) => {
    const s = new URLSearchParams(params).toString();
    return `/customers/waitlist${s ? `?${s}` : ""}`;
  };
  const last = rows.length === PAGE ? rows[rows.length - 1] : null;
  const running = o.daily.reduce<{ label: string; value: number }[]>(
    (acc, d) => [...acc, { label: d.day, value: (acc.at(-1)?.value ?? o.before_window) + d.count }],
    [],
  );
  const top = o.heard_from[0];
  const days = daysToLaunch();

  return (
    <>
      <PageHeader
        title="Waitlist"
        subtitle="People who asked to hear about the launch. Their email addresses are shown here for that purpose only; views, exports and removals are audited."
        actions={manage && o.total > 0 ? (
          <form action="/customers/waitlist/export" method="post"><SubmitButton className={buttonCls} type="submit">Export CSV</SubmitButton></form>
        ) : null}
      />
      <Flash ok={sp.ok} err={sp.err} />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="On the list" value={formatCount(o.total)} hint={`${formatCount(o.today)} today`} spark={running.map((p) => p.value)} />
        <KpiCard label="Joined in 7 days" value={formatCount(o.last_7)} delta={describeDelta(o.last_7, o.previous_7)} hint="vs the 7 days before" />
        <KpiCard label="Top channel" value={top ? HEARD_FROM[top.key] ?? top.key : "—"} hint={top ? `${Math.round((top.count / o.total) * 100)}% of sign-ups` : "No sign-ups yet"} />
        <KpiCard label="Days to launch" value={days} hint={formatDateTime(LAUNCH_AT)} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="New sign-ups per day" subtitle="Last 30 days, Kigali time">
          <ColumnChart points={o.daily.map((d) => ({ label: d.day, value: d.count }))} summary={`New waitlist sign-ups per day over 30 days; ${o.last_7} in the last 7.`} />
        </Card>
        <Card title="Total on the list" subtitle="Running total, last 30 days">
          <ColumnChart points={running} summary={`Total waitlist size over 30 days, now ${o.total}.`} />
        </Card>
        <Card title="Where they heard about us" subtitle="Their own answer">
          <Breakdown items={o.heard_from} labels={HEARD_FROM} total={o.total} empty="No sign-ups yet." />
        </Card>
        <Card title="What they would try first">
          <Breakdown items={o.main_goal} labels={MAIN_GOAL} total={o.total} empty="No sign-ups yet." />
        </Card>
        <Card title="Phone">
          <Breakdown items={o.phone} labels={PHONE} total={o.total} empty="No sign-ups yet." />
        </Card>
        <Card title="Link tags" subtitle="From ?src= on shared links">
          <Breakdown items={o.campaigns} total={o.total} empty="No tagged links used yet. Share …/waitlist?src=instagram to see them here." />
        </Card>
      </div>

      <Card className="mt-4" title="Sign-ups" subtitle="Newest first">
        <form method="get" className="mb-3 flex flex-wrap gap-2">
          <input className={inputCls} type="search" name="q" defaultValue={q} placeholder="Search email" aria-label="Search email" />
          <select className={inputCls} name="from" defaultValue={from} aria-label="Where they heard about us">
            <option value="">All channels</option>
            {Object.entries(HEARD_FROM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <SubmitButton native className={ghostButtonCls} type="submit">Filter</SubmitButton>
        </form>
        {!list.ok ? <ErrorState message="Sign-ups could not be loaded." /> : rows.length === 0 ? (
          <EmptyState message={from || q ? "No sign-ups match." : "No sign-ups yet."} />
        ) : (
          <>
            <DataTable caption="Waitlist sign-ups, newest first" columns={["Email", "Joined", "Heard from", "Wants first", "Phone", "Tag", ...(manage ? ["Remove"] : [])]}>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2.5 font-medium">{r.email}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-text-2">{formatDateTime(r.created_at)}</td>
                  <td className="px-3 py-2.5 text-text-2">{HEARD_FROM[r.heard_from] ?? r.heard_from}</td>
                  <td className="px-3 py-2.5 text-text-2">{MAIN_GOAL[r.main_goal] ?? r.main_goal}</td>
                  <td className="px-3 py-2.5 text-text-2">{PHONE[r.phone] ?? r.phone}</td>
                  <td className="px-3 py-2.5 text-text-3">{r.campaign ?? "—"}</td>
                  {manage ? (
                    <td className="px-3 py-2.5">
                      <details>
                        <summary className="cursor-pointer text-xs text-text-3">Remove</summary>
                        <form action={removeSignup} className="mt-1">
                          <input type="hidden" name="id" value={r.id} />
                          <SubmitButton className={ghostButtonCls} type="submit">Delete for good</SubmitButton>
                        </form>
                      </details>
                    </td>
                  ) : null}
                </tr>
              ))}
            </DataTable>
            <Pager
              prevHref={bc ? href(filters) : null}
              nextHref={last ? href({ ...filters, bc: last.created_at, bid: last.id }) : null}
              summary={`${rows.length} shown`}
            />
          </>
        )}
      </Card>
    </>
  );
}
