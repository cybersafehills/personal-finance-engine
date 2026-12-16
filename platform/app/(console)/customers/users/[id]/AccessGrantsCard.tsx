import { Card, DataTable, ErrorState, StatusPill, buttonCls, ghostButtonCls, inputCls, type Tone } from "../../../../../components/ui/primitives";
import { GRANT_PLANS, chargeWarning, grantPlanLabel, type AccessGrants } from "../../../../../lib/console/access-grants";
import { formatDate } from "../../../../../lib/format";
import { AccessPeriod } from "./AccessPeriod";
import { grantAccess, revokeAccess } from "./actions";

const TONE: Record<string, Tone> = { active: "positive", expired: "neutral", replaced: "neutral", revoked: "attention" };

/** Free premium access for the Spaces this customer owns. Platform Owner only. */
export function AccessGrantsCard({ data, customer }: { data: AccessGrants | null; customer: string }) {
  return (
    <Card title="Free premium access" subtitle="Gives a Space a paid plan at no charge. It does not change billing and is never counted as revenue. Recorded in the audit log." className="mt-4">
      {!data ? <ErrorState message="Free access could not be loaded." /> : (
        <>
          {data.grants.length > 0 ? (
            <DataTable caption="Free access history" columns={["Space", "Plan", "Status", "Ends", "Reason", "Granted", "Action"]}>
              {data.grants.map((g) => (
                <tr key={g.id} className="align-top">
                  <td className="px-3 py-2.5 font-medium">{g.space_name}</td>
                  <td className="px-3 py-2.5 text-text-2">{grantPlanLabel(g.plan)}</td>
                  <td className="px-3 py-2.5"><StatusPill tone={TONE[g.status] ?? "neutral"}>{g.status}</StatusPill></td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-text-2">{g.ended_at ? formatDate(g.ended_at) : g.expires_at ? formatDate(g.expires_at) : "No end date"}</td>
                  <td className="max-w-xs px-3 py-2.5 text-text-2">{g.reason}{g.end_reason ? <div className="text-xs text-text-3">Revoked: {g.end_reason}</div> : null}</td>
                  <td className="px-3 py-2.5 text-xs text-text-3">{formatDate(g.created_at)}<div>{g.granted_by_email}</div></td>
                  <td className="px-3 py-2.5">
                    {g.status === "active" ? (
                      <form action={revokeAccess} className="flex flex-col gap-2">
                        <input type="hidden" name="id" value={g.id} />
                        <input type="hidden" name="customer" value={customer} />
                        <input name="reason" required minLength={10} maxLength={500} aria-label={`Reason for revoking access to ${g.space_name}`} placeholder="Reason (10+ characters)" className={inputCls} />
                        <button className={ghostButtonCls}>Revoke</button>
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}
            </DataTable>
          ) : null}
          {data.spaces.length === 0 ? <p className="text-sm text-text-3">This customer does not own a Space, so there is nothing to give access to.</p> : (
            <form action={grantAccess} className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-6">
              <input type="hidden" name="customer" value={customer} />
              <label className="text-sm md:col-span-2"><span className="mb-1 block text-text-2">Space</span>
                <select name="space" className={`${inputCls} w-full`}>{data.spaces.map((s) => <option key={s.id} value={s.id}>{s.name} · now {grantPlanLabel(s.effective_plan)}</option>)}</select></label>
              <label className="text-sm md:col-span-2"><span className="mb-1 block text-text-2">Plan</span>
                <select name="plan" className={`${inputCls} w-full`}>{Object.entries(GRANT_PLANS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <AccessPeriod />
              <label className="text-sm md:col-span-6"><span className="mb-1 block text-text-2">Reason (at least 10 characters; staff only)</span>
                <input name="reason" required minLength={10} maxLength={500} className={`${inputCls} w-full`} /></label>
              {data.spaces.map(chargeWarning).filter((w) => w !== null).map((w) => <p key={w} className="text-sm text-attention-ink md:col-span-6">{w}</p>)}
              <div className="flex flex-wrap items-center gap-3 md:col-span-6"><button className={buttonCls}>Grant access</button>
                <span className="text-xs text-text-3">If the Space already has free access, this replaces it. Use that to extend it or change the plan.</span></div>
            </form>
          )}
        </>
      )}
    </Card>
  );
}
