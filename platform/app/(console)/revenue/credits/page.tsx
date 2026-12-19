import Link from "next/link";
import { randomUUID } from "node:crypto";
import { consoleRpc, requireSession } from "../../../../lib/console/access";
import { can } from "../../../../lib/console/permissions";
import { ORIGIN_LABEL, REWARD_LABEL, SERVICE_LABEL, UUID, sum, type CustomerCredits, type Overview } from "../../../../lib/console/credits";
import { formatDate } from "../../../../lib/format";
import { Flash } from "../../../../components/ui/Flash";
import { Card, DataTable, EmptyState, ErrorState, KpiCard, PageHeader, StatusPill, buttonCls, inputCls } from "../../../../components/ui/primitives";
import { SubmitButton } from "../../../../components/ui/SubmitButton";
import { adjustCredits, awardFeedback, reverseCharge, saveReward, saveService } from "./actions";

export const metadata = { title: "Credits" };
export const dynamic = "force-dynamic";

const n = (v: number | null | undefined) => (v ?? 0).toLocaleString("en-US");
const cell = "px-3 py-2.5";

export default async function CreditsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; user?: string }> }) {
  const session = await requireSession();
  const sp = await searchParams;
  const user = sp.user && UUID.test(sp.user) ? sp.user.toLowerCase() : null;
  const [result, customer] = await Promise.all([
    consoleRpc<Overview>(session, "console_credit_overview"),
    user ? consoleRpc<CustomerCredits>(session, "console_credit_customer", { p_user: user }) : Promise.resolve(null),
  ]);
  const manage = can(session.access, "manage_credits");
  const o = result.ok ? result.data : null;

  return <>
    <PageHeader title="Credits" subtitle="OneLedger Credits pay for PDF statements, specialized reports and AI assessments. They are not money and are not revenue." />
    <Flash ok={sp.ok} err={sp.err} />
    {!o ? <ErrorState message="Credits could not be loaded, or you do not have access." /> : <>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Credits" value={o.enabled ? "On" : "Off"} tone={o.enabled ? undefined : "attention"} help="The master switch (credit_controls). While off, nothing is charged or given. It is changed by a reviewed database change, not here." />
        <KpiCard label="Outstanding" value={n(sum(o.outstanding_by_origin))} hint={`${n(o.outstanding_by_origin.purchased)} purchased`} help="Unspent, unexpired credits customers hold. Purchased credits are a liability until used." />
        <KpiCard label="Given in 30 days" value={n(sum(o.granted_30d_by_origin))} />
        <KpiCard label="Integrity" value={o.discrepancies === 0 ? "Balanced" : `${o.discrepancies} mismatched`} tone={o.discrepancies || o.open_holds_over_1h ? "attention" : undefined}
          hint={`${n(o.open_holds_over_1h)} holds over an hour`} help="Every lot must equal the sum of its ledger entries. Holds older than an hour are released by the sweep." />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Prices" subtitle="Credits per use. Blank means not offered. Plans can include uses; see allowances below.">
          <div className="flex flex-col gap-3">
            {o.services.map((s) => <form key={s.service} action={saveService} className="flex flex-wrap items-center gap-2 text-sm">
              <input type="hidden" name="service" value={s.service} />
              <span className="w-40 font-medium">{SERVICE_LABEL[s.service] ?? s.service}</span>
              <input name="cost" defaultValue={s.credit_cost ?? ""} inputMode="numeric" aria-label={`${SERVICE_LABEL[s.service]} price in credits`} className={`${inputCls} w-24`} disabled={!manage} placeholder="Not set" />
              <label className="flex items-center gap-1"><input type="checkbox" name="enabled" defaultChecked={s.enabled} disabled={!manage} /> Offered</label>
              {manage ? <SubmitButton className={buttonCls}>Save</SubmitButton> : null}
            </form>)}
          </div>
          <p className="mt-3 text-xs text-text-3">
            Included by plan: {o.allowances.length === 0 ? "nothing yet" : o.allowances.map((a) => `${a.plan === "personal_plus" ? "Personal" : a.plan === "business" ? "Business" : a.plan} ${SERVICE_LABEL[a.service] ?? a.service}: ${a.monthly_included === null ? "unlimited" : `${a.monthly_included} a month`}`).join(" · ")}.
            Allowances are set by a reviewed database change.
          </p>
        </Card>

        <Card title="Rewards" subtitle="The approved amounts are filled in. Nothing is given until a reward is switched on and credits are on.">
          <div className="flex flex-col gap-3">
            {o.reward_rules.map((r) => <form key={r.event} action={saveReward} className="flex flex-wrap items-center gap-2 text-sm">
              <input type="hidden" name="event" value={r.event} />
              <span className="w-56">{REWARD_LABEL[r.event] ?? r.event}</span>
              <input name="credits" defaultValue={r.credits ?? ""} inputMode="numeric" aria-label="Credits given" placeholder="Credits" className={`${inputCls} w-20`} disabled={!manage} />
              <input name="days" defaultValue={r.expires_days ?? ""} inputMode="numeric" aria-label="Expires after days" placeholder="Days" className={`${inputCls} w-20`} disabled={!manage} />
              <label className="flex items-center gap-1"><input type="checkbox" name="enabled" defaultChecked={r.enabled} disabled={!manage} /> On</label>
              {manage ? <SubmitButton className={buttonCls}>Save</SubmitButton> : null}
            </form>)}
          </div>
          <p className="mt-3 text-xs text-text-3">Days blank = never expires. Each reward is given at most once per person and event A referral pays only in a credits campaign: once per friend, 10 friends at most, at the amount fixed when the campaign started.</p>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Used in the last 30 days" padded={false}>
          {o.redeemed_30d_by_service.length === 0 ? <EmptyState message="Nothing used yet." /> :
            <div className="p-1"><DataTable caption="Redemptions" columns={["Service", "Paid by", "Uses", "Credits"]}>
              {o.redeemed_30d_by_service.map((r) => <tr key={`${r.service}-${r.funding}`}>
                <td className={cell}>{SERVICE_LABEL[r.service] ?? r.service}</td><td className={cell}>{r.funding}</td>
                <td className={`${cell} tabular-nums`}>{n(r.uses)}</td><td className={`${cell} tabular-nums`}>{n(r.credits)}</td>
              </tr>)}
            </DataTable></div>}
        </Card>
        <Card title="Rewards to look at" subtitle="People given five or more rewards in seven days." padded={false}>
          {o.reward_watch.length === 0 ? <EmptyState message="Nothing unusual." /> :
            <div className="p-1"><DataTable caption="Reward watch" columns={["Customer", "Rewards", "Credits"]}>
              {o.reward_watch.map((w) => <tr key={w.user_id}>
                <td className={cell}><Link href={`/revenue/credits?user=${w.user_id}`} className="text-accent hover:underline">{w.user_ref}…</Link></td>
                <td className={`${cell} tabular-nums`}>{n(w.rewards)}</td><td className={`${cell} tabular-nums`}>{n(w.credits)}</td>
              </tr>)}
            </DataTable></div>}
        </Card>
      </div>

      <Card title="A customer's credits" subtitle="Look up by user ID (from Users)." >
        <form method="get" className="flex flex-wrap gap-2">
          <input name="user" defaultValue={user ?? ""} placeholder="User ID" aria-label="User ID" className={`${inputCls} w-96`} />
          <button className={buttonCls}>Show</button>
        </form>
        {customer && !customer.ok ? <div className="mt-3"><ErrorState message="That customer's credits could not be loaded." /></div> : null}
        {customer && customer.ok ? <div className="mt-4 flex flex-col gap-4">
          <p className="text-sm">Available: <span className="font-semibold tabular-nums">{n(customer.data.balance)}</span></p>
          <DataTable caption="Ledger" columns={["When", "Entry", "Amount", "Origin / service", "By", "Reason", ""]}>
            {customer.data.ledger.map((g) => <tr key={g.id}>
              <td className={`${cell} whitespace-nowrap`}>{formatDate(g.created_at)}</td>
              <td className={cell}><StatusPill tone={g.amount < 0 ? "neutral" : "positive"}>{g.entry_type}</StatusPill></td>
              <td className={`${cell} tabular-nums`}>{g.amount > 0 ? `+${g.amount}` : g.amount}</td>
              <td className={cell}>{g.service ? SERVICE_LABEL[g.service] ?? g.service : g.origin ? ORIGIN_LABEL[g.origin] ?? g.origin : ""}</td>
              <td className={cell}>{g.actor_email ?? ""}</td>
              <td className={`${cell} text-text-2`}>{g.reason ?? ""}</td>
              <td className={cell}>{manage && g.entry_type === "commit" && g.reservation_id ? <form action={reverseCharge} className="flex gap-1">
                <input type="hidden" name="reservation" value={g.reservation_id} /><input type="hidden" name="user" value={user!} />
                <input name="reason" required minLength={10} maxLength={500} placeholder="Why refund" aria-label="Refund reason" className={`${inputCls} w-40`} />
                <SubmitButton className={buttonCls}>Refund</SubmitButton>
              </form> : null}</td>
            </tr>)}
          </DataTable>
          {manage ? <form action={adjustCredits} className="flex flex-wrap items-end gap-2 text-sm">
            <input type="hidden" name="user" value={user!} />
            <input type="hidden" name="key" value={randomUUID()} />
            <label className="flex flex-col">Credits (negative takes away)<input name="amount" required inputMode="numeric" className={`${inputCls} w-28`} /></label>
            <label className="flex flex-col">Expires (optional)<input name="expires" type="date" className={inputCls} /></label>
            <label className="flex flex-1 flex-col">Reason (the customer sees it)<input name="reason" required minLength={10} maxLength={500} className={inputCls} /></label>
            <SubmitButton className={buttonCls}>Adjust</SubmitButton>
          </form> : null}
          {manage ? <form action={awardFeedback} className="flex flex-wrap items-end gap-2 text-sm">
            <input type="hidden" name="user" value={user!} />
            <label className="flex flex-col">Feedback reference (ticket or survey)<input name="reference" required minLength={3} maxLength={80} className={`${inputCls} w-64`} /></label>
            <SubmitButton className={buttonCls}>Give feedback reward</SubmitButton>
          </form> : null}
          <p className="text-xs text-text-3">Adjustments and refunds are audited. You cannot change your own credits. A repeated submit of the same form is applied once.</p>
        </div> : null}
      </Card>
    </>}
  </>;
}
