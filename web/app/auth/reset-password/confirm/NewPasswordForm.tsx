"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { EyeIcon, EyeOffIcon } from "../../../../components/auth/AuthIcon";
import {
  AUTH_BUTTON,
  AUTH_INPUT,
  AUTH_LABEL,
  AUTH_LINK,
} from "../../../../components/auth/AuthStage";
import {
  MIN_PASSWORD_LENGTH,
  PASSWORD_REQUIREMENT_HINT,
} from "../../../../lib/registration";
import { updatePassword } from "../actions";

export function NewPasswordForm() {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [isPending, startTransition] = useTransition();

  if (done) {
    return (
      <>
        <p role="status" className="rounded-control border border-border-subtle bg-background px-3 py-3 text-sm text-text-primary">
          Password updated.
        </p>
        <Link href="/" className={AUTH_BUTTON}>
          Continue
        </Link>
      </>
    );
  }

  return (
    <>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setError(null);
          startTransition(async () => {
            const result = await updatePassword(password);
            if (!result.ok) {
              setError(result.error);
              return;
            }
            setDone(true);
          });
        }}
      >
        <div className="flex flex-col gap-2">
          <label htmlFor="new-password" className={AUTH_LABEL}>
            New password
          </label>
          <span className="relative flex items-center">
            <input
              id="new-password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={MIN_PASSWORD_LENGTH}
              aria-describedby="reset-password-requirement"
              className={`${AUTH_INPUT} pr-12`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              className="absolute right-1 flex h-11 w-11 items-center justify-center text-text-muted hover:text-text-primary"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOffIcon className="h-5 w-5" /> : <EyeIcon className="h-5 w-5" />}
            </button>
          </span>
          <span id="reset-password-requirement" className="text-xs text-text-muted">
            {PASSWORD_REQUIREMENT_HINT}
          </span>
        </div>
        {error && (
          <p role="alert" className="rounded-control bg-attention-bg px-3 py-2 text-sm text-attention">
            {error}
          </p>
        )}
        <button type="submit" disabled={isPending} className={AUTH_BUTTON}>
          {isPending ? "Saving…" : "Save new password"}
        </button>
      </form>
      <p className="text-center text-sm">
        <Link href="/auth/reset-password" className={AUTH_LINK}>
          Send a new reset link
        </Link>
      </p>
    </>
  );
}
