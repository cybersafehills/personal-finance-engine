import * as Linking from "expo-linking";
import { Stack } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, View } from "react-native";

import { Button, Card, EmptyState, QrCode, Screen, Text, TextField } from "@/components/ds";
import {
  finishEnrollment,
  loadSecurity,
  removeAuthenticator,
  signOutOtherDevices,
  startEnrollment,
  type Authenticator,
  type Enrollment,
} from "@/features/security/two-step";
import { useQuery } from "@/hooks/useQuery";
import { formatFullDateTime } from "@/lib/kigali-time";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

export default function SignInSecurity() {
  const { colors } = useTheme();
  const load = useCallback(() => loadSecurity(), []);
  const { data, error, refresh } = useQuery(load);
  // Held here, not in the query: switching to the authenticator app and back must not lose it.
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [name, setName] = useState("Authenticator app");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<{ text: string; problem: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);

  /** One request at a time. */
  async function once(run: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setMessage(null);
    try { await run(); }
    finally { working.current = false; setBusy(false); }
  }
  const problem = (text: string) => setMessage({ text, problem: true });
  const done = (text: string) => setMessage({ text, problem: false });

  const begin = () => once(async () => {
    const next = await startEnrollment(name);
    if (!next.ok) return problem(next.message);
    setCode("");
    setEnrollment({ factorId: next.factorId, uri: next.uri, secret: next.secret });
  });

  const verify = () => once(async () => {
    if (!enrollment) return;
    const digits = code.replace(/\D/g, "");
    if (digits.length !== 6) return problem("Enter the 6-digit code from your authenticator app.");
    const result = await finishEnrollment(enrollment.factorId, digits);
    if (!result.ok) { setCode(""); return problem(result.message); }
    setEnrollment(null);
    setCode("");
    done("Two-step verification is on. You'll be asked for a code when you sign in.");
    refresh();
  });

  const cancelSetup = () => once(async () => {
    if (!enrollment) return;
    // If this fails, the half-finished setup is cleared the next time one starts.
    await removeAuthenticator(enrollment.factorId);
    setEnrollment(null);
    setCode("");
  });

  const openAuthenticator = async () => {
    if (!enrollment) return;
    try { await Linking.openURL(enrollment.uri); }
    catch { problem("No authenticator app opened. Copy the setup key into one instead."); }
  };

  const confirmRemove = (factor: Authenticator, last: boolean) =>
    Alert.alert(
      last ? "Turn off two-step verification?" : `Remove ${factor.name}?`,
      last
        ? "This is your only authenticator. Signing in will need just your email and password."
        : "Codes from this authenticator will stop working. Your others keep working.",
      [
        { text: "Keep it", style: "cancel" },
        { text: "Remove", style: "destructive", onPress: () => void once(async () => {
          const result = await removeAuthenticator(factor.id);
          if (!result.ok) return problem(result.message);
          done(last ? "Two-step verification is off." : "Authenticator removed.");
          refresh();
        }) },
      ],
    );

  const confirmSignOutOthers = () =>
    Alert.alert(
      "Sign out other devices?",
      "Every other phone and browser will need to sign in again. This phone stays signed in.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Sign them out", style: "destructive", onPress: () => void once(async () => {
          const result = await signOutOtherDevices();
          if (!result.ok) return problem(result.message);
          done("Your other devices are being signed out. It can take up to an hour to take effect everywhere.");
        }) },
      ],
    );

  const factors = data?.authenticators ?? [];

  return (
    <Screen contentStyle={styles.content}>
      <Stack.Screen options={{ title: "Sign-in & security", headerTitle: "", headerStyle: { backgroundColor: colors.background } }} />
      <View style={styles.gapSmall}>
        <Text variant="display" accessibilityRole="header">Sign-in &amp; security</Text>
        <Text color="textMuted">Two-step verification and where you&apos;re signed in.</Text>
      </View>
      {message ? <Text color={message.problem ? "attention" : "moneyPositive"} accessibilityRole="alert">{message.text}</Text> : null}
      {data && error ? <Text variant="label" color="attention">Couldn&apos;t refresh. Showing the last details.</Text> : null}

      {!data ? (
        error
          ? <EmptyState title={error} action={<Button label="Try again" onPress={refresh} />} />
          : <ActivityIndicator accessibilityLabel="Loading your security settings" color={colors.accent} />
      ) : (
        <>
          <Card style={styles.gap}>
            <Text variant="title" accessibilityRole="header">Two-step verification</Text>
            <Text color="textSecondary">
              {factors.length ? "On. Signing in needs a code from your authenticator app." : "Off. Add an authenticator app, such as Google Authenticator or 1Password, to ask for a code when you sign in."}
            </Text>
            {factors.map((factor) => (
              <View key={factor.id} style={styles.gapSmall}>
                <Text variant="bodyStrong">{factor.name}</Text>
                <Text variant="caption" color="textMuted">Added {formatFullDateTime(factor.addedAt)}</Text>
                <Button label="Remove" accessibilityLabel={`Remove ${factor.name}`} variant="destructive" size="sm" disabled={busy} onPress={() => confirmRemove(factor, factors.length === 1)} />
              </View>
            ))}
            {enrollment ? (
              <View style={styles.gap}>
                <Text color="textSecondary">Add OneLedger to your authenticator app, then enter the 6-digit code it shows.</Text>
                <Button label="Open my authenticator app" variant="secondary" fullWidth onPress={() => void openAuthenticator()} />
                <Text variant="label" color="textMuted">Or scan this with another device:</Text>
                <QrCode value={enrollment.uri} size={200} label="Authenticator setup code. The setup key is written below." />
                <Text variant="label" color="textMuted">Or type this setup key (press and hold to copy):</Text>
                <Text variant="bodyStrong" selectable>{enrollment.secret}</Text>
                <TextField label="6-digit code" value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} />
                <Button label="Verify and turn on" fullWidth loading={busy} onPress={() => void verify()} />
                <Button label="Cancel setup" variant="ghost" fullWidth disabled={busy} onPress={() => void cancelSetup()} />
              </View>
            ) : (
              <View style={styles.gapSmall}>
                <TextField label="Name for this authenticator" value={name} onChangeText={setName} maxLength={64} autoCorrect={false} />
                <Button label={factors.length ? "Add another authenticator" : "Add authenticator"} fullWidth loading={busy} onPress={() => void begin()} />
              </View>
            )}
            <Text variant="caption" color="textMuted">There are no recovery codes. Add a second authenticator before you replace your phone. If you lose them all, you&apos;ll need support to get back in.</Text>
          </Card>

          <Card style={styles.gapSmall}>
            <Text variant="title" accessibilityRole="header">Your sign-in</Text>
            <Detail label="Email" value={data.email ?? "Not available"} />
            <Detail label="Account created" value={data.createdAt ? formatFullDateTime(data.createdAt) : "Not available"} />
            <Detail label="Last sign-in" value={data.lastSignInAt ? formatFullDateTime(data.lastSignInAt) : "Not available"} />
          </Card>

          <Card style={styles.gapSmall}>
            <Text variant="title" accessibilityRole="header">Other devices</Text>
            <Text color="textSecondary">Signed in somewhere you don&apos;t recognise? Sign out everywhere else.</Text>
            <Button label="Sign out other devices" variant="secondary" fullWidth disabled={busy} onPress={confirmSignOutOthers} />
          </Card>
        </>
      )}
    </Screen>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <Text variant="caption" color="textMuted">{label}</Text>
      <Text selectable>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 12, gap: space[4] },
  gap: { gap: space[3] },
  gapSmall: { gap: space[2] },
});
