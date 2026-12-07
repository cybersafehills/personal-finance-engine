"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { EyeIcon, EyeOffIcon } from "../../components/auth/AuthIcon";
import { AUTH_BUTTON, AUTH_INPUT, AUTH_LABEL, AUTH_LINK } from "../../components/auth/AuthStage";
import { signIn } from "./actions";

export function LoginForm({ next }: { next: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        startTransition(async () => {
          const result = await signIn(email, password, next);
          if (!result.ok) setError(result.error);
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

      <label className="flex flex-col gap-2">
        <span className={AUTH_LABEL}>Password</span>
        <span className="relative flex items-center">
          <input
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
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
      </label>

      <Link href="/auth/reset-password" className={`-mt-1 self-end py-1 text-sm ${AUTH_LINK}`}>
        Forgot password?
      </Link>

      {error && (
        <p role="alert" className="rounded-control bg-attention-bg px-3 py-2 text-sm text-attention">
          {error}
        </p>
      )}

      <button type="submit" disabled={isPending} className={AUTH_BUTTON}>
        {isPending && (
          <span aria-hidden className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
        )}
        {isPending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
