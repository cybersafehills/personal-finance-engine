import Link from "next/link";
import { AUTH_LINK, AuthStage } from "../../components/auth/AuthStage";
import {
  countdownPhrase,
  countdownTo,
  isPrelaunchHoldActive,
  launchAt,
  launchDateLabel,
} from "../../lib/prelaunch";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

// Where a newly created account lands while the pre-launch hold is on
// (lib/prelaunch.ts): a countdown banner instead of the sign-in page. Public,
// so a person who just signed up (and has no session) can read it.
export default function PrelaunchPage() {
  const launch = launchAt();
  const countdown = countdownTo(launch);
  const held = isPrelaunchHoldActive();
  const dateLabel = launchDateLabel(launch);

  return (
    <AuthStage
      title={held ? "You're on the list." : "We've launched."}
      lead={held
        ? "Your account is saved. OneLedger isn't open for sign-in yet."
        : "OneLedger is open. Sign in to get started."}
      pose="welcome"
      line={held
        ? "We're finishing the apps. We'll email you the moment it's ready."
        : "Your wallets, spending and plans in one place."}
    >
      {held
        ? (
          <div
            role="status"
            data-testid="prelaunch-banner"
            className="flex flex-col gap-3 rounded-card border border-border-subtle bg-surface p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_-16px_rgba(7,20,58,0.18)]"
          >
            <p className="text-sm font-semibold uppercase tracking-wide text-text-muted">
              Launching {dateLabel}
            </p>
            <p
              data-testid="prelaunch-countdown"
              className="text-3xl font-semibold tracking-tight text-text-primary"
            >
              {countdownPhrase(countdown)}
            </p>
            <p className="text-sm text-text-secondary">
              {countdown.days} days, {countdown.hours} hours and{" "}
              {countdown.minutes} minutes. We&apos;ve sent you an email with the
              same news, and there&apos;s nothing else you need to do.
            </p>
          </div>
        )
        : (
          <Link href="/login" className={AUTH_LINK}>
            Sign in
          </Link>
        )}
    </AuthStage>
  );
}
