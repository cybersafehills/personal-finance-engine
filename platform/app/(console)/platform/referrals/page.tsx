import { consoleRpc, requireSession } from "../../../../lib/console/access";
import { can } from "../../../../lib/console/permissions";
import { Flash } from "../../../../components/ui/Flash";
import { PageHeader, Card, ErrorState, inputCls, buttonCls } from "../../../../components/ui/primitives";
import { saveCampaign, reviewReferral } from "./actions";
import { SubmitButton } from "../../../../components/ui/SubmitButton";
export const dynamic = "force-dynamic";
type Campaign = { id: string; name: string; enabled: boolean; max_referrals: number };
type Attribution = { id: string; campaign_id: string; status: string; reward_status: string; created_at: string };
type Overview = { campaigns: Campaign[]; attributions: Attribution[]; rewards_enabled: false };
export default async function ReferralsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const session = await requireSession();
  const result = await consoleRpc<Overview>(session, "console_referrals");
  const params = await searchParams;
  const manage = can(session.access, "manage_referrals");
  return <>
    <PageHeader title="Referrals" subtitle="Manage invitation attribution. Rewards, credits and subscription changes are disabled." />
    <Flash ok={params.ok} err={params.err} />
    {!result.ok ? <ErrorState message="Referral operations are unavailable or you do not have access." /> : <div className="flex flex-col gap-5">
      {manage ? <Card><h2 className="mb-3 font-semibold">Create a paused campaign</h2><CampaignForm /></Card> : null}
      {result.data.campaigns.map(c => <Card key={c.id}><h2 className="mb-3 font-semibold">{c.name} · {c.enabled ? "Active attribution" : "Paused"}</h2>{manage ? <CampaignForm campaign={c} /> : <p>Limit: {c.max_referrals}</p>}</Card>)}
      <Card><h2 className="mb-3 font-semibold">Latest referrals</h2>
        {!result.data.attributions.length ? <p>No referrals recorded.</p> : <ul className="divide-y divide-border-subtle">{result.data.attributions.map(a => <li key={a.id} className="py-3">
          <p className="text-sm">{a.id.slice(0, 8)} · {a.status} · reward disabled</p>
          {manage && ["attributed", "qualified"].includes(a.status) ? <form action={reviewReferral} className="mt-2 flex flex-wrap gap-2">
            <input type="hidden" name="id" value={a.id} />
            {a.status === "attributed" ? <><SubmitButton className={buttonCls} name="status" value="qualified">Qualify</SubmitButton><SubmitButton className={buttonCls} name="status" value="rejected">Reject</SubmitButton></> : <SubmitButton className={buttonCls} name="status" value="revoked">Revoke</SubmitButton>}
          </form> : null}
        </li>)}</ul>}
      </Card>
    </div>}
  </>;
}
function CampaignForm({ campaign }: { campaign?: Campaign }) {
  return <form action={saveCampaign} className="flex flex-col gap-3">
    <input type="hidden" name="id" value={campaign?.id ?? ""} />
    <label className="text-sm">Name<input className={inputCls} name="name" required maxLength={80} defaultValue={campaign?.name ?? ""} /></label>
    <label className="text-sm">Attribution limit<input className={inputCls} name="max_referrals" type="number" min={1} max={1000000} required defaultValue={campaign?.max_referrals ?? 1000} /></label>
    {campaign ? <label className="flex min-h-11 items-center gap-2 text-sm"><input name="enabled" type="checkbox" defaultChecked={campaign.enabled} />Accept new referrals</label> : null}
    <SubmitButton className={buttonCls} type="submit">{campaign ? "Save campaign" : "Create paused campaign"}</SubmitButton>
  </form>;
}
