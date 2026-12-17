import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useEffect, useState } from "react";

import { AuthButton, AuthCompanyLine, AuthField, AuthLink, AuthNotice, AuthScene } from "@/features/auth/AuthScene";
import { useSession } from "@/features/auth/SessionProvider";
import { signInProblem, type SignInProblem } from "@/features/auth/sign-in-problem";
import { useLock } from "@/features/lock/LockProvider";
import { takePendingSignUp } from "@/features/welcome/pending-sign-up";
import { config, isConfigured } from "@/lib/config";
import { COMPANY_LINE } from "../../../web/shared/company";

export default function SignIn() {
  // "Create account" on the welcome pages lands here first, then opens sign-up.
  useEffect(() => { if (takePendingSignUp()) router.push(config.growthOnboarding ? "/get-started" : "/sign-up"); }, []);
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
    <AuthScene
      title="Welcome back"
      subtitle="Sign in to see your money."
      footer={<AuthCompanyLine>{COMPANY_LINE}</AuthCompanyLine>}
    >
      {!isConfigured ? (
        <AuthNotice title="Not connected" message="This build isn't connected to OneLedger yet. Add the EXPO_PUBLIC_ values to .env.local and restart." tone="attention" />
      ) : null}

      {notice ? <AuthNotice title={notice.title} message={notice.message} tone={paused ? "attention" : "plain"} /> : null}

      <AuthField
        label="Email"
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        returnKeyType="next"
      />
      <AuthField
        label="Password"
        value={password}
        onChangeText={setPassword}
        placeholder="Your password"
        secret
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
        error={problem?.kind === "inline" ? problem.message : undefined}
      />

      {problem?.kind === "inline" && /not confirmed/i.test(problem.message) ? (
        <AuthLink
          label="Enter the code from your email"
          onPress={() => router.push({ pathname: "/verify-email", params: { email: email.trim().toLowerCase() } })}
        />
      ) : null}

      {/* The reset link only completes in the browser that asked for it, so this opens the web page. */}
      {config.apiBaseUrl ? <AuthLink label="Forgot password?" align="end" onPress={() => open("/auth/reset-password")} /> : null}

      <AuthButton label={notice?.kind === "unreachable" ? "Try again" : "Sign in"} loading={busy} onPress={submit} />
      <AuthLink lead="New here?" label="Create an account" onPress={() => router.push(config.growthOnboarding ? "/get-started" : "/sign-up")} />
      {__DEV__ ? <AuthLink label="Preview the new welcome journey" onPress={() => router.push("/journey-preview")} /> : null}
    </AuthScene>
  );
}

