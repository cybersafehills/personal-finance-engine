import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { supabaseSession } from "../../../lib/supabase-session-server";
import { siteUrl } from "../../../lib/site-url";
import { referralUrl, REFERRAL_CODE } from "../../../lib/referrals/links";
import { claimReferral } from "./actions";
import { ReferralShare } from "./share";

export const dynamic = "force-dynamic";
type Summary = { available: boolean; campaign?: string; code?: string; history?: { status: string; count: number }[] };
export default async function ReferralsPage({ searchParams }: { searchParams: Promise<{ code?: string; result?: string }> }) {
  if (process.env.REFERRALS_ENABLED !== "true") notFound();
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=%2Fsettings%2Freferrals");
  const params = await searchParams;
  const code = typeof params.code === "string" && REFERRAL_CODE.test(params.code) ? params.code : null;
  const { data, error } = await supabase.rpc("my_referral_summary");
  const summary = data as Summary | null;
  let url: string | null = null;
  try { url = summary?.code ? referralUrl(siteUrl(), summary.code) : null; } catch { /* sharing unconfigured */ }
  return <main className="mx-auto flex max-w-lg flex-col gap-5 py-6">
    <h1 className="text-2xl font-semibold text-text-primary">Invite friends</h1>
    <p className="text-sm text-text-secondary">Share OneLedger with someone you know. Referral rewards are not active; inviting someone does not earn credits or change your subscription.</p>
    {params.result ? <p role="status">{params.result === "recorded" ? "Your referral was recorded." : "This referral cannot be applied. It may be inactive or your account may not be eligible."}</p> : null}
    {code ? <form action={claimReferral} className="rounded-card border border-border-subtle p-4">
      <input type="hidden" name="code" value={code} />
      <p className="mb-3 text-sm">Apply this invitation to your verified account? Invitations are eligible within seven days of account creation.</p>
      <button className="min-h-11 rounded-button bg-accent px-4 text-on-accent" type="submit">Apply invitation</button>
    </form> : null}
    {error ? <p role="alert">Invitations could not be loaded. Please try again.</p> : !summary?.available ? <p>No referral campaign is currently available.</p> : <>
      <h2 className="font-semibold">{summary.campaign}</h2>
      {url ? <ReferralShare url={url} /> : <p>Sharing links are not configured yet.</p>}
      <h2 className="font-semibold">Your invitations</h2>
      <ul className="text-sm">{summary.history?.map(row => <li key={row.status}>{row.status}: {row.count}</li>)}</ul>
      {!summary.history?.length ? <p className="text-sm text-text-muted">No invitations recorded yet.</p> : null}
    </>}
    <Link className="text-accent underline" href="/settings">Back to settings</Link>
  </main>;
}
