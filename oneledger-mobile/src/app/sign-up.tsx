import { router } from "expo-router";
import * as Linking from "expo-linking";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { SteadyLockup } from "@/components/brand/SteadyLockup";
import { Button, Card, Screen, Text, TextField } from "@/components/ds";
import { useSession } from "@/features/auth/SessionProvider";
import { PASSWORD_REQUIREMENT_HINT, validateRegistration } from "@/features/auth/registration";
import { config, isConfigured } from "@/lib/config";
import { makeStyles } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";
import { withTimeout } from "@/lib/with-timeout";
import { COMPANY_LINE } from "../../../web/shared/company";

// Creating an account without leaving the app. The server emails an 8-digit code (and a
// link); the next screen takes the code. The account's questions follow once it is confirmed.
export default function SignUp() {
  const styles = useStyles();
  const { signUp } = useSession();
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
    } catch {
      setProblem("Couldn't finish creating your account. Check your email before trying again, in case a code was sent.");
    } finally { setBusy(false); }
  }

  return (
    <Screen edges={["top", "left", "right", "bottom"]} contentStyle={styles.content}>
      <View style={styles.header}>
        <SteadyLockup height={36} animated />
        <Text variant="title" accessibilityRole="header" style={styles.heading}>Create your account</Text>
        <Text color="textSecondary">Start in a minute. We&apos;ll email you a code to confirm your address.</Text>
      </View>

      {!isConfigured ? (
        <Card>
          <Text variant="label" color="attention">This build isn&apos;t connected to OneLedger yet.</Text>
        </Card>
      ) : null}

      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        placeholder="Enter your email"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        returnKeyType="next"
        error={emailError ?? undefined}
      />
      <TextField
        label="Password"
        value={password}
        onChangeText={setPassword}
        placeholder="Choose a password"
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={submit}
        help={PASSWORD_REQUIREMENT_HINT}
        error={passwordError ?? undefined}
      />

      {problem ? <Text variant="label" color="attention" accessibilityRole="alert">{problem}</Text> : null}

      <Button label="Create account" fullWidth loading={busy} onPress={submit} />
      <Button
        label="Read our Privacy Policy"
        variant="ghost"
        fullWidth
        onPress={() => void Linking.openURL(`${config.apiBaseUrl}/legal/privacy`).catch(() => setProblem("Couldn't open your browser. Please try again."))}
      />

      <View style={styles.grow} />

      <Button label="Already have an account? Sign in" variant="ghost" fullWidth onPress={() => router.dismissTo("/sign-in")} />
      <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>{COMPANY_LINE}</Text>
    </Screen>
  );
}

const useStyles = makeStyles(() => StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: space[6], paddingBottom: space[4], gap: space[3] },
  header: { gap: space[2], marginTop: space[6], marginBottom: space[2] },
  heading: { marginTop: space[6], fontSize: 30, lineHeight: 36 },
  grow: { flexGrow: 1 },
}));
