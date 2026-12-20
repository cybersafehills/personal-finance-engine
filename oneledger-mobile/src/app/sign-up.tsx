import { router } from "expo-router";

import { AuthButton, AuthCompanyLine, AuthField, AuthLink, AuthNotice, AuthScene } from "@/features/auth/AuthScene";
import { passwordRequirementHint } from "@/features/auth/registration";
import { useSignUp } from "@/features/auth/useSignUp";
import { journeyFlow } from "@/features/journey/enabled";
import { JourneySignUp } from "@/features/journey/JourneySignUp";
import { useMessages } from "@/i18n/messages";
import { isConfigured } from "@/lib/config";

// Creating an account without leaving the app. The server emails an 8-digit code (and a
// link); the next screen takes the code. The account's questions follow once it is confirmed.
export default function SignUp() {
  return journeyFlow() ? <JourneySignUp /> : <PlainSignUp />;
}

function PlainSignUp() {
  const { email, setEmail, password, setPassword, emailError, passwordError, problem, busy, submit } = useSignUp();
  const all = useMessages();
  const m = all.growth.plain;

  return (
    <AuthScene
      title={m.signUpTitle}
      subtitle={m.signUpSub}
      footer={<AuthCompanyLine>{all.common.companyLine}</AuthCompanyLine>}
    >
      {!isConfigured ? <AuthNotice title={m.notConnected} message={all.common.notConnected} tone="attention" /> : null}

      <AuthField
        label={all.common.email}
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        returnKeyType="next"
        error={emailError}
      />
      <AuthField
        label={all.common.password}
        value={password}
        onChangeText={setPassword}
        placeholder={all.signUp.passwordPlaceholder}
        secret
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={submit}
        help={passwordRequirementHint()}
        error={passwordError}
      />

      {problem ? <AuthNotice title={m.createFailed} message={problem} tone="attention" /> : null}

      <AuthButton label={m.createAccount} loading={busy} onPress={submit} />
      <AuthLink lead={m.alreadyHave} label={m.signIn} onPress={() => router.dismissTo("/sign-in")} />
      <AuthLink label={all.common.privacyPolicy} onPress={() => router.push("/privacy-policy")} />
    </AuthScene>
  );
}
