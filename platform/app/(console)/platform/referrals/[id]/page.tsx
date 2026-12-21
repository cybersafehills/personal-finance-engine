import Link from "next/link";
import { notFound } from "next/navigation";
import { consoleRpc, requireSession } from "../../../../../lib/console/access";
import { can } from "../../../../../lib/console/permissions";
import { STATES, STATUSES, isStatus, offerTitle, planName, qualifyText, rewardLine, toValues, type CampaignDetail, type Referral } from "../../../../../lib/console/referrals";
import { formatDate, timeAgo } from "../../../../../lib/format";
import { ColumnChart, Funnel } from "../../../../../components/ui/charts";
import { Flash } from "../../../../../components/ui/Flash";
import { Card, DataTable, EmptyState, ErrorState, KpiCard, PageHeader, Pager, StatusPill, Tabs, buttonCls, ghostButtonCls, inputCls } from "../../../../../components/ui/primitives";
import { SubmitButton } from "../../../../../components/ui/SubmitButton";
import { campaignAction, checkNow, reviewReferral } from "../actions";

export const metadata = { title: "Referral campaign" };
export const dynamic = "force-dynamic";
const PAGE = 25;
const n = (v: number) => v.toLocaleString("en-US");

/** A button whose consequence is spelled out before it is pressed. */
function Confirm({ id, action, label, primary, children }: { id: string; action: string; label: string; primary?: boolean; children: React.ReactNode }) {
  return <details className="relative">
    <summary className={`${primary ? buttonCls : ghostButtonCls} cursor-pointer list-none`}>{label}</summary>
    <form action={campaignAction} className="fixed inset-x-4 z-20 mt-2 rounded-card sm:absolute sm:inset-x-auto sm:right-0 sm:w-80 border border-border-strong bg-surface p-4 text-sm shadow-card">
      <div className="text-text-2">{children}</div>
      <input type="hidden" name="id" value={id} />
      <SubmitButton name="action" value={action} className={`${buttonCls} mt-3 w-full`}>{label}</SubmitButton>
    </form>
  </details>;
}

function Person({ id, linked }: { id: string; linked: boolean }) {
  const ref = id.slice(0, 8);
  return linked ? <Link href={`/customers/users/${id}`} className="font-mono text-xs text-accent hover:underline">{ref}</Link> : <span className="font-mono text-xs">{ref}</span>;
}

function Review({ r, campaign, tab, rewards }: { r: Referral; campaign: string; tab: string; rewards: boolean }) {
  const choices = r.status === "qualified" ? [["revoked", "Take back"]] : r.status === "review" || r.status === "attributed" ? [["qualified", "Count"], ["rejected", "Refuse"]] : [];
  if (!choices.length) return r.staff_note ? <span className="text-xs text-text-3">{r.staff_note}</span> : null;
  const note = r.status === "review" ? "Reason (needed to refuse)" : "Reason (10 characters or more)";
  return <details><summary className="cursor-pointer text-sm text-accent">Decide</summary>
    <form action={reviewReferral} className="mt-2 flex w-64 flex-col gap-2">
      <input type="hidden" name="id" value={r.id} /><input type="hidden" name="campaign" value={campaign} /><input type="hidden" name="tab" value={tab} />
      {rewards ? <input name="note" maxLength={500} aria-label={note} placeholder={note} className={`${inputCls} w-full`} /> : null}
      <div className="flex gap-2">{choices.map(([status, label], i) => <SubmitButton key={status} name="status" value={status} className={i === 0 && status === "qualified" ? buttonCls : ghostButtonCls}>{label}</SubmitButton>)}</div>
    </form>
  </details>;
}

export default async function CampaignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ s?: string; p?: string; ok?: string; err?: string }> }) {
  const session = await requireSession();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const tab = isStatus(sp.s) ? sp.s : "all";
  const page = /^\d{1,4}$/.test(sp.p ?? "") ? Number(sp.p) : 0;
  const result = await consoleRpc<CampaignDetail>(session, "console_referral_campaign", { p_id: id, p_status: tab === "all" ? null : tab, p_page: page });
  if (!result.ok) return <><PageHeader title="Referral campaign" /><ErrorState message="This campaign could not be loaded, or you do not have access." /></>;

  const { campaign: c, daily, top } = result.data;
  const rows = result.data.referrals.slice(0, PAGE);
  const more = result.data.referrals.length > PAGE;
  const manage = can(session.access, "manage_referrals"), launch = can(session.access, "launch_referrals"), people = can(session.access, "view_customer_metadata");
  const credits = c.reward_mode === "credits";
  const rewards = c.reward_mode !== "disabled";
  const v = toValues(c);
  const href = (s: string, p = 0) => `/platform/referrals/${c.id}${s !== "all" || p ? `?${new URLSearchParams({ ...(s !== "all" ? { s } : {}), ...(p ? { p: String(p) } : {}) })}` : ""}`;
  const open = c.state === "live" || c.state === "scheduled" || c.state === "paused";

  return <>
    <PageHeader title={c.name} subtitle={`${rewardLine(c)}${c.launched_at ? ` · started ${formatDate(c.starts_at)}` : ""}${c.ended_at ? ` · ended ${formatDate(c.ended_at)}` : c.ends_at ? ` · ends ${formatDate(c.ends_at)}` : ""}`}
      actions={<>
        <StatusPill tone={STATES[c.state].tone}>{STATES[c.state].label}</StatusPill>
        {manage && c.state !== "ended" ? <Link href={`/platform/referrals/${c.id}/edit`} className={ghostButtonCls}>Edit</Link> : null}
        {manage && rewards && c.stats.waiting ? <form action={checkNow}><input type="hidden" name="campaign" value={c.id} /><SubmitButton className={ghostButtonCls}>Check now</SubmitButton></form> : null}
        {manage && c.state === "draft" ? <Confirm id={c.id} action="discard" label="Discard">This deletes the draft. Nobody has seen it.</Confirm> : null}
        {manage && (c.state === "live" || c.state === "scheduled") ? <Confirm id={c.id} action="pause" label="Pause">Nobody new can join while it is paused. Friends who already joined keep counting, and rewards keep running.</Confirm> : null}
        {manage && open ? <Confirm id={c.id} action="end" label="End">An ended campaign cannot start again. Friends who already joined keep counting, and rewards stay.</Confirm> : null}
        {launch && c.state === "paused" ? <Confirm id={c.id} action="resume" label="Resume" primary>People can see it and join again.</Confirm> : null}
        {launch && c.state === "draft" ? <Confirm id={c.id} action="launch" label="Start campaign" primary>
          <p>Everyone with Invite friends in their app will see this offer. Its reward and rules are fixed from then on.</p>
          {credits ? <p className="mt-2">Each friend who counts gives the inviter the referral reward set under Credits. That amount is fixed for this campaign from the first start.</p> : rewards ? <p className="mt-2">A reward gives the {planName(c.reward_plan)} plan. It opens extra features only while plan limits are enforced.</p> : null}
        </Confirm> : null}
      </>} />
    <Flash ok={sp.ok} err={sp.err} />
    {c.state === "draft" && !launch ? <p className="mb-4 rounded-control bg-info-soft px-3 py-2.5 text-sm text-info-ink">This draft is ready for the Platform Owner, who is the only person who can start it.</p> : null}
    {c.stats.review > 0 && tab !== "review" ? <p className="mb-4 rounded-control bg-attention-soft px-3 py-2.5 text-sm text-attention-ink">{n(c.stats.review)} {c.stats.review === 1 ? "friend is" : "friends are"} waiting for your decision. <Link href={href("review")} className="font-medium underline">Review them</Link></p> : null}

    <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <KpiCard label="Friends joined" value={n(c.stats.joined)} hint={`of ${n(c.max_referrals)} places, from ${n(c.stats.inviters)} ${c.stats.inviters === 1 ? "person" : "people"}`} />
      <KpiCard label="Counted" value={n(c.stats.qualified)} hint={c.stats.joined ? `${Math.round(c.stats.qualified / c.stats.joined * 100)}% of those who joined` : "Nobody has joined yet"} />
      <KpiCard label="Needs review" value={n(c.stats.review)} tone={c.stats.review ? "attention" : undefined} href={href("review")} />
      {credits ? <KpiCard label="Credits given" value={n(c.stats.credits ?? 0)} hint="To inviters, not counting taken back" /> : <>
        <KpiCard label="Free days given" value={n(c.stats.days)} hint={`${n(c.stats.rewards)} rewards${c.stats.days_saved ? `, ${n(c.stats.days_saved)} days saved for later` : ""}`} help="Days saved for later belong to people who already have this plan or a higher one." />
        {c.stats.credits ? <KpiCard label="Credits given" value={n(c.stats.credits)} hint="To inviters, for friends past the free-days limit" help="Taken-back credits are not counted." /> : null}
      </>}
    </div>

    <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card title="From joining to counting">
        {c.stats.joined ? <Funnel steps={[{ label: "Joined", value: c.stats.joined }, { label: "Used it enough", value: c.stats.qualified + c.stats.review }, { label: "Counted", value: c.stats.qualified }]} /> : <EmptyState message="Nobody has joined yet." />}
        <p className="mt-3 text-xs text-text-3">{n(c.stats.waiting)} getting started, {n(c.stats.expired)} ran out of time, {n(c.stats.refused)} refused or taken back.</p>
      </Card>
      <Card title="Joined each day" subtitle="Last 30 days">
        <ColumnChart points={daily.map((d) => ({ label: d.day, value: d.joined }))} summary={`Friends who joined each day, ${daily.reduce((s, d) => s + d.joined, 0)} in the last 30 days`} />
      </Card>
      <Card title="The offer">
        {rewards ? <dl className="space-y-2 text-sm">
          <div><dt className="text-text-3">Headline</dt><dd>{offerTitle(v)}</dd></div>
          {c.message ? <div><dt className="text-text-3">Message</dt><dd>{c.message}</dd></div> : null}
          <div><dt className="text-text-3">A friend counts once they</dt><dd>{qualifyText(v)}</dd></div>
          {c.milestones.length ? <div><dt className="text-text-3">Bonuses</dt><dd>{c.milestones.map((m) => `${m.friends} friends: ${m.days} days`).join(", ")}</dd></div> : null}
          <div><dt className="text-text-3">Limits</dt><dd>{n(c.max_rewards_per_referrer)} friends per inviter, {c.claim_window_days} days to add a code, {c.review_mode === "manual" ? "staff approve every friend" : "counted automatically"}</dd></div>
        </dl> : <p className="text-sm text-text-2">This campaign records who invited whom and gives nothing.</p>}
      </Card>
      <Card title="Top inviters" padded={!top.length}>
        {top.length === 0 ? <EmptyState message="Nobody yet." /> : <div className="p-1 [&_table]:min-w-0"><DataTable caption="People who brought the most friends" columns={["Person", "Joined", "Counted", "Days earned"]}>
          {top.map((t) => <tr key={t.user_id}><td className="px-3 py-2.5"><Person id={t.user_id} linked={people} /></td><td className="px-3 py-2.5 tabular-nums">{n(t.joined)}</td><td className="px-3 py-2.5 tabular-nums">{n(t.qualified)}</td><td className="px-3 py-2.5 tabular-nums">{n(t.days)}</td></tr>)}
        </DataTable></div>}
      </Card>
    </div>

    <Tabs label="Friends by status" active={tab} items={[{ key: "all", label: "Everyone", href: href("all") }, ...(Object.keys(STATUSES) as (keyof typeof STATUSES)[]).map((key) => ({ key, label: STATUSES[key].label, href: href(key), ...(key === "review" ? { count: c.stats.review } : {}) }))]} />
    <Card padded={false}>
      {rows.length === 0 ? <EmptyState message="Nobody here." /> : <div className="p-1"><DataTable caption="Friends who joined" columns={["Friend", "Invited by", "Joined", "Use so far", "Status", ...(manage ? ["Decision"] : [])]}>
        {rows.map((r) => <tr key={r.id} className="align-top">
          <td className="px-3 py-2.5"><Person id={r.invitee_id} linked={people} /></td>
          <td className="px-3 py-2.5"><Person id={r.referrer_id} linked={people} />{r.same_day_joins > 5 ? <span className="block text-xs text-attention-ink">{r.same_day_joins} friends within a day</span> : null}</td>
          <td className="whitespace-nowrap px-3 py-2.5 text-text-2">{timeAgo(r.created_at)}</td>
          <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-text-2">{r.transactions} of {c.qualify_transactions} transactions<span className="block text-xs text-text-3">{r.active_days} of {c.qualify_active_days} days</span></td>
          <td className="px-3 py-2.5"><StatusPill tone={STATUSES[r.status].tone}>{STATUSES[r.status].label}</StatusPill></td>
          {manage ? <td className="px-3 py-2.5"><Review r={r} campaign={c.id} tab={tab} rewards={rewards} /></td> : null}
        </tr>)}
      </DataTable></div>}
    </Card>
    {page > 0 || more ? <Pager prevHref={page > 0 ? href(tab, page - 1) : null} nextHref={more ? href(tab, page + 1) : null} summary={`Page ${page + 1}`} /> : null}
  </>;
}
