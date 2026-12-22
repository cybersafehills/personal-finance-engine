import Link from "next/link";
import { notFound } from "next/navigation";
import { supabaseSession } from "../../../lib/supabase-session-server";
import { hashToken } from "../../../lib/credentials";
import { AUTH_BUTTON, AUTH_LINK, AuthStage } from "../../../components/auth/AuthStage";
import { AcceptInviteButton } from "./AcceptInviteButton";

export const dynamic = "force-dynamic";

const ROLE_LABELS: Record<string, string> = {
  admin: "an admin",
  member: "a member",
  viewer: "a viewer",
};

export default async function InvitePage({
  params,
}: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const tokenHash = await hashToken(token);

  const supabase = await supabaseSession();
  const { data: preview } = await supabase
    .rpc("invite_preview", { p_token_hash: tokenHash })
    .returns<{ workspace_name: string; role: string; valid: boolean }[]>()
    .maybeSingle();

  if (!preview) notFound();

  const nextPath = `/invite/${token}`;

  if (!preview.valid) {
    return (
      <AuthStage
        title="Invite no longer valid."
        lead={`This invite to ${preview.workspace_name} has expired or was already used. Ask whoever sent it for a new one.`}
        pose="spending-review"
        line="Invites last a limited time and work once."
      >
        <Link href="/login" className={AUTH_BUTTON}>
          Sign in
        </Link>
      </AuthStage>
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <AuthStage
      title={`Join ${preview.workspace_name}.`}
      lead={`You've been invited to join as ${ROLE_LABELS[preview.role] ?? preview.role}.`}
      pose="welcome"
      line="A shared Space for your money."
    >
      {user ? (
        <AcceptInviteButton token={token} />
      ) : (
        <div className="flex flex-col items-center gap-3">
          <Link href={`/login?next=${encodeURIComponent(nextPath)}`} className={AUTH_BUTTON}>
            Sign in
          </Link>
          <Link href={`/signup?next=${encodeURIComponent(nextPath)}`} className={AUTH_LINK}>
            Create an account
          </Link>
        </div>
      )}
    </AuthStage>
  );
}
