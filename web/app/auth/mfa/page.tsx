import { redirect } from "next/navigation";
import { CONTACT_EMAIL } from "../../../shared/company";
import { AUTH_LINK, AuthStage } from "../../../components/auth/AuthStage";
import { MfaChallenge } from "../../../components/MfaChallenge";
import { SupportResetNotice } from "../../../components/SupportResetNotice";
import { supabaseServer } from "../../../lib/supabase-server";
import { RecoveryCodeForm } from "../../../components/RecoveryCodeForm";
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

  // Shown only when Support has approved a reset for this account.
  const { data: { user } } = await supabase.auth.getUser();
  const resetApproved = user
    ? (await supabaseServer().rpc("mfa_reset_available", { p_user: user.id })).data === true
    : false;

  return (
    <AuthStage
      title="One more check."
      lead="Enter the 6-digit code from your authenticator app."
      pose="thinking"
      line="You turned on two-step verification. This is it working."
    >
      {resetApproved && <SupportResetNotice />}
      <MfaChallenge factors={totp} next={safeNext} />
      <RecoveryCodeForm supportEmail={process.env.SUPPORT_EMAIL || CONTACT_EMAIL} />
      <div className="flex flex-wrap items-center justify-center gap-x-6">
        <form action={signOut}>
          <button type="submit" className={`min-h-11 text-sm ${AUTH_LINK}`}>Sign out</button>
        </form>
      </div>
    </AuthStage>
  );
}
