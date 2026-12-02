import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button, Screen, Text, TextField } from "@/components/ds";
import { useSession } from "@/features/auth/SessionProvider";
import { loadPendingSignup } from "@/features/auth/pending-signup";
import { cleanCode, RESEND_COOLDOWN_SECONDS, SIGNUP_CODE_LENGTH } from "@/features/auth/registration";
import { useLock } from "@/features/lock/LockProvider";
import { makeStyles } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";

// The second half of creating an account: the code from the email. The same email also has
// a link; opening it in a browser confirms the address there, so "I used the link" sends
// the person to sign in with the password they just chose.
export default function VerifyEmail() {
  const styles = useStyles();
  const params = useLocalSearchParams<{ email?: string }>();
  const { verifySignupCode, resendSignupCode } = useSession();
  const { releaseAfterSignIn } = useLock();
  const [saved, setSaved] = useState<string | null>(params.email ?? null);
  // Only asked when the app was reopened and the address isn't on the phone any more.
  const [typed, setTyped] = useState("");
  const email = saved ?? (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typed.trim()) ? typed.trim().toLowerCase() : null);
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // A code was just sent, so the first resend waits out the server's one-minute limit.
  const [wait, setWait] = useState(params.email ? RESEND_COOLDOWN_SECONDS : 0);
  const mounted = useRef(true);

  useEffect(() => () => { mounted.current = false; }, []);
  useEffect(() => {
    if (saved) return;
    void loadPendingSignup().then((found) => { if (mounted.current && found) setSaved(found); });
  }, [saved]);
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function verify() {
    if (busy || !email) return;
    setBusy(true);
    setProblem(null);
    const result = await verifySignupCode(email, code);
    if (!mounted.current) return;
    setBusy(false);
    if (!result.ok) return setProblem(result.message);
    // The session is in: the navigator moves to the account questions.
    releaseAfterSignIn();
  }

  async function resend() {
    if (!email || wait > 0) return;
    setNote(null);
    setProblem(null);
    const result = await resendSignupCode(email);
    if (!mounted.current) return;
    if (!result.ok) return setProblem(result.message);
    setWait(RESEND_COOLDOWN_SECONDS);
    setNote("A new code is on its way.");
  }

  return (
    <Screen edges={["top", "left", "right", "bottom"]} contentStyle={styles.content}>
      <View style={styles.header}>
        <Text variant="title" accessibilityRole="header" style={styles.heading}>Check your email</Text>
        <Text color="textSecondary">
          {saved ? `We sent a ${SIGNUP_CODE_LENGTH}-digit code to ${saved}.` : "Enter the code from the email we sent you."}
        </Text>
      </View>

      {!saved ? (
        <TextField label="Email" value={typed} onChangeText={setTyped} placeholder="Enter your email" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
      ) : null}

      <TextField
        label="Verification code"
        value={code}
        onChangeText={(t) => { setCode(cleanCode(t)); setProblem(null); }}
        placeholder={"12345678".slice(0, SIGNUP_CODE_LENGTH)}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={SIGNUP_CODE_LENGTH}
        returnKeyType="go"
        onSubmitEditing={verify}
        error={problem ?? undefined}
      />
      {note ? <Text variant="label" color="textSecondary" accessibilityLiveRegion="polite">{note}</Text> : null}

      <Button label="Verify and continue" fullWidth loading={busy} disabled={code.length !== SIGNUP_CODE_LENGTH || !email} onPress={verify} />
      <Button label={wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"} variant="secondary" fullWidth disabled={!email || wait > 0} onPress={resend} />

      <View style={styles.grow} />

      <Text variant="caption" color="textMuted" style={styles.center}>Opened the link in the email instead?</Text>
      <Button label="I used the link: sign in" variant="ghost" fullWidth onPress={() => router.dismissAll()} />
    </Screen>
  );
}

const useStyles = makeStyles(() => StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: space[6], paddingBottom: space[4], gap: space[3] },
  header: { gap: space[2], marginTop: space[6], marginBottom: space[2] },
  heading: { fontSize: 30, lineHeight: 36 },
  center: { textAlign: "center" },
  grow: { flexGrow: 1 },
}));
