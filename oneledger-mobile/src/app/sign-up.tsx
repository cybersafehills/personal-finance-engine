import { router } from "expo-router";
import { useRef } from "react";
import type { TextInputInstance } from "react-native";

import { AuthButton, AuthCompanyLine, AuthField, AuthLink, AuthNotice, AuthScene } from "@/features/auth/AuthScene";
import { passwordRequirementHint } from "@/features/auth/registration";
import { useSignUp } from "@/features/auth/useSignUp";
import { journeyFlow } from "@/features/journey/enabled";
import { JourneySignUp } from "@/features/journey/JourneySignUp";
import { useTermsLink } from "@/features/legal/useTermsLink";
import { useMessages } from "@/i18n";
import { isConfigured } from "@/lib/config";

// Creating an account without leaving the app. The server emails an 6-digit code (and a
// link); the next screen takes the code. The account's questions follow once it is confirmed.
export default function SignUp() {
  return journeyFlow() ? <JourneySignUp /> : <PlainSignUp />;
}

function PlainSignUp() {
  const { email, setEmail, password, setPassword, endPassword, confirm, setConfirm, endConfirm, confirmError, ready, emailError, passwordError, problem, busy, submit } = useSignUp();
  const passwordField = useRef<TextInputInstance>(null);
  const confirmField = useRef<TextInputInstance>(null);
  const m = useMessages();
  const t = m.plainSignUp;
  const terms = useTermsLink();

  return (
    <AuthScene
      title={t.title}
      subtitle={t.sub}
      footer={<AuthCompanyLine>{m.common.companyLine}</AuthCompanyLine>}
    >
      {!isConfigured ? <AuthNotice title={m.signIn.notConnectedTitle} message={m.common.notConnected} tone="attention" /> : null}

      <AuthField
        label={m.common.email}
        value={email}
        onChangeText={setEmail}
        placeholder={t.emailPlaceholder}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordField.current?.focus()}
        error={emailError}
      />
      {/* "password", not "newPassword": with newPassword iOS offers a Strong Password and fills both
          fields, and closing that sheet with its cross empties them on screen without telling the app,
          so the hidden password stayed in state and could have made the account. */}
      <AuthField
        ref={passwordField}
        label={m.common.password}
        value={password}
        onChangeText={setPassword}
        onEndEditing={endPassword}
        placeholder={m.signUp.passwordPlaceholder}
        secret
        autoCapitalize="none"
        autoComplete="password"
        textContentType="password"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => confirmField.current?.focus()}
        help={passwordRequirementHint()}
        error={passwordError}
      />
      <AuthField
        ref={confirmField}
        label={m.common.confirmPassword}
        value={confirm}
        onChangeText={setConfirm}
        onEndEditing={endConfirm}
        placeholder={m.common.confirmPasswordPlaceholder}
        secret
        autoCapitalize="none"
        autoComplete="password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
        error={confirmError}
      />

      {problem ? <AuthNotice title={t.failedTitle} message={problem} tone="attention" /> : null}

      <AuthButton label={t.submit} loading={busy} disabled={!ready} onPress={submit} />
      <AuthLink lead={t.haveAccount} label={m.signIn.submit} onPress={() => router.dismissTo("/sign-in")} />
      <AuthLink label={m.common.privacyPolicy} onPress={() => router.push("/privacy-policy")} />
      <AuthLink label={m.common.termsOfUse} onPress={() => void terms.open()} />
      {terms.failed ? <AuthNotice title={m.common.termsOfUse} message={m.common.pageNotOpened} /> : null}
    </AuthScene>
  );
}
