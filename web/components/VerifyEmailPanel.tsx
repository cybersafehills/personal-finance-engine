"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  resendVerificationEmail,
  verifySignupCode,
} from "../app/verify-email/actions";
import { AlertIcon } from "./auth/AuthIcon";
import { AUTH_BUTTON, AUTH_INPUT, AUTH_LABEL, AUTH_LINK } from "./auth/AuthStage";
import { CodeInput } from "./auth/CodeInput";
import { isSignupCode, SIGNUP_CODE_LENGTH, SIGNUP_CODE_MAX } from "../lib/registration";

type VerificationStatus = "expired" | "invalid" | "missing" | null;

function statusMessage(status: VerificationStatus): string | null {
  if (status === "expired") {
    return "That verification link has expired. Request a fresh link below.";
  }
  if (status === "invalid") {
    return "That link is no longer available. It may already have been used. Try signing in or request a fresh link.";
  }
  if (status === "missing") {
    return "The verification link is incomplete. Request a fresh link below.";
  }
  return null;
}

export function VerifyEmailPanel({
  email,
  initialNow,
  initialResendAvailableAt,
  status,
}: {
  email: string | null;
  initialNow: number;
  initialResendAvailableAt: number;
  status: VerificationStatus;
}) {
  const [resendAvailableAt, setResendAvailableAt] = useState(
    initialResendAvailableAt,
  );
  const [now, setNow] = useState(initialNow);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const router = useRouter();
  const [typedEmail, setTypedEmail] = useState("");
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [isVerifying, startVerify] = useTransition();

  useEffect(() => {
    if (resendAvailableAt <= Date.now()) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [resendAvailableAt]);

  const secondsRemaining = Math.max(
    0,
    Math.ceil((resendAvailableAt - now) / 1000),
  );
  const callbackMessage = statusMessage(status);

  return (
    <div className="flex flex-col gap-4">
      {email && (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setCodeError(null);
            startVerify(async () => {
              const result = await verifySignupCode(code);
              // Success redirects server-side; we only get here on failure.
              setCodeError(result.error);
            });
          }}
        >
          <CodeInput
            id="verify-code"
            label="Verification code"
            length={SIGNUP_CODE_LENGTH}
            maxLength={SIGNUP_CODE_MAX}
            value={code}
            onChange={setCode}
          />
          {codeError && (
            <p role="alert" className="text-sm text-attention">
              {codeError}
            </p>
          )}
          <button type="submit" disabled={isVerifying || !isSignupCode(code)} className={AUTH_BUTTON}>
            {isVerifying ? "Verifying…" : "Confirm email"}
          </button>
        </form>
      )}

      {callbackMessage && (
        <p role="alert" className="flex items-start gap-2 rounded-control bg-attention-bg p-3 text-sm text-attention">
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{callbackMessage}</span>
        </p>
      )}
      {notice && (
        <p role="status" className="text-center text-sm font-medium text-accent">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="text-center text-sm text-attention">
          {error}
        </p>
      )}

      <div className="flex flex-col items-center gap-1 text-sm">
        {email
          ? (
            <button
              type="button"
              disabled={isPending || secondsRemaining > 0}
              onClick={() => {
                setNotice(null);
                setError(null);
                startTransition(async () => {
                  const result = await resendVerificationEmail();
                  if (!result.ok) {
                    setError(result.error);
                    if (result.resendAvailableAt) {
                      setResendAvailableAt(result.resendAvailableAt);
                      setNow(Date.now());
                    }
                    return;
                  }
                  setResendAvailableAt(result.resendAvailableAt);
                  setNow(Date.now());
                  setNotice("A fresh verification email is on its way.");
                });
              }}
              className="min-h-11 font-semibold text-accent underline underline-offset-4 disabled:font-normal disabled:text-text-muted disabled:no-underline"
            >
              {isPending
                ? "Sending…"
                : secondsRemaining > 0
                ? `You can ask for a new email in ${secondsRemaining}s`
                : "Send a new email"}
            </button>
          )
          : (
            <form
              className="flex w-full flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                setNotice(null);
                setError(null);
                startTransition(async () => {
                  const result = await resendVerificationEmail(typedEmail);
                  if (!result.ok) {
                    setError(result.error);
                    return;
                  }
                  setResendAvailableAt(result.resendAvailableAt);
                  setNow(Date.now());
                  setNotice("A fresh verification email is on its way.");
                  router.refresh();
                });
              }}
            >
              <label htmlFor="verify-email-address" className={AUTH_LABEL}>
                Email address you signed up with
              </label>
              <input
                id="verify-email-address"
                type="email"
                autoComplete="email"
                required
                value={typedEmail}
                onChange={(event) => setTypedEmail(event.target.value)}
                className={AUTH_INPUT}
                placeholder="you@example.com"
              />
              <button type="submit" disabled={isPending} className={AUTH_BUTTON}>
                {isPending ? "Sending…" : "Send me a new email"}
              </button>
              <Link href="/signup" className={`inline-flex min-h-11 items-center justify-center ${AUTH_LINK}`}>
                Return to sign up
              </Link>
            </form>
          )}

        <Link href="/signup" className={`inline-flex min-h-11 items-center ${AUTH_LINK}`}>
          Use a different email
        </Link>
        <Link href="/login" className="inline-flex min-h-11 items-center text-text-muted hover:text-text-primary">
          Already verified? Sign in
        </Link>
      </div>
    </div>
  );
}
