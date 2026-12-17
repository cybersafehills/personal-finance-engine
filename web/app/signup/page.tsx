import { handoffQuery } from "../../shared/growth-profile";
import Link from "next/link";
import { AUTH_LINK, AuthStage } from "../../components/auth/AuthStage";
import { internalRedirectPath } from "../../lib/internal-redirect";
import { SignUpForm } from "./SignUpForm";

export const dynamic = "force-dynamic";

// Only claims the product can stand behind: this used to say "encrypted end to
// end", which it is not (the server reads the ledger to categorise it).
const POINTS = [
  "Mobile money, bank and cash accounts in one place",
  "No card needed to sign up",
  "We don’t sell your data",
];

export default async function SignUpPage({
  searchParams,
}: PageProps<"/signup">) {
  const params = await searchParams;
  const { next } = params;
  const handoff = handoffQuery(params);
  const nextPath = internalRedirectPath(typeof next === "string" ? next : null);

  return (
    <AuthStage
      title="Create your account."
      lead="It takes an email and a password."
      pose="guide"
      line="Start with one wallet. Add the rest at your own pace."
      points={POINTS}
    >
      <SignUpForm next={nextPath} handoff={handoff} />
      <p className="text-center text-sm text-text-muted">
        Already have an account?{" "}
        <Link href="/login" className={AUTH_LINK}>
          Sign in
        </Link>
      </p>
      <p className="text-center text-sm text-text-muted">
        How we handle your information:{" "}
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
