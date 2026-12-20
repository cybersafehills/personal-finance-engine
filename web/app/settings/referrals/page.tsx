import { notFound, redirect } from "next/navigation";
import { PageHeader } from "../../../components/PageHeader";
import { supabaseSession } from "../../../lib/supabase-session-server";
import { siteUrl } from "../../../lib/site-url";
import { referralUrl } from "../../../lib/referrals/links";
import {
  CREDITS_USE, creditsLine, creditsOf, creditSteps, daysOf, earnedDays, invitationText, nextMilestone, offerBlurb, offerRules, offerTitle, parseReferralSummary, qualifyText,
  referralCodeFrom, rewardPlanLabel, rewardState, rewardTitle, shareMessage, spacedCode,
} from "../../../shared/referrals";
import { claimReferral } from "./actions";
import { ReferralShare } from "./share";

export const dynamic = "force-dynamic";
export const metadata = { title: "Invite friends" };

const formatDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Kigali" });
const RESULTS: Record<string, string> = {
  recorded: "Done. We have recorded who invited you.",
  unavailable: "That code can’t be used. It may be from an old offer, or your account may not be new enough.",
  check: "That doesn’t look like a OneLedger code. Codes have 8 letters and numbers.",
};
const card = "rounded-card border border-border-subtle bg-surface p-4";

function Progress({ label, value, of }: { label: string; value: number; of: number }) {
  return <div>
    <div className="flex justify-between text-sm"><span className="text-text-secondary">{label}</span><span className="tabular-nums text-text-primary">{Math.min(value, of)} of {of}</span></div>
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={of} aria-valuenow={Math.min(value, of)} className="mt-1 h-2 overflow-hidden rounded-full bg-border-subtle">
      <div className="h-full rounded-full bg-accent" style={{ width: `${of ? Math.min(100, (value / of) * 100) : 0}%` }} />
    </div>
  </div>;
}

export default async function ReferralsPage({ searchParams }: { searchParams: Promise<{ code?: string; result?: string }> }) {
  if (process.env.REFERRALS_ENABLED !== "true") notFound();
  const params = await searchParams;
  const code = typeof params.code === "string" ? referralCodeFrom(params.code) : null;
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/settings/referrals${code ? `?code=${code}` : ""}`)}`);
  const { data, error } = await supabase.rpc("my_referral_summary");
  if (error || !data) {
    return <div><PageHeader backHref="/settings" title="Invite friends" /><p role="alert" className={card}>Invitations could not be loaded. Please try again.</p></div>;
  }
  let url: string | null = null;
  try { url = typeof data.code === "string" ? referralUrl(siteUrl(), data.code) : null; } catch { /* sharing unconfigured */ }
  const s = parseReferralSummary(data, url);
  const { offer, invitation } = s;
  const result = params.result ? RESULTS[params.result] : undefined;
  const bonus = offer ? nextMilestone(offer, s.counted) : null;
  const notice = invitation ? invitationText(invitation) : null;

  return <div>
    <PageHeader backHref="/settings" title="Invite friends" subtitle={offer?.credits ? "OneLedger Credits for the friends you bring." : offer ? "Free days for you and the people you bring." : "Bring someone you know to OneLedger."} />
    <div className="flex flex-col gap-4">
      {result ? <p role="status" className={`${card} text-sm`}>{result}</p> : null}

      {invitation && notice ? <section className={card}>
        <h2 className="font-semibold text-text-primary">{notice.title}</h2>
        <p className="mt-1 text-sm text-text-secondary">{notice.detail}</p>
        {invitation.status === "attributed" && invitation.rewards ? <div className="mt-3 flex flex-col gap-3">
          <Progress label="Transactions recorded" value={invitation.transactions} of={invitation.transactionsNeeded} />
          <Progress label="Days used" value={invitation.activeDays} of={invitation.activeDaysNeeded} />
          {invitation.until ? <p className="text-sm text-text-secondary">You have until {formatDate(invitation.until)}.</p> : null}
        </div> : null}
      </section> : null}

      {s.canApply ? <form action={claimReferral} className={`${card} flex flex-col gap-3`}>
        <label className="font-semibold text-text-primary" htmlFor="referral-code">Did someone invite you?</label>
        <p className="text-sm text-text-secondary">{offer?.friendDays ? `Enter their code to earn ${daysOf(offer.friendDays)} of ${rewardPlanLabel(offer.plan)}.` : "Enter their code so we know who to thank."}</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input id="referral-code" name="code" required maxLength={400} defaultValue={code ? spacedCode(code) : ""} placeholder="K7MP 2QXR" autoComplete="off" autoCapitalize="characters" spellCheck={false} className="min-h-11 flex-1 rounded-control border border-border-strong bg-background px-3 font-mono text-text-primary" />
          <button type="submit" className="min-h-11 rounded-control bg-accent px-4 font-medium text-accent-foreground">Use code</button>
        </div>
      </form> : code && !invitation ? <p className={`${card} text-sm`}>This invitation is for people who are new to OneLedger. You can still invite others.</p> : null}

      {s.available && s.code ? <section className={`${card} flex flex-col gap-4`}>
        <div>
          <h2 className="text-lg font-semibold text-text-primary">{offer ? offerTitle(offer) : "Share OneLedger"}</h2>
          <p className="mt-1 text-sm text-text-secondary">{offer?.message ?? (offer ? offerBlurb(offer) : "Pass your invitation to someone who wants to see where their money goes.")}</p>
        </div>
        <ReferralShare url={s.url} code={s.code} text={shareMessage(s)} />
        {offer?.credits ? <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-text-secondary">
          {creditSteps(offer).map(([title, detail]) => <li key={title}>{detail}</li>)}
        </ol> : offer ? <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-text-secondary">
          <li>Share your code or link.</li>
          <li>Your friend joins and adds your code.</li>
          <li>They {qualifyText(offer)}.</li>
          <li>The free days are added. There is nothing to claim.</li>
          {creditsLine(offer) ? <li>{creditsLine(offer)} {CREDITS_USE}</li> : null}
        </ol> : null}
      </section> : <section className={card}>
        <h2 className="font-semibold text-text-primary">No offer running right now</h2>
        <p className="mt-1 text-sm text-text-secondary">When one starts, your code and what you can earn will be here.</p>
      </section>}

      {s.available ? <section className={card}>
        <h2 className="font-semibold text-text-primary">Your friends</h2>
        <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[["Joined", s.joined], ["Getting started", s.waiting], ["Counted", s.counted]].map(([label, n]) => <div key={label} className="flex flex-col-reverse">
            <dt className="text-sm text-text-secondary">{label}</dt><dd className="text-2xl font-semibold tabular-nums text-text-primary">{n}</dd>
          </div>)}
        </dl>
        {s.credits.earned > 0 ? <p className="mt-4 text-sm text-text-secondary"><span className="font-semibold text-text-primary">{creditsOf(s.credits.remaining)} to use.</span>{" "}
          {s.credits.remaining > 0 && s.credits.nextExpiry ? `For statements, reports and more. The next expire on ${formatDate(s.credits.nextExpiry)}.` : `You've earned ${creditsOf(s.credits.earned)} from friends.`}</p> : null}
        {bonus ? <div className="mt-4"><Progress label={`Bonus: ${daysOf(bonus.days)} more at ${bonus.friends} friends`} value={s.counted} of={bonus.friends} /></div> : null}
        <p className="mt-3 text-sm text-text-muted">We never tell you who joined or what they do with their money.</p>
      </section> : null}

      {s.rewards.length ? <section className={card}>
        <h2 className="font-semibold text-text-primary">Free days earned: {earnedDays(s.rewards)}</h2>
        <ul className="mt-2 divide-y divide-border-subtle">
          {s.rewards.map((r) => <li key={r.id} className="py-2"><p className="text-text-primary">{rewardTitle(r)}</p><p className="text-sm text-text-secondary">{rewardState(r, formatDate)}</p></li>)}
        </ul>
      </section> : null}

      {offer ? <details className={card}>
        <summary className="cursor-pointer font-semibold text-text-primary">The rules</summary>
        <ul className="mt-2 flex list-disc flex-col gap-2 pl-5 text-sm text-text-secondary">{offerRules(offer, formatDate).map((rule) => <li key={rule}>{rule}</li>)}</ul>
      </details> : null}
    </div>
  </div>;
}
