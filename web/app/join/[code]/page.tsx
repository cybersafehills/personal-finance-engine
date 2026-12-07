import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { supabaseSession } from "../../../lib/supabase-session-server";
import { REFERRAL_CODE } from "../../../lib/referrals/links";
export const dynamic = "force-dynamic";
export const metadata = { title: "Join OneLedger", robots: { index: false, follow: false }, referrer: "no-referrer" as const };
export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (process.env.REFERRALS_ENABLED !== "true" || !REFERRAL_CODE.test(code)) notFound();
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect(`/settings/referrals?code=${code}`);
  const next = encodeURIComponent(`/settings/referrals?code=${code}`);
  return <main className="mx-auto flex max-w-md flex-col gap-5 px-5 py-12">
    <h1 className="text-2xl font-semibold">You’re invited to OneLedger</h1>
    <p>One place to understand your money. Create and verify your account, then apply this invitation. Referral rewards are not currently available.</p>
    <Link className="min-h-11 text-accent underline" href={`/signup?next=${next}`}>Create an account</Link>
    <Link className="min-h-11 text-accent underline" href={`/login?next=${next}`}>Sign in</Link>
  </main>;
}
