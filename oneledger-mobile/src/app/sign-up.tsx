import { router } from "expo-router";
import { useRef } from "react";
import type { TextInputInstance } from "react-native";

import { AuthButton, AuthCompanyLine, AuthField, AuthLink, AuthNotice, AuthScene } from "@/features/auth/AuthScene";
import { PASSWORD_REQUIREMENT_HINT } from "@/features/auth/registration";
import { useSignUp } from "@/features/auth/useSignUp";
import { journeyFlow } from "@/features/journey/enabled";
import { JourneySignUp } from "@/features/journey/JourneySignUp";
import { isConfigured } from "@/lib/config";
import { COMPANY_LINE } from "../../../web/shared/company";

// Creating an account without leaving the app. The server emails an 8-digit code (and a
// link); the next screen takes the code. The account's questions follow once it is confirmed.
export default function SignUp() {
  return journeyFlow() ? <JourneySignUp /> : <PlainSignUp />;
}

function PlainSignUp() {
  const { email, setEmail, password, setPassword, endPassword, confirm, setConfirm, endConfirm, confirmError, ready, emailError, passwordError, problem, busy, submit } = useSignUp();
  const passwordField = useRef<TextInputInstance>(null);
  const confirmField = useRef<TextInputInstance>(null);

  return (
    <AuthScene
      title="Create your account"
      subtitle="Start in a minute. We'll email you a code to confirm your address."
      footer={<AuthCompanyLine>{COMPANY_LINE}</AuthCompanyLine>}
    >
      {!isConfigured ? <AuthNotice title="Not connected" message="This build isn't connected to OneLedger yet." tone="attention" /> : null}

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
        submitBehavior="submit"
        onSubmitEditing={() => passwordField.current?.focus()}
        error={emailError}
      />
      {/* "password", not "newPassword": with newPassword iOS offers a Strong Password and fills both
          fields, and closing that sheet with its cross empties them on screen without telling the app,
          so the hidden password stayed in state and could have made the account. */}
      <AuthField
        ref={passwordField}
        label="Password"
        value={password}
        onChangeText={setPassword}
        onEndEditing={endPassword}
        placeholder="Choose a password"
        secret
        autoCapitalize="none"
        autoComplete="password"
        textContentType="password"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => confirmField.current?.focus()}
        help={PASSWORD_REQUIREMENT_HINT}
        error={passwordError}
      />
      <AuthField
        ref={confirmField}
        label="Confirm password"
        value={confirm}
        onChangeText={setConfirm}
        onEndEditing={endConfirm}
        placeholder="Type it again"
        secret
        autoCapitalize="none"
        autoComplete="password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
        error={confirmError}
      />

      {problem ? <AuthNotice title="Couldn't create your account" message={problem} tone="attention" /> : null}

      <AuthButton label="Create account" loading={busy} disabled={!ready} onPress={submit} />
      <AuthLink lead="Already have an account?" label="Sign in" onPress={() => router.dismissTo("/sign-in")} />
      <AuthLink label="Read our Privacy Policy" onPress={() => router.push("/privacy-policy")} />
    </AuthScene>
  );
}
