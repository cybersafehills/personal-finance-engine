import { consoleRpc, requireSession } from "../../../../lib/console/access";
import { can } from "../../../../lib/console/permissions";
import { DEFAULT_BATCH, MAX_BATCH, openingBatch, type LaunchState } from "../../../../lib/console/launch";
import { formatDate } from "../../../../lib/format";
import { Flash } from "../../../../components/ui/Flash";
import { Card, ErrorState, KpiCard, PageHeader, buttonCls, ghostButtonCls, inputCls } from "../../../../components/ui/primitives";
import { SubmitButton } from "../../../../components/ui/SubmitButton";
import { hold, launch, sendBatch } from "./actions";

export const metadata = { title: "Launch" };
export const dynamic = "force-dynamic";

export default async function LaunchPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const session = await requireSession();
  const sp = await searchParams;
  const res = await consoleRpc<LaunchState>(session, "console_launch_overview");
  if (!res.ok) return <><PageHeader title="Launch" /><ErrorState message={res.reason === "denied" ? "Your role does not include the launch switch." : "The launch switch could not be loaded."} /></>;
  const s = res.data;
  const manage = can(session.access, "manage_launch");
  const { data } = await session.supabase.auth.getSession();
  const count = await openingBatch(data.session?.access_token, { dryRun: true, batch: MAX_BATCH });

  return <>
    <PageHeader title="Launch" subtitle="OneLedger opens when someone launches it here. There is no date. Until then, new sign-ups are held, the app and websites say Launching soon, and early access stays open." />
    <Flash ok={sp.ok} err={sp.err} />
    <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
      <KpiCard label="Status" value={s.launched ? "Launched" : "On hold"} tone={s.launched ? undefined : "attention"}
        hint={s.launched && s.launched_at ? `Since ${formatDate(s.launched_at)}` : "Launching soon"}
        help="Launching ends the pre-launch hold and switches the websites' buttons to sign-up. It changes no other feature." />
      <KpiCard label="Still to email" value={count.ok ? count.counts.eligible : "?"}
        hint={count.ok ? "People who signed up early" : "Could not be counted"}
        help="Accounts made during the hold that have not yet been sent their confirmation email." />
    </div>

    <div className="grid gap-4 lg:grid-cols-2">
      {!s.launched ? <Card title="Launch OneLedger" subtitle="New sign-ups can use OneLedger straight away, and the websites' buttons go to sign-up within a minute.">
        {manage ? <form action={launch} className="flex flex-wrap items-end gap-2 text-sm">
          <label className="flex flex-col">Type LAUNCH to confirm<input name="confirm" required autoComplete="off" className={`${inputCls} w-40`} /></label>
          <SubmitButton className={buttonCls}>Launch</SubmitButton>
        </form> : <p className="text-sm text-text-2">Only a Platform Owner can launch.</p>}
      </Card> : <Card title="Email people who signed up early" subtitle="Each gets one email to confirm their address, then they sign in to the account they already made. Send in batches until nothing is left.">
        {manage ? <form action={sendBatch} className="flex flex-wrap items-end gap-2 text-sm">
          <label className="flex flex-col">Batch size<input name="batch" defaultValue={DEFAULT_BATCH} inputMode="numeric" className={`${inputCls} w-20`} /></label>
          <SubmitButton className={buttonCls}>Send next batch</SubmitButton>
        </form> : <p className="text-sm text-text-2">Only a Platform Owner can send these emails.</p>}
        <p className="mt-3 text-xs text-text-3">Nobody is sent two. A failed email is tried again with the next batch. Every batch is audited.</p>
      </Card>}

      {s.launched && manage ? <Card title="Undo launch" subtitle="Holds new sign-ups again and brings back Launching soon. People already in keep their access.">
        <form action={hold} className="flex flex-wrap items-end gap-2 text-sm">
          <label className="flex flex-col">Type HOLD to confirm<input name="confirm" required autoComplete="off" className={`${inputCls} w-40`} /></label>
          <SubmitButton className={ghostButtonCls}>Go back on hold</SubmitButton>
        </form>
      </Card> : null}
    </div>
  </>;
}
