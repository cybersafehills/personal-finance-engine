import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import type { TextInputInstance } from "react-native";

import { AuthButton, AuthCompanyLine, AuthField, AuthLink, AuthNotice, AuthScene } from "@/features/auth/AuthScene";
import { useSession } from "@/features/auth/SessionProvider";
import { signInProblem, type SignInProblem } from "@/features/auth/sign-in-problem";
import { useLock } from "@/features/lock/LockProvider";
import { takePendingSignUp } from "@/features/welcome/pending-sign-up";
import { getMessages, useMessages } from "@/i18n";
import { config, isConfigured } from "@/lib/config";

export default function SignIn() {
  // "Create account" on the welcome pages lands here first, then opens sign-up.
  useEffect(() => { if (takePendingSignUp()) router.push(config.growthOnboarding ? "/get-started" : "/sign-up"); }, []);
  const m = useMessages();
  const t = m.signIn;
  const { signIn } = useSession();
  const { releaseAfterSignIn } = useLock();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const passwordField = useRef<TextInputInstance>(null);
  const [problem, setProblem] = useState<SignInProblem | null>(null);
  const [busy, setBusy] = useState(false);

  /**
   * `typed`: what the password box really holds. Return on the keyboard hands it over, because
   * on a slow phone the state can still be behind it and would say the box is empty.
   */
  async function submit(typed = password) {
    if (busy) return;
    if (!email.trim() || !typed) {
      setProblem({ kind: "inline", message: getMessages().signIn.missing });
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const result = await signIn(email.trim(), typed);
      if (!result.ok) return setProblem(signInProblem(result));
      setPassword("");
      releaseAfterSignIn();
    } catch {
      setProblem({ kind: "unreachable", title: getMessages().signIn.unreachableTitle, message: getMessages().signIn.unreachable });
    } finally { setBusy(false); }
  }

  const notice = problem && problem.kind !== "inline" ? problem : null;
  const paused = notice?.kind === "paused";

  return (
    <AuthScene
      title={t.title}
      subtitle={t.sub}
      footer={<AuthCompanyLine>{m.common.companyLine}</AuthCompanyLine>}
    >
      {!isConfigured ? (
        <AuthNotice title={t.notConnectedTitle} message={t.notConnectedDev} tone="attention" />
      ) : null}

      {notice ? <AuthNotice title={notice.title} message={notice.message} tone={paused ? "attention" : "plain"} /> : null}

      <AuthField
        label={m.common.email}
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordField.current?.focus()}
      />
      <AuthField
        ref={passwordField}
        label={m.common.password}
        value={password}
        onChangeText={setPassword}
        onEndEditing={(e) => setPassword(e.nativeEvent.text)}
        placeholder={t.passwordPlaceholder}
        secret
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={(e) => void submit(e.nativeEvent.text)}
        error={problem?.kind === "inline" ? problem.message : undefined}
      />

      {problem?.kind === "inline" && problem.needsCode ? (
        <AuthLink
          label={t.codeLabel}
          onPress={() => router.push({ pathname: "/verify-email", params: { email: email.trim().toLowerCase() } })}
        />
      ) : null}

      <AuthLink label={t.forgot} align="end" onPress={() => router.push({ pathname: "/reset-password", params: { email: email.trim() } })} />

      <AuthButton label={notice?.kind === "unreachable" ? t.tryAgain : t.submit} loading={busy} onPress={() => void submit()} />
      <AuthLink lead={t.newHere} label={t.create} onPress={() => router.push(config.growthOnboarding ? "/get-started" : "/sign-up")} />
    </AuthScene>
  );
}
