import { ConfirmEmailPanel } from "../../../components/ConfirmEmailPanel";
import { AuthStage } from "../../../components/auth/AuthStage";

export const dynamic = "force-dynamic";

// Landing spot for the signup-confirmation email link. Renders only - see
// actions.ts for why the actual verifyOtp call waits for a button click
// rather than running here on page load.
export default async function AuthConfirmPage({
  searchParams,
}: PageProps<"/auth/confirm">) {
  const query = await searchParams;
  const tokenHash = typeof query.token_hash === "string" && query.token_hash
    ? query.token_hash
    : null;
  const type = typeof query.type === "string" ? query.type : null;

  return (
    <AuthStage
      title={tokenHash && type === "email" ? "Confirm your email." : "This link is incomplete."}
      lead={tokenHash && type === "email"
        ? "One tap finishes verifying your address."
        : "Part of the confirmation link is missing, so we can't verify your address from it."}
      pose="spending-review"
      line="This confirms the address is yours before anything is saved to it."
    >
      <ConfirmEmailPanel tokenHash={type === "email" ? tokenHash : null} />
    </AuthStage>
  );
}
