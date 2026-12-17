import { router } from "expo-router";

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
  const { email, setEmail, password, setPassword, emailError, passwordError, problem, busy, submit } = useSignUp();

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
        error={emailError}
      />
      <AuthField
        label="Password"
        value={password}
        onChangeText={setPassword}
        placeholder="Choose a password"
        secret
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={submit}
        help={PASSWORD_REQUIREMENT_HINT}
        error={passwordError}
      />

      {problem ? <AuthNotice title="Couldn't create your account" message={problem} tone="attention" /> : null}

      <AuthButton label="Create account" loading={busy} onPress={submit} />
      <AuthLink lead="Already have an account?" label="Sign in" onPress={() => router.dismissTo("/sign-in")} />
      <AuthLink label="Read our Privacy Policy" onPress={() => router.push("/privacy-policy")} />
    </AuthScene>
  );
}
