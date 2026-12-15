// Step 8 of the journey: the account. Same rules and errors as the plain screen.
import { router } from "expo-router";
import { Pressable, StyleSheet } from "react-native";

import { Text } from "@/components/ds";
import { PASSWORD_REQUIREMENT_HINT } from "@/features/auth/registration";
import { useSignUp } from "@/features/auth/useSignUp";
import { isConfigured } from "@/lib/config";
import { journey as c } from "@/theme/journey-art";
import { COMPANY_LINE } from "../../../../web/shared/company";

import { JourneyField, Problem } from "./Fields";
import { JourneyFrame } from "./JourneyFrame";
import { COPY, JOURNEY_STEPS } from "./steps";

const place = JOURNEY_STEPS.indexOf("account");

export function JourneySignUp() {
  const { email, setEmail, password, setPassword, emailError, passwordError, problem, busy, submit } = useSignUp();
  return (
    <JourneyFrame
      step={place}
      progress={{ index: place, total: JOURNEY_STEPS.length }}
      title={COPY.account.title}
      subtitle={COPY.account.sub}
      primary={{ label: COPY.account.cta, onPress: () => void submit(), loading: busy }}
      secondary={{ label: "Already have an account? Sign in", onPress: () => router.dismissTo("/sign-in") }}
      onBack={router.canGoBack() ? () => router.back() : undefined}
    >
      <Problem>{isConfigured ? null : "This build isn't connected to OneLedger yet."}</Problem>
      <JourneyField label="Email" value={email} onChangeText={setEmail} placeholder="Enter your email" autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" textContentType="username" returnKeyType="next" error={emailError} />
      <JourneyField label="Password" value={password} onChangeText={setPassword} placeholder="Choose a password" secureTextEntry autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" returnKeyType="go" onSubmitEditing={submit} help={PASSWORD_REQUIREMENT_HINT} error={passwordError} />
      <Problem>{problem}</Problem>
      <Pressable accessibilityRole="link" onPress={() => router.push("/privacy-policy")} style={styles.privacy}>
        <Text variant="label" style={styles.privacyText}>Read our Privacy Policy</Text>
      </Pressable>
      <Text variant="caption" style={styles.company}>{COMPANY_LINE}</Text>
    </JourneyFrame>
  );
}

const styles = StyleSheet.create({
  privacy: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start", marginTop: 6 },
  privacyText: { color: c.dayInk, textDecorationLine: "underline" },
  company: { color: c.dayInk },
});
