import { ConfirmEmailPanel } from "../../../components/ConfirmEmailPanel";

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
    <div className="flex flex-col gap-6">
      <ConfirmEmailPanel tokenHash={type === "email" ? tokenHash : null} />
    </div>
  );
}
