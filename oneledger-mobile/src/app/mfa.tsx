import { useState } from "react";

import { AuthButton, AuthField, AuthLink, AuthNote, AuthScene } from "@/features/auth/AuthScene";
import { mfaDigits } from "@/features/auth/registration";
import { useSession } from "@/features/auth/SessionProvider";
import { useLock } from "@/features/lock/LockProvider";
import { getMessages, useMessages } from "@/i18n";
import { withTimeout } from "@/lib/with-timeout";

// Second step for accounts with an authenticator app enrolled (same rule as
// the web's /auth/mfa): the session exists but is not trusted until the
// 6-digit code is verified.
export default function Mfa() {
  const { verifyMfa, signOut } = useSession();
  const { releaseAfterSignIn } = useLock();
  const [code, setCode] = useState("");
  const t = useMessages().mfa;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    const digits = code.replace(/\D/g, "");
    if (digits.length !== 6) {
      setError(getMessages().mfa.sub);
      return;
    }
    setBusy(true);
    setError(null);
    let result: Awaited<ReturnType<typeof verifyMfa>>;
    try {
      // Bounded: a stalled connection must not leave the button spinning forever.
      result = await withTimeout(() => verifyMfa(digits));
    } catch {
      result = { ok: false, message: getMessages().mfa.failed };
    } finally {
      setBusy(false);
    }
    if (!result.ok) {
      setError(result.message);
      setCode("");
      return;
    }
    releaseAfterSignIn();
  }

  return (
    <AuthScene title={t.title} subtitle={t.sub}>
      <AuthField
        label={t.code}
        value={code}
        onChangeText={(text) => setCode(mfaDigits(text))}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
        autoFocus
        onSubmitEditing={submit}
        error={error}
        help={t.help}
      />
      <AuthButton label={t.verify} loading={busy} onPress={submit} />
      <AuthNote>{t.lost}</AuthNote>
      <AuthLink label={t.signOut} onPress={signOut} />
    </AuthScene>
  );
}
