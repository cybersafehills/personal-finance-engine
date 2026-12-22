"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { EyeIcon, EyeOffIcon } from "../../components/auth/AuthIcon";
import { AUTH_BUTTON, AUTH_INPUT, AUTH_LABEL } from "../../components/auth/AuthStage";
import {
  MIN_PASSWORD_LENGTH,
  PASSWORD_REQUIREMENT_HINT,
} from "../../lib/registration";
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

export function SignUpForm({ next, handoff = "" }: { next: string; handoff?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const strength = useMemo(() => passwordStrength(password), [password]);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        if (confirm !== password) {
          setError("The two passwords don't match. Check them and try again.");
          return;
        }
        startTransition(async () => {
          const result = await signUp(email, password, next, handoff);
          if (!result.ok) {
            setError(result.error);
            return;
          }
          if ("prelaunch" in result) {
            router.push("/prelaunch");
          } else if (result.needsConfirmation) {
            router.push("/verify-email");
          } else {
            router.push(next || "/");
          }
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

      <div className="flex flex-col gap-2 text-sm">
        <label htmlFor="signup-password" className={AUTH_LABEL}>
          Password
        </label>
        <span className="relative flex items-center">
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

        {password
          ? (
            <div className="flex items-center gap-2" aria-hidden>
              <div className="flex h-1 flex-1 gap-1">
                {[1, 2, 3].map((step) => (
                  <span
                    key={step}
                    className={`h-full flex-1 rounded-full transition-colors ${
                      step <= strength.level
                        ? strength.level === 1
                          ? "bg-attention"
                          : strength.level === 2
                          ? "bg-accent"
                          : "bg-money-positive"
                        : "bg-border-subtle"
                    }`}
                  />
                ))}
              </div>
              <span className="text-xs font-medium text-text-muted">{strength.label}</span>
            </div>
          )
          : null}

        <span id="password-requirement" className="text-xs text-text-muted">
          {PASSWORD_REQUIREMENT_HINT} You can paste from a password manager.
        </span>
      </div>

      <div className="flex flex-col gap-2 text-sm">
        <label htmlFor="signup-confirm-password" className={AUTH_LABEL}>
          Confirm password
        </label>
        <input
          id="signup-confirm-password"
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          required
          maxLength={256}
          className={AUTH_INPUT}
        />
      </div>

      {error && (
        <p role="alert" className="rounded-control bg-attention-bg px-3 py-2 text-sm text-attention">
          {error}
        </p>
      )}

      <button type="submit" disabled={isPending} className={AUTH_BUTTON}>
        {isPending && (
          <span aria-hidden className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
        )}
        {isPending ? "Creating account…" : "Create account"}
      </button>
    </form>
  );
}
