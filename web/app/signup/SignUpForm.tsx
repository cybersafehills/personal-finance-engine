"use client";

import { conversion } from "../../lib/conversion-client";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { EyeIcon, EyeOffIcon, LockIcon, MailIcon } from "../../components/auth/AuthIcon";
import {
  MIN_PASSWORD_LENGTH,
  PASSWORD_REQUIREMENT_HINT,
} from "../../lib/registration";
import styles from "../../components/auth/AuthForm.module.css";
import { signUp } from "./actions";

function passwordStrength(password: string): { label: string; level: 0 | 1 | 2 | 3 } {
  if (!password) return { label: "", level: 0 };
  let score = 0;
  if (password.length >= MIN_PASSWORD_LENGTH) score++;
  if (password.length >= 12) score++;
  if (/[0-9]/.test(password) && /[A-Za-z]/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;
  if (score <= 1) return { label: "Weak", level: 1 };
  if (score <= 2) return { label: "Okay", level: 2 };
  return { label: "Strong", level: 3 };
}

export function SignUpForm({ next }: { next: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const strength = useMemo(() => passwordStrength(password), [password]);

  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        startTransition(async () => {
          const result = await signUp(email, password, next);
          if (!result.ok) {
            setError(result.error);
            return;
          }
          conversion("registration_accepted");
          if (result.needsConfirmation) {
            router.push("/verify-email");
          } else {
            router.push(next || "/");
          }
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

      <div className={styles.field}>
        <label htmlFor="signup-password" className={styles.label}>
          Password
        </label>
        <span className={styles.inputWrap}>
          <LockIcon className={styles.icon} />
          <input
            id="signup-password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            minLength={MIN_PASSWORD_LENGTH}
            maxLength={256}
            aria-describedby="password-requirement"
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

        {password
          ? (
            <div className={styles.strengthRow} aria-hidden>
              <div className={styles.strengthTrack}>
                {[1, 2, 3].map((step) => (
                  <span
                    key={step}
                    className={styles.strengthSegment}
                    data-filled={step <= strength.level}
                    data-level={strength.level}
                  />
                ))}
              </div>
              <span className={styles.strengthLabel}>{strength.label}</span>
            </div>
          )
          : null}

        <span id="password-requirement" className={styles.hint}>
          {PASSWORD_REQUIREMENT_HINT} You can paste from a password manager.
        </span>
      </div>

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
        {isPending ? "Creating account…" : "Create account"}
      </button>

      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}

      <p className={styles.privacy}>
        Your financial data belongs to you. OneLedger never sells it.
      </p>
    </form>
  );
}
