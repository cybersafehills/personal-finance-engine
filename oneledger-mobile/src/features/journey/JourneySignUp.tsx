// Step 8 of the journey: the account. Same rules and errors as the plain screen.
import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View, type TextInputInstance } from "react-native";

import { Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { passwordRequirementHint } from "@/features/auth/registration";
import { getMessages, useMessages, type Messages } from "@/i18n";
import { useSignUp } from "@/features/auth/useSignUp";
import { loadDraft, setDraftConsent, type Draft } from "@/features/growth/draft";
import { trackIntroExit } from "@/features/growth/intro-funnel";
import { connectPreaccountTelemetry } from "@/features/growth/preaccount-events";
import { useTermsLink } from "@/features/legal/useTermsLink";
import { isConfigured } from "@/lib/config";
import { journey as c } from "@/theme/journey-art";

import { JourneyField, Problem } from "./Fields";
import { JourneyFrame } from "./JourneyFrame";
import { useJourneyInk } from "./look";
import { JOURNEY_STEPS } from "./steps";

const place = JOURNEY_STEPS.indexOf("account");

/** "So your answers stay with you" only when there are answers to keep. */
export const accountSubtitle = (draft: Pick<Draft, "answers" | "introSkipped"> | null, m: Messages = getMessages()): string =>
  !draft || draft.introSkipped || Object.keys(draft.answers).length === 0 ? m.signUp.subNoAnswers : m.steps.account.sub;

export function JourneySignUp() {
  const { email, setEmail, password, setPassword, endPassword, confirm, setConfirm, endConfirm, confirmError, ready, emailError, passwordError, problem, busy, submit } = useSignUp();
  const { ink, panel, link } = useJourneyInk();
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
  const m = useMessages();
  const terms = useTermsLink();
  return (
    <JourneyFrame
      step={place}
      progress={place}
      title={m.steps.account.title}
      // A blank line until the draft is read, so the wrong words never flash up.
      subtitle={draft === undefined ? " " : accountSubtitle(draft, m)}
      primary={{ label: m.steps.account.cta, onPress: () => void submit(), loading: busy, disabled: !ready }}
      // Above the button, where they show without scrolling on any phone and in either language.
      note={(
        <>
          <Problem>{terms.failed ? m.common.pageNotOpened : null}</Problem>
          <View style={[styles.legal, { backgroundColor: panel }]}>
            <Pressable accessibilityRole="link" onPress={() => router.push("/privacy-policy")} hitSlop={linkSlop} style={styles.legalLink}>
              <Text variant="label" style={[styles.legalText, { color: link }]}>{m.signUp.privacyLink}</Text>
            </Pressable>
            <Pressable accessibilityRole="link" onPress={() => void terms.open()} hitSlop={linkSlop} style={styles.legalLink}>
              <Text variant="label" style={[styles.legalText, { color: link }]}>{m.common.termsOfUse}</Text>
            </Pressable>
          </View>
        </>
      )}
      hint={m.signUp.hint}
      secondary={{ label: m.signUp.alreadyHave, onPress: () => router.dismissTo("/sign-in") }}
      onBack={router.canGoBack() ? () => router.back() : undefined}
    >
      <Problem>{isConfigured ? null : m.common.notConnected}</Problem>
      <JourneyField label={m.common.email} value={email} onChangeText={setEmail} placeholder={m.common.emailPlaceholder} autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" textContentType="username" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passwordField.current?.focus()} error={emailError} />
      {/* "password", not "newPassword": with newPassword iOS offers a Strong Password and fills both
          fields, and closing that sheet with its cross empties them on screen without telling the app,
          so the hidden password stayed in state and could have made the account. */}
      <JourneyField ref={passwordField} label={m.common.password} value={password} onChangeText={setPassword} onEndEditing={endPassword} placeholder={m.signUp.passwordPlaceholder} secret autoCapitalize="none" autoComplete="password" textContentType="password" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => confirmField.current?.focus()} help={passwordRequirementHint()} error={passwordError} />
      <JourneyField ref={confirmField} label={m.common.confirmPassword} value={confirm} onChangeText={setConfirm} onEndEditing={endConfirm} placeholder={m.common.confirmPasswordPlaceholder} secret autoCapitalize="none" autoComplete="password" textContentType="password" returnKeyType="go" onSubmitEditing={submit} error={confirmError} />
      <Problem>{problem}</Problem>
      <PressableScale accessibilityRole="checkbox" accessibilityLabel={m.questions.consentLabel} accessibilityState={{ checked: consent, disabled: draft === undefined }} disabled={draft === undefined} onPress={() => void toggleConsent()} style={[styles.consent, { backgroundColor: panel }]}>
        <View style={[styles.box, { borderColor: ink }, consent && styles.boxOn]}>{consent ? <Feather name="check" size={16} color={c.onAmber} /> : null}</View>
        <Text variant="caption" style={[styles.consentText, sky]}>{m.questions.consent}</Text>
      </PressableScale>
      <Text variant="caption" style={sky}>{m.common.companyLine}</Text>
    </JourneyFrame>
  );
}

/** The links are drawn 30 high to leave room for the box above; this makes them 44 to a finger. */
const linkSlop = { top: 7, bottom: 7 };

const styles = StyleSheet.create({
  // Its own backing: it can sit over the path.
  consent: { alignSelf: "stretch", flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14 },
  box: { width: 20, height: 20, borderRadius: 6, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: c.amber, borderColor: c.amber },
  consentText: { flexShrink: 1 },
  // Its own backing too: Fold and the hills are behind it.
  legal: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 20, marginBottom: 2, paddingHorizontal: 16, borderRadius: 14 },
  legalLink: { minHeight: 30, justifyContent: "center" },
  legalText: { textDecorationLine: "underline" },
});
