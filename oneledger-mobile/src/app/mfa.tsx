import { useState } from "react";
import { View } from "react-native";

import { SteadyLockup } from "@/components/brand/SteadyLockup";
import { Button, Screen, Text, TextField } from "@/components/ds";
import { useSession } from "@/features/auth/SessionProvider";
import { useLock } from "@/features/lock/LockProvider";
import { withTimeout } from "@/lib/with-timeout";
import { space } from "@/theme/tokens";

// Second step for accounts with an authenticator app enrolled (same rule as
// the web's /auth/mfa): the session exists but is not trusted until the
// 6-digit code is verified.
export default function Mfa() {
  const { verifyMfa, signOut } = useSession();
  const { releaseAfterSignIn } = useLock();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    const digits = code.replace(/\D/g, "");
    if (digits.length !== 6) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setBusy(true);
    setError(null);
    let result: Awaited<ReturnType<typeof verifyMfa>>;
    try {
      // Bounded: a stalled connection must not leave the button spinning forever.
      result = await withTimeout(() => verifyMfa(digits));
    } catch {
      result = { ok: false, message: "Couldn't verify the code. Check your connection and try again." };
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
    <Screen edges={["top", "left", "right", "bottom"]} contentStyle={{ paddingHorizontal: space[6] }}>
      <View style={{ gap: space[2], marginTop: space[6], marginBottom: space[2] }}>
        <SteadyLockup height={36} />
        <Text variant="title" accessibilityRole="header" style={{ marginTop: space[6], fontSize: 30, lineHeight: 36 }}>
          Confirm it&apos;s you
        </Text>
        <Text color="textSecondary">
          Enter the 6-digit code from your authenticator app.
        </Text>
      </View>

      <TextField
        label="Code"
        value={code}
        onChangeText={setCode}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
        autoFocus
        onSubmitEditing={submit}
        error={error ?? undefined}
        help="You can paste the code, or use your phone's autofill."
      />
      <Button label="Verify" fullWidth loading={busy} onPress={submit} />
      <Text color="textSecondary">
        Lost your authenticator? Sign in on the OneLedger website and use a recovery code.
      </Text>
      <Button label="Sign out" variant="ghost" fullWidth onPress={signOut} />
    </Screen>
  );
}
