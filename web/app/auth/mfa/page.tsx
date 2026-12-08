import Link from "next/link";
import { redirect } from "next/navigation";
import { AUTH_LINK, AuthStage } from "../../../components/auth/AuthStage";
import { MfaChallenge } from "../../../components/MfaChallenge";
import { signOut } from "../../login/actions";
import { internalRedirectPath } from "../../../lib/internal-redirect";
import { supabaseSession } from "../../../lib/supabase-session-server";

export const dynamic = "force-dynamic";

export default async function MfaPage(
  { searchParams }: { searchParams: Promise<{ next?: string | string[] }> },
) {
  const { next } = await searchParams;
  const safeNext = internalRedirectPath(typeof next === "string" ? next : null);
  const supabase = await supabaseSession();
  const [{ data: factors }, { data: assurance }] = await Promise.all([
    supabase.auth.mfa.listFactors(),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);

  if (assurance?.currentLevel === "aal2") redirect(safeNext);

  const totp = (factors?.totp ?? []).map((factor) => ({
    id: factor.id,
    name: factor.friendly_name ?? "Authenticator app",
  }));
  if (totp.length === 0) redirect("/settings/security");

  return (
    <AuthStage
      title="One more check."
      lead="Enter the 6-digit code from your authenticator app."
      pose="thinking"
      line="You turned on two-step verification. This is it working."
    >
      <MfaChallenge factors={totp} next={safeNext} />
      <div className="flex flex-wrap items-center justify-center gap-x-6">
        {safeNext !== "/" && (
          <Link href={safeNext} className={`inline-flex min-h-11 items-center text-sm ${AUTH_LINK}`}>
            Go back without confirming
          </Link>
        )}
        <form action={signOut}>
          <button type="submit" className={`min-h-11 text-sm ${AUTH_LINK}`}>Sign out</button>
        </form>
      </div>
    </AuthStage>
  );
}
