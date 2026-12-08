import { redirect } from "next/navigation";
import { getAccessState } from "../../lib/console/access";
import { AuthStage } from "../../components/auth/AuthStage";
import { MfaStep } from "./MfaStep";

export const metadata = { title: "Verify your identity" };

export default async function MfaPage() {
  const { state } = await getAccessState();
  if (state.kind === "signed_out") redirect("/login");
  if (state.kind === "not_staff") redirect("/no-access");
  if (state.kind === "ok") redirect("/dashboard");
  return (
    <AuthStage
      title="Verify it’s you."
      lead="Finish signing in with your authenticator app."
      pose="thinking"
      line="Nothing in the console loads until this code is accepted."
    >
      <MfaStep />
    </AuthStage>
  );
}
