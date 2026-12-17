// Creating an account: what both looks of the screen (plain and journey) share.
import { router } from "expo-router";
import { useState } from "react";

import { useSession } from "@/features/auth/SessionProvider";
import { validateRegistration } from "@/features/auth/registration";
import { useLock } from "@/features/lock/LockProvider";
import { withTimeout } from "@/lib/with-timeout";

export function useSignUp() {
  const { signUp } = useSession();
  const { releaseAfterSignIn } = useLock();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    const checked = validateRegistration(email, password);
    setEmailError(checked.emailError);
    setPasswordError(checked.passwordError);
    setProblem(null);
    if (checked.emailError || checked.passwordError) return;
    setBusy(true);
    try {
      const result = await withTimeout(() => signUp(checked.email, password));
      if (!result.ok) return setProblem(result.message);
      setPassword("");
      // With confirmations off the session is already here and the navigator moves on by itself.
      if (result.needsCode) router.push({ pathname: "/verify-email", params: { email: checked.email } });
      else releaseAfterSignIn();
    } catch {
      setProblem("Couldn't finish creating your account. Check your email before trying again, in case a code was sent.");
    } finally { setBusy(false); }
  }

  return { email, setEmail, password, setPassword, emailError, passwordError, problem, busy, submit };
}
