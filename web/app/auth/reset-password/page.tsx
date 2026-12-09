import { AuthStage } from "../../../components/auth/AuthStage";
import { ResetRequestForm } from "./ResetRequestForm";

export const dynamic = "force-dynamic";

// app/auth/callback sends a reset link it could not use back here with a status.
const LINK_PROBLEMS: Record<string, string> = {
  expired: "That reset link has expired. Send yourself a new one below.",
  invalid: "That reset link could not be used. Send yourself a new one below.",
  missing: "That reset link is incomplete. Send yourself a new one below.",
};

export default async function ResetPasswordRequestPage({
  searchParams,
}: PageProps<"/auth/reset-password">) {
  const { status } = await searchParams;
  const problem = typeof status === "string" && Object.hasOwn(LINK_PROBLEMS, status)
    ? LINK_PROBLEMS[status]
    : null;

  return (
    <AuthStage
      title="Forgot your password?"
      lead="We’ll email you a link to choose a new one."
      pose="seated"
      line="It happens. A new password is one email away."
    >
      <ResetRequestForm problem={problem} />
    </AuthStage>
  );
}
