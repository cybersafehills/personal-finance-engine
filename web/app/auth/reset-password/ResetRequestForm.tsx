"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { AUTH_BUTTON, AUTH_INPUT, AUTH_LABEL, AUTH_LINK } from "../../../components/auth/AuthStage";
import { requestPasswordReset } from "./actions";

export function ResetRequestForm({ problem }: { problem: string | null }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [isPending, startTransition] = useTransition();

  const backToSignIn = (
    <p className="text-center text-sm">
      <Link href="/login" className={AUTH_LINK}>
        Back to sign in
      </Link>
    </p>
  );

  if (sent) {
    return (
      <>
        <p role="status" className="rounded-control border border-border-subtle bg-background px-3 py-3 text-sm text-text-primary">
          If an account exists for <span className="break-all font-semibold">{email}</span>, we’ve sent it a
          password reset link. Check your email.
        </p>
        {backToSignIn}
      </>
    );
  }

  return (
    <>
      {problem && (
        <p role="alert" className="rounded-control bg-attention-bg px-3 py-2 text-sm text-attention">
          {problem}
        </p>
      )}
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setError(null);
          startTransition(async () => {
            const result = await requestPasswordReset(email);
            if (!result.ok) {
              setError(result.error);
              return;
            }
            setSent(true);
          });
        }}
      >
        <label className="flex flex-col gap-2">
          <span className={AUTH_LABEL}>Email</span>
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            className={AUTH_INPUT}
            placeholder="you@example.com"
          />
        </label>
        {error && (
          <p role="alert" className="rounded-control bg-attention-bg px-3 py-2 text-sm text-attention">
            {error}
          </p>
        )}
        <button type="submit" disabled={isPending} className={AUTH_BUTTON}>
          {isPending ? "Sending…" : "Send reset link"}
        </button>
      </form>
      {backToSignIn}
    </>
  );
}
