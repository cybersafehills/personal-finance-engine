import Link from "next/link";
import { AUTH_LINK, AuthStage } from "../../components/auth/AuthStage";
import { internalRedirectPath } from "../../lib/internal-redirect";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: PageProps<"/login">) {
  const { next } = await searchParams;
  const nextPath = internalRedirectPath(typeof next === "string" ? next : null);

  return (
    <AuthStage
      title="Welcome back."
      lead="Sign in to your OneLedger account."
      pose="welcome"
      line="Your wallets, spending and plans in one place."
    >
      <LoginForm next={nextPath} />
      <p className="text-center text-sm text-text-muted">
        New to OneLedger?{" "}
        <Link href="/signup" className={AUTH_LINK}>
          Create an account
        </Link>
      </p>
    </AuthStage>
  );
}
