// Step 8 of the journey: the account. Same rules and errors as the plain screen.
import { router } from "expo-router";
import { Pressable, StyleSheet } from "react-native";

import { Text } from "@/components/ds";
import { passwordRequirementHint } from "@/features/auth/registration";
import { useMessages } from "@/i18n";
import { useSignUp } from "@/features/auth/useSignUp";
import { isConfigured } from "@/lib/config";
import { COMPANY_LINE } from "../../../../web/shared/company";

import { JourneyField, Problem } from "./Fields";
import { JourneyFrame } from "./JourneyFrame";
import { useJourneyInk } from "./look";
import { JOURNEY_STEPS } from "./steps";

const place = JOURNEY_STEPS.indexOf("account");

export function JourneySignUp() {
  const { email, setEmail, password, setPassword, emailError, passwordError, problem, busy, submit } = useSignUp();
  const sky = { color: useJourneyInk().ink };
  const m = useMessages();
  const copy = m.steps.account;
  return (
    <JourneyFrame
      step={place}
      progress={{ index: place, total: JOURNEY_STEPS.length }}
      title={copy.title}
      subtitle={copy.sub}
      primary={{ label: copy.cta, onPress: () => void submit(), loading: busy }}
      secondary={{ label: m.signUp.alreadyHave, onPress: () => router.dismissTo("/sign-in") }}
      onBack={router.canGoBack() ? () => router.back() : undefined}
    >
      <Problem>{isConfigured ? null : m.common.notConnected}</Problem>
      <JourneyField label={m.common.email} value={email} onChangeText={setEmail} placeholder={m.common.emailPlaceholder} autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" textContentType="username" returnKeyType="next" error={emailError} />
      <JourneyField label={m.common.password} value={password} onChangeText={setPassword} placeholder={m.signUp.passwordPlaceholder} secureTextEntry autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" returnKeyType="go" onSubmitEditing={submit} help={passwordRequirementHint()} error={passwordError} />
      <Problem>{problem}</Problem>
      <Pressable accessibilityRole="link" onPress={() => router.push("/privacy-policy")} style={styles.privacy}>
        <Text variant="label" style={[styles.privacyText, sky]}>{m.common.privacyPolicy}</Text>
      </Pressable>
      <Text variant="caption" style={sky}>{COMPANY_LINE}</Text>
    </JourneyFrame>
  );
}

const styles = StyleSheet.create({
  privacy: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start", marginTop: 6 },
  privacyText: { textDecorationLine: "underline" },
});
