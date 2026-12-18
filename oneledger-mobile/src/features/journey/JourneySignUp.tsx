// Step 8 of the journey: the account. Same rules and errors as the plain screen.
import { router } from "expo-router";
import { useRef } from "react";
import { Pressable, StyleSheet, type TextInputInstance } from "react-native";

import { Text } from "@/components/ds";
import { PASSWORD_REQUIREMENT_HINT } from "@/features/auth/registration";
import { useSignUp } from "@/features/auth/useSignUp";
import { isConfigured } from "@/lib/config";
import { COMPANY_LINE } from "../../../../web/shared/company";

import { JourneyField, Problem } from "./Fields";
import { JourneyFrame } from "./JourneyFrame";
import { useJourneyInk } from "./look";
import { COPY, JOURNEY_STEPS, NEED_HINT } from "./steps";

const place = JOURNEY_STEPS.indexOf("account");

export function JourneySignUp() {
  const { email, setEmail, password, setPassword, endPassword, confirm, setConfirm, endConfirm, confirmError, ready, emailError, passwordError, problem, busy, submit } = useSignUp();
  const sky = { color: useJourneyInk().ink };
  const passwordField = useRef<TextInputInstance>(null);
  const confirmField = useRef<TextInputInstance>(null);
  return (
    <JourneyFrame
      step={place}
      progress={{ index: place, total: JOURNEY_STEPS.length }}
      title={COPY.account.title}
      subtitle={COPY.account.sub}
      primary={{ label: COPY.account.cta, onPress: () => void submit(), loading: busy, disabled: !ready }}
      hint={NEED_HINT.account}
      secondary={{ label: "Already have an account? Sign in", onPress: () => router.dismissTo("/sign-in") }}
      onBack={router.canGoBack() ? () => router.back() : undefined}
    >
      <Problem>{isConfigured ? null : "This build isn't connected to OneLedger yet."}</Problem>
      <JourneyField label="Email" value={email} onChangeText={setEmail} placeholder="Enter your email" autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" textContentType="username" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passwordField.current?.focus()} error={emailError} />
      {/* "password", not "newPassword": with newPassword iOS offers a Strong Password and fills both
          fields, and closing that sheet with its cross empties them on screen without telling the app,
          so the hidden password stayed in state and could have made the account. */}
      <JourneyField ref={passwordField} label="Password" value={password} onChangeText={setPassword} onEndEditing={endPassword} placeholder="Choose a password" secret autoCapitalize="none" autoComplete="password" textContentType="password" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => confirmField.current?.focus()} help={PASSWORD_REQUIREMENT_HINT} error={passwordError} />
      <JourneyField ref={confirmField} label="Confirm password" value={confirm} onChangeText={setConfirm} onEndEditing={endConfirm} placeholder="Type it again" secret autoCapitalize="none" autoComplete="password" textContentType="password" returnKeyType="go" onSubmitEditing={submit} error={confirmError} />
      <Problem>{problem}</Problem>
      <Pressable accessibilityRole="link" onPress={() => router.push("/privacy-policy")} style={styles.privacy}>
        <Text variant="label" style={[styles.privacyText, sky]}>Read our Privacy Policy</Text>
      </Pressable>
      <Text variant="caption" style={sky}>{COMPANY_LINE}</Text>
    </JourneyFrame>
  );
}

const styles = StyleSheet.create({
  privacy: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start", marginTop: 6 },
  privacyText: { textDecorationLine: "underline" },
});
