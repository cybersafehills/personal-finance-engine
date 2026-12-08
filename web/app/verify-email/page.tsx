import { cookies } from "next/headers";
import { AuthStage } from "../../components/auth/AuthStage";
import { VerifyEmailPanel } from "../../components/VerifyEmailPanel";
import {
  decodePendingValue,
  PENDING_VERIFICATION_EMAIL_COOKIE,
  VERIFICATION_RESEND_AT_COOKIE,
  VERIFICATION_RESEND_COOLDOWN_SECONDS,
} from "../../lib/pending-verification";
import { SIGNUP_CODE_LENGTH } from "../../lib/registration";

export const dynamic = "force-dynamic";

const STATUSES = new Set(["expired", "invalid", "missing"]);

export default async function VerifyEmailPage({
  searchParams,
}: PageProps<"/verify-email">) {
  const cookieStore = await cookies();
  const query = await searchParams;
  const rawStatus = typeof query.status === "string" ? query.status : null;
  const status = STATUSES.has(rawStatus ?? "")
    ? (rawStatus as "expired" | "invalid" | "missing")
    : null;
  const email = decodePendingValue(
    cookieStore.get(PENDING_VERIFICATION_EMAIL_COOKIE)?.value,
  );
  const parsedResendAt = Number(
    cookieStore.get(VERIFICATION_RESEND_AT_COOKIE)?.value ?? 0,
  );

  return (
    <AuthStage
      title="Check your email."
      lead={email
        ? (
          <>
            We sent an email to{" "}
            <strong className="font-semibold text-text-primary">{email}</strong>. Tap the link in it,
            or type its {SIGNUP_CODE_LENGTH}-digit code here if it shows one.
          </>
        )
        : "Open the verification email from OneLedger to continue."}
      pose="spending-review"
      line="This confirms the address is yours before anything is saved to it."
    >
      <VerifyEmailPanel
        email={email}
        initialNow={Number.isFinite(parsedResendAt) && parsedResendAt > 0
          ? parsedResendAt - VERIFICATION_RESEND_COOLDOWN_SECONDS * 1000
          : 0}
        initialResendAvailableAt={Number.isFinite(parsedResendAt)
          ? parsedResendAt
          : 0}
        status={status}
      />
    </AuthStage>
  );
}
