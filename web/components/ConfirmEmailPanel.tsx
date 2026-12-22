"use client";

import Link from "next/link";
import { useTransition } from "react";
import { confirmSignupEmail } from "../app/auth/confirm/actions";
import { AUTH_BUTTON } from "./auth/AuthStage";

export function ConfirmEmailPanel({
  tokenHash,
}: {
  tokenHash: string | null;
}) {
  const [isPending, startTransition] = useTransition();

  if (!tokenHash) {
    return (
      <Link href="/verify-email" className={AUTH_BUTTON}>
        Request a fresh link
      </Link>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-center text-sm text-text-muted">
        Tap the button to finish. Asking for a tap, rather than verifying the instant this page loads,
        stops your email provider&apos;s link scanners from using the link up before you see it.
      </p>
      <button
        type="button"
        disabled={isPending}
        onClick={() => startTransition(() => confirmSignupEmail(tokenHash))}
        className={AUTH_BUTTON}
      >
        {isPending && (
          <span aria-hidden className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
        )}
        {isPending ? "Confirming…" : "Confirm my email"}
      </button>
    </div>
  );
}
