import Link from "next/link";
import { consoleRpc, requireSession } from "../../../../lib/console/access";
import { can } from "../../../../lib/console/permissions";
import { STATES, rewardLine, type Campaign } from "../../../../lib/console/referrals";
import { formatDate } from "../../../../lib/format";
import { Flash } from "../../../../components/ui/Flash";
import { Card, DataTable, EmptyState, ErrorState, KpiCard, PageHeader, StatusPill, buttonCls, ghostButtonCls } from "../../../../components/ui/primitives";
import { SubmitButton } from "../../../../components/ui/SubmitButton";
import { checkNow } from "./actions";

export const metadata = { title: "Referrals" };
export const dynamic = "force-dynamic";

export default async function ReferralsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const session = await requireSession();
  const [result, sp] = await Promise.all([consoleRpc<{ campaigns: Campaign[] }>(session, "console_referrals"), searchParams]);
  const manage = can(session.access, "manage_referrals");
  const campaigns = result.ok ? result.data.campaigns : [];
  const total = (key: "joined" | "qualified" | "review" | "days") => campaigns.reduce((sum, c) => sum + c.stats[key], 0);
  const running = campaigns.find((c) => c.state === "live" || c.state === "scheduled");
  const toReview = campaigns.find((c) => c.stats.review > 0);
  const n = (v: number) => v.toLocaleString("en-US");

  return <>
    <PageHeader title="Referrals" subtitle="Campaigns that reward people for bringing friends who really use OneLedger."
      actions={manage ? <>
        <form action={checkNow}><SubmitButton className={ghostButtonCls}>Check now</SubmitButton></form>
        <Link href="/platform/referrals/new" className={buttonCls}>New campaign</Link>
      </> : undefined} />
    <Flash ok={sp.ok} err={sp.err} />
    {!result.ok ? <ErrorState message="Referrals could not be loaded, or you do not have access." /> : <>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Running now" value={running ? STATES[running.state].label : "None"} hint={running?.name} href={running ? `/platform/referrals/${running.id}` : undefined} />
        <KpiCard label="Friends joined" value={n(total("joined"))} hint={`${n(total("qualified"))} counted`} help="Everyone who joined with a code, including people who later deleted their account." />
        <KpiCard label="Waiting for review" value={n(total("review"))} tone={total("review") ? "attention" : undefined} href={toReview ? `/platform/referrals/${toReview.id}?s=review` : undefined} />
        <KpiCard label="Free days given" value={n(total("days"))} hint="Not counted as revenue" help="Days earned and not taken back, whether used, running or saved for later." />
      </div>
      <Card title="Campaigns" subtitle="One runs at a time, so nobody is ever unsure which offer applies." padded={false}>
        {campaigns.length === 0 ? <EmptyState message="No campaigns yet." hint={manage ? "Choose New campaign. It starts as a draft you can preview." : "Nothing has been set up."} /> :
          <div className="p-1"><DataTable caption="Referral campaigns" columns={["Campaign", "Status", "Reward", "Joined", "Counted", "Days given", "Dates"]}>
            {campaigns.map((c) => <tr key={c.id}>
              <td className="px-3 py-2.5"><Link href={`/platform/referrals/${c.id}`} className="font-medium text-accent hover:underline">{c.name}</Link></td>
              <td className="px-3 py-2.5"><StatusPill tone={STATES[c.state].tone}>{STATES[c.state].label}</StatusPill></td>
              <td className="px-3 py-2.5 text-text-2">{rewardLine(c)}</td>
              <td className="px-3 py-2.5 tabular-nums">{n(c.stats.joined)} <span className="text-text-3">of {n(c.max_referrals)}</span></td>
              <td className="px-3 py-2.5 tabular-nums">{n(c.stats.qualified)}</td>
              <td className="px-3 py-2.5 tabular-nums">{n(c.stats.days)}</td>
              <td className="whitespace-nowrap px-3 py-2.5 text-text-2">{c.launched_at ? formatDate(c.starts_at) : "Not started"}{c.ended_at || c.ends_at ? ` to ${formatDate((c.ended_at ?? c.ends_at)!)}` : ""}</td>
            </tr>)}
          </DataTable></div>}
      </Card>
      <p className="mt-3 text-xs text-text-3">The apps show campaigns only while Invite friends is switched on (REFERRALS_ENABLED on the web service). Friends are checked when either person opens the page, when you choose Check now, and every 15 minutes once the schedule is switched on.</p>
    </>}
  </>;
}
