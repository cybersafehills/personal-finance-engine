"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { EyeIcon, EyeOffIcon, LockIcon, MailIcon } from "../../components/auth/AuthIcon";
import styles from "../../components/auth/AuthForm.module.css";
import { signIn } from "./actions";

export function LoginForm({ next }: { next: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        startTransition(async () => {
          const result = await signIn(email, password, next);
          if (!result.ok) setError(result.error);
        });
      }}
    >
      <label className={styles.field}>
        <span className={styles.label}>Email</span>
        <span className={styles.inputWrap}>
          <MailIcon className={styles.icon} />
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            className={styles.input}
            placeholder="you@example.com"
          />
        </span>
      </label>

      <label className={styles.field}>
        <span className={styles.label}>Password</span>
        <span className={styles.inputWrap}>
          <LockIcon className={styles.icon} />
          <input
            type={showPassword ? "text" : "password"}
            aria-label="Password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            className={styles.input}
          />
          <button
            type="button"
            onClick={() => setShowPassword((visible) => !visible)}
            className={styles.toggle}
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
          >
            {showPassword ? <EyeOffIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
          </button>
        </span>
      </label>

      <button
        type="submit"
        disabled={isPending}
        className={styles.submit}
      >
        {isPending && (
          <span
            aria-hidden
            className={styles.spinner}
          />
        )}
        {isPending ? "Signing in…" : "Sign in"}
      </button>

      <Link
        href="/auth/reset-password"
        className={styles.recovery}
      >
        Forgot your password?
      </Link>

      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </form>
  );
}
