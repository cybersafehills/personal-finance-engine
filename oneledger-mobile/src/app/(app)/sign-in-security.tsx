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
import { useMessages } from "@/i18n/messages";

export default function SignInSecurity() {
  const { colors } = useTheme();
  const t = useMessages().account.twoStep;
  const load = useCallback(() => loadSecurity(), []);
  const { data, error, refresh } = useQuery(load);
  // Held here, not in the query: switching to the authenticator app and back must not lose it.
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [name, setName] = useState(t.defaultName);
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
    if (digits.length !== 6) return problem(t.enterCode);
    const result = await finishEnrollment(enrollment.factorId, digits);
    if (!result.ok) { setCode(""); return problem(result.message); }
    setEnrollment(null);
    setCode("");
    done(t.turnedOn);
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
    catch { problem(t.noApp); }
  };

  const confirmRemove = (factor: Authenticator, last: boolean) =>
    Alert.alert(
      last ? t.turnOffTitle : t.removeTitle(factor.name),
      last
        ? t.turnOffBody
        : t.removeBody,
      [
        { text: t.keepIt, style: "cancel" },
        { text: t.remove, style: "destructive", onPress: () => void once(async () => {
          const result = await removeAuthenticator(factor.id);
          if (!result.ok) return problem(result.message);
          done(last ? t.turnedOff : t.removed);
          refresh();
        }) },
      ],
    );

  const confirmSignOutOthers = () =>
    Alert.alert(
      t.signOutOthersTitle,
      t.signOutOthersBody,
      [
        { text: t.cancel, style: "cancel" },
        { text: t.signThemOut, style: "destructive", onPress: () => void once(async () => {
          const result = await signOutOtherDevices();
          if (!result.ok) return problem(result.message);
          done(t.signingOut);
        }) },
      ],
    );

  const factors = data?.authenticators ?? [];

  return (
    <Screen contentStyle={styles.content}>
      <Stack.Screen options={{ title: t.title, headerTitle: "", headerStyle: { backgroundColor: colors.background } }} />
      <View style={styles.gapSmall}>
        <Text variant="display" accessibilityRole="header">{t.title}</Text>
        <Text color="textMuted">{t.subtitle}</Text>
      </View>
      {message ? <Text color={message.problem ? "attention" : "moneyPositive"} accessibilityRole="alert">{message.text}</Text> : null}
      {data && error ? <Text variant="label" color="attention">{t.refreshFailed}</Text> : null}

      {!data ? (
        error
          ? <EmptyState title={error} action={<Button label={t.tryAgain} onPress={refresh} />} />
          : <ActivityIndicator accessibilityLabel={t.loading} color={colors.accent} />
      ) : (
        <>
          <Card style={styles.gap}>
            <Text variant="title" accessibilityRole="header">{t.heading}</Text>
            <Text color="textSecondary">
              {factors.length ? t.on : t.off}
            </Text>
            {factors.map((factor) => (
              <View key={factor.id} style={styles.gapSmall}>
                <Text variant="bodyStrong">{factor.name}</Text>
                <Text variant="caption" color="textMuted">{t.added(formatFullDateTime(factor.addedAt))}</Text>
                <Button label={t.remove} accessibilityLabel={t.removeNamed(factor.name)} variant="destructive" size="sm" disabled={busy} onPress={() => confirmRemove(factor, factors.length === 1)} />
              </View>
            ))}
            {enrollment ? (
              <View style={styles.gap}>
                <Text color="textSecondary">{t.addToApp}</Text>
                <Button label={t.openApp} variant="secondary" fullWidth onPress={() => void openAuthenticator()} />
                <Text variant="label" color="textMuted">{t.scan}</Text>
                <QrCode value={enrollment.uri} size={200} label={t.qrLabel} />
                <Text variant="label" color="textMuted">{t.typeKey}</Text>
                <Text variant="bodyStrong" selectable>{enrollment.secret}</Text>
                <TextField label={t.codeLabel} value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} />
                <Button label={t.verify} fullWidth loading={busy} onPress={() => void verify()} />
                <Button label={t.cancelSetup} variant="ghost" fullWidth disabled={busy} onPress={() => void cancelSetup()} />
              </View>
            ) : (
              <View style={styles.gapSmall}>
                <TextField label={t.nameLabel} value={name} onChangeText={setName} maxLength={64} autoCorrect={false} />
                <Button label={factors.length ? t.addAnother : t.add} fullWidth loading={busy} onPress={() => void begin()} />
              </View>
            )}
            <Text variant="caption" color="textMuted">{t.noRecovery}</Text>
          </Card>

          <Card style={styles.gapSmall}>
            <Text variant="title" accessibilityRole="header">{t.yourSignIn}</Text>
            <Detail label={t.email} value={data.email ?? t.notAvailable} />
            <Detail label={t.created} value={data.createdAt ? formatFullDateTime(data.createdAt) : t.notAvailable} />
            <Detail label={t.lastSignIn} value={data.lastSignInAt ? formatFullDateTime(data.lastSignInAt) : t.notAvailable} />
          </Card>

          <Card style={styles.gapSmall}>
            <Text variant="title" accessibilityRole="header">{t.otherDevices}</Text>
            <Text color="textSecondary">{t.otherDevicesBody}</Text>
            <Button label={t.signOutOthers} variant="secondary" fullWidth disabled={busy} onPress={confirmSignOutOthers} />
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
