import Link from "next/link";
import { AUTH_LINK, AuthStage } from "../../components/auth/AuthStage";
import { internalRedirectPath } from "../../lib/internal-redirect";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: PageProps<"/login">) {
  const { next, two_step: twoStep } = await searchParams;
  const nextPath = internalRedirectPath(typeof next === "string" ? next : null);

  return (
    <AuthStage
      title="Welcome back."
      lead="Sign in to your OneLedger account."
      pose="welcome"
      line="Your wallets, spending and plans in one place."
    >
      {twoStep === "off" && (
        <p role="status" className="rounded-control border border-border-strong p-3 text-sm text-text-secondary">
          Two-step verification is off. Sign in with your password, then set it up again.
        </p>
      )}
      <LoginForm next={nextPath} />
      <p className="text-center text-sm text-text-muted">
        New to OneLedger?{" "}
        <Link href="/signup" className={AUTH_LINK}>
          Create an account
        </Link>
      </p>
      <p className="text-center text-sm text-text-muted">
        <Link href="/legal/privacy" className={AUTH_LINK}>
          Privacy Policy
        </Link>
        {" · "}
        <Link href="/legal/terms" className={AUTH_LINK}>
          Terms of Use
        </Link>
      </p>
    </AuthStage>
  );
}
