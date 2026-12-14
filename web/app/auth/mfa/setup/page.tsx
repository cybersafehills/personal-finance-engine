import { redirect } from "next/navigation";
import { AUTH_LINK, AuthStage } from "../../../../components/auth/AuthStage";
import { ReenrollSetup } from "../../../../components/ReenrollSetup";
import { supabaseSession } from "../../../../lib/supabase-session-server";
import { signOut } from "../../../login/actions";

export const dynamic = "force-dynamic";

// Where a recovered account lands until two-step verification is on again. It
// reads nothing but the auth session, because the database refuses the rest.
export default async function MfaSetupPage() {
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (user.app_metadata?.mfa_reenroll !== true) redirect("/");
  // A verified authenticator only needs its code.
  if (user.factors?.some((f) => f.status === "verified")) redirect("/auth/mfa");

  return (
    <AuthStage
      title="Turn two-step back on."
      lead="Your account was recovered. Set up an authenticator app to open it again."
      pose="thinking"
      line="Your data stays closed until this is done."
    >
      <ReenrollSetup />
      <div className="flex justify-center">
        <form action={signOut}>
          <button type="submit" className={`min-h-11 text-sm ${AUTH_LINK}`}>Sign out</button>
        </form>
      </div>
    </AuthStage>
  );
}
