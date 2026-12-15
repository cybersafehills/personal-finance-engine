import Feather from "@expo/vector-icons/Feather";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { FoldFigure } from "@/components/brand/FoldFigure";
import { useFoldEnabled } from "@/components/brand/flags";
import { SteadyLockup } from "@/components/brand/SteadyLockup";
import { Button, Card, Screen, Text, TextField } from "@/components/ds";
import { useSession } from "@/features/auth/SessionProvider";
import { signInProblem, type SignInProblem } from "@/features/auth/sign-in-problem";
import { useLock } from "@/features/lock/LockProvider";
import { takePendingSignUp } from "@/features/welcome/pending-sign-up";
import { config, isConfigured } from "@/lib/config";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";
import { COMPANY_LINE } from "../../../web/shared/company";

export default function SignIn() {
  const styles = useStyles();
  // "Create account" on the welcome pages lands here first, then opens sign-up.
  useEffect(() => { if (takePendingSignUp()) router.push(config.growthOnboarding ? "/get-started" : "/sign-up"); }, []);
  const { colors } = useTheme();
  const foldEnabled = useFoldEnabled();
  const { signIn } = useSession();
  const { releaseAfterSignIn } = useLock();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState<SignInProblem | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    if (!email.trim() || !password) {
      setProblem({ kind: "inline", message: "Enter your email and password." });
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const result = await signIn(email.trim(), password);
      if (!result.ok) return setProblem(signInProblem(result));
      setPassword("");
      releaseAfterSignIn();
    } catch {
      setProblem({ kind: "unreachable", title: "Couldn't sign in", message: "Check your connection and try again." });
    } finally { setBusy(false); }
  }

  const open = (path: string) => void Linking.openURL(`${config.apiBaseUrl}${path}`);
  const notice = problem && problem.kind !== "inline" ? problem : null;
  const paused = notice?.kind === "paused";

  return (
    <Screen edges={["top", "left", "right", "bottom"]} contentStyle={styles.content}>
      <View style={styles.header}>
        <SteadyLockup height={36} animated />
        {foldEnabled ? <View style={styles.mascotStage}><FoldFigure pose="welcome" height={104} /></View> : null}
        <Text variant="title" accessibilityRole="header" style={styles.heading}>
          Welcome back
        </Text>
        <Text color="textSecondary">Sign in to see your money.</Text>
      </View>

      {!isConfigured ? (
        <Card>
          <Text variant="label" color="attention">
            This build isn&apos;t connected to OneLedger yet. Add the
            EXPO_PUBLIC_ values to .env.local and restart.
          </Text>
        </Card>
      ) : null}

      {notice ? (
        <View style={[styles.notice, paused && styles.noticePaused]} accessibilityRole="alert" accessible>
          <Feather name={paused ? "clock" : "alert-circle"} size={20} color={paused ? colors.attention : colors.textPrimary} />
          <View style={styles.noticeText}>
            <Text variant="bodyStrong" color={paused ? "attention" : "textPrimary"}>{notice.title}</Text>
            <Text variant="label" color={paused ? "attention" : "textSecondary"}>{notice.message}</Text>
          </View>
        </View>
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
      />
      <TextField
        label="Password"
        value={password}
        onChangeText={setPassword}
        placeholder="Enter your password"
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
        error={problem?.kind === "inline" ? problem.message : undefined}
      />

      {problem?.kind === "inline" && /not confirmed/i.test(problem.message) ? (
        <Button
          label="Enter the code from your email"
          variant="secondary"
          fullWidth
          onPress={() => router.push({ pathname: "/verify-email", params: { email: email.trim().toLowerCase() } })}
        />
      ) : null}

      {config.apiBaseUrl ? (
        <View style={styles.forgot}>
          {/* The reset link only completes in the browser that asked for it, so this opens the web page. */}
          <Button label="Forgot password?" variant="ghost" onPress={() => open("/auth/reset-password")} />
        </View>
      ) : null}

      <Button
        label={notice?.kind === "unreachable" ? "Try again" : "Sign in"}
        fullWidth
        loading={busy}
        onPress={submit}
      />

      <View style={styles.grow} />

      {config.journeyOnboarding ? <Button label="Preview the new welcome journey" variant="secondary" fullWidth onPress={() => router.push("/journey-preview")} /> : null}
      <Button
        label="New here? Create an account"
        variant="ghost"
        fullWidth
        onPress={() => router.push(config.growthOnboarding ? "/get-started" : "/sign-up")}
      />
      <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>{COMPANY_LINE}</Text>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: space[6], paddingBottom: space[4] },
  header: { gap: space[2], marginTop: space[6], marginBottom: space[2] },
  mascotStage: { alignSelf: "center", width: 124, height: 124, borderRadius: 62, backgroundColor: colors.onSolid, alignItems: "center", justifyContent: "center", overflow: "hidden", marginTop: space[4] },
  heading: { marginTop: space[6], fontSize: 30, lineHeight: 36 },
  forgot: { flexDirection: "row", justifyContent: "flex-end", marginRight: -space[3] },
  grow: { flexGrow: 1 },
  notice: {
    flexDirection: "row",
    gap: space[3],
    padding: space[4],
    borderRadius: radii.control,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  noticePaused: { backgroundColor: colors.attentionBg, borderColor: colors.attentionBg },
  noticeText: { flex: 1, gap: 2 },
}));
