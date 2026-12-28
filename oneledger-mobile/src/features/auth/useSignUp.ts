// Creating an account: what both looks of the screen (plain and journey) share.
import { router } from "expo-router";
import { useState } from "react";

import { useSession } from "@/features/auth/SessionProvider";
import { confirmAfterPasswordChange, confirmPasswordError, registrationReady, validateRegistration } from "@/features/auth/registration";
import { useLock } from "@/features/lock/LockProvider";
import { getMessages } from "@/i18n";
import { withTimeout } from "@/lib/with-timeout";

export function useSignUp() {
  const { signUp } = useSession();
  const { releaseAfterSignIn } = useLock();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /**
   * `typedConfirm`: what the confirmation box really holds. Return on the keyboard hands it over,
   * because on a slow phone the state can still be behind it and Return would do nothing.
   */
  async function submit(typedConfirm = confirm) {
    if (busy) return;
    // Return on the keyboard reaches here even while the button is off.
    if (!registrationReady(email, password, typedConfirm)) return;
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
      setConfirm("");
      // With confirmations off the session is already here and the navigator moves on by itself.
      if (result.needsCode) router.push({ pathname: "/verify-email", params: { email: checked.email } });
      else releaseAfterSignIn();
    } catch {
      setProblem(getMessages().signUp.failed);
    } finally { setBusy(false); }
  }

  /** A new first password empties a confirmation that no longer matches it. */
  function changePassword(next: string) {
    setPassword(next);
    // Functional: iOS can fill both fields in one go, and the confirmation may land first.
    setConfirm((current) => confirmAfterPasswordChange(next, current));
  }

  /**
   * What the field really holds once typing ends. iOS can empty a field without telling
   * onChangeText (dismissing its password sheet did); this puts the state back in line.
   */
  const endPassword = (e: { nativeEvent: { text: string } }) => { if (e.nativeEvent.text !== password) changePassword(e.nativeEvent.text); };
  const endConfirm = (e: { nativeEvent: { text: string } }) => setConfirm(e.nativeEvent.text);

  /** "Passwords don't match", once both are typed and differ. */
  const confirmError = confirmPasswordError(password, confirm);
  const ready = registrationReady(email, password, confirm);
  return { email, setEmail, password, setPassword: changePassword, endPassword, confirm, setConfirm, endConfirm, confirmError, ready, emailError, passwordError, problem, busy, submit };
}
