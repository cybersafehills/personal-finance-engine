"use client";

import { useActionState, useState, type ReactNode } from "react";
import { SubmitButton } from "../../../../components/ui/SubmitButton";
import { Card, ErrorState, buttonCls, ghostButtonCls, inputCls } from "../../../../components/ui/primitives";
import { maxFreeDays, offerTitle, planName, qualifyText, toTerms, type Values } from "../../../../lib/console/referrals";
import { saveCampaign } from "./actions";

const field = `${inputCls} w-full`;
function Field({ label, hint, className = "", children }: { label: string; hint?: string; className?: string; children: ReactNode }) {
  return <label className={`block text-sm ${className}`}><span className="mb-1 block text-text-2">{label}</span>{children}{hint ? <span className="mt-1 block text-xs text-text-3">{hint}</span> : null}</label>;
}

/** Edits a campaign beside what people will see. Once started, only wording, the end date and limits are open. */
export function CampaignForm({ id, initial, started }: { id?: string; initial: Values; started: boolean }) {
  const [v, setV] = useState(initial);
  const [state, action] = useActionState(saveCampaign, { error: null });
  const set = (patch: Partial<Values>) => setV((old) => ({ ...old, ...patch }));
  const number = (key: keyof Values, label: string, hint: string, max: number, min = 1) => (
    <Field label={label} hint={hint}><input className={field} type="number" inputMode="numeric" min={min} max={max} required value={v[key] as string} onChange={(e) => set({ [key]: e.target.value })} /></Field>
  );
  const rewards = v.reward !== "none";
  const credits = v.reward === "credits";
  const freeDays = rewards && !credits;
  const most = maxFreeDays(v);
  const problem = toTerms(v, started);

  return <form action={action} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
    <input type="hidden" name="id" value={id ?? ""} />
    <input type="hidden" name="started" value={started ? "yes" : "no"} />
    <input type="hidden" name="values" value={JSON.stringify(v)} />
    <div className="flex min-w-0 flex-col gap-4">
      {state.error ? <ErrorState message={state.error} /> : null}
      <Card title="Name and wording" subtitle="The name is for staff. Headline and message are what people read.">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Campaign name"><input className={field} required maxLength={80} value={v.name} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label="Headline (optional)" hint={`${v.headline.length}/60. Left empty, it is written from the reward.`}><input className={field} maxLength={60} value={v.headline} onChange={(e) => set({ headline: e.target.value })} /></Field>
          <Field label="Message (optional)" hint={`${v.message.length}/200`} className="md:col-span-2"><textarea className={`${inputCls} h-auto w-full py-2`} rows={2} maxLength={200} value={v.message} onChange={(e) => set({ message: e.target.value })} /></Field>
        </div>
      </Card>

      {started ? <p className="rounded-control bg-info-soft px-3 py-2.5 text-sm text-info-ink">This campaign has started, so its reward and rules are fixed. People get the offer they were invited with.</p> : <>
        <Card title="Reward" subtitle="Free days of a plan (then credits for later friends), or OneLedger Credits only. No money changes hands.">
          <div className="grid gap-3 md:grid-cols-3">
            <Field label="What people earn"><select className={field} value={v.reward} onChange={(e) => set({ reward: e.target.value as Values["reward"] })}>
              <option value="household">Days of Personal Plus</option><option value="personal_plus">Days of Personal</option><option value="credits">OneLedger Credits (inviter only)</option><option value="none">Nothing, only record invitations</option>
            </select></Field>
            {freeDays ? <>{number("referrer_days", "Days for the inviter", "For each friend who counts, up to the limit below", 365, 0)}{number("friend_days", "Days for the friend", "Once, when they count", 365, 0)}
              {number("credits_per_friend", "Credits for the inviter", "For each friend past the limit below. 0 gives nothing", 100, 0)}{number("credit_valid_months", "Credits last (months)", "From when they are earned", 24, 1)}</> : null}
          </div>
          {credits ? <p className="mt-3 text-sm text-text-2">The inviter gets the referral reward set under Credits, for 10 friends at most. The friend gets nothing extra. The campaign can only start while credits and that reward are on.</p> : null}
          {freeDays ? <div className="mt-4">
            <p className="text-sm font-medium">Bonuses</p>
            <p className="text-xs text-text-3">Extra days for an inviter when this many of their friends count.</p>
            <ul className="mt-2 flex flex-col gap-2">{v.milestones.map((m, i) => {
              const edit = (patch: Partial<typeof m>) => set({ milestones: v.milestones.map((x, n) => n === i ? { ...x, ...patch } : x) });
              return <li key={i} className="flex flex-wrap items-center gap-2 text-sm">
                <input aria-label={`Bonus ${i + 1}: friends`} className={`${inputCls} w-24`} type="number" min={2} max={1000} value={m.friends} onChange={(e) => edit({ friends: e.target.value })} /> friends earn
                <input aria-label={`Bonus ${i + 1}: extra days`} className={`${inputCls} w-24`} type="number" min={1} max={365} value={m.days} onChange={(e) => edit({ days: e.target.value })} /> extra days
                <button type="button" aria-label={`Remove bonus ${i + 1}`} className={ghostButtonCls} onClick={() => set({ milestones: v.milestones.filter((_, n) => n !== i) })}>Remove</button>
              </li>;
            })}</ul>
            {v.milestones.length < 5 ? <button type="button" className={`${ghostButtonCls} mt-2`} onClick={() => set({ milestones: [...v.milestones, { friends: "", days: "" }] })}>Add a bonus</button> : null}
          </div> : null}
        </Card>
        {rewards ? <Card title="When a friend counts" subtitle="Real use, so an empty account earns nothing.">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {number("qualify_transactions", "Transactions", "Recorded by any method", 100)}
            {number("qualify_active_days", "Different days", "An import counts as one day", 30)}
            {number("qualify_within_days", "Time limit in days", "From joining", 180)}
            {number("claim_window_days", "Days to add the code", "From confirming their email", 90)}
          </div>
          <fieldset className="mt-4 flex flex-col gap-2 text-sm"><legend className="mb-1 text-text-2">Who confirms it</legend>
            <label className="flex items-start gap-2"><input type="radio" className="mt-1" checked={v.review_mode === "automatic"} onChange={() => set({ review_mode: "automatic" })} /><span>Automatic. Staff only see people with more than five friends joining in a day.</span></label>
            <label className="flex items-start gap-2"><input type="radio" className="mt-1" checked={v.review_mode === "manual"} onChange={() => set({ review_mode: "manual" })} /><span>Staff approve every friend before anything is given.</span></label>
          </fieldset>
        </Card> : null}
      </>}

      <Card title="Dates and limits" subtitle={started ? "Raising a limit or moving the end later needs the Platform Owner." : undefined}>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {started ? null : <Field label="Start date (optional)" hint="Empty: when it is started"><input className={field} type="date" value={v.starts} onChange={(e) => set({ starts: e.target.value })} /></Field>}
          <Field label="Last day (optional)" hint="Empty: until you end it"><input className={field} type="date" value={v.ends} onChange={(e) => set({ ends: e.target.value })} /></Field>
          {number("max_referrals", "Friends in total", "Nobody can join after this", 1_000_000)}
          {rewards ? number("max_rewards_per_referrer", "Friends per inviter", credits ? "Who earn them credits (10 at most)" : "Who earn them days; friends after that earn credits. 1 keeps free time to the first friend", credits ? 10 : 1000) : null}
        </div>
      </Card>
    </div>

    <aside className="flex flex-col gap-4 self-start lg:sticky lg:top-20">
      <Card title="What people see">
        {rewards ? <div className="rounded-card bg-accent p-4 text-accent-fg">
          <p className="text-base font-semibold leading-snug">{offerTitle(v)}</p>
          <p className="mt-1 text-sm opacity-90">{v.message.trim() || (credits ? "When a friend gets going, the credits are added for you." : "When a friend gets going, the free days are added for you.")}</p>
          <p className="mt-3 rounded-control bg-surface px-3 py-2 text-center font-mono text-lg font-semibold tracking-widest text-text">K7MP 2QXR</p>
        </div> : <p className="text-sm text-text-2">An invitation to share, with no reward mentioned anywhere.</p>}
        {rewards ? <p className="mt-3 text-sm text-text-2">A friend counts once they {qualifyText(v)}.</p> : null}
        {freeDays && Number(v.credits_per_friend) > 0 ? <p className="mt-1 text-sm text-text-2">Each friend after the first {v.max_rewards_per_referrer === "1" ? "" : `${v.max_rewards_per_referrer} `}earns the inviter {v.credits_per_friend} OneLedger Credits, for statements, reports and more. They last {v.credit_valid_months} months.</p> : null}
        {freeDays ? v.milestones.filter((m) => m.friends && m.days).map((m, i) => <p key={i} className="mt-1 text-sm text-text-2">{m.friends} friends: {m.days} extra days.</p>) : null}
      </Card>
      {freeDays ? <Card title="Most it could give">
        <p className="text-2xl font-semibold tabular-nums">{most.toLocaleString("en-US")} days</p>
        <p className="mt-1 text-sm text-text-2">About {Math.round(most / 30).toLocaleString("en-US")} months of {planName(v.reward)}, if every place is taken. Lower “Friends in total” to reduce it.</p>
      </Card> : null}
      <div>
        <SubmitButton className={`${buttonCls} w-full`}>{id ? "Save changes" : "Save as draft"}</SubmitButton>
        {!problem.ok ? <p className="mt-2 text-xs text-text-3">{problem.error}</p> : null}
      </div>
    </aside>
  </form>;
}
