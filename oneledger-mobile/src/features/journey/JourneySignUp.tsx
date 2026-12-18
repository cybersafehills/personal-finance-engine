// Step 8 of the journey: the account. Same rules and errors as the plain screen.
import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View, type TextInputInstance } from "react-native";

import { Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { PASSWORD_REQUIREMENT_HINT } from "@/features/auth/registration";
import { useSignUp } from "@/features/auth/useSignUp";
import { loadDraft, setDraftConsent, type Draft } from "@/features/growth/draft";
import { trackIntroExit } from "@/features/growth/intro-funnel";
import { connectPreaccountTelemetry } from "@/features/growth/preaccount-events";
import { isConfigured } from "@/lib/config";
import { journey as c } from "@/theme/journey-art";
import { COMPANY_LINE } from "../../../../web/shared/company";

import { JourneyField, Problem } from "./Fields";
import { JourneyFrame } from "./JourneyFrame";
import { useJourneyInk } from "./look";
import { ACCOUNT_SUB_NO_ANSWERS, ANALYTICS_CONSENT, COPY, JOURNEY_STEPS, NEED_HINT } from "./steps";

const place = JOURNEY_STEPS.indexOf("account");

/** "So your answers stay with you" only when there are answers to keep. */
export const accountSubtitle = (draft: Pick<Draft, "answers" | "introSkipped"> | null): string =>
  !draft || draft.introSkipped || Object.keys(draft.answers).length === 0 ? ACCOUNT_SUB_NO_ANSWERS : COPY.account.sub;

export function JourneySignUp() {
  const { email, setEmail, password, setPassword, endPassword, confirm, setConfirm, endConfirm, confirmError, ready, emailError, passwordError, problem, busy, submit } = useSignUp();
  const { ink, panel } = useJourneyInk();
  const sky = { color: ink };
  // The answers kept on this phone (or none): they choose the subtitle and hold the measurement choice.
  const [draft, setDraft] = useState<Draft | null | undefined>(undefined);
  const consent = draft?.analyticsConsent === true;
  useEffect(() => {
    let active = true;
    void loadDraft().then((d) => { if (active) setDraft(d); });
    return () => { active = false; };
  }, []);
  const [savingConsent, setSavingConsent] = useState(false);
  async function toggleConsent() {
    if (savingConsent) return;
    setSavingConsent(true);
    try {
      const next = await setDraftConsent(!consent);
      setDraft(next);
      // Collected only after this opt-in, and kept on the phone until the account exists.
      connectPreaccountTelemetry(next.analyticsConsent === true);
      if (next.analyticsConsent) trackIntroExit(next);
    } catch { /* the box stays as it was */ } finally { setSavingConsent(false); }
  }
  const passwordField = useRef<TextInputInstance>(null);
  const confirmField = useRef<TextInputInstance>(null);
  return (
    <JourneyFrame
      step={place}
      progress={place}
      title={COPY.account.title}
      // A blank line until the draft is read, so the wrong words never flash up.
      subtitle={draft === undefined ? " " : accountSubtitle(draft)}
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
      <PressableScale accessibilityRole="checkbox" accessibilityLabel={ANALYTICS_CONSENT.label} accessibilityState={{ checked: consent, disabled: draft === undefined }} disabled={draft === undefined} onPress={() => void toggleConsent()} style={[styles.consent, { backgroundColor: panel }]}>
        <View style={[styles.box, { borderColor: ink }, consent && styles.boxOn]}>{consent ? <Feather name="check" size={16} color={c.onAmber} /> : null}</View>
        <Text variant="caption" style={[styles.consentText, sky]}>{ANALYTICS_CONSENT.text}</Text>
      </PressableScale>
      <Pressable accessibilityRole="link" onPress={() => router.push("/privacy-policy")} style={styles.privacy}>
        <Text variant="label" style={[styles.privacyText, sky]}>Read our Privacy Policy</Text>
      </Pressable>
      <Text variant="caption" style={sky}>{COMPANY_LINE}</Text>
    </JourneyFrame>
  );
}

const styles = StyleSheet.create({
  // Its own backing: it can sit over the path.
  consent: { alignSelf: "stretch", flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14 },
  box: { width: 20, height: 20, borderRadius: 6, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: c.amber, borderColor: c.amber },
  consentText: { flexShrink: 1 },
  privacy: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start", marginTop: 6 },
  privacyText: { textDecorationLine: "underline" },
});
