import { FoldFigure } from "@/components/brand/FoldFigure";
import { useFoldEnabled } from "@/components/brand/flags";
import { BrandLogo } from "@/components/brand/BrandLogo";
import * as Linking from "expo-linking";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { Card, Screen, Text, TextField } from "@/components/ds";
import { useSession } from "@/features/auth/SessionProvider";
import { useLock } from "@/features/lock/LockProvider";
import { config, isConfigured } from "@/lib/config";
import { radii, space } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { PressableScale } from "@/components/ds/PressableScale";

export default function SignIn() {
  const styles = useStyles();
  const foldEnabled = useFoldEnabled();
  const { colors, isDark } = useTheme();
  const { signIn } = useSession();
  const { releaseAfterSignIn } = useLock();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await signIn(email.trim(), password);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setPassword("");
    releaseAfterSignIn();
  }

  return (
    <Screen centered edges={["top", "left", "right", "bottom"]} contentStyle={styles.content}>
      <View style={styles.header}>
        <BrandLogo variant="horizontal" theme={isDark ? "white" : "black"} height={30} />
        {foldEnabled ? <View style={styles.mascotStage}><FoldFigure pose="welcome" height={104} /></View> : null}
        <View style={styles.intro}>
          <Text variant="title" accessibilityRole="header" style={styles.center}>Welcome back.</Text>
          <Text color="textMuted" style={styles.center}>Sign in to see your money.</Text>
        </View>
      </View>

      {!isConfigured ? (
        <Card>
          <Text variant="label" color="attention">
            This build isn&apos;t connected to OneLedger yet. Add the
            EXPO_PUBLIC_ values to .env.local and restart.
          </Text>
        </Card>
      ) : null}

      <Card style={styles.form}>
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          textContentType="username"
          returnKeyType="next"
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
          error={error ?? undefined}
        />
        <PressableScale accessibilityRole="button" accessibilityLabel="Sign in" accessibilityState={{ disabled: busy, busy }} disabled={busy} onPress={submit} style={pressed => [styles.submit, pressed && styles.pressed, busy && styles.busy]}>
          {busy ? <ActivityIndicator color={colors.surface} /> : <Text variant="bodyStrong" style={styles.submitText}>Sign in</Text>}
        </PressableScale>
      </Card>

      {config.apiBaseUrl ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="New here? Create your account on the web"
          onPress={() => Linking.openURL(`${config.apiBaseUrl}/signup`)}
          style={pressed => [styles.signup, pressed && styles.pressed]}
        >
          <Text variant="bodyStrong" color="textSecondary" style={styles.signupText}>New here? Create your account on the web</Text>
        </PressableScale>
      ) : null}
    </Screen>
  );
}


const useStyles = makeStyles(colors => StyleSheet.create({
  content: { maxWidth: 440, gap: space[5], paddingTop: space[8] },
  header: { alignItems: "center", gap: space[5], paddingBottom: space[1] },
  mascotStage: { width: 124, height: 124, borderRadius: 62, backgroundColor: colors.onSolid, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  intro: { alignItems: "center", gap: space[2] },
  center: { textAlign: "center" },
  form: { padding: space[6], gap: space[5] },
  submit: { minHeight: 52, alignItems: "center", justifyContent: "center", borderRadius: radii.control, backgroundColor: colors.textPrimary, paddingHorizontal: space[4] },
  submitText: { color: colors.surface },
  signup: { minHeight: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: space[2], borderRadius: radii.control },
  signupText: { textAlign: "center", textDecorationLine: "underline" },
  pressed: { opacity: .8 },
  busy: { opacity: .6 },
}));
