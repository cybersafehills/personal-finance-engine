import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { supabaseSession } from "../../../lib/supabase-session-server";
import { daysOf, parseOffer, qualifyText, REFERRAL_CODE, rewardPlanLabel, spacedCode } from "../../../shared/referrals";

export const dynamic = "force-dynamic";
// The card a chat app shows for a shared invitation. It names no code or person, and no offer, which can change.
const PREVIEW = { title: "You’re invited to OneLedger", description: "All your money in one place: mobile money, bank and cash.", images: [{ url: "/brand/oneledger/invite-card.png", width: 1200, height: 630, alt: "You’re invited to OneLedger" }] };
// Chat apps need the picture's full address; SITE_URL is the public origin (see .env.local.example).
const base = (() => { try { const u = new URL(process.env.SITE_URL ?? ""); return u.protocol === "https:" ? new URL(u.origin) : undefined; } catch { return undefined; } })();
export const metadata = {
  metadataBase: base, title: "Join OneLedger", robots: { index: false, follow: false }, referrer: "no-referrer" as const,
  openGraph: { ...PREVIEW, siteName: "OneLedger", type: "website" as const },
  twitter: { card: "summary_large_image" as const, ...PREVIEW },
};

// Says what the running offer is, never whose code this is or whether it exists.
export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  // People retype short codes in lower case; the long ones are lower case already.
  const code = raw.length === 8 ? raw.toUpperCase() : raw;
  if (process.env.REFERRALS_ENABLED !== "true" || !REFERRAL_CODE.test(code)) notFound();
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect(`/settings/referrals?code=${code}`);
  const { data } = await supabase.rpc("referral_public_offer");
  const offer = parseOffer(data);
  const next = encodeURIComponent(`/settings/referrals?code=${code}`);
  return <main className="mx-auto flex max-w-md flex-col gap-5 px-5 py-12">
    <h1 className="text-2xl font-semibold text-text-primary">You’re invited to OneLedger</h1>
    <p className="text-text-secondary">See all your money in one place: mobile money, bank and cash.</p>
    {offer?.friendDays ? <section className="rounded-card border border-border-subtle bg-surface p-4">
      <h2 className="text-lg font-semibold text-text-primary">{daysOf(offer.friendDays)} of {rewardPlanLabel(offer.plan)}, free</h2>
      <p className="mt-1 text-sm text-text-secondary">Add the code below within {daysOf(offer.claimWindowDays)} of joining, then {qualifyText(offer)}. The free days are added for you.</p>
    </section> : null}
    {code.length === 8 ? <div className="rounded-control border border-dashed border-border-strong px-4 py-3 text-center">
      <p className="text-sm text-text-secondary">Your friend’s code</p>
      <p className="select-all font-mono text-2xl font-semibold tracking-widest text-text-primary">{spacedCode(code)}</p>
    </div> : null}
    <Link className="flex min-h-11 items-center justify-center rounded-control bg-accent px-4 font-medium text-accent-foreground" href={`/signup?next=${next}`}>Create an account</Link>
    <Link className="flex min-h-11 items-center justify-center rounded-control border border-border-strong px-4 font-medium text-text-primary" href={`/login?next=${next}`}>Sign in</Link>
    <p className="text-sm text-text-muted">Already have the OneLedger app? <a className="text-accent underline" href={`oneledger://referrals?code=${code}`}>Open it with this code</a>, or enter the code under More, then Invite friends.</p>
  </main>;
}
