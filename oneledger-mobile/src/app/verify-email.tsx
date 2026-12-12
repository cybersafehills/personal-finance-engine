import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";

import { Button, Screen, Text, TextField } from "@/components/ds";
import { useSession } from "@/features/auth/SessionProvider";
import { loadPendingSignupDetails, savePendingSignup } from "@/features/auth/pending-signup";
import { withTimeout } from "@/lib/with-timeout";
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
  const [resending, setResending] = useState(false);
  const inFlight = useRef(false);
  // A code was just sent, so the first resend waits out the server's one-minute limit.
  const [wait, setWait] = useState(params.email ? RESEND_COOLDOWN_SECONDS : 0);
  const [nextSendAt, setNextSendAt] = useState(() => params.email ? Date.now() + RESEND_COOLDOWN_SECONDS * 1000 : 0);
  const mounted = useRef(true);

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    // Restoring this route must not restart the resend cooldown. The saved
    // timestamp is authoritative even when navigation already supplied the email.
    void loadPendingSignupDetails().then((found) => {
      if (mounted.current && found && (!params.email || found.email === params.email)) {
        setSaved(found.email);
        setNextSendAt(found.at + RESEND_COOLDOWN_SECONDS * 1000);
        setWait(Math.max(0, Math.ceil((found.at + RESEND_COOLDOWN_SECONDS * 1000 - Date.now()) / 1000)));
      }
    }).catch(() => undefined);
  }, [params.email]);
  useEffect(() => {
    if (!nextSendAt) return;
    const update = () => setWait(Math.min(RESEND_COOLDOWN_SECONDS, Math.max(0, Math.ceil((nextSendAt - Date.now()) / 1000))));
    const timer = setInterval(update, 1000);
    const subscription = AppState.addEventListener("change", state => { if (state === "active") update(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [nextSendAt]);

  async function verify() {
    if (inFlight.current || !email) return;
    inFlight.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const result = await withTimeout(() => verifySignupCode(email, code));
      if (!mounted.current) return;
      if (!result.ok) return setProblem(result.message);
      releaseAfterSignIn();
    } catch {
      if (mounted.current) setProblem("Couldn't verify this code. Check your connection and try again.");
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function resend() {
    if (!email || Date.now() < nextSendAt || inFlight.current) return;
    inFlight.current = true;
    setResending(true);
    setNote(null);
    setProblem(null);
    try {
      const result = await withTimeout(() => resendSignupCode(email));
      if (!mounted.current) return;
      if (!result.ok) return setProblem(result.message);
      setNextSendAt(Date.now() + RESEND_COOLDOWN_SECONDS * 1000);
      setWait(RESEND_COOLDOWN_SECONDS);
      setNote("A new code is on its way.");
      await savePendingSignup(email);
    } catch {
      if (mounted.current) setProblem("Couldn't request a new code. Check your connection and try again.");
    } finally {
      inFlight.current = false;
      if (mounted.current) setResending(false);
    }
  }

  return (
    <Screen edges={["top", "left", "right", "bottom"]} contentStyle={styles.content}>
      <View style={styles.header}>
        <Text variant="title" accessibilityRole="header" style={styles.heading}>Check your email</Text>
        <Text color="textSecondary">
          {saved ? `We sent an ${SIGNUP_CODE_LENGTH}-digit code to ${saved}.` : "Enter the code from the email we sent you."}
        </Text>
      </View>

      {!saved ? (
        <TextField label="Email" value={typed} onChangeText={setTyped} placeholder="Enter your email" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
      ) : null}

      <TextField
        label="Verification code"
        editable={!busy && !resending}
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

      <Button label="Verify and continue" fullWidth loading={busy} disabled={resending || code.length !== SIGNUP_CODE_LENGTH || !email} onPress={verify} />
      <Button label={wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"} variant="secondary" fullWidth loading={resending} disabled={!email || wait > 0 || busy} onPress={resend} />

      <View style={styles.grow} />

      <Text variant="caption" color="textMuted" style={styles.center}>Opened the link in the email instead?</Text>
      <Button label="I used the link: sign in" variant="ghost" fullWidth onPress={() => router.dismissTo("/sign-in")} />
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
